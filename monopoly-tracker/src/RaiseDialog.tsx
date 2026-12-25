import { useState } from "react";
import { chosen, money, raisePlan, type GameState, type HouseSale, type Player } from "./game/rules.ts";
import { buildingsText } from "./game/table.ts";

/** A bill a player can't cover from their cash, and what to do once they can. */
export type Shortfall = { playerId: string; amount: number; why: string; then: () => void };

/** The banker's version of the plan on phones. Houses are sold on the spot here, so the sets under them can be mortgaged too. */
export default function RaiseDialog({ game, player, shortfall, onRaise, onClose }: { game: GameState; player: Player; shortfall: Shortfall; onRaise: (properties: string[], houses: HouseSale[]) => boolean; onClose: () => void }) {
  const [keep, setKeep] = useState<string[]>([]);
  const [use, setUse] = useState<string[]>([]);
  const plan = raisePlan(game, player.id, shortfall.amount, { keep, use, deep: true });
  const { properties, houses } = chosen(plan);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl bg-surface p-4 shadow-xl ring-1 ring-slate-200" role="dialog" aria-label="Raise money" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-2">
          <div>
            <h2 className="text-lg font-semibold">{player.name} needs {money(plan.short)} more</h2>
            <p className="text-sm text-slate-500">{money(shortfall.amount)} for {shortfall.why}, with {money(player.cash)} in hand. This is the easiest way to get there.</p>
          </div>
          <button className="rounded-md px-2 py-1 text-slate-500 hover:text-slate-800" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <ul className="my-3 min-h-0 space-y-1 overflow-y-auto">
          {plan.options.map((o, i) => (
            <li key={o.key}>
              {o.group !== plan.options[i - 1]?.group && <div className="pb-1 pt-2 text-xs font-semibold text-slate-500">{o.group}</div>}
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-50">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-emerald-600"
                  checked={o.on}
                  onChange={() => {
                    setKeep((all) => (o.on ? [...all, o.key] : all.filter((k) => k !== o.key)));
                    setUse((all) => (o.on ? all.filter((k) => k !== o.key) : [...all, o.key]));
                  }}
                />
                <span className="min-w-0 flex-1 truncate">{o.kind === "houses" ? `Sell ${buildingsText(game, o.color, o.changes)}` : `Mortgage ${o.name}`}</span>
                <span className="font-semibold">+{money(o.value)}</span>
              </label>
            </li>
          ))}
        </ul>
        <button
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          disabled={!plan.covers}
          onClick={() => {
            if (!onRaise(properties, houses)) return;
            onClose();
            shortfall.then();
          }}
        >
          {plan.covers ? `Raise ${money(plan.raised)} and pay ${money(shortfall.amount)}` : `${money(plan.short - plan.raised)} still to go`}
        </button>
      </div>
    </div>
  );
}
