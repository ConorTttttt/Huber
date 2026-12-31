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

CREATE TABLE marketplace(
    genesis TEXT NOT NULL CHECK(json_valid(genesis)),
    roster TEXT NOT NULL CHECK(json_valid(roster)),
    policy TEXT NOT NULL CHECK(json_valid(policy))
) STRICT;

CREATE TABLE binding(
    participant INTEGER NOT NULL REFERENCES participant(actor),
    agent_version INTEGER NOT NULL CHECK(agent_version>0),
    role TEXT NOT NULL CHECK(role IN ('passenger','driver')),
    agent TEXT NOT NULL UNIQUE,
    PRIMARY KEY(participant, agent_version)
) STRICT;

CREATE TABLE standing(
    participant INTEGER PRIMARY KEY REFERENCES participant(actor),
    state TEXT NOT NULL CHECK(state='suspended')
) STRICT;

CREATE TABLE authorship(
    command TEXT PRIMARY KEY REFERENCES outcomes(id),
    statement TEXT NOT NULL CHECK(json_valid(statement)),
    signature TEXT NOT NULL
) STRICT;
