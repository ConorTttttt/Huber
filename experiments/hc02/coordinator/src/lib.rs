use hc02_integrity::*;
use hc02_protocol::*;
use hdk::prelude::*;

fn require(ok: bool, msg: &str) -> ExternResult<()> {
    if !ok {
        return Err(wasm_error!(WasmErrorInner::Guest(msg.to_owned())));
    }
    Ok(())
}
fn now() -> ExternResult<u64> {
    Ok((sys_time()?.as_micros() / 1_000_000) as u64)
}
fn me() -> ExternResult<AgentPubKey> {
    Ok(agent_info()?.agent_initial_pubkey)
}
fn raw(k: &AgentPubKey) -> String {
    hex::encode(k.get_raw_32())
}
fn terms(s: &str) -> ExternResult<Terms> {
    let t: Terms = parse(s).map_err(|_| wasm_error!("noncanonical terms"))?;
    require(t.validate(), "schema")?;
    Ok(t)
}
fn signer(message: String) -> ExternResult<String> {
    Ok(hex::encode(sign_raw(me()?, message.into_bytes())?.0))
}
fn check(pk: &str, text: String, sig: &str) -> ExternResult<()> {
    require(key(pk), "key length")?;
    let pk = AgentPubKey::from_raw_32(hex::decode(pk).map_err(|_| wasm_error!("key"))?);
    let bytes = hex::decode(sig).map_err(|_| wasm_error!("signature"))?;
    let sig = Signature(bytes.try_into().map_err(|_| wasm_error!("length"))?);
    require(
        verify_signature_raw(pk, sig, text.into_bytes())?,
        "bad signature",
    )
}
#[hdk_extern]
pub fn consent(s: String) -> ExternResult<String> {
    let t = terms(&s)?;
    require(t.expires > now()?, "expired")?;
    let k = raw(&me()?);
    let role = if k == t.passenger {
        "passenger"
    } else {
        require(k == t.driver, "role")?;
        "driver"
    };
    signer(t.consent(role))
}
fn check_booking(intent: &Intent, seal: &Seal) -> ExternResult<Terms> {
    let t = terms(&intent.terms)?;
    let a = Trust::try_from(dna_info()?.modifiers.properties).map_err(|e| wasm_error!(e))?;
    let pk = hex::encode(a.authority);
    require(t.receipt(&pk, 5) == seal.receipt, "receipt binding")?;
    check(&pk, seal.receipt.clone(), &seal.signature)?;
    check(&t.passenger, t.consent("passenger"), &intent.passenger)?;
    check(&t.driver, t.consent("driver"), &intent.driver)?;
    Ok(t)
}
#[hdk_extern]
pub fn accept((i, s): (Intent, Seal)) -> ExternResult<String> {
    let t = check_booking(&i, &s)?;
    let k = raw(&me()?);
    require(k == t.passenger || k == t.driver, "role")?;
    require(t.expires > now()?, "expired")?;
    Ok(hash(&i.terms))
}
#[hdk_extern]
pub fn finish((i, s): (Intent, Seal)) -> ExternResult<String> {
    let t = check_booking(&i, &s)?;
    require(t.driver == raw(&me()?), "driver only")?;
    signer(completion(&s.receipt, "reported"))
}
#[hdk_extern]
pub fn respond((i, s, report, choice): (Intent, Seal, String, String)) -> ExternResult<String> {
    let t = check_booking(&i, &s)?;
    require(
        t.passenger == raw(&me()?) && matches!(choice.as_str(), "confirmed" | "disputed"),
        "role or decision",
    )?;
    check(&t.driver, completion(&s.receipt, "reported"), &report)?;
    signer(completion(&s.receipt, &choice))
}
// Historical verification does not admit a new booking.
#[hdk_extern]
pub fn audit(e: Evidence) -> ExternResult<bool> {
    let t = check_booking(&e.intent, &e.seal)?;
    check(
        &t.driver,
        completion(&e.seal.receipt, "reported"),
        &e.report,
    )?;
    require(
        matches!(e.decision.as_str(), "confirmed" | "disputed"),
        "decision",
    )?;
    check(
        &t.passenger,
        completion(&e.seal.receipt, &e.decision),
        &e.response,
    )?;
    Ok(e.decision == "confirmed")
}
#[hdk_extern]
pub fn archive(e: Evidence) -> ExternResult<ActionHash> {
    let t = terms(&e.intent.terms)?;
    let k = raw(&me()?);
    require(k == t.passenger || k == t.driver, "participant only")?;
    audit(e.clone())?;
    let record = hc02_protocol::encode(&e);
    for r in query(ChainQueryFilter::new().include_entries(true))? {
        if matches!(r.action().entry_type(), Some(EntryType::App(_))) {
            let body = r
                .entry()
                .to_app_option::<LocalCopy>()
                .map_err(|e| wasm_error!(e))?
                .ok_or(wasm_error!("copy missing"))?;
            let old: Evidence = parse(&body.record).map_err(|_| wasm_error!("corrupt"))?;
            if terms(&old.intent.terms)?.request == t.request {
                require(record == body.record, "conflict")?;
                return Ok(r.action_address().clone());
            }
        }
    }
    create_entry(EntryTypes::Copy(LocalCopy {
        salt: random_bytes(32)?.to_vec(),
        record,
    }))
}

#[hdk_extern]
pub fn init(_: ()) -> ExternResult<InitCallbackResult> {
    create_cap_grant(CapGrantEntry::new_zome_call_grant(
        "hc02-inbox".into(),
        GrantConstraint::Unrestricted,
        GrantedFunctions::Listed([(zome_info()?.name, "recv_remote_signal".into())].into()),
    ))?;
    Ok(InitCallbackResult::Pass)
}
#[hdk_extern]
pub fn dispatch((peer, body): (AgentPubKey, String)) -> ExternResult<()> {
    require(body.len() <= 8192, "size")?;
    send_remote_signal(body, vec![peer])
}
#[hdk_extern]
pub fn recv_remote_signal(body: String) -> ExternResult<()> {
    require(body.len() <= 8192, "size")?;
    emit_signal((raw(&call_info()?.provenance), body))
}
#[hdk_extern]
pub fn ready(_: ()) -> ExternResult<()> {
    Ok(())
}
#[hdk_extern]
pub fn inspect(h: ActionHash) -> ExternResult<Option<bool>> {
    Ok(get(h, GetOptions::network())?.map(|r| r.entry().as_option().is_some()))
}
