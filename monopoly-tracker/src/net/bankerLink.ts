// The banker's end: answers phones that hold a valid code, one live connection per player.

import { isLocalAddress, keepLocalCandidates } from "./localOnly.ts";
import { PING_MS, SILENT_MS, answerPurpose, gatherDone, offerPurpose, type Credential, type Handshake, type ToPhone } from "./messages.ts";
import { RateLimit } from "./rateLimit.ts";
import { newId, newKey, open, seal } from "./seal.ts";
import { Signal, type SignalMessage } from "./signal.ts";

/** One player's place. The code on screen works once, then the phone that used it holds a pass of its own. */
export type Seat = { playerId: string; id: string; code: Credential; pass?: Credential & { /** Key of the code it was given for. */ from: string } };

const newCredential = (): Credential => ({ seat: newId(8), key: newKey() });
export const newSeat = (playerId: string): Seat => ({ playerId, id: newId(), code: newCredential() });

/** The seat with its code replaced, if a phone has already used it. */
export const retireCode = (seat: Seat): Seat => (seat.pass?.from === seat.code.key ? { ...seat, code: newCredential() } : seat);

// Far more than anyone taps, since the phone view waits for each answer. Extras are dropped, so a
// tampered phone can't freeze the banker's page. Both are per player and outlast a reconnect.
const BURST = 10;
const EVERY_MS = 1_000;

type Link = { pc: RTCPeerConnection; channel: RTCDataChannel; lastHeard: number };

export type BankerLinkEvents = {
  /** Raw message from a phone. `playerId` comes from the code it joined with. */
  onMessage: (playerId: string, message: unknown) => void;
  onJoined: (playerId: string) => void;
  /** This player's seat changed: a code was used up, or a phone was given its pass. */
  onSeat: (seat: Seat) => void;
  onChange: (state: { reachable: boolean; joined: string[] }) => void;
};

export class BankerLink {
  private readonly id: string;
  private readonly signal: Signal;
  private readonly events: BankerLinkEvents;
  private readonly links = new Map<string, Link>();
  private readonly pending = new Map<string, RTCPeerConnection>();
  private readonly moves = new RateLimit(BURST, EVERY_MS);
  private readonly joins = new RateLimit(BURST, EVERY_MS);
  private readonly timer: ReturnType<typeof setInterval>;
  private seats: Seat[];
  private reachable = false;

  constructor(url: string, id: string, token: string, seats: Seat[], events: BankerLinkEvents) {
    this.id = id;
    this.seats = seats;
    this.events = events;
    this.signal = new Signal(
      url,
      id,
      token,
      (message) => void this.onSignal(message).catch((e) => console.error("Phone couldn't join", e)),
      (up) => {
        this.reachable = up;
        this.changed();
      }
    );
    this.timer = setInterval(() => this.checkLinks(), PING_MS);
  }

  /** Phones whose seat is gone are disconnected straight away. */
  setSeats(seats: Seat[]) {
    const old = this.seats;
    this.seats = seats;
    for (const was of old) {
      if (seats.some((s) => s.id === was.id)) continue;
      this.send(was.playerId, { t: "bye", reason: "This code no longer works. Ask the banker for a new one." });
      this.drop(was.playerId);
    }
  }

  send(playerId: string, message: ToPhone) {
    const channel = this.links.get(playerId)?.channel;
    if (channel?.readyState === "open") channel.send(JSON.stringify(message));
  }

  close() {
    clearInterval(this.timer);
    this.signal.close();
    for (const playerId of this.links.keys()) this.send(playerId, { t: "bye", reason: "The banker ended this session. Scan a new code to join again." });
    for (const playerId of [...this.links.keys(), ...this.pending.keys()]) this.drop(playerId);
  }

  private update(seat: Seat) {
    if (this.seats.includes(seat)) return;
    this.seats = this.seats.map((s) => (s.id === seat.id ? seat : s));
    this.events.onSeat(seat);
  }

  private changed() {
    this.events.onChange({ reachable: this.reachable, joined: [...this.links.keys()] });
  }

  private drop(playerId: string) {
    const link = this.links.get(playerId);
    this.links.delete(playerId);
    // Give a last message a moment to leave before the connection closes.
    if (link) setTimeout(() => link.pc.close(), 300);
    this.pending.get(playerId)?.close();
    this.pending.delete(playerId);
    if (link) this.changed();
  }

  private checkLinks() {
    for (const [playerId, link] of this.links) {
      if (link.channel.readyState !== "open" || Date.now() - link.lastHeard > SILENT_MS) this.drop(playerId);
      else this.send(playerId, { t: "ping" });
    }
  }

