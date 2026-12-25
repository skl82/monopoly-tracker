import { useState } from "react";
import { byValue, getProperty, isMortgaged, levelOf, money, standings, type GameState, type Ranks } from "../game/rules.ts";
import { bandColor, ordinal, rowFill } from "./look.ts";
import { CashIcon, DeedIcon, HouseIcon, Pips, Sheet, Trend } from "./parts";

/** Everyone by net worth, with what it's made of. A player opens to show their properties. */
export default function Leaderboard({ game, meId, ranks, onClose }: { game: GameState; meId: string; ranks: Ranks; onClose: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Sheet title="Leaderboard" note="By net worth: cash, properties and buildings. Tap a player to see their properties." onClose={onClose}>
      <ol className="grid gap-2">
        {standings(game).map(({ player, worth, rank }) => {
          const open = openId === player.id;
          const count = player.properties.length;
          return (
            <li key={player.id} className={`rounded-2xl ${player.id === meId ? "bg-emerald-800" : "bg-white/10"}`}>
              <button className="flex w-full flex-col gap-1.5 px-3.5 py-2.5 text-left" aria-expanded={open} onClick={() => setOpenId(open ? null : player.id)}>
                <span className="flex w-full items-center gap-2 text-lg font-bold">
                  <span className="w-9 shrink-0 text-white/70">{ordinal(rank)}</span>
                  <span className="w-4 shrink-0 text-center text-sm"><Trend by={(ranks[player.id] ?? rank) - rank} /></span>
                  <span className="min-w-0 flex-1 truncate">{player.name}</span>
                  <span className="shrink-0 tabular-nums">{money(worth.total)}</span>
                </span>
                <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold tabular-nums text-white/75">
                  <span className="flex items-center gap-1"><CashIcon />{money(worth.cash)}</span>
                  <span className="flex items-center gap-1"><DeedIcon />{money(worth.properties)}</span>
                  <span className="flex items-center gap-1"><HouseIcon />{money(worth.buildings)}</span>
                  <span className="shrink-0 text-xs text-white/60">{count} {count === 1 ? "property" : "properties"} {open ? "▴" : "▾"}</span>
                </span>
              </button>
              {open && (
                <ul className="grid gap-1 px-2 pb-2">
                  {count === 0 && <li className="px-2 py-1 text-sm text-white/60">No properties yet.</li>}
                  {byValue(player.properties).map((name) => (
                    <li key={name} className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm ${rowFill(game, name)}`}>
                      <span className="h-4 w-1.5 shrink-0 rounded-full" style={{ background: bandColor(getProperty(name)!.color) }} />
                      <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
                      <Pips level={levelOf(game, name)} />
                      <span className={`shrink-0 tabular-nums ${isMortgaged(game, name) ? "font-semibold text-red-200" : "text-white/60"}`}>{isMortgaged(game, name) ? "Mortgaged" : money(getProperty(name)!.price)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-white/60">Updates as money and properties move. Arrows show who just went up or down. A mortgaged property counts for half its price.</p>
    </Sheet>
  );
}
