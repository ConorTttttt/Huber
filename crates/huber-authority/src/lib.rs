//! AUTH-01 retained authority contract: signed heads, committed outcomes and their checks.
//!
//! No I/O, clock or booking rule lives here, so a client can verify without the Market.
//! A valid signature proves who signed a head. It never proves that the head is the latest
//! one: a signer restored from an old copy signs old state just as validly.
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{error::Error, fmt};

pub mod floor;
pub mod status;

pub const DOMAIN: &str = "huber.head";
pub const VERSION: u8 = 1;
const OUTCOME: &str = "huber.outcome";
/// Version 2 added `authorship`. No running mode ever wrote version 1.
const OUTCOME_VERSION: u8 = 2;
/// Integers must survive a JavaScript verifier unchanged.
const SAFE: u64 = 9_007_199_254_740_991;

fn encode(v: impl Serialize) -> String {
    serde_json::to_string(&v).unwrap()
}
/// Lowercase hexadecimal SHA-256 of exact bytes.
pub fn digest(bytes: &str) -> String {
    hex::encode(Sha256::digest(bytes.as_bytes()))
}
/// Binds a participant's signed statement and signature into the outcome they caused.
pub fn authorship(statement: &str, signature: &str) -> String {
    digest(&encode((statement, signature)))
}
fn lower_hex(s: &str, len: usize) -> bool {
    s.len() == len && s.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
}
/// Predecessor of the first head.
pub fn genesis() -> String {
    "0".repeat(64)
}

/// Why evidence was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Invalid {
    /// Not the canonical encoding, or a field is out of range.
    Malformed,
    /// Another market, epoch or signing-key version.
    Binding,
    Signature,
    /// Answers a different challenge.
    Nonce,
    /// The heads are not direct successors.
    Chain,
    /// The head commits a different outcome, or none.
    Outcome,
}

/// One committed revision. Its digest excludes any nonce, so successors do not depend on readers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Head {
    pub domain: String,
    pub version: u8,
    pub market: u64,
    pub epoch: u64,
    pub sequence: u64,
    pub previous: String,
    pub state: String,
    /// Digest of the one outcome this revision committed. Null for creation and clock steps.
    pub outcome: Option<String>,
    pub key_version: u64,
}

/// The revision a writer believes is current.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HeadRef {
    pub sequence: u64,
    pub digest: String,
}

impl Head {
    pub fn encode(&self) -> String {
        encode(self)
    }
    /// Accept only the one canonical encoding of a structurally valid head.
    pub fn parse(text: &str) -> Result<Self, Invalid> {
        let h: Self = serde_json::from_str(text).map_err(|_| Invalid::Malformed)?;
        (h.encode() == text
            && h.domain == DOMAIN
            && h.version == VERSION
            && [h.market, h.epoch, h.key_version]
                .iter()
                .all(|n| (1..=SAFE).contains(n))
            && h.sequence <= SAFE
            && lower_hex(&h.previous, 64)
            && lower_hex(&h.state, 64)
            && h.outcome.as_ref().is_none_or(|o| lower_hex(o, 64))
            && (h.sequence == 0) == (h.previous == genesis())
            && (h.sequence > 0 || h.outcome.is_none()))
        .then_some(h)
        .ok_or(Invalid::Malformed)
    }
    pub fn digest(&self) -> String {
        digest(&self.encode())
    }
    pub fn reference(&self) -> HeadRef {
        HeadRef {
            sequence: self.sequence,
            digest: self.digest(),
        }
    }
    /// Key versions must match too. Rotation needs its own authorised transition.
    pub fn follows(&self, previous: &Self) -> Result<(), Invalid> {
        (previous.sequence.checked_add(1) == Some(self.sequence)
            && self.previous == previous.digest()
            && (self.market, self.epoch, self.key_version)
                == (previous.market, previous.epoch, previous.key_version))
            .then_some(())
            .ok_or(Invalid::Chain)
    }
}

// Every signed message names the domain, version and purpose, so none can stand in for another.
fn committed_message(head: &str) -> String {
    encode((DOMAIN, VERSION, "committed", digest(head)))
}
fn fresh_message(head: &str, nonce: &str) -> String {
    encode((DOMAIN, VERSION, "fresh", digest(head), nonce))
}
fn outcome_message(head: &str, outcome: &str, nonce: &str) -> String {
    encode((DOMAIN, VERSION, "outcome", digest(head), outcome, nonce))
}
fn sign(key: &SigningKey, message: &str) -> String {
    hex::encode(key.sign(message.as_bytes()).to_bytes())
}

/// What a verifier already trusts. Obtain it separately from the evidence it checks.
#[derive(Clone, Debug)]
pub struct Trust {
    pub market: u64,
    pub epoch: u64,
    pub key_version: u64,
    pub key: VerifyingKey,
}
impl Trust {
    fn head(&self, text: &str) -> Result<Head, Invalid> {
        let h = Head::parse(text)?;
        ((h.market, h.epoch, h.key_version) == (self.market, self.epoch, self.key_version))
            .then_some(h)
            .ok_or(Invalid::Binding)
    }
    fn signature(&self, message: &str, signature: &str) -> Result<(), Invalid> {
        if !lower_hex(signature, 128) {
            return Err(Invalid::Signature);
        }
        let bytes = hex::decode(signature).map_err(|_| Invalid::Signature)?;
        let signature = Signature::from_slice(&bytes).map_err(|_| Invalid::Signature)?;
        self.key
            .verify_strict(message.as_bytes(), &signature)
            .map_err(|_| Invalid::Signature)
    }
}

/// 32 caller-chosen random bytes as lowercase hexadecimal.
pub fn is_nonce(s: &str) -> bool {
    lower_hex(s, 64)
}

