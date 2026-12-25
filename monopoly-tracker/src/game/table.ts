// What a phone may ask for, and what the banker's browser does about it.
// The banker's browser is the only place these run for real. A phone sends an action;
// who sent it comes from the connection, and every amount is worked out here.

import {
  BANK,
  CENTER,
  COLORS,
  changeHouses,
  getProperty,
  goBankrupt,
  JAIL_FINE,
  JAIL_ROLLS,
  isMortgaged,
  jailStopsRent,
  levelOf,
  money,
  mortgage,
  mortgageInterest,
  mortgageValue,
  mostTheyCanRaise,
  ownerOf,
  ownsFullSet,
  payPlayer,
  playerById,
  raise,
  rentFor,
  setJail,
  totalHouses,
  unmortgage,
  unmortgageCost,
  type ColorKey,
  type GameState,
  type HouseChanges,
  type HouseSale,
  type Outcome,
  type Player,
  type Ranks,
  type Supply,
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

/** Something a player asks the bank for. The banker decides, and nothing changes until then. */
export type BankRequest = { id: string; playerId: string } & (
  | { kind: "lift"; property: string }
  /** Houses to buy (above 0) or sell back (below 0), by property. */
  | { kind: "houses"; color: ColorKey; changes: HouseChanges }
);

/**
 * Mortgaged properties someone got from a player who went out. The rules want 10% on each at once,
 * and lifting the mortgage in the same go saves paying that 10% again later.
 */
export type Takeover = { id: string; playerId: string; /** Name of the player who went out. */ from: string; properties: string[] };

export type Table = { game: GameState; requests: RentRequest[]; bank: BankRequest[]; /** Cash in the center pot. */ pot: number; /** Ranks before they last changed. */ ranks?: Ranks; takeovers?: Takeover[] };

export type PhoneAction =
  | { do: "rent"; payerId: string; property: string; dice?: number }
  | { do: "pay" | "refuse" | "cancel" | "bust"; requestId: string }
  | { do: "mortgage" | "unmortgage"; property: string }
  /** Pays that much into the center pot, or to each of these players. */
  | { do: "give"; amount: number; to: "center" | string[]; /** Name of the bill, for the history. */ bill?: string }
  | ({ do: "houses" } & HouseSale)
  /** Mortgages these and asks the bank to buy these houses back. Then pays that rent, if the cash is there. */
  | { do: "raise"; properties: string[]; houses: HouseSale[]; pay?: string }
  | { do: "jail"; how: JailMove }
  /** Settles a takeover: lift the mortgage on these, and pay the 10% on the rest. */
  | { do: "takeover"; id: string; lift: string[] };

/** Taxes and cards that cost a set amount. They all go into the center pot. */
export const BILLS = [
  { name: "Income tax", amount: 200 },
  { name: "Luxury tax", amount: 100 },
  { name: "Hospital fees", amount: 100 },
  { name: "Doctor's fee", amount: 50 },
  { name: "School fees", amount: 50 },
  { name: "Speeding fine", amount: 15 },
];
/** Cards that charge for every house and hotel a player has. */
export const REPAIRS = [
  { name: "General repairs", house: 25, hotel: 100 },
  { name: "Street repairs", house: 40, hotel: 115 },
];

export const repairBill = (game: GameState, playerId: string, { house, hotel }: { house: number; hotel: number }) =>
  add(playerById(game, playerId)?.properties ?? [], (n) => (levelOf(game, n) === 5 ? hotel : levelOf(game, n) * house));

/** "missed" is a roll without doubles. */
const JAIL_MOVES = ["in", "pay", "doubles", "missed", "card"] as const;
export type JailMove = (typeof JAIL_MOVES)[number];

export type Note = { playerId: string; text: string };
/** `news` is for the banker: money a player moved without needing approval. */
export type TableOutcome = { ok: true; table: Table; txns: Txn[]; notes: Note[]; news?: string } | { ok: false; reason: string };

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100;

const isNames = (v: unknown, most: number): v is string[] => Array.isArray(v) && v.length <= most && v.every(isText);

function parseHouses(raw: unknown): HouseSale | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { color, changes } = raw as Record<string, unknown>;
  if (!isText(color) || !Object.hasOwn(COLORS, color) || typeof changes !== "object" || changes === null) return null;
  const entries = Object.entries(changes);
  if (entries.length > 3 || entries.some(([name, n]) => !isText(name) || typeof n !== "number")) return null;
  return { color: color as ColorKey, changes: Object.fromEntries(entries) as HouseChanges };
}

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
    case "mortgage":
    case "unmortgage":
      return isText(a.property) ? { do: a.do, property: a.property } : null;
    case "give": {
      if (typeof a.amount !== "number") return null;
      if (a.to === "center") {
        const bill = [...BILLS, ...REPAIRS].find((b) => b.name === a.bill)?.name;
        return { do: "give", amount: a.amount, to: "center", ...(bill && { bill }) };
      }
      return isNames(a.to, 20) ? { do: "give", amount: a.amount, to: a.to } : null;
    }
    case "houses": {
      const sale = parseHouses(a);
      return sale && { do: "houses", ...sale };
    }
    case "raise": {
      if (!isNames(a.properties, 28) || !Array.isArray(a.houses) || a.houses.length > 8) return null;
      const houses = a.houses.map(parseHouses);
      if (houses.some((h) => h === null) || (a.pay !== undefined && !isText(a.pay))) return null;
      return { do: "raise", properties: a.properties, houses: houses as HouseSale[], ...(isText(a.pay) && { pay: a.pay }) };
    }
    case "jail": {
      const how = JAIL_MOVES.find((m) => m === a.how);
      return how ? { do: "jail", how } : null;
    }
    case "takeover":
      return isText(a.id) && isNames(a.lift, 28) ? { do: "takeover", id: a.id, lift: a.lift } : null;
    default:
      return null;
  }
}

