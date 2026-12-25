// Board data and rules, shared by the banker's view and the phone view.
// Everything here is pure: a rule takes a game and returns either a new game plus
// history entries, or the reason it isn't allowed. No React, no alerts, no DOM.

export type Player = {
  id: string;
  name: string;
  cash: number;
  properties: string[];
  /** Set once a player can't cover a debt. Absent in older saves, which means still in. */
  out?: boolean;
  /** Set while in jail: how many turns they've rolled there without doubles, 0 to 2. */
  jail?: number;
};

/** Stand in for a player's id in history: the bank, and the center pot. */
export const BANK = "BANK";
export const CENTER = "CENTER";

export type Txn = {
  id: string;
  ts: number;
  kind:
    | "add"
    | "subtract"
    | "transfer"
    | "set-start"
    | "reset"
    | "remove-player"
    | "add-player"
    | "acquire"
    | "build"
    | "sell"
    | "mortgage"
    | "unmortgage"
    | "bankrupt"
    | "jail";
  amount?: number;
  fromId?: string;
  toId?: string;
  playerId?: string;
  propertyName?: string;
  newLevel?: number;
  note?: string;
  /**
   * bankrupt only: what passed to the creditor. Games from before takeovers were settled separately
   * also have the 10% the creditor paid on mortgages here.
   */
  properties?: string[];
  interest?: number;
  /** jail only: turns rolled there without doubles. Absent when they get out. */
  jail?: number;
};

export type ColorKey =
  | "brown"
  | "light-blue"
  | "magenta"
  | "orange"
  | "red"
  | "yellow"
  | "green"
  | "dark-blue"
  | "railroad"
  | "utility";

export type Property = {
  name: string;
  color: ColorKey;
  price: number;
  kind: "color" | "railroad" | "utility";
  houseCost?: number;
  rents?: { site: number; set: number; h1: number; h2: number; h3: number; h4: number; hotel: number };
};

// ===== Property data (US standard) =====
export const COLORS: Record<ColorKey, { label: string; hex: string; setSize: number; houseCost?: number }> = {
  brown: { label: "Brown", hex: "#955436", setSize: 2, houseCost: 50 },
  "light-blue": { label: "Light Blue", hex: "#9ADCFB", setSize: 3, houseCost: 50 },
  magenta: { label: "Magenta", hex: "#D13A7A", setSize: 3, houseCost: 100 },
  orange: { label: "Orange", hex: "#F7941D", setSize: 3, houseCost: 100 },
  red: { label: "Red", hex: "#ED1C24", setSize: 3, houseCost: 150 },
  yellow: { label: "Yellow", hex: "#FFF200", setSize: 3, houseCost: 150 },
  green: { label: "Green", hex: "#00A651", setSize: 3, houseCost: 200 },
  "dark-blue": { label: "Dark Blue", hex: "#1C4AA1", setSize: 2, houseCost: 200 },
  railroad: { label: "Railroad", hex: "#111111", setSize: 4 },
  utility: { label: "Utility", hex: "#7E7E7E", setSize: 2 },
};

