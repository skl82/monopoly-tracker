import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from "react";
import { db, type SavedGame } from "./db";
import * as rules from "./game/rules.ts";
import { BANK, CENTER, COLORS, DEFAULT_SUPPLY, NO_RANKS, PROPERTIES, getProperty, ownsFullSet, type ColorKey, type Outcome, type Player, type RankMove, type Supply, type Txn } from "./game/rules.ts";
import { act, answerBank, claimCenter, knockOut, payCenter, replayTakeovers, settleTakeover, takeoverCost, viewFor, withoutPlayer, type BankRequest, type PhoneAction, type RentRequest, type Table, type TableOutcome, type Takeover } from "./game/table.ts";
import RaiseDialog, { type Shortfall } from "./RaiseDialog";
import ThemeToggle from "./ThemeToggle";
import DeviceToggle from "./phone/DeviceToggle";
import PhonesPanel from "./phone/PhonesPanel";
import Requests from "./phone/Requests";
import { useKeepAwake } from "./keepAwake.ts";
import { usePhones } from "./phone/usePhones";
import type { JSX } from "react";

// Monopoly Tracker — the banker's view. Board data and rules live in game/rules.ts, shared with the phone view.
// New in this version:
// - Mortgages: mortgage/unmortgage properties (no rent while mortgaged). Mortgage value = 50% of price; unmortgage = 110% of mortgage value.
// - Paying Rent UI streamlined: fields stacked; tiny dice input tucked in the card corner.
// - Header cleanup: removed Pass GO toggle; compact top-right HUD now also includes Starting Cash, New Game, and icon Undo/Redo.
// - Add Player collapsed into a square + button that expands inline.

/** The board's darkest colors are lifted in dark mode, or railroads would be black on black. */
const COLORS_ON_DARK: typeof COLORS = {
  ...COLORS,
  brown: { ...COLORS.brown, hex: "#C08058" },
  magenta: { ...COLORS.magenta, hex: "#EC6BA2" },
  "dark-blue": { ...COLORS["dark-blue"], hex: "#6E9BF0" },
  railroad: { ...COLORS.railroad, hex: "#E5E5EA" },
  utility: { ...COLORS.utility, hex: "#A8A8AE" },
};

