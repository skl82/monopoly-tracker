import type { PhoneAction, PhoneView } from "../game/table.ts";

export type ToPhone =
  | { t: "view"; view: PhoneView }
  | { t: "result"; n: number; ok: boolean; reason?: string }
  | { t: "note"; text: string }
  /** Replaces the scanned code, which stops working once the phone says it has this. */
  | ({ t: "pass" } & Credential)
  /** This player's code was replaced or the player was removed. Don't reconnect. */
  | { t: "bye"; reason: string }
  | { t: "ping" };

export type ToBanker = { t: "act"; n: number; action: PhoneAction } | { t: "pong" } | { t: "kept" };

/** The handshake, sealed inside each signal payload. */
export type Handshake = { n: string; sdp: string };

export const PING_MS = 4_000;
export const SILENT_MS = 13_000;

export const offerPurpose = (bankerId: string) => `offer:${bankerId}`;
export const answerPurpose = (bankerId: string) => `answer:${bankerId}`;

/** Gets one player's phone in. `seat` is sent in the open to say which key to try, `key` never is. */
export type Credential = { seat: string; key: string };

/** What a QR code holds, after the # so it never reaches a web server. */
export type JoinCode = { bankerId: string } & Credential;

export const joinHash = (code: JoinCode) => `#join=${code.bankerId}.${code.seat}.${code.key}`;

export function readJoinHash(hash: string): JoinCode | null {
  const m = hash.match(/^#join=([a-z2-7]{10,40})\.([a-z2-7]{4,40})\.([A-Za-z0-9_-]{22})$/);
  return m ? { bankerId: m[1], seat: m[2], key: m[3] } : null;
}

/** All candidates up front, in one message, so there's a single thing to seal and filter. */
export function gatherDone(pc: RTCPeerConnection, maxMs = 2_500): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const timer = setTimeout(resolve, maxMs);
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState !== "complete") return;
      clearTimeout(timer);
      resolve();
    });
  });
}
