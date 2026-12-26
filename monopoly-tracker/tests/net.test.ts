import assert from "node:assert/strict";
import { test } from "node:test";
import { BankerLink, newSeat, type Seat } from "../src/net/bankerLink.ts";
import { isLocalAddress, keepLocalCandidates } from "../src/net/localOnly.ts";
import { answerPurpose, joinHash, offerPurpose, readJoinHash, type Credential } from "../src/net/messages.ts";
import { RateLimit } from "../src/net/rateLimit.ts";
import { newId, newKey, open, seal } from "../src/net/seal.ts";
import { withPeerFields } from "../src/net/signal.ts";

test("which addresses count as local", () => {
  for (const a of ["192.168.1.20", "10.0.0.5", "172.16.0.1", "172.31.255.1", "169.254.3.4", "fe80::1", "fd12:3456::1", "1f4712db-ea17-4bcf-a596-105139dfd8bf.local"])
    assert.equal(isLocalAddress(a), true, a);
  for (const a of ["8.8.8.8", "172.32.0.1", "172.15.0.1", "100.64.0.1", "192.169.1.1", "2601:140::1", "::ffff:192.168.1.1", "::ffff:8.8.8.8", "evil.com", "a.b.local", "evil.local.com", "10.0.0.999", "", "fdxx::1"])
    assert.equal(isLocalAddress(a), false, a);
});

test("public routes are stripped from a handshake", () => {
  const line = (address: string, type = "host") => `a=candidate:1 1 udp 2122260223 ${address} 50000 typ ${type}`;
  const sdp = ["v=0", "m=application 50000 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 8.8.8.8", line("192.168.1.2"), line("8.8.8.8"), line("2601:140::1"), line("192.168.1.2", "relay"), line("192.168.1.2", "srflx") + " raddr 0.0.0.0 rport 0", line("abc-1.local"), ""].join("\r\n");
  const out = keepLocalCandidates(sdp);
  assert.equal(out.count, 2);
  assert.doesNotMatch(out.sdp, /8\.8\.8\.8|2601|relay|srflx/);
  assert.match(out.sdp, /m=application 9 UDP/);
});

test("a handshake opens only with the same key and purpose", () => {
  const key = newKey();
  const box = seal(key, "offer:x", { hello: 1 });
  assert.deepEqual(open(key, "offer:x", box), { hello: 1 });
  assert.equal(open(newKey(), "offer:x", box), null);
  assert.equal(open(key, "answer:x", box), null);
  assert.equal(open(key, "offer:x", box.slice(0, -2) + (box.endsWith("AA") ? "BB" : "AA")), null);
  assert.equal(open(key, "offer:x", 42), null);
});

test("codes survive the trip through a link", () => {
  const code = { bankerId: newId(), seat: newId(8), key: newKey() };
  assert.deepEqual(readJoinHash(joinHash(code)), code);
  for (const bad of ["", "#join=", "#join=a.b.c", joinHash(code) + "x", "#phone"]) assert.equal(readJoinHash(bad), null);
});

test("handshakes carry the PeerJS fields the public server insists on", () => {
  const offer = withPeerFields("OFFER", { seat: "abcd", box: "sealed" });
  assert.deepEqual([offer.type, offer.sdp.type], ["data", "offer"]);
  assert.ok(offer.connectionId && offer.sdp.sdp.startsWith("v=0"));
  assert.deepEqual({ seat: "abcd", box: "sealed" }, { seat: (offer as { seat?: string }).seat, box: (offer as { box?: string }).box });
  assert.equal(withPeerFields("ANSWER", { gone: true }).sdp.type, "answer");
});

test("a rate limit allows a burst, then a steady trickle, for each player separately", () => {
  const limit = new RateLimit(3, 1_000);
  const allowed = (key: string, now: number, tries: number) => Array.from({ length: tries }, () => limit.allow(key, now)).filter(Boolean).length;
  assert.equal(allowed("ana", 5_000, 100), 3);
  assert.equal(allowed("ben", 5_000, 100), 3, "one player's flood doesn't cost another anything");
  assert.equal(allowed("ana", 5_999, 100), 0);
  assert.equal(allowed("ana", 6_000, 100), 1, "refused tries don't push it back");
  assert.equal(allowed("ana", 60_000, 100), 3, "and it never saves up more than the burst");
});