const no = (reason: string): TableOutcome => ({ ok: false, reason });

/** Runs one action as `playerId`. */
export function act(table: Table, playerId: string, action: PhoneAction): TableOutcome {
  const { game, requests, bank } = table;
  const me = playerById(game, playerId);
  if (!me) return no("You're not in this game any more.");
  if (me.out) return no("You're out of the game.");

  const move = (outcome: Outcome): TableOutcome =>
    outcome.ok ? { ok: true, table: { ...table, game: outcome.game }, txns: outcome.txns, notes: [] } : outcome;

  // Phones only ask the bank. Nothing changes until the banker approves it with answerBank.
  const ask = (request: BankRequest, about: string): TableOutcome => {
    const tried = tryBank(game, request);
    if (!tried.ok) return tried;
    const open = openBank(table);
    const same = (b: BankRequest) =>
      b.kind === "lift" ? request.kind === "lift" && b.property === request.property : request.kind === "houses" && b.color === request.color;
    if (open.some(same)) return no(`You've already asked the bank about ${about}.`);
    return { ok: true, table: { ...table, bank: [...open, request] }, txns: [], notes: [] };
  };

  switch (action.do) {
    case "mortgage":
      return move(mortgage(game, playerId, action.property));
    case "unmortgage":
      return ask({ id: crypto.randomUUID(), playerId, kind: "lift", property: action.property }, action.property);
    case "houses":
      return ask({ id: crypto.randomUUID(), playerId, kind: "houses", color: action.color, changes: action.changes }, `${COLORS[action.color].label} houses`);

    case "raise": {
      const { properties, houses, pay } = action;
      if (properties.length + houses.length === 0) return no("Pick what to mortgage or sell.");
      const done = move(raise(game, playerId, properties));
      if (!done.ok) return done;
      let now: TableOutcome & { ok: true } = done;
      for (const sale of houses) {
        if (totalHouses(sale.changes) >= 0) return no("Pick houses to sell.");
        const asked = act(now.table, playerId, { do: "houses", ...sale });
        if (!asked.ok) return asked;
        now = { ...now, table: asked.table };
      }
      const owed = requests.find((r) => r.id === pay && r.payerId === playerId);
      if (!owed || playerById(now.table.game, playerId)!.cash < owed.amount) return now;
      const paid = act(now.table, playerId, { do: "pay", requestId: owed.id });
      return paid.ok ? { ...paid, txns: [...now.txns, ...paid.txns] } : paid;
    }

    case "jail":
      return jailMove(table, playerId, action.how);

    case "takeover":
      return settleTakeover(table, playerId, action.id, action.lift);

    case "give": {
      const { amount, to } = action;
      if (to === "center") {
        const paid = payCenter(table, playerId, amount, action.bill);
        return paid.ok ? { ...paid, news: `${me.name} paid ${money(amount)} into the center pot${action.bill ? ` (${action.bill})` : ""}.` } : paid;
      }
      const ids = [...new Set(to)];
      if (ids.length === 0) return no("Pick who to pay.");
      const total = amount * ids.length;
      if (Number.isInteger(amount) && amount > 0 && total > me.cash) return no(`That's ${money(total)} and you have ${money(me.cash)}.`);
      let now = game;
      const txns: Txn[] = [];
      for (const id of ids) {
        const paid = payPlayer(now, playerId, id, amount, "Payment");
        if (!paid.ok) return paid;
        now = paid.game;
        txns.push(...paid.txns);
      }
      const names = list(ids.map((id) => playerById(game, id)!.name));
      return { ok: true, table: { ...table, game: now }, txns, notes: [], news: `${me.name} paid ${names} ${money(amount)}${ids.length > 1 ? " each" : ""}.` };
    }

    case "rent": {
      const prop = getProperty(action.property);
      if (!prop || ownerOf(game, action.property)?.id !== playerId) return no("You can only ask for rent on your own properties.");
      const payer = playerById(game, action.payerId);
      if (!payer || payer.id === playerId) return no("Pick another player.");
      if (payer.out) return no(`${payer.name} is out of the game.`);
      if (isMortgaged(game, prop.name)) return no(`${prop.name} is mortgaged, so there's no rent.`);
      if (jailStopsRent(game, me)) return no("You're in jail, so you can't collect rent.");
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
      if (bank.some((b) => b.id === action.requestId && b.playerId === playerId))
        return { ok: true, table: { ...table, bank: bank.filter((b) => b.id !== action.requestId) }, txns: [], notes: [] };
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
          news: `${me.name} paid ${playerById(game, ownerId)?.name} ${money(amount)} rent for ${property}.`,
        };
      }
      return knockOut(table, playerId, ownerId, amount);
    }
  }
}

