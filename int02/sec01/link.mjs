// The Market's only route to booking state: mutual TLS to the pinned witness.
import { request as https } from "node:https";
import { read } from "./device.mjs";
export function witness(input) {
  return new Promise((resolve, reject) => {
    const req = https(
      {
        host: "witness",
        port: 4444,
        ...JSON.parse(read("tls")),
        ca: JSON.parse(read("witness")).cert,
        agent: false,
        method: "POST",
        minVersion: "TLSv1.3",
      },
      (res) => {
        let data = "";
        res.on("data", (part) => (data += part));
        res.on("end", () => {
          if (res.statusCode !== 200)
            return reject(Error("Witness " + res.statusCode));
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.setTimeout(3000, () => req.destroy(Error("Timeout")));
    req.on("error", reject);
    req.end(JSON.stringify(input));
  });
}
