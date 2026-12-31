//! What an operator could see. One test, because it changes process-wide state.
mod mock;

use huber_geo::*;
use huber_geo_providers::{PhotonGeocoder, ValhallaRouter};
use mock::*;
use serde_json::json;
use std::{sync::Mutex, time::Duration};

static LINES: Mutex<Vec<String>> = Mutex::new(Vec::new());

struct Capture;
impl log::Log for Capture {
    fn enabled(&self, _: &log::Metadata) -> bool {
        true
    }
    fn log(&self, record: &log::Record) {
        LINES
            .lock()
            .unwrap()
            .push(format!("{} {}", record.target(), record.args()));
    }
    fn flush(&self) {}
}

#[test]
fn journeys_reach_no_log_and_no_proxy() {
    log::set_logger(&Capture).unwrap();
    log::set_max_level(log::LevelFilter::Trace);
    let proxy = Mock::start(|_| Answer::ok("{}"));
    // SAFETY: this is the only test in the process and no other thread reads the environment.
    unsafe {
        for name in ["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
            std::env::set_var(name, format!("http://{}", proxy.address));
        }
        // These could exempt loopback and hide a proxy that is still in use.
        for name in ["NO_PROXY", "no_proxy"] {
            std::env::remove_var(name);
        }
    }

    let echo = |request: &str| Answer::Status(400, json!({"error": request}).to_string());
    let answers: [fn(&str) -> Answer; 4] = [
        |_| Answer::ok("{\"54.0472\": \"secretplace\"}"),
        |_| Answer::Raw(b"54.0472 secretplace\r\n\r\n".to_vec()),
        |_| Answer::After(Duration::from_millis(500), Box::new(Answer::ok("{}"))),
        echo,
    ];
    let (from, to) = (point(54.0472, -2.7988), point(54.0488, -2.8077));
    let mut results = Vec::new();
    for answer in answers {
        let mock = Mock::start(answer);
        let mut slow = config("valhalla", mock.address);
        slow.limits.deadline = Duration::from_millis(200);
        let router = ValhallaRouter::connect(slow.clone()).unwrap();
        slow.provider = provider("photon", "9.9.9-mock");
        let geocoder = PhotonGeocoder::connect(slow, "en").unwrap();
        results.push(format!("{:?}", router.route(from, to)));
        results.push(format!(
            "{:?}",
            geocoder.search("secretplace", rules().area)
        ));
        results.push(format!("{:?}", geocoder.reverse(from)));
        assert_eq!(
            mock.count(),
            3,
            "a call did not go straight to the provider"
        );
    }
    assert_eq!(proxy.count(), 0);

    let logged = LINES.lock().unwrap().join("\n");
    // The capture works, so silence would mean something.
    assert!(logged.contains("ureq"), "nothing was captured");
    for text in [logged, results.join("\n")] {
        for secret in ["54.0", "2.79", "2.80", "secretplace"] {
            assert!(!text.contains(secret), "{secret} in {text}");
        }
    }
}
