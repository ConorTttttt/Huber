import { randomBytes } from "node:crypto";
export function deny() {
  throw Object.assign(Error("Denied"), { status: 403 });
}
export class Sessions {
  constructor(slot, clock = () => performance.now()) {
    this.slot = slot;
    this.clock = clock;
  }
  reset() {
    this.live = null;
    this.code = randomBytes(32).toString("hex");
    this.until = this.clock() + 120000;
    return this.code;
  }
  login(code, slot, market) {
    if (
      !this.code ||
      code !== this.code ||
      this.clock() >= this.until ||
      slot !== this.slot ||
      market !== 1
    )
      deny();
    this.code = null;
    this.live = randomBytes(32).toString("hex");
    this.end = this.clock() + 300000;
    return this.live;
  }
  check(header) {
    if (
      !this.live ||
      this.clock() >= this.end ||
      header !== "Bearer " + this.live
    )
      deny();
  }
}
export async function body(req) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 8192) deny();
  }
  return data;
}
