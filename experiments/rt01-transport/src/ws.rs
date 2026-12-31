//! Baseline: a WebSocket relay that holds one encrypted sample per channel, in memory only.
//!
//! The relay checks a Market-signed grant and that the caller holds the granted key. It never logs.
//! Benchmark code: no TLS, so it must stay on loopback or an isolated network namespace.
use crate::{random, sample::ENVELOPE, unix_ms};
use anyhow::{Context, Result, bail, ensure};
use bytes::Bytes;
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use futures_util::{SinkExt, StreamExt};
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::{Semaphore, watch},
    time::{Instant, sleep_until, timeout},
};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, accept_async_with_config, connect_async,
    tungstenite::{Message, protocol::WebSocketConfig},
};

const HANDSHAKE: Duration = Duration::from_secs(5);
const PING: Duration = Duration::from_secs(4);
/// Same silence limit as holochain-moq's QUIC idle timeout.
pub const DEAD_AFTER: Duration = Duration::from_secs(10);
const SAMPLE_TTL: Duration = Duration::from_secs(30);
const MAX_CONNECTIONS: usize = 1024;

const GRANT_LEN: usize = 1 + 32 + 32 + 4 + 8;
const GRANT_CONTEXT: &[u8] = b"huber/rt01-bench/grant/v1";
const PROOF_CONTEXT: &[u8] = b"huber/rt01-bench/proof/v1";

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Role {
    Driver = 1,
    Rider = 2,
}

#[derive(Clone)]
pub struct Grant {
    pub role: Role,
    pub channel: [u8; 32],
    pub holder: [u8; 32],
    pub epoch: u32,
    pub expires_ms: u64,
}

impl Grant {
    fn bytes(&self) -> Vec<u8> {
        let mut b = vec![self.role as u8];
        b.extend(self.channel);
        b.extend(self.holder);
        b.extend(self.epoch.to_be_bytes());
        b.extend(self.expires_ms.to_be_bytes());
        b
    }

    pub fn sign(self, market: &SigningKey) -> SignedGrant {
        let bytes = self.bytes();
        let signature = market.sign(&[GRANT_CONTEXT, &bytes].concat()).to_bytes();
        SignedGrant { bytes, signature }
    }
}

#[derive(Clone)]
pub struct SignedGrant {
    bytes: Vec<u8>,
    signature: [u8; 64],
}

fn verify(hello: &[u8], market: &VerifyingKey, challenge: &[u8; 32]) -> Result<Grant> {
    ensure!(hello.len() == GRANT_LEN + 128, "bad hello");
    let (grant, signatures) = hello.split_at(GRANT_LEN);
    let sig = |b: &[u8]| Signature::from_slice(b);
    market.verify_strict(&[GRANT_CONTEXT, grant].concat(), &sig(&signatures[..64])?)?;
    let holder: [u8; 32] = grant[33..65].try_into()?;
    VerifyingKey::from_bytes(&holder)?
        .verify_strict(&[PROOF_CONTEXT, challenge, grant].concat(), &sig(&signatures[64..])?)?;
    Ok(Grant {
        role: match grant[0] {
            1 => Role::Driver,
            2 => Role::Rider,
            _ => bail!("bad role"),
        },
        channel: grant[1..33].try_into()?,
        holder,
        epoch: u32::from_be_bytes(grant[65..69].try_into()?),
        expires_ms: u64::from_be_bytes(grant[69..77].try_into()?),
    })
}

struct Slot {
    seq: u64,
    at: Instant,
    envelope: Bytes,
}

struct Channel {
    latest: watch::Sender<Option<Slot>>,
    /// Grants below this epoch are refused, and their connections close.
    min_epoch: watch::Sender<u32>,
}

/// How the relay sends to a rider.
#[derive(Clone, Copy, PartialEq)]
pub enum Flow {
    /// The next sample leaves only when the rider has confirmed the one before.
    OneInFlight,
    /// Write whenever there is a new sample. The kernel's send buffer then becomes a queue.
    Unpaced,
}

pub struct Relay {
    market: VerifyingKey,
    flow: Flow,
    channels: Mutex<HashMap<[u8; 32], Arc<Channel>>>,
    slots: Arc<Semaphore>,
}

