import type { Circle, Vector2 } from "../types";
import { clamp, distance } from "../utils/math";

export class Enemy implements Circle {
  position: Vector2;
  radius = 18;
  hp = 3;
  stepDistance = 80;

  constructor(position: Vector2) {
    this.position = { ...position };
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  moveRandom(mapWidth: number, mapHeight: number): void {
    const angle = Math.random() * Math.PI * 2;

    this.position.x = clamp(
      this.position.x + Math.cos(angle) * this.stepDistance,
      this.radius,
      mapWidth - this.radius
    );
    this.position.y = clamp(
      this.position.y + Math.sin(angle) * this.stepDistance,
      this.radius,
      mapHeight - this.radius
    );
  }

  damage(amount: number): void {
    this.hp -= amount;
  }

  touches(target: Circle): boolean {
    return distance(this.position, target.position) <= this.radius + target.radius;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "#c94d52";
    ctx.strokeStyle = "#f4b2a8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.position.x, this.position.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#241717";
    ctx.fillRect(this.position.x - 14, this.position.y - 26, 28, 4);
    ctx.fillStyle = "#e6d66f";
    ctx.fillRect(this.position.x - 14, this.position.y - 26, 28 * Math.max(0, this.hp / 3), 4);
    ctx.restore();
  }
}
