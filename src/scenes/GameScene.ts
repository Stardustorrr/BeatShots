import { Bullet } from "../entities/Bullet";
import { Enemy } from "../entities/Enemy";
import { Player } from "../entities/Player";
import { BeatManager } from "../systems/BeatManager";
import { RhythmAudio } from "../systems/RhythmAudio";
import { HUD } from "../ui/HUD";
import type { Vector2 } from "../types";
import { normalize } from "../utils/math";

type GameState = "PLAYING" | "GAME OVER" | "YOU WIN";

const MAP_WIDTH = 1600;
const MAP_HEIGHT = 900;
const WIN_SECONDS = 60;
const MAX_ENEMIES = 10;

export class GameScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly beatManager = new BeatManager(120);
  private readonly rhythmAudio = new RhythmAudio(this.beatManager);
  private readonly hud = new HUD();
  private readonly player = new Player({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
  private bullets: Bullet[] = [];
  private enemies: Enemy[] = [];
  private keys = new Set<string>();
  private mouseScreen: Vector2 = { x: 0, y: 0 };
  private camera: Vector2 = { x: 0, y: 0 };
  private state: GameState = "PLAYING";
  private lastTimeMs = 0;
  private nextSpawnMs = 0;
  private lastEnemyMoveBeatIndex = -1;
  private animationFrame = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("2D canvas context is not available.");
    }

    this.ctx = context;
    this.resize();
    this.bindEvents();
  }

  start(): void {
    const now = performance.now();
    this.beatManager.start(now);
    this.lastTimeMs = now;
    this.nextSpawnMs = now + 1000;
    this.loop(now);
  }

  private bindEvents(): void {
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("mousemove", (event) => {
      this.mouseScreen = { x: event.clientX, y: event.clientY };
    });
    window.addEventListener("mousedown", (event) => {
      if (event.button === 0) {
        if (this.startRhythmIfNeeded()) {
          return;
        }

        this.tryShoot();
      }
    });
    window.addEventListener("keydown", (event) => {
      const key = event.key.toLowerCase();
      if (["w", "a", "s", "d"].includes(key) && !event.repeat) {
        if (this.startRhythmIfNeeded()) {
          return;
        }

        this.keys.add(key);
        this.tryDash(key);
      }
    });
    window.addEventListener("keyup", (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
  }

  private resize(): void {
    const scale = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(window.innerWidth * scale);
    this.canvas.height = Math.floor(window.innerHeight * scale);
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  private loop = (nowMs: number): void => {
    const deltaSeconds = Math.min(0.05, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;

    this.update(deltaSeconds, nowMs);
    this.draw(nowMs);

    this.animationFrame = window.requestAnimationFrame(this.loop);
  };

  private update(deltaSeconds: number, nowMs: number): void {
    if (this.state !== "PLAYING" || !this.rhythmAudio.isActive) {
      return;
    }

    this.player.update(deltaSeconds);
    this.spawnEnemies(nowMs);
    this.moveEnemiesOnWeakBeat(nowMs);

    for (const enemy of this.enemies) {
      if (enemy.touches(this.player) && this.player.takeDamage()) {
        this.hud.showFeedback("HIT", nowMs);
      }
    }

    for (const bullet of this.bullets) {
      bullet.update(deltaSeconds, MAP_WIDTH, MAP_HEIGHT);

      for (const enemy of this.enemies) {
        if (enemy.alive && bullet.alive && bullet.collidesWith(enemy)) {
          enemy.damage(bullet.damage);
          bullet.alive = false;
        }
      }
    }

    this.bullets = this.bullets.filter((bullet) => bullet.alive);
    this.enemies = this.enemies.filter((enemy) => enemy.alive);

    const elapsedSeconds = this.beatManager.getElapsedMs(nowMs) / 1000;
    if (!this.player.alive) {
      this.state = "GAME OVER";
    } else if (elapsedSeconds >= WIN_SECONDS) {
      this.state = "YOU WIN";
    }
  }

  private tryShoot(): void {
    if (this.state !== "PLAYING") {
      return;
    }

    const nowMs = performance.now();
    const input = this.beatManager.consumeInput(nowMs);

    if (!input.accepted || input.action !== "SHOOT") {
      this.hud.showFeedback(input.alreadyUsed ? "USED" : "MISS", nowMs);
      return;
    }

    const aimWorld = this.screenToWorld(this.mouseScreen);
    const direction = {
      x: aimWorld.x - this.player.position.x,
      y: aimWorld.y - this.player.position.y
    };
    this.bullets.push(new Bullet(this.player.position, direction));
    this.hud.showFeedback(input.judgement, nowMs);
  }

  private startRhythmIfNeeded(): boolean {
    if (this.rhythmAudio.isActive) {
      return false;
    }

    const nowMs = performance.now();
    this.beatManager.start(nowMs);
    this.lastTimeMs = nowMs;
    this.nextSpawnMs = nowMs + 1000;
    void this.rhythmAudio.start();
    this.hud.showFeedback("START", nowMs);
    return true;
  }

  private tryDash(key: string): void {
    if (this.state !== "PLAYING") {
      return;
    }

    const nowMs = performance.now();
    const direction = this.keyToDirection(key);
    const input = this.beatManager.consumeInput(nowMs);

    if (!input.accepted || input.action !== "MOVE") {
      this.hud.showFeedback(input.alreadyUsed ? "USED" : "MISS", nowMs);
      return;
    }

    this.player.dash(direction, MAP_WIDTH, MAP_HEIGHT);
    this.hud.showFeedback("DASH", nowMs);
  }

  private keyToDirection(key: string): Vector2 {
    const direction = { x: 0, y: 0 };
    const activeKeys = new Set(this.keys);
    activeKeys.add(key);

    if (activeKeys.has("w")) {
      direction.y -= 1;
    }
    if (activeKeys.has("s")) {
      direction.y += 1;
    }
    if (activeKeys.has("a")) {
      direction.x -= 1;
    }
    if (activeKeys.has("d")) {
      direction.x += 1;
    }

    return normalize(direction);
  }

  private spawnEnemies(nowMs: number): void {
    if (nowMs < this.nextSpawnMs || this.enemies.length >= MAX_ENEMIES) {
      return;
    }

    this.enemies.push(new Enemy(this.randomEdgePosition()));
    this.nextSpawnMs = nowMs + 1000;
  }

  private moveEnemiesOnWeakBeat(nowMs: number): void {
    const beatIndex = this.beatManager.getBeatIndex(nowMs);
    const beatInBar = this.beatManager.getBeatInBarByIndex(beatIndex);
    const shouldMove = (beatInBar === 2 || beatInBar === 4) && beatIndex !== this.lastEnemyMoveBeatIndex;

    if (!shouldMove) {
      return;
    }

    for (const enemy of this.enemies) {
      enemy.moveRandom(MAP_WIDTH, MAP_HEIGHT);
    }

    this.lastEnemyMoveBeatIndex = beatIndex;
  }

  private randomEdgePosition(): Vector2 {
    const side = Math.floor(Math.random() * 4);

    if (side === 0) {
      return { x: Math.random() * MAP_WIDTH, y: 24 };
    }
    if (side === 1) {
      return { x: MAP_WIDTH - 24, y: Math.random() * MAP_HEIGHT };
    }
    if (side === 2) {
      return { x: Math.random() * MAP_WIDTH, y: MAP_HEIGHT - 24 };
    }

    return { x: 24, y: Math.random() * MAP_HEIGHT };
  }

  private draw(nowMs: number): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const elapsedSeconds = this.beatManager.getElapsedMs(nowMs) / 1000;
    const aimWorld = this.screenToWorld(this.mouseScreen);
    const scale = window.devicePixelRatio || 1;

    this.updateCamera(width, height);

    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.ctx.clearRect(0, 0, width, height);
    this.ctx.save();
    this.ctx.translate(-this.camera.x, -this.camera.y);

    this.drawMap();

    for (const bullet of this.bullets) {
      bullet.draw(this.ctx);
    }

    for (const enemy of this.enemies) {
      enemy.draw(this.ctx);
    }

    this.player.draw(this.ctx, aimWorld);

    this.ctx.restore();
    this.hud.draw(
      this.ctx,
      this.beatManager,
      this.player.hp,
      elapsedSeconds,
      this.state,
      this.rhythmAudio.isActive,
      nowMs
    );
  }

  private drawMap(): void {
    this.ctx.fillStyle = "#1b201d";
    this.ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.ctx.strokeStyle = "rgba(247, 243, 232, 0.12)";
    this.ctx.lineWidth = 2;
    this.ctx.strokeRect(1, 1, MAP_WIDTH - 2, MAP_HEIGHT - 2);

    this.ctx.strokeStyle = "rgba(247, 243, 232, 0.045)";
    this.ctx.lineWidth = 1;
    for (let x = 0; x <= MAP_WIDTH; x += 80) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, MAP_HEIGHT);
      this.ctx.stroke();
    }
    for (let y = 0; y <= MAP_HEIGHT; y += 80) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(MAP_WIDTH, y);
      this.ctx.stroke();
    }
  }

  private updateCamera(screenWidth: number, screenHeight: number): void {
    this.camera.x = Math.max(
      0,
      Math.min(this.player.position.x - screenWidth / 2, MAP_WIDTH - screenWidth)
    );
    this.camera.y = Math.max(
      0,
      Math.min(this.player.position.y - screenHeight / 2, MAP_HEIGHT - screenHeight)
    );
  }

  private screenToWorld(screen: Vector2): Vector2 {
    return {
      x: screen.x + this.camera.x,
      y: screen.y + this.camera.y
    };
  }

  stop(): void {
    window.cancelAnimationFrame(this.animationFrame);
    this.rhythmAudio.stop();
  }
}
