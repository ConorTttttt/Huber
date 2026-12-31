//! Runs the Market's own signing code against this library. Test only, never linked into it.
#![allow(dead_code)]
#[path = "../../../../crates/int01/src/agreement.rs"]
mod agreement;

use agreement::{Agreement, Registry};
use ed25519_dalek::{Signer, SigningKey};
use huber_mobile::{DiagnosticError, Role, Statement, verify_evidence, verify_statement};
use int02_protocol::{Terms, encode};

fn seed(n: u8) -> SigningKey {
    SigningKey::from_bytes(&[n; 32])
}
fn public(k: &SigningKey) -> String {
    hex::encode(k.verifying_key().to_bytes())
}

fn pending() -> (Agreement, Registry) {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../fixtures/signed-v2.json")).unwrap();
    let registry = Registry {
        keys: [2, 1, 4, 5, 6].map(|n| public(&seed(n))),
        signer: seed(3),
    };
    let terms = Terms::parse(fixture["terms"].as_str().unwrap()).unwrap();
    let agreement = Agreement {
        terms,
        consents: Default::default(),
        seal: None,
        acks: Default::default(),
    };
    (agreement, registry)
}

#[test]
fn market_evidence_verifies_here() {
    let (mut a, registry) = pending();
    for (driver, role, signer) in [(false, "passenger", seed(1)), (true, "driver", seed(2))] {
        let signature = hex::encode(signer.sign(a.terms.consent(role).as_bytes()).to_bytes());
        a.submit(driver, false, &signature).unwrap();
    }
    a.committed(&registry);
    let evidence = encode(a.evidence().unwrap());
    let result = verify_evidence(evidence, public(&seed(3)), public(&seed(2)));
    assert_eq!(result.unwrap().role, Role::Driver);
}

#[test]
fn both_verifiers_agree_on_every_altered_byte() {
    let (a, _) = pending();
    let good = seed(2)
        .sign(a.terms.consent("driver").as_bytes())
        .to_bytes();
    let statement = Statement::Consent { role: Role::Driver };
    let agree = |signature: String| {
        let market = a.clone().submit(true, false, &signature).is_ok();
        let mobile = verify_statement(encode(&a.terms), statement, signature);
        assert_eq!(market, mobile.is_ok());
        assert!(market || mobile == Err(DiagnosticError::InvalidSignature));
        market
    };
    assert!(agree(hex::encode(good)));
    assert!(agree(hex::encode_upper(good)));
    for i in 0..64 {
        let mut bad = good;
        bad[i] ^= 1;
        assert!(!agree(hex::encode(bad)));
    }
    for bad in [
        "",
        "0",
        "zz",
        &hex::encode(&good[..63]),
        &format!("{}00", hex::encode(good)),
    ] {
        assert!(!agree(bad.into()));
    }
}
