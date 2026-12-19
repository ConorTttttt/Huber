"""Policy only. One trusted review key. No power to mutate a Rust ride."""

import witness
from wire import Ed25519PrivateKey, public, unpack, pack, require
from cryptography.exceptions import InvalidSignature


def review(case, now, decision, pin):
    # case binds region, epoch, ride, revision, report time and report digest.
    require(case[-2] + 300 <= now < case[-2] + 900, "review window")
    domain, binding, observed, evidence = unpack(decision, pin)
    require(
        domain == "hc04.physical-end"
        and binding == case
        and case[-2] <= observed <= now
        and evidence == "verified-end",
        "evidence",
    )
    return dict(release=True, eligible=False, paid=False)


if __name__ == "__main__":
    judge, driver = Ed25519PrivateKey.generate(), Ed25519PrivateKey.generate()
    case = [1, 2, 17, 9, 100, "synthetic-report"]

    def sign(key, verdict="verified-end"):
        return pack(key, ["hc04.physical-end", case, 350, verdict])

    for t, msg, binding in [
        (399, sign(judge), case),
        (400, sign(driver), case),
        (400, sign(judge, "unknown"), case),
        (1000, sign(judge), case),
        (400, sign(judge), [1, 2, 18, *case[3:]]),
    ]:
        try:
            review(binding, t, msg, public(judge))
        except (ValueError, InvalidSignature):
            continue
        raise AssertionError
    assert review(case, 400, sign(judge), public(judge)) == dict(
        release=True, eligible=False, paid=False
    )
    print("review: five denials and one evidence-based release recommendation")
