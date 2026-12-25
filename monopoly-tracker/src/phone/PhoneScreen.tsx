import { useState } from "react";
import {
  COLORS,
  earning,
  bankStock,
  getProperty,
  houseRefund,
  isMortgaged,
  levelOf,
  money,
  mortgageProblem,
  mortgageValue,
  mostTheyCanRaise,
  ownsFullSet,
  planHouses,
  rentFor,
  setNames,
  spreadHouses,
  totalHouses,
  unmortgageCost,
  unmortgageProblem,
  type ColorKey,
  type GameState,
  type HouseChanges,
} from "../game/rules.ts";
import { gameFromView, buildingsText, housesPrice, type MoneyChip, type PhoneAction, type PhoneView, type RentRequest } from "../game/table.ts";
import type { PhoneStatus } from "../net/phoneLink.ts";

type Send = (action: PhoneAction) => void;

/** Railroads are near-black on the board, which disappears on this screen. */
const bandColor = (color: ColorKey) => (color === "railroad" ? "#e5e5ea" : COLORS[color].hex);

/**
 * Two big boxes on black, like StandBy on an iPhone. Money is in one, and the other has the
 * other players over your properties. Side by side when held sideways, stacked when upright.
 * One property grid does two jobs. Pick a player first and a tap asks them for rent.
 * With nobody picked, a tap opens the property. A full color set is one card, and its header is for houses.
 */
