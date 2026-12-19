//! Trusted single-writer test adapter. The only signing path follows a Market confirmation.
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use hc02_protocol::*;
use huber_core::{
    fare::FareQuote,
    simulation::{Market, Phase, RealtimePort, RideAgreement, Sample},
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

type Result<T> = std::result::Result<T, String>;
pub fn quote() -> FareQuote {
    serde_json::from_str(include_str!("../../../../fixtures/lancaster.json")).unwrap()
}
pub fn public(k: &SigningKey) -> String {
    hex::encode(k.verifying_key().to_bytes())
}
fn signed(k: &SigningKey, text: &str) -> String {
    hex::encode(k.sign(text.as_bytes()).to_bytes())
}
pub fn verify(pk: &str, text: &str, sig: &str) -> Result<()> {
    let bytes: [u8; 32] = hex::decode(pk)
        .map_err(|_| "key")?
        .try_into()
        .map_err(|_| "key")?;
    let s = Signature::from_slice(&hex::decode(sig).map_err(|_| "signature")?)
        .map_err(|_| "signature")?;
    VerifyingKey::from_bytes(&bytes)
        .map_err(|_| "key")?
        .verify_strict(text.as_bytes(), &s)
        .map_err(|_| "signature".into())
}
#[derive(Serialize, Deserialize)]
struct Binding {
    redacted: Terms,
    digest: String,
}
#[derive(Serialize, Deserialize)]
pub struct Adapter {
    market: Market,
    clock: u64,
    sequence: u64,
    actors: BTreeMap<String, u64>,
    decisions: BTreeMap<u32, String>,
    inputs: BTreeMap<u32, Binding>,
    outcomes: BTreeMap<u32, Seal>,
}
impl Adapter {
    pub fn new(now: u64) -> Self {
        let mut market = Market::new(quote().sheet);
        market.advance(now);
        Self {
            market,
            clock: now,
            sequence: 0,
            actors: BTreeMap::new(),
            decisions: BTreeMap::new(),
            inputs: BTreeMap::new(),
            outcomes: BTreeMap::new(),
        }
    }
    fn actor(&mut self, id: &str) -> u64 {
        let next = self.actors.len() as u64 + 1;
        *self.actors.entry(id.into()).or_insert(next)
    }
    fn tick(&mut self, now: u64) -> Result<()> {
        if now < self.clock {
            return Err("clock rollback".into());
        }
        self.market.advance(now - self.clock);
        self.clock = now;
        Ok(())
    }
    fn available(&mut self, driver: u64) -> Result<()> {
        // Market presence is a synthetic prerequisite, never sent to Holochain.
        if self.market.latest(driver).is_none() {
            self.sequence += 1;
            self.market
                .publish(
                    driver,
                    Sample {
                        seq: self.sequence,
                        at: self.clock,
                        lat: 0.,
                        lon: 0.,
                    },
                )
                .map_err(|e| format!("{e:?}"))?;
        }
        Ok(())
    }
    pub fn reserve(&mut self, intent: Intent, now: u64) -> Result<u64> {
        self.tick(now)?;
        let t: Terms = parse(&intent.terms)?;
        let q = quote();
        if !t.validate()
            || t.quote != hash(&encode(&q))
            || u64::from(t.minor) != q.fare.total
            || t.expires <= now
            || t.expires - now > 600
        {
            return Err("terms".into());
        }
        verify(&t.passenger, &t.consent("passenger"), &intent.passenger)?;
        verify(&t.driver, &t.consent("driver"), &intent.driver)?;
        let id = u64::from(t.request);
        if let Some(old) = self.inputs.get(&t.request) {
            if old.digest != hash(&intent.terms) {
                return Err("conflict".into());
            }
            let r = self.market.ride(id).map_err(|_| "unknown")?;
            return if matches!(r.phase, Phase::ReservationPending | Phase::Confirmed) {
                Ok(r.revision)
            } else {
                Err("terminal".into())
            };
        }
        let driver = self.actor(&t.driver);
        let passenger = self.actor(&t.passenger);
        self.available(driver)?;
        self.market
            .request(RideAgreement {
                request: id,
                passenger,
                driver,
                deadline: t.expires,
                quote: q,
            })
            .map_err(|e| format!("{e:?}"))?;
        for (rev, phase) in [
            Phase::Searching,
            Phase::Offered,
            Phase::Accepted,
            Phase::ReservationPending,
        ]
        .into_iter()
        .enumerate()
        {
            self.market
                .transition(id, rev as u64, phase)
                .map_err(|e| format!("{e:?}"))?;
        }
        let mut redacted = t;
        redacted.note.clear();
        self.inputs.insert(
            redacted.request,
            Binding {
                redacted,
                digest: hash(&intent.terms),
            },
        );
        Ok(self.market.ride(id).unwrap().revision)
    }
    pub fn cancel(&mut self, id: u32, rev: u64, now: u64) -> Result<()> {
        self.tick(now)?;
        self.market
            .transition(id.into(), rev, Phase::Cancelled)
            .map_err(|e| format!("{e:?}"))
    }
    pub fn lookup(&self, id: u32) -> Result<Seal> {
        self.outcomes
            .get(&id)
            .cloned()
            .ok_or("no confirmed booking".into())
    }
    pub fn confirm(&mut self, id: u32, rev: u64, now: u64, key: &SigningKey) -> Result<Seal> {
        self.tick(now)?;
        let binding = self.inputs.get(&id).ok_or("unknown")?;
        let t = binding.redacted.clone();
        let digest = binding.digest.clone();
        let driver = self
            .market
            .ride(id.into())
            .map_err(|_| "unknown")?
            .terms
            .driver;
        self.available(driver)?;
        self.market
            .transition(id.into(), rev, Phase::Confirmed)
            .map_err(|e| format!("{e:?}"))?;
        let outcome = self.market.ride(id.into()).unwrap();
        if outcome.phase != Phase::Confirmed || outcome.terms.deadline <= now {
            return Err("not confirmed".into());
        }
        let receipt = t.bound_receipt(&public(key), outcome.revision, &digest);
        let seal = Seal {
            signature: signed(key, &receipt),
            receipt,
        };
        self.outcomes.insert(id, seal.clone());
        Ok(seal)
    }

    // Only the synthetic lab drives the intermediate trip transitions.
    pub fn report(&mut self, id: u32, signature: &str) -> Result<()> {
        let seal = self.lookup(id)?;
        let t = &self.inputs[&id].redacted;
        verify(&t.driver, &completion(&seal.receipt, "reported"), signature)?;
        let phase = self.market.ride(id.into()).unwrap().phase;
        if matches!(phase, Phase::Completed | Phase::Disputed) {
            return Ok(());
        }
        for next in [
            Phase::DriverEnRoute,
            Phase::DriverArrived,
            Phase::PickupVerified,
            Phase::InProgress,
            Phase::Completed,
        ] {
            let r = self.market.ride(id.into()).unwrap().revision;
            self.market
                .transition(id.into(), r, next)
                .map_err(|e| format!("{e:?}"))?;
        }
        Ok(())
    }
    pub fn decide(&mut self, id: u32, state: &str, signature: &str) -> Result<bool> {
        let seal = self.lookup(id)?;
        let t = &self.inputs[&id].redacted;
        if !matches!(state, "confirmed" | "disputed") {
            return Err("choice".into());
        }
        verify(&t.passenger, &completion(&seal.receipt, state), signature)?;
        if let Some(old) = self.decisions.get(&id) {
            return if old == state {
                Ok(state == "confirmed")
            } else {
                Err("conflict".into())
            };
        }
        let ride = self.market.ride(id.into()).unwrap();
        if ride.phase != Phase::Completed || ride.settlement.is_some() {
            return Err("not completed".into());
        }
        if state == "disputed" {
            self.market
                .transition(id.into(), ride.revision, Phase::Disputed)
                .map_err(|e| format!("{e:?}"))?;
        }
        self.decisions.insert(id, state.into());
        Ok(state == "confirmed")
    }
}