const potMove = (table: Table, playerId: string, into: number, note = "Paid to center"): TableOutcome => ({
  ok: true,
  table: {
    ...table,
    pot: table.pot + into,
    game: { ...table.game, players: table.game.players.map((p) => (p.id === playerId ? { ...p, cash: p.cash - into } : p)) },
  },
  txns: [
    {
      id: crypto.randomUUID(),
      ts: Date.now(),
      kind: "transfer",
      ...(into > 0 ? { fromId: playerId, toId: CENTER, amount: into, note } : { fromId: CENTER, toId: playerId, amount: -into, note: "Collected center pot" }),
    },
  ],
  notes: [],
});

/** Pays into the center pot, in full or not at all. */
export function payCenter(table: Table, playerId: string, amount: number, note?: string): TableOutcome {
  const player = playerById(table.game, playerId);
  if (!player) return no("That player isn't in this game.");
  if (!Number.isInteger(amount) || amount <= 0) return no("Enter how much to pay.");
  if (player.cash < amount) return no(`${player.name} has ${money(player.cash)}, which doesn't cover ${money(amount)}.`);
  return potMove(table, playerId, amount, note);
}

/** Hands the whole center pot to a player. Only the banker does this. */
export function claimCenter(table: Table, playerId: string): TableOutcome {
  if (table.pot <= 0 || !playerById(table.game, playerId)) return no("There's nothing in the center pot.");
  return potMove(table, playerId, -table.pot);
}

