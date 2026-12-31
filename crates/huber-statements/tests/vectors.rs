//! Every vector was built and signed by `vectors/vectors.mjs`, which shares no code with this
//! crate. Refused vectors must fail for the stated reason, not merely fail.
#![cfg(feature = "provisional")]
use huber_statements::{provisional::*, *};
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize)]
struct File {
    given: Value,
    cases: Vec<Case_>,
}
#[derive(Deserialize)]
struct Case_ {
    kind: String,
    name: String,
    expect: String,
    given: Value,
    envelope: Value,
}
#[derive(Deserialize)]
struct Given {
    genesis: String,
    roster: String,
    policy: String,
    binding: Binding,
    epoch: u64,
    now: u64,
    dna: Hash,
    challenge: Hash,
    sequence: u64,
    current: String,
    barred: Vec<Key>,
}

fn load() -> File {
    serde_json::from_str(include_str!("../vectors/v1.json")).unwrap()
}
fn context(base: &Value, over: &Value) -> Given {
    let mut all = base.clone();
    for (key, value) in over.as_object().unwrap() {
        all[key] = value.clone();
    }
    serde_json::from_value(all).unwrap()
}
fn run(kind: &str, sent: &Value, g: &Given) -> Result<(), Invalid> {
    if kind == "pin" {
        let text = |k: &str| sent[k].as_str().unwrap();
        return Marketplace::pinned(text("genesis"), text("roster"), text("policy")).map(drop);
    }
    let market = Marketplace::pinned(&g.genesis, &g.roster, &g.policy).unwrap();
    let text = sent.to_string();
    let invitation = Invitation {
        marketplace: market.id(),
        dna: g.dna,
        challenge: g.challenge,
    };
    match kind {
        "command" => envelope::<SignedCommand>(&text)?
            .verify(&market, &g.binding, g.epoch, g.now)
            .map(drop),
        "enrol" => envelope::<SignedEnrol>(&text)?
            .verify(&invitation, g.now)
            .map(drop),
        "admit" => {
            let enrol = envelope::<SignedEnrol>(&sent["enrol"].to_string())?;
            let enrol = enrol.verify(&invitation, g.now).unwrap();
            envelope::<SignedAdmit>(&sent["admit"].to_string())?
                .verify(&market, &enrol, &g.barred, g.now)
                .map(|b| {
                    assert_eq!((b.agent, b.agent_version), (enrol.agent, 1));
                })
        }
        "device" => {
            let current = Device::from_certificate(&hex::decode(&g.current).unwrap()).unwrap();
            envelope::<SignedDeviceChange>(&text)?
                .verify(&market, &g.binding, &current, g.challenge, &g.barred, g.now)
                .map(drop)
        }
        "suspend" => envelope::<SignedSuspension>(&text)?
            .verify(&market, &g.binding, g.sequence, g.now)
            .map(drop),
        "resolve" => envelope::<Case>(&text)?
            .approvers::<Resolve>(&market, &g.barred, g.now)
            .map(drop),
        "succeed" => envelope::<Case>(&text)?
            .approvers::<Succeed>(&market, &g.barred, g.now)
            .map(drop),
        _ => panic!("unknown kind {kind}"),
    }
}

#[test]
fn every_vector_has_its_stated_result() {
    let file = load();
    let mut wrong = Vec::new();
    for c in &file.cases {
        let got = match run(&c.kind, &c.envelope, &context(&file.given, &c.given)) {
            Ok(()) => "ok".into(),
            Err(e) => e.to_string(),
        };
        if got != c.expect {
            wrong.push(format!("{} / {}: {got}, not {}", c.kind, c.name, c.expect));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    // Every role and action pair is covered, 32 in total.
    let pairs = file
        .cases
        .iter()
        .filter(|c| c.kind == "command" && matches!(c.expect.as_str(), "ok" | "Role"))
        .filter_map(|c| {
            let sent: SignedCommand = serde_json::from_value(c.envelope.clone()).unwrap();
            let command = RideCommand::parse(&sent.command).ok()?;
            Some((command.actor, command.action as u8))
        })
        .collect::<std::collections::BTreeSet<_>>();
    assert_eq!(pairs.len(), 2 * Action::ALL.len());
}
