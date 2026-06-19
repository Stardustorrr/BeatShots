import type { Circle, Vector2 } from "../types";
import { clamp, normalize } from "../utils/math";

export class Player implements Circle {
  position: Vector2;
  radius = 20;
  hp = 5;
  dashDistance = 120;
  private invulnerableMs = 0;

  constructor(position: Vector2) {
    this.position = { ...position };
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  update(deltaSeconds: number): void {
    this.invulnerableMs = Math.max(0, this.invulnerableMs - deltaSeconds * 1000);
  }

  dash(direction: Vector2, mapWidth: number, mapHeight: number): void {
    const unit = normalize(direction);

    if (unit.x === 0 && unit.y === 0) {
      return;
    }

    this.position.x = clamp(
      this.position.x + unit.x * this.dashDistance,
      this.radius,
      mapWidth - this.radius
    );
    this.position.y = clamp(
      this.position.y + unit.y * this.dashDistance,
      this.radius,
      mapHeight - this.radius
    );
  }

  takeDamage(): boolean {
    if (this.invulnerableMs > 0) {
      return false;
    }

    this.hp -= 1;
    this.invulnerableMs = 1000;
    return true;
  }

  draw(ctx: CanvasRenderingContext2D, aimWorld: Vector2): void {
    const aim = normalize({
      x: aimWorld.x - this.position.x,
      y: aimWorld.y - this.position.y
    });

    ctx.save();
    ctx.translate(this.position.x, this.position.y);
    ctx.rotate(Math.atan2(aim.y, aim.x));

    ctx.fillStyle = this.invulnerableMs > 0 ? "#89bcc5" : "#69b7a6";
    ctx.strokeStyle = "#e7f7eb";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f7f3e8";
    ctx.beginPath();
    ctx.moveTo(14, -7);
    ctx.lineTo(34, 0);
    ctx.lineTo(14, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
