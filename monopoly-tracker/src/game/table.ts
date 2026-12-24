// What a phone may ask for, and what the banker's browser does about it.
// The banker's browser is the only place these run for real. A phone sends an action;
// who sent it comes from the connection, and every amount is worked out here.

import {
  COLORS,
  build,
  buildAcrossSet,
  getProperty,
  goBankrupt,
  isMortgaged,
  money,
  mortgage,
  ownerOf,
  payPlayer,
  playerById,
  rentFor,
  sell,
  unmortgage,
  unmortgageCost,
  unmortgageProblem,
  type ColorKey,
  type GameState,
  type Outcome,
  type Player,
  type Txn,
} from "./rules.ts";

export type RentRequest = {
  id: string;
  /** The owner who is asking. */
  ownerId: string;
  /** The player who landed there. */
  payerId: string;
  property: string;
  /** Utilities only. */
  dice?: number;
  /** Fixed when the request is made, so a later house doesn't change what's owed. */
  amount: number;
};

/** A player asking the bank to lift a mortgage. The banker decides. */
export type LiftRequest = { id: string; playerId: string; property: string };

export type Table = { game: GameState; requests: RentRequest[]; lifts: LiftRequest[] };

export type PhoneAction =
  | { do: "rent"; payerId: string; property: string; dice?: number }
  | { do: "pay" | "refuse" | "cancel" | "bust"; requestId: string }
  | { do: "build" | "sell" | "mortgage" | "unmortgage"; property: string }
  | { do: "buildSet"; color: ColorKey };

export type Note = { playerId: string; text: string };
export type TableOutcome = { ok: true; table: Table; txns: Txn[]; notes: Note[] } | { ok: false; reason: string };

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100;

/** Turns whatever arrived over the wire into a known action, or null. */
export function parseAction(raw: unknown): PhoneAction | null {
  if (typeof raw !== "object" || raw === null) return null;
  const a = raw as Record<string, unknown>;
  switch (a.do) {
    case "rent": {
      if (!isText(a.payerId) || !isText(a.property)) return null;
      if (a.dice === undefined) return { do: "rent", payerId: a.payerId, property: a.property };
      if (typeof a.dice !== "number") return null;
      return { do: "rent", payerId: a.payerId, property: a.property, dice: a.dice };
    }
    case "pay":
    case "refuse":
    case "cancel":
    case "bust":
      return isText(a.requestId) ? { do: a.do, requestId: a.requestId } : null;
    case "build":
    case "sell":
    case "mortgage":
    case "unmortgage":
      return isText(a.property) ? { do: a.do, property: a.property } : null;
    case "buildSet":
      return isText(a.color) && Object.hasOwn(COLORS, a.color) ? { do: "buildSet", color: a.color as ColorKey } : null;
    default:
      return null;
  }
}

const no = (reason: string): TableOutcome => ({ ok: false, reason });

