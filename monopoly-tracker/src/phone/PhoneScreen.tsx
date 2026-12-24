import { useState } from "react";
import {
  COLORS,
  buildProblem,
  getProperty,
  houseRefund,
  isMortgaged,
  levelOf,
  money,
  mortgageProblem,
  mortgageValue,
  mostTheyCanRaise,
  ownsFullSet,
  rentFor,
  unmortgageCost,
  unmortgageProblem,
  type ColorKey,
  type GameState,
} from "../game/rules.ts";
import { gameFromView, type PhoneAction, type PhoneView, type RentRequest } from "../game/table.ts";
import type { PhoneStatus } from "../net/phoneLink.ts";

type Send = (action: PhoneAction) => void;

/** Railroads are near-black on the board, which disappears on this screen. */
const bandColor = (color: ColorKey) => (color === "railroad" ? "#e5e5ea" : COLORS[color].hex);

/**
 * Two big boxes on black, like StandBy on an iPhone. Money is in one, and the other has the
 * other players over your properties. Side by side when held sideways, stacked when upright.
 * One property grid does two jobs. Pick a player first and a tap asks them for rent.
 * With nobody picked, a tap opens the property to build or mortgage.
 */
export default function PhoneScreen({
  view,
  status,
  busy,
  message,
  onDismiss,
  send,
}: {
  view: PhoneView;
  status: PhoneStatus;
  busy: boolean;
  message: string | null;
  onDismiss: () => void;
  send: Send;
}) {
  const { me } = view;
  const game = gameFromView(view);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [openName, setOpenName] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rollFor, setRollFor] = useState<string | null>(null);

  const others = view.others.filter((p) => !p.out);
  const picked = others.find((p) => p.id === pickedId);
  const opened = openName && me.properties.includes(openName) ? openName : null;
  const connected = status.state === "joined";
  const locked = busy || !connected;
  const nameOf = (id: string) => view.others.find((p) => p.id === id)?.name ?? "Someone";

  const askRent = (property: string, dice?: number) => {
    if (!picked) return;
    send({ do: "rent", payerId: picked.id, property, dice });
    setPickedId(null);
    setRollFor(null);
  };

  const tapProperty = (name: string) => {
    if (!picked) setOpenName(name);
    else if (getProperty(name)?.kind === "utility") setRollFor(name);
    else askRent(name);
  };

  // Board order keeps the color sets together.
  const order = Object.keys(COLORS);
  const properties = [...me.properties].sort((a, b) => order.indexOf(getProperty(a)?.color ?? "") - order.indexOf(getProperty(b)?.color ?? ""));

  return (
    <main className="flex min-h-dvh select-none flex-col gap-2.5 bg-black p-2.5 text-white sm:h-dvh sm:flex-row sm:pb-5">
      <section className="flex min-h-64 shrink-0 flex-col rounded-[2rem] bg-gradient-to-br from-emerald-600 to-emerald-900 p-5 sm:min-h-0 sm:flex-1 sm:basis-0">
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate text-4xl font-bold leading-tight">{me.name}</h1>
          <span className={`h-3 w-3 shrink-0 rounded-full ${connected ? "bg-emerald-300" : "bg-amber-400"}`} title={connected ? "Connected" : "Reconnecting"} />
        </div>
        <button className="flex flex-1 items-center text-left" style={{ containerType: "inline-size" }} aria-label={`${money(me.cash)}. Show your history`} onClick={() => setHistoryOpen(true)}>
          {/* As big as the box allows, however many digits there are */}
          <span className="font-bold leading-none tracking-tight tabular-nums" style={{ fontSize: `min(7.5rem, ${Math.round(160 / money(me.cash).length)}cqw)` }} data-testid="cash">{money(me.cash)}</span>
        </button>
        {connected ? (
          <p className="text-lg font-semibold text-white/75">{me.properties.length} {me.properties.length === 1 ? "property" : "properties"}</p>
        ) : (
          <p className="rounded-2xl bg-black/30 px-3 py-2 text-sm text-amber-200">{status.state === "stopped" ? status.reason : (status.reason ?? "Reconnecting") + (status.reason ? " Trying again." : "")}</p>
        )}
      </section>

      <section className="flex min-w-0 flex-1 flex-col rounded-[2rem] bg-[#1c1c1e] p-4 sm:min-h-0 sm:basis-0">
        {me.out ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-3xl font-bold">You're out of the game</p>
            <p className="text-white/60">Thanks for playing.</p>
          </div>
        ) : (
          <div className="no-scrollbar min-h-0 flex-1 rounded-2xl sm:overflow-y-auto">
            {view.owe.map((r) => (
              <Owed key={r.id} request={r} from={nameOf(r.ownerId)} game={game} cash={me.cash} most={mostTheyCanRaise(game, me.id)} locked={locked} send={send} />
            ))}
            {view.asked.map((r) => (
              <Waiting key={r.id} locked={locked} onCancel={() => send({ do: "cancel", requestId: r.id })}>Waiting for <b>{money(r.amount)}</b> from <b>{nameOf(r.payerId)}</b></Waiting>
            ))}
            {view.lifts.map((l) => (
              <Waiting key={l.id} locked={locked} onCancel={() => send({ do: "cancel", requestId: l.id })}>Asked the bank to lift <b>{l.property}</b></Waiting>
            ))}

            <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2.5" role="group" aria-label="Players">
              {others.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={p.id === picked?.id}
                  className={`h-14 truncate rounded-2xl px-2 text-lg font-bold ${p.id === picked?.id ? "bg-[#0a84ff]" : "bg-white/10"}`}
                  onClick={() => setPickedId(p.id === picked?.id ? null : p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 py-2.5 text-sm font-semibold text-white/60">
              <span className="h-px flex-1 bg-white/20" />
              landed on
              <span className="h-px flex-1 bg-white/20" />
            </div>
            {properties.length === 0 ? (
              <p className="py-4 text-center text-white/60">No properties yet. Buy them from the banker and they show up here.</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2.5" role="group" aria-label="Your properties">
                {properties.map((name) => (
                  <PropertyTile key={name} name={name} game={game} asking={!!picked} locked={locked} onTap={() => tapProperty(name)} />
                ))}
              </div>
            )}
          </div>
        )}
        {message && (
          <button className="mt-2.5 w-full shrink-0 rounded-2xl bg-white px-4 py-2.5 text-left text-sm font-semibold text-black" role="status" onClick={onDismiss}>{message}</button>
        )}
      </section>

      {opened && !me.out && <PropertySheet name={opened} view={view} game={game} locked={locked} send={send} onClose={() => setOpenName(null)} />}
      {historyOpen && (
        <Sheet title="Your history" onClose={() => setHistoryOpen(false)}>
          {view.history.length === 0 ? (
            <p className="py-4 text-center text-white/60">Nothing yet.</p>
          ) : (
            <ul className="max-h-[55dvh] divide-y divide-white/10 overflow-y-auto overscroll-contain">
              {view.history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-4 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-semibold leading-tight">{h.text}</span>
                    <span className="text-xs text-white/60">{new Date(h.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                  </span>
                  {h.amount !== 0 && (
                    <span className={`shrink-0 pr-1 text-lg font-bold tabular-nums ${h.amount > 0 ? "text-emerald-400" : ""}`}>{h.amount > 0 ? "+" : "-"}{money(Math.abs(h.amount))}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
      {rollFor && picked && (
        <Sheet title="Enter dice value" onClose={() => setRollFor(null)}>
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
              <button key={n} className="h-14 rounded-2xl bg-white/10 text-xl font-bold disabled:opacity-40" disabled={locked} onClick={() => askRent(rollFor, n)}>{n}</button>
            ))}
          </div>
        </Sheet>
      )}
    </main>
  );
}

/** Something this player asked for that hasn't been answered. */
function Waiting({ locked, onCancel, children }: { locked: boolean; onCancel: () => void; children: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl bg-white/10 py-1.5 pl-3.5 pr-1.5 text-sm">
      <span className="min-w-0 leading-tight">{children}</span>
      <button className="h-10 shrink-0 rounded-xl bg-white/10 px-3 font-semibold disabled:opacity-40" disabled={locked} onClick={onCancel}>Cancel</button>
    </div>
  );
}

function PropertyTile({ name, game, asking, locked, onTap }: { name: string; game: GameState; asking: boolean; locked: boolean; onTap: () => void }) {
  const prop = getProperty(name);
  if (!prop) return null;
  const level = levelOf(game, name);
  const mortgaged = isMortgaged(game, name);
  const full = ownsFullSet(game.players[0], prop.color);
  const rent = prop.kind === "utility" ? `${rentFor(game, name, 1)}× dice` : money(rentFor(game, name));
  return (
    <button
      className={`flex h-24 flex-col overflow-hidden rounded-2xl border-2 text-left disabled:opacity-40 ${mortgaged ? "bg-red-900" : "bg-[#2c2c2e]"} ${asking && !mortgaged ? "border-[#0a84ff]" : "border-transparent"}`}
      disabled={locked || (asking && mortgaged)}
      onClick={onTap}
    >
      <span className="flex h-5 w-full shrink-0 items-center gap-0.5 px-2" style={{ background: bandColor(prop.color) }}>
        {level === 5 ? <Pip wide /> : Array.from({ length: level }, (_, i) => <Pip key={i} />)}
      </span>
      <span className="flex w-full flex-1 flex-col justify-between px-2 py-1.5">
        <span className="line-clamp-2 text-xs font-semibold leading-tight tracking-tight">{name}</span>
        <span className={`truncate text-xs ${mortgaged ? "font-semibold text-red-200" : "text-white/60"}`}>{mortgaged ? "Mortgaged" : `${rent}${full && prop.kind === "color" && level === 0 ? " · full set" : ""}`}</span>
      </span>
    </button>
  );
}

const Pip = ({ wide = false }: { wide?: boolean }) => <span className={`h-2 rounded-[2px] bg-white ring-1 ring-black/40 ${wide ? "w-5" : "w-2"}`} />;

function Owed({ request: r, from, game, cash, most, locked, send }: { request: RentRequest; from: string; game: GameState; cash: number; most: number; locked: boolean; send: Send }) {
  const [sure, setSure] = useState(false);
  const short = r.amount - cash;
  const beaten = most < r.amount;
  const hasHouses = game.players[0].properties.some((n) => levelOf(game, n) > 0);
  return (
    <div className="mb-2.5 rounded-2xl bg-amber-400 p-3.5 text-black" role="alert">
      <p className="font-medium leading-snug">
        You owe <b>{from}</b> <b>{money(r.amount)}</b> for landing on {r.property}{r.dice ? ` with a ${r.dice}` : ""}.
        {beaten
          ? ` Selling every house and mortgaging everything gets you to ${money(most)}, so you're out.`
          : short > 0 && ` You need ${money(short)} more. Tap a property below to ${hasHouses ? "sell houses or mortgage" : "mortgage it"}.`}
      </p>
      <div className="mt-2 flex gap-2">
        {!beaten ? (
          <button className="h-11 rounded-xl bg-black px-4 text-sm font-bold text-white disabled:opacity-40" disabled={locked || short > 0} onClick={() => send({ do: "pay", requestId: r.id })}>Pay {money(r.amount)}</button>
        ) : (
          <button className="h-11 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white disabled:opacity-40" disabled={locked} onClick={() => (sure ? send({ do: "bust", requestId: r.id }) : setSure(true))}>
            {sure ? `Yes, give everything to ${from}` : "Leave the game"}
          </button>
        )}
        <button className="h-11 rounded-xl bg-black/10 px-4 text-sm font-semibold disabled:opacity-40" disabled={locked} onClick={() => send({ do: "refuse", requestId: r.id })}>That's not right</button>
      </div>
    </div>
  );
}

function PropertySheet({ name, view, game, locked, send, onClose }: { name: string; view: PhoneView; game: GameState; locked: boolean; send: Send; onClose: () => void }) {
  const prop = getProperty(name);
  if (!prop) return null;
  const { me } = view;
  const level = levelOf(game, name);
  const mortgaged = isMortgaged(game, name);
  const asked = view.lifts.some((l) => l.property === name);
  const cantBuild = buildProblem(game, me.id, name);
  const cantMortgage = mortgaged ? unmortgageProblem(game, me.id, name) : mortgageProblem(game, me.id, name);
  const why = [prop.kind === "color" && !mortgaged ? cantBuild : null, cantMortgage].filter((x, i, all) => x && all.indexOf(x) === i);
  const holding = level === 5 ? "Hotel" : level > 0 ? `${level} ${level === 1 ? "house" : "houses"}` : null;
  return (
    <Sheet
      title={name}
      color={bandColor(prop.color)}
      note={mortgaged ? "Mortgaged, so no rent. The banker has to approve lifting it." : [holding, prop.kind === "utility" ? `Rent is ${rentFor(game, name, 1)} times the dice` : `Rent is ${money(rentFor(game, name))}`].filter(Boolean).join(". ") + "."}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {prop.kind === "color" && (
          <>
            <Move label={level === 4 ? "Add hotel" : "Add house"} price={`-${money(prop.houseCost ?? 0)}`} off={locked || !!cantBuild} onClick={() => send({ do: "build", property: name })} />
            <Move label="House on whole set" price={`${money(prop.houseCost ?? 0)} each`} off={locked || !ownsFullSet(me, prop.color)} onClick={() => send({ do: "buildSet", color: prop.color })} />
            <Move label={level === 5 ? "Sell hotel" : "Sell house"} price={`+${money(houseRefund(name))}`} off={locked || level === 0} onClick={() => send({ do: "sell", property: name })} />
          </>
        )}
        {mortgaged ? (
          <Move
            label={asked ? "Bank asked" : "Ask to lift"}
            price={`-${money(unmortgageCost(name))}`}
            off={locked || asked || !!cantMortgage}
            onClick={() => {
              send({ do: "unmortgage", property: name });
              onClose();
            }}
          />
        ) : (
          <Move label="Mortgage" price={`+${money(mortgageValue(name))}`} off={locked || !!cantMortgage} onClick={() => send({ do: "mortgage", property: name })} />
        )}
      </div>
      {why.length > 0 && <p className="mt-3 text-sm text-white/60">{why.join(" ")}</p>}
    </Sheet>
  );
}

function Move({ label, price, off, onClick }: { label: string; price: string; off: boolean; onClick: () => void }) {
  return (
    <button className="flex h-16 flex-col items-center justify-center rounded-2xl bg-white/10 px-1 text-sm font-bold disabled:opacity-40" disabled={off} onClick={onClick}>
      {label}
      <span className="text-xs font-medium text-white/60">{price}</span>
    </button>
  );
}

function Sheet({ title, note, color, onClose, children }: { title: string; note?: string; color?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={onClose}>
      <div className="w-full max-w-xl rounded-t-[2rem] bg-[#2c2c2e] p-5 pb-8 sm:rounded-[2rem] sm:pb-5" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            {color && <span className="h-10 w-2.5 rounded-full" style={{ background: color }} />}
            <div>
              <h2 className="text-xl font-bold leading-tight">{title}</h2>
              {note && <p className="text-sm text-white/60">{note}</p>}
            </div>
          </div>
          <button className="-mr-1 -mt-1 h-10 w-10 rounded-full bg-white/10 text-white/70" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