export default function MonopolyCashTracker() {
  // ===== State =====
  const [players, setPlayers] = useState<Player[]>([]);
  const [startingCash, setStartingCash] = useState<number>(1500);
  const [history, setHistory] = useState<Txn[]>([]);
  const [redoStack, setRedoStack] = useState<Txn[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Building levels by property name: 0=none, 1..4=houses, 5=hotel
  const [levels, setLevels] = useState<Record<string, number>>({});
  // Mortgage flags by property name
  const [mortgages, setMortgages] = useState<Record<string, boolean>>({});

  // Custom price chips (edge cases)
  const [customChips, setCustomChips] = useState<number[]>([]);
  const [newCustom, setNewCustom] = useState<string>("");

  // Add Player toggle
  const [addOpen, setAddOpen] = useState<boolean>(false);

  // Paying Rent UI
  const [rentForm, setRentForm] = useState<{ playerId: string; property: string; diceTotal: string }>({
    playerId: "",
    property: "",
    diceTotal: "",
  });
  const [tradeForm, setTradeForm] = useState<{
    fromId: string;
    toId: string;
    props: string[];
    cash: string;
    exchangeProps: string[];
    exchangeCash: string;
  }>({
    fromId: "",
    toId: "",
    props: [],
    cash: "0",
    exchangeProps: [],
    exchangeCash: "0",
  });
  const [tradeOpen, setTradeOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [rulesOpen, setRulesOpen] = useState<boolean>(false);
  const [evenBuildEnforced, setEvenBuildEnforced] = useState<boolean>(true);
  // For the arrows on the phones' leaderboard
  const [ranks, setRanks] = useState<RankMove>(NO_RANKS);
  const [supply, setSupply] = useState<Supply>(DEFAULT_SUPPLY);
  const [jailRent, setJailRent] = useState(true);
  const rulesRef = useRef<HTMLDivElement | null>(null);
  const [hudMenuOpen, setHudMenuOpen] = useState<boolean>(false);
  const [diceTotal, setDiceTotal] = useState<number | null>(null);
  const [diceValues, setDiceValues] = useState<[number, number]>([1, 1]);
  const [isRolling, setIsRolling] = useState(false);
  const rollTicker = useRef<number | null>(null);
  const [centerPot, setCenterPot] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [savedGames, setSavedGames] = useState<SavedGame[]>([]);
  const [savesOpen, setSavesOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveNameInput, setSaveNameInput] = useState("");
  const [selectedSaveId, setSelectedSaveId] = useState<number | null>(null);

  // Rent that players have asked for from their phones and nobody has answered yet
  const [requests, setRequests] = useState<RentRequest[]>([]);
  // Mortgages to lift and houses to buy or sell, waiting for the banker
  const [bankAsks, setBankAsks] = useState<BankRequest[]>([]);
  // Mortgaged properties someone took over and hasn't settled with the bank
  const [takeovers, setTakeovers] = useState<Takeover[]>([]);
  // A bill someone is short for, while the banker looks at how they could raise it
  const [shortfall, setShortfall] = useState<Shortfall | null>(null);
  const [phonesOpen, setPhonesOpen] = useState(false);

  const denominations = [1, 5, 10, 20, 50, 100, 500];

  // ===== Persistence =====
  const LS_KEY = "monopoly-tracker-v6"; // bump for mortgages & UI tweaks
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.players)) {
          setPlayers(parsed.players);
          setStartingCash(parsed.startingCash ?? 1500);
          setHistory(parsed.history ?? []);
          setRedoStack([]);
          setCustomChips(parsed.customChips ?? []);
          setLevels(parsed.levels ?? {});
          setMortgages(parsed.mortgages ?? {});
          setEvenBuildEnforced(parsed.evenBuildEnforced ?? true);
          setSupply(parsed.supply ?? DEFAULT_SUPPLY);
          setJailRent(parsed.jailRent ?? true);
          setRanks(parsed.ranks?.now ? parsed.ranks : NO_RANKS);
          setTakeovers(parsed.takeovers ?? []);
          setCenterPot(parsed.centerPot ?? 0);
          setTheme(parsed.theme === "dark" ? "dark" : "light");
        }
      } else {
        setPlayers([]);
        setStartingCash(1500);
        setHistory([]);
        const prefersDark = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : false;
        setTheme(prefersDark ? "dark" : "light");
      }
    } catch (e) {
      console.error("Load error", e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The first run still holds the empty starting state. Saving it would wipe the game that's being
  // loaded, which the dev server does on every refresh because React runs effects twice there.
  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    try {
      const payload = { players, startingCash, history, customChips, levels, mortgages, evenBuildEnforced, supply, jailRent, ranks, takeovers, centerPot, theme };
      localStorage.setItem(LS_KEY, JSON.stringify(payload));
    } catch (e) {
      console.error("Save error", e);
    }
  }, [players, startingCash, history, customChips, levels, mortgages, evenBuildEnforced, supply, jailRent, ranks, takeovers, centerPot, theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (rulesRef.current && !rulesRef.current.contains(event.target as Node)) {
        setRulesOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(min-width: 768px)");
    const handle = (e: MediaQueryListEvent) => {
      if (e.matches) setHudMenuOpen(false);
    };
    media.addEventListener("change", handle);
    return () => media.removeEventListener("change", handle);
  }, []);

  const refreshSavedGames = async () => {
    try {
      const saves = await db.saves.orderBy("created").reverse().limit(5).toArray();
      setSavedGames(saves);
    } catch (e) {
      console.error("Load saves failed", e);
    }
  };

  useEffect(() => {
    refreshSavedGames();
  }, []);

  useEffect(() => {
    return () => {
      if (rollTicker.current) window.clearInterval(rollTicker.current);
    };
  }, []);

  // ===== Derived =====
  const colors = theme === "dark" ? COLORS_ON_DARK : COLORS;
  const inGame = players.filter((p) => !p.out);
  // From the second player until one is left. If this laptop sleeps, every phone loses its connection.
  useKeepAwake(inGame.length > 1);
  const totalCash = useMemo(() => players.reduce((s, p) => s + p.cash, 0), [players]);
  const topBankroll = useMemo(() => {
    if (players.length === 0) return null;
    let best = players[0];
    for (const p of players) if (p.cash > best.cash) best = p;
    return best;
  }, [players]);

  // ===== Helpers =====
  const getPlayer = (id: string) => players.find((p) => p.id === id);
  const getOwnerOf = (propertyName: string) => players.find((p) => p.properties.includes(propertyName));
  const propertyLevel = (name: string) => levels[name] || 0;
  const isMortgaged = (name: string) => !!mortgages[name];

  const pushHistory = (txn: Txn) => {
    setHistory((h) => [txn, ...h]);
    setRedoStack([]);
  };

  // ===== Shared rules =====
  // The rules in game/rules.ts take the whole game and return the next one. The ref holds the
  // newest game, so two phone messages that land before a re-render don't work from the same copy.
  const tableRef = useRef<Table>({ game: { players: [], levels: {}, mortgages: {}, evenBuildEnforced: true }, requests: [], bank: [], pot: 0 });
  const table = useMemo<Table>(
    () => ({ game: { players, levels, mortgages, evenBuildEnforced, supply, jailRent }, requests, bank: bankAsks, pot: centerPot, ranks: ranks.before, takeovers }),
    [players, levels, mortgages, evenBuildEnforced, supply, jailRent, requests, bankAsks, centerPot, ranks, takeovers]
  );
  useLayoutEffect(() => {
    tableRef.current = table;
  }, [table]);
  // Every change to anyone's assets comes through here, whoever made it. Setting state while rendering is fine once it settles.
  const tracked = rules.trackRanks(ranks, table.game);
  if (tracked !== ranks) setRanks(tracked);

  const commit = useCallback((table: Table, txns: Txn[]) => {
    tableRef.current = table;
    setPlayers(table.game.players);
    setLevels(table.game.levels);
    setMortgages(table.game.mortgages);
    setRequests(table.requests);
    setBankAsks(table.bank);
    setCenterPot(table.pot);
    setTakeovers(table.takeovers ?? []);
    if (txns.length === 0) return;
    setHistory((h) => [...[...txns].reverse(), ...h]);
    setRedoStack([]);
  }, []);

  /** For the banker's own buttons: apply the move, or say why not. */
  const apply = (outcome: Outcome) => {
    if (!outcome.ok) return alert(outcome.reason);
    commit({ ...tableRef.current, game: outcome.game }, outcome.txns);
  };

  // ===== Phones =====
  // Money players moved from their phones, shown to the banker for a few seconds
  const [news, setNews] = useState<{ id: string; text: string }[]>([]);
  const tellBanker = (text: string) => {
    const id = crypto.randomUUID();
    setNews((all) => [...all, { id, text }].slice(-4));
    setTimeout(() => setNews((all) => all.filter((n) => n.id !== id)), 7_000);
  };

  const phones = usePhones({
    players,
    onAction: (playerId, action) => {
      const outcome = runAs(playerId, action);
      if (outcome.ok && outcome.news) tellBanker(outcome.news);
      return outcome;
    },
    viewOf: (playerId) => viewFor(tableRef.current, playerId, history),
  });

  /** Runs a player's action, whether it came from their phone or the banker pressed it for them. */
  const runAs = (playerId: string, action: PhoneAction): TableOutcome => {
    return settle(act(tableRef.current, playerId, action));
  };

  const settle = (outcome: TableOutcome): TableOutcome => {
    if (outcome.ok) {
      commit(outcome.table, outcome.txns);
      outcome.notes.forEach((note) => phones.notify(note.playerId, note.text));
    }
    return outcome;
  };

  const { refresh: refreshPhones } = phones;
  useEffect(() => {
    refreshPhones();
  }, [refreshPhones, table, history]);

  const addPlayer = (name: string) => {
    if (!name.trim()) return;
    const p: Player = { id: crypto.randomUUID(), name: name.trim(), cash: startingCash, properties: [] };
    setPlayers((ps) => [...ps, p]);
    pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: "add-player", playerId: p.id, note: name.trim() });
    setAddOpen(false);
  };

  const removePlayer = (id: string) => {
    const player = getPlayer(id);
    if (!player) return;
    setPlayers((ps) => ps.filter((p) => p.id !== id));
    setLevels((lv) => {
      const copy = { ...lv };
      player.properties.forEach((prop) => delete copy[prop]);
      return copy;
    });
    setMortgages((mg) => {
      const copy = { ...mg };
      player.properties.forEach((prop) => delete copy[prop]);
      return copy;
    });
    setRequests((rs) => withoutPlayer(rs, id));
    pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: "remove-player", playerId: id, note: player.name });
    if (selectedId === id) setSelectedId(null);
  };

  const hardReset = () => {
    setPlayers([]);
    setHistory([]);
    setRedoStack([]);
    setLevels({});
    setMortgages({});
    setCenterPot(0);
    setRanks(NO_RANKS);
    setTakeovers([]);
    setShortfall(null);
    setRequests([]);
    setBankAsks([]);
    phones.setOn(false);
    pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: "reset", note: "New game" });
  };

  const adjustCash = (playerId: string, delta: number, note?: string) => {
    setPlayers((ps) => ps.map((p) => (p.id === playerId ? { ...p, cash: Math.max(0, p.cash + delta) } : p)));
    pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: delta >= 0 ? "add" : "subtract", playerId, amount: Math.abs(delta), note });
  };

  /** Whether they have the cash for a bill from the bank or the pot. If not, shows how to raise it, or offers to take them out. */
  const canPayBank = (playerId: string, amount: number, to: typeof BANK | typeof CENTER, then: () => void): boolean => {
    const player = rules.playerById(tableRef.current.game, playerId);
    if (!player) return false;
    if (player.cash >= amount) return true;
    const most = rules.mostTheyCanRaise(tableRef.current.game, playerId);
    const owes = `${player.name} owes ${rules.money(amount)}`;
    if (most >= amount) {
      setShortfall({ playerId, amount, why: to === CENTER ? "the center pot" : "the bank", then });
      return false;
    }
    const goesTo = to === CENTER ? "Their cash goes into the center pot" : "Their cash goes to the bank";
    if (confirm(`${owes} and can raise ${rules.money(most)} at most, even after selling every house and mortgaging everything.\n\nTake ${player.name} out of the game? ${goesTo}, and their properties go back to the bank.`)) {
      const outcome = settle(knockOut(tableRef.current, playerId, to, amount));
      if (!outcome.ok) alert(outcome.reason);
    }
    return false;
  };

  /** For someone whose phone isn't around to do it. */
  const markJail = (playerId: string, inJail: boolean) => {
    const { game, txns } = rules.setJail(tableRef.current.game, playerId, inJail ? 0 : undefined, `Marked ${inJail ? "in" : "out of"} jail by the banker`);
    commit({ ...tableRef.current, game }, txns);
  };

  const passGo = (playerId: string) => {
    adjustCash(playerId, 200, "Pass GO");
    tellBanker(`${getPlayer(playerId)?.name} passed GO and collected $200.`);
  };

  const adjustByBanker = (playerId: string, delta: number, note?: string) => {
    if (delta >= 0 || canPayBank(playerId, -delta, BANK, () => adjustCash(playerId, delta, note))) adjustCash(playerId, delta, note);
  };

  const contributeToCenter = (playerId: string, amount: number) => {
    const pay = () => {
      const outcome = settle(payCenter(tableRef.current, playerId, amount));
      if (!outcome.ok) alert(outcome.reason);
    };
    if (canPayBank(playerId, amount, CENTER, pay)) pay();
  };

  const claimCenterPot = (playerId: string) => {
    settle(claimCenter(tableRef.current, playerId));
  };

  const defaultSaveName = () => {
    const now = new Date();
    const hour = now.getHours();
    const segment = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d} ${segment}`;
  };

  const buildPayload = () => ({
    players,
    startingCash,
    history,
    customChips,
    levels,
    mortgages,
    evenBuildEnforced,
    supply,
    jailRent,
    ranks,
    takeovers,
    centerPot,
    theme,
  });

  const saveGame = async (name: string) => {
    const finalName = (name || defaultSaveName()).trim();
    if (!finalName) return;
    try {
      await db.transaction("rw", db.saves, async () => {
        await db.saves.add({ name: finalName, created: Date.now(), payload: buildPayload() });
        const all = await db.saves.orderBy("created").reverse().toArray();
        if (all.length > 5) {
          const toDelete = all.slice(5);
          await db.saves.bulkDelete(toDelete.map((s) => s.id!).filter(Boolean));
        }
      });
      await refreshSavedGames();
      setSaveModalOpen(false);
      setHudMenuOpen(false);
      setSavesOpen(false);
    } catch (e) {
      console.error("Save failed", e);
      alert("Could not save game.");
    }
  };

  const updateExistingSave = async (id: number | null) => {
    if (id == null) return;
    const target = savedGames.find((s) => s.id === id);
    if (!target) return;
    try {
      await db.saves.update(id, { payload: buildPayload(), created: Date.now() });
      await refreshSavedGames();
      setSaveModalOpen(false);
      setHudMenuOpen(false);
      setSavesOpen(false);
    } catch (e) {
      console.error("Update save failed", e);
      alert("Could not update saved game.");
    }
  };

  const openSaveModal = () => {
    setSaveNameInput(defaultSaveName());
    setSelectedSaveId(savedGames[0]?.id ?? null);
    setSaveModalOpen(true);
  };

  const loadGame = async (save: SavedGame) => {
    try {
      const data = save.payload;
      if (!data) return;
      setPlayers(data.players ?? []);
      setStartingCash(data.startingCash ?? 1500);
      setHistory(data.history ?? []);
      setRedoStack([]);
      setCustomChips(data.customChips ?? []);
      setLevels(data.levels ?? {});
      setMortgages(data.mortgages ?? {});
      setEvenBuildEnforced(data.evenBuildEnforced ?? true);
      setSupply(data.supply ?? DEFAULT_SUPPLY);
      setJailRent(data.jailRent ?? true);
      setRanks(data.ranks?.now ? data.ranks : NO_RANKS);
      setTakeovers(data.takeovers ?? []);
      setCenterPot(data.centerPot ?? 0);
      setRequests([]);
    setBankAsks([]);
    } catch (e) {
      console.error("Load failed", e);
      alert("Could not load saved game.");
    } finally {
      setSavesOpen(false);
      setHudMenuOpen(false);
    }
  };

  const transfer = (fromId: string, toId: string, amount: number, note?: string) => {
    if (fromId === toId) return;
    const from = fromId === "BANK" ? { id: "BANK", name: "Bank", cash: Infinity, properties: [] } : getPlayer(fromId);
    const to = toId === "BANK" ? { id: "BANK", name: "Bank", cash: Infinity, properties: [] } : getPlayer(toId);
    if ((!from && fromId !== "BANK") || (!to && toId !== "BANK") || amount <= 0) return;
    setPlayers((ps) =>
      ps.map((p) => {
        if (fromId !== "BANK" && p.id === fromId) return { ...p, cash: Math.max(0, p.cash - amount) };
        if (toId !== "BANK" && p.id === toId) return { ...p, cash: p.cash + amount };
        return p;
      })
    );
    pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: "transfer", fromId, toId, amount, note });
  };

  const acquireProperty = (playerId: string, propertyName: string) => {
    const buyer = rules.playerById(tableRef.current.game, playerId);
    const price = getProperty(propertyName)?.price ?? 0;
    // Mortgaging to buy is allowed, so offer it when that's all that's missing.
    if (buyer && !buyer.out && !getOwnerOf(propertyName) && buyer.cash < price && rules.mostTheyCanRaise(tableRef.current.game, playerId) >= price)
      return setShortfall({ playerId, amount: price, why: propertyName, then: () => apply(rules.buy(tableRef.current.game, playerId, propertyName)) });
    apply(rules.buy(tableRef.current.game, playerId, propertyName));
  };

  const game = () => tableRef.current.game;
  const buildOn = (playerId: string, propertyName: string) => apply(rules.build(game(), playerId, propertyName));
  const sellFrom = (playerId: string, propertyName: string) => apply(rules.sell(game(), playerId, propertyName));
  const doMortgage = (playerId: string, name: string) => apply(rules.mortgage(game(), playerId, name));
  const doUnmortgage = (playerId: string, name: string) => apply(rules.unmortgage(game(), playerId, name));
  const buildSetOnce = (playerId: string, color: ColorKey) => apply(rules.buildAcrossSet(game(), playerId, color));

  /** Asks the banker first, since it ends someone's game. */
  const confirmBankrupt = (payerId: string, ownerId: string, amount: number) => {
    const payer = getPlayer(payerId);
    const owner = getPlayer(ownerId);
    if (!payer || !owner) return false;
    const most = rules.money(rules.mostTheyCanRaise(game(), payerId));
    return confirm(
      `${payer.name} owes ${rules.money(amount)} and can raise ${most} at most, even after selling every house and mortgaging everything.\n\nTake ${payer.name} out of the game? ${owner.name} gets their cash and properties.`
    );
  };

  /** Pays rent from the Paying Rent box, and clears the box once the money has moved. */
  const payRent = (payerId: string, propertyName: string, dice: number) => {
    const payer = getPlayer(payerId);
    const prop = getProperty(propertyName);
    if (!payer || !prop) return alert("Pick a valid player and property.");
    const owner = getOwnerOf(prop.name);
    if (!owner) return alert("Property is unowned.");
    if (owner.id === payer.id) return alert("They own this property—no rent.");
    if (isMortgaged(prop.name)) return alert("Property is mortgaged—no rent.");
    if (rules.jailStopsRent(game(), owner)) return alert(`${owner.name} is in jail, so there's no rent.`);
    if (prop.kind === "utility" && !(dice > 0)) return alert("Enter the dice roll in the corner first.");
    const amount = rules.rentFor(game(), prop.name, dice);
    const clear = () => setRentForm({ playerId: "", property: "", diceTotal: "" });
    const pay = () => {
      const paid = rules.payPlayer(game(), payerId, owner.id, amount, `Rent for ${prop.name}`);
      apply(paid);
      if (paid.ok) clear();
    };
    if (payer.cash >= amount) return pay();
    if (rules.mostTheyCanRaise(game(), payerId) >= amount) return setShortfall({ playerId: payerId, amount, why: `rent on ${prop.name}`, then: pay });
    if (!confirmBankrupt(payerId, owner.id, amount)) return;
    const gone = settle(knockOut(tableRef.current, payerId, owner.id, amount));
    if (!gone.ok) return alert(gone.reason);
    clear();
  };

  // ===== Undo/Redo (rebuild state) =====
  const rebuildFrom = (txns: Txn[]) => {
    let stCash = startingCash;
    let ps: Player[] = [];
    let lv: Record<string, number> = {};
    let mg: Record<string, boolean> = {};
    let open: Takeover[] = [];
    const seedTx = [...txns].reverse();

    for (const t of seedTx) {
      if (t.kind === "set-start" && typeof t.amount === "number") { stCash = t.amount; break; }
    }

    const created = new Map<string, Player>();
    for (const t of seedTx) {
      if (t.kind === "add-player") {
        const name = t.note ?? "Player";
        const id = t.playerId ?? crypto.randomUUID();
        if (!created.has(id)) created.set(id, { id, name, cash: stCash, properties: [] });
      } else if (t.kind === "remove-player" && t.playerId) {
        created.delete(t.playerId);
      }
    }
    ps = Array.from(created.values());

    for (const t of seedTx) {
      switch (t.kind) {
        case "set-start": {
          if (typeof t.amount === "number") ps = ps.map((p) => ({ ...p, cash: t.amount! }));
          break;
        }
        case "add": {
          if (!t.playerId || !t.amount) break;
          ps = ps.map((p) => (p.id === t.playerId ? { ...p, cash: p.cash + t.amount! } : p));
          break;
        }
        case "subtract": {
          if (!t.playerId || !t.amount) break;
          ps = ps.map((p) => (p.id === t.playerId ? { ...p, cash: Math.max(0, p.cash - t.amount!) } : p));
          break;
        }
        case "transfer": {
          if (!t.amount) break;
          if (t.fromId && t.fromId !== "BANK") ps = ps.map((p) => (p.id === t.fromId ? { ...p, cash: Math.max(0, p.cash - t.amount!) } : p));
          if (t.toId && t.toId !== "BANK") ps = ps.map((p) => (p.id === t.toId ? { ...p, cash: p.cash + t.amount! } : p));
          break;
        }
        case "acquire": {
          if (!t.playerId || !t.propertyName) break;
          ps = ps.map((p) => (p.id === t.playerId && !p.properties.includes(t.propertyName!) ? { ...p, properties: [...p.properties, t.propertyName!] } : p));
          lv[t.propertyName!] = lv[t.propertyName!] ?? 0;
          mg[t.propertyName!] = mg[t.propertyName!] ?? false;
          break;
        }
        case "build":
        case "sell": {
          if (!t.propertyName || typeof t.newLevel !== "number") break;
          lv[t.propertyName] = t.newLevel;
          break;
        }
        case "mortgage": {
          if (t.propertyName) mg[t.propertyName] = true;
          break;
        }
        case "unmortgage": {
          if (t.propertyName) mg[t.propertyName] = false;
          break;
        }
        case "jail": {
          ps = rules.replayJail({ players: ps, levels: lv, mortgages: mg, evenBuildEnforced }, t.playerId, t.jail).players;
          break;
        }
        case "bankrupt": {
          const next = rules.replayBankrupt({ players: ps, levels: lv, mortgages: mg, evenBuildEnforced }, t);
          ps = next.players;
          lv = next.levels;
          mg = next.mortgages;
          break;
        }
      }
      open = replayTakeovers(open, { players: ps, levels: lv, mortgages: mg, evenBuildEnforced }, t);
    }

    setTakeovers(open);
    setPlayers(ps);
    setLevels(lv);
    setMortgages(mg);
  };

  /** Undo and redo rebuild the players from history. The pot just takes back, or repeats, the one step. */
  const movePot = (t: Txn, direction: 1 | -1) => {
    const into = t.toId === CENTER ? (t.amount ?? 0) : t.fromId === CENTER ? -(t.amount ?? 0) : 0;
    if (into) setCenterPot((pot) => Math.max(0, pot + direction * into));
  };

  const onUndo = () => {
    if (history.length === 0) return;
    const [head, ...rest] = history;
    setHistory(rest);
    setRedoStack((r) => [head, ...r]);
    rebuildFrom(rest);
    movePot(head, -1);
  };

  const onRedo = () => {
    if (redoStack.length === 0) return;
    const [head, ...rest] = redoStack;
    setRedoStack(rest);
    const newHist = [head, ...history];
    setHistory(newHist);
    rebuildFrom(newHist);
    movePot(head, 1);
  };

  // ===== Drag & Drop reorder =====
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const handleDragStart = (index: number) => setDragIndex(index);
  const handleDropOn = (index: number) => {
    if (dragIndex === null || dragIndex === index) return;
    setPlayers((ps) => {
      const next = [...ps];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(index, 0, moved);
      return next;
    });
    setDragIndex(null);
  };

  // ===== UI Helpers =====
  const fmt = (n: number) => `$${n.toLocaleString()}`;

  const propertyOwners = useMemo(() => {
    const map: Record<string, Player | undefined> = {};
    players.forEach((player) => {
      player.properties.forEach((propName) => {
        map[propName] = player;
      });
    });
    return map;
  }, [players]);

  const onTrade = () => {
    const from = getPlayer(tradeForm.fromId);
    const to = getPlayer(tradeForm.toId);
    if (!from || !to || from.id === to.id) {
      alert("Pick two different players to trade.");
      return;
    }
    const chosenProps = tradeForm.props.filter((name) => from.properties.includes(name));
    const blocked = chosenProps.filter((name) => propertyLevel(name) > 0);
    if (blocked.length > 0) {
      alert(`Cannot trade properties with houses/hotels: ${blocked.join(", ")}`);
      return;
    }

    const exchangeProps = tradeForm.exchangeProps.filter((name) => to.properties.includes(name));
    const exchangeBlocked = exchangeProps.filter((name) => propertyLevel(name) > 0);
    if (exchangeBlocked.length > 0) {
      alert(`Cannot trade properties with houses/hotels: ${exchangeBlocked.join(", ")}`);
      return;
    }
    const cashVal = Math.max(0, parseInt(tradeForm.cash || "0", 10));
    const exchangeCashVal = Math.max(0, parseInt(tradeForm.exchangeCash || "0", 10));

    // Check both sides can pay before anything moves, so a trade can't create money
    for (const [player, amount] of [[from, cashVal], [to, exchangeCashVal]] as const) {
      if (player.cash < amount) {
        alert(`${player.name} has ${fmt(player.cash)}, which doesn't cover ${fmt(amount)}.`);
        return;
      }
    }

    // Move properties
    setPlayers((ps) =>
      ps.map((p) => {
        if (p.id === from.id) {
          const kept = p.properties.filter((name) => !chosenProps.includes(name));
          const added = exchangeProps.filter((name) => !kept.includes(name));
          return { ...p, properties: [...kept, ...added] };
        }
        if (p.id === to.id) {
          const kept = p.properties.filter((name) => !exchangeProps.includes(name));
          const added = chosenProps.filter((name) => !kept.includes(name));
          return { ...p, properties: [...kept, ...added] };
        }
        return p;
      })
    );

    if (cashVal > 0) transfer(from.id, to.id, cashVal, chosenProps.length ? `Trade for ${chosenProps.length} properties` : "Trade");
    if (exchangeCashVal > 0) transfer(to.id, from.id, exchangeCashVal, exchangeProps.length ? `Exchange for ${exchangeProps.length} properties` : "Trade exchange");

    pushHistory({
      id: crypto.randomUUID(),
      ts: Date.now(),
      kind: "transfer",
      fromId: from.id,
      toId: to.id,
      amount: 0,
      note: `Trade: ${chosenProps.length ? chosenProps.join(", ") : "no properties"} ⇄ ${exchangeProps.length ? exchangeProps.join(", ") : "no properties"}`,
    });

    setTradeForm({
      fromId: "",
      toId: "",
      props: [],
      cash: "0",
      exchangeProps: [],
      exchangeCash: "0",
    });
  };

  // ===== Render =====
  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900">
      <div className="pointer-events-none fixed inset-x-0 top-[4.25rem] z-[60] flex flex-col items-center gap-2 px-4" role="status">
        {news.map((n) => (
          <button key={n.id} className="drop-in pointer-events-auto rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-lg" title="Dismiss" onClick={() => setNews((all) => all.filter((x) => x.id !== n.id))}>
            {n.text}
          </button>
        ))}
      </div>
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
          <div className="w-full max-w-lg rounded-xl bg-surface p-4 shadow-xl ring-1 ring-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-lg font-semibold">Save Game</h2>
              <button className="rounded-md px-2 py-1 text-slate-500 hover:text-slate-800" onClick={() => setSaveModalOpen(false)}>✕</button>
            </div>
            <div className="mt-3 space-y-3">
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-xs font-semibold uppercase text-slate-500">Save New Game</div>
                <label className="mt-2 block text-sm font-medium text-slate-700">Name</label>
                <input
                  type="text"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                  value={saveNameInput}
                  onChange={(e) => setSaveNameInput(e.target.value)}
                  placeholder={defaultSaveName()}
                />
                <button
                  className="mt-3 w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white ring-1 ring-blue-600 hover:bg-blue-700"
                  onClick={() => saveGame(saveNameInput)}
                >
                  Save as New
                </button>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-xs font-semibold uppercase text-slate-500">Update Existing Save</div>
                {savedGames.length === 0 ? (
                  <div className="mt-2 text-xs text-slate-500">No saved games yet.</div>
                ) : (
                  <div className="mt-2 space-y-2">
                    {savedGames.map((sg) => (
                      <label key={sg.id} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="select-save"
                            checked={selectedSaveId === sg.id}
                            onChange={() => setSelectedSaveId(sg.id ?? null)}
                          />
                          <div className="flex flex-col">
                            <span className="font-semibold">{sg.name}</span>
                            <span className="text-[11px] text-slate-500">{new Date(sg.created).toLocaleString()}</span>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500">ID {sg.id}</span>
                      </label>
                    ))}
                    <button
                      className="w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                      onClick={() => updateExistingSave(selectedSaveId)}
                      disabled={selectedSaveId == null}
                    >
                      Update Selected
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Compact HUD top-right: status + controls in one line */}
      <div className="fixed right-3 top-3 z-40 hidden items-center gap-3 rounded-lg bg-surface/90 px-3 py-2 text-xs shadow-sm ring-1 ring-slate-200 lg:flex">
        <div className="flex items-center gap-1"><span className="text-slate-500">Players</span><span className="font-semibold">{players.length}</span></div>
        <div className="flex items-center gap-1"><span className="text-slate-500">Cash</span><span className="font-semibold">{fmt(totalCash)}</span></div>
        {/* Makes way on narrower laptops, so the rail doesn't cover the page title */}
        <div className="hidden items-center gap-1 min-[1400px]:flex"><span className="text-slate-500">Top</span><span className="font-semibold">{topBankroll ? `${topBankroll.name} · ${fmt(topBankroll.cash)}` : "—"}</span></div>
        <div className="ml-2 flex items-center gap-1">
          <span className="text-slate-500">Start</span>
          <input type="number" className="w-16 rounded border border-slate-300 bg-surface px-1 py-0.5 text-right" value={startingCash} min={0}
            onChange={(e) => setStartingCash(parseInt(e.target.value || "0", 10))}
            onBlur={() => pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: "set-start", amount: startingCash })} />
        </div>
        <button className="rounded bg-rose-600 px-2 py-1 font-semibold text-white hover:bg-rose-700" onClick={hardReset} title="New Game">
          New
        </button>
        <button className="rounded bg-blue-600 px-2 py-1 font-semibold text-white ring-1 ring-blue-600 hover:bg-blue-700" onClick={openSaveModal} title="Save current game">
          Save
        </button>
        <button className="rounded bg-surface px-2 py-1 ring-1 ring-slate-200 disabled:opacity-40" onClick={onUndo} disabled={history.length === 0} title="Undo">
          ↶
        </button>
        <button className="rounded bg-surface px-2 py-1 ring-1 ring-slate-200 disabled:opacity-40" onClick={onRedo} disabled={redoStack.length === 0} title="Redo">
          ↷
        </button>
        <DeviceToggle phones={phones} onOpenCodes={() => setPhonesOpen(true)} />
        <div className="relative" ref={rulesRef}>
          <button
            className=" flex items-center gap-1 rounded bg-slate-900 px-2 py-1 font-semibold text-white hover:bg-slate-800"
            onClick={() => setRulesOpen((v) => !v)}
            title="Game rules"
          >
            Game Rules
            <span className="text-[10px]">{rulesOpen ? "▴" : "▾"}</span>
          </button>
          {rulesOpen && (
            <div className="absolute right-0 top-full mt-2 w-64 rounded-lg bg-surface p-3 text-[11px] shadow-lg ring-1 ring-slate-200">
              <label className="flex items-center justify-between text-[12px] font-semibold text-slate-700">
                <span>Even-building enforcement</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-emerald-600"
                  checked={evenBuildEnforced}
                  onChange={(e) => setEvenBuildEnforced(e.target.checked)}
                />
              </label>
              <p className="mt-2 text-[11px] text-slate-500">Keeps house builds balanced across each color set (Monopoly rules). Enabled by default.</p>
              <JailRentField on={jailRent} onChange={setJailRent} />
              <SupplyFields supply={supply} onChange={setSupply} />
            </div>
          )}
        </div>
        <button
          className="rounded bg-purple-800 px-2 py-1 font-semibold text-white hover:bg-purple-700"
          onClick={() => setHistoryOpen(true)}
          title="View history"
        >
          History
        </button>
        <div className="relative">
          <button
            className="rounded bg-yellow-400 px-2 py-1 font-semibold text-black ring-1 ring-yellow-300 hover:bg-yellow-300"
            onClick={() => setSavesOpen((v) => !v)}
            title="Saved games"
          >
            Saved
            <span className="ml-1 text-[10px]">{savesOpen ? "▴" : "▾"}</span>
          </button>
          {savesOpen && (
            <div className="absolute right-0 top-full mt-2 w-52 rounded-lg bg-surface p-2 text-sm shadow-lg ring-1 ring-slate-200">
              {savedGames.length === 0 ? (
                <div className="px-2 py-1 text-xs text-slate-500">No saved games.</div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {savedGames.map((sg) => (
                    <li key={sg.id} className="py-1">
                      <button
                        className="flex w-full flex-col items-start rounded px-2 py-1 text-left hover:bg-slate-50"
                        onClick={() => loadGame(sg)}
                      >
                        <span className="font-semibold">{sg.name}</span>
                        <span className="text-[11px] text-slate-500">{new Date(sg.created).toLocaleString()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <ThemeToggle theme={theme} onChange={setTheme} className="rounded px-2 py-1" />
      </div>

      {/* Mobile toggle button */}
      <div className="fixed right-3 top-3 z-40 lg:hidden">
        <button
          className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface text-slate-700 shadow-md ring-1 ring-slate-200"
          onClick={() => setHudMenuOpen((v) => !v)}
          aria-label="Open game controls"
        >
          <span className="flex flex-col items-center justify-center gap-1">
            <span className="block h-0.5 w-5 bg-current"></span>
            <span className="block h-0.5 w-5 bg-current"></span>
            <span className="block h-0.5 w-5 bg-current"></span>
          </span>
        </button>
      </div>

      {/* Slide-in panel */}
      <div className={`fixed inset-0 z-50 lg:hidden ${hudMenuOpen ? "pointer-events-auto" : "pointer-events-none"}`}>
        <div
          className={`absolute inset-0 bg-slate-900/40 transition-opacity duration-300 ${hudMenuOpen ? "opacity-100" : "opacity-0"}`}
          onClick={() => setHudMenuOpen(false)}
        />
        <div
          className={`absolute right-0 top-0 h-full w-72 transform bg-surface text-slate-900 shadow-xl transition-transform duration-300 ${
            hudMenuOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="text-sm font-semibold">Game Controls</div>
            <button className="rounded-md p-1 text-slate-500 hover:text-slate-800" onClick={() => setHudMenuOpen(false)} aria-label="Close menu">
              ✕
            </button>
          </div>
          <div className="flex h-[calc(100%-52px)] flex-col overflow-y-auto px-4 py-4 text-sm">
            <div className="space-y-1">
              <div className="text-xs uppercase tracking-wide text-slate-500">Stats</div>
              <div className="flex justify-between"><span>Players</span><span className="font-semibold">{players.length}</span></div>
              <div className="flex justify-between"><span>Total Cash</span><span className="font-semibold">{fmt(totalCash)}</span></div>
              <div className="flex justify-between"><span>Top</span><span className="font-semibold">{topBankroll ? topBankroll.name : "—"}</span></div>
            </div>
            <div className="mt-4 space-y-2">
              <label className="text-xs font-semibold uppercase text-slate-500">Starting cash</label>
              <input
                type="number"
                className="w-full rounded-md border border-slate-300 bg-surface px-2 py-1 text-right"
                value={startingCash}
                min={0}
                onChange={(e) => setStartingCash(parseInt(e.target.value || "0", 10))}
                onBlur={() => pushHistory({ id: crypto.randomUUID(), ts: Date.now(), kind: "set-start", amount: startingCash })}
              />
            </div>
            <div className="mt-4 space-y-2">
              <div className="flex gap-2">
                <button
                  className="flex-1 rounded-md bg-slate-200 py-2 ring-1 ring-slate-300 disabled:opacity-40"
                  onClick={onUndo}
                  disabled={history.length === 0}
                >
                  Undo
                </button>
                <button
                  className="flex-1 rounded-md bg-slate-200 py-2 ring-1 ring-slate-300 disabled:opacity-40"
                  onClick={onRedo}
                  disabled={redoStack.length === 0}
                >
                  Redo
                </button>
              </div>
              <button
                className="w-full rounded-md bg-rose-600 py-2 text-white hover:bg-rose-700"
                onClick={() => {
                  hardReset();
                  setHudMenuOpen(false);
                }}
              >
                New Game
              </button>
              <button className="w-full rounded-md bg-blue-600 py-2 text-white ring-1 ring-blue-600 hover:bg-blue-700" onClick={() => { openSaveModal(); setHudMenuOpen(false); }}>Save Game</button>
              <div className="rounded-lg bg-surface ring-1 ring-slate-200">
                <div className="px-3 py-2 text-xs font-semibold uppercase text-slate-500">Saved Games</div>
                {savedGames.length === 0 ? (
                  <div className="px-3 pb-3 text-xs text-slate-500">No saved games.</div>
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {savedGames.map((sg) => (
                      <li key={sg.id}>
                        <button
                          className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-slate-50"
                          onClick={() => loadGame(sg)}
                        >
                          <span className="font-semibold">{sg.name}</span>
                          <span className="text-[11px] text-slate-500">{new Date(sg.created).toLocaleString()}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="mt-4 space-y-2 border-t border-slate-200 pt-4">
              <div className="text-xs uppercase tracking-wide text-slate-500">Who can play from</div>
              <DeviceToggle
                phones={phones}
                onOpenCodes={() => {
                  setHudMenuOpen(false);
                  setPhonesOpen(true);
                }}
              />
            </div>
            <div className="mt-4 border-t border-slate-200 pt-4">
              <div className="text-xs uppercase tracking-wide text-slate-500">Game rules</div>
              <label className="mt-2 flex items-center justify-between text-sm font-medium">
                <span>Even-building enforcement</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-emerald-600"
                  checked={evenBuildEnforced}
                  onChange={(e) => setEvenBuildEnforced(e.target.checked)}
                />
              </label>
              <p className="mt-1 text-xs text-slate-500">Keeps house builds balanced across color sets.</p>
              <JailRentField on={jailRent} onChange={setJailRent} />
              <SupplyFields supply={supply} onChange={setSupply} />
            </div>
            <label className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 text-sm font-medium">
              <span>Dark mode</span>
              <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={theme === "dark"} onChange={(e) => setTheme(e.target.checked ? "dark" : "light")} />
            </label>
          </div>
        </div>
      </div>

      {/* History slide-out */}
      <div className={`fixed inset-0 z-40 ${historyOpen ? "pointer-events-auto" : "pointer-events-none"}`}>
        <div
          className={`absolute inset-0 bg-slate-900/30 transition-opacity duration-300 ${historyOpen ? "opacity-100" : "opacity-0"}`}
          onClick={() => setHistoryOpen(false)}
        />
        <div
          className={`absolute right-0 top-0 h-full w-96 max-w-[90vw] transform bg-surface text-slate-900 shadow-2xl transition-transform duration-300 ${
            historyOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="text-sm font-semibold">History</div>
            <button className="rounded-md p-1 text-slate-500 hover:text-slate-800" onClick={() => setHistoryOpen(false)} aria-label="Close history">
              ✕
            </button>
          </div>
          <div className="h-[calc(100%-52px)] overflow-y-auto px-4 py-3">
            {history.length === 0 ? (
              <div className="text-sm text-slate-500">No actions yet.</div>
            ) : (
              <ul className="divide-y divide-slate-200 text-sm">
                {history.map((t) => (
                  <li key={t.id} className="py-2">
                    <HistoryRow txn={t} players={players} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* On wide screens this is as tall as the window. The player tiles scroll inside it, and the right column runs past the bottom, which is what the page scrolls. */}
      <div className="max-w-none px-3 py-6 sm:px-6 lg:flex lg:h-screen lg:min-h-[40rem] lg:flex-col lg:px-10 lg:pb-3">
        {/* Header */}
        <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">Monopoly Tracker</h1>
            {/* Add Player collapsed button */}
            <div className="relative">
              {!addOpen ? (
                <button className="h-8 w-8 rounded-lg bg-blue-600 text-white shadow-sm hover:bg-blue-700" onClick={() => setAddOpen(true)} title="Add player">+</button>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    type="text"
                    placeholder="New player name"
                    className="w-48 rounded-md border border-slate-300 bg-surface px-3 py-1"
                    onKeyDown={(e) => {
                      const val = (e.target as HTMLInputElement).value;
                      if (e.key === "Enter") {
                        const v = val.trim();
                        if (v) addPlayer(v);
                      } else if (e.key === "Escape") {
                        setAddOpen(false);
                      }
                    }}
                  />
                  <button className="rounded-md bg-surface px-2 py-1 text-xs ring-1 ring-slate-200" onClick={() => setAddOpen(false)}>Close</button>
                </div>
              )}
            </div>
          </div>
        </header>
        {phonesOpen && phones.on && <PhonesPanel players={inGame} phones={phones} onClose={() => setPhonesOpen(false)} />}

        {shortfall && getPlayer(shortfall.playerId) && (
          <RaiseDialog
            key={`${shortfall.playerId}:${shortfall.amount}`}
            game={table.game}
            player={getPlayer(shortfall.playerId)!}
            shortfall={shortfall}
            onRaise={(properties, houses) => {
              const raised = rules.raise(tableRef.current.game, shortfall.playerId, properties, houses);
              apply(raised);
              return raised.ok;
            }}
            onClose={() => setShortfall(null)}
          />
        )}

        <Requests
          table={table}
          onPay={(r) => {
            const outcome = runAs(r.payerId, { do: "pay", requestId: r.id });
            if (!outcome.ok) alert(outcome.reason);
          }}
          onBank={(b, approve) => {
            const outcome = settle(answerBank(tableRef.current, b.id, approve));
            if (!outcome.ok) alert(outcome.reason);
          }}
          onTakeover={(t, lift) => {
            const { principal, interest } = takeoverCost(t, lift);
            const settleIt = () => {
              const outcome = settle(settleTakeover(tableRef.current, t.playerId, t.id, lift));
              if (!outcome.ok) alert(outcome.reason);
            };
            const { cash } = getPlayer(t.playerId)!;
            const canRaise = rules.mostTheyCanRaise(tableRef.current.game, t.playerId) >= principal + interest;
            if (cash < principal + interest && canRaise) setShortfall({ playerId: t.playerId, amount: principal + interest, why: `${t.from}'s mortgages`, then: settleIt });
            else settleIt();
          }}
          onDismiss={(r) => runAs(r.payerId, { do: "refuse", requestId: r.id })}
          onOut={(r) => {
            if (confirmBankrupt(r.payerId, r.ownerId, r.amount)) runAs(r.payerId, { do: "bust", requestId: r.id });
          }}
        />

        {/* Horizontal Bank strip (wide screens) */}
        <section className="relative z-10 hidden shrink-0 lg:block">
          <div className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2 shadow-sm ring-1 ring-slate-200">
            <div className="whitespace-nowrap text-sm font-semibold">Bank — Properties</div>
            <div className="relative w-full overflow-hidden">
              <div className="no-scrollbar no-overscroll flex items-center gap-3 overflow-x-auto py-1 pl-1 pr-4">
                {PROPERTIES.map((prop) => (
                  <div key={prop.name} className="shrink-0">
                    <PropertyChip prop={prop} COLORS={colors} owner={propertyOwners[prop.name]} />
                  </div>
                ))}
              </div>
              <div className="pointer-events-none absolute left-0 top-0 h-full w-1.5 bg-gradient-to-r from-surface to-transparent" />
              <div className="pointer-events-none absolute right-0 top-0 h-full w-2 bg-gradient-to-l from-surface to-transparent" />
            </div>
          </div>
        </section>

        {/* Main: Players + Bank + Rent */}
        <div className="space-y-6 lg:flex lg:min-h-0 lg:flex-1 lg:gap-6 lg:space-y-0">
          {/* Players (order preserved; draggable to reorder) */}
          <section className="player-scroll no-scrollbar grid flex-1 grid-cols-1 content-start gap-x-4 gap-y-3 md:grid-cols-2 lg:-mx-1 lg:overflow-y-auto lg:overscroll-y-contain lg:px-1 lg:pb-6 lg:pt-5">
            {players.length === 0 ? (
              <div className="col-span-1 rounded-xl bg-surface p-6 text-center text-sm text-slate-500 ring-1 ring-slate-200 md:col-span-2">
                Add players to start a game!
              </div>
            ) : (
              players.map((p, idx) => (
                <div
                  key={p.id}
                  draggable
                  onDragStart={() => handleDragStart(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOn(idx)}
                >
                  {p.out ? (
                    <OutCard player={p} onRemove={() => removePlayer(p.id)} />
                  ) : (
                  <PlayerCard
                    player={p}
                    worth={rules.worthOf(table.game, p).total}
                    jailMatters={!jailRent}
                    onJail={(inJail) => markJail(p.id, inJail)}
                    selected={selectedId === p.id}
                    onSelect={() => setSelectedId(p.id)}
                    onRemove={() => removePlayer(p.id)}
                    onAdjust={(delta, note) => adjustByBanker(p.id, delta, note)}
                    onPayCenter={(amount) => contributeToCenter(p.id, amount)}
                    onClaimCenter={() => claimCenterPot(p.id)}
                    onPassGo={() => passGo(p.id)}
                    onPurchase={(propName) => acquireProperty(p.id, propName)}
                    onBuild={(propName) => buildOn(p.id, propName)}
                    onSell={(propName) => sellFrom(p.id, propName)}
                    onBuildSet={(color) => buildSetOnce(p.id, color)}
                    onMortgage={(name) => doMortgage(p.id, name)}
                    onUnmortgage={(name) => doUnmortgage(p.id, name)}
                    denominations={denominations}
                    ownsFullSet={ownsFullSet}
                    getProperty={getProperty}
                    getLevel={propertyLevel}
                    isMortgaged={isMortgaged}
                    COLORS={colors}
                  />
                  )}
                </div>
              ))
            )}
          </section>

          {/* Quick Dice + Bank */}
          <section className="space-y-4 lg:w-[320px] lg:shrink-0 lg:pt-5">
            {inGame.length > 0 && (
              <div className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-200">
                <h2 className="mb-3 text-lg font-semibold">Pass GO <span className="text-sm font-normal text-slate-500">+$200</span></h2>
                <div className="grid grid-cols-2 gap-2">
                  {inGame.map((p) => (
                    <button key={p.id} className="truncate rounded-lg bg-amber-100 px-3 py-3 text-sm font-semibold ring-1 ring-amber-300 hover:bg-amber-200" onClick={() => passGo(p.id)} title={`${p.name} collects $200`}>
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-200">
              <h2 className="mb-3 text-lg font-semibold">Quick Dice Roll</h2>
              <button
                className={`mx-auto flex h-20 w-48 items-center justify-center gap-6 rounded-xl bg-slate-100 transition hover:bg-slate-200 ${isRolling ? "animate-pulse" : ""}`}
                onClick={() => {
                  if (isRolling) return;
                  setIsRolling(true);
                  setDiceTotal(null);
                  let ticks = 0;
                  const maxTicks = 8 + Math.floor(Math.random() * 10); // vary between 8 and 17 spins
                  const roll = () => Math.floor(Math.random() * 6) + 1;
                  if (rollTicker.current) window.clearInterval(rollTicker.current);
                  rollTicker.current = window.setInterval(() => {
                    const spun: [number, number] = [roll(), roll()];
                    setDiceValues(spun);
                    ticks += 1;
                    if (ticks >= maxTicks) {
                      if (rollTicker.current) window.clearInterval(rollTicker.current);
                      setDiceTotal(spun[0] + spun[1]);
                      setIsRolling(false);
                    }
                  }, 80);
                }}
              >
                {diceValues.map((value, idx) => (
                  <span key={idx} className="grid h-14 w-14 place-content-center rounded-lg bg-surface text-2xl font-bold shadow-inner">
                    {value}
                  </span>
                ))}
              </button>
              <div className="mt-3 text-center text-sm text-slate-500">
                {diceTotal === null ? "Tap the dice to roll." : `Total: ${diceTotal}`}
              </div>
            </div>
            <div className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-200">
              <h2 className="mb-2 text-lg font-semibold">Center Pot</h2>
              <p className="text-xs text-slate-500">When deducting with “Pay to center”, funds collect here. Drag this chip to a player to pay it out.</p>
              <div
                draggable={centerPot > 0}
                onDragStart={(e) => {
                  if (centerPot <= 0) {
                    e.preventDefault();
                    return;
                  }
                  e.dataTransfer.setData("text/plain", JSON.stringify({ type: "center" }));
                }}
                className={`mt-3 flex cursor-grab select-none items-center justify-between rounded-lg bg-slate-100 px-3 py-3 text-sm font-semibold ring-1 ring-slate-200 ${
                  centerPot <= 0 ? "opacity-60" : "hover:bg-slate-200"
                }`}
                title={centerPot > 0 ? "Drag to a player to award the pot" : "Pot is empty"}
              >
                <span className="text-xs uppercase text-slate-500">In pot</span>
                <span className="text-lg text-slate-800">${centerPot.toLocaleString()}</span>
              </div>
            </div>
            <div className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-200 lg:hidden">
              <h2 className="mb-3 text-lg font-semibold">Bank — Properties</h2>
              <div className="grid grid-cols-1 gap-3 max-h-[420px] overflow-auto pr-3">
                {PROPERTIES.map((prop) => (
                  <PropertyChip key={prop.name} prop={prop} COLORS={colors} owner={propertyOwners[prop.name]} />
                ))}
              </div>
            </div>

            {false && (
              <div className="rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-200">
                <h2 className="mb-2 text-lg font-semibold">Custom Price Chip</h2>
                <div className="flex gap-2">
                  <input
                    type="number"
                    placeholder="Amount"
                    className="w-full rounded-md border border-slate-300 bg-surface px-3 py-2"
                    value={newCustom}
                    onChange={(e) => setNewCustom(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const v = parseInt(newCustom || "0", 10);
                        if (v > 0) {
                          setCustomChips((b) => Array.from(new Set([...b, v])).sort((a, z) => a - z));
                          setNewCustom("");
                        }
                      }
                    }}
                  />
                  <button
                    className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                    onClick={() => {
                      const v = parseInt(newCustom || "0", 10);
                      if (v > 0) {
                        setCustomChips((b) => Array.from(new Set([...b, v])).sort((a, z) => a - z));
                        setNewCustom("");
                      }
                    }}
                  >
                    + Add
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  {customChips.map((price) => (
                    <CustomChip key={price} price={price} />
                  ))}
                </div>
              </div>
            )}

            {/* Paying Rent */}
            <div className="relative rounded-xl bg-surface p-4 shadow-sm ring-1 ring-slate-200">
              <h2 className="mb-3 text-lg font-semibold">Paying Rent</h2>
              {/* tiny dice input in the corner */}
              <div className="absolute right-3 top-3">
                <input type="number" min={0} className="w-16 rounded-md border border-slate-300 bg-surface px-2 py-1 text-xs" value={rentForm.diceTotal}
                  onChange={(e) => setRentForm({ ...rentForm, diceTotal: (e.target as HTMLInputElement).value })} placeholder="dice" />
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Player landed</label>
                  <select
                    className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2 text-sm"
                    value={rentForm.playerId}
                    onChange={(e) => setRentForm({ ...rentForm, playerId: e.target.value })}
                  >
                    <option value="">Select player</option>
                    {inGame.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Landed on property</label>
                  <input list="prop-names" className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2" value={rentForm.property}
                    onChange={(e) => setRentForm({ ...rentForm, property: (e.target as HTMLInputElement).value })} placeholder="Start typing property" />
                  <datalist id="prop-names">
                    {PROPERTIES.map((p) => (
                      <option key={p.name} value={p.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  onClick={() => {
                    payRent(rentForm.playerId, rentForm.property, parseInt(rentForm.diceTotal || "0", 10));
                  }}
                >
                  Pay Rent
                </button>
                <button className="rounded-lg bg-surface px-4 py-2 text-sm font-medium ring-1 ring-slate-200 hover:bg-slate-50" onClick={() => setRentForm({ playerId: "", property: "", diceTotal: "" })}>
                  Clear
                </button>
              </div>
            </div>

            {/* Trade Panel */}
            <div className={`rounded-xl bg-surface shadow-sm ring-1 ring-slate-200 ${tradeOpen ? "p-4" : "p-3"}`}>
              {tradeOpen ? (
                <div className="flex items-center justify-between">
                  <div className="text-left text-lg font-semibold">Trade</div>
                  <button className="text-sm font-medium text-slate-500 hover:text-slate-800" onClick={() => setTradeOpen(false)}>
                    Collapse
                  </button>
                </div>
              ) : (
                <button className="flex w-full items-center justify-between text-left text-lg font-semibold" onClick={() => setTradeOpen(true)}>
                  <span>Trade</span>
                  <span className="text-base">▾</span>
                </button>
              )}
              <div className={`transition-all duration-300 ${tradeOpen ? "mt-4 max-h-[2000px] opacity-100" : "max-h-0 overflow-hidden opacity-0"}`}>
                <div className="space-y-3" aria-hidden={!tradeOpen}>
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end sm:justify-center sm:gap-8">
                    <div className="flex flex-col sm:w-40">
                      <label className="text-xs font-semibold uppercase text-slate-500">From</label>
                      <select
                        className="mt-1 truncate rounded-md border border-slate-300 bg-surface px-3 py-2 text-sm"
                        value={tradeForm.fromId}
                        onChange={(e) => setTradeForm((f) => ({ ...f, fromId: e.target.value, props: [] }))}
                      >
                        <option value="">Select player</option>
                        {inGame.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col sm:w-40">
                      <label className="text-xs font-semibold uppercase text-slate-500">To</label>
                      <select
                        className="mt-1 truncate rounded-md border border-slate-300 bg-surface px-3 py-2 text-sm"
                        value={tradeForm.toId}
                        onChange={(e) => setTradeForm((f) => ({ ...f, toId: e.target.value }))}
                      >
                        <option value="">Select player</option>
                        {inGame.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Properties to trade</label>
                      {tradeForm.fromId ? (
                        <div className="mt-2 max-h-48 overflow-auto rounded-md border border-slate-200 p-3">
                          {getPlayer(tradeForm.fromId)?.properties.length ? (
                            getPlayer(tradeForm.fromId)!.properties.map((name) => {
                              const prop = getProperty(name);
                              if (!prop) return null;
                              const hasBuildings = propertyLevel(name) > 0;
                              return (
                                <label key={name} className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-slate-50">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      disabled={hasBuildings}
                                      checked={tradeForm.props.includes(name)}
                                      onChange={() => {
                                        if (hasBuildings) {
                                          alert(`${name} cannot be traded while it has houses/hotels.`);
                                          return;
                                        }
                                        setTradeForm((f) => {
                                          const next = f.props.includes(name) ? f.props.filter((n) => n !== name) : [...f.props, name];
                                          return { ...f, props: next };
                                        });
                                      }}
                                    />
                                    <span className="text-sm font-semibold">{name}</span>
                                  </div>
                                  {hasBuildings && <span className="text-[11px] text-rose-600">Remove houses first</span>}
                                </label>
                              );
                            })
                          ) : (
                            <div className="text-sm text-slate-500">No properties to trade.</div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-2 text-sm text-slate-500">Pick a player to see their properties.</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Cash to recipient (optional)</label>
                      <input
                        type="number"
                        min={0}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2"
                        value={tradeForm.cash}
                        onChange={(e) => setTradeForm((f) => ({ ...f, cash: e.target.value }))}
                      />
                    </div>
                    <div className="rounded-md border border-slate-200 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <div className="text-sm font-semibold text-slate-700">In Exchange For</div>
                        <div className="text-[11px] uppercase tracking-wide text-slate-500">From {getPlayer(tradeForm.toId)?.name || "recipient"}</div>
                      </div>
                      <div className="mb-3">
                        <label className="block text-sm font-medium text-slate-700">Properties</label>
                        {tradeForm.toId ? (
                          <div className="mt-2 max-h-40 overflow-auto rounded-md border border-slate-200 p-3">
                            {getPlayer(tradeForm.toId)?.properties.length ? (
                              getPlayer(tradeForm.toId)!.properties.map((name) => {
                                const prop = getProperty(name);
                                if (!prop) return null;
                                const hasBuildings = propertyLevel(name) > 0;
                                return (
                                  <label key={name} className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-slate-50">
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        disabled={hasBuildings}
                                        checked={tradeForm.exchangeProps.includes(name)}
                                        onChange={() => {
                                          if (hasBuildings) {
                                            alert(`${name} cannot be traded while it has houses/hotels.`);
                                            return;
                                          }
                                          setTradeForm((f) => {
                                            const next = f.exchangeProps.includes(name)
                                              ? f.exchangeProps.filter((n) => n !== name)
                                              : [...f.exchangeProps, name];
                                            return { ...f, exchangeProps: next };
                                          });
                                        }}
                                      />
                                      <span className="text-sm font-semibold">{name}</span>
                                    </div>
                                    {hasBuildings && <span className="text-[11px] text-rose-600">Remove houses first</span>}
                                  </label>
                                );
                              })
                            ) : (
                              <div className="text-sm text-slate-500">No properties to trade.</div>
                            )}
                          </div>
                        ) : (
                          <div className="mt-2 text-sm text-slate-500">Pick a recipient to see their properties.</div>
                        )}
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700">Cash in exchange (optional)</label>
                        <input
                          type="number"
                          min={0}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2"
                          value={tradeForm.exchangeCash}
                          onChange={(e) => setTradeForm((f) => ({ ...f, exchangeCash: e.target.value }))}
                        />
                      </div>
                    </div>
                    <button
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      onClick={onTrade}
                      disabled={!tradeForm.fromId || !tradeForm.toId || tradeForm.fromId === tradeForm.toId}
                    >
                      Execute Trade
                    </button>
                    <p className="text-xs text-slate-500">Properties with houses/hotels must be cleared before trading.</p>
                  </div>
                </div>
              </div>
            </div>
            <footer className="pb-6 pt-2 text-center text-xs text-slate-500">Mortgages enabled (10% to lift).</footer>
            </section>
          </div>

      </div>
    </div>
  );
}

// ===== Game Rules =====
/** Houses and hotels in the box. A standard set has 32 and 12, but not every set is standard. */
function JailRentField({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <label className="flex items-center justify-between text-[12px] font-semibold text-slate-700">
        <span>Collect rent while in jail</span>
        <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={on} onChange={(e) => onChange(e.target.checked)} />
      </label>
      <p className="mt-2 text-[11px] text-slate-500">On in the official rules. Turn it off and nobody pays rent to a player who's in jail.</p>
    </div>
  );
}

function SupplyFields({ supply, onChange }: { supply: Supply; onChange: (next: Supply) => void }) {
  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <div className="flex gap-3">
        {(["houses", "hotels"] as const).map((kind) => (
          <label key={kind} className="flex-1 text-[12px] font-semibold capitalize text-slate-700">
            {kind}
            <input
              type="number"
              min={0}
              // Starts over from the saved number after every change, so an empty box falls back to it.
              key={supply[kind]}
              defaultValue={supply[kind]}
              className="mt-1 w-full rounded border border-slate-300 bg-surface px-2 py-1 text-right"
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onBlur={(e) => {
                const n = parseInt(e.target.value, 10);
                if (n >= 0) onChange({ ...supply, [kind]: n });
                e.target.value = String(n >= 0 ? n : supply[kind]);
              }}
            />
          </label>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">How many the bank has in total. A standard set is 32 houses and 12 hotels.</p>
    </div>
  );
}

// ===== Chips =====
function PropertyChip({ prop, COLORS, owner }: { prop: any; COLORS: any; owner?: Player }) {
  const payload = JSON.stringify({ type: "property", name: prop.name, price: prop.price });
  const color = COLORS[prop.color];
  const isOwned = !!owner;

  const handleDragStart = (e: ReactDragEvent<HTMLDivElement>) => {
    if (isOwned) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("text/plain", payload);
  };

  return (
    <div
      draggable={!isOwned}
      onDragStart={handleDragStart}
      className={`select-none rounded-md bg-surface px-2.5 py-1.5 text-sm ring-1 ring-slate-200 flex items-center justify-between gap-2.5 ${
        isOwned ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing"
      }`}
      style={{ boxShadow: `inset 0 0 0 2px ${color.hex}30, 0 0 10px 1px ${color.hex}40` }}
      title={isOwned ? `${prop.name} is owned by ${owner?.name}` : `Drag ${prop.name} ($${prop.price})`}
      aria-disabled={isOwned}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-slate-800">{prop.name}</div>
        <div className="text-[10px] uppercase tracking-wide" style={{ color: color.hex }}>{color.label}</div>
      </div>
      <div className="text-xs font-semibold text-slate-700">${prop.price}</div>
    </div>
  );
}

function CustomChip({ price }: { price: number }) {
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/plain", JSON.stringify({ type: "custom", price }))}
      className="select-none rounded-md bg-slate-100 px-3 py-2 text-sm font-medium ring-1 ring-slate-200 hover:bg-slate-200 cursor-grab active:cursor-grabbing flex items-center justify-between"
      title={`Drag $${price} to a player`}
    >
      <div>Custom</div>
      <div>${price}</div>
    </div>
  );
}

// ===== Tiny Icons =====
function TinyHouses({ level, colorHex }: { level: number; colorHex: string }) {
  // level: 0..5 (5 = hotel)
  if (level <= 0) return null;
  const boxes = [] as JSX.Element[];
  if (level === 5) {
    boxes.push(<span key="hotel" className="inline-block h-2.5 w-3 rounded-sm" style={{ background: colorHex }} title="Hotel" />);
  } else {
    for (let i = 0; i < level; i++) boxes.push(<span key={i} className="inline-block h-2 w-2 rounded-[2px]" style={{ background: colorHex }} title="House" />);
  }
  return <span className="ml-1 inline-flex items-center gap-0.5 align-middle">{boxes}</span>;
}

// ===== Player Card =====
function OutCard({ player, onRemove }: { player: Player; onRemove: () => void }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-surface p-4 shadow-sm ring-2 ring-slate-200">
      <div>
        <div className="text-sm uppercase tracking-wide text-slate-400">Out of the game</div>
        <div className="text-xl font-semibold text-slate-400">{player.name}</div>
      </div>
      <button className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50" onClick={onRemove}>
        Remove
      </button>
    </div>
  );
}

function PlayerCard({
  player,
  worth,
  jailMatters,
  onJail,
  selected,
  onSelect,
  onRemove,
  onAdjust,
  onPayCenter,
  onClaimCenter,
  onPassGo,
  onPurchase,
  onBuild,
  onSell,
  onBuildSet,
  onMortgage,
  onUnmortgage,
  denominations,
  ownsFullSet,
  getProperty,
  getLevel,
  isMortgaged,
  COLORS,
}: {
  player: Player;
  /** Cash, properties and buildings. */
  worth: number;
  /** Jail stops rent in this game, so the banker can put someone in without a phone. */
  jailMatters: boolean;
  onJail: (inJail: boolean) => void;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onAdjust: (delta: number, note?: string) => void;
  onPayCenter: (amount: number) => void;
  onClaimCenter: () => void;
  onPassGo: () => void;
  onPurchase: (propName: string) => void;
  onBuild: (propName: string) => void;
  onSell: (propName: string) => void;
  onBuildSet: (color: ColorKey) => void;
  onMortgage: (name: string) => void;
  onUnmortgage: (name: string) => void;
  denominations: number[];
  ownsFullSet: (player: any, color: any) => boolean;
  getProperty: (name: string) => any;
  getLevel: (name: string) => number;
  isMortgaged: (name: string) => boolean;
  COLORS: any;
}) {
  const [custom, setCustom] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [payCenterToggle, setPayCenterToggle] = useState(false);

  // collect colors this player owns at least one property in
  const ownedColors = Array.from(new Set(
    player.properties.map(getProperty).filter(Boolean).map((p: any) => p.color).filter((c: ColorKey) => c !== "railroad" && c !== "utility")
  )) as ColorKey[];

  const performAdjust = (delta: number, note?: string) => {
    if (payCenterToggle && delta < 0) onPayCenter(-delta);
    else onAdjust(delta, note);
  };

  return (
    <div
      className={`rounded-xl bg-surface p-4 shadow-sm ring-2 transition ${
        dragOver ? "ring-blue-400" : selected ? "ring-blue-300" : "ring-slate-200"
      }`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const data = e.dataTransfer.getData("text/plain");
        try {
          const parsed = JSON.parse(data);
          if (parsed.type === "property") onPurchase(parsed.name);
          else if (parsed.type === "custom") performAdjust(-parsed.price, `Custom -$${parsed.price}`);
          else if (parsed.type === "center") onClaimCenter();
        } catch {
          const price = parseInt(data || "0", 10);
          if (price > 0) performAdjust(-price, `-${price}`);
        }
      }}
    >
      <div className="mb-2 flex items-start justify-between">
        <div>
          <div className="text-sm uppercase tracking-wide text-slate-500">Player</div>
          <div className="text-xl font-semibold">{player.name}</div>
        </div>
        <div className="flex items-center gap-2">
          {(player.jail !== undefined || jailMatters) && (
            <button
              className={`rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-slate-300 ${player.jail !== undefined ? "bg-slate-200" : "bg-surface hover:bg-slate-50"}`}
              onClick={(e) => {
                e.stopPropagation();
                onJail(player.jail === undefined);
              }}
              title={player.jail !== undefined ? "Players get themselves out on their phones. Click to mark them as out." : "Mark them as in jail"}
            >
              {player.jail !== undefined ? "In jail ✕" : "Jail"}
            </button>
          )}
          <button
            className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold ring-1 ring-amber-300 hover:bg-amber-200"
            onClick={(e) => {
              e.stopPropagation();
              onPassGo();
            }}
            title="Collect $200 for passing GO"
          >
            +$200 GO
          </button>
          <button
            className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            Remove
          </button>
        </div>
      </div>

      <div className="mb-3 flex items-baseline justify-between gap-3">
        <div className="text-3xl font-bold">${player.cash.toLocaleString()}</div>
        <div className="text-sm text-slate-500" title="Cash, properties and buildings. Mortgaged properties count for half.">Total assets <span className="font-semibold text-slate-800">${worth.toLocaleString()}</span></div>
      </div>

      {/* Set-wide build button (only if full set owned) */}
      {ownedColors.map((c) => (
        ownsFullSet(player, c) ? (
          <div key={c} className="mb-2 flex items-center justify-between rounded-md bg-slate-50 px-2 py-1 text-[11px] ring-1 ring-slate-200">
            <div className="flex items-center gap-2" style={{ color: COLORS[c].hex }}>
              <span className="font-semibold">{COLORS[c].label}</span>
              <span className="text-slate-500">House cost {COLORS[c].houseCost ? `$${COLORS[c].houseCost}` : "—"}</span>
            </div>
            <button
              className="rounded-md bg-slate-100 px-2 py-1 font-semibold ring-1 ring-slate-200 hover:bg-slate-200"
              onClick={(e) => { e.stopPropagation(); onBuildSet(c); }}
              title="Add one house to each property in this set"
            >
              + House on all in set
            </button>
          </div>
        ) : null
      ))}

      {/* Owned properties with build/sell/mortgage controls */}
      <div className="mb-3 space-y-1">
        {player.properties.length === 0 ? (
          <div className="text-xs text-slate-500">No properties yet.</div>
        ) : (
          rules.byValue(player.properties).map((name) => {
            const prop = getProperty(name);
            if (!prop) return null;
            const full = ownsFullSet(player, prop.color);
            const lvl = getLevel(name);
            const color = COLORS[prop.color];
            const mort = isMortgaged(name);
            const glow = full ? { boxShadow: `0 0 0 1px ${color.hex}, 0 0 10px 1px ${color.hex}66` } : {};
            return (
              <div key={name} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs ring-1 ${mort ? "bg-rose-50 ring-rose-200" : "bg-surface ring-slate-200"}`} style={{ color: color.hex, ...glow }}>
                <div className={`min-w-0 flex-1 truncate ${mort ? "font-semibold text-rose-600" : ""}`} style={mort ? undefined : { color: color.hex }}>
                  {name}
                  {mort && <span className="ml-2 rounded bg-rose-600 px-1 py-0.5 text-[10px] uppercase text-white">Mortgaged</span>}
                </div>
                {prop.kind === "color" && (
                  <div className="mr-1"><TinyHouses level={lvl} colorHex={color.hex} /></div>
                )}
                <div className="flex items-center gap-1">
                  {prop.kind === "color" && (
                    <>
                      <button
                        className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-200 hover:bg-slate-200"
                        onClick={(e) => { e.stopPropagation(); onBuild(name); }}
                        title={`Build ${lvl<4?"house":"hotel"} (${prop.houseCost ? `$${prop.houseCost}` : "—"})`}
                        disabled={mort}
                      >
                        +
                      </button>
                      <button
                        className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold ring-1 ring-slate-200 hover:bg-slate-200"
                        onClick={(e) => { e.stopPropagation(); onSell(name); }}
                        title={lvl===5?"Sell hotel (refund 50%)":"Sell house (refund 50%)"}
                        disabled={lvl===0}
                      >
                        −
                      </button>
                    </>
                  )}
                  {!mort ? (
                    <button className="rounded-md bg-slate-100 px-2 py-1 text-[11px] ring-1 ring-slate-200 hover:bg-slate-200" onClick={(e) => { e.stopPropagation(); onMortgage(name); }}
                      title="Mortgage (receive 50% of price)" disabled={prop.kind === "color" && lvl>0}>$</button>
                  ) : (
                    <button className="rounded-md bg-slate-100 px-2 py-1 text-[11px] ring-1 ring-slate-200 hover:bg-slate-200" onClick={(e) => { e.stopPropagation(); onUnmortgage(name); }}
                      title="Unmortgage (pay 110% of mortgage value)">$$</button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick +/- */}
      <div className="mb-3 flex flex-wrap gap-2">
        {denominations.map((d) => (
          <div key={d} className="flex gap-1">
            <button
              className="rounded-md bg-slate-100 px-2 py-1 text-sm ring-1 ring-slate-200 hover:bg-slate-200"
              onClick={(e) => {
                e.stopPropagation();
                performAdjust(d, `+${d}`);
              }}
              title={`Add ${d}`}
            >
              +{d}
            </button>
            <button
              className="rounded-md bg-slate-100 px-2 py-1 text-sm ring-1 ring-slate-200 hover:bg-slate-200"
              onClick={(e) => {
                e.stopPropagation();
                performAdjust(-d, `-${d}`);
              }}
              title={`Subtract ${d}`}
            >
              -{d}
            </button>
          </div>
        ))}
      </div>

      {/* Custom amount */}
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-700">Custom amount</label>
          <input
            type="number"
            min={1}
            className="mt-1 w-full rounded-md border border-slate-300 bg-surface px-3 py-2"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const v = parseInt(custom || "0", 10);
                if (v > 0) {
                  performAdjust(v, `+${v}`);
                  setCustom("");
                }
              }
            }}
          />
        </div>
        <div className="flex gap-2">
          <button
            className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          onClick={(e) => {
            e.stopPropagation();
            const v = parseInt(custom || "0", 10);
            if (v > 0) {
              performAdjust(v, `+${v}`);
              setCustom("");
            }
          }}
        >
            + Add
          </button>
          <button
            className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          onClick={(e) => {
            e.stopPropagation();
            const v = parseInt(custom || "0", 10);
            if (v > 0) {
              performAdjust(-v, `-${v}`);
              setCustom("");
            }
          }}
          >
            − Subtract
          </button>
        </div>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs text-slate-500">
        <input type="checkbox" checked={payCenterToggle} onChange={(e) => setPayCenterToggle(e.target.checked)} />
        Pay to center when subtracting
      </label>

      <div className="mt-2 text-xs text-slate-500">Tip: drag to reorder players. Drop bank property chip here to buy. Use + / − to build or sell. $ to mortgage, $$ to unmortgage.</div>
    </div>
  );
}

// ===== History =====
function HistoryRow({ txn, players }: { txn: any; players: { id: string; name: string }[] }) {
  const playerName = (id?: string) => {
    if (id === "BANK") return "Bank";
    if (id === CENTER) return "Center pot";
    return players.find((p) => p.id === id)?.name ?? "?";
  };
  const time = new Date(txn.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  let text = "";
  switch (txn.kind) {
    case "add":
      text = `${time} · ${playerName(txn.playerId)} +$${txn.amount}${txn.note ? ` · ${txn.note}` : ""}`;
      break;
    case "subtract":
      text = `${time} · ${playerName(txn.playerId)} -$${txn.amount}${txn.note ? ` · ${txn.note}` : ""}`;
      break;
    case "transfer":
      text = `${time} · ${playerName(txn.fromId)} → ${playerName(txn.toId)} $${txn.amount}${txn.note ? ` · ${txn.note}` : ""}`;
      break;
    case "acquire":
      text = `${time} · ${playerName(txn.playerId)} acquired ${txn.propertyName} ($${txn.amount})`;
      break;
    case "build":
      text = `${time} · ${playerName(txn.playerId)} built on ${txn.propertyName} → level ${txn.newLevel}`;
      break;
    case "sell":
      text = `${time} · ${playerName(txn.playerId)} sold on ${txn.propertyName} → level ${txn.newLevel}`;
      break;
    case "mortgage":
      text = `${time} · ${playerName(txn.playerId)} mortgaged ${txn.propertyName} (+$${txn.amount})`;
      break;
    case "unmortgage":
      text = `${time} · ${playerName(txn.playerId)} unmortgaged ${txn.propertyName} (−$${txn.amount})`;
      break;
    case "bankrupt":
      text = txn.toId === BANK || txn.toId === CENTER
        ? `${time} · ${txn.note} is out. $${txn.amount} went to the ${txn.toId === CENTER ? "center pot" : "bank"} and ${txn.properties?.length ?? 0} properties are for sale again`
        : `${time} · ${txn.note} is out. ${playerName(txn.toId)} got $${txn.amount} and ${txn.properties?.length ?? 0} properties${txn.interest ? `, and paid the bank $${txn.interest} on the mortgages` : ""}`;
      break;
    case "jail":
      text = `${time} · ${playerName(txn.playerId)} · ${txn.note}`;
      break;
    case "set-start":
      text = `${time} · Set starting cash to $${txn.amount}`;
      break;
    case "add-player":
      text = `${time} · Added player ${txn.note}`;
      break;
    case "remove-player":
      text = `${time} · Removed player ${txn.note}`;
      break;
    case "reset":
      text = `${time} · New game`;
      break;
    default:
      text = `${time} · Action`;
  }

  return <div className="text-slate-700">{text}</div>;
}