/// A head as committed. Replayable by design, so it carries no freshness.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedHead {
    pub head: String,
    pub signature: String,
}
impl SignedHead {
    pub fn seal(head: &Head, key: &SigningKey) -> Self {
        let head = head.encode();
        Self {
            signature: sign(key, &committed_message(&head)),
            head,
        }
    }
    pub fn verify(&self, trust: &Trust) -> Result<Head, Invalid> {
        let head = trust.head(&self.head)?;
        trust.signature(&committed_message(&self.head), &self.signature)?;
        Ok(head)
    }
}

/// The signer's current head, bound to one caller's challenge.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FreshHead {
    pub head: String,
    pub nonce: String,
    pub signature: String,
}
impl FreshHead {
    pub fn seal(head: &Head, nonce: &str, key: &SigningKey) -> Self {
        let head = head.encode();
        Self {
            signature: sign(key, &fresh_message(&head, nonce)),
            head,
            nonce: nonce.into(),
        }
    }
    pub fn verify(&self, trust: &Trust, nonce: &str) -> Result<Head, Invalid> {
        let head = trust.head(&self.head)?;
        if !is_nonce(nonce) || self.nonce != nonce {
            return Err(Invalid::Nonce);
        }
        trust.signature(&fresh_message(&self.head, nonce), &self.signature)?;
        Ok(head)
    }
}

/// A journalled command result. A durable domain rejection is also an outcome.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Outcome {
    pub id: String,
    /// Digest of the canonical command.
    pub command: String,
    /// [`authorship`] of the statement and signature that the authority verified.
    pub authorship: String,
    /// Exact stored result bytes.
    pub result: String,
}
impl Outcome {
    pub fn encode(&self) -> String {
        #[derive(Serialize)]
        struct Record<'a> {
            domain: &'a str,
            version: u8,
            id: &'a str,
            command: &'a str,
            authorship: &'a str,
            result: String,
        }
        encode(Record {
            domain: OUTCOME,
            version: OUTCOME_VERSION,
            id: &self.id,
            command: &self.command,
            authorship: &self.authorship,
            result: digest(&self.result),
        })
    }
    pub fn digest(&self) -> String {
        digest(&self.encode())
    }
}

/// The original outcome and the head that committed it. Exact retries return identical bytes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Receipt {
    pub outcome: Outcome,
    pub head: SignedHead,
}
impl Receipt {
    /// Check against the ID and command digest the caller sent, never the ones it received.
    pub fn verify(&self, trust: &Trust, id: &str, command: &str) -> Result<Head, Invalid> {
        let head = self.head.verify(trust)?;
        (self.outcome.id == id
            && self.outcome.command == command
            && head.outcome.as_ref() == Some(&self.outcome.digest()))
        .then_some(head)
        .ok_or(Invalid::Outcome)
    }
}

/// An earlier outcome, linked head by head to the signer's current head.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Evidence {
    pub receipt: Receipt,
    /// Canonical heads after the committing one, ending at the current head.
    pub links: Vec<String>,
    pub nonce: String,
    pub signature: String,
}
impl Evidence {
    pub fn seal(receipt: Receipt, links: Vec<String>, nonce: &str, key: &SigningKey) -> Self {
        let current = links.last().unwrap_or(&receipt.head.head);
        let message = outcome_message(current, &receipt.outcome.digest(), nonce);
        Self {
            signature: sign(key, &message),
            receipt,
            links,
            nonce: nonce.into(),
        }
    }
    /// Returns the current head. Compare it with an independently kept one before relying on it.
    pub fn verify(
        &self,
        trust: &Trust,
        id: &str,
        command: &str,
        nonce: &str,
    ) -> Result<Head, Invalid> {
        let mut head = self.receipt.verify(trust, id, command)?;
        for link in &self.links {
            let next = trust.head(link)?;
            next.follows(&head)?;
            head = next;
        }
        if !is_nonce(nonce) || self.nonce != nonce {
            return Err(Invalid::Nonce);
        }
        let message = outcome_message(&head.encode(), &self.receipt.outcome.digest(), nonce);
        trust.signature(&message, &self.signature)?;
        Ok(head)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Submission {
    pub id: String,
    /// Digest of `command`.
    pub digest: String,
    pub expected: HeadRef,
    /// Canonical command bytes.
    pub command: String,
    /// Canonical `huber.command` statement naming this command and its author.
    pub statement: String,
    /// The author's agent signature. Nobody who relays a submission can supply it.
    pub signature: String,
}

/// Unsigned. None of these is evidence about committed history.
#[derive(Debug)]
pub enum Refusal {
    Malformed,
    /// This ID already committed a different command.
    Conflict,
    /// Another revision is current. Nothing was journalled, so the same ID can be retried.
    Stale,
    /// No such outcome in this store. Not proof that it never existed.
    Unknown,
    /// Not proved to come from the participant, or a retryable domain rejection. Deliberately
    /// not journalled, so a forged copy cannot use up a genuine command's ID.
    Rejected(String),
    /// Storage failed or is inconsistent. A write may have committed: retry the same submission.
    Unavailable(Box<dyn Error + Send + Sync>),
}
impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{self:?}")
    }
}
impl Error for Refusal {}

/// The writer that validates, commits and signs. It runs in the witness process.
pub trait RetainedAuthority {
    fn head(&mut self, nonce: &str) -> Result<FreshHead, Refusal>;
    fn submit(&mut self, submission: &Submission) -> Result<Receipt, Refusal>;
    fn outcome(&mut self, id: &str, nonce: &str) -> Result<Evidence, Refusal>;
}

#[cfg(test)]
mod tests;
