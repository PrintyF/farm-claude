import { Injectable, signal, computed } from '@angular/core';
import type { TickBlob, TickUnit } from '../../../../shared/types';

export type PlaybackSpeed = 0.5 | 1 | 2 | 5;

@Injectable({ providedIn: 'root' })
export class SimulationPlayerService {
  private tickData = signal<TickUnit[][]>([]);
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulatedMs = 0;
  private frameCallback: ((frame: TickUnit[]) => void) | null = null;

  readonly currentTick = signal(0);
  readonly isPlaying = signal(false);
  readonly speed = signal<PlaybackSpeed>(1);
  readonly totalTicks = signal(0);

  readonly currentFrame = computed(() => this.tickData()[this.currentTick()] ?? []);

  setFrameCallback(cb: ((frame: TickUnit[]) => void) | null) {
    this.frameCallback = cb;
  }

  load(blob: TickBlob) {
    console.log(blob);
    this.tickData.set(blob.ticks);
    this.totalTicks.set(blob.ticks.length);
    this.currentTick.set(0);
    this.accumulatedMs = 0;
    this.stop();
  }

  play(tickRateHz: number) {
    if (this.isPlaying()) return;
    this.isPlaying.set(true);
    this.lastTimestamp = performance.now();
    this.accumulatedMs = 0;

    const msPerTick = 1000 / tickRateHz;

    const loop = (ts: number) => {
      if (!this.isPlaying()) return;
      const delta = ts - this.lastTimestamp;
      this.lastTimestamp = ts;
      this.accumulatedMs += delta * this.speed();

      const ticksToAdvance = Math.floor(this.accumulatedMs / msPerTick);
      if (ticksToAdvance > 0) {
        this.accumulatedMs -= ticksToAdvance * msPerTick;
        const next = this.currentTick() + ticksToAdvance;
        if (next >= this.totalTicks()) {
          this.currentTick.set(this.totalTicks() - 1);
          this.isPlaying.set(false);
          this.frameCallback?.(this.tickData()[this.currentTick()]);
          return;
        }
        this.currentTick.set(next);
        this.frameCallback?.(this.tickData()[next]);
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  pause() {
    this.isPlaying.set(false);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  stop() {
    this.pause();
    this.currentTick.set(0);
  }

  seekTo(tick: number) {
    const clamped = Math.max(0, Math.min(tick, this.totalTicks() - 1));
    this.currentTick.set(clamped);
    this.frameCallback?.(this.tickData()[clamped]);
  }
}
