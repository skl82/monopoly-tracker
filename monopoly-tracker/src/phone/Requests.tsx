import { money, mostTheyCanRaise, playerById, unmortgageCost } from "../game/rules.ts";
import { openLifts, type LiftRequest, type RentRequest, type Table } from "../game/table.ts";

/**
 * What players have asked for from their phones and nobody has answered yet. Lifting a mortgage is the
 * banker's call. Rent is between players, but the banker can settle it for someone without a phone.
 */
export default function Requests({
  table,
  onPay,
  onDismiss,
  onOut,
  onLift,
}: {
  table: Table;
  onPay: (r: RentRequest) => void;
  onDismiss: (r: RentRequest) => void;
  onOut: (r: RentRequest) => void;
  onLift: (l: LiftRequest, approve: boolean) => void;
}) {
  const { requests } = table;
  const lifts = openLifts(table);
  if (requests.length + lifts.length === 0) return null;
  return (
    <section className="mb-4 rounded-xl bg-amber-50 p-3 shadow-sm ring-1 ring-amber-200">
      <h2 className="mb-2 text-sm font-semibold">Requests from phones</h2>
      <ul className="space-y-2">
        {lifts.map((l) => {
          const player = playerById(table.game, l.playerId)!;
          const cost = unmortgageCost(l.property);
          const short = cost - player.cash;
          return (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <b>{player.name}</b> asked the bank to lift the mortgage on {l.property} for {money(cost)}.
                {short > 0 && ` ${player.name} needs ${money(short)} more.`}
              </span>
              <span className="flex gap-2">
                <button className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40" disabled={short > 0} onClick={() => onLift(l, true)}>
                  Approve
                </button>
                <button className="rounded-md bg-surface px-3 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50" onClick={() => onLift(l, false)}>
                  Decline
                </button>
              </span>
            </li>
          );
        })}
        {requests.map((r) => {
          const payer = playerById(table.game, r.payerId);
          const owner = playerById(table.game, r.ownerId);
          if (!payer || !owner) return null;
          const canRaise = mostTheyCanRaise(table.game, payer.id) >= r.amount;
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <b>{owner.name}</b> asked <b>{payer.name}</b> for {money(r.amount)} for {r.property}
                {r.dice ? ` (rolled ${r.dice})` : ""}.
                {canRaise && payer.cash < r.amount && ` ${payer.name} needs ${money(r.amount - payer.cash)} more.`}
                {!canRaise && ` ${payer.name} can't cover it.`}
              </span>
              <span className="flex gap-2">
                {canRaise ? (
                  <button className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40" disabled={payer.cash < r.amount} onClick={() => onPay(r)}>
                    Pay for {payer.name}
                  </button>
                ) : (
                  <button className="rounded-md bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700" onClick={() => onOut(r)}>
                    Take {payer.name} out
                  </button>
                )}
                <button className="rounded-md bg-surface px-3 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50" onClick={() => onDismiss(r)}>
                  Dismiss
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
