import assert from "node:assert/strict";
import { test } from "node:test";
import * as r from "../src/game/rules.ts";

const player = (id: string, cash: number, properties: string[] = []): r.Player => ({ id, name: id, cash, properties });
const game = (players: r.Player[], more: Partial<r.GameState> = {}): r.GameState => ({ players, levels: {}, mortgages: {}, evenBuildEnforced: true, ...more });
const ok = (o: r.Outcome) => {
  assert.ok(o.ok, o.ok ? "" : o.reason);
  return o;
};
const refused = (o: r.Outcome) => {
  assert.equal(o.ok, false);
  return o.ok ? "" : o.reason;
};
const cash = (g: r.GameState, id: string) => r.playerById(g, id)!.cash;

const BROWNS = ["Mediterranean Avenue", "Baltic Avenue"];
const BLUES = ["Park Place", "Boardwalk"];

test("rent follows the board: site, full set, houses, hotel, railroads, utilities, mortgaged", () => {
  assert.equal(r.rentFor(game([player("a", 0, ["Boardwalk"])]), "Boardwalk"), 50);
  assert.equal(r.rentFor(game([player("a", 0, BLUES)]), "Boardwalk"), 100);
  assert.equal(r.rentFor(game([player("a", 0, BLUES)], { levels: { Boardwalk: 1 } }), "Boardwalk"), 200);
  assert.equal(r.rentFor(game([player("a", 0, BLUES)], { levels: { Boardwalk: 5 } }), "Boardwalk"), 2000);
  assert.equal(r.rentFor(game([player("a", 0, ["Reading Railroad", "Short Line", "B. & O. Railroad"])]), "Short Line"), 100);
  assert.equal(r.rentFor(game([player("a", 0, ["Water Works"])]), "Water Works", 7), 28);
  assert.equal(r.rentFor(game([player("a", 0, ["Water Works", "Electric Company"])]), "Water Works", 7), 70);
  assert.equal(r.rentFor(game([player("a", 0, BLUES)], { mortgages: { Boardwalk: true } }), "Boardwalk"), 0);
});

test("mortgaged properties charge nothing, but still count toward the rent on the rest of their group", () => {
  const rails = ["Reading Railroad", "Pennsylvania Railroad", "B. & O. Railroad", "Short Line"];
  const rail = (mortgages: Record<string, boolean>) => r.rentFor(game([player("a", 0, rails)], { mortgages }), "Short Line");
  assert.equal(rail({}), 200);
  assert.equal(rail({ "Reading Railroad": true }), 200);
  assert.equal(rail({ "Reading Railroad": true, "B. & O. Railroad": true, "Pennsylvania Railroad": true }), 200);
  assert.equal(rail({ "Short Line": true }), 0);
  assert.equal(r.rentFor(game([player("a", 0, ["Water Works", "Electric Company"])], { mortgages: { "Electric Company": true } }), "Water Works", 7), 70);
  assert.equal(r.rentFor(game([player("a", 0, BLUES)], { mortgages: { "Park Place": true } }), "Boardwalk"), 100);
});

test("the full set is needed to build, with even building on or off", () => {
  for (const evenBuildEnforced of [true, false]) {
    const g = game([player("a", 1000, ["Boardwalk"])], { evenBuildEnforced });
    assert.match(refused(r.build(g, "a", "Boardwalk")), /full Dark Blue set/);
    assert.match(refused(r.buildAcrossSet(g, "a", "dark-blue")), /full color set/);
  }
});

test("the switch only covers building evenly", () => {
  const levels = { Boardwalk: 1 };
  assert.match(refused(r.build(game([player("a", 1000, BLUES)], { levels }), "a", "Boardwalk")), /evenly/);
  const g = ok(r.build(game([player("a", 1000, BLUES)], { levels, evenBuildEnforced: false }), "a", "Boardwalk")).game;
  assert.equal(r.levelOf(g, "Boardwalk"), 2);
});

test("no building anywhere in a set with a mortgaged property", () => {
  const g = game([player("a", 1000, BLUES)], { mortgages: { "Park Place": true } });
  assert.match(refused(r.build(g, "a", "Boardwalk")), /Unmortgage Park Place/);
  assert.match(refused(r.buildAcrossSet(g, "a", "dark-blue")), /Unmortgage Park Place/);
});

