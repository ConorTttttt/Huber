//! Rust-side construction, design examples and adversarial behaviour beyond the shared vectors.
#![cfg(feature = "provisional")]
use ed25519_dalek::{Signer as _, SigningKey};
use huber_statements::{provisional::*, *};
use serde_json::Value;
use std::collections::BTreeMap;

const NOW: u64 = 1_799_999_000;

fn key(name: &str) -> SigningKey {
    SigningKey::from_bytes(&digest(&format!("huber-test/{name}")).0)
}
fn public(name: &str) -> Key {
    Hex(key(name).verifying_key().to_bytes())
}
fn sign(name: &str, line: &str) -> Sig {
    Hex(key(name).sign(line.as_bytes()).to_bytes())
}
fn file() -> Value {
    serde_json::from_str(include_str!("../vectors/v1.json")).unwrap()
}
fn market() -> Marketplace {
    let f = file();
    let text = |k: &str| f["given"][k].as_str().unwrap().to_owned();
    Marketplace::pinned(&text("genesis"), &text("roster"), &text("policy")).unwrap()
}
fn vector(kind: &str, name: &str) -> Value {
    let f = file();
    let cases = f["cases"].as_array().unwrap();
    let case = cases
        .iter()
        .find(|c| c["kind"] == kind && c["name"] == name)
        .unwrap();
    case["envelope"].clone()
}
fn binding(role: Role) -> Binding {
    let (participant, name) = match role {
        Role::Driver => (1, "driver"),
        Role::Passenger => (2, "passenger"),
    };
    Binding {
        marketplace: market().id(),
        participant,
        role,
        agent_version: 1,
        agent: public(name),
        recovery: None,
    }
}
fn command(action: Action, request: u64, revision: u64, n: u32) -> RideCommand {
    RideCommand {
        id: format!("2-00000000-0000-4000-8000-{n:012}"),
        actor: 2,
        request,
        revision,
        action,
        epoch: 7,
        market: 1,
        expiry: NOW + 60,
        driver: None,
        signature: None,
        route: None,
        quote_digest: None,
    }
}
fn author(c: &RideCommand, by: &str) -> SignedCommand {
    let s = CommandAuthorship {
        domain: CommandAuthorship::DOMAIN.into(),
        version: VERSION,
        marketplace: market().id(),
        participant: 2,
        agent_version: 1,
        role: Role::Passenger,
        id: c.id.clone(),
        command: c.digest(),
    };
    SignedCommand {
        command: c.encode(),
        signature: sign(by, &s.proof(Signer::Agent).unwrap()),
        statement: s.encode(),
    }
}

