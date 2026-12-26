import { config } from '../config.js';
import { Match } from '../models/Match.js';
import { recordNextBall } from './ballService.js';

/**
 * Always-live demo match simulator.
 * Drives `demo` with at least one ball every <= 3s, looping forever.
 * When a match finishes, pauses briefly (LOOP_PAUSE_MS) so fans can read the
 * AI innings summary & result, then automatically begins a new cycle.
 */
class MatchSimulator {
  constructor() {
    this.timer = null;
    this.running = false;
    this.inFlight = false;
    this.matchId = config.demoMatchId;
    this.intervalMs = config.ballIntervalMs;
  }

  start(matchId = config.demoMatchId) {
    this.matchId = matchId;
    if (this.running) return;
    this.running = true;
    console.log(`[Simulator] Started for "${this.matchId}" (${this.intervalMs}ms/ball)`);
    this.#scheduleNext(400);
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    console.log(`[Simulator] Stopped for "${this.matchId}"`);
  }

  isRunning() {
    return this.running;
  }

  #scheduleNext(delayMs) {
    if (!this.running) return;
    this.timer = setTimeout(() => this.#tick(), delayMs);
  }

  async #tick() {
    if (!this.running || this.inFlight) return;
    this.inFlight = true;
    let nextDelay = this.intervalMs;

    try {
      const match = await Match.findOne({ matchId: this.matchId }).lean();
      if (match && match.status !== 'paused') {
        const { ball } = await recordNextBall(this.matchId);
        // Brief celebration pause at end of match or innings before looping
        if (ball.matchCompleted) {
          nextDelay = config.loopPauseMs;
        } else if (ball.inningsCompleted) {
          nextDelay = Math.min(config.loopPauseMs, 4500);
        }
      }
    } catch (err) {
      console.error('[Simulator] Tick error:', err.message);
      nextDelay = 3000;
    } finally {
      this.inFlight = false;
      this.#scheduleNext(nextDelay);
    }
  }
}

export const simulator = new MatchSimulator();