/**
 * Getting out of jail, by the official rules. On the first two turns a player can pay before rolling, then
 * roll and move as usual. Or they roll for doubles: with them they're out, move that roll and don't roll
 * again. On the third turn they have to roll, and without doubles they pay and move that roll.
 */
export function jailMove(table: Table, playerId: string, how: JailMove): TableOutcome {
  const me = playerById(table.game, playerId);
  if (!me) return no("That player isn't in this game.");
  const change = (from: Table, jail: number | undefined, note: string, tell?: string): TableOutcome & { ok: true } => {
    const { game, txns } = setJail(from.game, playerId, jail, note);
    return { ok: true, table: { ...from, game }, txns, notes: tell ? [{ playerId, text: tell }] : [] };
  };
  if (how === "in") return me.jail === undefined ? { ...change(table, 0, "Went to jail"), news: `${me.name} is in jail.` } : no("You're already in jail.");
  if (me.jail === undefined) return no("You're not in jail.");
  const last = me.jail >= JAIL_ROLLS - 1;
  if (how === "doubles") return { ...change(table, undefined, "Out of jail with doubles", "You're out of jail. Move what you rolled. These doubles don't give you another roll."), news: `${me.name} rolled doubles and is out of jail.` };
  if (how === "card") return { ...change(table, undefined, "Out of jail with a card", "You're out of jail. Put the card back, then roll and move."), news: `${me.name} used a card to get out of jail.` };
  if (how === "missed" && !last) return change(table, me.jail + 1, "Rolled in jail without doubles");
  if (how === "pay" && last) return no("It's your third turn in jail, so roll first.");
  const paid = payCenter(table, playerId, JAIL_FINE, "Jail fine");
  if (!paid.ok) return paid;
  const out = change(paid.table, undefined, "Out of jail", how === "pay" ? "You're out of jail. Now roll and move." : `You paid ${money(JAIL_FINE)} and you're out of jail. Move what you just rolled.`);
  return { ...out, txns: [...paid.txns, ...out.txns], news: `${me.name} paid ${money(JAIL_FINE)} into the center pot and is out of jail.` };
}

/** Takes out a player who can't cover what they owe another player, the bank or the center pot. */
export function knockOut(table: Table, playerId: string, to: string, debt: number): TableOutcome {
  const gone = goBankrupt(table.game, playerId, to, debt);
  if (!gone.ok) return gone;
  const { name } = playerById(table.game, playerId)!;
  const creditor = playerById(gone.game, to);
  const takeovers = replayTakeovers(openTakeovers(table), gone.game, gone.txns[0]);
  const pot = to === CENTER ? table.pot + (gone.txns[0].amount ?? 0) : table.pot;
  return {
    ok: true,
    table: { ...table, game: gone.game, pot, takeovers, requests: withoutPlayer(table.requests, playerId) },
    txns: gone.txns,
    notes: creditor ? [{ playerId: to, text: `${name} is out. Their cash and properties are yours.` }] : [],
  };
}

/** What a history entry does to the open takeovers. Undo and redo rebuild them with it. Takes the game after the entry. */
export function replayTakeovers(takeovers: Takeover[], game: GameState, t: Txn): Takeover[] {
  if (t.kind === "bankrupt" && t.toId && playerById(game, t.toId) && t.interest === undefined) {
    const properties = (t.properties ?? []).filter((n) => isMortgaged(game, n));
    return properties.length > 0 ? [...takeovers, { id: t.id, playerId: t.toId, from: t.note ?? "", properties }] : takeovers;
  }
  const settled = t.kind === "unmortgage" || (t.kind === "transfer" && t.toId === BANK);
  if (!settled || !t.propertyName) return takeovers;
  return takeovers.map((o) => ({ ...o, properties: o.properties.filter((n) => n !== t.propertyName) })).filter((o) => o.properties.length > 0);
}

