type Theme = "light" | "dark";

/** One button that flips between light and dark. The icon is what you'd switch to. */
export default function ThemeToggle({ theme, onChange, className }: { theme: Theme; onChange: (theme: Theme) => void; className: string }) {
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button className={`inline-flex items-center justify-center bg-surface ring-1 ring-slate-200 hover:bg-slate-100 ${className}`} onClick={() => onChange(next)} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {next === "dark" ? (
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}
