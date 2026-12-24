// Introduces a phone to the banker's browser. After that the two talk directly.
// Speaks the PeerServer protocol (https://github.com/peers/peerjs-server), so it works with
// the free public server or one you run yourself with `npx peer --port 9000`.

/** Set VITE_SIGNAL_URL to use your own server, for example ws://192.168.1.20:9000/peerjs */
export const SIGNAL_URL: string = import.meta.env?.VITE_SIGNAL_URL || "wss://0.peerjs.com/peerjs";

/**
 * The public server hangs up on an OFFER or ANSWER that doesn't have PeerJS's own fields, so ours carry
 * them too. The session description there is an empty stand-in. The real one is sealed in `payload.box`.
 */
export const withPeerFields = (type: "OFFER" | "ANSWER", payload: object) => ({
  ...payload,
  type: "data",
  connectionId: CONNECTION_ID,
  label: CONNECTION_ID,
  reliable: true,
  serialization: "json",
  browser: "unknown",
  sdp: { type: type.toLowerCase(), sdp: "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n" },
});
const CONNECTION_ID = "dc_game";

const HEARTBEAT_MS = 5_000;
const RETRY_MS = 3_000;

export type SignalMessage = { type: string; src?: string; payload?: unknown };

export class Signal {
  private socket: WebSocket | null = null;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  private readonly address: string;
  private readonly onMessage: (message: SignalMessage) => void;
  private readonly onUp: (up: boolean) => void;

  constructor(url: string, id: string, token: string, onMessage: (message: SignalMessage) => void, onUp: (up: boolean) => void) {
    this.address = `${url}?${new URLSearchParams({ key: "peerjs", id, token, version: "1.5.5" })}`;
    this.onMessage = onMessage;
    this.onUp = onUp;
    this.connect();
  }

  private connect() {
    const socket = new WebSocket(this.address);
    this.socket = socket;
    socket.onmessage = (event) => {
      let message: SignalMessage;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (this.closed || this.socket !== socket) return;
      if (message.type === "ERROR" || message.type === "ID-TAKEN") socket.close();
      else if (message.type !== "OPEN") this.onMessage(message);
    };
    // Not the server's OPEN message: it skips that when the same name reconnects, as after a page refresh.
    socket.onopen = () => {
      this.onUp(true);
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.raw({ type: "HEARTBEAT" }), HEARTBEAT_MS);
    };
    socket.onclose = () => {
      if (this.closed || this.socket !== socket) return;
      clearInterval(this.heartbeat);
      this.onUp(false);
      this.retry = setTimeout(() => this.connect(), RETRY_MS);
    };
  }

  private raw(message: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  send(type: "OFFER" | "ANSWER", to: string, payload: object) {
    this.raw({ type, dst: to, payload: withPeerFields(type, payload) });
  }

  close() {
    this.closed = true;
    clearInterval(this.heartbeat);
    clearTimeout(this.retry);
    this.socket?.close();
  }
}