test("a code works once, and the phone that used it gets back in with its own pass", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  type Fake = Record<string, unknown> & { sent: Record<string, unknown>[] };
  let socket!: Fake & { onmessage: (e: { data: string }) => void };
  let pc!: { ondatachannel: (e: { channel: unknown }) => void };
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    sent: Record<string, unknown>[] = [];
    constructor() {
      socket = this as unknown as typeof socket;
    }
    send(text: string) {
      this.sent.push(JSON.parse(text));
    }
    close() {}
  }
  class FakePeer {
    iceGatheringState = "complete";
    localDescription = { sdp: "v=0" };
    constructor() {
      pc = this as unknown as typeof pc;
    }
    async setRemoteDescription() {}
    async setLocalDescription() {}
    async createAnswer() {}
    async getStats() {
      return new Map();
    }
    close() {}
  }
  const globals = globalThis as unknown as Record<string, unknown>;
  const real = [globals.WebSocket, globals.RTCPeerConnection];
  [globals.WebSocket, globals.RTCPeerConnection] = [FakeSocket, FakePeer];
  t.after(() => ([globals.WebSocket, globals.RTCPeerConnection] = real));

  let seat: Seat = newSeat("ana");
  const heard: unknown[] = [];
  const bank = new BankerLink("ws://test", "bank", "token", [seat], { onMessage: (_, m) => heard.push(m), onJoined: () => {}, onChange: () => {}, onSeat: (s) => (seat = s) });
  const settle = () => new Promise((done) => setImmediate(done));

  /** Tries to join. The phone's end of the connection, or null if the banker turned it away. */
  const join = async ({ seat: name, key }: Credential) => {
    socket.sent = [];
    socket.onmessage({ data: JSON.stringify({ type: "OFFER", src: "phone", payload: { seat: name, box: seal(key, offerPurpose("bank"), { n: "1", sdp: "v=0" }) } }) });
    await settle();
    const payload = socket.sent[0]?.payload as { gone?: boolean; box?: string } | undefined;
    if (!payload || payload.gone) return null;
    assert.ok(open(key, answerPurpose("bank"), payload.box));
    const channel = {
      readyState: "open",
      got: [] as (Record<string, string>)[],
      send: (text: string) => channel.got.push(JSON.parse(text)),
      onmessage: (() => {}) as (e: { data: string }) => void,
    };
    pc.ondatachannel({ channel });
    await settle();
    return { got: channel.got, say: (m: object) => channel.onmessage({ data: JSON.stringify(m) }) };
  };

  const scanned = seat.code;
  const first = await join(scanned);
  const pass = first?.got.find((m) => m.t === "pass") as unknown as Credential;
  assert.ok(pass && pass.key !== scanned.key);
  assert.deepEqual(seat.code, scanned, "still good until the phone has its pass, in case the connection drops");
  first!.say({ t: "kept" });
  assert.notEqual(seat.code.key, scanned.key);

  assert.equal(await join(scanned), null, "a used code is turned away");
  assert.ok(!first!.got.some((m) => m.t === "bye"), "and the phone that's in stays in");
  const back = await join(pass);
  assert.ok(back && !back.got.some((m) => m.t === "pass"));

  // The code now on screen lets a new phone take over, which ends the old phone's pass.
  const second = await join(seat.code);
  assert.ok(second?.got.some((m) => m.t === "pass"));
  assert.ok(back!.got.some((m) => m.t === "bye"));
  assert.equal(await join(pass), null);

  // A pass proves the phone has it, so the code goes even if "kept" got lost.
  const lost = seat.code;
  assert.ok(await join(seat.pass!));
  assert.equal(await join(lost), null);

  // "New code" ends everything the old seat had.
  const old = seat;
  bank.setSeats([(seat = newSeat("ana"))]);
  assert.equal(await join(old.code), null);
  assert.equal(await join(old.pass!), null);

  // Flooding: the first few moves count, the rest are dropped, and joining again doesn't reset that.
  const flood = (phone: Awaited<ReturnType<typeof join>>) => {
    for (let n = 0; n < 500; n++) phone!.say({ t: "act", n });
  };
  const flooder = await join(seat.code);
  flood(flooder);
  const some = heard.length;
  assert.ok(some >= 10 && some < 20, `${some}`);
  flooder!.say({ t: "kept" });
  assert.equal(seat.pass?.from === seat.code.key, false, "its place in the game isn't affected");
  flood(await join(seat.pass!));
  assert.ok(heard.length < 20, `${heard.length}`);
  let joined = 0;
  for (let i = 0; i < 50; i++) if (await join(seat.pass!)) joined++;
  assert.ok(joined < 10, `${joined}`);
  bank.close();
});
