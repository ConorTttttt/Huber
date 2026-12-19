"""Bounded BFS. Each request has fixed parties. No cryptography or distributed writers."""

from collections import deque

# Request 1 conflicts on driver with 2, and passenger with 3.
parties = [(0, 0), (1, 0), (0, 1)]


# Status encodes a finite idempotency table: each edge has a distinct command
# ID per request. Remember the epoch of the last confirmed outcome separately.
def successors(s, symmetric):
    clock, epoch, rides, certs, down = s
    if down:
        yield (clock, epoch, rides, certs, False)
        return
    yield (clock, epoch, rides, certs, True)
    if epoch == 1:
        yield (clock, 2, rides, certs, False)
    if clock < 2:
        yield (
            clock + 1,
            epoch,
            tuple("expired" if r == "pending" and clock == 1 else r for r in rides),
            certs,
            False,
        )
    for i, phase in enumerate(rides):
        p, d = parties[i]
        if phase == "new":
            if clock >= 2 or any(
                r in ("pending", "confirmed")
                and (d == parties[j][1] or symmetric and p == parties[j][0])
                for j, r in enumerate(rides)
            ):
                continue
            choices = ["pending"]
        elif phase == "pending":
            choices = ["cancelled", "confirmed"]
        elif phase == "confirmed":
            choices = ["completed"]
        else:
            continue
        for choice in choices:
            rs = list(rides)
            rs[i] = choice
            cs = list(certs)
            if choice == "confirmed":
                cs[i] = epoch
            yield clock, epoch, tuple(rs), tuple(cs), False
    # Redelivery is a stutter: only the persisted result is read.
    yield s


def explore(symmetric):
    init = (0, 1, ("new",) * 3, (0,) * 3, False)
    seen = {init}
    todo = deque([init])
    edges = stale = 0
    while todo:
        state = todo.popleft()
        clock, epoch, rides, certs, down = state
        active = [
            parties[i] for i, r in enumerate(rides) if r in ("pending", "confirmed")
        ]
        for k in [0, 1]:
            if len({a[k] for a in active}) != len(active):
                return state
        for phase, issued in zip(rides, certs):
            assert bool(issued) == (phase in ("confirmed", "completed"))
            if issued and (phase != "confirmed" or issued != epoch or clock >= 2):
                stale += 1
        for nxt in successors(state, symmetric):
            edges += 1
            assert all(not old or old == new for old, new in zip(certs, nxt[3]))
            if down or nxt[4]:
                assert state[:4] == nxt[:4]
            if nxt not in seen:
                seen.add(nxt)
                todo.append(nxt)
    print("states", len(seen), "edges", edges, "historical observations", stale)


assert explore(True) is None
bad = explore(False)
assert bad
print("driver-only negative control", bad)
