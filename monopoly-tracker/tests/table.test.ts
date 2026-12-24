import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameState, Txn } from "../src/game/rules.ts";
import { act, answerLift, historyFor, openLifts, parseAction, viewFor, type PhoneAction, type Table } from "../src/game/table.ts";

const start = (): Table => ({
  requests: [],
  lifts: [],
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
  for (const bad of [null, 1, "pay", [], {}, { do: "give" }, { do: "pay" }, { do: "build", property: 3 }, { do: "buildSet", color: "constructor" }, { do: "build", property: "x".repeat(200) }, { do: "rent", payerId: "a", property: "b", dice: "7" }])
    assert.equal(parseAction(bad), null);
});

test("a phone sees its own numbers and only names for everyone else", () => {
  const t = run(start(), "ana", { do: "rent", payerId: "ben", property: "Boardwalk" }).table;
  const cal = viewFor(t, "cal")!;
  assert.deepEqual(cal.others, [{ id: "ana", name: "Ana", out: false }, { id: "ben", name: "Ben", out: false }]);
  assert.deepEqual([cal.owe, cal.asked, cal.mortgages], [[], [], {}]);
  assert.equal(viewFor(t, "ben")!.owe.length, 1);
  assert.equal(viewFor(t, "nobody"), null);
});

test("lifting a mortgage from a phone waits for the banker", () => {
  const asked = run(start(), "ana", { do: "unmortgage", property: "Short Line" });
  const [lift] = asked.table.lifts;
  assert.deepEqual([asked.table.game, asked.txns.length], [start().game, 0], "asking changes nothing");
  assert.equal(viewFor(asked.table, "ana")!.lifts.length, 1);
  assert.equal(viewFor(asked.table, "ben")!.lifts.length, 0);
  assert.match(refused(asked.table, "ana", { do: "unmortgage", property: "Short Line" }), /already asked/);
  refused(asked.table, "ben", { do: "cancel", requestId: lift.id });
  assert.equal(run(asked.table, "ana", { do: "cancel", requestId: lift.id }).table.lifts.length, 0);

  const yes = answerLift(asked.table, lift.id, true);
  assert.ok(yes.ok);
  assert.deepEqual([yes.table.game.players[0].cash, yes.table.game.mortgages["Short Line"], yes.table.lifts.length], [390, false, 0]);
  assert.equal(answerLift(yes.table, lift.id, true).ok, false, "only once");

  const declined = answerLift(asked.table, lift.id, false);
  assert.ok(declined.ok);
  assert.deepEqual([declined.table.game, declined.table.lifts.length, declined.notes[0].playerId], [start().game, 0, "ana"]);
});

test("a request to lift a mortgage can't be approved without the cash, and goes when the property does", () => {
  const { table } = run(start(), "ana", { do: "unmortgage", property: "Short Line" });
  const poor = { ...table, game: { ...table.game, players: table.game.players.map((p) => ({ ...p, cash: 5 })) } };
  assert.equal(answerLift(poor, table.lifts[0].id, true).ok, false);
  assert.equal(openLifts({ ...table, game: { ...table.game, mortgages: {} } }).length, 0);
  const sold = { ...table, game: { ...table.game, players: table.game.players.map((p) => ({ ...p, properties: [] })) } };
  assert.equal(openLifts(sold).length, 0);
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
