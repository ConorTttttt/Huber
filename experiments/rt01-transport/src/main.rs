//! Runs one scenario against every transport at once, over the same link with the same faults.
//! `run.sh` makes the two network namespaces. Nothing here touches the host's own network.
use anyhow::{Context, Result, ensure};
use ed25519_dalek::SigningKey;
use rt01_transport::{
    moq, now_ms, random,
    sample::{Sample, Sealer},
    unix_ms,
    ws::{Client, Flow, Grant, Relay, Role},
};
use std::{
    fs::File,
    net::SocketAddr,
    os::fd::AsRawFd,
    process::Command,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    runtime::Runtime,
    time::{Instant, sleep, sleep_until, timeout},
};

const SERVER: &str = "10.99.0.1:0";
const LATE_MS: u64 = 1000;
const ATTEMPT: Duration = Duration::from_secs(10);
const RETRY: Duration = Duration::from_millis(500);

#[derive(Clone, Copy)]
enum Act {
    /// Drop everything between rider and server, both ways.
    Cut,
    /// Drop this share of packets, both ways.
    Lose(&'static str),
    CutUdp,
    Heal,
    /// The rider's address disappears and another appears, as when a phone changes network.
    Move,
    Revoke,
}

#[derive(Clone)]
struct Scenario {
    name: &'static str,
    every_ms: u64,
    /// Publish only this many samples.
    samples: u64,
    secs: u64,
    join_at: u64,
    /// The rider's app stops reading from, to (seconds after it joined).
    stall: Option<(u64, u64)>,
    grant_secs: u64,
    acts: Vec<(u64, Act)>,
}

fn scenarios() -> Vec<Scenario> {
    use Act::*;
    let base = Scenario {
        name: "",
        every_ms: 200,
        samples: u64::MAX,
        secs: 20,
        join_at: 0,
        stall: None,
        grant_secs: 3600,
        acts: vec![],
    };
    let s = |name, every_ms, secs, acts: &[(u64, Act)]| Scenario {
        name,
        every_ms,
        secs,
        acts: acts.to_vec(),
        ..base.clone()
    };
    vec![
        s("steady-3s", 3000, 30, &[]),
        s("steady-200ms", 200, 20, &[]),
        s("loss-10%", 200, 40, &[(2, Lose("0.10"))]),
        s("cut-6s-200ms", 200, 40, &[(7, Cut), (13, Heal)]),
        s("cut-6s-3s", 3000, 40, &[(7, Cut), (13, Heal)]),
        s("cut-25s-3s", 3000, 60, &[(7, Cut), (32, Heal)]),
        s("address-change-3s", 3000, 40, &[(8, Move)]),
        s("udp-blocked-3s", 3000, 35, &[(0, CutUdp)]),
        s("revoke", 200, 12, &[(5, Revoke)]),
        s("revoke-while-cut", 200, 30, &[(5, Cut), (8, Revoke), (11, Heal)]),
        Scenario { grant_secs: 5, ..s("grant-expiry-5s", 200, 12, &[]) },
        Scenario { stall: Some((0, 10)), ..s("app-stalled-from-start", 200, 14, &[]) },
        Scenario { stall: Some((3, 13)), ..s("app-stalled-later", 200, 17, &[]) },
        Scenario { samples: 1, join_at: 35, ..s("late-join-35s", 3000, 39, &[]) },
    ]
}

fn netns(name: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| panic!("{name} is not set: start this through run.sh"))
}

fn runtime(ns: &str) -> Result<Runtime> {
    let file = File::open(format!("/run/netns/{ns}")).context("opening the namespace")?;
    Ok(tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .on_thread_start(move || {
            // SAFETY: a valid descriptor, and setns moves only the calling thread.
            let r = unsafe { libc::setns(file.as_raw_fd(), libc::CLONE_NEWNET) };
            assert_eq!(r, 0, "setns: {}", std::io::Error::last_os_error());
        })
        .build()?)
}

fn sh(ns: &str, args: &str) {
    let ok = Command::new("ip")
        .args(["netns", "exec", ns])
        .args(args.split_whitespace())
        .status()
        .is_ok_and(|s| s.success());
    assert!(ok, "failed in {ns}: {args}");
}

/// Drops happen on arrival, so that neither sender gets a local error a real network never gives.
fn apply(act: Act, server: &str, client: &str) {
    let both = |rule: &str| {
        sh(server, &format!("iptables -w -A INPUT -i veth0 {rule} -j DROP"));
        sh(client, &format!("iptables -w -A INPUT -i veth0 {rule} -j DROP"));
    };
    match act {
        Act::Cut => both(""),
        Act::CutUdp => both("-p udp"),
        Act::Lose(p) => both(&format!("-m statistic --mode random --probability {p}")),
        Act::Heal => {
            sh(server, "iptables -w -F INPUT");
            sh(client, "iptables -w -F INPUT");
        }
        Act::Move => {
            sh(client, "ip addr del 10.99.0.2/24 dev veth0");
            sh(client, "ip addr add 10.99.0.3/24 dev veth0");
        }
        Act::Revoke => unreachable!(),
    }
}

