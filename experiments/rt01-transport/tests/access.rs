//! Loopback tests of who can read what. They need no privileges.
use ed25519_dalek::SigningKey;
use rt01_transport::{
    moq, random,
    sample::{Sample, Sealer},
    unix_ms,
    ws::{Client, Flow, Grant, Relay, Role, SignedGrant},
};
use std::{net::SocketAddr, sync::Arc, time::Duration};
use tokio::time::{Instant, sleep, timeout};

const HOUR: Duration = Duration::from_secs(3600);
const LOCAL: &str = "127.0.0.1:0";

fn key() -> SigningKey {
    SigningKey::from_bytes(&random())
}

fn sample(seq: u64) -> Sample {
    Sample { seq, at_ms: rt01_transport::now_ms(), lat_e7: 540_472_100, lon_e7: -28_014_300 }
}

struct Ws {
    relay: Arc<Relay>,
    addr: SocketAddr,
    market: SigningKey,
    channel: [u8; 32],
}

impl Ws {
    async fn start() -> Self {
        let market = key();
        let (relay, addr) =
            Relay::start(LOCAL.parse().unwrap(), market.verifying_key(), Flow::OneInFlight).await.unwrap();
        Self { relay, addr, market, channel: random() }
    }

    fn grant(&self, role: Role, holder: &SigningKey, epoch: u32, ttl: Duration) -> SignedGrant {
        let holder = holder.verifying_key().to_bytes();
        let expires_ms = unix_ms() + ttl.as_millis() as u64;
        Grant { role, channel: self.channel, holder, epoch, expires_ms }.sign(&self.market)
    }

    async fn join(&self, role: Role) -> Client {
        let k = key();
        Client::connect(self.addr, &self.grant(role, &k, 1, HOUR), &k).await.unwrap()
    }
}

#[test]
fn envelopes_hide_coordinates_and_bind_channel_and_sequence() {
    let (k, channel) = (random(), random());
    let sealer = Sealer::new(k, channel);
    let s = sample(7);
    let envelope = sealer.seal(s);
    assert_eq!(sealer.open(&envelope).unwrap(), s);
    assert!(!envelope.windows(4).any(|w| w == s.lat_e7.to_be_bytes()));
    assert!(Sealer::new(k, random()).open(&envelope).is_err());
    for i in 0..envelope.len() {
        let mut bad = envelope.clone();
        bad[i] ^= 1;
        assert!(sealer.open(&bad).is_err(), "byte {i}");
    }
}

#[tokio::test]
async fn ws_refuses_every_grant_that_is_not_for_this_caller_now() {
    let ws = Ws::start().await;
    let (rider, thief) = (key(), key());
    let good = ws.grant(Role::Rider, &rider, 1, HOUR);
    assert!(Client::connect(ws.addr, &good, &rider).await.is_ok());
    assert!(Client::connect(ws.addr, &good, &thief).await.is_err(), "stolen grant");
    let expired = ws.grant(Role::Rider, &rider, 1, Duration::ZERO);
    assert!(Client::connect(ws.addr, &expired, &rider).await.is_err(), "expired");
    let forged = Ws { market: key(), relay: ws.relay.clone(), ..ws }.grant(Role::Rider, &rider, 1, HOUR);
    assert!(Client::connect(ws.addr, &forged, &rider).await.is_err(), "not signed by the Market");
}

#[tokio::test]
async fn ws_keeps_channels_and_roles_apart_and_ignores_old_sequences() {
    let ws = Ws::start().await;
    let mut driver = ws.join(Role::Driver).await;
    let mut rider = ws.join(Role::Rider).await;
    let other = Ws { channel: random(), relay: ws.relay.clone(), market: ws.market.clone(), addr: ws.addr };
    let mut stranger = other.join(Role::Rider).await;
    let sealer = Sealer::new(random(), ws.channel);
    // A rider's own envelope only confirms. It must never reach the channel.
    rider.send(sealer.seal(sample(99))).await.unwrap();
    for seq in [5, 4, 5, 6] {
        driver.send(sealer.seal(sample(seq))).await.unwrap();
        sleep(Duration::from_millis(50)).await;
    }
    let mut seen = vec![];
    while let Ok(Ok(e)) = timeout(Duration::from_millis(300), rider.recv()).await {
        seen.push(sealer.open(&e).unwrap().seq);
    }
    assert_eq!(seen, [5, 6]);
    assert!(timeout(Duration::from_millis(300), stranger.recv()).await.is_err());
}

#[tokio::test]
async fn ws_revocation_and_expiry_cut_an_open_connection() {
    let ws = Ws::start().await;
    let mut driver = ws.join(Role::Driver).await;
    let mut rider = ws.join(Role::Rider).await;
    let sealer = Sealer::new(random(), ws.channel);
    driver.send(sealer.seal(sample(1))).await.unwrap();
    rider.recv().await.unwrap();
    ws.relay.revoke(ws.channel, 1);
    assert!(timeout(Duration::from_secs(1), rider.recv()).await.unwrap().is_err());
    let k = key();
    assert!(Client::connect(ws.addr, &ws.grant(Role::Rider, &k, 1, HOUR), &k).await.is_err());

    let short = ws.grant(Role::Rider, &k, 2, Duration::from_millis(500));
    let mut rider = Client::connect(ws.addr, &short, &k).await.unwrap();
    let start = Instant::now();
    assert!(rider.recv().await.is_err());
    assert!(start.elapsed() < Duration::from_secs(1));
}

#[tokio::test(flavor = "multi_thread")]
async fn moq_carries_the_same_envelopes_only_to_the_admitted_rider_until_revoked() {
    let (driver_key, rider_key) = (key(), key());
    let mut driver = moq::Driver::start(LOCAL.parse().unwrap(), &driver_key, &rider_key, HOUR).unwrap();
    let sealer = Sealer::new(random(), random());
    driver.send(sealer.seal(sample(1))).await.unwrap();

    let mut rider = moq::Rider::connect(&driver.invite, rider_key.clone()).await.unwrap();
    assert_eq!(sealer.open(&rider.recv().await.unwrap()).unwrap().seq, 1);
    let mut thief = moq::Rider::connect(&driver.invite, key()).await.unwrap();
    assert!(thief.recv().await.is_err(), "not on the list");
    let mut other_ride = driver.invite.clone();
    other_ride.session.0 = uuid::Uuid::from_bytes(random());
    let mut wrong = moq::Rider::connect(&other_ride, rider_key.clone()).await.unwrap();
    assert!(wrong.recv().await.is_err(), "proof for another ride");

    driver.access.set_policy(holochain_moq_realtime::AccessPolicy::private([]));
    assert!(timeout(Duration::from_secs(1), rider.recv()).await.unwrap().is_err());
    let mut again = moq::Rider::connect(&driver.invite, rider_key).await.unwrap();
    assert!(again.recv().await.is_err(), "revoked rider comes back");
}