/** Takeovers still to settle, without properties that have moved on or been lifted some other way. */
export const openTakeovers = ({ game, takeovers = [] }: Pick<Table, "game" | "takeovers">): Takeover[] =>
  takeovers.map((t) => ({ ...t, properties: t.properties.filter((n) => ownerOf(game, n)?.id === t.playerId && isMortgaged(game, n)) })).filter((t) => t.properties.length > 0);

const add = (names: string[], of: (name: string) => number) => names.reduce((sum, n) => sum + of(n), 0);

/** The mortgages to pay off, and the 10% that's due on every property either way. */
export const takeoverCost = ({ properties }: Takeover, lift: string[]) => ({ principal: add(lift, mortgageValue), interest: add(properties, mortgageInterest) });

export function settleTakeover(table: Table, playerId: string, id: string, picked: string[]): TableOutcome {
  const lift = [...new Set(picked)];
  const open = openTakeovers(table);
  const takeover = open.find((t) => t.id === id && t.playerId === playerId);
  const me = playerById(table.game, playerId);
  if (!takeover || !me) return no("That's already settled.");
  if (lift.some((n) => !takeover.properties.includes(n))) return no("Pick from the properties you just got.");
  const { principal, interest } = takeoverCost(takeover, lift);
  const total = principal + interest;
  // Someone who could never raise the 10% pays what they have, so nobody goes below zero or gets stuck here.
  if (me.cash < total && (lift.length > 0 || mostTheyCanRaise(table.game, playerId) >= total)) return no(`That's ${money(total)} and ${me.name} has ${money(me.cash)}.`);
  let { game } = table;
  const txns: Txn[] = [];
  for (const name of takeover.properties) {
    if (lift.includes(name)) {
      const lifted = unmortgage(game, playerId, name);
      if (!lifted.ok) return lifted;
      game = lifted.game;
      txns.push(...lifted.txns);
      continue;
    }
    const amount = Math.min(mortgageInterest(name), playerById(game, playerId)!.cash);
    // Recorded even at $0, since undo and redo read from history that it was settled.
    game = { ...game, players: game.players.map((p) => (p.id === playerId ? { ...p, cash: p.cash - amount } : p)) };
    txns.push({ id: crypto.randomUUID(), ts: Date.now(), kind: "transfer", fromId: playerId, toId: BANK, amount, propertyName: name, note: `10% interest on ${name}` });
  }
  const paid = txns.reduce((sum, t) => sum + (t.kind === "transfer" ? (t.amount ?? 0) : 0), 0);
  return {
    ok: true,
    table: { ...table, game, takeovers: open.filter((t) => t !== takeover) },
    txns,
    notes: [],
    news: `${me.name} paid the bank ${money(paid)}: ${lift.length > 0 ? `lifted ${list(lift)}` : "10% on the mortgaged properties"}${lift.length > 0 && lift.length < takeover.properties.length ? ", and 10% on the rest" : ""}.`,
  };
}

/** What lifting a mortgage costs, split up, for example "$100 + $10 in interest". */
export const liftText = (principal: number, interest: number) => `${money(principal)} + ${money(interest)} in interest`;

/** Bank requests that still make sense. One goes away by itself if the property changes hands or the mortgage is lifted some other way. */
export const openBank = ({ game, bank }: Table) =>
  bank.filter((b) => {
    if (b.kind === "lift") return ownerOf(game, b.property)?.id === b.playerId && isMortgaged(game, b.property);
    const player = playerById(game, b.playerId);
    return !!player && !player.out && ownsFullSet(player, b.color);
  });

