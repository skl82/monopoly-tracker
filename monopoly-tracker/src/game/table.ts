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

export type Table = { game: GameState; requests: RentRequest[] };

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

/** Runs one action as `playerId`. */
export function act(table: Table, playerId: string, action: PhoneAction): TableOutcome {
  const { game, requests } = table;
  const no = (reason: string): TableOutcome => ({ ok: false, reason });
  const me = playerById(game, playerId);
  if (!me) return no("You're not in this game any more.");
  if (me.out) return no("You're out of the game.");

  const move = (outcome: Outcome): TableOutcome =>
    outcome.ok ? { ok: true, table: { game: outcome.game, requests }, txns: outcome.txns, notes: [] } : outcome;

  switch (action.do) {
    case "build":
      return move(build(game, playerId, action.property));
    case "sell":
      return move(sell(game, playerId, action.property));
    case "mortgage":
      return move(mortgage(game, playerId, action.property));
    case "unmortgage":
      return move(unmortgage(game, playerId, action.property));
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
      return { ok: true, table: { game, requests: [...requests, request] }, txns: [], notes: [] };
    }

    case "cancel": {
      const request = requests.find((r) => r.id === action.requestId && r.ownerId === playerId);
      if (!request) return no("That request is already settled.");
      return { ok: true, table: { game, requests: requests.filter((r) => r !== request) }, txns: [], notes: [] };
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
          table: { game, requests: rest },
          txns: [],
          notes: [{ playerId: ownerId, text: `${me.name} says that's not right: ${money(amount)} for ${property}.` }],
        };
      if (action.do === "pay") {
        const paid = payPlayer(game, playerId, ownerId, amount, `Rent for ${property}`);
        if (!paid.ok) return paid;
        return {
          ok: true,
          table: { game: paid.game, requests: rest },
          txns: paid.txns,
          notes: [{ playerId: ownerId, text: `${me.name} paid you ${money(amount)} for ${property}.` }],
        };
      }
      const gone = goBankrupt(game, playerId, ownerId, amount);
      if (!gone.ok) return gone;
      return {
        ok: true,
        table: { game: gone.game, requests: withoutPlayer(rest, playerId) },
        txns: gone.txns,
        notes: [{ playerId: ownerId, text: `${me.name} is out. Their cash and properties are yours.` }],
      };
    }
  }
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
};

export function viewFor(table: Table, playerId: string): PhoneView | null {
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
  };
}

/** Lets the phone run the same rule checks on its own slice of the game, to label its buttons. */
export const gameFromView = (view: PhoneView): GameState => ({
  players: [view.me],
  levels: view.levels,
  mortgages: view.mortgages,
  evenBuildEnforced: view.evenBuildEnforced,
});
