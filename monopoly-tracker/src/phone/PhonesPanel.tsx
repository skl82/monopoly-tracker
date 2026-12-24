import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import type { Player } from "../game/rules.ts";
import type { Phones } from "./usePhones";

/** Shows each player their own code. Open while the game is open to phones. */
export default function PhonesPanel({ players, phones, onClose }: { players: Player[]; phones: Phones; onClose: () => void }) {
  const [showing, setShowing] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // One code on screen at a time, so nobody scans someone else's by accident.
  const current = players.find((p) => p.id === showing) ?? players.find((p) => !phones.joined.includes(p.id)) ?? players[0];
  const joined = !!current && phones.joined.includes(current.id);
  const link = current ? phones.linkFor(current.id) : null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      prompt("Copy this link", text);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-surface p-4 shadow-xl ring-1 ring-slate-200" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h2 className="text-lg font-semibold">Phones</h2>
          <button className="rounded-md px-2 py-1 text-slate-500 hover:text-slate-800" onClick={onClose} aria-label="Close phones">✕</button>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Phones need to be on the same Wi-Fi as this browser. A free public server (PeerJS) introduces them using messages it can't read, and the game itself goes straight between the devices. Keep this tab open.
        </p>

        {players.length === 0 && <p className="mt-4 text-sm text-slate-500">Add players first, then come back for their codes.</p>}
        {current && link && (
          <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
            <ul className="space-y-1">
              {players.map((p) => (
                <li key={p.id}>
                  <button
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ring-1 ${p.id === current.id ? "bg-blue-50 ring-blue-300" : "ring-slate-200 hover:bg-slate-50"}`}
                    onClick={() => {
                      setShowing(p.id);
                      setCopied(false);
                    }}
                  >
                    <span className="font-semibold">{p.name}</span>
                    <span className={`text-xs ${phones.joined.includes(p.id) ? "font-semibold text-emerald-600" : "text-slate-500"}`}>
                      {phones.joined.includes(p.id) ? "Joined" : "Not joined"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-col items-center gap-2">
              {joined ? (
                <div className="flex h-60 w-60 items-center justify-center rounded-lg bg-emerald-50 px-4 text-center text-sm font-semibold text-emerald-700">{current.name}'s phone is in the game.</div>
              ) : !phones.reachable ? (
                <div className="flex h-60 w-60 items-center justify-center rounded-lg bg-slate-50 px-4 text-center text-sm text-slate-500">Getting the code ready. This needs an internet connection.</div>
              ) : (
                <>
                  <QRCodeSVG value={link} size={240} marginSize={2} title={`Code for ${current.name}`} />
                  <div className="text-sm font-semibold">{current.name}, scan this</div>
                </>
              )}
              <div className="flex gap-2 text-xs">
                <button
                  className="rounded-md px-2 py-1 ring-1 ring-slate-200 hover:bg-slate-50"
                  onClick={() => void copy(link)}
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
                <button className="rounded-md px-2 py-1 ring-1 ring-slate-200 hover:bg-slate-50" onClick={() => phones.newCode(current.id)} title="The old code stops working and any phone using it is disconnected">
                  New code
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
