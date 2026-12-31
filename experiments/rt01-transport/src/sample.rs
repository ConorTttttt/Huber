//! `seq(8) | nonce(24) | XChaCha20-Poly1305(128-byte plaintext)`. The channel and sequence are
//! authenticated. The key is handed to both ends directly: key agreement is not measured here.
use anyhow::{Result, ensure};
use chacha20poly1305::{
    KeyInit, XChaCha20Poly1305,
    aead::{Aead, Payload},
};

pub const PLAIN: usize = 128;
pub const ENVELOPE: usize = 8 + 24 + PLAIN + 16;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sample {
    pub seq: u64,
    pub at_ms: u64,
    pub lat_e7: i32,
    pub lon_e7: i32,
}

#[derive(Clone)]
pub struct Sealer {
    cipher: XChaCha20Poly1305,
    channel: [u8; 32],
}

impl Sealer {
    pub fn new(key: [u8; 32], channel: [u8; 32]) -> Self {
        Self { cipher: XChaCha20Poly1305::new(&key.into()), channel }
    }

    fn aad(&self, seq: [u8; 8]) -> [u8; 40] {
        let mut aad = [0; 40];
        aad[..32].copy_from_slice(&self.channel);
        aad[32..].copy_from_slice(&seq);
        aad
    }

    pub fn seal(&self, s: Sample) -> Vec<u8> {
        let mut plain = [0; PLAIN];
        plain[..8].copy_from_slice(&s.at_ms.to_be_bytes());
        plain[8..12].copy_from_slice(&s.lat_e7.to_be_bytes());
        plain[12..16].copy_from_slice(&s.lon_e7.to_be_bytes());
        let (seq, nonce) = (s.seq.to_be_bytes(), crate::random::<24>());
        let sealed = self
            .cipher
            .encrypt(&nonce.into(), Payload { msg: &plain, aad: &self.aad(seq) })
            .expect("a fixed-size sample always seals");
        [&seq[..], &nonce, &sealed].concat()
    }

    pub fn open(&self, envelope: &[u8]) -> Result<Sample> {
        ensure!(envelope.len() == ENVELOPE, "wrong envelope size");
        let seq: [u8; 8] = envelope[..8].try_into()?;
        let nonce: [u8; 24] = envelope[8..32].try_into()?;
        let plain = self
            .cipher
            .decrypt(&nonce.into(), Payload { msg: &envelope[32..], aad: &self.aad(seq) })
            .map_err(|_| anyhow::anyhow!("sample does not authenticate"))?;
        Ok(Sample {
            seq: u64::from_be_bytes(seq),
            at_ms: u64::from_be_bytes(plain[..8].try_into()?),
            lat_e7: i32::from_be_bytes(plain[8..12].try_into()?),
            lon_e7: i32::from_be_bytes(plain[12..16].try_into()?),
        })
    }
}
