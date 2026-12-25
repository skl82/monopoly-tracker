// Pieces the phone's windows share.

export function Sheet({ title, note, color, footer, onClose, children }: { title: string; note?: string; color?: string; /** Stays in view under what scrolls. */ footer?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-[2rem] bg-[#2c2c2e] p-5 pb-8 sm:max-h-full sm:rounded-[2rem] sm:pb-5" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {color && <span className="h-10 w-2.5 shrink-0 rounded-full" style={{ background: color }} />}
            <div className="min-w-0">
              <h2 className="text-xl font-bold leading-tight">{title}</h2>
              {note && <p className="text-sm text-white/60">{note}</p>}
            </div>
          </div>
          <button className="-mr-1 -mt-1 h-10 w-10 shrink-0 rounded-full bg-white/10 text-white/70" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="no-scrollbar min-h-0 overflow-y-auto overscroll-contain rounded-xl">{children}</div>
        {footer && <div className="shrink-0 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Green houses and a red hotel, like the pieces. */
export const Pips = ({ level }: { level: number }) =>
  level === 0 ? null : (
    <span className="flex gap-0.5" aria-label={level === 5 ? "Hotel" : `${level} ${level === 1 ? "house" : "houses"}`}>
      {level === 5 ? <Pip wide /> : Array.from({ length: level }, (_, i) => <Pip key={i} />)}
    </span>
  );

const Pip = ({ wide = false }: { wide?: boolean }) => <span className={`h-2 rounded-[2px] ring-1 ring-black/40 ${wide ? "w-5 bg-red-500" : "w-2 bg-emerald-400"}`} />;

export function Move({ label, price, off, wide = false, onClick }: { label: string; price: string; off: boolean; /** Takes the whole row. */ wide?: boolean; onClick: () => void }) {
  return (
    <button className={`flex h-16 flex-col items-center justify-center rounded-2xl bg-white/10 px-1 font-bold disabled:opacity-40 ${wide ? "col-span-full text-lg" : "text-sm"}`} disabled={off} onClick={onClick}>
      {label}
      <span className="text-xs font-medium text-white/60">{price}</span>
    </button>
  );
}

/** Two or more choices side by side, one of them on. */
export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string; off?: boolean }[]; value: T; onChange: (next: T) => void }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col rounded-2xl bg-black/40 p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} className={`h-10 rounded-xl font-bold disabled:opacity-40 ${o.value === value ? "bg-white text-black" : "text-white/70"}`} aria-pressed={o.value === value} disabled={o.off} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const icon = { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", className: "h-4 w-4 shrink-0" } as const;
export const CashIcon = () => <svg {...icon} aria-label="Cash"><rect x="2" y="5" width="16" height="10" rx="2" /><circle cx="10" cy="10" r="2.2" /></svg>;
export const DeedIcon = () => <svg {...icon} aria-label="Properties"><rect x="4" y="2.5" width="12" height="15" rx="1.5" /><path d="M4 7h12M7.5 11h5M7.5 14h5" /></svg>;
export const HouseIcon = () => <svg {...icon} aria-label="Houses and hotels"><path d="M3 9.5 10 3.5l7 6M5 8.5V16h10V8.5" /></svg>;

/** Up, down, or a line for no change. */
export function Trend({ by }: { by: number }) {
  if (by === 0) return <span className="text-white/60" aria-label="No change">–</span>;
  return <span className={by > 0 ? "text-emerald-300" : "text-red-300"} aria-label={by > 0 ? "Up" : "Down"}>{by > 0 ? "▲" : "▼"}</span>;
}
