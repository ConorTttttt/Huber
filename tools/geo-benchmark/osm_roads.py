#!/usr/bin/env python3
"""Extract the road network from an OSM PBF. Python 3.10+, standard library only.

The result lets audit-routes.py check a provider's geometry against the raw OSM tags that
every engine was built from. It is not an independent survey of the roads.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
import zlib
from pathlib import Path

WAY_TAGS = ("highway", "oneway", "junction", "access", "vehicle", "motor_vehicle", "motorcar",
            "motorcar:conditional", "motor_vehicle:conditional", "access:conditional", "taxi", "psv",
            "bridge", "tunnel", "name", "ref", "route", "waterway")


def varint(buf, pos):
    result = shift = 0
    while True:
        byte = buf[pos]
        pos += 1
        result |= (byte & 127) << shift
        if byte < 128:
            return result, pos
        shift += 7


def fields(buf):
    """Yield (field number, value) from one protobuf message."""
    pos, end = 0, len(buf)
    while pos < end:
        key, pos = varint(buf, pos)
        wire = key & 7
        if wire == 0:
            value, pos = varint(buf, pos)
        elif wire == 2:
            size, pos = varint(buf, pos)
            value, pos = buf[pos:pos + size], pos + size
        elif wire in (1, 5):
            size = 8 if wire == 1 else 4
            value, pos = buf[pos:pos + size], pos + size
        else:
            raise ValueError("unsupported protobuf wire type")
        if pos > end:
            raise ValueError("truncated protobuf message")
        yield key >> 3, value


def packed(buf, signed=False):
    values, pos, end = [], 0, len(buf)
    while pos < end:
        value, pos = varint(buf, pos)
        values.append((value >> 1) ^ -(value & 1) if signed else value)
    return values


def running(deltas):
    total = 0
    for delta in deltas:
        total += delta
        yield total


def blocks(path):
    with path.open("rb") as stream:
        while head := stream.read(4):
            header = dict(fields(stream.read(struct.unpack(">I", head)[0])))
            blob = dict(fields(stream.read(header[3])))
            if bytes(header[1]) != b"OSMData":
                continue
            if 1 in blob:
                yield blob[1]
            elif 3 in blob:
                yield zlib.decompress(blob[3])
            else:
                raise ValueError("unsupported PBF compression")


def groups(path):
    for block in blocks(path):
        strings, found, scale = [], [], {17: 100, 19: 0, 20: 0}
        for number, value in fields(block):
            if number == 1:
                strings = [bytes(s).decode("utf-8", "replace") for _, s in fields(value)]
            elif number == 2:
                found.append(value)
            elif number in scale:
                # Offsets are signed 64-bit integers.
                scale[number] = value - 2**64 if value >= 2**63 else value
        for group in found:
            yield strings, scale, group


def tags_of(message, strings):
    return {strings[k]: strings[v] for k, v in
            zip(packed(message.get(2, b"")), packed(message.get(3, b"")))}


def ways_and_restrictions(path):
    ways, restrictions = {}, []
    for strings, _, group in groups(path):
        for number, value in fields(group):
            if number == 3:
                message = dict(fields(value))
                tags = tags_of(message, strings)
                # Ferries and rivers show when a route takes a boat, or crosses water without a bridge.
                river = tags.get("waterway") == "river" and "tunnel" not in tags
                if "highway" in tags or tags.get("route") == "ferry" or river:
                    ways[message[1]] = {
                        "nodes": list(running(packed(message.get(8, b""), signed=True))),
                        "tags": {k: tags[k] for k in WAY_TAGS if k in tags},
                    }
            elif number == 4:
                message = dict(fields(value))
                tags = tags_of(message, strings)
                if tags.get("type") != "restriction":
                    continue
                kind = tags.get("restriction:motorcar") or tags.get("restriction")
                exempt = tags.get("except", "").replace(" ", "").split(";")
                if not kind or {"motorcar", "motor_vehicle"} & set(exempt):
                    continue
                roles = [strings[i] for i in packed(message.get(8, b""))]
                members = list(zip(roles, packed(message.get(10, b"")),
                                   running(packed(message.get(9, b""), signed=True))))
                via = [m for role, m_type, m in members if role == "via" and m_type == 0]
                if len(via) != 1:  # Via-way restrictions are not audited.
                    continue
                restrictions.append({
                    "id": message[1], "kind": kind, "via": via[0],
                    "from": [m for role, t, m in members if role == "from" and t == 1],
                    "to": [m for role, t, m in members if role == "to" and t == 1],
                })
    return ways, restrictions


def node_positions(path, wanted):
    positions = {}
    for _, scale, group in groups(path):
        lat0, lon0, step = scale[19], scale[20], scale[17]
        for number, value in fields(group):
            if number == 2:
                dense = dict(fields(value))
                rows = zip(*(running(packed(dense[k], signed=True)) for k in (1, 8, 9)))
            elif number == 1:
                node = dict(fields(value))
                rows = [[(node[k] >> 1) ^ -(node[k] & 1) for k in (1, 8, 9)]]
            else:
                continue
            for identifier, lat, lon in rows:
                if identifier in wanted:
                    positions[identifier] = [(lon0 + step * lon) / 1e9, (lat0 + step * lat) / 1e9]
    return positions


def extract(path, bbox=None):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1 << 20):
            digest.update(chunk)
    ways, restrictions = ways_and_restrictions(path)
    positions = node_positions(path, {n for way in ways.values() for n in way["nodes"]})
    if bbox:
        west, south, east, north = bbox
        inside = {n for n, (lon, lat) in positions.items()
                  if west <= lon <= east and south <= lat <= north}
        ways = {k: w for k, w in ways.items() if inside.intersection(w["nodes"])}
        restrictions = [r for r in restrictions if r["via"] in inside]
    # OSM splits member ways at the via node. Where it did not, the turn is ambiguous: skip it.
    def ends_at(way, node):
        return way in ways and node in (ways[way]["nodes"][0], ways[way]["nodes"][-1])

    restrictions = [r for r in restrictions
                    if all(ends_at(w, r["via"]) for w in r["from"] + r["to"])]
    # Ways can cross the extract boundary. Their missing nodes are dropped.
    for way in ways.values():
        way["nodes"] = [n for n in way["nodes"] if n in positions]
    rivers = {k: w for k, w in ways.items() if "highway" not in w["tags"] and "waterway" in w["tags"]}
    ways = {k: w for k, w in ways.items() if k not in rivers}
    kept = {n for w in ways.values() for n in w["nodes"]}
    return {
        "pbf_sha256": digest.hexdigest(), "bbox": bbox,
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "nodes": {str(n): positions[n] for n in sorted(kept)},
        "ways": {str(k): ways[k] for k in sorted(ways)},
        "rivers": [[positions[n] for n in rivers[k]["nodes"]] for k in sorted(rivers)],
        "restrictions": restrictions,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--bbox", type=float, nargs=4, metavar=("W", "S", "E", "N"))
    parser.add_argument("--out", type=Path, required=True, help="keep this file outside Git")
    args = parser.parse_args(argv)
    try:
        network = extract(args.pbf, args.bbox)
    except (OSError, ValueError, KeyError, IndexError, zlib.error) as error:
        parser.exit(2, f"osm_roads: {error}\n")
    args.out.write_text(json.dumps(network), encoding="utf-8")
    print(f"{len(network['ways'])} ways, {len(network['nodes'])} nodes, "
          f"{len(network['restrictions'])} turn restrictions", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
