use hdk::prelude::*;
use huber_statements::{CommandAuthorship, Hash, RideCommand, Role, Signer, Statement};
use int02_integrity::*;
use int02_protocol::{digest, key, Evidence, Terms};

fn me() -> ExternResult<AgentPubKey> {
    Ok(agent_info()?.agent_initial_pubkey)
}
fn sign_text(text: String) -> ExternResult<String> {
    Ok(hex::encode(sign_raw(me()?, text.into_bytes())?.0))
}
fn check(k: &str, text: String, s: &str) -> ExternResult<()> {
    let pk = AgentPubKey::from_raw_32(hex::decode(k).map_err(|_| wasm_error!("key"))?);
    let sig = Signature(
        hex::decode(s)
            .map_err(|_| wasm_error!("signature"))?
            .try_into()
            .map_err(|_| wasm_error!("length"))?,
    );
    if !verify_signature_raw(pk, sig, text.into_bytes())? {
        return Err(wasm_error!("invalid signature"));
    }
    Ok(())
}
fn participant(bytes: &str) -> ExternResult<(Terms, &'static str)> {
    let t = Terms::parse(bytes).ok_or(wasm_error!("schema"))?;
    let trust = Trust::try_from(dna_info()?.modifiers.properties).map_err(|e| wasm_error!(e))?;
    if t.authority != hex::encode(trust.authority) {
        return Err(wasm_error!("authority"));
    }
    let k = hex::encode(me()?.get_raw_32());
    let role = if k == t.passenger {
        "passenger"
    } else if k == t.driver {
        "driver"
    } else {
        return Err(wasm_error!("identity"));
    };
    Ok((t, role))
}

#[hdk_extern]
pub fn session(challenge: String) -> ExternResult<String> {
    if !key(&challenge) {
        return Err(wasm_error!("challenge"));
    }
    sign_text(format!("huber.session.v2/{challenge}"))
}
#[hdk_extern]
pub fn consent(bytes: String) -> ExternResult<String> {
    let (t, role) = participant(&bytes)?;
    if t.expiry <= (sys_time()?.as_micros() / 1_000_000) as u64 {
        return Err(wasm_error!("expired"));
    }
    sign_text(t.consent(role))
}
/// What this participant pinned when it joined, plus the exact command to author.
#[derive(Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Draft {
    marketplace: Hash,
    participant: u64,
    agent_version: u64,
    role: Role,
    command: String,
}
#[derive(Serialize, Deserialize, Debug)]
pub struct Authored {
    statement: String,
    signature: String,
}
/// Sign authorship of one well-formed ride command by this participant, and nothing else. The
/// caller supplies a command to read, never a line to sign.
#[hdk_extern]
pub fn author(d: Draft) -> ExternResult<Authored> {
    let c = RideCommand::parse(&d.command).map_err(|e| wasm_error!(e.to_string()))?;
    if c.actor != d.participant || !c.action.allowed(d.role) {
        return Err(wasm_error!("role"));
    }
    let s = CommandAuthorship {
        domain: CommandAuthorship::DOMAIN.into(),
        version: huber_statements::VERSION,
        marketplace: d.marketplace,
        participant: d.participant,
        agent_version: d.agent_version,
        role: d.role,
        id: c.id,
        command: huber_statements::digest(&d.command),
    };
    let line = s
        .proof(Signer::Agent)
        .map_err(|e| wasm_error!(e.to_string()))?;
    Ok(Authored {
        statement: s.encode(),
        signature: sign_text(line)?,
    })
}
fn verified(e: &Evidence) -> ExternResult<(Terms, &'static str)> {
    let (t, role) = participant(&e.terms)?;
    check(&t.passenger, t.consent("passenger"), &e.passenger)?;
    check(&t.driver, t.consent("driver"), &e.driver)?;
    check(&t.authority, t.receipt(), &e.seal)?;
    Ok((t, role))
}
#[hdk_extern]
pub fn verify(e: Evidence) -> ExternResult<String> {
    Ok(digest(verified(&e)?.0))
}

// Salted private marker only. The signed body belongs in the encrypted vault.
#[hdk_extern]
pub fn retain(e: Evidence) -> ExternResult<String> {
    let (t, role) = verified(&e)?;
    let marker = digest(&e);
    for r in query(ChainQueryFilter::new().include_entries(true))? {
        if matches!(r.action().entry_type(), Some(EntryType::App(_))) {
            let old = r
                .entry()
                .to_app_option::<LocalCopy>()
                .map_err(|e| wasm_error!(e))?
                .ok_or(wasm_error!("missing marker"))?;
            if old.record == marker {
                return sign_text(t.retained(role));
            }
        }
    }
    create_entry(EntryTypes::Copy(LocalCopy {
        salt: random_bytes(32)?.to_vec(),
        record: marker,
    }))?;
    sign_text(t.retained(role))
}
