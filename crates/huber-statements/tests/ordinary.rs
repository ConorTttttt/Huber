//! The build every ordinary consumer gets, without provisional formats.
#![cfg(not(feature = "provisional"))]
use huber_statements::{Invalid, Policy, Statement};

#[test]
fn undecided_policy_actions_are_unknown() {
    let policy = |action| {
        format!(
            r#"{{"domain":"huber.policy","version":1,"rules":[{{"action":"{action}","with":null,"approvals":1,"organisations":1}}]}}"#
        )
    };
    assert!(Policy::parse(&policy("admit")).is_ok());
    assert!(Policy::parse(&policy("replace-device")).is_ok());
    for action in ["reinstate", "succeed-lost", "resolve-no-start", "roster"] {
        assert_eq!(Policy::parse(&policy(action)), Err(Invalid::Malformed));
    }
}
