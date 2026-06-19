import { BeatManager } from "./BeatManager";

export class RhythmAudio {
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private schedulerId = 0;
  private nextBeatIndex = 0;
  private active = false;

  constructor(private readonly beatManager: BeatManager) {}

  async start(): Promise<void> {
    if (this.active) {
      return;
    }

    this.audioContext ??= new AudioContext();
    this.masterGain ??= this.createMasterGain(this.audioContext);

    if (this.audioContext.state === "suspended") {
      await this.audioContext.resume();
    }

    const nowMs = performance.now();
    this.nextBeatIndex = this.beatManager.getNearestBeatIndex(nowMs);
    this.active = true;
    this.schedulerId = window.setInterval(() => this.scheduleTicks(), 25);
    this.scheduleTicks();
  }

  stop(): void {
    if (this.schedulerId !== 0) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = 0;
    }

    this.active = false;
  }

  get isActive(): boolean {
    return this.active;
  }

  private scheduleTicks(): void {
    if (!this.audioContext || !this.masterGain) {
      return;
    }

    const lookAheadSeconds = 0.12;
    const currentBeat = this.beatManager.getBeatIndex();
    this.nextBeatIndex = Math.max(this.nextBeatIndex, currentBeat);

    while (this.beatTimeSeconds(this.nextBeatIndex) < this.audioContext.currentTime + lookAheadSeconds) {
      const startTime = Math.max(this.audioContext.currentTime, this.beatTimeSeconds(this.nextBeatIndex));
      this.playTick(this.nextBeatIndex, startTime);
      this.nextBeatIndex += 1;
    }
  }

  private beatTimeSeconds(beatIndex: number): number {
    if (!this.audioContext) {
      return 0;
    }

    const elapsedMs = this.beatManager.getElapsedMs();
    const beatMs = beatIndex * this.beatManager.beatDurationMs;
    return this.audioContext.currentTime + (beatMs - elapsedMs) / 1000;
  }

  private playTick(beatIndex: number, startTime: number): void {
    if (!this.audioContext || !this.masterGain) {
      return;
    }

    const beatInBar = (beatIndex % 4) + 1;
    const isStrong = beatInBar === 1 || beatInBar === 3;
    const oscillator = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    const filter = this.audioContext.createBiquadFilter();

    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(isStrong ? 880 : 520, startTime);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(isStrong ? 1800 : 1100, startTime);
    filter.Q.setValueAtTime(10, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(isStrong ? 0.18 : 0.1, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.065);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(startTime);
    oscillator.stop(startTime + 0.08);
  }

  private createMasterGain(audioContext: AudioContext): GainNode {
    const gain = audioContext.createGain();
    gain.gain.value = 5;
    gain.connect(audioContext.destination);
    return gain;
  }
}
