import assert from "node:assert/strict";
import { test } from "node:test";
import { chosen, planHouses, raisePlan, spreadHouses, type GameState, type Txn } from "../src/game/rules.ts";
import { act, answerBank, buildingsText, claimCenter, historyFor, knockOut, newMoney, openBank, payCenter, parseAction, replayTakeovers, takeoverCost, viewFor, type PhoneAction, type Table, type Takeover } from "../src/game/table.ts";

const start = (): Table => ({
  requests: [],
  bank: [],
  pot: 0,
  game: {
    players: [
      { id: "ana", name: "Ana", cash: 500, properties: ["Boardwalk", "Water Works", "Short Line"] },
      { id: "ben", name: "Ben", cash: 60, properties: ["Baltic Avenue"] },
      { id: "cal", name: "Cal", cash: 900, properties: [] },
    ],
    levels: {},
    mortgages: { "Short Line": true },
    evenBuildEnforced: true,
  },
});
const run = (t: Table, who: string, a: PhoneAction) => {
  const o = act(t, who, a);
  assert.ok(o.ok, o.ok ? "" : o.reason);
  return o;
};
const refused = (t: Table, who: string, a: PhoneAction) => {
  const o = act(t, who, a);
  assert.equal(o.ok, false);
  return o.ok ? "" : o.reason;
};
const total = (g: GameState) => g.players.reduce((s, p) => s + p.cash, 0);