enum Event {
    Got { t: u64, seq: u64, at: u64 },
    Down { t: u64, why: String },
}

type Log = Arc<Mutex<Vec<Event>>>;

#[derive(Clone)]
enum Dial {
    Moq(moq::Invite, SigningKey),
    Ws(SocketAddr, rt01_transport::ws::SignedGrant, SigningKey),
}

enum Link {
    Moq(Box<moq::Rider>),
    Ws(Box<Client>),
}

impl Dial {
    async fn connect(&self) -> Result<Link> {
        Ok(match self {
            Dial::Moq(invite, key) => Link::Moq(moq::Rider::connect(invite, key.clone()).await?.into()),
            Dial::Ws(addr, grant, key) => {
                Link::Ws(timeout(ATTEMPT, Client::connect(*addr, grant, key)).await??.into())
            }
        })
    }
}

/// Reads until told to stop, and reconnects half a second after any failure.
async fn ride(dial: Dial, sealer: Sealer, join: Instant, stall: Option<(u64, u64)>, log: Log) {
    sleep_until(join).await;
    let after = |s| join + Duration::from_secs(s);
    loop {
        let result: Result<()> = async {
            let mut link = dial.connect().await?;
            loop {
                if let Some((from, to)) = stall
                    && (after(from)..after(to)).contains(&Instant::now())
                {
                    sleep_until(after(to)).await;
                }
                let envelope = match &mut link {
                    Link::Moq(l) => l.recv().await?,
                    Link::Ws(l) => l.recv().await?,
                };
                let s = sealer.open(&envelope)?;
                log.lock().unwrap().push(Event::Got { t: now_ms(), seq: s.seq, at: s.at_ms });
            }
        }
        .await;
        let why = format!("{:#}", result.unwrap_err());
        log.lock().unwrap().push(Event::Down { t: now_ms(), why });
        sleep(RETRY).await;
    }
}

fn percentile(sorted: &[u64], p: usize) -> String {
    match sorted.len() {
        0 => "-".into(),
        n => format!("{:.1}", sorted[(n * p / 100).min(n - 1)] as f64 / 1000.0),
    }
}

/// One table row. Every number comes from the log.
fn report(s: &Scenario, transport: &str, log: &[Event], start: u64, end: u64) {
    // Age of the newest position the rider holds, looked at every 100 ms from the first one on.
    let (mut held, mut ages, mut i) = (None::<(u64, u64)>, vec![], 0);
    for t in (start..end).step_by(100) {
        while let Some(e) = log.get(i) {
            match *e {
                Event::Got { t: got, seq, at } if got <= t => {
                    if held.is_none_or(|(newest, _)| seq > newest) {
                        held = Some((seq, at));
                    }
                }
                Event::Down { t: down, .. } if down <= t => {}
                _ => break,
            }
            i += 1;
        }
        ages.extend(held.map(|(_, at)| t.saturating_sub(at)));
    }
    ages.sort_unstable();
    let got = |f: &dyn Fn(u64, u64) -> bool| {
        log.iter().filter(|e| matches!(**e, Event::Got { t, at, .. } if f(t, at))).count()
    };
    let late = got(&|t, at| t - at > LATE_MS);
    let oldest = log
        .iter()
        .filter_map(|e| match e {
            Event::Got { t, at, .. } => Some(t - at),
            _ => None,
        })
        .max();
    let when = |act: fn(&Act) -> bool| s.acts.iter().find(|(_, a)| act(a)).map(|(at, _)| start + at * 1000);
    let mut notes = vec![];
    if let Some(from) = when(|a| matches!(a, Act::Heal | Act::Move)) {
        let first = log.iter().find_map(|e| match *e {
            Event::Got { t, at, .. } if t > from && t - at <= LATE_MS => Some(t - from),
            _ => None,
        });
        notes.push(
            first.map_or("never fresh again".into(), |ms| format!("fresh after {:.1} s", ms as f64 / 1000.0)),
        );
    }
    if let Some(from) = when(|a| matches!(a, Act::Revoke)) {
        let cut = log.iter().find_map(|e| match e {
            Event::Down { t, .. } if *t >= from => Some(t - from),
            _ => None,
        });
        notes.push(format!("cut {} ms after revocation", cut.map_or("never".into(), |c| c.to_string())));
        notes.push(format!("{} received after it", got(&|t, _| t > from)));
    }
    if s.grant_secs < 3600 {
        let from = start + s.grant_secs * 1000 + 500;
        notes.push(format!("{} received from 0.5 s after expiry", got(&|t, _| t > from)));
    }
    let downs: Vec<_> = log
        .iter()
        .filter_map(|e| match e {
            Event::Down { t, why } => Some((t, why)),
            _ => None,
        })
        .collect();
    if let Some((t, why)) = downs.first() {
        let why: String = why.chars().take(70).collect();
        notes.push(format!("first failure at {:.1} s: {why}", (**t - start) as f64 / 1000.0));
    }
    println!(
        "| {} | {transport} | {} | {late} | {} | {} | {} | {} | {} | {} |",
        s.name,
        got(&|_, _| true),
        oldest.map_or("-".into(), |a| format!("{:.1}", a as f64 / 1000.0)),
        percentile(&ages, 50),
        percentile(&ages, 95),
        percentile(&ages, 100),
        downs.len(),
        notes.join("; "),
    );
}

