use super::*;

const OTHER_NONCE: &str = "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd";

fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}
fn trust() -> Trust {
    Trust {
        market: 1,
        epoch: 7,
        key_version: 1,
        key: key(7).verifying_key(),
    }
}
fn nonce() -> String {
    "ab".repeat(32)
}
fn outcome() -> Outcome {
    Outcome {
        id: "cmd-1".into(),
        command: digest(r#"{"id":"cmd-1"}"#),
        result: r#"{"error":null}"#.into(),
    }
}
fn head() -> Head {
    Head {
        domain: DOMAIN.into(),
        version: VERSION,
        market: 1,
        epoch: 7,
        sequence: 3,
        previous: "11".repeat(32),
        state: "22".repeat(32),
        outcome: Some(outcome().digest()),
        key_version: 1,
    }
}
fn receipt() -> Receipt {
    Receipt {
        outcome: outcome(),
        head: SignedHead::seal(&head(), &key(7)),
    }
}
fn next(h: &Head) -> Head {
    Head {
        sequence: h.sequence + 1,
        previous: h.digest(),
        outcome: None,
        ..h.clone()
    }
}

// Bytes, digests and signatures below were produced with node:crypto, not this crate.
// A change here breaks every retained head. Introduce a new version instead.
#[test]
fn independent_vector() {
    let h = head();
    let o = "71e01178da247ed6c24b71db5cf4bdd65772fcb6abcd32b29b841a4555d0c433";
    assert_eq!(
        h.encode(),
        format!(
            concat!(
                r#"{{"domain":"huber.head","version":1,"market":1,"epoch":7,"sequence":3,"#,
                r#""previous":"{}","state":"{}","outcome":"{}","key_version":1}}"#
            ),
            "11".repeat(32),
            "22".repeat(32),
            o
        )
    );
    assert_eq!(
        h.digest(),
        "0fa5fee861d4364d0a4cb39c8143b20b6af6ce85250aff04855079ca7c0a807e"
    );
    assert_eq!(
        hex::encode(trust().key.to_bytes()),
        "ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c"
    );
    assert_eq!(
        SignedHead::seal(&h, &key(7)).signature,
        "7b12e7b9263a60ee672f3eeb2bf7d6086002099bd12fa74df200ac2e8d793a2ea6314e63b6b529c526ee9057d1df84685b4a10dc6d796441baa459b86c6a0809"
    );
    assert_eq!(
        FreshHead::seal(&h, &nonce(), &key(7)).signature,
        "7ee98f7a9d541e05acdf99098459b4b4bdb9f4c32a00c35cd230df4017dd6c4d1bf15b118e84836f407edc32bfffecbaeab6ea50c8e68ff8c3cb108e408d3500"
    );
    assert_eq!(
        Evidence::seal(receipt(), vec![], &nonce(), &key(7)).signature,
        "4fca70bc67c22f152c0490ac3bf3068e05fb11d79a92e28651be7100e51b34f38880cab5818356066f8300700cfb7ceadab922a2cf2e436056f0453a2eb7df0f"
    );
}

#[test]
fn only_canonical_well_formed_heads_parse() {
    let text = head().encode();
    assert_eq!(Head::parse(&text), Ok(head()));
    for altered in [
        format!(" {text}"),
        text.replace("huber.head", "huber.ride"),
        text.replace(r#""version":1"#, r#""version":2"#),
        text.replace(r#""market":1"#, r#""market":0"#),
        text.replace(r#""epoch":7"#, r#""epoch":9007199254740992"#),
        text.replace(r#""sequence":3"#, r#""sequence":0"#),
        text.replace(r#""sequence":3"#, r#""sequence":3.0"#),
        text.replace(r#""key_version":1"#, r#""key_version":0"#),
        text.replace(r#""key_version":1"#, r#""key_version":1,"extra":1"#),
        text.replace(r#""epoch":7"#, r#""epoch":7,"epoch":7"#),
        text.replace(&"11".repeat(32), &genesis()),
        text.replace(&"22".repeat(32), &"AA".repeat(32)),
        text.replace(&"22".repeat(32), "22"),
        text.replace(&outcome().digest(), "x"),
    ] {
        assert_ne!(altered, text);
        assert_eq!(Head::parse(&altered), Err(Invalid::Malformed), "{altered}");
    }
    let first = Head {
        sequence: 0,
        previous: genesis(),
        outcome: None,
        ..head()
    };
    assert_eq!(Head::parse(&first.encode()), Ok(first.clone()));
    let text = first.encode();
    let omitted = text.replace(r#""outcome":null,"#, "");
    assert_ne!(omitted, text);
    assert_eq!(Head::parse(&omitted), Err(Invalid::Malformed));
    let claimed = Head {
        outcome: head().outcome,
        ..first
    };
    assert_eq!(Head::parse(&claimed.encode()), Err(Invalid::Malformed));
}

#[test]
fn signature_market_epoch_and_key_are_all_checked() {
    let good = SignedHead::seal(&head(), &key(7));
    assert_eq!(good.verify(&trust()), Ok(head()));
    let mut bad = vec![SignedHead::seal(&head(), &key(8)).signature];
    bad.push(good.signature.to_uppercase());
    bad.push(good.signature[2..].into());
    bad.push("00".repeat(64));
    for signature in bad {
        let forged = SignedHead {
            signature,
            ..good.clone()
        };
        assert_eq!(forged.verify(&trust()), Err(Invalid::Signature));
    }
    let edited = SignedHead {
        head: good.head.replace(&"22".repeat(32), &"23".repeat(32)),
        ..good.clone()
    };
    assert_eq!(edited.verify(&trust()), Err(Invalid::Signature));
    // Correctly signed by the trusted key, but for somewhere else.
    for i in 0..3 {
        let mut h = head();
        *[&mut h.market, &mut h.epoch, &mut h.key_version][i] += 1;
        let sealed = SignedHead::seal(&h, &key(7));
        assert_eq!(sealed.verify(&trust()), Err(Invalid::Binding));
    }
}

#[test]
fn signatures_do_not_cross_domains_or_purposes() {
    let k = key(7);
    let h = head();
    let d = h.digest();
    let o = outcome().digest();
    let messages = [
        encode((DOMAIN, 1, "committed", &d)),
        encode((DOMAIN, 1, "fresh", &d, nonce())),
        encode((DOMAIN, 1, "outcome", &d, &o, nonce())),
        encode(("huber.commit", 2, &d, 5, "Confirmed")),
        encode(("huber.other", 1, "committed", &d)),
        encode((DOMAIN, 2, "committed", &d)),
        h.encode(),
    ];
    for (i, message) in messages.iter().enumerate() {
        let signature = sign(&k, message);
        let committed = SignedHead {
            head: h.encode(),
            signature: signature.clone(),
        };
        let fresh = FreshHead {
            head: h.encode(),
            nonce: nonce(),
            signature: signature.clone(),
        };
        let evidence = Evidence {
            receipt: receipt(),
            links: vec![],
            nonce: nonce(),
            signature,
        };
        let checks = [
            committed.verify(&trust()),
            fresh.verify(&trust(), &nonce()),
            evidence.verify(&trust(), "cmd-1", &outcome().command, &nonce()),
        ];
        for (j, check) in checks.into_iter().enumerate() {
            assert_eq!(check.is_ok(), i == j, "message {i} as {j}");
        }
    }
}

#[test]
fn a_response_answers_one_nonce_only() {
    let fresh = FreshHead::seal(&head(), &nonce(), &key(7));
    assert_eq!(fresh.verify(&trust(), &nonce()), Ok(head()));
    assert_eq!(fresh.verify(&trust(), OTHER_NONCE), Err(Invalid::Nonce));
    let relabelled = FreshHead {
        nonce: OTHER_NONCE.into(),
        ..fresh
    };
    assert_eq!(
        relabelled.verify(&trust(), OTHER_NONCE),
        Err(Invalid::Signature)
    );
    assert_eq!(
        FreshHead::seal(&head(), "short", &key(7)).verify(&trust(), "short"),
        Err(Invalid::Nonce)
    );
}

#[test]
fn successors_must_link_directly() {
    let h = head();
    assert_eq!(next(&h).follows(&h), Ok(()));
    for i in 0..5 {
        let mut n = next(&h);
        match i {
            0 => n.previous = "33".repeat(32),
            1 => n.sequence += 1,
            2 => n.epoch += 1,
            3 => n.market += 1,
            _ => n.key_version += 1,
        }
        assert_eq!(n.follows(&h), Err(Invalid::Chain));
    }
    assert_eq!(h.follows(&h), Err(Invalid::Chain));
}

#[test]
fn receipt_and_evidence_bind_the_requested_outcome() {
    let r = receipt();
    let command = outcome().command;
    assert_eq!(r.verify(&trust(), "cmd-1", &command), Ok(head()));
    let mut changed = r.clone();
    changed.outcome.result = r#"{"error":"Busy"}"#.into();
    for (r, id, c) in [
        (&changed, "cmd-1", command.as_str()),
        (&r, "cmd-2", &command),
        (&r, "cmd-1", &genesis()),
    ] {
        assert_eq!(r.verify(&trust(), id, c), Err(Invalid::Outcome));
    }
    let second = next(&head());
    let third = next(&second);
    let seal = |links: &[&Head]| {
        let links = links.iter().map(|h| h.encode()).collect();
        Evidence::seal(r.clone(), links, &nonce(), &key(7)).verify(
            &trust(),
            "cmd-1",
            &command,
            &nonce(),
        )
    };
    assert_eq!(seal(&[]), Ok(head()));
    assert_eq!(seal(&[&second, &third]), Ok(third.clone()));
    assert_eq!(seal(&[&third]), Err(Invalid::Chain));
    assert_eq!(seal(&[&third, &second]), Err(Invalid::Chain));
    // Dropping the newest link does not leave a valid proof of an older current head.
    let mut cut = Evidence::seal(r, vec![second.encode(), third.encode()], &nonce(), &key(7));
    cut.links.pop();
    assert_eq!(
        cut.verify(&trust(), "cmd-1", &command, &nonce()),
        Err(Invalid::Signature)
    );
}
