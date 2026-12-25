import { levelOf, money, mortgageInterest, mortgageValue, mostTheyCanRaise, playerById, setNames, totalHouses, unmortgageCost } from "../game/rules.ts";
import { buildingsText, housesPrice, liftText, openBank, openTakeovers, takeoverCost, tryBank, type BankRequest, type RentRequest, type Table, type Takeover } from "../game/table.ts";

/**
 * What players have asked for from their phones and nobody has answered yet. Mortgages to lift and houses
 * are the banker's call. Rent is between players, but the banker can settle it for someone without a phone.
 */
export default function Requests({
  table,
  onPay,
  onDismiss,
  onOut,
  onBank,
  onTakeover,
}: {
  table: Table;
  onPay: (r: RentRequest) => void;
  onDismiss: (r: RentRequest) => void;
  onOut: (r: RentRequest) => void;
  onBank: (b: BankRequest, approve: boolean) => void;
  onTakeover: (t: Takeover, lift: string[]) => void;
}) {
  const { requests } = table;
  const bank = openBank(table);
  const takeovers = openTakeovers(table);
  if (requests.length + bank.length + takeovers.length === 0) return null;
  return (
    <section className="mb-4 rounded-xl bg-amber-50 p-3 shadow-sm ring-1 ring-amber-200">
      <h2 className="mb-2 text-sm font-semibold">Waiting for an answer</h2>
      <ul className="space-y-2">
        {takeovers.map((t) => {
          const player = playerById(table.game, t.playerId)!;
          const [keep, all] = [takeoverCost(t, []), takeoverCost(t, t.properties)];
          return (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <b>{player.name}</b> got {t.from}'s mortgaged {t.properties.join(", ")}. Lift {t.properties.length === 1 ? "it" : "them"} now, or pay 10% to keep {t.properties.length === 1 ? "it" : "them"} mortgaged.
              </span>
              <span className="flex gap-2">
                <button className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700" title={liftText(all.principal, all.interest)} onClick={() => onTakeover(t, t.properties)}>
                  Lift for {money(all.principal + all.interest)}
                </button>
                <button className="rounded-md bg-surface px-3 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50" onClick={() => onTakeover(t, [])}>
                  Keep for {money(keep.interest)}
                </button>
              </span>
            </li>
          );
        })}
        {bank.map((b) => {
          const player = playerById(table.game, b.playerId)!;
          const after = tryBank(table.game, b);
          return (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <b>{player.name}</b> asked to{" "}
                {b.kind === "lift" ? (
                  <>lift the mortgage on {b.property} for {money(unmortgageCost(b.property))} ({liftText(mortgageValue(b.property), mortgageInterest(b.property))}).</>
                ) : (
                  <>{totalHouses(b.changes) > 0 ? "buy" : "sell"} <b>{buildingsText(table.game, b.color, b.changes)}</b> for {money(housesPrice(b.color, totalHouses(b.changes)))}.</>
                )}
                {!after.ok && ` ${after.reason}`}
                {after.ok && b.kind === "houses" && (
                  <span className="block text-xs text-slate-500">
                    After: {setNames(b.color).map((n) => `${n} ${levelOf(after.game, n) === 5 ? "hotel" : levelOf(after.game, n)}`).join(", ")}
                  </span>
                )}
              </span>
              <span className="flex gap-2">
                <button className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40" disabled={!after.ok} onClick={() => onBank(b, true)}>
                  Approve
                </button>
                <button className="rounded-md bg-surface px-3 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50" onClick={() => onBank(b, false)}>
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