export const PROPERTIES: Property[] = [
  // Browns
  { name: "Mediterranean Avenue", color: "brown", price: 60, kind: "color", houseCost: 50, rents: { site: 2, set: 4, h1: 10, h2: 30, h3: 90, h4: 160, hotel: 250 } },
  { name: "Baltic Avenue", color: "brown", price: 60, kind: "color", houseCost: 50, rents: { site: 4, set: 8, h1: 20, h2: 60, h3: 180, h4: 320, hotel: 450 } },
  // Light Blues
  { name: "Oriental Avenue", color: "light-blue", price: 100, kind: "color", houseCost: 50, rents: { site: 6, set: 12, h1: 30, h2: 90, h3: 270, h4: 400, hotel: 550 } },
  { name: "Vermont Avenue", color: "light-blue", price: 100, kind: "color", houseCost: 50, rents: { site: 6, set: 12, h1: 30, h2: 90, h3: 270, h4: 400, hotel: 550 } },
  { name: "Connecticut Avenue", color: "light-blue", price: 120, kind: "color", houseCost: 50, rents: { site: 8, set: 16, h1: 40, h2: 100, h3: 300, h4: 450, hotel: 600 } },
  // Magentas
  { name: "St. Charles Place", color: "magenta", price: 140, kind: "color", houseCost: 100, rents: { site: 10, set: 20, h1: 50, h2: 150, h3: 450, h4: 625, hotel: 750 } },
  { name: "States Avenue", color: "magenta", price: 140, kind: "color", houseCost: 100, rents: { site: 10, set: 20, h1: 50, h2: 150, h3: 450, h4: 625, hotel: 750 } },
  { name: "Virginia Avenue", color: "magenta", price: 160, kind: "color", houseCost: 100, rents: { site: 12, set: 24, h1: 60, h2: 180, h3: 500, h4: 700, hotel: 900 } },
  // Oranges
  { name: "St. James Place", color: "orange", price: 180, kind: "color", houseCost: 100, rents: { site: 14, set: 28, h1: 70, h2: 200, h3: 550, h4: 750, hotel: 950 } },
  { name: "Tennessee Avenue", color: "orange", price: 180, kind: "color", houseCost: 100, rents: { site: 14, set: 28, h1: 70, h2: 200, h3: 550, h4: 750, hotel: 950 } },
  { name: "New York Avenue", color: "orange", price: 200, kind: "color", houseCost: 100, rents: { site: 16, set: 32, h1: 80, h2: 220, h3: 600, h4: 800, hotel: 1000 } },
  // Reds
  { name: "Kentucky Avenue", color: "red", price: 220, kind: "color", houseCost: 150, rents: { site: 18, set: 36, h1: 90, h2: 250, h3: 700, h4: 875, hotel: 1050 } },
  { name: "Indiana Avenue", color: "red", price: 220, kind: "color", houseCost: 150, rents: { site: 18, set: 36, h1: 90, h2: 250, h3: 700, h4: 875, hotel: 1050 } },
  { name: "Illinois Avenue", color: "red", price: 240, kind: "color", houseCost: 150, rents: { site: 20, set: 40, h1: 100, h2: 300, h3: 750, h4: 925, hotel: 1100 } },
  // Yellows
  { name: "Atlantic Avenue", color: "yellow", price: 260, kind: "color", houseCost: 150, rents: { site: 22, set: 44, h1: 110, h2: 330, h3: 800, h4: 975, hotel: 1150 } },
  { name: "Ventnor Avenue", color: "yellow", price: 260, kind: "color", houseCost: 150, rents: { site: 22, set: 44, h1: 110, h2: 330, h3: 800, h4: 975, hotel: 1150 } },
  { name: "Marvin Gardens", color: "yellow", price: 280, kind: "color", houseCost: 150, rents: { site: 24, set: 48, h1: 120, h2: 360, h3: 850, h4: 1025, hotel: 1200 } },
  // Greens
  { name: "Pacific Avenue", color: "green", price: 300, kind: "color", houseCost: 200, rents: { site: 26, set: 52, h1: 130, h2: 390, h3: 900, h4: 1100, hotel: 1275 } },
  { name: "North Carolina Avenue", color: "green", price: 300, kind: "color", houseCost: 200, rents: { site: 26, set: 52, h1: 130, h2: 390, h3: 900, h4: 1100, hotel: 1275 } },
  { name: "Pennsylvania Avenue", color: "green", price: 320, kind: "color", houseCost: 200, rents: { site: 28, set: 56, h1: 150, h2: 450, h3: 1000, h4: 1200, hotel: 1400 } },
  // Dark Blues
  { name: "Park Place", color: "dark-blue", price: 350, kind: "color", houseCost: 200, rents: { site: 35, set: 70, h1: 175, h2: 500, h3: 1100, h4: 1300, hotel: 1500 } },
  { name: "Boardwalk", color: "dark-blue", price: 400, kind: "color", houseCost: 200, rents: { site: 50, set: 100, h1: 200, h2: 600, h3: 1400, h4: 1700, hotel: 2000 } },
  // Railroads
  { name: "Reading Railroad", color: "railroad", price: 200, kind: "railroad" },
  { name: "Pennsylvania Railroad", color: "railroad", price: 200, kind: "railroad" },
  { name: "B. & O. Railroad", color: "railroad", price: 200, kind: "railroad" },
  { name: "Short Line", color: "railroad", price: 200, kind: "railroad" },
  // Utilities
  { name: "Electric Company", color: "utility", price: 150, kind: "utility" },
  { name: "Water Works", color: "utility", price: 150, kind: "utility" },
];

/** How many houses and hotels are in the box. The banker can change it if their set has more. */
export type Supply = { houses: number; hotels: number };
export const DEFAULT_SUPPLY: Supply = { houses: 32, hotels: 12 };

// ===== Game state the rules read and write =====
export type GameState = {
  players: Player[];
  /** 0 = none, 1-4 = houses, 5 = hotel */
  levels: Record<string, number>;
  mortgages: Record<string, boolean>;
  evenBuildEnforced: boolean;
  /** Absent in older saves, which means a standard set. */
  supply?: Supply;
  /** Whether players in jail collect rent. Absent in older saves, which means they do, as in the official rules. */
  jailRent?: boolean;
};

export type Outcome = { ok: true; game: GameState; txns: Txn[] } | { ok: false; reason: string };