/** What approving would do right now, or why it can't be done. */
export const tryBank = (game: GameState, b: BankRequest): Outcome =>
  b.kind === "lift" ? unmortgage(game, b.playerId, b.property) : changeHouses(game, b.playerId, b.color, b.changes);

const list = (parts: string[]) => new Intl.ListFormat("en").format(parts);
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * What a change of houses is in pieces, for example "3 Light Blue houses and 1 hotel".
 * The fifth step on a property is its hotel, going up or coming down.
 */
export function buildingsText(game: GameState, color: ColorKey, changes: HouseChanges): string {
  let houses = 0;
  let hotels = 0;
  for (const [name, n] of Object.entries(changes)) {
    if (n === 0) continue;
    const [low, high] = [levelOf(game, name), levelOf(game, name) + n].sort((a, b) => a - b);
    if (high === 5) hotels += 1;
    houses += Math.min(high, 4) - low;
  }
  const { label } = COLORS[color];
  return list([houses > 0 && some(houses, `${label} house`), hotels > 0 && some(hotels, houses > 0 ? "hotel" : `${label} hotel`)].filter((t) => t !== false));
}

/** What the bank is paid for that many houses, or pays for them when they're sold back. */
export const housesPrice = (color: ColorKey, count: number) =>
  count > 0 ? count * (COLORS[color].houseCost ?? 0) : -count * Math.floor((COLORS[color].houseCost ?? 0) / 2);

/** The banker's answer to a bank request. */
export function answerBank(table: Table, id: string, approve: boolean): TableOutcome {
  const request = openBank(table).find((b) => b.id === id);
  if (!request) return no("That request is already settled.");
  const { playerId } = request;
  const count = request.kind === "houses" ? totalHouses(request.changes) : 0;
  const pieces = request.kind === "houses" ? buildingsText(table.game, request.color, request.changes) : "";
  const bank = table.bank.filter((b) => b.id !== id);
  const note = (text: string): Note[] => [{ playerId, text }];
  if (!approve) {
    const what = request.kind === "lift" ? `lifting the mortgage on ${request.property}` : `${count > 0 ? "buying" : "selling"} ${pieces}`;
    return { ok: true, table: { ...table, bank }, txns: [], notes: note(`The banker said no to ${what}.`) };
  }
  const done = tryBank(table.game, request);
  if (!done.ok) return done;
  const said =
    request.kind === "lift"
      ? `The mortgage on ${request.property} is lifted. You paid the bank ${money(unmortgageCost(request.property))}.`
      : `You ${count > 0 ? "bought" : "sold"} ${pieces} for ${money(housesPrice(request.color, count))}.`;
  return { ok: true, table: { ...table, game: done.game, bank }, txns: done.txns, notes: note(said) };
}

/** Drops requests to or from a player who has left the game. */
export const withoutPlayer = (requests: RentRequest[], playerId: string) =>
  requests.filter((r) => r.ownerId !== playerId && r.payerId !== playerId);

/** What one phone gets to see. Money and properties are open to everyone, but requests and history are only a player's own. */
export type PhoneView = {
  me: Player;
  others: Player[];
  pot: number;
  ranks: Ranks;
  /** The whole board's, for the leaderboard and to know how many houses the bank has left. */
  levels: Record<string, number>;
  mortgages: Record<string, boolean>;
  evenBuildEnforced: boolean;
  supply?: Supply;
  jailRent?: boolean;
  owe: RentRequest[];
  asked: RentRequest[];
  bank: BankRequest[];
  takeovers: Takeover[];
  history: HistoryLine[];
};

/** One line of a player's own history. `amount` is what it did to their cash, 0 for a swap of properties. */
export type HistoryLine = { id: string; ts: number; text: string; amount: number; /** Who or what it was, for the chip that follows "+$50". */ brief: string };

const HISTORY_LINES = 100;