/** Runs one action as `playerId`. */
export function act(table: Table, playerId: string, action: PhoneAction): TableOutcome {
  const { game, requests, lifts } = table;
  const me = playerById(game, playerId);
  if (!me) return no("You're not in this game any more.");
  if (me.out) return no("You're out of the game.");

  const move = (outcome: Outcome): TableOutcome =>
    outcome.ok ? { ok: true, table: { ...table, game: outcome.game }, txns: outcome.txns, notes: [] } : outcome;

  switch (action.do) {
    case "build":
      return move(build(game, playerId, action.property));
    case "sell":
      return move(sell(game, playerId, action.property));
    case "mortgage":
      return move(mortgage(game, playerId, action.property));
    case "unmortgage": {
      // Phones only ask. Nothing changes until the banker approves it with answerLift.
      const problem = unmortgageProblem(game, playerId, action.property);
      if (problem) return no(problem);
      if (openLifts(table).some((l) => l.property === action.property)) return no(`You've already asked the bank about ${action.property}.`);
      const lift: LiftRequest = { id: crypto.randomUUID(), playerId, property: action.property };
      return { ok: true, table: { ...table, lifts: [...openLifts(table), lift] }, txns: [], notes: [] };
    }
    case "buildSet":
      return move(buildAcrossSet(game, playerId, action.color));

    case "rent": {
      const prop = getProperty(action.property);
      if (!prop || ownerOf(game, action.property)?.id !== playerId) return no("You can only ask for rent on your own properties.");
      const payer = playerById(game, action.payerId);
      if (!payer || payer.id === playerId) return no("Pick another player.");
      if (payer.out) return no(`${payer.name} is out of the game.`);
      if (isMortgaged(game, prop.name)) return no(`${prop.name} is mortgaged, so there's no rent.`);
      let dice: number | undefined;
      if (prop.kind === "utility") {
        dice = action.dice;
        if (dice === undefined || !Number.isInteger(dice) || dice < 2 || dice > 12) return no("Enter the dice roll, 2 to 12.");
      }
      if (requests.some((r) => r.ownerId === playerId && r.payerId === payer.id && r.property === prop.name))
        return no(`You've already asked ${payer.name} for ${prop.name}.`);
      const request: RentRequest = {
        id: crypto.randomUUID(),
        ownerId: playerId,
        payerId: payer.id,
        property: prop.name,
        dice,
        amount: rentFor(game, prop.name, dice),
      };
      return { ok: true, table: { ...table, requests: [...requests, request] }, txns: [], notes: [] };
    }

    case "cancel": {
      if (lifts.some((l) => l.id === action.requestId && l.playerId === playerId))
        return { ok: true, table: { ...table, lifts: lifts.filter((l) => l.id !== action.requestId) }, txns: [], notes: [] };
      const request = requests.find((r) => r.id === action.requestId && r.ownerId === playerId);
      if (!request) return no("That request is already settled.");
      return { ok: true, table: { ...table, requests: requests.filter((r) => r !== request) }, txns: [], notes: [] };
    }

    case "pay":
    case "refuse":
    case "bust": {
      // Only the player who owes can answer.
      const request = requests.find((r) => r.id === action.requestId && r.payerId === playerId);
      if (!request) return no("That request is already settled.");
      const { ownerId, amount, property } = request;
      const rest = requests.filter((r) => r !== request);
      if (action.do === "refuse")
        return {
          ok: true,
          table: { ...table, requests: rest },
          txns: [],
          notes: [{ playerId: ownerId, text: `${me.name} says that's not right: ${money(amount)} for ${property}.` }],
        };
      if (action.do === "pay") {
        const paid = payPlayer(game, playerId, ownerId, amount, `Rent for ${property}`);
        if (!paid.ok) return paid;
        return {
          ok: true,
          table: { ...table, game: paid.game, requests: rest },
          txns: paid.txns,
          notes: [{ playerId: ownerId, text: `${me.name} paid you ${money(amount)} for ${property}.` }],
        };
      }
      const gone = goBankrupt(game, playerId, ownerId, amount);
      if (!gone.ok) return gone;
      return {
        ok: true,
        table: { ...table, game: gone.game, requests: withoutPlayer(rest, playerId) },
        txns: gone.txns,
        notes: [{ playerId: ownerId, text: `${me.name} is out. Their cash and properties are yours.` }],
      };
    }
  }
}

/** Requests that still make sense. One goes away by itself if the mortgage is lifted some other way or the property changes hands. */
export const openLifts = ({ game, lifts }: Table) =>
  lifts.filter((l) => ownerOf(game, l.property)?.id === l.playerId && isMortgaged(game, l.property));

/** The banker's answer to a request to lift a mortgage. */
export function answerLift(table: Table, id: string, approve: boolean): TableOutcome {
  const lift = openLifts(table).find((l) => l.id === id);
  if (!lift) return no("That request is already settled.");
  const { playerId, property } = lift;
  const lifts = table.lifts.filter((l) => l.id !== id);
  if (!approve) return { ok: true, table: { ...table, lifts }, txns: [], notes: [{ playerId, text: `The banker said no to lifting the mortgage on ${property}.` }] };
  const lifted = unmortgage(table.game, playerId, property);
  if (!lifted.ok) return lifted;
  return {
    ok: true,
    table: { ...table, game: lifted.game, lifts },
    txns: lifted.txns,
    notes: [{ playerId, text: `The mortgage on ${property} is lifted. You paid the bank ${money(unmortgageCost(property))}.` }],
  };
}