const no = (reason: string): Outcome => ({ ok: false, reason });
const txn = (t: Omit<Txn, "id" | "ts">): Txn => ({ id: crypto.randomUUID(), ts: Date.now(), ...t });
export const money = (n: number) => `$${n.toLocaleString("en-US")}`;

// ===== Lookups =====
export const getProperty = (name: string) => PROPERTIES.find((p) => p.name === name);
export const playerById = (game: GameState, id: string) => game.players.find((p) => p.id === id);
export const ownerOf = (game: GameState, name: string) => game.players.find((p) => p.properties.includes(name));
export const levelOf = (game: GameState, name: string) => game.levels[name] || 0;
export const isMortgaged = (game: GameState, name: string) => !!game.mortgages[name];

export const ownsFullSet = (player: Player, color: ColorKey) =>
  player.properties.filter((name) => getProperty(name)?.color === color).length === COLORS[color].setSize;

export const setNames = (color: ColorKey) => PROPERTIES.filter((p) => p.color === color).map((p) => p.name);

/** Houses and hotels the bank has left. Below zero if the banker lowered the limit after they were built. */
export function bankStock(game: GameState): Supply {
  const { houses, hotels } = game.supply ?? DEFAULT_SUPPLY;
  const all = Object.values(game.levels);
  return { houses: houses - all.reduce((sum, n) => sum + (n < 5 ? n : 0), 0), hotels: hotels - all.filter((n) => n === 5).length };
}

/** What the next step up from this level needs from the bank, if it's run out. */
const outOf = (game: GameState, level: number) => {
  const left = bankStock(game);
  if (level === 4) return left.hotels < 1 ? "The bank is out of hotels." : null;
  return left.houses < 1 ? "The bank is out of houses." : null;
};

// ===== Prices =====
export const mortgageValue = (name: string) => Math.floor((getProperty(name)?.price || 0) / 2);
export const unmortgageCost = (name: string) => Math.ceil((mortgageValue(name) * 11) / 10);
export const mortgageInterest = (name: string) => Math.ceil(mortgageValue(name) / 10);
export const houseRefund = (name: string) => Math.floor((getProperty(name)?.houseCost || 0) / 2);

const withCash = (game: GameState, id: string, delta: number): GameState => ({
  ...game,
  players: game.players.map((p) => (p.id === id ? { ...p, cash: p.cash + delta } : p)),
});

// ===== What's allowed: null means yes, otherwise the reason =====
const notYours = (game: GameState, playerId: string, name: string) => {
  const owner = ownerOf(game, name);
  if (!getProperty(name)) return "That isn't a property on this board.";
  if (!owner || owner.id !== playerId) return `${name} belongs to someone else.`;
  if (owner.out) return `${owner.name} is out of the game.`;
  return null;
};

export function buildProblem(game: GameState, playerId: string, name: string): string | null {
  const mine = notYours(game, playerId, name);
  if (mine) return mine;
  const prop = getProperty(name)!;
  const owner = ownerOf(game, name)!;
  if (prop.kind !== "color" || !prop.houseCost) return "Houses only go on color properties.";
  // The full set is always needed. The Game Rules switch only covers building evenly.
  if (!ownsFullSet(owner, prop.color)) return `Own the full ${COLORS[prop.color].label} set before building.`;
  const mortgaged = setNames(prop.color).find((n) => isMortgaged(game, n));
  if (mortgaged) return `Unmortgage ${mortgaged} before building in this set.`;
  const level = levelOf(game, name);
  if (level >= 5) return `${name} already has a hotel.`;
  if (game.evenBuildEnforced && level > Math.min(...setNames(prop.color).map((n) => levelOf(game, n))))
    return "Add houses evenly across the set (difference of one max).";
  const none = outOf(game, level);
  if (none) return none;
  if (owner.cash < prop.houseCost) return `That costs ${money(prop.houseCost)} and ${owner.name} has ${money(owner.cash)}.`;
  return null;
}

export function sellProblem(game: GameState, playerId: string, name: string): string | null {
  const mine = notYours(game, playerId, name);
  if (mine) return mine;
  const level = levelOf(game, name);
  if (level <= 0) return "No houses to sell there.";
  if (game.evenBuildEnforced && level < Math.max(...setNames(getProperty(name)!.color).map((n) => levelOf(game, n))))
    return "Sell houses evenly across the set, starting with the property that has the most.";
  // A hotel goes back as four houses, if the bank has them.
  const { houses } = bankStock(game);
  if (level === 5 && houses < 4) return `A hotel goes back as 4 houses, and the bank has ${Math.max(0, houses)}. Sell more of the set at once.`;
  return null;
}

export function mortgageProblem(game: GameState, playerId: string, name: string): string | null {
  const mine = notYours(game, playerId, name);
  if (mine) return mine;
  if (isMortgaged(game, name)) return `${name} is already mortgaged.`;
  // The whole set, not just this property: the official rules want every building in the group sold first.
  const { color } = getProperty(name)!;
  if (setNames(color).some((n) => levelOf(game, n) > 0)) return `Sell every house on the ${COLORS[color].label} set before mortgaging.`;
  return null;
}

