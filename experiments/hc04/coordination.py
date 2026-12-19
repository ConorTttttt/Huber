"""Finite-state safety exploration plus conditional recovery reachability."""

from collections import deque
from typing import NamedTuple


class State(NamedTuple):
    epoch: int = 1
    # Each replica caches an epoch. Zero denotes a crashed process.
    replicas: tuple = (1, 1)
    partition: bool = False
    quorum: bool = True
    rides: tuple = ("new", "new")
    committed: tuple = (0, 0)
    delivered: int = 0


def put(pair, i, x):
    return (pair[0], x) if i else (x, pair[1])


active = {"pending", "confirmed", "reported", "contested", "review"}


def conflicts(parties):
    return any(a == b for a, b in zip(*parties))


def successors(s, parties, fence):
    yield s._replace(partition=not s.partition)
    yield s._replace(quorum=not s.quorum)
    if s.quorum and s.epoch == 1:
        yield s._replace(epoch=2)
    for i, cache in enumerate(s.replicas):
        yield s._replace(replicas=put(s.replicas, i, 0))
        if not s.quorum or (s.partition and i):
            continue
        yield s._replace(replicas=put(s.replicas, i, s.epoch))
        if not cache:
            continue
        if s.committed[i]:
            # Retry reads the same immutable confirmation even after rotation.
            yield s._replace(delivered=s.delivered | 1 << i)
        if cache != s.epoch and fence:
            continue
        phase = s.rides[i]

        def move(value):
            return s._replace(rides=put(s.rides, i, value))

        if phase == "new":
            if (
                (fence or cache == s.epoch)
                and conflicts(parties)
                and s.rides[1 - i] in active
            ):
                continue
            yield move("pending")
        elif phase == "pending":
            yield move("cancelled")
            yield move("expired")
            yield move("confirmed")._replace(committed=put(s.committed, i, cache))
        elif phase == "confirmed":
            yield move("reported")
        elif phase == "reported":
            yield move("contested")  # physical dispute
            yield move("review")  # timeout
            yield move("agreed")
            yield move("fare-dispute")  # end acknowledged
        elif phase == "contested":
            yield move("review")
        elif phase == "review":
            yield move("adjudicated")  # independent end evidence


def explore(parties, fence):
    initial = State()
    seen = {initial}
    todo = deque([initial])
    edges = 0
    while todo:
        s = todo.popleft()
        if conflicts(parties) and all(r in active for r in s.rides):
            assert not fence
            print("unfenced overlap", s)
            return
        for t in successors(s, parties, fence):
            edges += 1
            for i, commit in enumerate(s.committed):
                if commit:
                    assert commit == t.committed[i]
                elif t.committed[i] and fence:
                    assert t.committed[i] == s.epoch
                if s.rides[i] in active and t.rides[i] not in active:
                    assert (s.rides[i], t.rides[i]) in {
                        ("pending", "cancelled"),
                        ("pending", "expired"),
                        ("reported", "agreed"),
                        ("reported", "fare-dispute"),
                        ("review", "adjudicated"),
                    }
            if t not in seen:
                seen.add(t)
                todo.append(t)
    assert fence
    # Construct a path from every state under stable connectivity, fair
    # refresh/retry, and an available reviewer with verified end evidence.
    for s in seen:

        def advance(**changes):
            nonlocal s
            target = s._replace(**changes)
            if target != s:
                assert target in successors(s, parties, fence)
            s = target

        advance(partition=False)
        advance(quorum=True)
        for i in range(2):
            advance(replicas=put(s.replicas, i, s.epoch))
            if s.committed[i]:
                advance(delivered=s.delivered | 1 << i)
            if s.rides[i] in ("reported", "contested"):
                advance(rides=put(s.rides, i, "review"))
            if s.rides[i] == "review":
                advance(rides=put(s.rides, i, "adjudicated"))
    print(parties, len(seen), "states", edges, "edges")


if __name__ == "__main__":
    for pair in [((0, 0), (0, 1)), ((0, 0), (1, 0))]:
        explore(pair, True)
        explore(pair, False)
