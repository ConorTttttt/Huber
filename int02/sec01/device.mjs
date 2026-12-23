// Enrollment bundles contain only public material. A local administrator approves the mapping.
import { execFileSync } from "node:child_process";
import { createPrivateKey, createPublicKey, randomBytes } from "node:crypto";
import {
  unlinkSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
} from "node:fs";
process.umask(0o077);
export const read = (name) => readFileSync("/state/" + name, "utf8");
export const fresh = () => randomBytes(32).toString("hex");
export function publish(name, data) {
  writeFileSync("/state/" + name + ".new", data);
  renameSync("/state/" + name + ".new", "/state/" + name);
}
export function credential(name, replace = false) {
  if (replace || !existsSync("/state/tls")) {
    const key = execFileSync("openssl", ["genpkey", "-algorithm", "ED25519"], {
      encoding: "utf8",
    });
    writeFileSync("/tmp/issuer", key, { flag: "wx" });
    const cert = execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-new",
        "-days",
        "7",
        "-key",
        "/tmp/issuer",
        "-subj",
        "/CN=" + name,
        "-addext",
        "subjectAltName=DNS:" + name,
        "-addext",
        "basicConstraints=critical,CA:FALSE",
        "-addext",
        "extendedKeyUsage=" + (name === "market" ? "serverAuth" : "clientAuth"),
      ],
      { encoding: "utf8" },
    );
    unlinkSync("/tmp/issuer");
    publish("tls", JSON.stringify({ key, cert }));
  }
  return JSON.parse(read("tls"));
}
if (process.argv[2] === "init") {
  const { cert } = credential("market");
  if (!existsSync("/state/signer")) {
    if (existsSync("/state/market.sqlite")) throw Error("Missing signer");
    publish("signer", fresh());
    publish("network", fresh());
    publish("suspended", "[]");
  }
  const signer = createPrivateKey({
    key: Buffer.from(
      "302e020100300506032b657004220420" + read("signer"),
      "hex",
    ),
    type: "pkcs8",
    format: "der",
  });
  const authority = createPublicKey(signer)
    .export({ type: "spki", format: "der" })
    .subarray(-32)
    .toString("hex");
  publish(
    "public",
    JSON.stringify({ cert, authority, network: read("network") }),
  );
}
if (process.argv[2] === "replace") {
  const old = JSON.parse(read("public"));
  const { cert } = credential("slot" + old.slot, true);
  publish("public", JSON.stringify({ ...old, cert }));
}
