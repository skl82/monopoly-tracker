/** Lets each key do `burst` things at once, and one more every `everyMs` after that. */
export class RateLimit {
  private readonly burst: number;
  private readonly everyMs: number;
  /** When each key has its full burst back. */
  private readonly fullAt = new Map<string, number>();

  constructor(burst: number, everyMs: number) {
    this.burst = burst;
    this.everyMs = everyMs;
  }

  /** False if it's too soon, which doesn't count against the key. The clock is one that never jumps. */
  allow(key: string, now = performance.now()): boolean {
    const next = Math.max(now, this.fullAt.get(key) ?? 0) + this.everyMs;
    if (next - now > this.burst * this.everyMs) return false;
    this.fullAt.set(key, next);
    return true;
  }
}
