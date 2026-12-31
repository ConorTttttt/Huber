CREATE TABLE authority(
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    epoch INTEGER NOT NULL CHECK(epoch>0),
    now INTEGER NOT NULL CHECK(now>=0),
    seq INTEGER NOT NULL CHECK(seq>=0),
    sheet TEXT NOT NULL CHECK(json_valid(sheet)),
    pin TEXT NOT NULL
) STRICT;

CREATE TABLE participant(
    actor INTEGER PRIMARY KEY CHECK(actor BETWEEN 1 AND 5),
    public_key TEXT UNIQUE,
    shift_until INTEGER CHECK(shift_until>=0),
    high_water INTEGER CHECK(high_water>=0)
) STRICT;

CREATE TABLE ride(
    request INTEGER PRIMARY KEY CHECK(request>0),
    passenger INTEGER NOT NULL REFERENCES participant(actor),
    driver INTEGER NOT NULL REFERENCES participant(actor),
    deadline INTEGER NOT NULL CHECK(deadline>=0),
    quote TEXT NOT NULL CHECK(json_valid(quote)),
    phase TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK(revision>=0),
    needs_sync INTEGER NOT NULL CHECK(needs_sync IN (0,1)),
    settlement TEXT CHECK(json_valid(settlement)),
    pickup TEXT NOT NULL,
    destination TEXT NOT NULL,
    confirm_at INTEGER NOT NULL CHECK(confirm_at>=0),
    halfway INTEGER NOT NULL CHECK(halfway IN (0,1)),
    reported INTEGER NOT NULL CHECK(reported IN (0,1)),
    agreement TEXT CHECK(json_valid(agreement)),
    CHECK(driver<>passenger),
    UNIQUE(request, passenger, driver)
) STRICT;

CREATE TABLE hold(
    request INTEGER PRIMARY KEY,
    passenger INTEGER NOT NULL UNIQUE,
    driver INTEGER UNIQUE,
    FOREIGN KEY(request, passenger) REFERENCES ride(request, passenger),
    FOREIGN KEY(request, passenger, driver) REFERENCES ride(request, passenger, driver)
) STRICT;

CREATE UNIQUE INDEX ride_passenger ON ride(request, passenger);

CREATE TABLE outcomes(
    id TEXT PRIMARY KEY,
    digest BLOB NOT NULL CHECK(length(digest)=32),
    command TEXT NOT NULL CHECK(json_valid(command)),
    result TEXT NOT NULL CHECK(json_valid(result))
) STRICT;
