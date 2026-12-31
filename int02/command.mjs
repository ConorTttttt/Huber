/// The one signed form. Field order must match crates/huber-statements/src/command.rs.
export const canonical = (c) =>
  JSON.stringify({
    id: c.id,
    actor: c.actor,
    request: c.request,
    revision: c.revision,
    action: c.action,
    epoch: c.epoch,
    market: c.market,
    expiry: c.expiry,
    driver: c.driver ?? undefined,
    signature: c.signature,
    route: c.route ?? null,
    quote_digest: c.quote_digest ?? null,
  });
