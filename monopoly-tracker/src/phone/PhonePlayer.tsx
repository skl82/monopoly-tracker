import { useCallback, useEffect, useRef, useState } from "react";
import { useKeepAwake } from "../keepAwake.ts";
import { newMoney, type MoneyChip, type PhoneAction, type PhoneView } from "../game/table.ts";
import type { JoinCode } from "../net/messages.ts";
import { PhoneLink, type PhoneStatus } from "../net/phoneLink.ts";
import { SIGNAL_URL } from "../net/signal.ts";
import PhoneScreen from "./PhoneScreen";

const ANSWER_MS = 6_000;
const CHIP_MS = 5_000;

/** Holds the connection. What it looks like is in PhoneScreen. */
export default function PhonePlayer({ code }: { code: JoinCode | null }) {
  const [status, setStatus] = useState<PhoneStatus>(code ? { state: "joining" } : { state: "stopped", reason: "Scan your code on the banker's screen to join again." });
  const [view, setView] = useState<PhoneView | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [chips, setChips] = useState<MoneyChip[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const link = useRef<PhoneLink | null>(null);
  const waiting = useRef<{ n: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  // While this player is in a game that isn't over. The view stays during a short reconnect and goes when it gives up.
  useKeepAwake(!!view && !view.me.out && view.others.some((p) => !p.out));

  const settle = useCallback(() => {
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = null;
    setBusy(false);
  }, []);

  useEffect(() => {
    if (!code) return;
    const phone = new PhoneLink(SIGNAL_URL, code, {
      onStatus: (next) => {
        setStatus(next);
        if (next.state !== "joined") settle();
        if (next.state === "stopped") setView(null);
      },
      onMessage: (m) => {
        if (m.t === "view") {
          setView(m.view);
          // Nothing drops on the first look, only what happens after it.
          const fresh = seen.current ? newMoney(seen.current, m.view.history) : [];
          seen.current = new Set(m.view.history.map((h) => h.id));
          if (fresh.length === 0) return;
          setChips((all) => [...fresh, ...all].slice(0, 3));
          setTimeout(() => setChips((all) => all.filter((c) => !fresh.some((f) => f.id === c.id))), CHIP_MS);
        } else if (m.t === "note") setMessage(m.text);
        else if (m.t === "result" && m.n === waiting.current?.n) {
          settle();
          if (!m.ok) setMessage(m.reason ?? "That didn't go through.");
        }
      },
    });
    link.current = phone;
    const onVisible = () => document.visibilityState === "visible" && phone.wake();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      phone.close();
      link.current = null;
    };
  }, [code, settle]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6_000);
    return () => clearTimeout(timer);
  }, [message]);

  const send = (action: PhoneAction) => {
    if (waiting.current) return;
    setMessage(null);
    const n = link.current?.act(action);
    if (!n) return setMessage("Not connected right now. Nothing was sent.");
    setBusy(true);
    waiting.current = {
      n,
      timer: setTimeout(() => {
        settle();
        setMessage("The banker's browser didn't answer. Check your money before trying again.");
      }, ANSWER_MS),
    };
  };

  if (!view)
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-2 bg-black px-6 text-center text-white">
        <h1 className="text-3xl font-bold">Monopoly Tracker</h1>
        <p className="font-semibold">{status.state === "stopped" ? "Not in the game" : "Joining the game"}</p>
        <p className="max-w-sm text-white/60">{status.reason ?? "Stay on the same Wi-Fi as the banker."}</p>
      </main>
    );
  return <PhoneScreen view={view} status={status} busy={busy} message={message} chips={chips} onDismiss={() => setMessage(null)} send={send} />;
}
