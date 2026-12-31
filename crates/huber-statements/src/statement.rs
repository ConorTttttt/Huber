//! Statement types in signed field order. Changing any bytes needs a new version.
use crate::{Hash, Invalid, Key, VERSION, canonical, counted, digest, encode, ensure, label};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::collections::BTreeSet;

/// Which kind of key signs a possession or authorship line.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Signer {
    /// The participant's agent key. The only key that can express a participant's decision.
    Agent,
    /// A TLS device key. Proves possession of a certificate and never consents to anything.
    Device,
    Recovery,
    Witness,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Duty {
    Enrol,
    Resolve,
    Succeed,
    Roster,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Passenger,
    Driver,
}

/// Which roster members may approve a kind of statement.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Approver {
    Nobody,
    Anyone,
    With(Duty),
}

/// One canonical, domain-separated statement.
///
/// Nobody signs these bytes directly. A signer signs [`Statement::proof`] and an independent
/// approver signs [`Statement::approval`]. Both name the digest, and neither can be read as a
/// v2 agreement, AUTH-01 head or session message.
pub trait Statement: Serialize + DeserializeOwned {
    const DOMAIN: &'static str;
    /// The only kinds of key that may sign a proof of this statement.
    const SIGNERS: &'static [Signer];
    const APPROVER: Approver;
    fn header(&self) -> (&str, u8);
    /// Field rules that need nothing beyond the statement itself.
    fn well_formed(&self) -> bool;

    fn parse(text: &str) -> Result<Self, Invalid> {
        let value: Self = canonical(text)?;
        ensure(value.valid(), Invalid::Malformed)?;
        Ok(value)
    }
    fn valid(&self) -> bool {
        self.header() == (Self::DOMAIN, VERSION) && self.well_formed()
    }
    fn encode(&self) -> String {
        encode(self)
    }
    fn digest(&self) -> Hash {
        digest(&self.encode())
    }
    /// The exact line a possession or authorship signature covers. Refuses invalid statements
    /// and the wrong kind of signer, so a local signer cannot be talked into either.
    fn proof(&self, signer: Signer) -> Result<String, Invalid> {
        ensure(self.valid(), Invalid::Malformed)?;
        ensure(Self::SIGNERS.contains(&signer), Invalid::Role)?;
        Ok(encode(&("huber.proof", VERSION, signer, self.digest())))
    }
    /// The exact line an independent approver signs. It repeats the domain, so an approval for
    /// one kind of statement cannot count for another.
    fn approval(&self) -> Result<String, Invalid> {
        ensure(self.valid(), Invalid::Malformed)?;
        ensure(Self::APPROVER != Approver::Nobody, Invalid::Approver)?;
        Ok(encode(&(
            "huber.approve",
            VERSION,
            Self::DOMAIN,
            self.digest(),
        )))
    }
}

