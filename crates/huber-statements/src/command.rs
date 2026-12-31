//! The existing INT-01 command bytes, read strictly. This is a mirror, not a new format:
//! field order and omitted fields match `Command` in `crates/int01/src/authority.rs`.
use crate::{Hash, Invalid, Role, Sig, canonical, counted, digest, encode, ensure, label};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Action {
    Available,
    Away,
    Request,
    Accept,
    Decline,
    Cancel,
    Sign,
    Retain,
    Approach,
    Arrive,
    Verify,
    Start,
    Progress,
    Report,
    Acknowledge,
    Dispute,
}
use Action::*;

impl Action {
    pub const ALL: [Self; 16] = [
        Available,
        Away,
        Request,
        Accept,
        Decline,
        Cancel,
        Sign,
        Retain,
        Approach,
        Arrive,
        Verify,
        Start,
        Progress,
        Report,
        Acknowledge,
        Dispute,
    ];
    /// The Market's existing assignment of actions. Exhaustive, so a new action needs a choice.
    pub fn allowed(self, role: Role) -> bool {
        match self {
            Sign | Retain => true,
            Available | Away | Accept | Decline | Approach | Arrive | Start | Progress | Report => {
                role == Role::Driver
            }
            Request | Cancel | Verify | Acknowledge | Dispute => role == Role::Passenger,
        }
    }
    /// Actions the Market refuses after `expiry`. Later ride steps may arrive late from an
    /// offline queue, so for those only the exact revision prevents reuse.
    pub fn expires(self) -> bool {
        matches!(self, Available | Away | Request | Accept | Decline | Cancel)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RideCommand {
    /// `<actor>-<uuid>`, or `retain-<actor>-<agreement digest>` for `Retain`.
    pub id: String,
    /// The participant number.
    pub actor: u64,
    /// Zero only for `Available` and `Away`.
    pub request: u64,
    pub revision: u64,
    pub action: Action,
    pub epoch: u64,
    pub market: u64,
    pub expiry: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub driver: Option<u64>,
    /// The separate v2 consent or retention signature, for `Sign` and `Retain` only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature: Option<Sig>,
    pub route: Option<[String; 2]>,
    pub quote_digest: Option<Hash>,
}

impl RideCommand {
    pub fn encode(&self) -> String {
        encode(self)
    }
    pub fn digest(&self) -> Hash {
        digest(&self.encode())
    }
    pub fn parse(text: &str) -> Result<Self, Invalid> {
        let c: Self = canonical(text)?;
        // Outcomes share one ID space. Without an owner in the ID, one participant could
        // commit another's retention ID first and leave both people held.
        ensure(c.owns_id(), Invalid::CommandId)?;
        ensure(c.well_formed(), Invalid::Malformed)?;
        Ok(c)
    }
    fn owns_id(&self) -> bool {
        if self.action == Retain {
            return self
                .id
                .strip_prefix(&format!("retain-{}-", self.actor))
                .is_some_and(|d| Hash::parse(d).is_ok());
        }
        self.id
            .strip_prefix(&format!("{}-", self.actor))
            .is_some_and(uuid)
    }
    fn well_formed(&self) -> bool {
        let presence = matches!(self.action, Available | Away);
        let request = self.action == Request;
        counted(&[self.actor, self.epoch, self.market, self.expiry])
            && self.revision <= crate::SAFE
            && if presence {
                self.request == 0
            } else {
                counted(&[self.request])
            }
            && (!(presence || request) || self.revision == 0)
            && self.signature.is_some() == matches!(self.action, Sign | Retain)
            && self.route.is_some() == request
            && self
                .route
                .as_ref()
                .is_none_or(|[from, to]| from != to && label(from, 32) && label(to, 32))
            && (!request || self.quote_digest.is_some())
            && self.driver.is_none_or(|d| request && counted(&[d]))
    }
}

fn uuid(text: &str) -> bool {
    text.len() == 36
        && text.bytes().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                c == b'-'
            } else {
                matches!(c, b'0'..=b'9' | b'a'..=b'f')
            }
        })
}
