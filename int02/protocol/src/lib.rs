//! HC-02 compact JSON, with a new domain and real Market epoch and revision.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
pub fn encode(v: impl Serialize) -> String {
    serde_json::to_string(&v).unwrap()
}
pub fn digest(v: impl Serialize) -> String {
    hex::encode(Sha256::digest(encode(v).as_bytes()))
}
pub fn key(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Terms {
    pub domain: String,
    pub version: u8,
    pub market: u64,
    pub epoch: u64,
    pub request: u64,
    pub reservation: String,
    pub passenger: String,
    pub driver: String,
    pub quote: String,
    pub authority: String,
    pub revision: u64,
    pub expiry: u64,
    pub outcome: String,
}
impl Terms {
    pub fn parse(text: &str) -> Option<Self> {
        let t: Self = serde_json::from_str(text).ok()?;
        (encode(&t) == text
            && t.domain == "huber.ride"
            && t.version == 2
            && t.market == 1
            && t.request > 0
            && t.epoch > 0
            && t.reservation == format!("{}-{}-{}", t.market, t.epoch, t.request)
            && t.passenger != t.driver
            && [&t.passenger, &t.driver, &t.authority, &t.quote]
                .iter()
                .all(|k| key(k))
            && t.revision == 5
            && t.outcome == "Confirmed")
            .then_some(t)
    }
    pub fn consent(&self, role: &str) -> String {
        encode(("huber.consent", 2, role, digest(self)))
    }
    pub fn receipt(&self) -> String {
        encode((
            "huber.commit",
            2,
            digest(self),
            self.revision,
            &self.outcome,
        ))
    }
    pub fn retained(&self, role: &str) -> String {
        encode(("huber.retained", 2, role, self.receipt()))
    }
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Evidence {
    pub terms: String,
    pub passenger: String,
    pub driver: String,
    pub seal: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_bytes() {
        let t = Terms {
            domain: "huber.ride".into(),
            version: 2,
            market: 1,
            epoch: 7,
            request: 42,
            reservation: "1-7-42".into(),
            passenger: "11".repeat(32),
            driver: "22".repeat(32),
            quote: "33".repeat(32),
            authority: "44".repeat(32),
            revision: 5,
            expiry: 100,
            outcome: "Confirmed".into(),
        };
        let s = encode(&t);
        // Vector produced outside Rust. Changing it orphans every retained agreement, so
        // introduce a new version instead of editing these bytes.
        let expected = format!(
            concat!(
                r#"{{"domain":"huber.ride","version":2,"market":1,"epoch":7,"request":42,"#,
                r#""reservation":"1-7-42","passenger":"{}","driver":"{}","quote":"{}","#,
                r#""authority":"{}","revision":5,"expiry":100,"outcome":"Confirmed"}}"#
            ),
            t.passenger, t.driver, t.quote, t.authority
        );
        let hash = "1745a9765675faeb918dbe7eb8d45bef8d15edce135f0c9b4d912a5149889b35";
        assert_eq!(s, expected);
        assert_eq!(digest(&t), hash);
        assert_eq!(
            t.consent("driver"),
            format!(r#"["huber.consent",2,"driver","{hash}"]"#)
        );
        let receipt = format!(r#"["huber.commit",2,"{hash}",5,"Confirmed"]"#);
        assert_eq!(t.receipt(), receipt);
        assert_eq!(
            t.retained("passenger"),
            encode(("huber.retained", 2, "passenger", receipt))
        );
        assert_eq!(Terms::parse(&s), Some(t.clone()));
        for altered in [
            format!(" {s}"),
            s.replace("huber.ride", "other"),
            s.replace("1-7-42", "1-8-42"),
            s.replace("version\":2", "version\":3"),
        ] {
            assert!(Terms::parse(&altered).is_none())
        }
        assert_ne!(t.consent("driver"), t.consent("passenger"));
    }
}
