//! The history floor a participant keeps: the highest authority head it has verified itself.
//!
//! A signature shows who signed a head, never that it is the latest. A participant that remembers
//! one head can refuse every later answer that does not extend it. This module decides; the caller
//! must store the returned floor durably *before* it uses the answer. With no earlier head there is
//! nothing to compare, so a coherent older history is accepted on first contact.
use crate::{Evidence, Head, HeadRef, Invalid, Trust, digest, encode, lower_hex, status};
use ed25519_dalek::VerifyingKey;
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const DOMAIN: &str = "huber.floor";
pub const VERSION: u8 = 1;

/// What a participant pinned at setup. Never taken from a reply.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pin {
    /// Digest of the marketplace's genesis document.
    pub marketplace: String,
    pub market: u64,
    pub epoch: u64,
    pub key_version: u64,
    /// The witness's head key.
    pub key: String,
}
impl Pin {
    pub fn trust(&self) -> Result<Trust, Invalid> {
        if !lower_hex(&self.marketplace, 64) || !lower_hex(&self.key, 64) {
            return Err(Invalid::Malformed);
        }
        let bytes = hex::decode(&self.key).map_err(|_| Invalid::Malformed)?;
        let bytes = bytes.try_into().map_err(|_| Invalid::Malformed)?;
        Ok(Trust {
            market: self.market,
            epoch: self.epoch,
            key_version: self.key_version,
            key: VerifyingKey::from_bytes(&bytes).map_err(|_| Invalid::Malformed)?,
        })
    }
}

/// A head with the exact line that the witness signed over it. Anyone with the pin can check it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Attested {
    pub head: String,
    pub message: String,
    pub signature: String,
}
impl Attested {
    pub fn verify(&self, pin: &Pin) -> Result<Head, Invalid> {
        let trust = pin.trust()?;
        let head = trust.head(&self.head)?;
        let line: Vec<Value> =
            serde_json::from_str(&self.message).map_err(|_| Invalid::Malformed)?;
        // Both families carry the head digest fourth. The third is a purpose or the marketplace.
        let named = |domain: &str, version: u8, third: &[&str]| {
            line.first() == Some(&domain.into())
                && line.get(1) == Some(&version.into())
                && third.iter().any(|t| line.get(2) == Some(&(*t).into()))
        };
        if encode(&line) != self.message
            || !(named(crate::DOMAIN, crate::VERSION, &["outcome"])
                || named(status::DOMAIN, status::VERSION, &[&pin.marketplace]))
            || line.get(3) != Some(&digest(&self.head).into())
        {
            return Err(Invalid::Malformed);
        }
        trust.signature(&self.message, &self.signature)?;
        Ok(head)
    }
}

/// Why an answer was not accepted. The floor never changes on any of these.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refused {
    /// Not authentic, or not an answer to this question. Says nothing about the witness.
    Invalid(Invalid),
    /// Heads between the floor and the answer are missing. Any relay can cause this.
    Incomplete,
    /// Older than the floor, but asked before the floor got there. Ask again.
    Superseded,
    /// The witness answered a new question with a history shorter than one it had already signed.
    Rollback,
    /// The witness signed two different histories.
    Fork,
    /// This participant's own floor went backwards between asking and checking.
    Regressed,
}
impl From<Invalid> for Refused {
    fn from(e: Invalid) -> Self {
        Self::Invalid(e)
    }
}
impl Refused {
    /// Backed by the witness's own signatures, so no relay can cause it.
    pub fn is_conflict(self) -> bool {
        matches!(self, Self::Rollback | Self::Fork)
    }
}

/// One question: a new nonce, and the floor's sequence when that nonce was made.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Challenge {
    pub nonce: String,
    pub issued: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Floor {
    domain: String,
    version: u8,
    pin: Pin,
    /// Null only between deliberate creation and the first verified answer.
    head: Option<Attested>,
}

impl Floor {
    pub fn new(pin: Pin) -> Result<Self, Invalid> {
        pin.trust()?;
        Ok(Self {
            domain: DOMAIN.into(),
            version: VERSION,
            pin,
            head: None,
        })
    }
    pub fn encode(&self) -> String {
        encode(self)
    }
    /// A stored floor is checked like any other evidence. Another marketplace's is refused.
    pub fn parse(text: &str, pin: &Pin) -> Result<Self, Invalid> {
        let f: Self = serde_json::from_str(text).map_err(|_| Invalid::Malformed)?;
        if f.encode() != text || f.domain != DOMAIN || f.version != VERSION {
            return Err(Invalid::Malformed);
        }
        if f.pin != *pin {
            return Err(Invalid::Binding);
        }
        f.verified()?;
        Ok(f)
    }
    fn verified(&self) -> Result<Option<Head>, Invalid> {
        self.head.as_ref().map(|h| h.verify(&self.pin)).transpose()
    }
    pub fn attested(&self) -> Option<&Attested> {
        self.head.as_ref()
    }
    pub fn reference(&self) -> Result<Option<HeadRef>, Invalid> {
        Ok(self.verified()?.map(|h| h.reference()))
    }

