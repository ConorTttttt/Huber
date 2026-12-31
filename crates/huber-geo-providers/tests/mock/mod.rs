//! A local HTTP server that misbehaves on demand. Its answers are invented. They test how the
//! adapters handle an answer, never whether a road or address is right.
#![allow(dead_code)]
use huber_geo::{Area, Point, Provider, ServiceRules};
use huber_geo_providers::{Limits, Origin, ProviderConfig};
use serde_json::{Value, json};
use std::{
    io::{Read, Write},
    net::{SocketAddr, TcpListener, TcpStream},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering},
    },
    thread::{self, JoinHandle},
    time::Duration,
};

pub enum Answer {
    Status(u16, String),
    /// Exact bytes, then the connection closes.
    Raw(Vec<u8>),
    After(Duration, Box<Answer>),
    /// Valid headers, then one byte at a time for longer than any test deadline.
    Trickle,
}

impl Answer {
    pub fn ok(body: impl ToString) -> Self {
        Self::Status(200, body.to_string())
    }
}

type Handler = dyn Fn(&str) -> Answer + Send + Sync;

pub struct Mock {
    pub address: SocketAddr,
    /// Raw requests, without the health checks.
    pub requests: Arc<Mutex<Vec<String>>>,
    pub health_checks: Arc<AtomicUsize>,
    /// How long `/status` takes to answer, in milliseconds.
    pub health_delay: Arc<AtomicU64>,
    stopping: Arc<AtomicBool>,
    accepting: Option<JoinHandle<()>>,
}

impl Mock {
    /// Answers `/status` as `versions` and everything else with the handler.
    pub fn start(handler: impl Fn(&str) -> Answer + Send + Sync + 'static) -> Self {
        Self::on("127.0.0.1:0".parse().unwrap(), handler)
    }

    pub fn on(
        address: SocketAddr,
        handler: impl Fn(&str) -> Answer + Send + Sync + 'static,
    ) -> Self {
        let listener = TcpListener::bind(address).unwrap();
        let address = listener.local_addr().unwrap();
        let requests = Arc::new(Mutex::new(Vec::new()));
        let stopping = Arc::new(AtomicBool::new(false));
        let handler: Arc<Handler> = Arc::new(handler);
        let (seen, stop) = (requests.clone(), stopping.clone());
        let health_checks = Arc::new(AtomicUsize::new(0));
        let health_delay = Arc::new(AtomicU64::new(0));
        let health = (health_checks.clone(), health_delay.clone());
        let accepting = thread::spawn(move || {
            for stream in listener.incoming() {
                if stop.load(Ordering::SeqCst) {
                    return;
                }
                let (handler, seen, health) = (handler.clone(), seen.clone(), health.clone());
                thread::spawn(move || serve(stream.unwrap(), &*handler, &seen, &health));
            }
        });
        Self {
            address,
            requests,
            health_checks,
            health_delay,
            stopping,
            accepting: Some(accepting),
        }
    }

    pub fn last_request(&self) -> String {
        self.requests.lock().unwrap().last().unwrap().clone()
    }

    pub fn count(&self) -> usize {
        self.requests.lock().unwrap().len()
    }
}

impl Drop for Mock {
    fn drop(&mut self) {
        self.stopping.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(self.address);
        self.accepting.take().unwrap().join().unwrap();
    }
}

fn read_request(stream: &mut TcpStream) -> String {
    let mut bytes = Vec::new();
    let mut chunk = [0; 4096];
    loop {
        let n = stream.read(&mut chunk).unwrap_or(0);
        bytes.extend_from_slice(&chunk[..n]);
        let text = String::from_utf8_lossy(&bytes).into_owned();
        if let Some((head, body)) = text.split_once("\r\n\r\n") {
            let length = head
                .lines()
                .filter_map(|l| l.split_once(':'))
                .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
                .map_or(0, |(_, v)| v.trim().parse().unwrap());
            if body.len() >= length {
                return text;
            }
        }
        if n == 0 {
            return text;
        }
    }
}

fn serve(
    mut stream: TcpStream,
    handler: &Handler,
    seen: &Mutex<Vec<String>>,
    health: &(Arc<AtomicUsize>, Arc<AtomicU64>),
) {
    let request = read_request(&mut stream);
    let mut answer = if request.starts_with("GET /status ") {
        health.0.fetch_add(1, Ordering::SeqCst);
        thread::sleep(Duration::from_millis(health.1.load(Ordering::SeqCst)));
        Answer::ok(json!({
            "version": "9.9.9-mock", "tileset_last_modified": 1, "import_date": "2026-01-01T00:00:00Z"
        }))
    } else {
        let answer = handler(&request);
        seen.lock().unwrap().push(request);
        answer
    };
    while let Answer::After(delay, next) = answer {
        thread::sleep(delay);
        answer = *next;
    }
    let bytes = match answer {
        Answer::Status(status, body) => format!(
            "HTTP/1.1 {status} Mock\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
            body.len()
        )
        .into_bytes(),
        Answer::Raw(bytes) => bytes,
        Answer::Trickle => {
            let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n");
            for _ in 0..40 {
                if stream.write_all(b" ").is_err() {
                    return;
                }
                thread::sleep(Duration::from_millis(50));
            }
            return;
        }
        Answer::After(..) => unreachable!(),
    };
    // The client may already have given up.
    let _ = stream.write_all(&bytes);
}

pub fn point(lat: f64, lon: f64) -> Point {
    Point::new(lat, lon).unwrap()
}

/// Invented limits, not an approved service area.
pub fn rules() -> ServiceRules {
    ServiceRules {
        market: 1,
        area: Area::new(point(54.0, -2.9), point(54.1, -2.7)).unwrap(),
        max_snap_metres: 50,
    }
}

pub fn provider(id: &str, version: &str) -> Provider {
    serde_json::from_value(json!({
        "id": id, "software_version": version,
        "map_dataset_version": "mock-1", "map_attribution": "Synthetic",
    }))
    .unwrap()
}

pub fn config(id: &str, address: SocketAddr) -> ProviderConfig {
    ProviderConfig {
        origin: Origin::loopback(address).unwrap(),
        market: 1,
        provider: provider(id, "9.9.9-mock"),
        limits: Limits {
            deadline: Duration::from_secs(5),
            max_in_flight: 8,
            max_per_second: 1000,
        },
    }
}

/// A straight synthetic shape. Real shapes are only seen by the smoke test.
pub fn polyline6(points: &[(f64, f64)]) -> String {
    let mut encoded = String::new();
    let mut previous = [0i64; 2];
    for &(lat, lon) in points {
        for (axis, degrees) in [lat, lon].into_iter().enumerate() {
            let value = (degrees * 1e6).round() as i64;
            let delta = value - previous[axis];
            previous[axis] = value;
            let mut rest = (delta << 1) ^ (delta >> 63);
            while rest >= 32 {
                encoded.push(char::from((32 | (rest & 31)) as u8 + 63));
                rest >>= 5;
            }
            encoded.push(char::from(rest as u8 + 63));
        }
    }
    encoded
}

pub fn valhalla(length: Value, time: Value, points: &[(f64, f64)]) -> Value {
    json!({"trip": {
        "status": 0, "status_message": "Found route between points", "units": "kilometers",
        "summary": {"length": length, "time": time, "cost": 1.5, "has_toll": false},
        "legs": [{"shape": polyline6(points), "summary": {"length": length, "time": time}}],
        "locations": [], "language": "en-US",
    }})
}
