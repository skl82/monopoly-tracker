import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { keepAwake } from "../src/keepAwake.ts";

// Stand-ins for the page and the browser's wake lock, which lets go by itself when the page is hidden.
class Lock {
  released = false;
  async release() {
    this.released = true;
  }
}
let page: EventTarget & { visibilityState: string };
let locks: Lock[];
let asked: number;
let answer: () => Promise<Lock>;

const settled = () => new Promise((r) => setImmediate(r));
const fire = async (name: string) => {
  page.dispatchEvent(new Event(name));
  await settled();
};
const show = async (visible: boolean) => {
  page.visibilityState = visible ? "visible" : "hidden";
  if (!visible) locks.forEach((l) => (l.released = true));
  await fire("visibilitychange");
};
const held = () => locks.filter((l) => !l.released).length;
const grant = async () => {
  const lock = new Lock();
  locks.push(lock);
  return lock;
};
const refuse = () => Promise.reject(new DOMException("no", "NotAllowedError"));

beforeEach(() => {
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  locks = [];
  asked = 0;
  answer = grant;
  Object.defineProperty(globalThis, "document", { value: page, configurable: true });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { wakeLock: { request: (kind: string) => (assert.equal(kind, "screen"), asked++, answer()) } } });
});

test("holds one lock, however much people tap, and lets go when stopped", async () => {
  const stop = keepAwake();
  await settled();
  assert.equal(held(), 1);
  await fire("pointerup");
  await fire("keydown");
  assert.equal(asked, 1);
  stop();
  assert.equal(held(), 0);
  await fire("pointerup");
  await show(true);
  assert.equal(asked, 1);
});

test("comes back when the page does, and asks for nothing while it's hidden", async () => {
  const stop = keepAwake();
  await settled();
  await show(false);
  assert.equal(held(), 0);
  await fire("keydown");
  assert.equal(asked, 1);
  await show(true);
  assert.equal(held(), 1);
  assert.equal(asked, 2);
  stop();
});

test("a refusal is harmless, and the next tap tries again", async () => {
  answer = refuse;
  const stop = keepAwake();
  await settled();
  assert.deepEqual([asked, held()], [1, 0]);
  await fire("pointerup");
  assert.deepEqual([asked, held()], [2, 0]);
  answer = grant;
  await fire("pointerup");
  assert.deepEqual([asked, held()], [3, 1]);
  stop();
});

test("a tap while the browser is still deciding counts if it then says no", async () => {
  let no!: (e: Error) => void;
  answer = () => new Promise((_, reject) => (no = reject));
  const stop = keepAwake();
  await fire("pointerup");
  assert.equal(asked, 1);
  answer = grant;
  no(new Error("no"));
  await settled();
  assert.deepEqual([asked, held()], [2, 1]);
  stop();
});

test("a lock that arrives after the game ended is let go", async () => {
  let yes!: (l: Lock) => void;
  answer = () => new Promise((resolve) => (yes = resolve));
  const stop = keepAwake();
  stop();
  const late = await grant();
  yes(late);
  await settled();
  assert.equal(late.released, true);
  assert.equal(asked, 1);
});

test("a browser without wake locks changes nothing", async () => {
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  const stop = keepAwake();
  await fire("pointerup");
  stop();
  assert.equal(asked, 0);
});
