//! Memory under long streams. It counts every allocation in the process, so it runs as a plain
//! program without the standard test runner, whose own thread also allocates.
mod common;
use common::*;
use huber_rt::{synthetic::*, *};
use std::{
    alloc::{GlobalAlloc, Layout, System},
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
};

struct Counting;
static LIVE: AtomicUsize = AtomicUsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);

// SAFETY: every call goes unchanged to the system allocator. `realloc` uses the default,
// which calls these two.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let live = LIVE.fetch_add(layout.size(), Relaxed) + layout.size();
        PEAK.fetch_max(live, Relaxed);
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        LIVE.fetch_sub(layout.size(), Relaxed);
        unsafe { System.dealloc(ptr, layout) }
    }
}
#[global_allocator]
static ALLOCATOR: Counting = Counting;

/// Bytes the whole process added at most while `work` ran.
fn growth(work: impl FnOnce()) -> usize {
    let before = LIVE.load(Relaxed);
    PEAK.store(before, Relaxed);
    work();
    PEAK.load(Relaxed) - before
}

fn main() {
    memory_does_not_grow_with_the_stream_or_the_number_of_past_rides();
    println!("memory test passed");
}

fn memory_does_not_grow_with_the_stream_or_the_number_of_past_rides() {
    // 200,000 samples, over 160 hours at one every 3 seconds. The passenger never reads.
    let limits = TrackingLimits {
        max_grant_ms: u64::MAX / 4,
        max_rides: 8,
        ..TrackingLimits::provisional()
    };
    let w = World::with(limits);
    let mut publisher = w.publisher(session(1, 1)).unwrap();
    let mut stalled = w.subscriber(session(1, 1)).unwrap();
    let mut sender = TrackSender::new(session(1, 1), PlaintextSealer);
    let mut track = SyntheticTrack::new();
    let used = growth(|| {
        for _ in 0..200_000 {
            w.clock.advance(3_000);
            let sample = track.next(w.clock.now().unix_ms);
            publisher.publish(sender.frame(&sample).unwrap()).unwrap();
        }
    });
    assert_eq!(used, 0, "publishing allocated");
    assert_eq!(
        w.control.sweep(),
        Held {
            rides: 1,
            frames: 1
        }
    );
    assert_eq!(sequence(stalled.latest()), Some(200_000));

    // Rides one after another, each with its grants, connections and both phones' state, and
    // each revoked at its end.
    let limits = TrackingLimits {
        max_rides: 8,
        ..TrackingLimits::provisional()
    };
    let w = World::with(limits);
    let run = |requests: std::ops::Range<u64>| {
        let mut most = 0;
        for request in requests {
            let s = session(request, 1);
            let mut publisher = w.publisher(s).unwrap();
            let mut subscriber = w.subscriber(s).unwrap();
            let mut sender = TrackSender::new(s, PlaintextSealer);
            let mut receiver = TrackReceiver::new(s, PlaintextSealer, limits).unwrap();
            let sample = SyntheticTrack::new().next(w.clock.now().unix_ms);
            publisher.publish(sender.frame(&sample).unwrap()).unwrap();
            let now = w.clock.now();
            receiver.accept(&subscriber.latest(), now).unwrap();
            assert_eq!(receiver.view(now).sample, Some(sample));
            w.control.revoke(ride(request), TrackingEpoch::LAST);
            w.clock.advance(60_000);
            most = most.max(w.control.sweep().rides);
        }
        most
    };
    // Everything in the process counts here: issuer, verifier, transport and phones.
    let first = growth(|| assert_eq!(run(0..2_000), 5));
    let settled = LIVE.load(Relaxed);
    let later = growth(|| assert_eq!(run(2_000..12_000), 5));
    // Read before printing, because standard output has a buffer.
    let end = LIVE.load(Relaxed);
    println!("first 2,000 rides added at most {first} bytes, the next 10,000 {later}");
    assert_eq!(end, settled, "memory grew with past rides");
    assert!(later < 1_024, "{later} bytes at once");
    w.clock.advance(400_000);
    assert_eq!(
        w.control.sweep(),
        Held {
            rides: 0,
            frames: 0
        }
    );
}
