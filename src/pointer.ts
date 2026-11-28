const LOCK_GRACE_MS = 42
const MAX_SAMPLE = 300

export class PointerMotion {
  private readyAt = Infinity

  locked(now: number) { this.readyAt = now + LOCK_GRACE_MS }
  clear() { this.readyAt = Infinity }

  accepts(x: number, y: number, now: number) {
    // Lock/recenter and device changes can dispatch a single screen-coordinate jump.
    return now >= this.readyAt && Number.isFinite(x) && Number.isFinite(y) &&
      Math.hypot(x, y) <= MAX_SAMPLE
  }
}
