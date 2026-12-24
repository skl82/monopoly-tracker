import type { Phones } from "./usePhones";

/** Laptop only, or open to phones. Laptop only contacts nothing and drops any phones and their codes. */
export default function DeviceToggle({ phones, onOpenCodes }: { phones: Phones; onOpenCodes: () => void }) {
  const count = phones.joined.length;
  const style = (chosen: boolean) => `inline-flex items-center gap-1 rounded px-2 py-1 font-semibold ${chosen ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`;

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
      <button className={style(!phones.on)} aria-label="Laptop only" aria-pressed={!phones.on} onClick={laptopOnly} title="Laptop only. Phones are disconnected and their codes stop working">
        <LaptopIcon />
      </button>
      <button className={style(phones.on)} aria-label={count > 0 ? `Phones, ${count} joined` : "Phones"} aria-pressed={phones.on} onClick={withPhones} title={phones.on ? "Phones. Show the players' codes" : "Phones. Let players on this Wi-Fi join from their phones"}>
        <PhonesIcon />
        {count > 0 && <span className="tabular-nums">{count}</span>}
      </button>
    </div>
  );
}

const icon = { height: 18, fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const LaptopIcon = () => (
  <svg {...icon} width={22} viewBox="0 0 24 20">
    <rect x="4.5" y="3" width="15" height="10.5" rx="1.5" />
    <path d="M2 17h20" />
  </svg>
);

/** Three phones side by side. */
const PhonesIcon = () => (
  <svg {...icon} width={29} strokeWidth={1.5} viewBox="0 0 32 20">
    <rect x="1.5" y="4" width="7.5" height="13" rx="1.5" />
    <rect x="12" y="1.5" width="8" height="15.5" rx="1.5" />
    <rect x="23" y="4" width="7.5" height="13" rx="1.5" />
    <path d="M4.75 14.25h1M15.5 14.25h1M26.25 14.25h1" />
  </svg>
);
