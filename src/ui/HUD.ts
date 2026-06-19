import type { BeatJudgement, BeatManager } from "../systems/BeatManager";

type Feedback = {
  label: string;
  color: string;
  expiresAt: number;
};

export class HUD {
  private feedback: Feedback | null = null;

  showFeedback(
    label: BeatJudgement | "DASH" | "HIT" | "USED" | "START",
    nowMs = performance.now()
  ): void {
    const color =
      label === "MISS" || label === "USED"
        ? "#f16161"
        : label === "DASH" || label === "START"
          ? "#72d8f2"
          : "#f1d76a";
    this.feedback = {
      label,
      color,
      expiresAt: nowMs + 650
    };
  }

  draw(
    ctx: CanvasRenderingContext2D,
    beatManager: BeatManager,
    hp: number,
    opponentHp: number | null,
    elapsedSeconds: number,
    state: "PLAYING" | "ROUND LOST" | "ROUND WON",
    audioActive: boolean,
    networkText: string,
    nowMs = performance.now()
  ): void {
    const scale = window.devicePixelRatio || 1;
    const viewWidth = ctx.canvas.clientWidth || window.innerWidth;
    const viewHeight = ctx.canvas.clientHeight || window.innerHeight;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.font = "700 18px Inter, system-ui, sans-serif";
    ctx.textBaseline = "top";

    const action = beatManager.isShootBeat(nowMs) ? "SHOOT" : "MOVE";
    const actionColor = action === "SHOOT" ? "#f1d76a" : "#72d8f2";
    const beatKind = beatManager.isShootBeat(nowMs) ? "STRONG" : "WEAK";
    const offsetMs = Math.round(beatManager.getNearestBeatOffsetMs(nowMs));
    const judgement = beatManager.judge(nowMs);

    this.panel(ctx, 16, 16, 286, 262);
    this.line(ctx, `Beat: ${beatManager.getNearestBeatInBar(nowMs)} / 4`, 32, 32, "#f7f3e8");
    this.line(ctx, `${beatKind} ${action}`, 32, 60, actionColor);
    this.line(ctx, `Window: ${judgement} ${offsetMs >= 0 ? "+" : ""}${offsetMs}ms`, 32, 88, this.judgementColor(judgement));
    this.line(ctx, `HP: ${Math.max(0, hp)}`, 32, 116, "#f7f3e8");
    this.line(ctx, `Enemy HP: ${opponentHp === null ? "--" : Math.max(0, opponentHp)}`, 32, 144, "#f7f3e8");
    this.line(ctx, `Time: ${Math.floor(elapsedSeconds)} / 60`, 32, 172, "#f7f3e8");
    this.line(ctx, `Audio: ${audioActive ? "ON" : "click / WASD to start"}`, 32, 200, audioActive ? "#b6df80" : "#f7c97a");
    this.line(ctx, networkText, 32, 228, "#9fd7ff");

    this.drawBeatMeter(ctx, beatManager.getBeatProgress(nowMs), viewWidth);
    this.drawBeatStrip(ctx, beatManager, nowMs);

    if (this.feedback && this.feedback.expiresAt > nowMs) {
      ctx.font = "800 48px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = this.feedback.color;
      ctx.fillText(this.feedback.label, viewWidth / 2, 42);
    }

    if (state !== "PLAYING") {
      ctx.fillStyle = "rgba(20, 22, 22, 0.72)";
      ctx.fillRect(0, 0, viewWidth, viewHeight);
      ctx.fillStyle = state === "ROUND WON" ? "#f1d76a" : "#f16161";
      ctx.font = "900 64px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state, viewWidth / 2, viewHeight / 2);
      ctx.font = "600 18px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#f7f3e8";
      ctx.fillText("Refresh to play again", viewWidth / 2, viewHeight / 2 + 58);
    }

    ctx.restore();
  }

  private drawBeatMeter(ctx: CanvasRenderingContext2D, progress: number, viewWidth: number): void {
    const x = 324;
    const y = 26;
    const width = Math.min(320, viewWidth - x - 16);
    const height = 12;

    if (width <= 80) {
      return;
    }

    ctx.fillStyle = "rgba(247, 243, 232, 0.16)";
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = "#f1d76a";
    ctx.fillRect(x, y, width * progress, height);
  }

  private drawBeatStrip(ctx: CanvasRenderingContext2D, beatManager: BeatManager, nowMs: number): void {
    const x = 324;
    const y = 52;
    const cellWidth = 92;
    const height = 58;
    const gap = 8;
    const currentBeat = beatManager.getNearestBeatInBar(nowMs);
    const progress = beatManager.getBeatProgress(nowMs);

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let beat = 1; beat <= 4; beat += 1) {
      const isCurrent = beat === currentBeat;
      const isStrong = beat === 1 || beat === 3;
      const left = x + (beat - 1) * (cellWidth + gap);
      const color = isStrong ? "#f1d76a" : "#72d8f2";

      ctx.fillStyle = isCurrent ? "rgba(247, 243, 232, 0.14)" : "rgba(20, 22, 22, 0.72)";
      ctx.strokeStyle = isCurrent ? color : "rgba(247, 243, 232, 0.18)";
      ctx.lineWidth = isCurrent ? 2 : 1;
      this.roundRect(ctx, left, y, cellWidth, height, 8);
      ctx.fill();
      ctx.stroke();

      if (isCurrent) {
        ctx.fillStyle = isStrong ? "rgba(241, 215, 106, 0.28)" : "rgba(114, 216, 242, 0.25)";
        this.roundRect(ctx, left, y + height - 6, cellWidth * progress, 6, 3);
        ctx.fill();
      }

      ctx.fillStyle = color;
      ctx.font = "800 18px Inter, system-ui, sans-serif";
      ctx.fillText(String(beat), left + cellWidth / 2, y + 17);
      ctx.font = "700 11px Inter, system-ui, sans-serif";
      ctx.fillText(isStrong ? "STRONG" : "WEAK", left + cellWidth / 2, y + 36);
      ctx.fillStyle = "rgba(247, 243, 232, 0.72)";
      ctx.font = "600 10px Inter, system-ui, sans-serif";
      ctx.fillText(isStrong ? "SHOOT" : "MOVE", left + cellWidth / 2, y + 50);
    }

    ctx.restore();
  }

  private panel(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
    ctx.fillStyle = "rgba(20, 22, 22, 0.78)";
    ctx.strokeStyle = "rgba(247, 243, 232, 0.18)";
    ctx.lineWidth = 1;
    this.roundRect(ctx, x, y, width, height, 8);
    ctx.fill();
    ctx.stroke();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  private line(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  private judgementColor(judgement: BeatJudgement): string {
    if (judgement === "PERFECT") {
      return "#f1d76a";
    }

    if (judgement === "GOOD") {
      return "#b6df80";
    }

    return "#f16161";
  }
}