/// Declares a statement with its two header fields first, as signed.
macro_rules! statement {
    ($(#[$doc:meta])* $name:ident, $domain:literal, [$($signer:ident),*], $approver:expr,
     { $($(#[$field_doc:meta])* $field:ident: $ty:ty),* $(,)? }, |$s:ident| $rule:expr) => {
        $(#[$doc])*
        #[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
        #[serde(deny_unknown_fields)]
        pub struct $name {
            pub domain: String,
            pub version: u8,
            $($(#[$field_doc])* pub $field: $ty,)*
        }
        impl $crate::Statement for $name {
            const DOMAIN: &'static str = $domain;
            const SIGNERS: &'static [$crate::Signer] = &[$($crate::Signer::$signer),*];
            const APPROVER: $crate::Approver = $approver;
            fn header(&self) -> (&str, u8) {
                (&self.domain, self.version)
            }
            fn well_formed(&self) -> bool {
                let $s = self;
                $rule
            }
        }
    };
}
#[cfg(feature = "provisional")]
pub(crate) use statement;

statement!(
    /// The unique name of one marketplace. Not signed: compared out of band, then pinned.
    Genesis, "huber.genesis", [], Approver::Nobody, {
        market: u64,
        /// The v2 receipt key pinned in the DNA.
        authority: Key,
        witness: Key,
        /// Digest of the founding member list.
        members: Hash,
        /// Digest of the founding [`Policy`].
        policy: Hash,
        salt: Hash,
    }, |s| counted(&[s.market]) && s.authority != s.witness
);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Member {
    pub key: Key,
    /// Labels, not legal names.
    pub person: String,
    pub organisation: String,
    /// Ascending in the order of [`Duty`], without repeats.
    pub duties: Vec<Duty>,
}

/// What a rule allows. A build without the `provisional` feature does not know the undecided
/// actions, so it refuses to pin a policy that names one.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Governed {
    Admit,
    ReplaceDevice,
    #[cfg(feature = "provisional")]
    Reinstate,
    #[cfg(feature = "provisional")]
    ReinstateTheft,
    #[cfg(feature = "provisional")]
    SucceedPlanned,
    #[cfg(feature = "provisional")]
    SucceedLost,
    #[cfg(feature = "provisional")]
    SucceedTheft,
    #[cfg(feature = "provisional")]
    ResolveNoStart,
    #[cfg(feature = "provisional")]
    Roster,
}
/// Extra evidence that a rule depends on.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Support {
    Recovery,
    NoTravel,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Rule {
    pub action: Governed,
    pub with: Option<Support>,
    pub approvals: u8,
    /// How many different organisations those approvals must come from.
    pub organisations: u8,
}

statement!(
    /// The approval rules. Not signed: its digest is in the roster, and for the founding roster
    /// also in the genesis. An action without a rule is refused.
    Policy, "huber.policy", [], Approver::Nobody, {
        rules: Vec<Rule>,
    }, |s| (1..=16).contains(&s.rules.len())
        && s.rules.windows(2).all(|r| (r[0].action, r[0].with) < (r[1].action, r[1].with))
        && s.rules
            .iter()
            .all(|r| (1..=16).contains(&r.approvals) && (1..=r.approvals).contains(&r.organisations))
);

statement!(
    /// Who may approve. The rule for replacing one is an open decision, so no function here
    /// accepts a replacement.
    Roster, "huber.roster", [], Approver::With(Duty::Roster), {
        marketplace: Hash,
        sequence: u64,
        previous: Hash,
        members: Vec<Member>,
        /// Digest of the [`Policy`] in force.
        policy: Hash,
    }, |s| counted(&[s.sequence])
        && (s.sequence == 1) == (s.previous.0 == [0; 32])
        && (1..=16).contains(&s.members.len())
        && s.members.iter().map(|m| m.key).collect::<BTreeSet<_>>().len() == s.members.len()
        && s.members.iter().all(|m| {
            label(&m.person, 32)
                && label(&m.organisation, 32)
                && !m.duties.is_empty()
                && m.duties.windows(2).all(|d| d[0] < d[1])
        })
);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Purpose {
    Join,
    /// A claim to an existing participant number. It grants nothing by itself.
    Succeed,
}

statement!(
    /// A request to bind new keys, signed by every key it names. Also the succession request.
    Enrol, "huber.enrol", [Agent, Device, Recovery], Approver::Nobody, {
        marketplace: Hash,
        dna: Hash,
        purpose: Purpose,
        /// Null when joining. The existing number when succeeding.
        participant: Option<u64>,
        role: Role,
        agent: Key,
        /// SHA-256 of the DER certificate.
        device: Hash,
        recovery: Option<Key>,
        challenge: Hash,
        expiry: u64,
    }, |s| counted(&[s.expiry])
        && match s.purpose {
            Purpose::Join => s.participant.is_none(),
            Purpose::Succeed => s.participant.is_some_and(|n| counted(&[n])),
        }
        && s.recovery != Some(s.agent)
);

statement!(
    /// An approver's admission of one exact enrolment.
    Admit, "huber.admit", [], Approver::With(Duty::Enrol), {
        marketplace: Hash,
        roster: Hash,
        enrol: Hash,
        participant: u64,
        expiry: u64,
    }, |s| counted(&[s.participant, s.expiry])
);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DeviceAction {
    /// Same device, before expiry. Needs no person.
    Renew,
    /// Lost, expired or exposed device key. Needs an approver.
    Replace,
}

statement!(
    /// A new certificate for an unchanged agent key.
    DeviceChange, "huber.device", [Agent, Device], Approver::With(Duty::Enrol), {
        marketplace: Hash,
        participant: u64,
        agent_version: u64,
        action: DeviceAction,
        old: Hash,
        new: Hash,
        /// When the old certificate stops working. Zero for a replacement.
        overlap_until: u64,
        challenge: Hash,
        expiry: u64,
    }, |s| counted(&[s.participant, s.agent_version, s.expiry])
        && s.old != s.new
        && match s.action {
            DeviceAction::Renew => counted(&[s.overlap_until]),
            DeviceAction::Replace => s.overlap_until == 0,
        }
);

/// `active` is deliberately absent. Who may reinstate after suspected theft is undecided.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Suspended,
}
/// Provisional list. The design gives one example and no complete list.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Reason {
    ReportedLost,
    ReportedStolen,
    UnexplainedActivity,
}

statement!(
    /// A restriction. One authorised signature is enough. It never releases a hold.
    Standing, "huber.standing", [Agent, Recovery], Approver::Anyone, {
        marketplace: Hash,
        participant: u64,
        agent_version: u64,
        sequence: u64,
        state: State,
        reason: Reason,
        expiry: u64,
    }, |s| counted(&[s.participant, s.agent_version, s.sequence, s.expiry])
);

statement!(
    /// Authorship of one exact ride command.
    CommandAuthorship, "huber.command", [Agent], Approver::Nobody, {
        marketplace: Hash,
        participant: u64,
        agent_version: u64,
        role: Role,
        /// The command's own ID, repeated so that both can be compared.
        id: String,
        /// Digest of the exact command bytes.
        command: Hash,
    }, |s| counted(&[s.participant, s.agent_version]) && label(&s.id, 80)
);