test("building costs what it costs, and nobody builds on credit", () => {
  assert.equal(cash(ok(r.build(game([player("a", 200, BLUES)]), "a", "Boardwalk")).game, "a"), 0);
  assert.match(refused(r.build(game([player("a", 199, BLUES)]), "a", "Boardwalk")), /costs \$200/);
  assert.match(refused(r.buildAcrossSet(game([player("a", 399, BLUES)]), "a", "dark-blue")), /costs \$400/);
});

test("a house across the set evens it up, then adds one each, and stops at hotels", () => {
  let g = ok(r.buildAcrossSet(game([player("a", 1000, BROWNS)], { levels: { "Baltic Avenue": 1 } }), "a", "brown")).game;
  assert.deepEqual(BROWNS.map((n) => r.levelOf(g, n)), [1, 1]);
  for (let i = 0; i < 4; i++) g = ok(r.buildAcrossSet(g, "a", "brown")).game;
  assert.deepEqual(BROWNS.map((n) => r.levelOf(g, n)), [5, 5]);
  assert.equal(cash(g, "a"), 1000 - 9 * 50);
  assert.match(refused(r.buildAcrossSet(g, "a", "brown")), /Nothing/);
});

test("selling refunds half, mortgaging pays half, lifting costs 110%", () => {
  const g = ok(r.sell(game([player("a", 0, BLUES)], { levels: { Boardwalk: 1 } }), "a", "Boardwalk")).game;
  assert.equal(cash(g, "a"), 100);
  const m = ok(r.mortgage(g, "a", "Boardwalk")).game;
  assert.equal(cash(m, "a"), 300);
  assert.equal(cash(ok(r.unmortgage(m, "a", "Boardwalk")).game, "a"), 80);
  assert.match(refused(r.mortgage(game([player("a", 0, BLUES)], { levels: { Boardwalk: 1 } }), "a", "Boardwalk")), /Sell every house/);
});

test("nobody can touch someone else's property", () => {
  const g = game([player("a", 1000, BLUES), player("b", 1000)]);
  for (const move of [r.build, r.sell, r.mortgage, r.unmortgage]) assert.match(refused(move(g, "b", "Boardwalk")), /someone else/);
});

test("rent is paid in full or not at all", () => {
  const g = game([player("a", 50, ["Boardwalk"]), player("b", 0)]);
  const reason = refused(r.payPlayer(g, "a", "b", 200, "Rent"));
  assert.match(reason, /raise \$150 more/);
  const after = ok(r.payPlayer(ok(r.mortgage(g, "a", "Boardwalk")).game, "a", "b", 200, "Rent")).game;
  assert.deepEqual([cash(after, "a"), cash(after, "b")], [50, 200]);
});

test("what a player can raise counts houses at half price, then mortgages", () => {
  const g = game([player("a", 10, [...BLUES, "Water Works"])], { levels: { Boardwalk: 2, "Park Place": 1 }, mortgages: { "Water Works": true } });
  assert.equal(r.mostTheyCanRaise(g, "a"), 10 + 3 * 100 + 200 + 175);
  // Actually doing it gets to the same number.
  let now = g;
  for (const name of ["Boardwalk", "Boardwalk", "Park Place"]) now = ok(r.sell(now, "a", name)).game;
  for (const name of BLUES) now = ok(r.mortgage(now, "a", name)).game;
  assert.equal(cash(now, "a"), r.mostTheyCanRaise(g, "a"));
});

test("a player who can still cover the debt isn't put out", () => {
  const g = game([player("a", 50, ["Boardwalk"]), player("b", 0)]);
  assert.match(refused(r.goBankrupt(g, "a", "b", 250)), /can still raise \$250/);
  ok(r.goBankrupt(g, "a", "b", 251));
});

test("going out hands everything to the creditor, by the official rules", () => {
  const g = game([player("a", 30, [...BROWNS, "Reading Railroad"]), player("b", 100, ["Boardwalk"])], {
    levels: { "Mediterranean Avenue": 2, "Baltic Avenue": 1 },
    mortgages: { "Reading Railroad": true },
  });
  const { game: after, txns } = ok(r.goBankrupt(g, "a", "b", 2000));
  const [a, b] = after.players;
  assert.deepEqual([a.cash, a.properties, a.out], [0, [], true]);
  // 100 + 30 cash + 3 houses at 25. The 10% on the railroad is settled after this, in table.ts.
  assert.equal(b.cash, 100 + 30 + 75);
  assert.deepEqual(b.properties, ["Boardwalk", ...BROWNS, "Reading Railroad"]);
  assert.equal(r.isMortgaged(after, "Reading Railroad"), true);
  assert.deepEqual(BROWNS.map((n) => r.levelOf(after, n)), [0, 0]);
  // Undo and redo rebuild from history, so replaying the entry must land in the same place.
  assert.deepEqual(r.replayBankrupt(g, txns[0]), after);
  assert.match(refused(r.payPlayer(after, "b", "a", 1, "x")), /out of the game/);
});

