//! **Provisional.** Formats from the SEC-02 design whose acceptance rules are open decisions.
//!
//! These types reproduce the proposed bytes and check who signed them. Nothing here says that
//! enough people approved, that evidence is sufficient, or that a hold may be released.
use crate::statement::statement;
use crate::{
    Approval, Approver, Duty, Envelope, Hash, Invalid, Key, Marketplace, Member, Statement,
    counted, ensure,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Cause {
    Lost,
    Compromised,
    Planned,
}

statement!(
    /// Approval of a succession. The claimant's own request is [`crate::Enrol`] with
    /// [`crate::Purpose::Succeed`]. Threshold and recovery-key rule: D5. Objection period: D8.
    Succeed, "huber.succeed", [Recovery], Approver::With(Duty::Succeed), {
        marketplace: Hash,
        roster: Hash,
        participant: u64,
        from_version: u64,
        old_agent: Key,
        new_agent: Key,
        enrol: Hash,
        reason: Cause,
        obligations: Hash,
        observed: Hash,
        case: Hash,
        expiry: u64,
    }, |s| counted(&[s.participant, s.from_version, s.expiry]) && s.old_agent != s.new_agent
);

/// Phases as shown in the Market snapshot. Which of them allow a decision is not checked here.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum RidePhase {
    Recording,
    Confirmed,
    DriverEnRoute,
    DriverArrived,
    PickupVerified,
    InProgress,
    Halfway,
    Reported,
    Disputed,
}
/// `EndedSafely` must stay out of the code until decision D3 defines its evidence.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Decision {
    NoStart,
}

statement!(
    /// Approval of one adjudication decision. Adjudicators, threshold and evidence: D1, D2, D4.
    Resolve, "huber.resolve", [], Approver::With(Duty::Resolve), {
        marketplace: Hash,
        roster: Hash,
        epoch: u64,
        request: u64,
        agreement: Hash,
        revision: u64,
        phase: RidePhase,
        decision: Decision,
        observed: Hash,
        case: Hash,
        expiry: u64,
    }, |s| counted(&[s.epoch, s.request, s.revision, s.expiry])
);

statement!(
    /// A change of the Market's TLS certificate. Belongs to package 3.
    Endpoint, "huber.endpoint", [Device, Witness], Approver::Nobody, {
        marketplace: Hash,
        old: Hash,
        new: Hash,
        overlap_until: u64,
        sequence: u64,
    }, |s| counted(&[s.overlap_until, s.sequence]) && s.old != s.new
);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Claim {
    NoTravel,
    Ended,
    NotEnded,
    Unsafe,
}
statement!(
    /// A participant's evidence for a case. Never a command.
    Testimony, "huber.statement", [Agent], Approver::Nobody, {
        marketplace: Hash,
        epoch: u64,
        request: u64,
        agreement: Hash,
        participant: u64,
        agent_version: u64,
        claim: Claim,
        detail: Hash,
    }, |s| counted(&[s.epoch, s.request, s.participant, s.agent_version])
);

statement!(
    /// Authorship of a sealed vault archive. Belongs to package 5b.
    Archive, "huber.archive", [Agent], Approver::Nobody, {
        marketplace: Hash,
        participant: u64,
        agent_version: u64,
        generation: u64,
        archive: Hash,
        head: Hash,
    }, |s| counted(&[s.participant, s.agent_version, s.generation])
);

/// One adjudication or succession statement with the approvals collected for it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Case {
    pub statement: String,
    pub approvals: Vec<Approval>,
}
impl Envelope for Case {}

/// Statements that name the roster they were approved under.
pub trait Approvable: Statement {
    /// Marketplace, roster and expiry.
    fn context(&self) -> (Hash, Hash, u64);
}
impl Approvable for Succeed {
    fn context(&self) -> (Hash, Hash, u64) {
        (self.marketplace, self.roster, self.expiry)
    }
}
impl Approvable for Resolve {
    fn context(&self) -> (Hash, Hash, u64) {
        (self.marketplace, self.roster, self.expiry)
    }
}
impl Case {
    /// The statement and its genuine, eligible, distinct approvers. **Not a decision.**
    /// `barred` holds every participant key, past or present. The caller still needs a policy,
    /// and must compare the ride or binding, phase, revision and observed head itself.
    pub fn approvers<S: Approvable>(
        &self,
        market: &Marketplace,
        barred: &[Key],
        now: u64,
    ) -> Result<(S, Vec<Member>), Invalid> {
        let s = S::parse(&self.statement)?;
        let (marketplace, roster, expiry) = s.context();
        ensure(marketplace == market.id(), Invalid::Marketplace)?;
        ensure(roster == market.roster(), Invalid::Roster)?;
        ensure(!self.approvals.is_empty(), Invalid::Proofs)?;
        let mut found: Vec<Member> = Vec::new();
        for approval in &self.approvals {
            ensure(
                found.iter().all(|m| m.key != approval.key),
                Invalid::Approver,
            )?;
            found.push(market.approved(&s, approval, barred)?.clone());
        }
        ensure(now < expiry, Invalid::Expired)?;
        Ok((s, found))
    }
}