export default function PhoneScreen({
  view,
  status,
  busy,
  message,
  chips,
  onDismiss,
  send,
}: {
  view: PhoneView;
  status: PhoneStatus;
  busy: boolean;
  message: string | null;
  chips: MoneyChip[];
  onDismiss: () => void;
  send: Send;
}) {
  const { me } = view;
  const game = gameFromView(view);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [openName, setOpenName] = useState<string | null>(null);
  const [housesFor, setHousesFor] = useState<{ color: ColorKey; selling: boolean } | null>(null);
  const [payOpen, setPayOpen] = useState(false);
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

  // Board order keeps the colors together.
  const order = Object.keys(COLORS) as ColorKey[];
  const properties = [...me.properties].sort((a, b) => order.indexOf(getProperty(a)!.color) - order.indexOf(getProperty(b)!.color));
  const sets = order.filter((c) => COLORS[c].houseCost && ownsFullSet(me, c));
  const singles = properties.filter((n) => !sets.includes(getProperty(n)!.color));

  return (
    <main className="flex min-h-dvh select-none flex-col gap-2.5 bg-black p-2.5 text-white sm:h-dvh sm:flex-row sm:pb-5">
      <section className="relative flex min-h-64 shrink-0 flex-col overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-600 to-emerald-900 p-5 sm:min-h-0 sm:flex-1 sm:basis-0">
        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-end gap-1.5 px-3" role="status">
          {chips.map((c) => (
            <span key={c.id} className="drop-in max-w-full truncate rounded-full bg-white px-4 py-2 text-base font-bold text-black shadow-lg">
              <span className={`tabular-nums ${c.amount > 0 ? "text-emerald-700" : "text-red-700"}`}>{c.amount > 0 ? "+" : "-"}{money(Math.abs(c.amount))}</span> {c.brief}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate text-4xl font-bold leading-tight">{me.name}</h1>
          <span className={`h-3 w-3 shrink-0 rounded-full ${connected ? "bg-emerald-300" : "bg-amber-400"}`} title={connected ? "Connected" : "Reconnecting"} />
        </div>
        <button className="flex flex-1 items-center text-left" style={{ containerType: "inline-size" }} aria-label={`${money(me.cash)}. Show your history`} onClick={() => setHistoryOpen(true)}>
          {/* As big as the box allows, however many digits there are */}
          <span className="font-bold leading-none tracking-tight tabular-nums" style={{ fontSize: `min(7.5rem, ${Math.round(160 / money(me.cash).length)}cqw)` }} data-testid="cash">{money(me.cash)}</span>
        </button>
        {connected ? (
          <div className="flex items-center justify-between gap-2">
            {!me.out && <button className="-mb-1 -ml-1 h-11 shrink-0 rounded-full bg-white/20 px-4 text-sm font-bold" onClick={() => setPayOpen(true)}>Pay Players/Center</button>}
            <p className="truncate font-semibold text-white/75">{me.properties.length} {me.properties.length === 1 ? "property" : "properties"}</p>
          </div>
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
            {view.bank.map((b) => (
              <Waiting key={b.id} locked={locked} onCancel={() => send({ do: "cancel", requestId: b.id })}>
                Asked the bank to {b.kind === "lift" ? <>lift <b>{b.property}</b></> : <>{totalHouses(b.changes) > 0 ? "sell you" : "buy back"} <b>{buildingsText(game, b.color, b.changes)}</b></>}
              </Waiting>
            ))}

            <div className="no-scrollbar no-overscroll flex gap-2.5 overflow-x-auto rounded-2xl" role="group" aria-label="Players">
              {others.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={p.id === picked?.id}
                  className={`h-14 min-w-24 max-w-40 shrink-0 truncate rounded-2xl px-4 text-lg font-bold ${p.id === picked?.id ? "bg-[#0a84ff]" : "bg-white/10"}`}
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
                {sets.map((color) => (
                  <SetCard key={color} color={color} game={game} asking={!!picked} locked={locked} onHouses={() => setHousesFor({ color, selling: false })} onTap={tapProperty} />
                ))}
                {singles.map((name) => (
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

      {opened && !me.out && <PropertySheet name={opened} view={view} game={game} locked={locked} send={send} onHouses={(color, selling) => { setOpenName(null); setHousesFor({ color, selling }); }} onClose={() => setOpenName(null)} />}
      {housesFor && sets.includes(housesFor.color) && !me.out && <HousesSheet {...housesFor} view={view} game={game} locked={locked} send={send} onClose={() => setHousesFor(null)} />}
      {payOpen && !me.out && <PaySheet cash={me.cash} others={others} locked={locked} send={send} onClose={() => setPayOpen(false)} />}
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

/**
 * Pays the center pot or other players. It has its own number pad, because a phone's keyboard
 * would cover the whole window when it's held sideways.
 */
function PaySheet({ cash, others, locked, send, onClose }: { cash: number; others: PhoneView["others"]; locked: boolean; send: Send; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [toPlayers, setToPlayers] = useState(false);
  const [ids, setIds] = useState<string[]>(others.length === 1 ? [others[0].id] : []);
  const to = ids.filter((id) => others.some((p) => p.id === id));
  const amount = Number(typed);
  const total = toPlayers ? amount * to.length : amount;
  // Says who, since a picked player can be scrolled out of sight.
  const payees = to.length === 1 ? others.find((p) => p.id === to[0])?.name : `${to.length} players`;
  const label =
    total > cash
      ? `You have ${money(cash)}`
      : toPlayers && to.length === 0
        ? "Pick who to pay"
        : amount === 0
          ? "Pay"
          : toPlayers
            ? `Pay ${payees} ${money(amount)}${to.length > 1 ? " each" : ""}`
            : `Pay ${money(total)}`;
  const press = (key: string) => setTyped((t) => (key === "⌫" ? t.slice(0, -1) : `${t}${key}`.replace(/^0+/, "").slice(0, 5)));
  const choice = (on: boolean) => `h-11 rounded-xl font-bold disabled:opacity-40 ${on ? "bg-white text-black" : "text-white/70"}`;
  return (
    <Sheet title="Pay Players/Center" onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2 sm:grid-rows-[1fr_auto]">
        <div className="flex min-w-0 flex-col gap-2.5 sm:col-start-2 sm:row-start-1">
          <p className={`text-center text-5xl font-bold leading-none tabular-nums ${amount === 0 ? "text-white/40" : ""}`} aria-live="polite" aria-label={`Amount ${money(amount)}`}>{money(amount)}</p>
          <div className="grid grid-cols-2 rounded-2xl bg-black/40 p-1" role="group" aria-label="Pay to">
            <button className={choice(!toPlayers)} aria-pressed={!toPlayers} onClick={() => setToPlayers(false)}>Center</button>
            <button className={choice(toPlayers)} aria-pressed={toPlayers} disabled={others.length === 0} onClick={() => setToPlayers(true)}>Players</button>
          </div>
          {toPlayers && (
            <div className="no-scrollbar no-overscroll flex gap-2 overflow-x-auto rounded-full" role="group" aria-label="Players to pay">
              {others.map((p) => {
                const on = to.includes(p.id);
                return (
                  <button key={p.id} className={`h-11 max-w-40 shrink-0 truncate rounded-full px-4 font-bold ${on ? "bg-[#0a84ff]" : "bg-white/10"}`} aria-pressed={on} onClick={() => setIds((all) => (all.includes(p.id) ? all.filter((id) => id !== p.id) : [...all, p.id]))}>
                    {p.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:col-start-1 sm:row-span-2 sm:row-start-1" role="group" aria-label="Number pad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"].map((key) => (
            <button key={key} className="h-12 rounded-xl bg-white/10 text-xl font-bold sm:h-11" aria-label={key === "⌫" ? "Delete" : key} onClick={() => press(key)}>{key}</button>
          ))}
        </div>
        <button
          className="h-14 min-w-0 rounded-2xl bg-emerald-600 px-3 text-lg font-bold leading-tight disabled:bg-white/10 disabled:text-white/50 sm:col-start-2 sm:row-start-2"
          disabled={locked || total <= 0 || total > cash}
          onClick={() => {
            send({ do: "give", amount, to: toPlayers ? to : "center" });
            onClose();
          }}
        >
          {label}
        </button>
      </div>
    </Sheet>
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

/** These band colors are too light for white text. */
const LIGHT: ColorKey[] = ["light-blue", "orange", "yellow"];

/** While picking what someone landed on, the tiles to pick from light up and their rent stands out. */
const tileFill = (mortgaged: boolean, asking: boolean) => (mortgaged ? "bg-red-900" : asking ? "bg-[#545458]" : "bg-[#2c2c2e]");
const rentText = (mortgaged: boolean, asking: boolean) => (mortgaged ? "font-semibold text-red-200" : asking ? "font-bold text-white" : "text-white/60");

/** A full color set. The header is one big button for houses, and each property under it opens on its own. */
function SetCard({ color, game, asking, locked, onHouses, onTap }: { color: ColorKey; game: GameState; asking: boolean; locked: boolean; onHouses: () => void; onTap: (name: string) => void }) {
  const names = setNames(color);
  return (
    <div className="col-span-full overflow-hidden rounded-2xl bg-[#2c2c2e]" role="group" aria-label={`${COLORS[color].label} set`}>
      <button
        className={`flex h-11 w-full items-center justify-between px-3 text-sm font-bold ${LIGHT.includes(color) ? "text-black" : "text-white"}`}
        style={{ background: COLORS[color].hex }}
        disabled={locked || asking}
        onClick={onHouses}
      >
        {COLORS[color].label}
        {!asking && <span className={`rounded-full px-3 py-1 text-xs ${LIGHT.includes(color) ? "bg-black/15" : "bg-white/20"}`}>Buy or sell houses</span>}
      </button>
      <div className="grid divide-x divide-white/10" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}>
        {names.map((name) => {
          const mortgaged = isMortgaged(game, name);
          return (
            <button
              key={name}
              className={`flex h-20 flex-col justify-between px-2 py-1.5 text-left transition-colors disabled:opacity-40 ${tileFill(mortgaged, asking)}`}
              disabled={locked || (asking && mortgaged)}
              onClick={() => onTap(name)}
            >
              <span className="line-clamp-2 text-xs font-semibold leading-tight tracking-tight">{name}</span>
              <span className="flex w-full flex-col gap-1">
                <Pips level={levelOf(game, name)} />
                <span className={`truncate text-xs ${rentText(mortgaged, asking)}`}>{mortgaged ? "Mortgaged" : money(rentFor(game, name))}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PropertyTile({ name, game, asking, locked, onTap }: { name: string; game: GameState; asking: boolean; locked: boolean; onTap: () => void }) {
  const prop = getProperty(name);
  if (!prop) return null;
  const level = levelOf(game, name);
  const mortgaged = isMortgaged(game, name);
  const rent = prop.kind === "utility" ? `${rentFor(game, name, 1)}× dice` : money(rentFor(game, name));
  return (
    <button
      className={`flex h-24 flex-col overflow-hidden rounded-2xl text-left transition-colors disabled:opacity-40 ${tileFill(mortgaged, asking)}`}
      disabled={locked || (asking && mortgaged)}
      onClick={onTap}
    >
      <span className="flex h-5 w-full shrink-0 items-center gap-0.5 px-2" style={{ background: bandColor(prop.color) }}>
        <Pips level={level} />
      </span>
      <span className="flex w-full flex-1 flex-col justify-between px-2 py-1.5">
        <span className="line-clamp-2 text-xs font-semibold leading-tight tracking-tight">{name}</span>
        <span className={`truncate text-xs ${rentText(mortgaged, asking)}`}>{mortgaged ? "Mortgaged" : rent}</span>
      </span>
    </button>
  );
}

/** Green houses and a red hotel, like the pieces. */
const Pips = ({ level }: { level: number }) =>
  level === 0 ? null : (
    <span className="flex gap-0.5" aria-label={level === 5 ? "Hotel" : `${level} ${level === 1 ? "house" : "houses"}`}>
      {level === 5 ? <Pip wide /> : Array.from({ length: level }, (_, i) => <Pip key={i} />)}
    </span>
  );

const Pip = ({ wide = false }: { wide?: boolean }) => <span className={`h-2 rounded-[2px] ring-1 ring-black/40 ${wide ? "w-5 bg-red-500" : "w-2 bg-emerald-400"}`} />;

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
          : short > 0 && ` You need ${money(short)} more. ${hasHouses ? "Ask the bank to buy back houses, or tap a property to mortgage it" : "Tap a property below to mortgage it"}.`}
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

function PropertySheet({ name, view, game, locked, send, onHouses, onClose }: { name: string; view: PhoneView; game: GameState; locked: boolean; send: Send; onHouses: (color: ColorKey, selling: boolean) => void; onClose: () => void }) {
  const prop = getProperty(name);
  if (!prop) return null;
  const { me } = view;
  const level = levelOf(game, name);
  const full = ownsFullSet(me, prop.color);
  const mortgaged = isMortgaged(game, name);
  const asked = view.bank.some((b) => b.kind === "lift" && b.property === name);
  const cantMortgage = mortgaged ? unmortgageProblem(game, me.id, name) : mortgageProblem(game, me.id, name);
  const r = prop.rents;
  const count = earning(game, me, prop.color);
  // Every rent this property can charge, with the one it charges now marked.
  const rents: [string, string, boolean][] = r
    ? [["Alone", r.site], ["Set", r.set], ["1", r.h1], ["2", r.h2], ["3", r.h3], ["4", r.h4], ["Hotel", r.hotel]].map(([label, n], i) => [`${label}`, money(Number(n)), i === (level > 0 ? level + 1 : count === COLORS[prop.color].setSize ? 1 : 0)])
    : prop.kind === "railroad"
      ? [25, 50, 100, 200].map((n, i) => [`${i + 1} owned`, money(n), i + 1 === count])
      : [["1 owned", "4× dice", count === 1], ["2 owned", "10× dice", count === 2]];
  return (
    <Sheet title={name} color={bandColor(prop.color)} note={mortgaged ? "Mortgaged, so no rent. The banker has to approve lifting it." : r ? "Rent by number of houses" : "Rent"} onClose={onClose}>
      <dl className="mb-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${rents.length}, minmax(0, 1fr))` }}>
        {rents.map(([label, amount, now]) => (
          <div key={label} className={`rounded-xl py-1.5 text-center ${now && !mortgaged ? "bg-white text-black" : "bg-white/5"}`} aria-current={(now && !mortgaged) || undefined}>
            <dt className="text-[0.6875rem] opacity-60">{label}</dt>
            <dd className="text-xs font-bold tabular-nums sm:text-sm">{amount}</dd>
          </div>
        ))}
      </dl>
      <div className={`grid gap-2 ${full && prop.houseCost ? "grid-cols-3" : "grid-cols-2"}`}>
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
        {full && prop.houseCost && (
          <>
            <Move label="Buy houses" price={`${money(prop.houseCost)} each`} off={locked} onClick={() => onHouses(prop.color, false)} />
            <Move label="Sell houses" price={`+${money(houseRefund(name))} each`} off={locked || setNames(prop.color).every((n) => levelOf(game, n) === 0)} onClick={() => onHouses(prop.color, true)} />
          </>
        )}
      </div>
      {cantMortgage && <p className="mt-3 text-sm text-white/60">{cantMortgage}</p>}
    </Sheet>
  );
}

/**
 * Buy or sell, then how many, and the set shows where the houses would be. With even building on there's
 * one stepper and the houses spread themselves. With it off, every property gets its own.
 */
function HousesSheet({ color, selling, view, game, locked, send, onClose }: { color: ColorKey; selling: boolean; view: PhoneView; game: GameState; locked: boolean; send: Send; onClose: () => void }) {
  const [sell, setSell] = useState(selling);
  const [picked, setPicked] = useState<HouseChanges>({});
  const { me } = view;
  const even = view.evenBuildEnforced;
  const names = setNames(color);
  const sign = sell ? -1 : 1;
  const count = Math.abs(totalHouses(picked));
  // Spread again from the total, in case the banker switched even building on while this was open.
  const changes = even ? spreadHouses(game, color, sign * count) : picked;
  const plan = (c: HouseChanges) => (Object.values(c).every((n) => n === 0) ? { ok: true as const, levels: game.levels } : planHouses(game, me.id, color, c));
  const after = plan(changes);
  const shown = after.ok ? { ...game, levels: after.levels } : game;
  const asked = view.bank.some((b) => b.kind === "houses" && b.color === color);
  /** That many houses more or fewer, on the whole set or on one property. */
  const move = (by: number, name?: string): HouseChanges =>
    name ? { ...changes, [name]: (changes[name] ?? 0) + sign * by } : spreadHouses(game, color, sign * (count + by));
  /** The nearest number that works. It can skip some: a hotel can't turn back into houses the bank hasn't got. */
  const next = (by: 1 | -1, name?: string) => {
    const now = name ? Math.abs(changes[name] ?? 0) : count;
    for (let n = by; now + n >= 0 && now + n <= 15; n += by) if (plan(move(n, name)).ok) return move(n, name);
    return null;
  };
  const target = sell ? 0 : 5;
  const done = names.every((n) => levelOf(shown, n) === target);
  const more = (even ? [undefined] : names).map((name) => (next(1, name) ? null : plan(move(1, name))));
  const stuck = more.every((m) => m !== null) ? more.find((m) => m && !m.ok) : null;
  const hint = done ? (count > 0 ? null : sell ? "No houses to sell here." : "Every property here has a hotel.") : stuck && !stuck.ok ? stuck.reason : null;
  const { houses, hotels } = bankStock(game);
  const stepper = (by: 1 | -1, size: string, name?: string) => {
    const to = next(by, name);
    return (
      <button className={`${size} rounded-2xl bg-white/10 text-2xl font-bold leading-none disabled:opacity-30`} aria-label={`One ${by > 0 ? "more" : "less"}${name ? ` on ${name}` : ""}`} disabled={asked || !to} onClick={() => to && setPicked(to)}>
        {by > 0 ? "+" : "−"}
      </button>
    );
  };
  const choice = (label: string, on: boolean) => (
    <button
      className={`h-10 rounded-xl font-bold ${on ? "bg-white text-black" : "text-white/70"}`}
      aria-pressed={on}
      onClick={() => {
        setSell(label === "Sell");
        setPicked({});
      }}
    >
      {label}
    </button>
  );
  return (
    <Sheet
      title={`${COLORS[color].label} houses`}
      color={bandColor(color)}
      note={`The bank has ${Math.max(0, houses)} ${houses === 1 ? "house" : "houses"} and ${Math.max(0, hotels)} ${hotels === 1 ? "hotel" : "hotels"} left. The banker approves it.`}
      onClose={onClose}
    >
      <div className="mb-3 grid grid-cols-2 rounded-2xl bg-black/40 p-1" role="group" aria-label="Buy or sell">
        {choice("Buy", !sell)}
        {choice("Sell", sell)}
      </div>
      <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}>
        {names.map((n) => {
          const level = levelOf(shown, n);
          return (
            <div key={n} className={`rounded-xl px-2 py-2 ${level !== levelOf(game, n) ? "bg-white/15" : "bg-white/5"}`}>
              <p className="truncate text-xs font-semibold">{n}</p>
              <p className="flex h-5 items-center">{level === 0 ? <span className="text-xs text-white/60">No houses</span> : <Pips level={level} />}</p>
              <p className="text-xs text-white/60">Rent {money(rentFor(shown, n))}</p>
              {!even && (
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {stepper(-1, "h-11", n)}
                  {stepper(1, "h-11", n)}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        {even && (
          <>
            {stepper(-1, "h-14 w-14 shrink-0")}
            <span className="w-8 text-center text-2xl font-bold tabular-nums" aria-live="polite">{count}</span>
            {stepper(1, "h-14 w-14 shrink-0")}
          </>
        )}
        <button
          className="h-14 min-w-0 flex-1 rounded-2xl bg-[#0a84ff] px-2 text-sm font-bold leading-tight disabled:bg-white/10 disabled:text-white/50 sm:text-base"
          disabled={locked || asked || count === 0 || !after.ok}
          onClick={() => {
            send({ do: "houses", color, changes });
            onClose();
          }}
        >
          {asked ? "Waiting for the banker" : count === 0 ? "Pick how many" : `Ask to ${sell ? "sell" : "buy"} ${buildingsText(game, color, changes)} for ${money(housesPrice(color, sign * count))}`}
        </button>
      </div>
      {!asked && hint && <p className="mt-3 text-sm text-white/60">{hint}</p>}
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