/** Drops requests to or from a player who has left the game. */
export const withoutPlayer = (requests: RentRequest[], playerId: string) =>
  requests.filter((r) => r.ownerId !== playerId && r.payerId !== playerId);

/** What one phone gets to see: its own player in full, and only the names of the others. */
export type PhoneView = {
  me: Player;
  others: { id: string; name: string; out: boolean }[];
  levels: Record<string, number>;
  mortgages: Record<string, boolean>;
  evenBuildEnforced: boolean;
  owe: RentRequest[];
  asked: RentRequest[];
  lifts: LiftRequest[];
  history: HistoryLine[];
};

/** One line of a player's own history. `amount` is what it did to their cash, 0 for a swap of properties. */
export type HistoryLine = { id: string; ts: number; text: string; amount: number };

const HISTORY_LINES = 100;

/** What the banker's history says about one player, told from their side. Newest first, like the original. */
export function historyFor(history: Txn[], players: Player[], playerId: string): HistoryLine[] {
  const nameOf = (id?: string) => players.find((p) => p.id === id)?.name ?? "someone who left";
  const line = (t: Txn): { text: string; amount: number } | null => {
    const amount = t.amount ?? 0;
    // The + and - buttons only note the number, which the line already shows.
    const note = t.note && !/^(Custom )?[+-]?\$?\d+$/.test(t.note) ? t.note : null;
    if (t.kind === "add" && t.playerId === playerId) return { text: note ?? "From the bank", amount };
    if (t.kind === "subtract" && t.playerId === playerId) return { text: note ?? "To the bank", amount: -amount };
    if (t.kind === "transfer" && (t.fromId === playerId || t.toId === playerId)) {
      const paid = t.fromId === playerId;
      const other = paid ? t.toId : t.fromId;
      if (other === "BANK") return { text: note ?? (paid ? "To the bank" : "From the bank"), amount: paid ? -amount : amount };
      if (amount === 0) return { text: (note ?? "Trade").replace(/^Trade/, `Trade with ${nameOf(other)}`), amount };
      return { text: `${note ?? "Payment"} ${paid ? "to" : "from"} ${nameOf(other)}`, amount: paid ? -amount : amount };
    }
    if (t.kind === "bankrupt" && t.playerId === playerId) return { text: `Out of the game. Everything went to ${nameOf(t.toId)}`, amount: -amount };
    if (t.kind === "bankrupt" && t.toId === playerId) return { text: `${t.note} went out and you got everything`, amount: amount - (t.interest ?? 0) };
    // The rest (buying, building, mortgaging) comes with one of the lines above that has the money.
    return null;
  };
  const lines: HistoryLine[] = [];
  for (const t of history) {
    const l = line(t);
    if (l) lines.push({ id: t.id, ts: t.ts, ...l });
    if (lines.length === HISTORY_LINES) break;
  }
  return lines;
}

export function viewFor(table: Table, playerId: string, history: Txn[] = []): PhoneView | null {
  const me = playerById(table.game, playerId);
  if (!me) return null;
  const { game, requests } = table;
  const mine = <T,>(all: Record<string, T>) => Object.fromEntries(me.properties.filter((n) => n in all).map((n) => [n, all[n]]));
  return {
    me,
    others: game.players.filter((p) => p.id !== playerId).map((p) => ({ id: p.id, name: p.name, out: !!p.out })),
    levels: mine(game.levels),
    mortgages: mine(game.mortgages),
    evenBuildEnforced: game.evenBuildEnforced,
    owe: requests.filter((r) => r.payerId === playerId),
    asked: requests.filter((r) => r.ownerId === playerId),
    lifts: openLifts(table).filter((l) => l.playerId === playerId),
    history: historyFor(history, game.players, playerId),
  };
}

/** Lets the phone run the same rule checks on its own slice of the game, to label its buttons. */
export const gameFromView = (view: PhoneView): GameState => ({
  players: [view.me],
  levels: view.levels,
  mortgages: view.mortgages,
  evenBuildEnforced: view.evenBuildEnforced,
});