export function unmortgageProblem(game: GameState, playerId: string, name: string): string | null {
  const mine = notYours(game, playerId, name);
  if (mine) return mine;
  if (!isMortgaged(game, name)) return `${name} isn't mortgaged.`;
  const owner = ownerOf(game, name)!;
  const cost = unmortgageCost(name);
  if (owner.cash < cost) return `That costs ${money(cost)} and ${owner.name} has ${money(owner.cash)}.`;
  return null;
}

// ===== Moves =====
type Step = { game: GameState; txns: Txn[] };

// These two don't check anything. The rules above decide, or planHouses does for several at once.
function addHouse(game: GameState, playerId: string, name: string): Step {
  const cost = getProperty(name)!.houseCost!;
  const next = levelOf(game, name) + 1;
  return {
    game: { ...withCash(game, playerId, -cost), levels: { ...game.levels, [name]: next } },
    txns: [
      txn({ kind: "transfer", fromId: playerId, toId: "BANK", amount: cost, note: next === 5 ? `Build HOTEL on ${name}` : `Build house on ${name}` }),
      txn({ kind: "build", playerId, propertyName: name, newLevel: next }),
    ],
  };
}

function takeHouse(game: GameState, playerId: string, name: string): Step {
  const level = levelOf(game, name);
  const refund = houseRefund(name);
  return {
    game: { ...withCash(game, playerId, refund), levels: { ...game.levels, [name]: level - 1 } },
    txns: [
      txn({ kind: "add", playerId, amount: refund, note: level === 5 ? `Sell HOTEL from ${name}` : `Sell house from ${name}` }),
      txn({ kind: "sell", playerId, propertyName: name, newLevel: level - 1 }),
    ],
  };
}

export function build(game: GameState, playerId: string, name: string): Outcome {
  const problem = buildProblem(game, playerId, name);
  return problem ? no(problem) : { ok: true, ...addHouse(game, playerId, name) };
}

/** One house on each property in the set that can take one. All of them are paid for, or none are built. */
export function buildAcrossSet(game: GameState, playerId: string, color: ColorKey): Outcome {
  const player = playerById(game, playerId);
  if (!player) return no("That player isn't in this game.");
  if (!COLORS[color]?.houseCost) return no("Houses only go on color properties.");
  if (!ownsFullSet(player, color)) return no("Own the full color set before building across it.");
  const mortgaged = setNames(color).find((n) => isMortgaged(game, n));
  if (mortgaged) return no(`Unmortgage ${mortgaged} before building in this set.`);
  const lowest = Math.min(...setNames(color).map((n) => levelOf(game, n)));
  const targets = setNames(color).filter((n) => levelOf(game, n) < 5 && (!game.evenBuildEnforced || levelOf(game, n) === lowest));
  if (targets.length === 0) return no(`Nothing in the ${COLORS[color].label} set can take another house.`);
  const total = targets.length * COLORS[color].houseCost!;
  if (player.cash < total) return no(`That costs ${money(total)} and ${player.name} has ${money(player.cash)}.`);
  let now = game;
  const txns: Txn[] = [];
  for (const name of targets) {
    const step = build(now, playerId, name);
    if (!step.ok) return step;
    now = step.game;
    txns.push(...step.txns);
  }
  return { ok: true, game: now, txns };
}

export function sell(game: GameState, playerId: string, name: string): Outcome {
  const problem = sellProblem(game, playerId, name);
  return problem ? no(problem) : { ok: true, ...takeHouse(game, playerId, name) };
}

/** Houses to add to (above 0) or take off (below 0) each property. */
export type HouseChanges = Record<string, number>;
export const totalHouses = (changes: HouseChanges) => Object.values(changes).reduce((sum, n) => sum + n, 0);

/**
 * Shares out houses bought (above 0) or sold (below 0) evenly across a set.
 * Leftover houses go on the dearest property and come off the cheapest.
 */
export function spreadHouses(game: GameState, color: ColorKey, count: number): HouseChanges {
  const names = setNames(color);
  const changes: HouseChanges = {};
  for (let i = 0; i < Math.abs(count); i++) {
    const now = names.map((n) => levelOf(game, n) + (changes[n] ?? 0));
    const name = count > 0 ? names[now.lastIndexOf(Math.min(...now))] : names[now.indexOf(Math.max(...now))];
    changes[name] = (changes[name] ?? 0) + Math.sign(count);
  }
  return changes;
}

