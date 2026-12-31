// The test matrix. A later work package adds a row, plus a step in protocol.mjs if the
// fault is new. `faults` is how many recoveries a complete journey must report.
// `rejections` is how many zome calls the journey makes in order to see them refused.
export const scenarios = {
  normal: {
    about: "Established browser journey",
    browser: [],
    faults: { "market-kill": 1, "conductor-restart": 2 },
    rejections: 8,
  },
  delayed: {
    about: "Established browser journey, peers unknown until late",
    browser: ["--delayed"],
    faults: { "market-kill": 1, "conductor-restart": 2 },
    rejections: 8,
  },
  restart: {
    about: "One signer's conductor restarts between the two signatures",
    faults: { "conductor-restart": 1 },
    rejections: 0,
  },
  "clean-restart": {
    about: "All conductors and the Market stop and reopen mid-ride",
    faults: { "fleet-restart": 1 },
    rejections: 0,
  },
  "conductor-kill": {
    about: "One signer's conductor is killed before it holds the receipt",
    faults: { "conductor-kill": 1 },
    rejections: 0,
  },
  "lost-response": {
    about: "Replies are dropped and the exact request is sent again",
    faults: { "lost-response": 3 },
    rejections: 0,
  },
};
export const names = Object.keys(scenarios);
