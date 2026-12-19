use hc01_integrity::*;
use hdk::prelude::*;

fn require(ok: bool, reason: &str) -> ExternResult<()> {
    if !ok {
        return Err(wasm_error!(WasmErrorInner::Guest(reason.into())));
    }
    Ok(())
}
fn me() -> ExternResult<AgentPubKey> {
    Ok(agent_info()?.agent_initial_pubkey)
}
fn now() -> ExternResult<i64> {
    Ok(sys_time()?.as_micros() / 1000)
}

#[hdk_extern]
pub fn init(_: ()) -> ExternResult<InitCallbackResult> {
    create_cap_grant(CapGrantEntry::new_zome_call_grant(
        "hc01-inbox".into(),
        GrantConstraint::Unrestricted,
        GrantedFunctions::Listed([(zome_info()?.name, "recv_remote_signal".into())].into()),
    ))?;
    Ok(InitCallbackResult::Pass)
}

#[hdk_extern]
pub fn publish_policy(version: u8) -> ExternResult<ActionHash> {
    create_entry(EntryTypes::Policy(Policy { version }))
}

#[hdk_extern]
pub fn read_public(hash: ActionHash) -> ExternResult<Option<Record>> {
    get(hash, GetOptions::network())
}

fn check(t: &Terms) -> ExternResult<EntryHash> {
    require(
        t.version == 1 && t.fare_minor > 0 && t.private_note.len() <= 512,
        "invalid schema",
    )?;
    require(
        t.passenger != t.driver && t.passenger != authority()? && t.driver != authority()?,
        "invalid roles",
    )?;
    let r = get(t.policy.clone(), GetOptions::local())?.ok_or(wasm_error!("missing policy"))?;
    require(
        *r.action().author() == authority()?
            && r.entry()
                .to_app_option::<Policy>()
                .map_err(|e| wasm_error!(e))?
                == Some(Policy { version: 1 }),
        "wrong policy",
    )?;
    hash_entry(t.clone())
}

#[hdk_extern]
pub fn digest(t: Terms) -> ExternResult<EntryHash> {
    check(&t)
}

#[hdk_extern]
pub fn consent(t: Terms) -> ExternResult<Signature> {
    let key = me()?;
    require(
        key == t.passenger || key == t.driver,
        "participant required",
    )?;
    sign(key, ("hc01/consent/v1", check(&t)?))
}

// Test fixture only. This key exercises verification, never allocates a vehicle.
#[hdk_extern]
pub fn issue((digest, epoch, expires): (EntryHash, u32, i64)) -> ExternResult<Receipt> {
    require(me()? == authority()?, "authority required")?;
    let signature = sign(me()?, ("hc01/reservation/v1", digest, epoch, expires))?;
    Ok(Receipt {
        epoch,
        expires,
        signature,
    })
}

fn verify(a: &Agreement) -> ExternResult<EntryHash> {
    let h = check(&a.terms)?;
    for (key, sig) in [
        (&a.terms.passenger, &a.passenger),
        (&a.terms.driver, &a.driver),
    ] {
        let signature = sig.clone().ok_or(wasm_error!("missing consent"))?;
        require(
            verify_signature(key.clone(), signature, ("hc01/consent/v1", &h))?,
            "invalid consent",
        )?;
    }
    let r = &a.receipt;
    require(
        r.epoch > 0
            && verify_signature(
                authority()?,
                r.signature.clone(),
                ("hc01/reservation/v1", &h, r.epoch, r.expires),
            )?,
        "invalid receipt",
    )?;
    Ok(h)
}

#[hdk_extern]
pub fn history(_: ()) -> ExternResult<Vec<(ActionHash, Evidence)>> {
    let mut out = vec![];
    for r in query(ChainQueryFilter::new().include_entries(true))? {
        if let Some(EntryType::App(d)) = r.action().entry_type() {
            if let Some(entry) = r.entry().as_option() {
                if let Some(EntryTypes::Evidence(e)) =
                    EntryTypes::deserialize_from_type(d.zome_index, d.entry_index, entry)?
                {
                    out.push((r.action_address().clone(), e));
                }
            }
        }
    }
    Ok(out)
}

#[hdk_extern]
pub fn retain(a: Agreement) -> ExternResult<ActionHash> {
    let owner = me()?;
    require(
        owner == a.terms.passenger || owner == a.terms.driver,
        "participant required",
    )?;
    verify(&a)?;
    for (hash, e) in history(())? {
        if e.agreement.terms.request == a.terms.request && e.completion.is_none() {
            require(e.agreement == a, "conflicting request")?;
            return Ok(hash);
        }
    }
    require(a.receipt.expires > now()?, "reservation expired")?;
    create_entry(EntryTypes::Evidence(Evidence {
        salt: random_bytes(32)?.to_vec(),
        agreement: a,
        completion: None,
    }))
}

fn retained(id: u32) -> ExternResult<Evidence> {
    history(())?
        .into_iter()
        .map(|(_, e)| e)
        .find(|e| e.agreement.terms.request == id && e.completion.is_none())
        .ok_or(wasm_error!("agreement required"))
}

#[hdk_extern]
pub fn finish(id: u32) -> ExternResult<Signature> {
    let a = retained(id)?.agreement;
    require(me()? == a.terms.driver, "driver required")?;
    sign(me()?, ("hc01/completed/v1", a))
}

#[hdk_extern]
pub fn record_completion((id, sig): (u32, Signature)) -> ExternResult<ActionHash> {
    let mut e = retained(id)?;
    verify(&e.agreement)?;
    require(
        verify_signature(
            e.agreement.terms.driver.clone(),
            sig.clone(),
            ("hc01/completed/v1", &e.agreement),
        )?,
        "invalid completion",
    )?;
    for (hash, old) in history(())? {
        if old.agreement.terms.request == id && old.completion.is_some() {
            require(
                old.completion.as_ref() == Some(&sig),
                "conflicting completion",
            )?;
            return Ok(hash);
        }
    }
    e.completion = Some(sig);
    create_entry(EntryTypes::Evidence(e))
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Packet {
    terms: Terms,
    seq: u32,
    expires: i64,
    ack: bool,
}

fn route(p: &Packet) -> (&AgentPubKey, &AgentPubKey) {
    if p.ack {
        (&p.terms.driver, &p.terms.passenger)
    } else {
        (&p.terms.passenger, &p.terms.driver)
    }
}

#[hdk_extern]
pub fn dispatch(p: Packet) -> ExternResult<()> {
    let (from, to) = route(&p);
    require(me()? == *from, "wrong sender")?;
    let signature = sign(me()?, ("hc01/signal/v1", &p))?;
    send_remote_signal((&p, signature), vec![to.clone()])
}

#[hdk_extern]
pub fn recv_remote_signal((p, sig): (Packet, Signature)) -> ExternResult<()> {
    let (from, to) = route(&p);
    require(
        *to == me()? && *from == call_info()?.provenance,
        "wrong route",
    )?;
    require(p.expires > now()? && p.seq > 0, "stale signal")?;
    require(
        verify_signature(from.clone(), sig, ("hc01/signal/v1", &p))?,
        "invalid signal",
    )?;
    check(&p.terms)?;
    emit_signal(p)
}

// Negative test surface. Exposes no remote grant. Integrity must reject this write.
#[hdk_extern]
pub fn try_policy_update(hash: ActionHash) -> ExternResult<ActionHash> {
    update_entry(hash, EntryTypes::Policy(Policy { version: 1 }))
}