/**
 * Checks a change of houses in one set and works out an order to do it in. With even building on, every
 * house has to go on the lowest property and come off the highest. With it off, they can go anywhere.
 * Phones run this for their preview. It makes no history entries, because crypto.randomUUID is
 * missing on plain http pages, such as a phone on the dev server.
 */
export function planHouses(game: GameState, playerId: string, color: ColorKey, changes: HouseChanges): { ok: true; order: string[]; levels: Record<string, number> } | { ok: false; reason: string } {
  const no = (reason: string) => ({ ok: false as const, reason });
  const player = playerById(game, playerId);
  if (!player) return no("That player isn't in this game.");
  const { label, houseCost } = COLORS[color];
  if (!houseCost) return no("Houses only go on color properties.");
  if (!ownsFullSet(player, color)) return no(`Own the full ${label} set first.`);
  const names = setNames(color);
  const entries = Object.entries(changes).filter(([, n]) => n !== 0);
  if (entries.length === 0 || entries.some(([name, n]) => !names.includes(name) || !Number.isInteger(n))) return no("Pick how many houses.");
  const buying = entries[0][1] > 0;
  if (entries.some(([, n]) => n > 0 !== buying)) return no("Buy or sell, not both at once.");
  const mortgaged = names.find((n) => isMortgaged(game, n));
  if (buying && mortgaged) return no(`Unmortgage ${mortgaged} before building in this set.`);
  for (const [name, n] of entries) {
    if (levelOf(game, name) + n > 5) return no(levelOf(game, name) === 5 ? `${name} already has a hotel.` : `${name} can only take ${5 - levelOf(game, name)} more.`);
    if (levelOf(game, name) + n < 0) return no(`There aren't that many houses on ${name}.`);
  }
  const cost = totalHouses(changes) * houseCost;
  if (cost > player.cash) return no(`That costs ${money(cost)} and ${player.name} has ${money(player.cash)}.`);
  const levels = { ...game.levels };
  const left = Object.fromEntries(entries);
  const order: string[] = [];
  const pick = buying ? Math.min : Math.max;
  const levelsOf = (some: string[]) => some.map((n) => levels[n] || 0);
  for (let todo = entries.map(([name]) => name); todo.length > 0; todo = todo.filter((n) => left[n] !== 0)) {
    const next = pick(...levelsOf(todo));
    if (game.evenBuildEnforced && next !== pick(...levelsOf(names))) return no(`Even building is on, so houses have to be ${buying ? "added" : "sold"} evenly across the set.`);
    const name = todo.find((n) => (levels[n] || 0) === next)!;
    const none = buying && outOf({ ...game, levels }, next);
    if (none) return no(none);
    const step = buying ? 1 : -1;
    levels[name] = next + step;
    left[name] -= step;
    order.push(name);
  }
  // Selling only has to work out at the end, so hotels can be sold whole when the bank is short of houses.
  const { houses } = bankStock({ ...game, levels });
  if (!buying && houses < 0 && houses < bankStock(game).houses) return no("The bank doesn't have enough houses to swap for those hotels. Sell more of the set at once.");
  return { ok: true, order, levels };
}

/** Buys or sells houses across a set as planned above. All of it happens, or none. */
export function changeHouses(game: GameState, playerId: string, color: ColorKey, changes: HouseChanges): Outcome {
  const plan = planHouses(game, playerId, color, changes);
  if (!plan.ok) return plan;
  let now = game;
  const txns: Txn[] = [];
  for (const name of plan.order) {
    const step = totalHouses(changes) > 0 ? addHouse(now, playerId, name) : takeHouse(now, playerId, name);
    now = step.game;
    txns.push(...step.txns);
  }
  return { ok: true, game: now, txns };
}

export function mortgage(game: GameState, playerId: string, name: string): Outcome {
  const problem = mortgageProblem(game, playerId, name);
  if (problem) return no(problem);
  const value = mortgageValue(name);
  return {
    ok: true,
    game: { ...withCash(game, playerId, value), mortgages: { ...game.mortgages, [name]: true } },
    txns: [
      txn({ kind: "transfer", fromId: "BANK", toId: playerId, amount: value, note: `Mortgage ${name}` }),
      txn({ kind: "mortgage", playerId, propertyName: name, amount: value }),
    ],
  };
}

export function unmortgage(game: GameState, playerId: string, name: string): Outcome {
  const problem = unmortgageProblem(game, playerId, name);
  if (problem) return no(problem);
  const cost = unmortgageCost(name);
  return {
    ok: true,
    game: { ...withCash(game, playerId, -cost), mortgages: { ...game.mortgages, [name]: false } },
    txns: [
      txn({ kind: "transfer", fromId: playerId, toId: "BANK", amount: cost, note: `Unmortgage ${name}` }),
      txn({ kind: "unmortgage", playerId, propertyName: name, amount: cost }),
    ],
  };
}