test("asking for rent, then paying it", () => {
  const asked = run(start(), "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  assert.equal(asked.requests[0].amount, 50);
  assert.equal(asked.game.players[1].cash, 60, "asking moves no money");
  const paid = run(asked, "ben", { do: "pay", requestId: asked.requests[0].id });
  assert.deepEqual(paid.table.game.players.map((p) => p.cash), [550, 10, 900]);
  assert.equal(paid.table.requests.length, 0);
  assert.equal(paid.notes[0].playerId, "ana");
  assert.match(refused(paid.table, "ben", { do: "pay", requestId: asked.requests[0].id }), /already settled/);
});

test("only the player who owes can answer, and only the owner can cancel", () => {
  const t = run(start(), "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const requestId = t.requests[0].id;
  for (const who of ["ana", "cal"]) for (const action of ["pay", "refuse", "bust"] as const) refused(t, who, { do: action, requestId });
  for (const who of ["ben", "cal"]) refused(t, who, { do: "cancel", requestId });
  assert.equal(run(t, "ana", { do: "cancel", requestId }).table.requests.length, 0);
});

test("rent that isn't owed is refused", () => {
  const t = start();
  assert.match(refused(t, "ben", { do: "rent", payerId: "ana", property: "Boardwalk" }), /your own/);
  assert.match(refused(t, "ana", { do: "rent", payerId: "ana", property: "Boardwalk" }), /another player/);
  assert.match(refused(t, "ana", { do: "rent", payerId: "ben", property: "Short Line" }), /mortgaged/);
  const once = run(t, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  assert.match(refused(once, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }), /already asked/);
});

test("a utility needs a real dice roll", () => {
  for (const dice of [undefined, 1, 13, 6.5, NaN, 1e9]) refused(start(), "ana", { do: "rent", payerId: "ben", property: "Water Works", dice });
  assert.equal(run(start(), "ana", { do: "rent", payerId: "ben", property: "Water Works", dice: 9 }).table.requests[0].amount, 36);
});

test("a short player can't pay, raises cash, then can", () => {
  let t = start();
  t.game.players[1].cash = 30;
  t = run(t, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const requestId = t.requests[0].id;
  assert.match(refused(t, "ben", { do: "pay", requestId }), /raise \$20 more/);
  assert.match(refused(t, "ben", { do: "bust", requestId }), /can still raise/);
  t = run(t, "ben", { do: "mortgage", property: "Baltic Avenue" }).table;
  t = run(t, "ben", { do: "pay", requestId }).table;
  assert.deepEqual(t.game.players.map((p) => p.cash), [550, 10, 900]);
});

test("a player who can't cover it goes out, and their requests go with them", () => {
  let t = start();
  t.game.players[1].cash = 10;
  t = run(t, "ben", { do: "rent", payerId: "cal", property: "Baltic Avenue" }).table;
  t = run(t, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const before = total(t.game);
  t = run(t, "ben", { do: "bust", requestId: t.requests[1].id }).table;
  assert.equal(t.requests.length, 0);
  assert.equal(t.game.players[1].out, true);
  assert.ok(t.game.players[0].properties.includes("Baltic Avenue"));
  assert.equal(total(t.game), before);
  assert.match(refused(t, "ben", { do: "mortgage", property: "Baltic Avenue" }), /out of the game/);
  assert.match(refused(t, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }), /out of the game/);
});

test("amounts and identities a phone makes up are ignored", () => {
  assert.deepEqual(parseAction({ do: "rent", payerId: "ben", property: "Boardwalk", amount: 9999, ownerId: "cal" }), { do: "rent", payerId: "ben", property: "Boardwalk" });
  for (const bad of [null, 1, "pay", [], {}, { do: "give" }, { do: "give", amount: "5", to: "center" }, { do: "give", amount: 5, to: "ben" }, { do: "give", amount: 5, to: [3] }, { do: "give", amount: 5, to: Array(21).fill("ben") }, { do: "pay" }, { do: "mortgage", property: 3 }, { do: "build", property: "Boardwalk" }, { do: "sell", property: "Boardwalk" }, { do: "houses", color: "constructor", changes: {} }, { do: "houses", color: "brown", changes: { "Baltic Avenue": "2" } }, { do: "houses", color: "brown", count: 2 }, { do: "mortgage", property: "x".repeat(200) }, { do: "rent", payerId: "a", property: "b", dice: "7" }])
    assert.equal(parseAction(bad), null);
});

test("a phone sees everyone's money and properties, but only its own requests", () => {
  const t = run(start(), "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const cal = viewFor(t, "cal")!;
  assert.deepEqual(cal.others, [t.game.players[0], t.game.players[1]]);
  assert.deepEqual([cal.owe, cal.asked, cal.bank, cal.history], [[], [], [], []]);
  assert.equal(viewFor(t, "ben")!.owe.length, 1);
  assert.equal(viewFor(t, "nobody"), null);
});

test("lifting a mortgage from a phone waits for the banker", () => {
  const asked = run(start(), "ana", { do: "unmortgage", property: "Short Line" });
  const [lift] = asked.table.bank;
  assert.deepEqual([asked.table.game, asked.txns.length], [start().game, 0], "asking changes nothing");
  assert.equal(viewFor(asked.table, "ana")!.bank.length, 1);
  assert.equal(viewFor(asked.table, "ben")!.bank.length, 0);
  assert.match(refused(asked.table, "ana", { do: "unmortgage", property: "Short Line" }), /already asked/);
  refused(asked.table, "ben", { do: "cancel", requestId: lift.id });
  assert.equal(run(asked.table, "ana", { do: "cancel", requestId: lift.id }).table.bank.length, 0);

  const yes = answerBank(asked.table, lift.id, true);
  assert.ok(yes.ok);
  assert.deepEqual([yes.table.game.players[0].cash, yes.table.game.mortgages["Short Line"], yes.table.bank.length], [390, false, 0]);
  assert.equal(answerBank(yes.table, lift.id, true).ok, false, "only once");

  const declined = answerBank(asked.table, lift.id, false);
  assert.ok(declined.ok);
  assert.deepEqual([declined.table.game, declined.table.bank.length, declined.notes[0].playerId], [start().game, 0, "ana"]);
});

test("a request to lift a mortgage can't be approved without the cash, and goes when the property does", () => {
  const { table } = run(start(), "ana", { do: "unmortgage", property: "Short Line" });
  const poor = { ...table, game: { ...table.game, players: table.game.players.map((p) => ({ ...p, cash: 5 })) } };
  assert.equal(answerBank(poor, table.bank[0].id, true).ok, false);
  assert.equal(openBank({ ...table, game: { ...table.game, mortgages: {} } }).length, 0);
  const sold = { ...table, game: { ...table.game, players: table.game.players.map((p) => ({ ...p, properties: [] })) } };
  assert.equal(openBank(sold).length, 0);
});

test("a player's history has only their own money, told from their side", () => {
  const t = (more: Partial<Txn> & Pick<Txn, "kind">): Txn => ({ id: crypto.randomUUID(), ts: 1, ...more });
  const { players } = start().game;
  const history = [
    t({ kind: "transfer", fromId: "ben", toId: "ana", amount: 50, note: "Rent for Boardwalk" }),
    t({ kind: "mortgage", playerId: "ben", propertyName: "Baltic Avenue", amount: 30 }),
    t({ kind: "transfer", fromId: "BANK", toId: "ben", amount: 30, note: "Mortgage Baltic Avenue" }),
    t({ kind: "add", playerId: "ben", amount: 200, note: "Pass GO" }),
    t({ kind: "subtract", playerId: "ben", amount: 20, note: "-20" }),
    t({ kind: "transfer", fromId: "ana", toId: "ben", amount: 0, note: "Trade: Boardwalk ⇄ no properties" }),
  ];
  const of = (id: string) => historyFor(history, players, id).map((l) => [l.text, l.amount]);
  assert.deepEqual(of("ben"), [
    ["Rent for Boardwalk to Ana", -50],
    ["Mortgage Baltic Avenue", 30],
    ["Pass GO", 200],
    ["To the bank", -20],
    ["Trade with Ana: Boardwalk ⇄ no properties", 0],
  ]);
  assert.deepEqual(of("ana"), [["Rent for Boardwalk from Ben", 50], ["Trade with Ben: Boardwalk ⇄ no properties", 0]]);
  assert.deepEqual(of("cal"), []);
});

test("houses are bought and sold through the banker, spread evenly", () => {
  const t = start();
  t.game.players[1] = { ...t.game.players[1], cash: 300, properties: ["Oriental Avenue", "Vermont Avenue", "Connecticut Avenue"] };
  const blue = (count: number, now = t): PhoneAction => ({ do: "houses", color: "light-blue", changes: spreadHouses(now.game, "light-blue", count) });
  const levels = (table: Table) => ["Oriental Avenue", "Vermont Avenue", "Connecticut Avenue"].map((n) => table.game.levels[n] ?? 0);
  const answer = (table: Table, yes: boolean) => {
    const o = answerBank(table, table.bank[0].id, yes);
    assert.ok(o.ok, o.ok ? "" : o.reason);
    return o;
  };

  const asked = run(t, "ben", blue(4)).table;
  assert.deepEqual([asked.game, asked.bank.length], [t.game, 1], "asking changes nothing");
  assert.match(refused(asked, "ben", blue(1)), /already asked/);
  refused(asked, "ana", { do: "cancel", requestId: asked.bank[0].id });
  assert.deepEqual(answer(asked, false).table.game, t.game);

  const built = answer(asked, true);
  assert.deepEqual([levels(built.table), built.table.game.players[1].cash, built.table.bank.length], [[1, 1, 2], 100, 0]);
  assert.match(built.notes[0].text, /bought 4 Light Blue houses for \$200/);

  const sold = answer(run(built.table, "ben", blue(-3, built.table)).table, true);
  assert.deepEqual([levels(sold.table), sold.table.game.players[1].cash], [[0, 0, 1], 175]);
});

test("house requests that can't work are refused", () => {
  const t = start();
  t.game.players[1] = { ...t.game.players[1], cash: 100, properties: ["Mediterranean Avenue", "Baltic Avenue"] };
  const brown = (count: number): PhoneAction => ({ do: "houses", color: "brown", changes: { "Mediterranean Avenue": Math.trunc(count / 2), "Baltic Avenue": count - Math.trunc(count / 2) } });
  for (const count of [0, 1.5, NaN, Infinity, -Infinity, 1e9]) refused(t, "ben", brown(count));
  assert.match(refused(t, "ben", brown(3)), /costs \$150 and Ben has \$100/);
  assert.match(refused(t, "ben", brown(-1)), /aren't that many/);
  assert.match(refused(t, "ana", { do: "houses", color: "dark-blue", changes: { Boardwalk: 1 } }), /full Dark Blue set/);
  refused(t, "ana", { do: "houses", color: "railroad", changes: { "Short Line": 1 } });
  assert.match(refused({ ...t, game: { ...t.game, levels: { "Mediterranean Avenue": 5, "Baltic Avenue": 4 } } }, "ben", brown(2)), /already has a hotel/);
  assert.match(refused({ ...t, game: { ...t.game, mortgages: { "Baltic Avenue": true } } }, "ben", brown(1)), /Unmortgage/);

  // Money spent while the request waits: the banker can't approve it. The set traded away: it's gone.
  const { table } = run(t, "ben", brown(2));
  const change = (more: object): Table => ({ ...table, game: { ...table.game, players: table.game.players.map((p) => (p.id === "ben" ? { ...p, ...more } : p)) } });
  assert.equal(answerBank(change({ cash: 60 }), table.bank[0].id, true).ok, false);
  assert.equal(openBank(change({ properties: ["Baltic Avenue"] })).length, 0);
});

test("requests call a hotel a hotel", () => {
  const { game } = start();
  const names = ["Oriental Avenue", "Vermont Avenue", "Connecticut Avenue"];
  const text = (levels: number[], changes: number[]) =>
    buildingsText({ ...game, levels: Object.fromEntries(names.map((n, i) => [n, levels[i]])) }, "light-blue", Object.fromEntries(names.map((n, i) => [n, changes[i]])));
  assert.equal(text([4, 4, 4], [1, 1, 1]), "3 Light Blue hotels");
  assert.equal(text([4, 4, 4], [0, 0, 1]), "1 Light Blue hotel");
  assert.equal(text([3, 3, 4], [1, 1, 1]), "2 Light Blue houses and 1 hotel");
  assert.equal(text([3, 3, 3], [2, 2, 2]), "3 Light Blue houses and 3 hotels");
  assert.equal(text([5, 5, 5], [0, 0, -1]), "1 Light Blue hotel");
  assert.equal(text([5, 4, 4], [-2, -1, -1]), "3 Light Blue houses and 1 hotel");

  const t = start();
  t.game.players[1] = { ...t.game.players[1], cash: 300, properties: names };
  t.game.levels = Object.fromEntries(names.map((n) => [n, 4]));
  const asked = run(t, "ben", { do: "houses", color: "light-blue", changes: spreadHouses(t.game, "light-blue", 3) }).table;
  const built = answerBank(asked, asked.bank[0].id, true);
  assert.ok(built.ok);
  assert.equal(built.notes[0].text, "You bought 3 Light Blue hotels for $150.");
});

test("the phone's house preview works without crypto.randomUUID, and matches what the bank does", () => {
  const t = start();
  t.game.players[0] = { ...t.game.players[0], cash: 3000, properties: ["Park Place", "Boardwalk"] };
  const asked = run(t, "ana", { do: "houses", color: "dark-blue", changes: spreadHouses(t.game, "dark-blue", 3) }).table;
  const done = answerBank(asked, asked.bank[0].id, true);
  assert.ok(done.ok);
  const real = crypto.randomUUID;
  // Phones on a plain http page don't have it.
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true, writable: true });
  try {
    const plan = planHouses(t.game, "ana", "dark-blue", spreadHouses(t.game, "dark-blue", 3));
    assert.ok(plan.ok);
    assert.deepEqual(plan.levels, done.table.game.levels);
  } finally {
    Object.defineProperty(crypto, "randomUUID", { value: real, configurable: true, writable: true });
  }
});

test("the banker's even-build switch decides whether houses can go anywhere", () => {
  const t = start();
  t.game.players[0] = { ...t.game.players[0], cash: 3000, properties: ["Park Place", "Boardwalk"] };
  const put = (changes: Record<string, number>): PhoneAction => ({ do: "houses", color: "dark-blue", changes });
  const withEven = (table: Table, on: boolean): Table => ({ ...table, game: { ...table.game, evenBuildEnforced: on } });
  const off = withEven(t, false);

  assert.match(refused(t, "ana", put({ Boardwalk: 2 })), /Even building is on/);
  run(t, "ana", put({ Boardwalk: 2, "Park Place": 1 }));

  const asked = run(off, "ana", put({ Boardwalk: 3 })).table;
  const switchedOn = answerBank(withEven(asked, true), asked.bank[0].id, true);
  assert.match(switchedOn.ok ? "" : switchedOn.reason, /Even building is on/, "the switch counts when the banker answers too");
  const done = answerBank(asked, asked.bank[0].id, true);
  assert.ok(done.ok);
  assert.deepEqual([done.table.game.levels, done.table.game.players[0].cash], [{ Boardwalk: 3 }, 2400]);

  assert.match(refused(done.table, "ana", put({ Boardwalk: -1, "Park Place": 1 })), /not both/);
  assert.match(refused(done.table, "ana", put({ Boardwalk: 3 })), /only take 2 more/);
  assert.match(refused(done.table, "ana", put({ "Park Place": -1 })), /aren't that many/);
  refused(done.table, "ana", put({ "Baltic Avenue": 1 }));
  // Uneven from before the switch went on: selling has to start from the top.
  const lopsided = run(done.table, "ana", put({ "Park Place": 1 })).table;
  const uneven = answerBank(lopsided, lopsided.bank[0].id, true);
  assert.ok(uneven.ok);
  assert.match(refused(withEven(uneven.table, true), "ana", put({ "Park Place": -1 })), /sold evenly/);
  run(withEven(uneven.table, true), "ana", put({ Boardwalk: -1 }));
});

test("a player can pay the center pot or several players at once", () => {
  const center = run(start(), "ana", { do: "give", amount: 100, to: "center" });
  assert.deepEqual([center.table.game.players[0].cash, center.table.pot, center.news], [400, 100, "Ana paid $100 into the center pot."]);
  const both = run(center.table, "ana", { do: "give", amount: 50, to: ["ben", "cal", "ben"] });
  assert.deepEqual(both.table.game.players.map((p) => p.cash), [300, 110, 950], "each player once");
  assert.deepEqual([both.txns.length, both.news], [2, "Ana paid Ben and Cal $50 each."]);
  assert.equal(total(both.table.game) + both.table.pot, total(start().game));

  const won = claimCenter(both.table, "ben");
  assert.ok(won.ok);
  assert.deepEqual([won.table.game.players[1].cash, won.table.pot], [210, 0]);
  assert.equal(claimCenter(won.table, "ben").ok, false);
});

test("payments that can't work are refused whole", () => {
  for (const amount of [0, -50, 1.5, NaN, Infinity, 501]) {
    refused(start(), "ana", { do: "give", amount, to: "center" });
    refused(start(), "ana", { do: "give", amount, to: ["cal"] });
  }
  assert.match(refused(start(), "ana", { do: "give", amount: 300, to: ["ben", "cal"] }), /\$600 and you have \$500/);
  for (const to of [[], ["ana"], ["nobody"], ["BANK"], ["cal", "nobody"]]) refused(start(), "ana", { do: "give", amount: 5, to });
  const t = start();
  t.game.players[2].out = true;
  assert.match(refused(t, "ana", { do: "give", amount: 5, to: ["cal"] }), /out of the game/);
  assert.equal(payCenter(start(), "ben", 61).ok, false);
});

test("money chips show only what's new, one per source", () => {
  const { players } = start().game;
  const t = (id: string, more: Partial<Txn> & Pick<Txn, "kind">): Txn => ({ id, ts: 1, ...more });
  const old = [t("1", { kind: "add", playerId: "ben", amount: 5 })];
  const seen = new Set(historyFor(old, players, "ben").map((l) => l.id));
  const chips = (txns: Txn[]) => newMoney(seen, historyFor([...txns, ...old], players, "ben")).map((c) => `${c.amount} ${c.brief}`);
  assert.deepEqual(chips([]), []);
  assert.deepEqual(
    chips([
      t("7", { kind: "transfer", fromId: "ben", toId: "CENTER", amount: 20 }),
      t("6", { kind: "transfer", fromId: "ben", toId: "BANK", amount: 50 }),
      t("5", { kind: "build", playerId: "ben" }),
      t("4", { kind: "transfer", fromId: "ben", toId: "BANK", amount: 50 }),
      t("3", { kind: "add", playerId: "ben", amount: 200, note: "Pass GO" }),
      t("2", { kind: "transfer", fromId: "ana", toId: "ben", amount: 70, note: "Rent for Boardwalk" }),
    ]),
    ["-20 to the center", "-100 to the bank", "200 for passing GO", "70 from Ana"]
  );
  assert.deepEqual(newMoney(new Set(["1", "2"]), historyFor(old, players, "ben")), [], "undo shows nothing");
});

test("owing the bank or the pot more than they could raise takes a player out", () => {
  const t = start();
  const ben = t.game.players[1];
  ben.cash = 60;
  ben.properties = ["Baltic Avenue", "Mediterranean Avenue"];
  t.game.levels = { "Baltic Avenue": 1 };
  t.game.mortgages = { "Mediterranean Avenue": true };
  t.requests = [{ id: "r", ownerId: "ana", payerId: "ben", property: "Boardwalk", amount: 50 }];
  assert.equal(knockOut(t, "ben", "BANK", 115).ok, false, "60 cash + 25 house + 30 mortgage covers it");
  for (const to of ["BANK", "CENTER"] as const) {
    const out = knockOut(t, "ben", to, 116);
    assert.ok(out.ok);
    const { game, pot, requests } = out.table;
    const after = game.players[1];
    assert.deepEqual([after.cash, after.properties, after.out], [0, [], true]);
    assert.equal(pot, to === "CENTER" ? 85 : 0);
    assert.equal(game.levels["Baltic Avenue"], 0);
    assert.equal(game.mortgages["Mediterranean Avenue"], undefined, "for sale without its mortgage");
    assert.deepEqual([game.players[0], game.players[2], requests], [t.game.players[0], t.game.players[2], []]);
    assert.match(historyFor(out.txns, game.players, "ben")[0].text, to === "CENTER" ? /to the center/ : /to the bank/);
  }
});

const jail = (t: Table, how: "in" | "pay" | "doubles" | "missed" | "card") => run(t, "ana", { do: "jail", how });
const ana = (t: Table) => t.game.players[0];

test("jail: pay before rolling on the first two turns, then the third roll decides", () => {
  assert.match(refused(start(), "ana", { do: "jail", how: "pay" }), /not in jail/);
  const inside = jail(start(), "in").table;
  assert.equal(ana(inside).jail, 0);
  assert.match(refused(inside, "ana", { do: "jail", how: "in" }), /already/);

  const paid = jail(inside, "pay");
  assert.deepEqual([ana(paid.table).cash, ana(paid.table).jail, paid.table.pot], [450, undefined, 50]);
  assert.match(paid.notes[0].text, /roll and move/);
  for (const how of ["doubles", "card"] as const) {
    const out = jail(inside, how).table;
    assert.deepEqual([ana(out).cash, ana(out).jail], [500, undefined], "free");
  }

  const second = jail(inside, "missed").table;
  assert.deepEqual([ana(second).cash, ana(second).jail], [500, 1]);
  assert.equal(ana(jail(second, "pay").table).jail, undefined);
  const third = jail(second, "missed").table;
  assert.match(refused(third, "ana", { do: "jail", how: "pay" }), /roll first/);
  const forced = jail(third, "missed");
  assert.deepEqual([ana(forced.table).cash, ana(forced.table).jail], [450, undefined]);
  assert.match(forced.notes[0].text, /Move what you just rolled/);

  ana(third).cash = 20;
  assert.match(refused(third, "ana", { do: "jail", how: "missed" }), /doesn't cover/);
  assert.equal(ana(third).jail, 2, "still in until they've raised it");
});

test("a player in jail still collects rent", () => {
  const t = run(jail(start(), "in").table, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  assert.equal(t.requests.length, 1);
});

test("one tap mortgages the plan and pays the rent", () => {
  let t = start();
  t.game.players[1] = { ...t.game.players[1], cash: 10, properties: ["Baltic Avenue", "Reading Railroad"] };
  t = run(t, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const pay = t.requests[0].id;
  const plan = raisePlan(t.game, "ben", 50);
  const done = run(t, "ben", { do: "raise", ...chosen(plan), pay });
  assert.deepEqual([done.table.game.players[1].cash, done.table.requests.length], [60, 0], "10 + 100 - 50");
  assert.equal(done.txns.length, 3);
  // Not enough: the mortgage still goes through and the rent stays open.
  const part = run(t, "ben", { do: "raise", properties: ["Baltic Avenue"], houses: [], pay });
  assert.deepEqual([part.table.game.players[1].cash, part.table.requests.length], [40, 1]);
  refused(t, "ben", { do: "raise", properties: ["Boardwalk"], houses: [] });
  refused(t, "ben", { do: "raise", properties: [], houses: [] });
  refused(t, "ben", { do: "raise", properties: ["Baltic Avenue", "Baltic Avenue"], houses: [] });
});

test("houses in a plan wait for the banker, and nothing is paid early", () => {
  let t = start();
  t.game.players[1] = { ...t.game.players[1], cash: 0, properties: ["Baltic Avenue", "Mediterranean Avenue"] };
  t.game.levels = { "Baltic Avenue": 2, "Mediterranean Avenue": 1 };
  t = run(t, "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const asked = run(t, "ben", { do: "raise", ...chosen(raisePlan(t.game, "ben", 50)), pay: t.requests[0].id }).table;
  assert.deepEqual([asked.game, asked.bank.length, asked.requests.length], [t.game, 1, 1]);
  const sold = answerBank(asked, asked.bank[0].id, true);
  assert.ok(sold.ok);
  assert.equal(sold.table.game.players[1].cash, 50);
  refused(t, "ben", { do: "raise", properties: [], houses: [{ color: "brown", changes: { "Baltic Avenue": 1 } }] });
});

const takenOver = () => {
  const t = start();
  t.game.players[1] = { ...t.game.players[1], cash: 10, properties: ["Baltic Avenue", "Reading Railroad", "Park Place"] };
  t.game.mortgages = { "Reading Railroad": true, "Park Place": true, "Baltic Avenue": true };
  const out = knockOut(t, "ben", "ana", 1000);
  assert.ok(out.ok);
  return out.table;
};

test("taking over mortgaged properties: lift them now, or pay 10% and lift them later for another 10%", () => {
  const t = takenOver();
  assert.equal(ana(t).cash, 510, "nothing is taken until they choose");
  const [offer] = viewFor(t, "ana")!.takeovers;
  assert.deepEqual([offer.from, offer.properties], ["Ben", ["Baltic Avenue", "Reading Railroad", "Park Place"]]);
  assert.deepEqual(viewFor(t, "cal")!.takeovers, []);
  assert.deepEqual(takeoverCost(offer, ["Reading Railroad"]), { principal: 100, interest: 3 + 10 + 18 });
  refused(t, "ana", { do: "takeover", id: offer.id, lift: ["Boardwalk"] });
  refused(t, "cal", { do: "takeover", id: offer.id, lift: [] });

  const done = run(t, "ana", { do: "takeover", id: offer.id, lift: ["Reading Railroad", "Reading Railroad"] }).table;
  assert.equal(ana(done).cash, 510 - 131);
  assert.deepEqual([done.game.mortgages["Reading Railroad"], done.game.mortgages["Park Place"]], [false, true]);
  assert.match(refused(done, "ana", { do: "takeover", id: offer.id, lift: [] }), /already settled/);

  // Later, lifting the one that was kept costs the full 10% again.
  const asked = run(done, "ana", { do: "unmortgage", property: "Baltic Avenue" }).table;
  const lifted = answerBank(asked, asked.bank[0].id, true);
  assert.ok(lifted.ok);
  assert.equal(ana(lifted.table).cash, 379 - 33);
});

test("undoing the 10% opens the takeover again, and redoing it settles it", () => {
  const before = start();
  before.game.players[1] = { ...before.game.players[1], cash: 10, properties: ["Baltic Avenue", "Reading Railroad"] };
  before.game.mortgages = { "Reading Railroad": true, "Baltic Avenue": true };
  const out = knockOut(before, "ben", "ana", 1000);
  assert.ok(out.ok);
  const done = run(out.table, "ana", { do: "takeover", id: out.table.takeovers![0].id, lift: ["Reading Railroad"] });
  const replay = (txns: Txn[], game = done.table.game) => txns.reduce((open, t) => replayTakeovers(open, { ...game, mortgages: before.game.mortgages }, t), [] as Takeover[]);
  assert.deepEqual(replay(out.txns), out.table.takeovers, "undone");
  assert.deepEqual(replay([...out.txns, ...done.txns]), [], "redone");
  // Someone with no cash settles for $0, and that has to stick too.
  const broke = structuredClone(out.table);
  broke.game.players[0] = { ...ana(broke), cash: 0, properties: ["Baltic Avenue", "Reading Railroad"] };
  const free = run(broke, "ana", { do: "takeover", id: broke.takeovers![0].id, lift: [] });
  assert.deepEqual(replay([...out.txns, ...free.txns]), []);
  // Older games paid the 10% as part of the bankruptcy.
  assert.deepEqual(replay([{ ...out.txns[0], interest: 13 }]), []);
});

test("the 10% never takes anyone below zero, but someone who can raise it has to", () => {
  const t = takenOver();
  const { id } = t.takeovers![0];
  ana(t).cash = 5;
  assert.match(refused(t, "ana", { do: "takeover", id, lift: [] }), /\$31 and Ana has \$5/);
  ana(t).properties = ana(t).properties.filter((n) => t.game.mortgages[n]);
  assert.equal(ana(run(t, "ana", { do: "takeover", id, lift: [] }).table).cash, 0);
  // Traded away before settling: nothing left to decide.
  ana(t).properties = [];
  assert.deepEqual(viewFor(t, "ana")!.takeovers, []);
});

test("made-up plans, jail moves and takeovers are ignored", () => {
  for (const bad of [
    { do: "raise", properties: "x", houses: [] },
    { do: "raise", properties: [], houses: [null] },
    { do: "raise", properties: [], houses: [{ color: "pink", changes: {} }] },
    { do: "raise", properties: Array(29).fill("Boardwalk"), houses: [] },
    { do: "jail", how: "escape" },
    { do: "jail" },
    { do: "takeover", id: "x", lift: "all" },
    { do: "takeover", lift: [] },
  ])
    assert.equal(parseAction(bad), null);
  assert.deepEqual(parseAction({ do: "raise", properties: ["Boardwalk"], houses: [{ color: "brown", changes: { "Baltic Avenue": -1 }, x: 1 }], pay: "r" }), {
    do: "raise", properties: ["Boardwalk"], houses: [{ color: "brown", changes: { "Baltic Avenue": -1 } }], pay: "r",
  });
});

test("the jail rent rule stops rent for a player in jail, and only then", () => {
  const ask: PhoneAction = { do: "rent", payerId: "ben", property: "Boardwalk" };
  const jailed = run(start(), "ana", { do: "jail", how: "in" }).table;
  assert.equal(run(jailed, "ana", ask).table.requests[0].amount, 50, "older saves keep the official rule");
  const strict = (t: Table): Table => ({ ...t, game: { ...t.game, jailRent: false } });
  assert.match(refused(strict(jailed), "ana", ask), /in jail/);
  run(strict(start()), "ana", ask);
  const out = run(strict(jailed), "ana", { do: "jail", how: "card" }).table;
  run(out, "ana", ask);
  // Rent they asked for before going to jail is still owed.
  const owed = run(run(strict(start()), "ana", ask).table, "ana", { do: "jail", how: "in" }).table;
  assert.equal(run(owed, "ben", { do: "pay", requestId: owed.requests[0].id }).table.game.players[0].cash, 550);
  // Someone in jail still pays rent to others.
  run(strict(jailed), "ben", { do: "rent", payerId: "ana", property: "Baltic Avenue" });
  assert.equal(viewFor(strict(jailed), "ben")!.jailRent, false);
});
