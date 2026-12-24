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
  type GameState,
} from "../game/rules.ts";
import { gameFromView, type PhoneAction, type PhoneView, type RentRequest } from "../game/table.ts";
import type { PhoneStatus } from "../net/phoneLink.ts";

type Send = (action: PhoneAction) => void;

/**
 * Held sideways: money on the left, and on the right the other players over your properties.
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
    <main className="flex min-h-dvh select-none flex-col gap-2 bg-slate-50 p-2 text-slate-900 sm:h-dvh sm:flex-row">
      <section className="flex shrink-0 flex-col rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:w-52 sm:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h1 className="truncate text-lg font-semibold">{me.name}</h1>
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${connected ? "bg-emerald-500" : "bg-amber-400"}`} title={connected ? "Connected" : "Reconnecting"} />
        </div>
        <div className="text-4xl font-bold tabular-nums" data-testid="cash">{money(me.cash)}</div>
        <dl className="mt-2 space-y-0.5 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Properties</dt><dd className="font-semibold tabular-nums">{me.properties.length}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Most you could raise</dt><dd className="font-semibold tabular-nums">{money(mostTheyCanRaise(game, me.id))}</dd></div>
        </dl>
        {!connected && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{status.state === "stopped" ? status.reason : (status.reason ?? "Reconnecting") + (status.reason ? " Trying again." : "")}</p>}
        {view.asked.length > 0 && (
          <div className="mt-3 border-t border-slate-200 pt-2">
            <h2 className="text-xs text-slate-500">Waiting for</h2>
            <ul className="space-y-1">
              {view.asked.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-1 text-sm">
                  <span className="min-w-0 truncate"><b>{money(r.amount)}</b> from {nameOf(r.payerId)}</span>
                  <button className="shrink-0 rounded-md px-2 py-1.5 text-xs text-slate-500 ring-1 ring-slate-200" disabled={locked} onClick={() => send({ do: "cancel", requestId: r.id })}>Cancel</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-auto pt-2 text-xs text-slate-400 sm:hidden">Turn your phone sideways for more room.</p>
      </section>

      <section className="flex min-w-0 flex-1 flex-col rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:min-h-0">
        {me.out ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-2xl font-bold">You're out of the game</p>
            <p className="text-sm text-slate-500">Thanks for playing.</p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 sm:overflow-y-auto">
            {view.owe.map((r) => (
              <Owed key={r.id} request={r} from={nameOf(r.ownerId)} game={game} cash={me.cash} most={mostTheyCanRaise(game, me.id)} locked={locked} send={send} />
            ))}

            <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2" role="group" aria-label="Players">
              {others.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={p.id === picked?.id}
                  className={`h-12 truncate rounded-lg px-2 text-sm font-semibold ring-1 ${p.id === picked?.id ? "bg-blue-600 text-white ring-blue-600" : "bg-slate-100 ring-slate-200"}`}
                  onClick={() => setPickedId(p.id === picked?.id ? null : p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <p className="py-1.5 text-center text-xs text-slate-400">landed on</p>
            {properties.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No properties yet. Buy them from the banker and they show up here.</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2" role="group" aria-label="Your properties">
                {properties.map((name) => (
                  <PropertyTile key={name} name={name} game={game} asking={!!picked} locked={locked} onTap={() => tapProperty(name)} />
                ))}
              </div>
            )}
          </div>
        )}
        {message && (
          <button className="mt-2 w-full shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-left text-sm text-white" role="status" onClick={onDismiss}>{message}</button>
        )}
      </section>

      {opened && !me.out && <PropertySheet name={opened} view={view} game={game} locked={locked} send={send} onClose={() => setOpenName(null)} />}
      {rollFor && picked && (
        <Sheet title={`What did ${picked.name} roll?`} onClose={() => setRollFor(null)}>
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
              <button key={n} className="h-12 rounded-lg bg-slate-100 text-lg font-semibold ring-1 ring-slate-200" disabled={locked} onClick={() => askRent(rollFor, n)}>{n}</button>
            ))}
          </div>
        </Sheet>
      )}
    </main>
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
      className={`flex h-20 flex-col overflow-hidden rounded-lg bg-white text-left ring-1 disabled:opacity-50 ${asking && !mortgaged ? "ring-2 ring-blue-400" : "ring-slate-300"}`}
      disabled={locked || (asking && mortgaged)}
      onClick={onTap}
    >
      <span className="flex h-4 w-full shrink-0 items-center gap-0.5 px-1.5" style={{ background: COLORS[prop.color].hex }}>
        {level === 5 ? <Pip wide /> : Array.from({ length: level }, (_, i) => <Pip key={i} />)}
      </span>
      <span className="flex w-full flex-1 flex-col justify-between px-1.5 py-1">
        <span className="line-clamp-2 text-xs font-semibold leading-tight">{name}</span>
        <span className="text-[11px] text-slate-500">{mortgaged ? "Mortgaged" : `${rent}${full && prop.kind === "color" && level === 0 ? " · full set" : ""}`}</span>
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
    <div className="mb-2 rounded-lg bg-amber-50 p-2.5 ring-1 ring-amber-300" role="alert">
      <p className="text-sm">
        You owe <b>{from}</b> <b>{money(r.amount)}</b> for landing on {r.property}{r.dice ? ` with a ${r.dice}` : ""}.
        {beaten
          ? ` Selling every house and mortgaging everything gets you to ${money(most)}, so you're out.`
          : short > 0 && ` You need ${money(short)} more. Tap a property below to ${hasHouses ? "sell houses or mortgage" : "mortgage it"}.`}
      </p>
      <div className="mt-2 flex gap-2">
        {!beaten ? (
          <button className="h-11 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-40" disabled={locked || short > 0} onClick={() => send({ do: "pay", requestId: r.id })}>Pay {money(r.amount)}</button>
        ) : (
          <button className="h-11 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-40" disabled={locked} onClick={() => (sure ? send({ do: "bust", requestId: r.id }) : setSure(true))}>
            {sure ? `Yes, give everything to ${from}` : "Leave the game"}
          </button>
        )}
        <button className="h-11 rounded-lg bg-white px-4 text-sm ring-1 ring-slate-300 disabled:opacity-40" disabled={locked} onClick={() => send({ do: "refuse", requestId: r.id })}>That's not right</button>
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
  const cantBuild = buildProblem(game, me.id, name);
  const cantMortgage = mortgaged ? unmortgageProblem(game, me.id, name) : mortgageProblem(game, me.id, name);
  const why = [prop.kind === "color" && !mortgaged ? cantBuild : null, cantMortgage].filter((x, i, all) => x && all.indexOf(x) === i);
  const holding = level === 5 ? "Hotel" : level > 0 ? `${level} ${level === 1 ? "house" : "houses"}` : null;
  return (
    <Sheet
      title={name}
      color={COLORS[prop.color].hex}
      note={mortgaged ? "Mortgaged, so no rent." : [holding, prop.kind === "utility" ? `Rent is ${rentFor(game, name, 1)} times the dice` : `Rent is ${money(rentFor(game, name))}`].filter(Boolean).join(". ") + "."}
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
          <Move label="Lift mortgage" price={`-${money(unmortgageCost(name))}`} off={locked || !!cantMortgage} onClick={() => send({ do: "unmortgage", property: name })} />
        ) : (
          <Move label="Mortgage" price={`+${money(mortgageValue(name))}`} off={locked || !!cantMortgage} onClick={() => send({ do: "mortgage", property: name })} />
        )}
      </div>
      {why.length > 0 && <p className="mt-2 text-xs text-slate-500">{why.join(" ")}</p>}
    </Sheet>
  );
}

function Move({ label, price, off, onClick }: { label: string; price: string; off: boolean; onClick: () => void }) {
  return (
    <button className="flex h-14 flex-col items-center justify-center rounded-lg bg-slate-100 px-1 text-sm font-semibold ring-1 ring-slate-300 disabled:opacity-40" disabled={off} onClick={onClick}>
      {label}
      <span className="text-xs font-normal text-slate-500">{price}</span>
    </button>
  );
}

function Sheet({ title, note, color, onClose, children }: { title: string; note?: string; color?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onClick={onClose}>
      <div className="w-full max-w-xl rounded-t-xl bg-white p-4 shadow-xl sm:rounded-xl" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            {color && <span className="h-8 w-2 rounded" style={{ background: color }} />}
            <div>
              <h2 className="font-semibold leading-tight">{title}</h2>
              {note && <p className="text-sm text-slate-500">{note}</p>}
            </div>
          </div>
          <button className="-mr-1 -mt-1 h-10 w-10 text-slate-500" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
