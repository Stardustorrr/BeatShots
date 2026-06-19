import type { Circle, Vector2 } from "../types";
import { distanceSquared, normalize } from "../utils/math";

export class Bullet implements Circle {
  position: Vector2;
  radius = 5;
  speed = 800;
  damage = 1;
  alive = true;
  ownerId: string | null;
  private velocity: Vector2;

  constructor(position: Vector2, direction: Vector2, ownerId: string | null = null) {
    this.position = { ...position };
    this.ownerId = ownerId;
    const unit = normalize(direction);
    this.velocity = {
      x: unit.x * this.speed,
      y: unit.y * this.speed
    };
  }

  update(deltaSeconds: number, mapWidth: number, mapHeight: number): void {
    this.position.x += this.velocity.x * deltaSeconds;
    this.position.y += this.velocity.y * deltaSeconds;

    if (
      this.position.x < -40 ||
      this.position.y < -40 ||
      this.position.x > mapWidth + 40 ||
      this.position.y > mapHeight + 40
    ) {
      this.alive = false;
    }
  }

  collidesWith(target: Circle): boolean {
    const radii = this.radius + target.radius;
    return distanceSquared(this.position, target.position) <= radii * radii;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "#f1d76a";
    ctx.shadowColor = "#f1d76a";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(this.position.x, this.position.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
