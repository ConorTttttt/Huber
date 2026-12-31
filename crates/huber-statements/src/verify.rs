//! Signature checks and the bindings each statement needs.
use crate::{
    Admit, Approver, CommandAuthorship, DeviceAction, DeviceChange, Enrol, Genesis, Governed, Hash,
    Invalid, Key, MAX_ENVELOPE, Member, Policy, Purpose, RideCommand, Role, Roster, Sig, Signer,
    Standing, Statement, digest, encode, ensure,
};
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::ops::Deref;
use x509_cert::{
    Certificate,
    der::{Decode, Encode, asn1::ObjectIdentifier},
};

const ED25519: ObjectIdentifier = ObjectIdentifier::new_unwrap("1.3.101.112");

/// Strict Ed25519: canonical key and scalar, no small-order key or nonce point.
fn check(key: &Key, message: &str, signature: &Sig) -> Result<(), Invalid> {
    let point = VerifyingKey::from_bytes(&key.0).map_err(|_| Invalid::Key)?;
    // Decoding alone tolerates a second spelling of some points, which would make one key two.
    ensure(
        !point.is_weak() && point.to_edwards().compress().0 == key.0,
        Invalid::Key,
    )?;
    point
        .verify_strict(message.as_bytes(), &Signature::from_bytes(&signature.0))
        .map_err(|_| Invalid::Signature)
}

fn proved<S: Statement>(s: &S, by: Signer, key: &Key, signature: &Sig) -> Result<(), Invalid> {
    check(key, &s.proof(by)?, signature)
}

/// Parse a bounded transport envelope. Envelopes are not signed, only their contents are.
pub fn envelope<T: Envelope>(text: &str) -> Result<T, Invalid> {
    ensure(text.len() <= MAX_ENVELOPE, Invalid::TooLarge)?;
    serde_json::from_str(text).map_err(|_| Invalid::Malformed)
}
pub trait Envelope: Serialize + DeserializeOwned {}

/// A statement whose signatures were checked. Only this crate can create one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Verified<T>(T);
impl<T> Deref for Verified<T> {
    type Target = T;
    fn deref(&self) -> &T {
        &self.0
    }
}

/// A TLS certificate's fingerprint and the key inside it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Device {
    pub fingerprint: Hash,
    pub key: Key,
}
impl Device {
    /// Reads the key from the certificate itself, so neither can be swapped alone. This does not
    /// check validity dates or an issuer: a self-signed device certificate is trusted by pin.
    pub fn from_certificate(der: &[u8]) -> Result<Self, Invalid> {
        use sha2::{Digest, Sha256};
        let cert = Certificate::from_der(der).map_err(|_| Invalid::Certificate)?;
        let info = &cert.tbs_certificate.subject_public_key_info;
        let key = info.subject_public_key.as_bytes();
        ensure(
            cert.to_der().is_ok_and(|again| again == der)
                && info.algorithm.oid == ED25519
                && info.algorithm.parameters.is_none(),
            Invalid::Certificate,
        )?;
        Ok(Self {
            fingerprint: crate::Hex(Sha256::digest(der).into()),
            key: crate::Hex(
                key.and_then(|k| k.try_into().ok())
                    .ok_or(Invalid::Certificate)?,
            ),
        })
    }
    fn from_hex(text: &str) -> Result<Self, Invalid> {
        let der = hex::decode(text).map_err(|_| Invalid::Certificate)?;
        ensure(hex::encode(&der) == text, Invalid::Certificate)?;
        Self::from_certificate(&der)
    }
}

