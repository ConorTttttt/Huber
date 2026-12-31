//! Read-only verification for native clients.
//!
//! Canonical bytes come from `int02_protocol` and ride phases from `huber_core`. This crate adds
//! input limits, error classes and the FFI. It holds no key, state, clock, storage or network,
//! and it cannot sign, seal or change a booking.
use ed25519_dalek::{Signature, VerifyingKey};
use huber_core::simulation::{Holds, Phase, Ride};
use int02_protocol::{Evidence, Terms, digest, encode, key};
use serde::Deserialize;

uniffi::setup_scaffolding!();

/// Raise when an exported call changes. Clients refuse a version they were not built for.
pub const INTERFACE_VERSION: u32 = 1;
/// The only agreement version `int02_protocol` accepts.
pub const PROTOCOL_VERSION: u8 = 2;
/// Canonical v2 evidence is about 1 KB. Refuse anything far larger before parsing.
pub const MAX_INPUT_BYTES: u32 = 16 * 1024;

/// Classes only. No variant carries input, keys, signatures or parser text.
#[derive(Clone, Copy, Debug, PartialEq, Eq, thiserror::Error, uniffi::Error)]
pub enum DiagnosticError {
    #[error("input is too large")]
    TooLarge,
    #[error("input is not in canonical form")]
    Malformed,
    #[error("agreement version is not supported")]
    UnsupportedVersion,
    #[error("a pinned key is not valid")]
    InvalidKey,
    #[error("agreement names a different authority")]
    UntrustedAuthority,
    #[error("key is not a party to the agreement")]
    NotParticipant,
    #[error("a signature does not match")]
    InvalidSignature,
    #[error("a Market seal is present without both consents")]
    MissingConsent,
    #[error("built-in vector does not match this build")]
    GoldenMismatch,
}
use DiagnosticError as Error;
type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, PartialEq, Eq, uniffi::Record)]
pub struct Versions {
    pub interface: u32,
    pub protocol: u8,
    pub library: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Role {
    Passenger,
    Driver,
}
impl Role {
    fn name(self) -> &'static str {
        match self {
            Role::Passenger => "passenger",
            Role::Driver => "driver",
        }
    }
}

/// Every message protocol v2 signs over an agreement.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Statement {
    Consent { role: Role },
    Receipt,
    Retained { role: Role },
}

/// Public facts in valid terms. Valid terms alone never show that a booking was committed.
#[derive(Clone, Debug, PartialEq, Eq, uniffi::Record)]
pub struct AgreementSummary {
    pub digest: String,
    pub market: u64,
    pub epoch: u64,
    pub request: u64,
    pub reservation: String,
    pub passenger: String,
    pub driver: String,
    pub authority: String,
    pub revision: u64,
    pub expiry: u64,
}

/// What the supplied signatures prove, and nothing newer. Ask the Market for the current phase.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Stage {
    Unsigned,
    PartlySigned,
    AwaitingSeal,
    /// The pinned Market key sealed the commit. Later travel, disputes or settlement are unknown.
    Sealed,
}

#[derive(Clone, Debug, PartialEq, Eq, uniffi::Record)]
pub struct AgreementStatus {
    pub agreement: AgreementSummary,
    pub stage: Stage,
}