  private async onSignal(message: SignalMessage) {
    if (message.type !== "OFFER" || !message.src) return;
    const payload = message.payload as { seat?: unknown; box?: unknown } | null;
    const holds = (c?: Credential) => !!c && c.seat === payload?.seat;
    const seat = this.seats.find((s) => holds(s.code) || holds(s.pass));
    const used = seat && (holds(seat.code) ? seat.code : seat.pass);
    if (!seat || !used) return this.signal.send("ANSWER", message.src, { gone: true });

    // Nothing happens until the message opens with this player's key.
    const offer = open(used.key, offerPurpose(this.id), payload?.box) as Handshake | null;
    if (!offer || typeof offer.sdp !== "string") return;
    if (!this.joins.allow(seat.playerId)) return;
    const remote = keepLocalCandidates(offer.sdp);

    this.pending.get(seat.playerId)?.close();
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pending.set(seat.playerId, pc);
    pc.ondatachannel = ({ channel }) => this.onChannel(seat, used, pc, channel);

    await pc.setRemoteDescription({ type: "offer", sdp: remote.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await gatherDone(pc);
    const answer: Handshake = { n: offer.n, sdp: keepLocalCandidates(pc.localDescription!.sdp).sdp };
    this.signal.send("ANSWER", message.src, { box: seal(used.key, answerPurpose(this.id), answer) });

    setTimeout(() => {
      if (this.pending.get(seat.playerId) !== pc) return;
      this.pending.delete(seat.playerId);
      pc.close();
    }, 20_000);
  }

  private onChannel({ id, playerId }: Seat, used: Credential, pc: RTCPeerConnection, channel: RTCDataChannel) {
    const current = () => this.seats.find((s) => s.id === id);
    const start = async () => {
      if (await usesPublicRoute(pc)) return pc.close();
      // Looked up again: another phone may have used the code since this one asked.
      const seat = current();
      const withCode = seat?.code.key === used.key;
      if (this.pending.get(playerId) !== pc || !seat || !(withCode || seat.pass?.key === used.key)) return pc.close();
      this.pending.delete(playerId);
      const old = this.links.get(playerId);
      this.links.set(playerId, { pc, channel, lastHeard: Date.now() });
      // The newest scan of a code wins. The other device is told to stop, or it would reconnect and take the seat back.
      if (old) {
        const bye: ToPhone = { t: "bye", reason: "Someone joined as you on another device or tab. Scan the code on the banker's screen to play from here." };
        if (old.channel.readyState === "open") old.channel.send(JSON.stringify(bye));
        setTimeout(() => old.pc.close(), 300);
      }
      if (withCode) {
        const pass = newCredential();
        this.update({ ...seat, pass: { ...pass, from: used.key } });
        this.send(playerId, { t: "pass", ...pass });
      } else this.update(retireCode(seat)); // it came back with its pass, so it has it
      this.changed();
      this.events.onJoined(playerId);
    };
    channel.onmessage = (event) => {
      const link = this.links.get(playerId);
      if (link?.channel !== channel || typeof event.data !== "string" || event.data.length > 2_000) return;
      link.lastHeard = Date.now();
      try {
        const message: unknown = JSON.parse(event.data);
        const type = (message as { t?: unknown } | null)?.t;
        const seat = current();
        if (type === "kept") return seat && this.update(retireCode(seat));
        if (type !== "pong" && this.moves.allow(playerId)) this.events.onMessage(playerId, message);
      } catch {
        // Not JSON, so not from our phone view.
      }
    };
    channel.onclose = () => {
      if (this.links.get(playerId)?.channel === channel) this.drop(playerId);
    };
    if (channel.readyState === "open") void start();
    else channel.onopen = () => void start();
  }
}

/** Second look once connected. Browsers may hide the address, and then the filter above is the check. */
async function usesPublicRoute(pc: RTCPeerConnection): Promise<boolean> {
  try {
    const stats = [...((await pc.getStats()) as unknown as Map<string, Record<string, unknown>>).values()];
    const inUse = stats.filter((s) => s.type === "candidate-pair" && s.nominated && s.state === "succeeded");
    return inUse.some((pair) => {
      const remote = stats.find((s) => s.id === pair.remoteCandidateId);
      const address = remote?.address;
      return remote?.candidateType === "relay" || (typeof address === "string" && address !== "" && !isLocalAddress(address));
    });
  } catch {
    return false;
  }
}
