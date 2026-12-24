// Each player's QR code carries a random key. The handshake is encrypted with it, so the
// introduction server can't read or change it, and a message that opens with a player's
// key can only have come from someone who has that player's code.
// (A small library rather than crypto.subtle, which browsers switch off on plain http,
// and that is how phones load the site when it runs from `npm run dev:phones`.)

import { gcm } from "@noble/ciphers/aes.js";

const toText = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const toBytes = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

/** 128 random bits. */
export const newKey = () => toText(random(16));

/** Letters and digits only, which is what the introduction server accepts as a name. */
export const newId = (length = 20) => {
  const letters = "abcdefghijklmnopqrstuvwxyz234567";
  return Array.from(random(length), (b) => letters[b % 32]).join("");
};

/** `purpose` ties a message to its direction and game, so it can't be replayed as something else. */
export function seal(key: string, purpose: string, value: unknown): string {
  const nonce = random(12);
  const body = gcm(toBytes(key), nonce, new TextEncoder().encode(purpose)).encrypt(new TextEncoder().encode(JSON.stringify(value)));
  const out = new Uint8Array(nonce.length + body.length);
  out.set(nonce);
  out.set(body, nonce.length);
  return toText(out);
}

/** The value, or null if it wasn't sealed with this key for this purpose. */
export function open(key: string, purpose: string, sealed: unknown): unknown {
  if (typeof sealed !== "string" || sealed.length > 20_000) return null;
  try {
    const bytes = toBytes(sealed);
    const body = gcm(toBytes(key), bytes.slice(0, 12), new TextEncoder().encode(purpose)).decrypt(bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}