test("a house anywhere in the set stops every property in it being mortgaged", () => {
  for (const evenBuildEnforced of [true, false]) {
    const g = game([player("a", 0, [...BLUES, "Baltic Avenue"])], { levels: { Boardwalk: 1 }, evenBuildEnforced });
    assert.match(refused(r.mortgage(g, "a", "Park Place")), /Sell every house on the Dark Blue set/);
    ok(r.mortgage(g, "a", "Baltic Avenue"));
    ok(r.mortgage(ok(r.sell(g, "a", "Boardwalk")).game, "a", "Park Place"));
  }
});

test("houses come off evenly, unless the switch is off", () => {
  const levels = { Boardwalk: 3, "Park Place": 3 };
  const once = ok(r.sell(game([player("a", 0, BLUES)], { levels }), "a", "Boardwalk")).game;
  assert.match(refused(r.sell(once, "a", "Boardwalk")), /evenly/);
  ok(r.sell(ok(r.sell(once, "a", "Park Place")).game, "a", "Boardwalk"));
  ok(r.sell({ ...once, evenBuildEnforced: false }, "a", "Boardwalk"));
});

test("the bank runs out of houses and hotels", () => {
  const REDS = r.setNames("red");
  const g = game([player("a", 5000, [...BLUES, ...REDS])], { supply: { houses: 4, hotels: 1 } });
  assert.deepEqual(r.bankStock(game([])), { houses: 32, hotels: 12 });
  const three = ok(r.changeHouses(g, "a", "dark-blue", { Boardwalk: 2, "Park Place": 1 })).game;
  assert.deepEqual(r.bankStock(three), { houses: 1, hotels: 1 });
  assert.match(refused(r.buildAcrossSet(three, "a", "red")), /out of houses/);
  const four = ok(r.build(three, "a", "Park Place")).game;
  for (const o of [r.build(four, "a", "Boardwalk"), r.changeHouses(four, "a", "red", { "Illinois Avenue": 1 })]) assert.match(refused(o), /out of houses/);

  // Going to a hotel hands the four houses back, and there's only one hotel.
  const eight = { ...g, supply: { houses: 8, hotels: 1 }, levels: { Boardwalk: 4, "Park Place": 4 } };
  const hotel = ok(r.build(eight, "a", "Boardwalk")).game;
  assert.deepEqual(r.bankStock(hotel), { houses: 4, hotels: 0 });
  assert.match(refused(r.build(hotel, "a", "Park Place")), /out of hotels/);
});

test("a hotel can be sold whole when the bank has no houses to swap for it", () => {
  const g = game([player("a", 0, BLUES)], { supply: { houses: 0, hotels: 12 }, levels: { Boardwalk: 5, "Park Place": 5 } });
  assert.match(refused(r.sell(g, "a", "Boardwalk")), /goes back as 4 houses/);
  assert.match(refused(r.changeHouses(g, "a", "dark-blue", { Boardwalk: -1 })), /enough houses/);
  const sold = ok(r.changeHouses(g, "a", "dark-blue", { Boardwalk: -5, "Park Place": -5 })).game;
  assert.deepEqual([cash(sold, "a"), r.bankStock(sold)], [1000, { houses: 0, hotels: 12 }]);
});

test("net worth counts cash, properties and buildings, and mortgaging doesn't change it", () => {
  const g = game([player("a", 500, [...BLUES, "Short Line"]), player("b", 2000), player("c", 2000), { ...player("d", 9000), out: true }], { levels: { Boardwalk: 5, "Park Place": 4 } });
  assert.deepEqual(r.worthOf(g, g.players[0]), { cash: 500, properties: 950, buildings: 1800, total: 3250 });
  const m = ok(r.mortgage(g, "a", "Short Line")).game;
  assert.deepEqual(r.worthOf(m, m.players[0]), { cash: 600, properties: 850, buildings: 1800, total: 3250 });
  const built = ok(r.build(g, "a", "Park Place")).game;
  assert.equal(r.worthOf(built, built.players[0]).total, 3250);
  assert.deepEqual(r.standings(g).map((s) => [s.player.id, s.rank]), [["a", 1], ["b", 2], ["c", 2]], "ties share a rank and players who are out have none");
});

