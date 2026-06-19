export type BeatJudgement = "PERFECT" | "GOOD" | "MISS";
export type BeatAction = "SHOOT" | "MOVE";

export type BeatInputResult = {
  accepted: boolean;
  action: BeatAction;
  judgement: BeatJudgement;
  beatIndex: number;
  alreadyUsed: boolean;
};

export class BeatManager {
  readonly bpm: number;
  readonly beatDurationMs: number;
  private startTimeMs = 0;
  private usedInputBeatIndices = new Set<number>();

  constructor(bpm = 120) {
    this.bpm = bpm;
    this.beatDurationMs = 60_000 / bpm;
  }

  start(nowMs = performance.now()): void {
    this.startTimeMs = nowMs;
    this.usedInputBeatIndices.clear();
  }

  setStartTime(nowMs: number): void {
    this.startTimeMs = nowMs;
    this.usedInputBeatIndices.clear();
  }

  getElapsedMs(nowMs = performance.now()): number {
    return Math.max(0, nowMs - this.startTimeMs);
  }

  getBeatIndex(nowMs = performance.now()): number {
    return Math.floor(this.getElapsedMs(nowMs) / this.beatDurationMs);
  }

  getBeatInBar(nowMs = performance.now()): number {
    return (this.getBeatIndex(nowMs) % 4) + 1;
  }

  getNearestBeatIndex(nowMs = performance.now()): number {
    return Math.round(this.getElapsedMs(nowMs) / this.beatDurationMs);
  }

  getNearestBeatInBar(nowMs = performance.now()): number {
    return (this.getNearestBeatIndex(nowMs) % 4) + 1;
  }

  getBeatInBarByIndex(beatIndex: number): number {
    return (beatIndex % 4) + 1;
  }

  getBeatProgress(nowMs = performance.now()): number {
    return (this.getElapsedMs(nowMs) % this.beatDurationMs) / this.beatDurationMs;
  }

  getNearestBeatOffsetMs(nowMs = performance.now()): number {
    const elapsed = this.getElapsedMs(nowMs);
    const beatNumber = this.getNearestBeatIndex(nowMs);
    return elapsed - beatNumber * this.beatDurationMs;
  }

  isShootBeat(nowMs = performance.now()): boolean {
    const beat = this.getNearestBeatInBar(nowMs);
    return beat === 1 || beat === 3;
  }

  isMoveBeat(nowMs = performance.now()): boolean {
    const beat = this.getNearestBeatInBar(nowMs);
    return beat === 2 || beat === 4;
  }

  consumeInput(nowMs = performance.now()): BeatInputResult {
    const beatIndex = this.getNearestBeatIndex(nowMs);
    const alreadyUsed = this.usedInputBeatIndices.has(beatIndex);
    const action: BeatAction = this.isShootBeat(nowMs) ? "SHOOT" : "MOVE";
    const judgement = this.judge(nowMs);

    if (alreadyUsed) {
      return {
        accepted: false,
        action,
        judgement,
        beatIndex,
        alreadyUsed
      };
    }

    this.usedInputBeatIndices.add(beatIndex);

    return {
      accepted: judgement !== "MISS",
      action,
      judgement,
      beatIndex,
      alreadyUsed
    };
  }

  judge(nowMs = performance.now()): BeatJudgement {
    const elapsed = this.getElapsedMs(nowMs);
    const beatNumber = this.getNearestBeatIndex(nowMs);
    const distanceMs = Math.abs(elapsed - beatNumber * this.beatDurationMs);

    if (distanceMs <= 80) {
      return "PERFECT";
    }

    if (distanceMs <= 150) {
      return "GOOD";
    }

    return "MISS";
  }
}