/** What the banker's history says about one player, told from their side. Newest first, like the original. */
export function historyFor(history: Txn[], players: Player[], playerId: string): HistoryLine[] {
  const nameOf = (id?: string) => id === BANK ? "the bank" : id === CENTER ? "the center" : players.find((p) => p.id === id)?.name ?? "someone who left";
  const line = (t: Txn): { text: string; amount: number; brief: string } | null => {
    const amount = t.amount ?? 0;
    // The + and - buttons only note the number, which the line already shows.
    const note = t.note && !/^(Custom )?[+-]?\$?\d+$/.test(t.note) ? t.note : null;
    if (t.kind === "add" && t.playerId === playerId) return { text: note ?? "From the bank", amount, brief: note === "Pass GO" ? "for passing GO" : "from the bank" };
    if (t.kind === "subtract" && t.playerId === playerId) return { text: note ?? "To the bank", amount: -amount, brief: "to the bank" };
    if (t.kind === "transfer" && (t.fromId === playerId || t.toId === playerId)) {
      const paid = t.fromId === playerId;
      const other = paid ? t.toId : t.fromId;
      const signed = paid ? -amount : amount;
      if (other === "BANK") return { text: note ?? (paid ? "To the bank" : "From the bank"), amount: signed, brief: paid ? "to the bank" : "from the bank" };
      if (other === CENTER) return { text: note ?? "Center pot", amount: signed, brief: paid ? "to the center" : "from the center" };
      const brief = `${paid ? "to" : "from"} ${nameOf(other)}`;
      if (amount === 0) return { text: (note ?? "Trade").replace(/^Trade/, `Trade with ${nameOf(other)}`), amount, brief };
      return { text: `${note ?? "Payment"} ${brief}`, amount: signed, brief };
    }
    if (t.kind === "bankrupt" && t.playerId === playerId) return { text: `Out of the game. Everything went to ${nameOf(t.toId)}`, amount: -amount, brief: `to ${nameOf(t.toId)}` };
    if (t.kind === "bankrupt" && t.toId === playerId) return { text: `${t.note} went out and you got everything`, amount: amount - (t.interest ?? 0), brief: `from ${t.note}` };
    if (t.kind === "jail" && t.playerId === playerId && t.note) return { text: t.note, amount: 0, brief: "" };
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

export type MoneyChip = { id: string; amount: number; brief: string };

/** What changed a player's cash since the history lines they've already seen, one chip per source. */
export function newMoney(seen: Set<string>, history: HistoryLine[]): MoneyChip[] {
  const chips: MoneyChip[] = [];
  // New lines are at the front. After an undo the front is one they've seen, so nothing shows.
  for (const { id, amount, brief } of history) {
    if (seen.has(id)) break;
    if (amount === 0) continue;
    const same = chips.find((c) => c.brief === brief);
    if (same) same.amount += amount;
    else chips.push({ id, amount, brief });
  }
  return chips;
}

export function viewFor(table: Table, playerId: string, history: Txn[] = []): PhoneView | null {
  const me = playerById(table.game, playerId);
  if (!me) return null;
  const { game, requests } = table;
  return {
    me,
    others: game.players.filter((p) => p.id !== playerId),
    pot: table.pot,
    ranks: table.ranks ?? {},
    levels: game.levels,
    mortgages: game.mortgages,
    evenBuildEnforced: game.evenBuildEnforced,
    supply: game.supply,
    jailRent: game.jailRent,
    owe: requests.filter((r) => r.payerId === playerId),
    asked: requests.filter((r) => r.ownerId === playerId),
    bank: openBank(table).filter((b) => b.playerId === playerId),
    takeovers: openTakeovers(table).filter((t) => t.playerId === playerId),
    history: historyFor(history, game.players, playerId),
  };
}

/** Lets the phone run the same rule checks as the banker's browser, to label its buttons. */
export const gameFromView = (view: PhoneView): GameState => ({
  players: [view.me, ...view.others],
  levels: view.levels,
  mortgages: view.mortgages,
  evenBuildEnforced: view.evenBuildEnforced,
  supply: view.supply,
  jailRent: view.jailRent,
});
