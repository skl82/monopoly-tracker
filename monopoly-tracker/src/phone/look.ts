import { COLORS, getProperty, isMortgaged, type ColorKey, type GameState } from "../game/rules.ts";
import type { PhoneAction } from "../game/table.ts";

export type Send = (action: PhoneAction) => void;

/** Railroads are near-black on the board, which disappears on this screen. */
export const bandColor = (color: ColorKey) => (color === "railroad" ? "#e5e5ea" : COLORS[color].hex);

export const propertyColor = (name: string) => bandColor(getProperty(name)!.color);

/** These band colors are too light for white text. */
export const LIGHT: ColorKey[] = ["light-blue", "orange", "yellow"];

/** "1st", "2nd" and so on. */
export function ordinal(n: number) {
  const end = { one: "st", two: "nd", few: "rd" }[new Intl.PluralRules("en", { type: "ordinal" }).select(n) as "one" | "two" | "few"] ?? "th";
  return `${n}${end}`;
}

/** Board order, which keeps the colors together. */
export const boardOrder = (names: string[]) => {
  const order = Object.keys(COLORS) as ColorKey[];
  return [...names].sort((a, b) => order.indexOf(getProperty(a)!.color) - order.indexOf(getProperty(b)!.color));
};

export const rowFill = (game: GameState, name: string) => (isMortgaged(game, name) ? "bg-red-900" : "bg-white/5");
