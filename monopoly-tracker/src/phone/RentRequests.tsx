import { money, mostTheyCanRaise, playerById } from "../game/rules.ts";
import type { RentRequest, Table } from "../game/table.ts";

/** Rent asked for from a phone and not answered yet. The banker can settle it for a player without a phone. */
export default function RentRequests({
  requests,
  table,
  onPay,
  onDismiss,
  onOut,
}: {
  requests: RentRequest[];
  table: Table;
  onPay: (r: RentRequest) => void;
  onDismiss: (r: RentRequest) => void;
  onOut: (r: RentRequest) => void;
}) {
  if (requests.length === 0) return null;
  return (
    <section className="mb-4 rounded-xl bg-amber-50 p-3 shadow-sm ring-1 ring-amber-200">
      <h2 className="mb-2 text-sm font-semibold">Rent requests</h2>
      <ul className="space-y-2">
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