impl Relay {
    pub async fn start(
        addr: SocketAddr,
        market: VerifyingKey,
        flow: Flow,
    ) -> Result<(Arc<Self>, SocketAddr)> {
        let listener = TcpListener::bind(addr).await?;
        let addr = listener.local_addr()?;
        let relay = Arc::new(Self {
            market,
            flow,
            channels: Mutex::default(),
            slots: Arc::new(Semaphore::new(MAX_CONNECTIONS)),
        });
        let accepting = relay.clone();
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                let Ok(permit) = accepting.slots.clone().try_acquire_owned() else { continue };
                let relay = accepting.clone();
                tokio::spawn(async move {
                    let _permit = permit;
                    let _ = relay.serve(stream).await;
                });
            }
        });
        Ok((relay, addr))
    }

    fn channel(&self, id: [u8; 32]) -> Arc<Channel> {
        let mut channels = self.channels.lock().unwrap();
        let new = || Arc::new(Channel { latest: watch::Sender::new(None), min_epoch: watch::Sender::new(0) });
        channels.entry(id).or_insert_with(new).clone()
    }

    /// End every grant up to and including `epoch`, and forget the last sample. A real relay must
    /// drop this record once those grants have expired; this one lives as long as the benchmark.
    pub fn revoke(&self, channel: [u8; 32], epoch: u32) {
        let c = self.channel(channel);
        c.min_epoch.send_modify(|min| *min = (*min).max(epoch.saturating_add(1)));
        c.latest.send_replace(None);
    }

    async fn serve(&self, stream: TcpStream) -> Result<()> {
        stream.set_nodelay(true)?;
        let config = WebSocketConfig::default().max_message_size(Some(1024)).max_frame_size(Some(1024));
        let (mut ws, grant) = timeout(HANDSHAKE, async {
            let mut ws = accept_async_with_config(stream, Some(config)).await?;
            let challenge = random::<32>();
            ws.send(Message::binary(challenge.to_vec())).await?;
            let hello = ws.next().await.context("closed")??.into_data();
            let grant = verify(&hello, &self.market, &challenge)?;
            anyhow::Ok((ws, grant))
        })
        .await??;

        let left = grant.expires_ms.saturating_sub(unix_ms());
        ensure!(left > 0, "expired");
        let expiry = Instant::now() + Duration::from_millis(left);
        let channel = self.channel(grant.channel);
        let mut min_epoch = channel.min_epoch.subscribe();
        ensure!(grant.epoch >= *min_epoch.borrow_and_update(), "revoked");
        ws.send(Message::binary(vec![1])).await?;

        let work = async {
            match grant.role {
                Role::Driver => self.driver(&mut ws, &channel, grant.epoch).await,
                Role::Rider => self.rider(&mut ws, &channel).await,
            }
        };
        tokio::select! {
            biased;
            _ = min_epoch.wait_for(|min| grant.epoch < *min) => {}
            _ = sleep_until(expiry) => {}
            r = work => return r,
        }
        // Dropping the socket also drops anything not yet written.
        Ok(())
    }

    async fn driver(&self, ws: &mut WebSocketStream<TcpStream>, channel: &Channel, epoch: u32) -> Result<()> {
        loop {
            let data = match timeout(3 * DEAD_AFTER, ws.next()).await?.context("closed")?? {
                Message::Binary(data) => data,
                Message::Close(_) => return Ok(()),
                _ => continue,
            };
            ensure!(data.len() == ENVELOPE, "bad envelope");
            let seq = u64::from_be_bytes(data[..8].try_into()?);
            channel.latest.send_if_modified(|slot| {
                let newer = slot.as_ref().is_none_or(|s| seq > s.seq);
                // Checked again under the lock, so that nothing lands after a revocation cleared it.
                let accept = newer && epoch >= *channel.min_epoch.borrow();
                if accept {
                    *slot = Some(Slot { seq, at: Instant::now(), envelope: data.clone() });
                }
                accept
            });
        }
    }

    async fn rider(&self, ws: &mut WebSocketStream<TcpStream>, channel: &Channel) -> Result<()> {
        let mut latest = channel.latest.subscribe();
        latest.mark_changed();
        let mut ping = tokio::time::interval(PING);
        let mut unconfirmed: Option<Instant> = None;
        loop {
            let deadline = unconfirmed.unwrap_or_else(Instant::now) + DEAD_AFTER;
            tokio::select! {
                _ = sleep_until(deadline), if unconfirmed.is_some() => bail!("the rider stopped confirming"),
                changed = latest.changed(), if unconfirmed.is_none() => {
                    changed?;
                    let envelope = latest
                        .borrow_and_update()
                        .as_ref()
                        .filter(|s| s.at.elapsed() < SAMPLE_TTL)
                        .map(|s| s.envelope.clone());
                    if let Some(envelope) = envelope {
                        timeout(DEAD_AFTER, ws.send(Message::Binary(envelope))).await??;
                        if self.flow == Flow::OneInFlight {
                            unconfirmed = Some(Instant::now());
                        }
                    }
                }
                _ = ping.tick() => timeout(DEAD_AFTER, ws.send(Message::Ping(Bytes::new()))).await??,
                message = ws.next() => match message.context("closed")?? {
                    Message::Binary(_) => unconfirmed = None,
                    Message::Close(_) => return Ok(()),
                    _ => {}
                },
            }
        }
    }
}

pub struct Client(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Client {
    pub async fn connect(addr: SocketAddr, grant: &SignedGrant, holder: &SigningKey) -> Result<Self> {
        let (mut ws, _) = connect_async(format!("ws://{addr}")).await?;
        if let MaybeTlsStream::Plain(tcp) = ws.get_ref() {
            tcp.set_nodelay(true)?;
        }
        let challenge = ws.next().await.context("closed")??.into_data();
        ensure!(challenge.len() == 32, "bad challenge");
        let proof = holder.sign(&[PROOF_CONTEXT, &challenge, &grant.bytes].concat()).to_bytes();
        let hello = [&grant.bytes[..], &grant.signature, &proof].concat();
        ws.send(Message::binary(hello)).await?;
        let accepted = ws.next().await.context("refused")??;
        ensure!(accepted.into_data()[..] == [1], "refused");
        Ok(Self(ws))
    }

    pub async fn send(&mut self, envelope: Vec<u8>) -> Result<()> {
        Ok(self.0.send(Message::binary(envelope)).await?)
    }

    /// The next sample. Confirms it, and fails after `DEAD_AFTER` without a sample or ping.
    pub async fn recv(&mut self) -> Result<Vec<u8>> {
        loop {
            match timeout(DEAD_AFTER, self.0.next()).await?.context("closed")?? {
                Message::Binary(data) => {
                    timeout(DEAD_AFTER, self.0.send(Message::binary(vec![1]))).await??;
                    return Ok(data.to_vec());
                }
                Message::Close(_) => bail!("closed"),
                _ => {}
            }
        }
    }
}