/// One marketplace as the verifier has pinned it.
#[derive(Clone, Debug)]
pub struct Marketplace {
    id: Hash,
    genesis: Genesis,
    roster: Roster,
    policy: Policy,
}
impl Marketplace {
    /// A founding roster's members and policy are checked against the genesis. A later one must come from the
    /// verifier's own retained history, because the rule for replacing a roster is undecided.
    pub fn pinned(genesis: &str, roster: &str, policy: &str) -> Result<Self, Invalid> {
        let (id, genesis) = (digest(genesis), Genesis::parse(genesis)?);
        let roster = Roster::parse(roster)?;
        ensure(roster.marketplace == id, Invalid::Marketplace)?;
        ensure(
            roster.sequence > 1 || digest(&encode(&roster.members)) == genesis.members,
            Invalid::Roster,
        )?;
        ensure(
            roster.policy == digest(policy)
                && (roster.sequence > 1 || roster.policy == genesis.policy),
            Invalid::Policy,
        )?;
        Ok(Self {
            id,
            genesis,
            roster,
            policy: Policy::parse(policy)?,
        })
    }
    pub fn id(&self) -> Hash {
        self.id
    }
    pub fn roster(&self) -> Hash {
        self.roster.digest()
    }
    fn number(&self) -> u64 {
        self.genesis.market
    }
    /// The envelopes here carry one approval. A rule that asks for more is not met by it.
    fn one_approval_suffices(&self, action: Governed) -> Result<(), Invalid> {
        let rule = self
            .policy
            .rules
            .iter()
            .find(|r| r.action == action && r.with.is_none());
        ensure(rule.is_some_and(|r| r.approvals == 1), Invalid::Policy)
    }
    fn reserved(&self, key: &Key) -> bool {
        [self.genesis.authority, self.genesis.witness].contains(key)
            || self.roster.members.iter().any(|m| m.key == *key)
    }
    /// One approval by an eligible member who is not barred from this case. The Market's receipt
    /// key and the witness are always barred. Whether one is enough is the caller's policy.
    pub(crate) fn approved<S: Statement>(
        &self,
        s: &S,
        by: &Approval,
        barred: &[Key],
    ) -> Result<&Member, Invalid> {
        let line = s.approval()?;
        let member = self
            .roster
            .members
            .iter()
            .find(|m| m.key == by.key)
            .filter(|m| match S::APPROVER {
                Approver::Nobody => false,
                Approver::Anyone => true,
                Approver::With(duty) => m.duties.contains(&duty),
            })
            .filter(|m| {
                ![self.genesis.authority, self.genesis.witness].contains(&m.key)
                    && !barred.contains(&m.key)
            })
            .ok_or(Invalid::Approver)?;
        check(&by.key, &line, &by.signature)?;
        Ok(member)
    }
}

