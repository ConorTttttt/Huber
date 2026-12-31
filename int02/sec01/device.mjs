// Enrollment bundles contain only public material. A local administrator approves the mapping.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  unlinkSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
} from "node:fs";
import { charter, publicKey, sha256 } from "../authority.mjs";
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
        "extendedKeyUsage=" +
          ({ market: "serverAuth,clientAuth", witness: "serverAuth" }[name] ??
            "clientAuth"),
      ],
      { encoding: "utf8" },
    );
    unlinkSync("/tmp/issuer");
    publish("tls", JSON.stringify({ key, cert }));
  }
  return JSON.parse(read("tls"));
}
if (process.argv[2] === "market")
  publish("public", JSON.stringify({ cert: credential("market").cert }));
if (process.argv[2] === "witness") {
  const { cert } = credential("witness");
  if (!existsSync("/state/founding")) {
    if (existsSync("/state/witness.sqlite")) throw Error("Missing keys");
    const signer = fresh();
    const heads = fresh();
    const epoch = Date.now();
    publish("network", fresh());
    publish("suspended", "[]");
    publish(
      "founding",
      JSON.stringify({ signer, heads, epoch, ...charter(signer, heads) }),
    );
  }
  const { signer, heads, epoch, genesis } = JSON.parse(read("founding"));
  // Participants pin this at setup. Nothing the Market says later can change it.
  publish(
    "public",
    JSON.stringify({
      cert,
      authority: publicKey(signer),
      witness: publicKey(heads),
      key_version: 1,
      marketplace: sha256(genesis),
      epoch,
      network: read("network"),
    }),
  );
}
if (process.argv[2] === "replace") {
  const old = JSON.parse(read("public"));
  const { cert } = credential("slot" + old.slot, true);
  publish("public", JSON.stringify({ ...old, cert }));
}