/** Buys a property nobody owns from the bank. */
export function buy(game: GameState, playerId: string, name: string): Outcome {
  const player = playerById(game, playerId);
  const prop = getProperty(name);
  if (!player || !prop) return no("Pick a player and a property.");
  if (player.out) return no(`${player.name} is out of the game.`);
  const owner = ownerOf(game, name);
  if (owner) return no(`${name} is already owned by ${owner.name}.`);
  if (player.cash < prop.price) return no(`${player.name} can't buy ${name}. It costs ${money(prop.price)} and they have ${money(player.cash)}.`);
  const paid = withCash(game, playerId, -prop.price);
  return {
    ok: true,
    game: {
      ...paid,
      players: paid.players.map((p) => (p.id === playerId ? { ...p, properties: [...p.properties, name] } : p)),
      levels: { ...game.levels, [name]: 0 },
      mortgages: { ...game.mortgages, [name]: false },
    },
    txns: [
      txn({ kind: "transfer", fromId: playerId, toId: BANK, amount: prop.price, note: `Purchased ${name}` }),
      txn({ kind: "acquire", playerId, propertyName: name, amount: prop.price }),
    ],
  };
}

// ===== Jail =====
export const JAIL_FINE = 50;
/** The fine has to be paid if the third roll isn't doubles either. */
export const JAIL_ROLLS = 3;

/** Puts a player in jail, counts a roll there, or lets them out when `jail` is undefined. */
export function setJail(game: GameState, playerId: string, jail: number | undefined, note: string): Step {
  return { game: replayJail(game, playerId, jail), txns: [txn({ kind: "jail", playerId, jail, note })] };
}

export const replayJail = (game: GameState, playerId: string | undefined, jail: number | undefined): GameState => ({
  ...game,
  players: game.players.map((p) => (p.id === playerId ? { ...p, jail } : p)),
});

// ===== Rent =====
/** How many in a group the player owns. Mortgaged ones charge nothing themselves, but still count toward the rent on the others. */
export const ownedIn = (player: Player, color: ColorKey) => player.properties.filter((n) => getProperty(n)?.color === color).length;

/** With the house rule on, a player in jail can't collect any rent. */
export const jailStopsRent = (game: GameState, player: Player) => game.jailRent === false && player.jail !== undefined;

/** What the board says a property charges. `jailStopsRent` says whether its owner can collect it right now. */
export function rentFor(game: GameState, name: string, diceTotal?: number): number {
  const prop = getProperty(name);
  const owner = ownerOf(game, name);
  if (!prop || !owner || isMortgaged(game, name)) return 0;
  const count = ownedIn(owner, prop.color);
  if (prop.kind === "railroad") return [25, 50, 100, 200][count - 1];
  if (prop.kind === "utility") return (diceTotal || 0) * (count >= 2 ? 10 : 4);
  const r = prop.rents;
  if (!r) return 0;
  const level = levelOf(game, name);
  if (level === 0) return count === COLORS[prop.color].setSize ? r.set : r.site;
  return [r.h1, r.h2, r.h3, r.h4, r.hotel][level - 1];
}

/** The most a player could have in hand after selling every house and mortgaging everything. */
export function mostTheyCanRaise(game: GameState, playerId: string): number {
  const player = playerById(game, playerId);
  if (!player) return 0;
  return player.properties.reduce(
    (sum, n) => sum + levelOf(game, n) * houseRefund(n) + (isMortgaged(game, n) ? 0 : mortgageValue(n)),
    player.cash
  );
}

// ===== Raising money =====
export type HouseSale = { color: ColorKey; changes: HouseChanges };
/** One way to raise money. `on` means the plan uses it. */
export type RaiseOption = { key: string; group: string; value: number; on: boolean } & ({ kind: "mortgage"; name: string } | ({ kind: "houses" } & HouseSale));
export type RaisePlan = { options: RaiseOption[]; /** What the chosen ones bring in. */ raised: number; short: number; covers: boolean };

/**
 * The least painful way to get to `need` in cash, and everything else that could be used instead.
 * Properties without a group come first, then parts of a group, then full sets, and houses last.
 * `keep` is never touched and `use` always is. With `deep`, sets that sell their last house can be
 * mortgaged in the same go, which only works when the houses are sold straight away.
 */
