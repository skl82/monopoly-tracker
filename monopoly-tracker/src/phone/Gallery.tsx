import { useState } from "react";
import { COLORS, PROPERTIES, getProperty, isMortgaged, jailStopsRent, levelOf, money, mortgageValue, ownedIn, ownerOf, rentFor, type ColorKey, type GameState } from "../game/rules.ts";
import { bandColor } from "./look.ts";
import { Choice, Pips, Sheet } from "./parts";

/** Every property on the board, or only the ones nobody has bought. */
export default function Gallery({ game, meId, onClose }: { game: GameState; meId: string; onClose: () => void }) {
  const left = PROPERTIES.filter((p) => !ownerOf(game, p.name));
  const [show, setShow] = useState<"left" | "all">(left.length > 0 ? "left" : "all");
  const [open, setOpen] = useState<string | null>(null);
  const shown = show === "left" ? left : PROPERTIES;
  if (open) return <Deed name={open} game={game} meId={meId} onClose={() => setOpen(null)} />;
  return (
    <Sheet title="Properties" onClose={onClose}>
      <Choice label="Which properties" options={[{ value: "left", label: `Left to buy (${left.length})` }, { value: "all", label: "All" }]} value={show} onChange={setShow} />
      {shown.length === 0 && <p className="py-6 text-center text-white/60">Every property has been bought.</p>}
      {(Object.keys(COLORS) as ColorKey[]).map((color) => {
        const group = shown.filter((p) => p.color === color);
        if (group.length === 0) return null;
        return (
          <section key={color} className="mt-3" aria-label={COLORS[color].label}>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {group.map((p) => {
                const owner = ownerOf(game, p.name);
                const mortgaged = isMortgaged(game, p.name);
                return (
                  <button key={p.name} className={`flex h-24 flex-col overflow-hidden rounded-2xl text-left ${mortgaged ? "bg-red-900" : owner ? "bg-white/5" : "bg-white/15"}`} onClick={() => setOpen(p.name)}>
                    <span className="flex h-4 w-full shrink-0 items-center px-2" style={{ background: bandColor(color) }}><Pips level={levelOf(game, p.name)} /></span>
                    <span className="flex w-full flex-1 flex-col justify-between px-2 py-1.5">
                      <span className="line-clamp-2 text-xs font-semibold leading-tight tracking-tight">{p.name}</span>
                      <span className="w-full text-xs">
                        <span className={`block truncate ${owner ? "text-white/60" : "font-bold"}`}>{owner ? (owner.id === meId ? "Yours" : owner.name) : money(p.price)}</span>
                        {mortgaged && <span className="block truncate font-semibold text-red-200">Mortgaged</span>}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </Sheet>
  );
}

/** One property's title deed, whoever owns it. */
function Deed({ name, game, meId, onClose }: { name: string; game: GameState; meId: string; onClose: () => void }) {
  const p = getProperty(name)!;
  const owner = ownerOf(game, name);
  const mortgaged = isMortgaged(game, name);
  const facts: [string, string][] = [
    ["Price", money(p.price)],
    ["Mortgage", money(mortgageValue(name))],
    ...(p.houseCost ? [["House", money(p.houseCost)] as [string, string]] : []),
  ];
  return (
    <Sheet title={name} color={bandColor(p.color)} note={`${owner ? (owner.id === meId ? "Yours" : `Owned by ${owner.name}`) : "Nobody owns this yet"}${mortgaged ? ", mortgaged" : ""}${owner && jailStopsRent(game, owner) ? ". No rent while in jail" : ""}`} onClose={onClose}>
      <Rents name={name} game={game} />
      <dl className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white/5 py-2 text-center">
            <dt className="text-xs text-white/60">{label}</dt>
            <dd className="font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

/** Every rent a property can charge, with the one it charges now marked. */
export function Rents({ name, game }: { name: string; game: GameState }) {
  const prop = getProperty(name)!;
  const owner = ownerOf(game, name);
  const level = levelOf(game, name);
  const count = owner ? ownedIn(owner, prop.color) : 0;
  const charging = !!owner && !isMortgaged(game, name) && !jailStopsRent(game, owner);
  const r = prop.rents;
  const rents: [string, string, boolean][] = r
    ? [["Alone", r.site], ["Set", r.set], ["1", r.h1], ["2", r.h2], ["3", r.h3], ["4", r.h4], ["Hotel", r.hotel]].map(([label, n], i) => [`${label}`, money(Number(n)), i === (level > 0 ? level + 1 : count === COLORS[prop.color].setSize ? 1 : 0)])
    : prop.kind === "railroad"
      ? [25, 50, 100, 200].map((n, i) => [`${i + 1} owned`, money(n), n === rentFor(game, name)])
      : [["1 owned", "4× dice", count === 1], ["2 owned", "10× dice", count === 2]];
  return (
    <dl className="grid gap-1" style={{ gridTemplateColumns: `repeat(${rents.length}, minmax(0, 1fr))` }}>
      {rents.map(([label, amount, now]) => (
        <div key={label} className={`rounded-xl py-1.5 text-center ${now && charging ? "bg-white text-black" : "bg-white/5"}`} aria-current={(now && charging) || undefined}>
          <dt className="text-[0.6875rem] opacity-60">{label}</dt>
          <dd className="text-xs font-bold tabular-nums sm:text-sm">{amount}</dd>
        </div>
      ))}
    </dl>
  );
}
