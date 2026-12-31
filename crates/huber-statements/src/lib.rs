//! SEC-02 signed participant statements: canonical bytes, digests and strict verification.
//!
//! No I/O, clock, storage or booking rule lives here. A verified statement proves that the
//! named key signed these exact bytes. It never proves that the booking authority accepted
//! them, that they are new, or that a ride changed. The caller supplies everything it trusts
//! from its own retained record, never from the message, and applies only what is returned.
mod command;
#[cfg(feature = "provisional")]
pub mod provisional;
mod statement;
mod verify;

pub use command::{Action, RideCommand};
pub use statement::*;
pub use verify::*;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de::Error as _};
use sha2::{Digest as _, Sha256};
use std::fmt;

pub const VERSION: u8 = 1;
/// Largest canonical statement or command, in bytes.
pub const MAX_STATEMENT: usize = 4096;
/// Largest transport envelope. Equals the request limit of the existing Market and bridge.
pub const MAX_ENVELOPE: usize = 8192;
/// Integers must survive a JavaScript verifier unchanged.
pub(crate) const SAFE: u64 = 9_007_199_254_740_991;

/// Why a message was refused. Nothing was accepted, and no refusal is evidence.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Invalid {
    TooLarge,
    /// Not the one canonical encoding, or a field is missing, unknown or out of range.
    Malformed,
    Marketplace,
    Dna,
    Epoch,
    Participant,
    /// This role, or this kind of signer, may not make this statement.
    Role,
    KeyVersion,
    CommandId,
    CommandDigest,
    /// Not a usable Ed25519 public key, or a key used where a different one is required.
    Key,
    Signature,
    /// A required signature is missing, or one is present that this statement does not use.
    Proofs,
    /// Genuine in every other respect, including its signatures. The authority may still return
    /// an outcome it already committed for these exact bytes.
    Expired,
    /// Not the challenge issued for this request, for example a replay.
    Challenge,
    /// Not the next value of the counter, for example a replay.
    Sequence,
    Certificate,
    Roster,
    /// Not the policy pinned by the roster and genesis, or its rules do not allow this.
    Policy,
    /// The approver is unknown, lacks the duty, repeats, or may not approve this case.
    Approver,
    /// The admission or approval names a different enrolment.
    Enrolment,
}
impl fmt::Display for Invalid {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for Invalid {}

pub(crate) fn ensure(ok: bool, error: Invalid) -> Result<(), Invalid> {
    ok.then_some(()).ok_or(error)
}

/// Fixed-length bytes with exactly one spelling: lowercase hexadecimal.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Hex<const N: usize>(pub [u8; N]);
/// SHA-256 of canonical bytes.
pub type Hash = Hex<32>;
/// Raw Ed25519 public key. Checked when it verifies a signature, not when it is parsed.
pub type Key = Hex<32>;
pub type Sig = Hex<64>;

impl<const N: usize> Hex<N> {
    pub fn parse(text: &str) -> Result<Self, Invalid> {
        let mut bytes = [0; N];
        ensure(
            !text.bytes().any(|c| c.is_ascii_uppercase())
                && hex::decode_to_slice(text, &mut bytes).is_ok(),
            Invalid::Malformed,
        )?;
        Ok(Self(bytes))
    }
}
impl<const N: usize> fmt::Display for Hex<N> {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(&hex::encode(self.0))
    }
}
impl<const N: usize> fmt::Debug for Hex<N> {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        fmt::Display::fmt(self, f)
    }
}
impl<const N: usize> Serialize for Hex<N> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(self)
    }
}
impl<'de, const N: usize> Deserialize<'de> for Hex<N> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(d)?).map_err(D::Error::custom)
    }
}

pub(crate) fn encode(value: &impl Serialize) -> String {
    serde_json::to_string(value).expect("statement types always serialize")
}
/// SHA-256 of exact bytes.
pub fn digest(text: &str) -> Hash {
    Hex(Sha256::digest(text.as_bytes()).into())
}
/// Accept only text that is its own canonical encoding.
pub(crate) fn canonical<T: Serialize + serde::de::DeserializeOwned>(
    text: &str,
) -> Result<T, Invalid> {
    ensure(text.len() <= MAX_STATEMENT, Invalid::TooLarge)?;
    let value: T = serde_json::from_str(text).map_err(|_| Invalid::Malformed)?;
    ensure(encode(&value) == text, Invalid::Malformed)?;
    Ok(value)
}
/// Counters and identifiers start at one.
pub(crate) fn counted(values: &[u64]) -> bool {
    values.iter().all(|n| (1..=SAFE).contains(n))
}
/// Short lowercase identifier. No escapes, so it has one JSON spelling.
pub(crate) fn label(text: &str, max: usize) -> bool {
    (1..=max).contains(&text.len())
        && text
            .bytes()
            .all(|c| matches!(c, b'a'..=b'z' | b'0'..=b'9' | b'-'))
}
