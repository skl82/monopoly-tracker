import type { Phones } from "./usePhones";

/** Laptop only, or open to phones. Laptop only contacts nothing and drops any phones and their codes. */
export default function DeviceToggle({ phones, onOpenCodes }: { phones: Phones; onOpenCodes: () => void }) {
  const count = phones.joined.length;
  const style = (chosen: boolean) => `whitespace-nowrap rounded px-2 py-1 font-semibold ${chosen ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`;

  const laptopOnly = () => {
    if (!phones.on) return;
    if (count > 0 && !confirm(`Disconnect ${count === 1 ? "1 phone" : `${count} phones`}? Everyone will need a new code to join again.`)) return;
    phones.setOn(false);
  };
  const withPhones = () => {
    if (!phones.on) phones.setOn(true);
    onOpenCodes();
  };

  return (
    <div className="inline-flex rounded-md bg-slate-200 p-0.5 text-xs" role="group" aria-label="Who can play from">
      <button className={style(!phones.on)} aria-pressed={!phones.on} onClick={laptopOnly} title="Only this browser. Phones are disconnected and their codes stop working">
        Laptop only
      </button>
      <button className={style(phones.on)} aria-pressed={phones.on} onClick={withPhones} title={phones.on ? "Show the players' codes" : "Let players on this Wi-Fi join from their phones"}>
        Phones{count > 0 ? ` · ${count}` : ""}
      </button>
    </div>
  );
}