#[derive(Clone, Debug, PartialEq, Eq, uniffi::Record)]
pub struct VerifiedAgreement {
    pub agreement: AgreementSummary,
    /// The role held by the participant key that the caller supplied.
    pub role: Role,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RidePhase {
    Requested,
    Searching,
    Offered,
    Accepted,
    ReservationPending,
    Confirmed,
    DriverEnRoute,
    DriverArrived,
    PickupVerified,
    InProgress,
    Completed,
    SettlementPending,
    Settled,
    Cancelled,
    Declined,
    Expired,
    Disputed,
}
// Exhaustive on purpose. A new core phase must fail this build, not reach a phone unnamed.
impl From<Phase> for RidePhase {
    fn from(phase: Phase) -> Self {
        match phase {
            Phase::Requested => Self::Requested,
            Phase::Searching => Self::Searching,
            Phase::Offered => Self::Offered,
            Phase::Accepted => Self::Accepted,
            Phase::ReservationPending => Self::ReservationPending,
            Phase::Confirmed => Self::Confirmed,
            Phase::DriverEnRoute => Self::DriverEnRoute,
            Phase::DriverArrived => Self::DriverArrived,
            Phase::PickupVerified => Self::PickupVerified,
            Phase::InProgress => Self::InProgress,
            Phase::Completed => Self::Completed,
            Phase::SettlementPending => Self::SettlementPending,
            Phase::Settled => Self::Settled,
            Phase::Cancelled => Self::Cancelled,
            Phase::Declined => Self::Declined,
            Phase::Expired => Self::Expired,
            Phase::Disputed => Self::Disputed,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RideHolds {
    Released,
    Passenger,
    Both,
}

/// A view of a `huber_core` ride. Unsigned, so it is only as trustworthy as its source.
#[derive(Clone, Debug, PartialEq, Eq, uniffi::Record)]
pub struct RideStatus {
    pub request: u64,
    pub revision: u64,
    pub phase: RidePhase,
    pub holds: RideHolds,
    pub needs_sync: bool,
}

fn bounded(text: &str) -> Result<()> {
    if text.len() > MAX_INPUT_BYTES as usize {
        return Err(Error::TooLarge);
    }
    Ok(())
}

fn terms(text: &str) -> Result<Terms> {
    bounded(text)?;
    Terms::parse(text).ok_or_else(|| {
        // `parse` gives no reason. Look at the version only to choose an error class.
        #[derive(Deserialize)]
        struct Header {
            domain: String,
            version: u64,
        }
        match serde_json::from_str::<Header>(text) {
            Ok(h) if h.domain == "huber.ride" && h.version != u64::from(PROTOCOL_VERSION) => {
                Error::UnsupportedVersion
            }
            _ => Error::Malformed,
        }
    })
}

fn trusted(text: &str, authority: &str) -> Result<Terms> {
    if !key(authority) {
        return Err(Error::InvalidKey);
    }
    let t = terms(text)?;
    if t.authority != authority {
        return Err(Error::UntrustedAuthority);
    }
    Ok(t)
}

fn summary(t: &Terms) -> AgreementSummary {
    AgreementSummary {
        digest: digest(t),
        market: t.market,
        epoch: t.epoch,
        request: t.request,
        reservation: t.reservation.clone(),
        passenger: t.passenger.clone(),
        driver: t.driver.clone(),
        authority: t.authority.clone(),
        revision: t.revision,
        expiry: t.expiry,
    }
}

fn message(t: &Terms, statement: Statement) -> String {
    match statement {
        Statement::Consent { role } => t.consent(role.name()),
        Statement::Receipt => t.receipt(),
        Statement::Retained { role } => t.retained(role.name()),
    }
}

/// Same strict Ed25519 rule as the Market. `tests/parity.rs` compares the two.
fn check(t: &Terms, statement: Statement, signature: &str) -> Result<()> {
    let signer = match statement {
        Statement::Consent { role } | Statement::Retained { role } => match role {
            Role::Passenger => &t.passenger,
            Role::Driver => &t.driver,
        },
        Statement::Receipt => &t.authority,
    };
    let signer: [u8; 32] = hex::decode(signer)
        .ok()
        .and_then(|k| k.try_into().ok())
        .ok_or(Error::InvalidKey)?;
    let mut bytes = [0; 64];
    hex::decode_to_slice(signature, &mut bytes).map_err(|_| Error::InvalidSignature)?;
    VerifyingKey::from_bytes(&signer)
        .map_err(|_| Error::InvalidKey)?
        .verify_strict(
            message(t, statement).as_bytes(),
            &Signature::from_bytes(&bytes),
        )
        .map_err(|_| Error::InvalidSignature)
}

#[uniffi::export]
pub fn versions() -> Versions {
    Versions {
        interface: INTERFACE_VERSION,
        protocol: PROTOCOL_VERSION,
        library: env!("CARGO_PKG_VERSION").into(),
    }
}

/// Recompute the frozen v2 vector inside this binary, on this processor. Returns its digest.
#[uniffi::export]
pub fn verify_golden_vector() -> Result<String> {
    #[derive(Deserialize)]
    struct Golden {
        terms: String,
        digest: String,
        consent_driver: String,
        receipt: String,
        retained_passenger: String,
    }
    let g: Golden = serde_json::from_str(include_str!("../../fixtures/golden-v2.json"))
        .map_err(|_| Error::GoldenMismatch)?;
    let t = Terms::parse(&g.terms).ok_or(Error::GoldenMismatch)?;
    let same = encode(&t) == g.terms
        && digest(&t) == g.digest
        && t.consent("driver") == g.consent_driver
        && t.receipt() == g.receipt
        && t.retained("passenger") == g.retained_passenger;
    same.then_some(g.digest).ok_or(Error::GoldenMismatch)
}

/// Check exact canonical bytes. Checks no signature and does not judge expiry.
#[uniffi::export]
pub fn validate_agreement(terms_json: String) -> Result<AgreementSummary> {
    terms(&terms_json).map(|t| summary(&t))
}

/// The exact text a statement signs. For key tests with synthetic terms.
#[uniffi::export]
pub fn statement_text(terms_json: String, statement: Statement) -> Result<String> {
    terms(&terms_json).map(|t| message(&t, statement))
}

/// Verify one signature, in hex, by the party that the terms name for this statement.
#[uniffi::export]
pub fn verify_statement(terms_json: String, statement: Statement, signature: String) -> Result<()> {
    check(&terms(&terms_json)?, statement, &signature)
}

/// Report how far an agreement has got. One bad signature is an error, never a lower stage.
#[uniffi::export]
pub fn agreement_status(
    terms_json: String,
    trusted_authority: String,
    passenger_consent: Option<String>,
    driver_consent: Option<String>,
    seal: Option<String>,
) -> Result<AgreementStatus> {
    let t = trusted(&terms_json, &trusted_authority)?;
    let role = |role| Statement::Consent { role };
    for (statement, signature) in [
        (role(Role::Passenger), &passenger_consent),
        (role(Role::Driver), &driver_consent),
        (Statement::Receipt, &seal),
    ] {
        if let Some(signature) = signature {
            check(&t, statement, signature)?;
        }
    }
    let stage = match (passenger_consent, driver_consent, seal) {
        (Some(_), Some(_), Some(_)) => Stage::Sealed,
        (_, _, Some(_)) => return Err(Error::MissingConsent),
        (Some(_), Some(_), None) => Stage::AwaitingSeal,
        (None, None, None) => Stage::Unsigned,
        _ => Stage::PartlySigned,
    };
    Ok(AgreementStatus {
        agreement: summary(&t),
        stage,
    })
}

/// Verify complete evidence against a pinned Market key and the caller's own public key.
/// Expired terms are accepted, because old agreements must stay verifiable.
#[uniffi::export]
pub fn verify_evidence(
    evidence_json: String,
    trusted_authority: String,
    participant: String,
) -> Result<VerifiedAgreement> {
    bounded(&evidence_json)?;
    if !key(&participant) {
        return Err(Error::InvalidKey);
    }
    let e: Evidence = serde_json::from_str(&evidence_json).map_err(|_| Error::Malformed)?;
    let t = trusted(&e.terms, &trusted_authority)?;
    let role = if participant == t.passenger {
        Role::Passenger
    } else if participant == t.driver {
        Role::Driver
    } else {
        return Err(Error::NotParticipant);
    };
    let consent = |role| Statement::Consent { role };
    check(&t, consent(Role::Passenger), &e.passenger)?;
    check(&t, consent(Role::Driver), &e.driver)?;
    check(&t, Statement::Receipt, &e.seal)?;
    Ok(VerifiedAgreement {
        agreement: summary(&t),
        role,
    })
}

/// Read a serialized `huber_core` ride. Offers no transition.
#[uniffi::export]
pub fn ride_status(ride_json: String) -> Result<RideStatus> {
    bounded(&ride_json)?;
    let ride: Ride = serde_json::from_str(&ride_json).map_err(|_| Error::Malformed)?;
    Ok(RideStatus {
        request: ride.terms.request,
        revision: ride.revision,
        phase: ride.phase.into(),
        holds: match ride.holds() {
            Holds::Released => RideHolds::Released,
            Holds::Passenger => RideHolds::Passenger,
            Holds::Both => RideHolds::Both,
        },
        needs_sync: ride.needs_sync,
    })
}
