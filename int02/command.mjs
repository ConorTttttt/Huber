import { sha256 } from "./authority.mjs";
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

const pick = (o, ...keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
/// The digest that Accept and the ride agreement sign, from the fare a person is shown.
/// Field order must match FareQuote in crates/huber-core/src/fare.rs.
export function quoteDigest({ sheet, estimate, fare }) {
  const rate = (unit) => pick(unit, "index", "size", "rate");
  return sha256(
    JSON.stringify({
      sheet: {
        ...pick(sheet, "market", "alliance", "id", "version"),
        payment: pick(sheet.payment, "index", "decimals"),
        distance: rate(sheet.distance),
        travel: rate(sheet.travel),
        waiting: rate(sheet.waiting),
        ...pick(sheet, "base", "minimum", "fee_bps"),
      },
      estimate: pick(
        estimate,
        "metres",
        "travel_seconds",
        "billable_wait_seconds",
      ),
      fare: pick(fare, "driver", "cooperative", "total"),
    }),
  );
}
