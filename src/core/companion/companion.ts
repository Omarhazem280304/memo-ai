import type { StateName } from '../sprites/scene.js';
import { STATES } from '../sprites/scene.js';

export type Activity = 'researching' | 'market_analysis' | 'trading' | 'thinking' | 'listening' | 'speaking' | 'typing' | 'working' | 'coffee' | 'warning' | 'error' | 'celebrate' | null;
type Mode = 'idle' | 'walk' | 'wave' | 'sleep' | 'dance' | 'drag' | 'fall' | 'jump' | 'coffee' | 'sit-work';

const ACTIVITY_TO_STATE: Record<NonNullable<Activity>, StateName> = {
  researching: 'studying', market_analysis: 'market_analysis', trading: 'trading', thinking: 'thinking', listening: 'listening',
  speaking: 'talking', typing: 'typing', working: 'working', coffee: 'drinking_coffee', warning: 'warning', error: 'error', celebrate: 'celebrating',
};

export interface Env { rng: () => number; screenW: number; floorY: number; spriteW: number; spriteH: number }

/** Companion brain: pure and deterministic given an rng. Movement is time-based, so speed is frame-rate independent. */
export class Companion {
  x = 100; y: number; vx = 0; vy = 0; facing: 1 | -1 = 1;
  mode: Mode = 'idle'; private modeT = 0; private modeDur = 3000; private walkTarget = 0;
  activity: Activity = null; private activityUntil = Infinity; private idleMs = 0;
  paused = false; asleepForced = false;
  private animT = 0;
  constructor(private env: Env) { this.y = env.floorY - env.spriteH; }

  get floorTop() { return this.env.floorY - this.env.spriteH; }
  get onFloor() { return this.y >= this.floorTop - 0.01; }

  setActivity(a: Activity, ttlMs = Infinity) { this.activity = a; this.activityUntil = ttlMs; if (a) { this.vx = 0; if (this.mode === 'walk') this.setMode('idle', 1000); } }
  clearActivity() { this.activity = null; }
  setEnv(e: Partial<Env>) { Object.assign(this.env, e); this.x = Math.min(this.x, this.env.screenW - this.env.spriteW); if (this.mode !== 'drag') this.y = Math.min(this.y, this.floorTop); }

  private setMode(m: Mode, dur?: number) { this.mode = m; this.modeT = 0; this.modeDur = dur ?? 2000 + this.env.rng() * 4000; this.animT = 0; if (m !== 'walk') this.vx = 0; }

  click(): 'woke-grumpy' | 'hello' { // user clicked Memo
    this.idleMs = 0;
    if (this.mode === 'sleep') { this.asleepForced = false; this.setMode('idle', 2500); return 'woke-grumpy'; }
    this.setMode('jump', 700); this.vy = -7; return 'hello';
  }
  startDrag() { this.setMode('drag', Infinity); this.vy = 0; }
  dragTo(x: number, y: number) { this.x = Math.max(0, Math.min(this.env.screenW - this.env.spriteW, x)); this.y = Math.min(y, this.floorTop); }
  endDrag() { this.setMode('fall', Infinity); }
  sleep() { this.asleepForced = true; this.setMode('sleep', Infinity); }
  wake() { this.asleepForced = false; if (this.mode === 'sleep') this.setMode('idle', 1500); }

  update(dtMs: number) {
    if (this.paused || !(dtMs > 0)) return;   // ignore zero/negative/NaN frame times
    const f = dtMs / 16.67; // frame-time factor
    this.modeT += dtMs; this.animT += dtMs;
    if (this.activityUntil !== Infinity) { this.activityUntil -= dtMs; if (this.activityUntil <= 0) { this.activity = null; this.activityUntil = Infinity; } }
    if (this.mode === 'drag') return;
    // gravity
    if (!this.onFloor || this.vy < 0) {
      this.vy += 0.6 * f; this.y += this.vy * f;
      if (this.y >= this.floorTop) { this.y = this.floorTop; this.vy = 0; if (this.mode === 'fall') this.setMode('idle', 1200); }
    }
    if (this.activity) return;                      // an activity owns the animation; no wandering
    if (this.mode === 'sleep') return;
    if (this.mode === 'fall') return;
    if (this.mode === 'jump') { if (this.modeT > this.modeDur && this.onFloor) this.setMode('idle', 1500); return; }
    this.idleMs += dtMs;
    if (this.mode === 'walk') {
      const dir = Math.sign(this.walkTarget - this.x) as 1 | -1; this.facing = dir || this.facing;
      this.vx = 1.6 * this.facing; this.x += this.vx * f;
      if (Math.abs(this.walkTarget - this.x) < 3 || this.x <= 0 || this.x >= this.env.screenW - this.env.spriteW) { this.x = Math.max(0, Math.min(this.env.screenW - this.env.spriteW, this.x)); this.setMode('idle'); }
      return;
    }
    if (this.modeT >= this.modeDur) this.pickNext();
  }

  private pickNext() {
    const r = this.env.rng();
    if (this.idleMs > 10 * 60_000) { this.setMode('sleep', Infinity); return; }   // long idle -> nap (low-resource)
    if (r < 0.5) { this.walkTarget = this.env.rng() * (this.env.screenW - this.env.spriteW); this.setMode('walk', Infinity); }
    else if (r < 0.65) this.setMode('wave', 1800);
    else if (r < 0.75) this.setMode('dance', 3500);
    else if (r < 0.85) this.setMode('coffee', 4000);
    else this.setMode('idle');
  }

  /** What to draw right now. External app activity wins over wandering behaviour. */
  anim(): { state: StateName; frame: number } {
    let state: StateName;
    if (this.activity) state = ACTIVITY_TO_STATE[this.activity];
    else switch (this.mode) {
      case 'walk': state = 'walking'; break; case 'wave': state = 'waving'; break; case 'sleep': state = 'sleeping'; break;
      case 'dance': state = 'dancing'; break; case 'coffee': state = 'drinking_coffee'; break; case 'jump': state = 'jumping'; break;
      case 'drag': case 'fall': state = 'jumping'; break; default: state = 'idle';
    }
    const st = STATES[state]; let frame = Math.floor((this.animT / 1000) * st.fps);
    if (state === 'jumping') frame = this.mode === 'drag' ? 3 : Math.min(st.frames.length - 1, Math.floor(this.modeT / 140));
    else frame = Math.max(0, frame) % st.frames.length;
    return { state, frame };
  }
}

/** Adaptive frame-rate policy. */
export function targetFps(state: StateName, o: { onBattery: boolean; dragging?: boolean; fullscreenAppActive?: boolean; hidden?: boolean }): number {
  if (o.hidden) return 1;
  if (o.fullscreenAppActive) return 2;
  let fps: number;
  if (o.dragging || state === 'jumping' || state === 'running' || state === 'dancing' || state === 'celebrating') fps = 60;
  else if (state === 'walking') fps = 30;
  else if (state === 'sleeping') fps = 3;
  else if (state === 'idle') fps = 10;
  else fps = Math.max(STATES[state].fps * 2, 12);
  return o.onBattery ? Math.max(2, Math.round(fps / 1.5)) : fps;
}
