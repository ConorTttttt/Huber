//! `huber.status` version 1: one participant's view, signed by the witness.
//!
//! The head alone does not say what a participant was shown, because a state digest can only be
//! recomputed by someone holding every row. This binds the exact view to that head.
use crate::{Invalid, Trust, digest, encode, floor::Attested, is_nonce, sign};
use ed25519_dalek::SigningKey;
use serde::{Deserialize, Serialize};

pub const DOMAIN: &str = "huber.status";
pub const VERSION: u8 = 1;

fn message(marketplace: &str, head: &str, actor: u64, view: &str, nonce: &str) -> String {
    let (head, view) = (digest(head), digest(view));
    encode((DOMAIN, VERSION, marketplace, head, actor, view, nonce))
}

/// Carries no marketplace: a verifier supplies the one it pinned.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedStatus {
    /// The head whose rows the view describes.
    pub head: String,
    pub actor: u64,
    /// Exact bytes of the view.
    pub view: String,
    pub nonce: String,
    pub signature: String,
}
impl SignedStatus {
    pub fn seal(
        head: String,
        marketplace: &str,
        actor: u64,
        view: String,
        nonce: &str,
        key: &SigningKey,
    ) -> Self {
        Self {
            signature: sign(key, &message(marketplace, &head, actor, &view, nonce)),
            head,
            actor,
            view,
            nonce: nonce.into(),
        }
    }
    /// Check against the participant and nonce the caller used, never the ones it received.
    pub fn verify(
        &self,
        trust: &Trust,
        marketplace: &str,
        actor: u64,
        nonce: &str,
    ) -> Result<Attested, Invalid> {
        trust.head(&self.head)?;
        if !is_nonce(nonce) || self.nonce != nonce {
            return Err(Invalid::Nonce);
        }
        // Another participant's view fails here, because the message names who asked.
        let message = message(marketplace, &self.head, actor, &self.view, nonce);
        trust.signature(&message, &self.signature)?;
        Ok(Attested {
            head: self.head.clone(),
            message,
            signature: self.signature.clone(),
        })
    }
}