export function raisePlan(game: GameState, playerId: string, need: number, { keep = [], use = [], deep = false }: { keep?: string[]; use?: string[]; deep?: boolean } = {}): RaisePlan {
  const player = playerById(game, playerId);
  const short = Math.max(0, need - (player?.cash ?? 0));
  if (!player) return { options: [], raised: 0, short, covers: false };
  let now = game;
  let raised = 0;
  const options: RaiseOption[] = [];
  const wanted = (key: string) => use.includes(key) || (raised < short && !keep.includes(key));
  const built = (color: ColorKey) => setNames(color).some((n) => levelOf(game, n) > 0);
  const colorOf = (name: string) => getProperty(name)!.color;
  const free = player.properties.filter((n) => getProperty(n) && !isMortgaged(game, n));
  const cheapestFirst = (names: string[]) => [...names].sort((a, b) => mortgageValue(a) - mortgageValue(b));

  const offer = (names: string[], group: string) => {
    for (const name of cheapestFirst(names)) {
      const value = mortgageValue(name);
      const on = wanted(name);
      if (on) raised += value;
      options.push({ kind: "mortgage", key: name, name, group, value, on });
    }
  };
  const inGroup = (name: string) => player.properties.filter((n) => getProperty(n)?.color === colorOf(name)).length;
  const bare = free.filter((n) => !built(colorOf(n)));
  offer(bare.filter((n) => inGroup(n) === 1), "Single properties");
  offer(bare.filter((n) => inGroup(n) > 1 && inGroup(n) < COLORS[colorOf(n)].setSize), "Part of a group");
  offer(bare.filter((n) => inGroup(n) === COLORS[colorOf(n)].setSize), "Full groups");

  const withHouses = (Object.keys(COLORS) as ColorKey[])
    .filter((c) => COLORS[c].houseCost && ownsFullSet(player, c) && built(c))
    .sort((a, b) => COLORS[a].houseCost! - COLORS[b].houseCost!);
  for (const color of withHouses) {
    const key = `houses:${color}`;
    const each = Math.floor(COLORS[color].houseCost! / 2);
    const total = setNames(color).reduce((sum, n) => sum + levelOf(game, n), 0);
    const on = wanted(key);
    // As few as cover it, or all of them.
    let sale = { count: total, changes: spreadHouses(now, color, -total) };
    for (let n = 1; on && n < total; n++) {
      const changes = spreadHouses(now, color, -n);
      if (raised + n * each < short || !planHouses(now, playerId, color, changes).ok) continue;
      sale = { count: n, changes };
      break;
    }
    options.push({ kind: "houses", key, color, changes: sale.changes, group: "Houses, sold back at half price", value: sale.count * each, on });
    if (!on) continue;
    raised += sale.count * each;
    const levels = { ...now.levels };
    for (const [name, n] of Object.entries(sale.changes)) levels[name] = (levels[name] ?? 0) + n;
    now = { ...now, levels };
    if (deep && sale.count === total) offer(free.filter((n) => colorOf(n) === color), `${COLORS[color].label}, once its houses are sold`);
  }

  // A big one picked later can make small ones picked earlier unnecessary.
  for (const o of [...options].reverse()) {
    if (o.kind !== "mortgage" || !o.on || use.includes(o.key) || raised - o.value < short) continue;
    o.on = false;
    raised -= o.value;
  }
  return { options, raised, short, covers: raised >= short };
}

/** Sells the houses, then mortgages the properties. All of it happens, or none. */
export function raise(game: GameState, playerId: string, properties: string[], houses: HouseSale[] = []): Outcome {
  let now = game;
  const txns: Txn[] = [];
  for (const { color, changes } of houses) {
    if (totalHouses(changes) >= 0) return no("Pick houses to sell.");
    const sold = changeHouses(now, playerId, color, changes);
    if (!sold.ok) return sold;
    now = sold.game;
    txns.push(...sold.txns);
  }
  for (const name of properties) {
    const done = mortgage(now, playerId, name);
    if (!done.ok) return done;
    now = done.game;
    txns.push(...done.txns);
  }
  return { ok: true, game: now, txns };
}

/** What a plan's chosen options come to, in the shape `raise` takes. */
export const chosen = ({ options }: RaisePlan) => ({
  properties: options.flatMap((o) => (o.on && o.kind === "mortgage" ? [o.name] : [])),
  houses: options.flatMap((o) => (o.on && o.kind === "houses" ? [{ color: o.color, changes: o.changes }] : [])),
});

// ===== Net worth =====
export type Worth = { cash: number; properties: number; buildings: number; total: number };

/**
 * Cash, properties at their price and buildings at what they cost. A mortgaged property counts for the
 * half that isn't borrowed, so buying, building and mortgaging don't move anyone up or down by themselves.
 */
export function worthOf(game: GameState, player: Player): Worth {
  const sum = (of: (name: string) => number) => player.properties.reduce((all, name) => all + of(name), 0);
  const properties = sum((n) => (getProperty(n)?.price ?? 0) - (isMortgaged(game, n) ? mortgageValue(n) : 0));
  const buildings = sum((n) => levelOf(game, n) * (getProperty(n)?.houseCost ?? 0));
  return { cash: player.cash, properties, buildings, total: player.cash + properties + buildings };
}

export type Standing = { player: Player; worth: Worth; /** Players with the same total share a rank. */ rank: number };

