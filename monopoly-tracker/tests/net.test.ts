import assert from "node:assert/strict";
import { test } from "node:test";
import { isLocalAddress, keepLocalCandidates } from "../src/net/localOnly.ts";
import { joinHash, readJoinHash } from "../src/net/messages.ts";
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