fn main() -> Result<()> {
    let name = std::env::args().nth(1).unwrap_or_default();
    if name == "list" {
        scenarios().iter().for_each(|s| println!("{}", s.name));
        return Ok(());
    }
    let s = scenarios().into_iter().find(|s| s.name == name).context("usage: run.sh [scenario ...]")?;
    let (server_ns, client_ns) = (netns("RT01_SERVER_NS"), netns("RT01_CLIENT_NS"));
    let (server, client) = (runtime(&server_ns)?, runtime(&client_ns)?);

    let (market, driver, rider) = (random(), random(), random());
    let [market, driver, rider] = [market, driver, rider].map(|k| SigningKey::from_bytes(&k));
    let channel = random();
    let sealer = Sealer::new(random(), channel);
    let addr: SocketAddr = SERVER.parse()?;
    let grant_ttl = Duration::from_secs(s.grant_secs);
    let grant = |role, key: &SigningKey, ttl: Duration| {
        let holder = key.verifying_key().to_bytes();
        Grant { role, channel, holder, epoch: 1, expires_ms: unix_ms() + ttl.as_millis() as u64 }
            .sign(&market)
    };

    let mut moq_driver = server.block_on(server.spawn({
        let (driver, rider) = (driver.clone(), rider.clone());
        async move { moq::Driver::start(addr, &driver, &rider, grant_ttl) }
    }))??;
    let mut relays = vec![];
    let mut dials = vec![("MoQ", Dial::Moq(moq_driver.invite.clone(), rider.clone()))];
    for (label, flow) in [("WebSocket", Flow::OneInFlight), ("WebSocket, unpaced", Flow::Unpaced)] {
        let (relay, addr) =
            server.block_on(server.spawn(Relay::start(addr, market.verifying_key(), flow)))??;
        let (g, k) = (grant(Role::Driver, &driver, Duration::from_secs(3600)), driver.clone());
        let publisher =
            server.block_on(server.spawn(async move { Client::connect(addr, &g, &k).await }))??;
        relays.push((relay, publisher));
        dials.push((label, Dial::Ws(addr, grant(Role::Rider, &rider, grant_ttl), rider.clone())));
    }

    if let Some((0, act)) = s.acts.first() {
        apply(*act, &server_ns, &client_ns);
    }
    let (start, start_ms) = (Instant::now(), now_ms());
    let mut logs = vec![];
    for (label, dial) in dials {
        let log = Log::default();
        client.spawn(ride(
            dial,
            sealer.clone(),
            start + Duration::from_secs(s.join_at),
            s.stall,
            log.clone(),
        ));
        logs.push((label, log));
    }
    let access = moq_driver.access.clone();
    let revokers: Vec<_> = relays.iter().map(|(r, _)| r.clone()).collect();
    let publishing = server.spawn({
        let s = s.clone();
        async move {
            let mut tick = tokio::time::interval(Duration::from_millis(s.every_ms));
            for seq in 1..=s.samples {
                tick.tick().await;
                let step = (seq % 100_000) as i32;
                let sample = Sample { seq, at_ms: now_ms(), lat_e7: 540_472_100 + step, lon_e7: -28_014_300 };
                moq_driver.send(sealer.seal(sample)).await?;
                for (_, publisher) in &mut relays {
                    // Fails once its grant is revoked, as it should.
                    let _ = publisher.send(sealer.seal(sample)).await;
                }
            }
            // Keep the channel open and silent.
            std::future::pending::<Result<()>>().await
        }
    });
    for (at, act) in s.acts.iter().filter(|(at, _)| *at > 0) {
        std::thread::sleep((start + Duration::from_secs(*at)).saturating_duration_since(Instant::now()));
        if let Act::Revoke = act {
            // Runs on the server's runtime, because closing a QUIC session starts a task there.
            let _on_server = server.enter();
            access.set_policy(holochain_moq_realtime::AccessPolicy::private([]));
            revokers.iter().for_each(|r| r.revoke(channel, 1));
        } else {
            apply(*act, &server_ns, &client_ns);
        }
    }
    std::thread::sleep((start + Duration::from_secs(s.secs)).saturating_duration_since(Instant::now()));
    ensure!(!publishing.is_finished(), "publishing stopped early");
    let end = now_ms();
    for (label, log) in logs {
        report(&s, label, &log.lock().unwrap(), start_ms, end);
    }
    client.shutdown_background();
    server.shutdown_background();
    Ok(())
}
