// These read their values from src/index.css, where dark mode swaps them.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`
const tokens = (color, shades) => Object.fromEntries(shades.map((s) => [s, token(`${color}-${s}`)]))

const lines = {
  slate: tokens('slate', [200, 300]),
  rose: tokens('rose', [200]),
  amber: tokens('amber', [200, 300]),
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // bg-slate-800 and 900 stay dark in both modes: they sit behind white text and dim the page.
      backgroundColor: {
        surface: token('surface'),
        slate: tokens('slate', [50, 100, 200]),
        rose: tokens('rose', [50]),
        amber: tokens('amber', [50, 100, 200]),
        blue: tokens('blue', [50]),
        emerald: tokens('emerald', [50]),
      },
      gradientColorStops: { surface: token('surface') },
      textColor: {
        slate: tokens('slate', [400, 500, 700, 800, 900]),
        rose: { 600: token('rose-ink') },
        emerald: { 600: token('emerald-ink'), 700: token('emerald-ink-strong') },
      },
      borderColor: lines,
      ringColor: lines,
      divideColor: lines,
    },
  },
  plugins: [],
}