/// The current key of one participant, from the verifier's retained record.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Binding {
    pub marketplace: Hash,
    pub participant: u64,
    pub role: Role,
    pub agent_version: u64,
    pub agent: Key,
    pub recovery: Option<Key>,
}
impl Binding {
    fn names(&self, marketplace: Hash, participant: u64, version: u64) -> Result<(), Invalid> {
        ensure(marketplace == self.marketplace, Invalid::Marketplace)?;
        ensure(participant == self.participant, Invalid::Participant)?;
        ensure(version == self.agent_version, Invalid::KeyVersion)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Approval {
    pub key: Key,
    pub signature: Sig,
}

/// What the authority issued and has not yet consumed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Invitation {
    pub marketplace: Hash,
    pub dna: Hash,
    pub challenge: Hash,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedEnrol {
    pub statement: String,
    /// The device certificate, DER in lowercase hexadecimal.
    pub certificate: String,
    pub agent: Sig,
    pub device: Sig,
    pub recovery: Option<Sig>,
}
impl Envelope for SignedEnrol {}
impl SignedEnrol {
    /// Proves possession of every key named. It admits nobody.
    pub fn verify(&self, issued: &Invitation, now: u64) -> Result<Verified<Enrol>, Invalid> {
        let s = Enrol::parse(&self.statement)?;
        ensure(s.marketplace == issued.marketplace, Invalid::Marketplace)?;
        ensure(s.dna == issued.dna, Invalid::Dna)?;
        ensure(s.challenge == issued.challenge, Invalid::Challenge)?;
        let device = Device::from_hex(&self.certificate)?;
        ensure(device.fingerprint == s.device, Invalid::Certificate)?;
        // One key in two roles would let a transport proof and a consent share a secret.
        ensure(
            device.key != s.agent && Some(device.key) != s.recovery,
            Invalid::Key,
        )?;
        proved(&s, Signer::Agent, &s.agent, &self.agent)?;
        proved(&s, Signer::Device, &device.key, &self.device)?;
        match (&s.recovery, &self.recovery) {
            (Some(key), Some(signature)) => proved(&s, Signer::Recovery, key, signature)?,
            (None, None) => {}
            _ => return Err(Invalid::Proofs),
        }
        ensure(now < s.expiry, Invalid::Expired)?;
        Ok(Verified(s))
    }
}

/// What both sides read aloud to compare one whole enrolment: the first 100 bits, in base32.
pub fn comparison_code(enrol: Hash) -> String {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bit = |i: usize| usize::from(enrol.0[i / 8] >> (7 - i % 8) & 1);
    let mut code = String::new();
    for n in 0..20 {
        if n > 0 && n % 5 == 0 {
            code.push('-');
        }
        let index = (0..5).fold(0, |v, i| v << 1 | bit(n * 5 + i));
        code.push(ALPHABET[index].into());
    }
    code
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedAdmit {
    pub statement: String,
    pub approval: Approval,
}
impl Envelope for SignedAdmit {}
impl SignedAdmit {
    /// The binding an authority may commit, if the number and both keys were never bound before.
    /// `barred` holds every participant key, past or present.
    pub fn verify(
        &self,
        market: &Marketplace,
        enrol: &Verified<Enrol>,
        barred: &[Key],
        now: u64,
    ) -> Result<Binding, Invalid> {
        let s = Admit::parse(&self.statement)?;
        ensure(
            s.marketplace == market.id && enrol.marketplace == market.id,
            Invalid::Marketplace,
        )?;
        ensure(s.roster == market.roster(), Invalid::Roster)?;
        // A succession claim needs its own approval, never an admission.
        ensure(
            s.enrol == enrol.digest() && enrol.purpose == Purpose::Join,
            Invalid::Enrolment,
        )?;
        // Nobody who approves, receipts or witnesses may also be a participant.
        ensure(
            !market.reserved(&enrol.agent) && !enrol.recovery.is_some_and(|k| market.reserved(&k)),
            Invalid::Key,
        )?;
        market.one_approval_suffices(Governed::Admit)?;
        market.approved(&s, &self.approval, barred)?;
        // The enrolment may have been verified long before this admission is committed.
        ensure(now < s.expiry && now < enrol.expiry, Invalid::Expired)?;
        Ok(Binding {
            marketplace: s.marketplace,
            participant: s.participant,
            role: enrol.role,
            agent_version: 1,
            agent: enrol.agent,
            recovery: enrol.recovery,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedDeviceChange {
    pub statement: String,
    /// The new certificate, DER in lowercase hexadecimal.
    pub certificate: String,
    pub agent: Sig,
    pub new: Sig,
    /// Renewal only.
    pub old: Option<Sig>,
    /// Replacement only.
    pub approval: Option<Approval>,
}
impl Envelope for SignedDeviceChange {}
impl SignedDeviceChange {
    /// `current` is the device being retired and `challenge` the unconsumed one issued for this.
    /// The caller also refuses a suspended participant, an expired `current` certificate, a
    /// reused device key and an overlap longer than its policy.
    pub fn verify(
        &self,
        market: &Marketplace,
        binding: &Binding,
        current: &Device,
        challenge: Hash,
        barred: &[Key],
        now: u64,
    ) -> Result<(Verified<DeviceChange>, Device), Invalid> {
        let s = DeviceChange::parse(&self.statement)?;
        ensure(s.marketplace == market.id, Invalid::Marketplace)?;
        binding.names(s.marketplace, s.participant, s.agent_version)?;
        ensure(s.challenge == challenge, Invalid::Challenge)?;
        let new = Device::from_hex(&self.certificate)?;
        ensure(
            s.new == new.fingerprint && s.old == current.fingerprint,
            Invalid::Certificate,
        )?;
        ensure(
            new.key != current.key && new.key != binding.agent && Some(new.key) != binding.recovery,
            Invalid::Key,
        )?;
        proved(&s, Signer::Agent, &binding.agent, &self.agent)?;
        proved(&s, Signer::Device, &new.key, &self.new)?;
        match (s.action, &self.old, &self.approval) {
            (DeviceAction::Renew, Some(old), None) => {
                proved(&s, Signer::Device, &current.key, old)?;
            }
            (DeviceAction::Replace, None, Some(approval)) => {
                ensure(
                    approval.key != binding.agent && Some(approval.key) != binding.recovery,
                    Invalid::Approver,
                )?;
                market.one_approval_suffices(Governed::ReplaceDevice)?;
                market.approved(&s, approval, barred)?;
            }
            _ => return Err(Invalid::Proofs),
        }
        ensure(now < s.expiry, Invalid::Expired)?;
        Ok((Verified(s), new))
    }
}

/// Who asks for a suspension. The Market operator is missing because the design gives it no key.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Suspender {
    Agent(Sig),
    Recovery(Sig),
    Approver(Approval),
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedSuspension {
    pub statement: String,
    pub by: Suspender,
}
impl Envelope for SignedSuspension {}
impl SignedSuspension {
    /// `sequence` is the next value of this participant's standing counter.
    pub fn verify(
        &self,
        market: &Marketplace,
        binding: &Binding,
        sequence: u64,
        now: u64,
    ) -> Result<Verified<Standing>, Invalid> {
        let s = Standing::parse(&self.statement)?;
        ensure(s.marketplace == market.id, Invalid::Marketplace)?;
        binding.names(s.marketplace, s.participant, s.agent_version)?;
        ensure(s.sequence == sequence, Invalid::Sequence)?;
        match &self.by {
            Suspender::Agent(signature) => proved(&s, Signer::Agent, &binding.agent, signature)?,
            Suspender::Recovery(signature) => {
                let key = binding.recovery.ok_or(Invalid::Key)?;
                proved(&s, Signer::Recovery, &key, signature)?;
            }
            Suspender::Approver(approval) => {
                market.approved(&s, approval, &[])?;
            }
        }
        ensure(now < s.expiry, Invalid::Expired)?;
        Ok(Verified(s))
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignedCommand {
    /// Exact canonical command bytes.
    pub command: String,
    pub statement: String,
    pub signature: Sig,
}
impl Envelope for SignedCommand {}
impl SignedCommand {
    /// Proves that the bound participant authored this exact command. The authority must apply
    /// the returned command, under its own ID, revision and phase rules. A parallel copy of the
    /// fields, or the TLS peer that delivered them, is not evidence.
    pub fn verify(
        &self,
        market: &Marketplace,
        binding: &Binding,
        epoch: u64,
        now: u64,
    ) -> Result<Verified<RideCommand>, Invalid> {
        let s = CommandAuthorship::parse(&self.statement)?;
        ensure(s.marketplace == market.id, Invalid::Marketplace)?;
        binding.names(s.marketplace, s.participant, s.agent_version)?;
        ensure(s.role == binding.role, Invalid::Role)?;
        ensure(s.command == digest(&self.command), Invalid::CommandDigest)?;
        let c = RideCommand::parse(&self.command)?;
        ensure(s.id == c.id, Invalid::CommandId)?;
        ensure(c.actor == binding.participant, Invalid::Participant)?;
        ensure(c.market == market.number(), Invalid::Marketplace)?;
        ensure(c.epoch == epoch, Invalid::Epoch)?;
        ensure(c.action.allowed(binding.role), Invalid::Role)?;
        proved(&s, Signer::Agent, &binding.agent, &self.signature)?;
        ensure(!c.action.expires() || now < c.expiry, Invalid::Expired)?;
        Ok(Verified(c))
    }
}