/// The bytes published in the SEC-02 design, produced there in Python.
#[test]
fn design_examples_are_reproduced() {
    fn same<S: Statement>(text: &str) -> Hash {
        let s = S::parse(text).unwrap();
        assert_eq!(s.encode(), text);
        s.digest()
    }
    let design = include_str!("../vectors/design.txt");
    let mut seen = Vec::new();
    for line in design.lines().filter(|l| l.starts_with('{')) {
        let (text, expected) = line.rsplit_once(' ').unwrap();
        let domain = text.split('"').nth(3).unwrap();
        let check = match domain {
            "huber.genesis" => same::<Genesis>,
            "huber.policy" => same::<Policy>,
            "huber.roster" => same::<Roster>,
            "huber.enrol" => same::<Enrol>,
            "huber.admit" => same::<Admit>,
            "huber.device" => same::<DeviceChange>,
            "huber.endpoint" => same::<Endpoint>,
            "huber.command" => same::<CommandAuthorship>,
            "huber.standing" => same::<Standing>,
            "huber.succeed" => same::<Succeed>,
            "huber.resolve" => same::<Resolve>,
            "huber.statement" => same::<Testimony>,
            "huber.archive" => same::<Archive>,
            other => panic!("{other}"),
        };
        assert_eq!(check(text).to_string(), expected, "{domain}");
        if domain == "huber.enrol" {
            let e = Enrol::parse(text).unwrap();
            assert_eq!(comparison_code(e.digest()), "JJQ26-6XSCT-6RWF6-HRG7F");
            let s = sign("passenger", &e.proof(Signer::Agent).unwrap());
            assert!(design.contains(&format!("\nproof {s}\n")));
        }
        if domain == "huber.resolve" {
            let s = sign(
                "approver-1",
                &Resolve::parse(text).unwrap().approval().unwrap(),
            );
            assert!(design.contains(&format!("\napproval {s}\n")));
        }
        seen.push(domain);
    }
    assert_eq!(seen.len(), 13);
    let text = |domain: &str| {
        let start = format!(r#"{{"domain":"{domain}""#);
        let line = design.lines().find(|l| l.starts_with(&start)).unwrap();
        line.rsplit_once(' ').unwrap().0
    };
    let market = Marketplace::pinned(
        text("huber.genesis"),
        text("huber.roster"),
        text("huber.policy"),
    );
    assert!(market.is_ok());
}

/// Rust builds the same bytes and, because Ed25519 is deterministic, the same signature as Node.
#[test]
fn rust_construction_matches_the_node_vector() {
    let mut c = command(Action::Acknowledge, 42, 5, 0);
    c.id = "2-3f2a6c1e-0b7d-4e58-9a41-5c6d7e8f9012".into();
    c.quote_digest = Some(digest("huber-test/quote"));
    let expected: SignedCommand =
        serde_json::from_value(vector("command", "passenger Acknowledge")).unwrap();
    assert_eq!(author(&c, "passenger"), expected);
}

#[test]
fn signer_kinds_are_fixed_per_statement() {
    let sent = author(&command(Action::Acknowledge, 42, 5, 0), "passenger");
    let s = CommandAuthorship::parse(&sent.statement).unwrap();
    for wrong in [Signer::Device, Signer::Recovery, Signer::Witness] {
        assert_eq!(s.proof(wrong), Err(Invalid::Role));
    }
    // No approver, at any threshold, can author a participant's command.
    assert_eq!(s.approval(), Err(Invalid::Approver));
    let mut invalid = s.clone();
    invalid.participant = 0;
    assert_eq!(invalid.proof(Signer::Agent), Err(Invalid::Malformed));
}

#[test]
fn messages_do_not_collide_with_existing_signed_bytes() {
    let sent = author(&command(Action::Acknowledge, 42, 5, 0), "passenger");
    let s = CommandAuthorship::parse(&sent.statement).unwrap();
    let line = s.proof(Signer::Agent).unwrap();
    assert_eq!(
        line,
        format!(r#"["huber.proof",1,"agent","{}"]"#, s.digest())
    );
    for existing in [
        r#"["huber.consent""#,
        r#"["huber.commit""#,
        r#"["huber.retained""#,
        r#"["huber.head""#,
        "huber.session.v2/",
        " ",
    ] {
        assert!(!line.starts_with(existing) && !existing.starts_with(&line));
    }
}

/// A minimal stand-in for the authority: the library supplies ID, digest and the parsed command.
/// The ledger supplies "once". Neither replaces the other.
#[test]
fn replay_has_one_effect_with_a_ledger() {
    #[derive(Default)]
    struct Ledger {
        outcomes: BTreeMap<String, (Hash, Result<u64, &'static str>)>,
        rides: BTreeMap<u64, u64>,
        effects: usize,
    }
    impl Ledger {
        fn submit(&mut self, sent: &SignedCommand) -> Result<u64, &'static str> {
            let c = sent
                .verify(&market(), &binding(Role::Passenger), 7, NOW)
                .map_err(|_| "Denied")?;
            if let Some((digest, outcome)) = self.outcomes.get(&c.id) {
                return if *digest == c.digest() {
                    *outcome
                } else {
                    Err("Conflict")
                };
            }
            let revision = self.rides.get_mut(&c.request).ok_or("Unknown")?;
            let outcome = if *revision == c.revision {
                *revision += 1;
                self.effects += 1;
                Ok(*revision)
            } else {
                Err("Stale")
            };
            self.outcomes.insert(c.id.clone(), (c.digest(), outcome));
            outcome
        }
    }
    let mut ledger = Ledger::default();
    ledger.rides.extend([(42, 5), (43, 5)]);
    let first = author(&command(Action::Acknowledge, 42, 5, 1), "passenger");
    // A forged copy arriving first must not use up the ID.
    let forged = author(&command(Action::Acknowledge, 42, 5, 1), "driver");
    assert_eq!(ledger.submit(&forged), Err("Denied"));
    assert_eq!(ledger.submit(&first), Ok(6));
    assert_eq!(ledger.submit(&first), Ok(6));
    assert_eq!(ledger.effects, 1);
    // Same ID, other content. Then a new ID at the old revision.
    let reused = author(&command(Action::Dispute, 42, 5, 1), "passenger");
    assert_eq!(ledger.submit(&reused), Err("Conflict"));
    let late = author(&command(Action::Acknowledge, 42, 5, 2), "passenger");
    assert_eq!(ledger.submit(&late), Err("Stale"));
    assert_eq!((ledger.effects, ledger.rides[&43]), (1, 5));
}

/// No single-byte change to anything signed survives, and nothing panics.
#[test]
fn every_byte_of_a_signed_command_is_bound() {
    let sent = author(&command(Action::Acknowledge, 42, 5, 0), "passenger");
    let (m, b) = (market(), binding(Role::Passenger));
    assert!(sent.verify(&m, &b, 7, NOW).is_ok());
    let changes = |text: &str| {
        (0..text.len())
            .flat_map(|i| [1u8, 2, 0x20].map(|bit| (i, bit)))
            .filter_map(|(i, bit)| {
                let mut bytes = text.as_bytes().to_vec();
                bytes[i] ^= bit;
                String::from_utf8(bytes).ok()
            })
            .collect::<Vec<_>>()
    };
    for command in changes(&sent.command) {
        let altered = SignedCommand {
            command,
            ..sent.clone()
        };
        assert!(altered.verify(&m, &b, 7, NOW).is_err(), "{altered:?}");
    }
    for statement in changes(&sent.statement) {
        let altered = SignedCommand {
            statement,
            ..sent.clone()
        };
        assert!(altered.verify(&m, &b, 7, NOW).is_err(), "{altered:?}");
    }
    for i in 0..64 * 8 {
        let mut altered = sent.clone();
        altered.signature.0[i / 8] ^= 1 << (i % 8);
        assert_eq!(altered.verify(&m, &b, 7, NOW), Err(Invalid::Signature));
    }
}

#[test]
fn sizes_are_bounded_and_the_largest_roster_fits() {
    let huge = format!(r#"{{"command":"{}"}}"#, "x".repeat(MAX_ENVELOPE));
    assert_eq!(envelope::<SignedCommand>(&huge), Err(Invalid::TooLarge));
    let mut roster = Roster::parse(file()["given"]["roster"].as_str().unwrap()).unwrap();
    let member = |n: u8| Member {
        key: Hex([n; 32]),
        person: "p".repeat(32),
        organisation: "o".repeat(32),
        duties: vec![Duty::Enrol, Duty::Resolve, Duty::Succeed, Duty::Roster],
    };
    roster.members = (1..=16).map(member).collect();
    roster.sequence = 9_007_199_254_740_991;
    roster.previous = Hex([1; 32]);
    assert!(Roster::parse(&roster.encode()).is_ok());
    roster.members.push(member(17));
    assert!(Roster::parse(&roster.encode()).is_err());
}

#[test]
fn a_roster_is_pinned_to_its_genesis_and_unambiguous() {
    let f = file();
    let text = |k: &str| f["given"][k].as_str().unwrap().to_owned();
    let (genesis, roster) = (text("genesis"), Roster::parse(&text("roster")).unwrap());
    let refuse = |edit: &dyn Fn(&mut Roster), error| {
        let mut r = roster.clone();
        edit(&mut r);
        assert_eq!(
            Marketplace::pinned(&genesis, &r.encode(), &text("policy")).map(drop),
            Err(error)
        );
    };
    refuse(&|r| r.marketplace = Hex([9; 32]), Invalid::Marketplace);
    refuse(&|r| r.members[0].key = Hex([9; 32]), Invalid::Roster);
    refuse(&|r| r.members[1].key = r.members[0].key, Invalid::Malformed);
    refuse(&|r| r.members[0].duties.reverse(), Invalid::Malformed);
    refuse(&|r| r.members[0].person = "P 1".into(), Invalid::Malformed);
    refuse(&|r| r.sequence = 2, Invalid::Malformed);
}

#[test]
fn a_comparison_code_covers_the_whole_request() {
    let sent: SignedEnrol = serde_json::from_value(vector("enrol", "join")).unwrap();
    let e = Enrol::parse(&sent.statement).unwrap();
    let mut swapped = e.clone();
    swapped.agent = public("driver");
    assert_ne!(
        comparison_code(e.digest()),
        comparison_code(swapped.digest())
    );
}

/// The enrolment is checked once and the admission may come much later.
#[test]
fn an_admission_cannot_outlive_its_enrolment() {
    let sent: SignedEnrol = serde_json::from_value(vector("enrol", "join")).unwrap();
    let e = Enrol::parse(&sent.statement).unwrap();
    let issued = Invitation {
        marketplace: e.marketplace,
        dna: e.dna,
        challenge: e.challenge,
    };
    let verified = sent.verify(&issued, NOW).unwrap();
    let admit = |expiry| {
        let s = Admit {
            domain: Admit::DOMAIN.into(),
            version: VERSION,
            marketplace: e.marketplace,
            roster: market().roster(),
            enrol: e.digest(),
            participant: 2,
            expiry,
        };
        SignedAdmit {
            statement: s.encode(),
            approval: Approval {
                key: public("approver-1"),
                signature: sign("approver-1", &s.approval().unwrap()),
            },
        }
    };
    let at = |expiry, now| {
        admit(expiry)
            .verify(&market(), &verified, &[], now)
            .map(drop)
    };
    // The admission is still valid here. Only the enrolment has lapsed.
    assert_eq!(at(e.expiry + 600, e.expiry - 1), Ok(()));
    assert_eq!(at(e.expiry + 600, e.expiry), Err(Invalid::Expired));
    // And the other way round.
    assert_eq!(at(e.expiry - 10, e.expiry - 11), Ok(()));
    assert_eq!(at(e.expiry - 10, e.expiry - 10), Err(Invalid::Expired));
}
