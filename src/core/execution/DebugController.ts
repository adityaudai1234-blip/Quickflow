import {
  DebugExecutionMode,
  DebugExecutionState,
  PauseReason,
} from './types';

export interface PauseGateDecision {
  shouldPause: boolean;
  reason?: PauseReason;
}

/**
 * Coordinates step-by-step debugging, safe pause/resume boundaries,
 * Step Over, Step Into, and Step Out depth tracking.
 */
export class DebugController {
  private mode: DebugExecutionMode;
  private paused = false;
  private pauseRequested = false;
  private pauseReason: PauseReason | undefined;
  private currentNodeId: string | null = null;
  private previousNodeId: string | null = null;
  private nextNodeId: string | null = null;
  private skipBreakpointsOnce: boolean;
  private breakpointsHitCount = 0;
  private stepCount = 0;

  // Depth tracking for Step Over vs Step Into vs Step Out in nested loops
  private stepTargetLoopDepth: number | null = null;
  private stepOutTargetLoopDepth: number | null = null;
  private skipFirstPause = true;

  private resumeResolver: (() => void) | null = null;
  private onPauseChange?: (state: DebugExecutionState) => void;

  constructor(options?: {
    initialMode?: DebugExecutionMode;
    skipBreakpointsOnce?: boolean;
    pauseOnEntry?: boolean;
    onPauseChange?: (state: DebugExecutionState) => void;
  }) {
    this.mode = options?.initialMode ?? 'normal';
    this.skipBreakpointsOnce = Boolean(options?.skipBreakpointsOnce);
    this.skipFirstPause = !options?.pauseOnEntry;
    if (options?.pauseOnEntry) {
      this.pauseRequested = true;
    }
    this.onPauseChange = options?.onPauseChange;
  }

  getMode(): DebugExecutionMode {
    return this.mode;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setSkipBreakpointsOnce(skip: boolean): void {
    this.skipBreakpointsOnce = skip;
  }

  getState(): DebugExecutionState {
    return {
      mode: this.mode,
      paused: this.paused,
      pauseReason: this.pauseReason,
      currentNodeId: this.currentNodeId,
      previousNodeId: this.previousNodeId,
      nextNodeId: this.nextNodeId,
      skipBreakpointsOnce: this.skipBreakpointsOnce,
      breakpointsHitCount: this.breakpointsHitCount,
      stepCount: this.stepCount,
    };
  }

  setNavigationPointers(params: {
    previousNodeId?: string | null;
    currentNodeId?: string | null;
    nextNodeId?: string | null;
  }): void {
    if (params.previousNodeId !== undefined) this.previousNodeId = params.previousNodeId;
    if (params.currentNodeId !== undefined) this.currentNodeId = params.currentNodeId;
    if (params.nextNodeId !== undefined) this.nextNodeId = params.nextNodeId;
  }

  requestPause(): boolean {
    if (this.paused) return false;
    this.pauseRequested = true;
    return true;
  }

  evaluatePauseBeforeNode(params: {
    nodeId: string;
    loopDepth: number;
    hasActiveBreakpoint: boolean;
    isTriggerStart?: boolean;
  }): PauseGateDecision {
    const { loopDepth, hasActiveBreakpoint, isTriggerStart } = params;

    // 1. User explicitly clicked Pause while running -> pause at safe boundary before next node
    if (this.pauseRequested) {
      this.pauseRequested = false;
      return { shouldPause: true, reason: 'user_pause' };
    }

    // 2. Breakpoint hit (unless skipBreakpointsOnce is enabled)
    if (hasActiveBreakpoint && !this.skipBreakpointsOnce) {
      this.breakpointsHitCount += 1;
      return { shouldPause: true, reason: 'breakpoint' };
    }

    // Never auto-pause before the initial Trigger block on step_over/step_into unless user paused or breakpoint set
    if (isTriggerStart && this.skipFirstPause) {
      this.skipFirstPause = false;
      return { shouldPause: false };
    }

    if (this.mode === 'step_into') {
      return { shouldPause: true, reason: 'step_into' };
    }

    if (this.mode === 'step_over') {
      const targetDepth = this.stepTargetLoopDepth ?? loopDepth;
      if (loopDepth <= targetDepth) {
        return { shouldPause: true, reason: 'step_over' };
      }
      return { shouldPause: false };
    }

    if (this.mode === 'step_out') {
      const targetDepth = this.stepOutTargetLoopDepth ?? 0;
      if (loopDepth <= targetDepth) {
        return { shouldPause: true, reason: 'step_out' };
      }
      return { shouldPause: false };
    }

    return { shouldPause: false };
  }

  async waitAtPauseGate(
    reason: PauseReason,
    currentNodeId: string,
    signal: AbortSignal
  ): Promise<void> {
    if (signal.aborted) return;

    this.paused = true;
    this.pauseReason = reason;
    this.currentNodeId = currentNodeId;
    this.onPauseChange?.(this.getState());

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        this.resumeResolver = null;
        this.paused = false;
        this.pauseReason = undefined;
        resolve();
      };

      const onAbort = () => {
        finish();
      };

      this.resumeResolver = finish;
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  resume(mode: DebugExecutionMode = 'debug', currentLoopDepth = 0): boolean {
    if (!this.paused || !this.resumeResolver) {
      // Allow switching mode while running too
      this.mode = mode;
      return false;
    }

    this.mode = mode;
    this.pauseRequested = false;

    if (mode === 'step_over') {
      this.stepCount += 1;
      this.stepTargetLoopDepth = currentLoopDepth;
      this.stepOutTargetLoopDepth = null;
    } else if (mode === 'step_into') {
      this.stepCount += 1;
      this.stepTargetLoopDepth = null;
      this.stepOutTargetLoopDepth = null;
    } else if (mode === 'step_out') {
      this.stepCount += 1;
      this.stepOutTargetLoopDepth = Math.max(0, currentLoopDepth - 1);
      this.stepTargetLoopDepth = null;
    } else {
      this.stepTargetLoopDepth = null;
      this.stepOutTargetLoopDepth = null;
    }

    const resolve = this.resumeResolver;
    resolve();
    this.onPauseChange?.(this.getState());
    return true;
  }

  stepOver(currentLoopDepth: number): boolean {
    return this.resume('step_over', currentLoopDepth);
  }

  stepInto(currentLoopDepth: number): boolean {
    return this.resume('step_into', currentLoopDepth);
  }

  stepOut(currentLoopDepth: number): boolean {
    return this.resume('step_out', currentLoopDepth);
  }

  forceUnblock(): void {
    if (this.resumeResolver) {
      this.resumeResolver();
    }
  }
}