test("the plan for raising money goes single properties, parts of a group, full groups, houses", () => {
  const g = game([player("a", 0, ["Baltic Avenue", "Reading Railroad", "Short Line", "Water Works", "Electric Company", ...BLUES, "Kentucky Avenue"])], { levels: { Boardwalk: 2, "Park Place": 1 } });
  const plan = r.raisePlan(g, "a", 30);
  assert.deepEqual(plan.options.map((o) => o.key), ["Baltic Avenue", "Kentucky Avenue", "Reading Railroad", "Short Line", "Water Works", "Electric Company", "houses:dark-blue"]);
  const uses = (need: number, more = {}) => r.raisePlan(g, "a", need, more).options.filter((o) => o.on).map((o) => o.key);
  assert.deepEqual(uses(30), ["Baltic Avenue"]);
  assert.deepEqual(uses(100), ["Kentucky Avenue"], "Baltic isn't needed once Kentucky is in");
  assert.deepEqual(uses(100, { keep: ["Kentucky Avenue"] }), ["Reading Railroad"]);
  assert.deepEqual(uses(100, { use: ["Baltic Avenue"] }), ["Baltic Avenue", "Kentucky Avenue"]);
  assert.deepEqual(uses(0), []);

  const max = 30 + 110 + 200 + 150;
  const oneHouse = r.raisePlan(g, "a", max + 1);
  assert.ok(oneHouse.covers);
  assert.deepEqual(r.chosen(oneHouse).houses, [{ color: "dark-blue", changes: { Boardwalk: -1 } }], "no more houses than it takes");
  assert.equal(r.raisePlan(g, "a", max + 301).covers, false, "a phone has to wait for the houses to sell first");
  const deep = r.raisePlan(g, "a", r.mostTheyCanRaise(g, "a"), { deep: true });
  assert.ok(deep.covers);
  const { properties, houses } = r.chosen(deep);
  assert.equal(cash(ok(r.raise(g, "a", properties, houses)).game, "a"), r.mostTheyCanRaise(g, "a"));
});

test("plans work on phones, which don't have crypto.randomUUID", () => {
  const g = game([player("a", 0, BLUES)], { levels: { Boardwalk: 5, "Park Place": 5 }, supply: { houses: 0, hotels: 2 } });
  const real = crypto.randomUUID;
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true, writable: true });
  try {
    const plan = r.raisePlan(g, "a", 50);
    assert.ok(plan.covers);
    assert.deepEqual(r.chosen(plan).houses, [{ color: "dark-blue", changes: { "Park Place": -5, Boardwalk: -5 } }], "no houses to swap for, so the hotels go whole");
  } finally {
    Object.defineProperty(crypto, "randomUUID", { value: real, configurable: true, writable: true });
  }
});

test("buying from the bank", () => {
  const g = game([player("a", 400), player("b", 399, ["Baltic Avenue"])]);
  const bought = ok(r.buy(g, "a", "Boardwalk"));
  assert.deepEqual([cash(bought.game, "a"), bought.game.players[0].properties, bought.txns.map((t) => t.kind)], [0, ["Boardwalk"], ["transfer", "acquire"]]);
  assert.match(refused(r.buy(bought.game, "b", "Boardwalk")), /already owned by a/);
  assert.match(refused(r.buy(g, "b", "Boardwalk")), /costs \$400 and they have \$399/);
});

test("rank arrows follow every change in net worth", () => {
  const cash = (ana: number, ben: number, cal: number, benHas: string[] = []) => game([player("ana", ana), player("ben", ben, benHas), player("cal", cal)]);
  const first = r.trackRanks(r.NO_RANKS, cash(300, 200, 100));
  assert.deepEqual(first.now, { ana: 1, ben: 2, cal: 3 });
  assert.equal(r.trackRanks(first, cash(290, 210, 100)), first, "nobody passed anyone");
  const passed = r.trackRanks(first, cash(290, 100, 210));
  assert.deepEqual(passed, { before: { ana: 1, ben: 2, cal: 3 }, now: { ana: 1, ben: 3, cal: 2 } });
  assert.equal(r.trackRanks(passed, cash(290, 100, 210, ["Boardwalk"])).now.ben, 1, "properties move ranks too");
});
