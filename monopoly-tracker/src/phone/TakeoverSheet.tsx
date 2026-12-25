import { useState } from "react";
import { money, mortgageInterest, mortgageValue, unmortgageCost } from "../game/rules.ts";
import { liftText, takeoverCost, type Takeover } from "../game/table.ts";
import { propertyColor, type Send } from "./look.ts";
import { Sheet } from "./parts";

/** After taking someone out: lift the mortgages that came with it, or pay 10% on each and keep them mortgaged. */
export default function TakeoverSheet({ takeover, cash, locked, send, onRaise, onClose }: { takeover: Takeover; cash: number; locked: boolean; send: Send; onRaise: (amount: number) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const names = takeover.properties;
  const lift = picked.filter((n) => names.includes(n));
  const { principal, interest } = takeoverCost(takeover, lift);
  const total = principal + interest;
  const short = total > cash;
  const all = lift.length === names.length;
  return (
    <Sheet
      title={`${takeover.from}'s mortgaged properties`}
      note="They're yours now. Lift a mortgage, or keep it and pay the bank 10%. Lifting it later costs its 10% again."
      onClose={onClose}
      footer={
        <button
          className="flex min-h-16 w-full flex-col items-center justify-center rounded-2xl bg-emerald-600 px-3 py-2 text-xl font-bold leading-tight tabular-nums disabled:bg-white/10 disabled:text-white/50"
          disabled={locked}
          onClick={() => (short ? onRaise(total) : send({ do: "takeover", id: takeover.id, lift }))}
        >
          {short ? `Raise ${money(total - cash)} for this` : `Pay ${money(total)}`}
          <span className="text-sm font-medium opacity-80">{principal > 0 ? liftText(principal, interest) : `${money(interest)} in interest`}</span>
        </button>
      }
    >
      <button className="mb-2 h-10 w-full rounded-xl bg-white/10 text-sm font-bold" onClick={() => setPicked(all ? [] : names)}>{all ? "Keep all of them mortgaged" : "Lift all of them"}</button>
      <ul className="grid gap-1.5">
        {names.map((name) => {
          const on = lift.includes(name);
          return (
            <li key={name} className="flex items-center gap-2 rounded-xl bg-white/5 py-1.5 pl-3 pr-1.5">
              <span className="h-5 w-1.5 shrink-0 rounded-full" style={{ background: propertyColor(name) }} />
              <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">{name}</span>
              <span className="grid shrink-0 grid-cols-2 rounded-xl bg-black/40 p-1 text-xs font-bold" role="group" aria-label={name}>
                <button className={`h-10 rounded-lg px-2.5 ${on ? "text-white/70" : "bg-red-700 text-white"}`} aria-pressed={!on} onClick={() => setPicked(lift.filter((n) => n !== name))}>Keep {money(mortgageInterest(name))}</button>
                <button className={`h-10 rounded-lg px-2.5 ${on ? "bg-white text-black" : "text-white/70"}`} aria-pressed={on} aria-label={`Lift ${name} for ${liftText(mortgageValue(name), mortgageInterest(name))}`} onClick={() => setPicked([...lift.filter((n) => n !== name), name])}>Lift {money(unmortgageCost(name))}</button>
              </span>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
