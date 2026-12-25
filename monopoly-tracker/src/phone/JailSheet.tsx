import { JAIL_FINE, JAIL_ROLLS, money } from "../game/rules.ts";
import type { JailMove, PhoneView } from "../game/table.ts";
import type { Send } from "./look.ts";
import { Sheet } from "./parts";

/** Stays up while a player is in jail. Closing it only tucks it away behind the Jail button, since they can still trade, build and mortgage. */
export default function JailSheet({ me, noRent, locked, send, onRaise, onClose }: { me: PhoneView["me"]; /** This game's rules stop rent for anyone in jail. */ noRent: boolean; locked: boolean; send: Send; onRaise: () => void; onClose: () => void }) {
  const go = (how: JailMove) => send({ do: "jail", how });
  const button = (label: string, sub: string, onClick: () => void, main = false) => (
    <button className={`flex min-h-16 flex-col items-center justify-center rounded-2xl px-3 py-2 text-center font-bold leading-tight disabled:opacity-40 ${main ? "bg-[#0a84ff]" : "bg-white/10"}`} disabled={locked} onClick={onClick}>
      {label}
      <span className={`text-xs font-medium ${main ? "text-white/80" : "text-white/60"}`}>{sub}</span>
    </button>
  );
  if (me.jail === undefined)
    return (
      <Sheet title="Going to jail?" note={`Go straight there. Don't pass GO, and don't collect $200. Your turn ends, even if you rolled doubles.${noRent ? " You can't collect rent until you're out." : ""}`} onClose={onClose}>
        <div className="grid">{button("I'm in jail", "Your choices show up here", () => {
          go("in");
          onClose();
        }, true)}</div>
      </Sheet>
    );

  const turn = me.jail + 1;
  const last = turn >= JAIL_ROLLS;
  const short = me.cash < JAIL_FINE;
  const fine = (how: JailMove) => (short ? onRaise() : go(how));
  return (
    <Sheet
      title={`In jail, turn ${turn} of ${JAIL_ROLLS}`}
      note={last ? `You have to roll this time. Without doubles you pay ${money(JAIL_FINE)} and move what you rolled.` : `On your turn, pay ${money(JAIL_FINE)} before you roll, or roll for doubles.`}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-2">
        {!last && button(`Pay ${money(JAIL_FINE)}`, short ? `You have ${money(me.cash)}. Raise the rest` : "Then roll and move", () => fine("pay"), true)}
        {button("Rolled doubles", "Out free. Move it, no extra roll", () => go("doubles"), last)}
        {last ? button("No doubles", short ? `You have ${money(me.cash)}. Raise the rest` : `Pay ${money(JAIL_FINE)} and move that roll`, () => fine("missed")) : button("No doubles", "Stay in, your turn is over", () => go("missed"))}
        {button("Use a card", "Get Out of Jail Free, then roll", () => go("card"))}
      </div>
      <p className="mt-3 text-sm text-white/60">{noRent ? "You can't collect rent until you're out, but you can still trade, build and mortgage." : "You can still collect rent, trade, build and mortgage from here."}</p>
    </Sheet>
  );
}
