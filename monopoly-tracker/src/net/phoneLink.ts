// The phone's end: joins with a scanned code and keeps trying if the connection drops.

import type { PhoneAction } from "../game/table.ts";
import { keepLocalCandidates } from "./localOnly.ts";
import { SILENT_MS, answerPurpose, gatherDone, offerPurpose, type Handshake, type JoinCode, type ToBanker, type ToPhone } from "./messages.ts";
import { newId, open, seal } from "./seal.ts";
import { Signal, type SignalMessage } from "./signal.ts";

export type PhoneStatus = { state: "joining" | "joined" | "retrying" | "stopped"; reason?: string };

export type PhoneLinkEvents = {
  onStatus: (status: PhoneStatus) => void;
  onMessage: (message: ToPhone) => void;
};

const JOIN_MS = 15_000;
const RETRY_MS = 2_500;
/** Then the phone forgets the game and asks for a new code, rather than calling forever. */
const MAX_TRIES = 5;

export class PhoneLink {
  private readonly url: string;
  /** Starts as the scanned code. Once in, the banker swaps it for a pass that only this page holds. */
  private code: JoinCode;
  private readonly events: PhoneLinkEvents;
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private signal: Signal | null = null;
  private joinTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly watch: ReturnType<typeof setInterval>;
  private lastHeard = 0;
  private stopped = false;
  private failedTries = 0;
  private nextAction = 1;

  constructor(url: string, code: JoinCode, events: PhoneLinkEvents) {
    this.url = url;
    this.code = code;
    this.events = events;
    this.watch = setInterval(() => {
      if (this.channel?.readyState === "open" && Date.now() - this.lastHeard > SILENT_MS) this.lost("Lost the banker's browser.");
    }, 2_000);
    events.onStatus({ state: "joining" });
    void this.join();
  }

  /** Sends a request and returns its number. The banker's browser answers with a matching result. */
  act(action: PhoneAction): number | null {
    if (this.channel?.readyState !== "open") return null;
    const n = this.nextAction++;
    this.send({ t: "act", n, action });
    return n;
  }

  /** Phones drop the connection when the screen locks. Call this when the page is back in view. */
  wake() {
    if (this.stopped) return;
    this.failedTries = 0;
    if (this.channel?.readyState !== "open" || Date.now() - this.lastHeard > SILENT_MS) this.lost();
  }

  close() {
    this.stopped = true;
    clearInterval(this.watch);
    this.reset();
  }

  private send(message: ToBanker) {
    if (this.channel?.readyState === "open") this.channel.send(JSON.stringify(message));
  }

  private reset() {
    clearTimeout(this.joinTimer);
    clearTimeout(this.retryTimer);
    this.signal?.close();
    this.signal = null;
    const { pc, channel } = this;
    this.pc = null;
    this.channel = null;
    if (channel) channel.onopen = channel.onmessage = channel.onclose = null;
    pc?.close();
  }

  private lost(reason?: string) {
    if (this.stopped) return;
    this.reset();
    this.failedTries += 1;
    if (this.failedTries > MAX_TRIES) return this.stop(`${reason ?? "Couldn't reconnect."} Scan a new code to join again.`);
    this.events.onStatus({ state: "retrying", reason });
    this.retryTimer = setTimeout(() => void this.join(), RETRY_MS);
  }

  private stop(reason: string) {
    this.close();
    this.events.onStatus({ state: "stopped", reason });
  }

  private async join() {
    const { bankerId, seat, key } = this.code;
    let answered = false;
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      this.pc = pc;
      this.openChannel(pc);
      await pc.setLocalDescription(await pc.createOffer());
      await gatherDone(pc);
      if (this.pc !== pc) return;

      const local = keepLocalCandidates(pc.localDescription!.sdp);
      if (local.count === 0) return this.lost("This phone isn't on Wi-Fi, or its browser is blocking local connections.");
      const n = newId();
      const box = seal(key, offerPurpose(bankerId), { n, sdp: local.sdp } satisfies Handshake);

      const onSignal = async (message: SignalMessage) => {
        if (message.src !== bankerId || this.pc !== pc || answered) return;
        if (message.type === "EXPIRE") return this.lost("The banker's browser isn't open, or phones are switched off there.");
        if (message.type !== "ANSWER") return;
        const payload = message.payload as { gone?: unknown; box?: unknown } | null;
        if (payload?.gone) return this.stop("This code was already used or replaced. Scan the one on the banker's screen now.");
        const answer = open(key, answerPurpose(bankerId), payload?.box) as Handshake | null;
        if (!answer || answer.n !== n || typeof answer.sdp !== "string") return;
        answered = true;
        await pc.setRemoteDescription({ type: "answer", sdp: keepLocalCandidates(answer.sdp).sdp });
      };
      this.signal = new Signal(
        this.url,
        newId(),
        newId(),
        (message) => void onSignal(message).catch(() => this.lost("Couldn't connect.")),
        (up) => up && !answered && this.signal?.send("OFFER", bankerId, { seat, box })
      );
      this.joinTimer = setTimeout(
        () =>
          this.lost(
            answered
              ? "Found the game, but this Wi-Fi won't connect the two devices. Check you're both on the same network. Guest networks often block this."
              : "Couldn't reach the banker's browser. Check the internet connection."
          ),
        JOIN_MS
      );
    } catch (e) {
      console.error("Join failed", e);
      this.lost("This browser couldn't start a connection.");
    }
  }

  private openChannel(pc: RTCPeerConnection) {
    const channel = pc.createDataChannel("game");
    this.channel = channel;
    channel.onopen = () => {
      clearTimeout(this.joinTimer);
      this.lastHeard = Date.now();
      this.failedTries = 0;
      this.signal?.close(); // introduced, so the server's part is over
      this.signal = null;
      this.events.onStatus({ state: "joined" });
    };
    channel.onmessage = (event) => {
      this.lastHeard = Date.now();
      const message = JSON.parse(event.data) as ToPhone;
      if (message.t === "ping") this.send({ t: "pong" });
      else if (message.t === "pass") {
        this.code = { bankerId: this.code.bankerId, seat: message.seat, key: message.key };
        this.send({ t: "kept" });
      } else if (message.t === "bye") this.stop(message.reason);
      else this.events.onMessage(message);
    };
    channel.onclose = () => this.lost("Lost the banker's browser.");
  }
}
