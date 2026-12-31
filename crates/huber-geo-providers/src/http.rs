//! One bounded HTTP request to one fixed address.
use crate::SetupError;
use huber_geo::ErrorCode;
use serde::de::DeserializeOwned;
use std::{
    io,
    net::{IpAddr, SocketAddr},
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};
use ureq::{Agent, Body, http::Response};

const MAX_RESPONSE_BYTES: u64 = 512 * 1024;
const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_DEADLINE: Duration = Duration::from_secs(30);
const HEALTH_CHECKS_IN_FLIGHT: u32 = 1;
const HEALTH_CHECKS_PER_SECOND: u32 = 5;

/// A provider address. It is an IP address and port, so there is no name to resolve and no
/// path, credential or scheme to smuggle in. Traffic is plain HTTP.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Origin(SocketAddr);

impl Origin {
    /// A provider on this machine.
    pub fn loopback(address: SocketAddr) -> Result<Self, SetupError> {
        Self::when(address, address.ip().is_loopback())
    }

    /// A provider on a private network the operator controls. Journeys cross that network
    /// unencrypted.
    pub fn private_network(address: SocketAddr) -> Result<Self, SetupError> {
        let private = match address.ip() {
            IpAddr::V4(ip) => ip.is_private(),
            IpAddr::V6(ip) => ip.is_unique_local(),
        };
        Self::when(address, private)
    }

    fn when(address: SocketAddr, allowed: bool) -> Result<Self, SetupError> {
        let scoped = matches!(address, SocketAddr::V6(a) if a.scope_id() != 0);
        if allowed && !scoped && address.port() != 0 {
            Ok(Self(address))
        } else {
            Err(SetupError::ForbiddenOrigin)
        }
    }
}

/// Limits on the lookups one adapter sends. A call over either count is refused at once with
/// [`ErrorCode::RateLimited`] and never queued. Health checks have a small fixed allowance of
/// their own: one at a time and five per second.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Limits {
    /// For the whole call, from connecting to the last byte. At most 30 seconds.
    pub deadline: Duration,
    pub max_in_flight: u32,
    /// Counted in fixed one-second windows.
    pub max_per_second: u32,
}

/// No derived `Debug`: a request passes through here with its point or search text.
pub(crate) struct Client {
    agent: Agent,
    origin: Origin,
    lookups: Gate,
    health_checks: Gate,
}

struct Gate {
    max_in_flight: u32,
    max_per_second: u32,
    usage: Mutex<Usage>,
}

struct Usage {
    window: Instant,
    started: u32,
    in_flight: u32,
}

impl Gate {
    fn new(max_in_flight: u32, max_per_second: u32) -> Self {
        Self {
            max_in_flight,
            max_per_second,
            usage: Mutex::new(Usage {
                window: Instant::now(),
                started: 0,
                in_flight: 0,
            }),
        }
    }

    fn admit(&self) -> Result<Permit<'_>, ErrorCode> {
        let mut usage = self.usage.lock().unwrap_or_else(PoisonError::into_inner);
        if usage.window.elapsed() >= Duration::from_secs(1) {
            usage.window = Instant::now();
            usage.started = 0;
        }
        if usage.in_flight >= self.max_in_flight || usage.started >= self.max_per_second {
            return Err(ErrorCode::RateLimited);
        }
        usage.started += 1;
        usage.in_flight += 1;
        Ok(Permit(&self.usage))
    }
}

struct Permit<'a>(&'a Mutex<Usage>);

impl Drop for Permit<'_> {
    fn drop(&mut self) {
        let mut usage = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        usage.in_flight -= 1;
    }
}

/// A complete answer of any status except a redirect or a known provider failure.
pub(crate) struct Reply {
    pub ok: bool,
    body: Vec<u8>,
}

impl Reply {
    /// The parser's message can quote the body, so it is dropped here.
    pub fn json<T: DeserializeOwned>(&self) -> Result<T, ErrorCode> {
        serde_json::from_slice(&self.body).map_err(|_| ErrorCode::MalformedResponse)
    }
}

impl Client {
    pub fn new(origin: Origin, limits: Limits) -> Result<Self, SetupError> {
        if limits.deadline.is_zero()
            || limits.deadline > MAX_DEADLINE
            || limits.max_in_flight == 0
            || limits.max_per_second == 0
        {
            return Err(SetupError::InvalidConfig);
        }
        let agent = Agent::config_builder()
            .timeout_global(Some(limits.deadline))
            // ureq otherwise reads HTTP_PROXY and would send journeys through it.
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            // A fresh connection per call, so a restarted provider never meets a dead one.
            .max_idle_connections(0)
            .max_response_header_size(MAX_HEADER_BYTES)
            .user_agent("")
            .build()
            .into();
        Ok(Self {
            agent,
            origin,
            lookups: Gate::new(limits.max_in_flight, limits.max_per_second),
            health_checks: Gate::new(HEALTH_CHECKS_IN_FLIGHT, HEALTH_CHECKS_PER_SECOND),
        })
    }

    pub fn post(&self, path: &str, body: &impl serde::Serialize) -> Result<Reply, ErrorCode> {
        let _permit = self.lookups.admit()?;
        let body = serde_json::to_vec(body).map_err(|_| ErrorCode::InvalidRequest)?;
        read(
            self.agent
                .post(self.url(path))
                .content_type("application/json")
                .send(&body),
        )
    }

    pub fn get(&self, path: &str, query: &[(&str, &str)]) -> Result<Reply, ErrorCode> {
        let _permit = self.lookups.admit()?;
        read(
            self.agent
                .get(self.url(path))
                .query_pairs(query.iter().copied())
                .call(),
        )
    }

    /// Health check. Its own allowance means busy lookups cannot make a working provider look
    /// down, and repeated checks cannot crowd out lookups or flood the provider.
    pub fn status<T: DeserializeOwned>(&self) -> Result<T, ErrorCode> {
        let _permit = self.health_checks.admit()?;
        let reply = read(self.agent.get(self.url("/status")).call())?;
        if reply.ok {
            reply.json()
        } else {
            Err(ErrorCode::MalformedResponse)
        }
    }

    fn url(&self, path: &str) -> String {
        format!("http://{}{path}", self.origin.0)
    }
}

fn read(result: Result<Response<Body>, ureq::Error>) -> Result<Reply, ErrorCode> {
    let mut response = result.map_err(failure)?;
    let ok = match response.status().as_u16() {
        200 => true,
        401 => return Err(ErrorCode::ProviderAuthenticationFailed),
        403 => return Err(ErrorCode::ProviderAuthorisationFailed),
        429 => return Err(ErrorCode::ProviderRateLimited),
        400..=499 => false,
        500..=599 => return Err(ErrorCode::ProviderUnavailable),
        // Redirects are not followed. No other status has a meaning here.
        _ => return Err(ErrorCode::MalformedResponse),
    };
    let body = response
        .body_mut()
        .with_config()
        .limit(MAX_RESPONSE_BYTES)
        .read_to_vec()
        .map_err(failure)?;
    Ok(Reply { ok, body })
}

/// Keep only the kind of failure. The original error can name the URL.
fn failure(error: ureq::Error) -> ErrorCode {
    match error {
        ureq::Error::Timeout(_) => ErrorCode::Timeout,
        ureq::Error::Io(e) if e.kind() == io::ErrorKind::TimedOut => ErrorCode::Timeout,
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed => ErrorCode::ProviderUnavailable,
        _ => ErrorCode::MalformedResponse,
    }
}
