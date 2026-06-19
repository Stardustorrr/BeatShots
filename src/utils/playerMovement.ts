import type { Vector2 } from "../types";
import { clamp, normalize } from "./math";

export const PLAYER_RADIUS = 20;
export const PLAYER_DASH_DISTANCE = 120;

export function getDashResult(position: Vector2, direction: Vector2, mapWidth: number, mapHeight: number): Vector2 {
  const unit = normalize(direction);

  if (unit.x === 0 && unit.y === 0) {
    return { ...position };
  }

  return {
    x: clamp(position.x + unit.x * PLAYER_DASH_DISTANCE, PLAYER_RADIUS, mapWidth - PLAYER_RADIUS),
    y: clamp(position.y + unit.y * PLAYER_DASH_DISTANCE, PLAYER_RADIUS, mapHeight - PLAYER_RADIUS)
  };
}
