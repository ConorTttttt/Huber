//! Authority side of the optional conductor bridge. Never trust a client-supplied key.
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use huber_core::simulation::{Error, RideAgreement};
use int02_protocol::{Evidence, Terms, digest, encode, key};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub struct Registry {
    pub keys: [String; 5],
    pub signer: SigningKey,
}
impl Registry {
    pub fn pin(&self) -> String {
        assert!(self.keys.iter().all(|k| key(k)));
        assert_eq!(self.keys.iter().collect::<BTreeSet<_>>().len(), 5);
        digest((&self.keys, self.signer.verifying_key().to_bytes()))
    }
    pub fn prepare(&self, ride: RideAgreement, epoch: u64, revision: u64) -> Agreement {
        let terms = Terms {
            domain: "huber.ride".into(),
            version: 2,
            market: ride.quote.sheet.market,
            epoch,
            request: ride.request,
            reservation: format!("{}-{}-{}", ride.quote.sheet.market, epoch, ride.request),
            passenger: self.keys[ride.passenger as usize - 1].clone(),
            driver: self.keys[ride.driver as usize - 1].clone(),
            quote: digest(ride.quote),
            authority: hex::encode(self.signer.verifying_key().to_bytes()),
            revision,
            expiry: ride.deadline,
            outcome: "Confirmed".into(),
        };
        Agreement {
            terms,
            consents: Default::default(),
            acks: Default::default(),
            seal: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Eq)]
pub struct Agreement {
    pub terms: Terms,
    pub consents: [Option<String>; 2],
    pub seal: Option<String>,
    pub acks: [Option<String>; 2],
}

fn verify(pk: &str, message: &str, sig: &str) -> Result<(), Error> {
    let bytes: [u8; 32] = hex::decode(pk)
        .map_err(|_| Error::Invalid)?
        .try_into()
        .map_err(|_| Error::Invalid)?;
    let signature = Signature::from_slice(&hex::decode(sig).map_err(|_| Error::Invalid)?)
        .map_err(|_| Error::Invalid)?;
    VerifyingKey::from_bytes(&bytes)
        .map_err(|_| Error::Invalid)?
        .verify_strict(message.as_bytes(), &signature)
        .map_err(|_| Error::Invalid)
}

impl Agreement {
    pub fn submit(&mut self, driver: bool, retain: bool, sig: &str) -> Result<(), Error> {
        let i = usize::from(driver);
        let (role, k) = if driver {
            ("driver", &self.terms.driver)
        } else {
            ("passenger", &self.terms.passenger)
        };
        let (slot, message) = if retain {
            if self.seal.is_none() {
                return Err(Error::Invalid);
            }
            (&mut self.acks[i], self.terms.retained(role))
        } else {
            (&mut self.consents[i], self.terms.consent(role))
        };
        verify(k, &message, sig)?;
        if slot.as_ref().is_some_and(|old| old != sig) {
            return Err(Error::Conflict);
        }
        *slot = Some(sig.into());
        Ok(())
    }
    pub fn ready(&self) -> bool {
        self.consents.iter().all(Option::is_some)
    }
    pub fn committed(&mut self, registry: &Registry) {
        self.seal = Some(hex::encode(
            registry
                .signer
                .sign(self.terms.receipt().as_bytes())
                .to_bytes(),
        ));
    }
    pub fn evidence(&self) -> Option<Evidence> {
        Some(Evidence {
            terms: encode(&self.terms),
            passenger: self.consents[0].clone()?,
            driver: self.consents[1].clone()?,
            seal: self.seal.clone()?,
        })
    }
    pub fn established(&self) -> bool {
        self.seal.is_some() && self.acks.iter().all(Option::is_some)
    }
}