/** Everyone still in the game, richest first. */
export function standings(game: GameState): Standing[] {
  const all = game.players.filter((p) => !p.out).map((player) => ({ player, worth: worthOf(game, player) }));
  return all.map((s) => ({ ...s, rank: 1 + all.filter((o) => o.worth.total > s.worth.total).length })).sort((a, b) => a.rank - b.rank);
}

/** Ranks by player, to compare with later. */
export type Ranks = Record<string, number>;
export const ranksOf = (game: GameState): Ranks => Object.fromEntries(standings(game).map((s) => [s.player.id, s.rank]));

/** The ranks right now, and what they were before the last time they changed. The leaderboard's arrows show the difference. */
export type RankMove = { before: Ranks; now: Ranks };
export const NO_RANKS: RankMove = { before: {}, now: {} };

/** Gives back the same object while nobody has moved, so it's safe to call after every change. */
export function trackRanks(last: RankMove, game: GameState): RankMove {
  const now = ranksOf(game);
  const ids = Object.keys(now);
  const same = ids.length === Object.keys(last.now).length && ids.every((id) => now[id] === last.now[id]);
  return same ? last : { before: last.now, now };
}

/** Most valuable first. */
export const byValue = (names: string[]) => [...names].sort((a, b) => (getProperty(b)?.price ?? 0) - (getProperty(a)?.price ?? 0));

/** Pays in full or not at all, so a short player never creates money. */
export function payPlayer(game: GameState, fromId: string, toId: string, amount: number, note: string): Outcome {
  const from = playerById(game, fromId);
  const to = playerById(game, toId);
  if (!from || !to || fromId === toId) return no("Pick two different players.");
  if (from.out || to.out) return no(`${(from.out ? from : to).name} is out of the game.`);
  if (!Number.isInteger(amount) || amount <= 0) return no("There's nothing to pay.");
  if (from.cash < amount) {
    const most = mostTheyCanRaise(game, fromId);
    return no(
      most >= amount
        ? `${from.name} owes ${money(amount)} and has ${money(from.cash)}. They need to raise ${money(amount - from.cash)} more by selling houses or mortgaging.`
        : `${from.name} owes ${money(amount)} and can raise ${money(most)} at most, even after selling every house and mortgaging everything.`
    );
  }
  return {
    ok: true,
    game: withCash(withCash(game, fromId, -amount), toId, amount),
    txns: [txn({ kind: "transfer", fromId, toId, amount, note })],
  };
}

/**
 * Out of the game, owing another player, the bank or the center pot. Follows the official rules:
 * - houses and hotels go back to the bank at half price, and that cash goes to the creditor;
 * - the creditor gets all cash and every property, and mortgaged ones stay mortgaged. What they owe the
 *   bank on those is settled right after, in table.ts;
 * - owing the bank or the pot, the cash goes there and every property returns to the bank, free of its mortgage.
 */
export function goBankrupt(game: GameState, playerId: string, creditorId: string, debt: number): Outcome {
  const player = playerById(game, playerId);
  const creditor = playerById(game, creditorId);
  const toBank = creditorId === BANK || creditorId === CENTER;
  if (!player || (!creditor && !toBank) || playerId === creditorId) return no("Pick two different players.");
  if (player.out || creditor?.out) return no(`${player.out ? player.name : creditor?.name} is out of the game.`);
  const most = mostTheyCanRaise(game, playerId);
  if (most >= debt) return no(`${player.name} can still raise ${money(most)}, which covers ${money(debt)}.`);

  const handedOver = player.cash + player.properties.reduce((sum, n) => sum + levelOf(game, n) * houseRefund(n), 0);
  const event = txn({
    kind: "bankrupt",
    playerId,
    toId: creditorId,
    amount: handedOver,
    properties: [...player.properties],
    note: player.name,
  });
  return { ok: true, game: replayBankrupt(game, event), txns: [event] };
}

/** Applies a bankrupt entry. Undo and redo rebuild the game from history, so they use it too. */
export function replayBankrupt(game: GameState, t: Txn): GameState {
  const passed = t.properties ?? [];
  const levels = { ...game.levels };
  for (const name of passed) levels[name] = 0;
  const mortgages = { ...game.mortgages };
  if (t.toId === BANK || t.toId === CENTER) for (const name of passed) delete mortgages[name];
  return {
    ...game,
    levels,
    mortgages,
    players: game.players.map((p) => {
      if (p.id === t.playerId) return { ...p, cash: 0, properties: [], out: true, jail: undefined };
      if (p.id === t.toId)
        return {
          ...p,
          cash: Math.max(0, p.cash + (t.amount ?? 0) - (t.interest ?? 0)),
          properties: [...p.properties, ...passed.filter((n) => !p.properties.includes(n))],
        };
      return p;
    }),
  };
}
