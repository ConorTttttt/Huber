CREATE TABLE key_version(
    version INTEGER PRIMARY KEY CHECK(version>0),
    public_key TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE history(
    sequence INTEGER PRIMARY KEY CHECK(sequence>=0),
    head TEXT NOT NULL CHECK(json_valid(head)),
    signature TEXT NOT NULL,
    command TEXT UNIQUE REFERENCES outcomes(id)
) STRICT;
