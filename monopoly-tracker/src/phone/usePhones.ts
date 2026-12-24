import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Player } from "../game/rules.ts";
import { parseAction, type PhoneAction, type PhoneView, type TableOutcome } from "../game/table.ts";
import { BankerLink, newSeat, type Seat } from "../net/bankerLink.ts";
import { joinHash } from "../net/messages.ts";
import { newId } from "../net/seal.ts";
import { SIGNAL_URL } from "../net/signal.ts";

// Codes live in this tab's memory and nowhere else. Closing or refreshing the tab, starting a
// new game or switching phones off ends the session, and everyone scans a new code next time.
type Session = { on: boolean; id: string; token: string; seats: Seat[] };

const newSession = (on = false): Session => ({ on, id: newId(), token: newId(), seats: [] });

/** One seat for each player still in the game, keeping the codes that already exist. */
function seatsFor(players: Player[], seats: Seat[]): Seat[] {
  const next = players.map((p) => seats.find((s) => s.playerId === p.id) ?? newSeat(p.id));
  return next.length === seats.length && next.every((s, i) => s === seats[i]) ? seats : next;
}

/** Where phones load the site from. On a laptop's own dev server that's its Wi-Fi address, not localhost. */
function siteAddress(): string {
  const { hostname, origin, port, pathname } = window.location;
  const onThisLaptop = hostname === "localhost" || hostname === "127.0.0.1";
  return (onThisLaptop && __LAN_ADDRESS__ ? `http://${__LAN_ADDRESS__}:${port}` : origin) + pathname;
}

export type Phones = ReturnType<typeof usePhones>;

export function usePhones(options: {
  players: Player[];
  onAction: (playerId: string, action: PhoneAction) => TableOutcome;
  viewOf: (playerId: string) => PhoneView | null;
}) {
  const [session, setSession] = useState(newSession);
  const [link, setLink] = useState<{ reachable: boolean; joined: string[] }>({ reachable: false, joined: [] });
  const linkRef = useRef<BankerLink | null>(null);
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const { players } = options;
  const seats = seatsFor(players, session.seats);
  if (seats !== session.seats) setSession({ ...session, seats });

  const sendView = useCallback((playerId: string) => {
    const view = latest.current.viewOf(playerId);
    if (view) linkRef.current?.send(playerId, { t: "view", view });
  }, []);

  const { on, id, token } = session;
  const seatsRef = useRef(seats);
  useLayoutEffect(() => {
    seatsRef.current = seats;
    linkRef.current?.setSeats(seats);
  }, [seats]);

  // Nothing leaves this browser until the banker switches phones on.
  useEffect(() => {
    if (!on) return;
    const banker = new BankerLink(SIGNAL_URL, id, token, seatsRef.current, {
      onChange: setLink,
      onSeat: (seat) => setSession((s) => ({ ...s, seats: s.seats.map((x) => (x.id === seat.id ? seat : x)) })),
      onJoined: sendView,
      onMessage: (playerId, raw) => {
        const message = raw as { t?: unknown; n?: unknown; action?: unknown };
        if (message?.t !== "act" || typeof message.n !== "number") return;
        const action = parseAction(message.action);
        const outcome = action ? latest.current.onAction(playerId, action) : { ok: false as const, reason: "The banker's browser didn't understand that." };
        banker.send(playerId, { t: "result", n: message.n, ok: outcome.ok, reason: outcome.ok ? undefined : outcome.reason });
      },
    });
    linkRef.current = banker;
    const end = () => {
      banker.close();
      setSession(newSession()); // in case the browser brings this page back from its cache
    };
    window.addEventListener("pagehide", end);
    return () => {
      window.removeEventListener("pagehide", end);
      linkRef.current = null;
      banker.close();
      setLink({ reachable: false, joined: [] });
    };
  }, [on, id, token, sendView]);

  return {
    on,
    reachable: link.reachable,
    joined: link.joined,
    /** Either way it's a new session, so codes from an earlier one never work again. */
    setOn: useCallback((next: boolean) => setSession(newSession(next)), []),
    /** Replaces a player's code. Whoever was using the old one is disconnected. */
    newCode: (playerId: string) => setSession((s) => ({ ...s, seats: s.seats.map((x) => (x.playerId === playerId ? newSeat(playerId) : x)) })),
    linkFor: (playerId: string) => {
      const seat = seats.find((s) => s.playerId === playerId);
      return seat ? siteAddress() + joinHash({ bankerId: id, ...seat.code }) : null;
    },
    notify: useCallback((playerId: string, text: string) => linkRef.current?.send(playerId, { t: "note", text }), []),
    refresh: useCallback(() => latest.current.players.forEach((p) => sendView(p.id)), [sendView]),
  };
}
