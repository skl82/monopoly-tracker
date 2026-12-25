import { useState } from "react";
import { chosen, money, mostTheyCanRaise, raisePlan, type GameState, type RaiseOption } from "../game/rules.ts";
import { buildingsText, type PhoneView } from "../game/table.ts";
import { bandColor, propertyColor, type Send } from "./look.ts";
import { Sheet } from "./parts";

/** What the money is for. With a rent request, it's paid in the same tap. */
export type Need = { amount: number; pay?: string };

/** For when a player can't afford something: what to mortgage or sell, already picked for them, and theirs to change. */
export default function RaiseSheet({ need, view, game, locked, send, onClose }: { need: Need; view: PhoneView; game: GameState; locked: boolean; send: Send; onClose: () => void }) {
  const [keep, setKeep] = useState<string[]>([]);
  const [use, setUse] = useState<string[]>([]);
  const { me } = view;
  const waiting = view.bank.flatMap((b) => (b.kind === "houses" ? [`houses:${b.color}`] : []));
  const plan = raisePlan(game, me.id, need.amount, { keep: [...keep, ...waiting], use });
  const options = plan.options.filter((o) => !waiting.includes(o.key));
  const { properties, houses } = chosen(plan);
  const most = mostTheyCanRaise(game, me.id);
  const pays = !!need.pay && plan.covers && houses.length === 0;

  const toggle = (o: RaiseOption) => {
    setKeep((all) => (o.on ? [...all, o.key] : all.filter((k) => k !== o.key)));
    setUse((all) => (o.on ? all.filter((k) => k !== o.key) : [...all, o.key]));
  };

  const mortgages = properties.length > 0 && `${properties.length === 1 ? "Mortgage 1" : `Mortgage ${properties.length}`}`;
  const label =
    plan.short === 0 && properties.length + houses.length === 0
      ? need.pay ? `Pay ${money(need.amount)}` : "You have enough"
      : houses.length > 0
        ? `${mortgages ? `${mortgages} and ask` : "Ask"} the bank to buy houses`
        : mortgages ? `${mortgages} ${pays ? `and pay ${money(need.amount)}` : `for ${money(plan.raised)}`}` : "Pick what to use";
  const ready = properties.length + houses.length > 0;
  const justPay = !ready && plan.short === 0 && need.pay;

  return (
    <Sheet
      title={plan.short > 0 ? `You need ${money(plan.short)} more` : "You have enough"}
      note={`${money(need.amount)} to pay, ${money(me.cash)} in hand.`}
      onClose={onClose}
      footer={
        <>
          {plan.short > 0 && !plan.covers && (
            <p className="mb-2 text-sm text-amber-200">
              {most < need.amount
                ? `Even selling and mortgaging everything gets you to ${money(most)}.`
                : waiting.length > 0
                  ? "The bank still has to buy back the houses you asked about."
                  : options.some((o) => !o.on)
                    ? `This gets you to ${money(me.cash + plan.raised)}. Pick more.`
                    : `This gets you to ${money(me.cash + plan.raised)}. Once the houses are sold, you can mortgage that set for the rest.`}
            </p>
          )}
          <button
            className="flex h-14 w-full items-center justify-center rounded-2xl bg-emerald-600 px-3 text-lg font-bold leading-tight disabled:bg-white/10 disabled:text-white/50"
            disabled={locked || !(ready || justPay)}
            onClick={() => {
              if (ready) send({ do: "raise", properties, houses, pay: need.pay });
              else if (need.pay) send({ do: "pay", requestId: need.pay });
              onClose();
            }}
          >
            {label}
          </button>
        </>
      }
    >
      {options.length === 0 && <p className="py-4 text-center text-white/60">Nothing left to mortgage or sell.</p>}
      <ul className="grid gap-1.5">
        {options.map((o, i) => (
          <li key={o.key}>
            {o.group !== options[i - 1]?.group && <p className={`pb-1 text-xs font-semibold text-white/60 ${i > 0 ? "pt-1.5" : ""}`}>{o.group}</p>}
            <button className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left ${o.on ? "bg-white/20" : "bg-white/5 text-white/70"}`} role="checkbox" aria-checked={o.on} onClick={() => toggle(o)}>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${o.on ? "bg-emerald-500 text-black" : "ring-2 ring-inset ring-white/30"}`}>{o.on ? "✓" : ""}</span>
              <span className="h-5 w-1.5 shrink-0 rounded-full" style={{ background: o.kind === "houses" ? bandColor(o.color) : propertyColor(o.name) }} />
              <span className="min-w-0 flex-1 truncate font-semibold">{o.kind === "houses" ? `Sell ${buildingsText(game, o.color, o.changes)}` : o.name}</span>
              <span className="shrink-0 font-bold tabular-nums">+{money(o.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
