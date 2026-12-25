import { useState } from "react";
import { money, type GameState, type Player } from "../game/rules.ts";
import { BILLS, REPAIRS, repairBill } from "../game/table.ts";
import type { Send } from "./look.ts";
import { Choice, Sheet } from "./parts";

/**
 * Pays the center pot or other players. It has its own number pad, because a phone's keyboard
 * would cover the whole window when it's held sideways. The usual taxes and cards fill it in.
 */
export default function PaySheet({ me, others, game, locked, send, onRaise, onClose }: { me: Player; others: Player[]; game: GameState; locked: boolean; send: Send; onRaise: (amount: number) => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [toPlayers, setToPlayers] = useState(false);
  const [ids, setIds] = useState<string[]>(others.length === 1 ? [others[0].id] : []);
  const [bill, setBill] = useState<string>();
  const { cash } = me;
  const to = ids.filter((id) => others.some((p) => p.id === id));
  const everyone = others.length > 0 && to.length === others.length;
  const amount = Number(typed);
  const total = toPlayers ? amount * to.length : amount;
  const short = total > cash;
  // Says who, since a picked player can be scrolled out of sight.
  const payees = to.length === 1 ? others.find((p) => p.id === to[0])?.name : everyone ? "everyone" : `${to.length} players`;
  const label = short
    ? `${money(total - cash)} short. See how to raise it`
    : toPlayers && to.length === 0
      ? "Pick who to pay"
      : amount === 0
        ? "Pay"
        : toPlayers
          ? `Pay ${payees} ${money(amount)}${to.length > 1 ? " each" : ""}`
          : `Pay ${money(total)}`;

  const press = (key: string) => {
    setTyped((t) => (key === "⌫" ? t.slice(0, -1) : `${t}${key}`.replace(/^0+/, "").slice(0, 5)));
    setBill(undefined);
  };
  const payCenter = (name: string, cost: number) => {
    setTyped(String(cost));
    setToPlayers(false);
    setBill(name);
  };
  const payEveryone = (cost: number) => {
    setTyped(String(cost));
    setToPlayers(true);
    setIds(others.map((p) => p.id));
    setBill(undefined);
  };
  const repairs = REPAIRS.map((r) => ({ name: r.name, amount: repairBill(game, me.id, r) })).filter((r) => r.amount > 0);
  const preset = (name: string, cost: number, on: boolean, onClick: () => void) => (
    <button key={name} className={`h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold ${on ? "bg-white text-black" : "bg-white/10"}`} aria-pressed={on} onClick={onClick}>
      {name} <b className="tabular-nums">{money(cost)}</b>
    </button>
  );
  const chip = (key: string, name: string, on: boolean, onClick: () => void) => (
    <button key={key} className={`h-11 max-w-40 shrink-0 truncate rounded-full px-4 font-bold ${on ? "bg-[#0a84ff]" : "bg-white/10"}`} aria-pressed={on} onClick={onClick}>
      {name}
    </button>
  );

  return (
    <Sheet title="Pay Players/Center" onClose={onClose}>
      <div className="no-scrollbar no-overscroll mb-3 flex gap-2 overflow-x-auto rounded-full" role="group" aria-label="Taxes and cards">
        {BILLS.slice(0, 2).map((b) => preset(b.name, b.amount, bill === b.name, () => payCenter(b.name, b.amount)))}
        {others.length > 0 && [50, 10].map((n) => preset("Pay everyone", n, toPlayers && everyone && amount === n, () => payEveryone(n)))}
        {[...BILLS.slice(2), ...repairs].map((b) => preset(b.name, b.amount, bill === b.name, () => payCenter(b.name, b.amount)))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 sm:grid-rows-[1fr_auto]">
        <div className="flex min-w-0 flex-col gap-2.5 sm:col-start-2 sm:row-start-1">
          <p className={`text-center text-5xl font-bold leading-none tabular-nums ${amount === 0 ? "text-white/40" : ""}`} aria-live="polite" aria-label={`Amount ${money(amount)}`}>{money(amount)}</p>
          <Choice
            label="Pay to"
            options={[{ value: "center", label: "Center" }, { value: "players", label: "Players", off: others.length === 0 }]}
            value={toPlayers ? "players" : "center"}
            onChange={(next) => {
              setToPlayers(next === "players");
              setBill(undefined);
            }}
          />
          {toPlayers && (
            <div className="no-scrollbar no-overscroll flex gap-2 overflow-x-auto rounded-full" role="group" aria-label="Players to pay">
              {others.length > 1 && chip("all", "All", everyone, () => setIds(everyone ? [] : others.map((p) => p.id)))}
              {others.map((p) => chip(p.id, p.name, to.includes(p.id), () => setIds((all) => (all.includes(p.id) ? all.filter((id) => id !== p.id) : [...all, p.id]))))}
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:col-start-1 sm:row-span-2 sm:row-start-1" role="group" aria-label="Number pad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"].map((key) => (
            <button key={key} className="h-12 rounded-xl bg-white/10 text-xl font-bold sm:h-11" aria-label={key === "⌫" ? "Delete" : key} onClick={() => press(key)}>{key}</button>
          ))}
        </div>
        <button
          className={`h-14 min-w-0 rounded-2xl px-3 text-lg font-bold leading-tight disabled:bg-white/10 disabled:text-white/50 sm:col-start-2 sm:row-start-2 ${short ? "bg-amber-400 text-black" : "bg-emerald-600"}`}
          disabled={locked || total <= 0}
          onClick={() => {
            if (short) return onRaise(total);
            send({ do: "give", amount, to: toPlayers ? to : "center", bill });
            onClose();
          }}
        >
          {label}
        </button>
      </div>
    </Sheet>
  );
}
