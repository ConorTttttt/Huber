//! HC02 v1. Signed wire objects have one exact compact JSON representation.
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const EPOCH: u32 = 7;
pub const MARKET: u32 = 1;
pub fn hash(text: &str) -> String {
    hex::encode(Sha256::digest(text.as_bytes()))
}
pub fn encode<T: Serialize>(v: &T) -> String {
    serde_json::to_string(v).expect("wire struct")
}
pub fn parse<T: DeserializeOwned + Serialize>(text: &str) -> Result<T, String> {
    let v = serde_json::from_str(text).map_err(|_| "bad schema")?;
    if encode(&v) != text {
        return Err("noncanonical".into());
    }
    Ok(v)
}
pub fn key(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

#[derive(Clone, Serialize, Deserialize, Debug, Eq, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Terms {
    pub domain: String,
    pub version: u8,
    pub market: u32,
    pub request: u32,
    pub passenger: String,
    pub driver: String,
    pub quote: String,
    pub minor: u32,
    pub expires: u64,
    pub note: String,
}
impl Terms {
    pub fn validate(&self) -> bool {
        self.domain == "hc02.terms"
            && self.version == 1
            && self.market == MARKET
            && self.request > 0
            && self.passenger != self.driver
            && key(&self.passenger)
            && key(&self.driver)
            && key(&self.quote)
            && self.minor > 0
            && self.expires <= 9007199254740991
            && self.note.len() <= 512
            && self.note.bytes().all(|b| b.is_ascii_graphic() || b == 32)
    }
    pub fn consent(&self, role: &str) -> String {
        encode(&("hc02.consent", 1, role, hash(&encode(self))))
    }
    pub fn receipt(&self, authority: &str, revision: u64) -> String {
        self.bound_receipt(authority, revision, &hash(&encode(self)))
    }
    pub fn bound_receipt(&self, authority: &str, revision: u64, digest: &str) -> String {
        encode(&(
            "hc02.receipt",
            1,
            self.market,
            format!("{}-{}-{}", self.market, EPOCH, self.request),
            self.request,
            &self.passenger,
            &self.driver,
            digest,
            &self.quote,
            authority,
            EPOCH,
            revision,
            self.expires,
            "Confirmed",
        ))
    }
}
pub fn completion(receipt: &str, state: &str) -> String {
    encode(&("hc02.completion", 1, state, hash(receipt)))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Intent {
    pub terms: String,
    pub passenger: String,
    pub driver: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Seal {
    pub receipt: String,
    pub signature: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Evidence {
    pub intent: Intent,
    pub seal: Seal,
    pub report: String,
    pub decision: String,
    pub response: String,
}