    /// Check a status answer. `links` are the heads after the floor and before the answer's own.
    pub fn status(
        &self,
        asked: &Challenge,
        actor: u64,
        status: &status::SignedStatus,
        links: &[String],
    ) -> Result<Self, Refused> {
        let trust = self.pin.trust()?;
        let attested = status.verify(&trust, &self.pin.marketplace, actor, &asked.nonce)?;
        self.admit(asked, attested, links, &[])
    }

    /// Check an outcome. `links` are the heads after the floor and before the committing one.
    /// Omit `command` only when its bytes are no longer known: the ID alone still names its owner.
    pub fn outcome(
        &self,
        asked: &Challenge,
        id: &str,
        command: Option<&str>,
        evidence: &Evidence,
        links: &[String],
    ) -> Result<Self, Refused> {
        let outcome = &evidence.receipt.outcome;
        let command = command.unwrap_or(&outcome.command);
        let trust = self.pin.trust()?;
        // Only the last link is signed for this nonce. Cut short, that signature cannot match.
        let current = evidence.verify(&trust, id, command, &asked.nonce)?.encode();
        let attested = Attested {
            message: crate::outcome_message(&current, &outcome.digest(), &asked.nonce),
            head: current,
            signature: evidence.signature.clone(),
        };
        let mut inner = vec![evidence.receipt.head.head.clone()];
        inner.extend_from_slice(&evidence.links);
        inner.pop();
        self.admit(asked, attested, links, &inner)
    }

    fn admit(
        &self,
        asked: &Challenge,
        attested: Attested,
        links: &[String],
        inner: &[String],
    ) -> Result<Self, Refused> {
        let tip = attested.verify(&self.pin)?;
        let floor = self.verified()?;
        if asked.issued > floor.as_ref().map(|f| f.sequence) {
            return Err(Refused::Regressed);
        }
        if let Some(floor) = floor {
            if tip.sequence < floor.sequence {
                // A delayed answer is older too. Only one asked for after this floor proves more.
                return Err(if asked.issued.is_some_and(|at| tip.sequence < at) {
                    Refused::Rollback
                } else {
                    Refused::Superseded
                });
            }
            let chain: Vec<&str> = links.iter().chain(inner).map(String::as_str).collect();
            extends(&self.pin, &floor, &chain, tip)?;
        }
        Ok(Self {
            head: Some(attested),
            ..self.clone()
        })
    }
}

/// Whether the history that ends at `tip` contains `floor`. `tip` must already be authentic: the
/// hash links carry its signature back to every earlier head, so a difference is the witness's own.
fn extends(pin: &Pin, floor: &Head, chain: &[&str], tip: Head) -> Result<(), Refused> {
    let trust = pin.trust()?;
    let mut next = tip;
    for link in chain.iter().rev() {
        if next.sequence <= floor.sequence {
            break;
        }
        let head = trust.head(link)?;
        if head.sequence.checked_add(1) != Some(next.sequence) {
            return Err(Refused::Incomplete);
        }
        next.follows(&head)?;
        next = head;
    }
    let found = if next.sequence == floor.sequence {
        next.digest()
    } else if floor.sequence.checked_add(1) == Some(next.sequence) {
        next.previous
    } else {
        return Err(Refused::Incomplete);
    };
    (found == floor.digest()).then_some(()).ok_or(Refused::Fork)
}

/// Compare what two participants were each shown. `links` are the heads between the two. Neither
/// can learn of a split alone while the witness keeps both stories consistent.
pub fn compare(
    pin: &Pin,
    mine: &Attested,
    theirs: &Attested,
    links: &[String],
) -> Result<(), Refused> {
    let (mut low, mut high) = (mine.verify(pin)?, theirs.verify(pin)?);
    if low.sequence > high.sequence {
        std::mem::swap(&mut low, &mut high);
    }
    let chain: Vec<&str> = links.iter().map(String::as_str).collect();
    extends(pin, &low, &chain, high)
}
