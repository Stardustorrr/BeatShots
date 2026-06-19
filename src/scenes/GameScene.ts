import { Bullet } from "../entities/Bullet";
import { Player } from "../entities/Player";
import { NetworkClient } from "../net/NetworkClient";
import type { NetworkBulletInfo, ServerMessage } from "../net/protocol";
import { BeatManager } from "../systems/BeatManager";
import { RhythmAudio } from "../systems/RhythmAudio";
import { HUD } from "../ui/HUD";
import type { Vector2 } from "../types";
import { normalize } from "../utils/math";
import { getDashResult } from "../utils/playerMovement";

type GameState = "PLAYING" | "ROUND LOST" | "ROUND WON";

const MAP_WIDTH = 1600;
const MAP_HEIGHT = 900;
const WIN_SECONDS = 60;

type RemotePlayer = {
  player: Player;
  aim: Vector2;
  color: string;
};

export class GameScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly beatManager = new BeatManager(120);
  private readonly rhythmAudio = new RhythmAudio(this.beatManager);
  private readonly hud = new HUD();
  private readonly network = new NetworkClient();
  private readonly player = new Player({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
  private readonly remotePlayers = new Map<string, RemotePlayer>();
  private bullets: Bullet[] = [];
  private networkBullets: NetworkBulletInfo[] = [];
  private keys = new Set<string>();
  private mouseScreen: Vector2 = { x: 0, y: 0 };
  private camera: Vector2 = { x: 0, y: 0 };
  private state: GameState = "PLAYING";
  private lastTimeMs = 0;
  private animationFrame = 0;
  private playerId: string | null = null;
  private playerIndex = 0;
  private networkText = "Net: offline";
  private inputCounter = 0;
  private networkBeatStartMs: number | null = null;
  private roundLocked = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("2D canvas context is not available.");
    }

    this.ctx = context;
    this.resize();
    this.bindEvents();
    this.bindNetwork();
    this.network.connect();
  }

  start(): void {
    const now = performance.now();
    this.beatManager.start(now);
    this.lastTimeMs = now;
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
    if (this.state !== "PLAYING" || !this.rhythmAudio.isActive || this.roundLocked) {
      return;
    }

    this.player.update(deltaSeconds);
    for (const remote of this.remotePlayers.values()) {
      remote.player.update(deltaSeconds);
    }

    if (!this.network.isConnected) {
      for (const bullet of this.bullets) {
        bullet.update(deltaSeconds, MAP_WIDTH, MAP_HEIGHT);
        this.resolveLocalPlayerBulletHit(bullet, nowMs);
      }

      this.bullets = this.bullets.filter((bullet) => bullet.alive);
    }

    const elapsedSeconds = this.beatManager.getElapsedMs(nowMs) / 1000;
    if (elapsedSeconds >= WIN_SECONDS && !this.network.isConnected) {
      this.state = "ROUND WON";
    }
  }

  private tryShoot(): void {
    if (this.state !== "PLAYING" || this.roundLocked) {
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
    if (this.network.isConnected && this.playerId) {
      this.sendNetworkInput("SHOOT", input.beatIndex, input.judgement, direction);
      return;
    }

    this.applyShoot(this.player, direction);
    this.hud.showFeedback(input.judgement, nowMs);
  }

  private startRhythmIfNeeded(): boolean {
    if (this.rhythmAudio.isActive) {
      return false;
    }

    const nowMs = performance.now();
    if (this.networkBeatStartMs === null) {
      this.beatManager.start(nowMs);
    }
    this.lastTimeMs = nowMs;
    void this.rhythmAudio.start();
    this.hud.showFeedback("START", nowMs);
    return true;
  }

  private tryDash(key: string): void {
    if (this.state !== "PLAYING" || this.roundLocked) {
      return;
    }

    const nowMs = performance.now();
    const direction = this.keyToDirection(key);
    const input = this.beatManager.consumeInput(nowMs);

    if (!input.accepted || input.action !== "MOVE") {
      this.hud.showFeedback(input.alreadyUsed ? "USED" : "MISS", nowMs);
      return;
    }

    if (this.network.isConnected && this.playerId) {
      this.sendNetworkInput("MOVE", input.beatIndex, input.judgement, direction);
      return;
    }

    this.applyDash(this.player, direction);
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

    if (this.network.isConnected) {
      this.drawNetworkBullets();
    } else {
      for (const bullet of this.bullets) {
        bullet.draw(this.ctx);
      }
    }

    for (const remote of this.remotePlayers.values()) {
      remote.player.draw(this.ctx, remote.aim, remote.color);
    }

    this.player.draw(this.ctx, aimWorld, this.playerIndex === 0 ? "#69b7a6" : "#d8b35e");

    this.ctx.restore();
    this.hud.draw(
      this.ctx,
      this.beatManager,
      this.player.hp,
      this.getOpponentHp(),
      elapsedSeconds,
      this.state,
      this.rhythmAudio.isActive,
      this.networkText,
      nowMs
    );
  }

  private bindNetwork(): void {
    this.network.onStatus((status) => {
      this.networkText = `Net: ${status.toLowerCase()}`;
    });
    this.network.onMessage((message) => this.handleNetworkMessage(message));
  }

  private handleNetworkMessage(message: ServerMessage): void {
    if (message.type === "welcome") {
      this.playerId = message.playerId;
      this.playerIndex = message.playerIndex;
      const selfInfo = message.players.find((networkPlayer) => networkPlayer.id === message.playerId);
      this.player.position = selfInfo?.position ?? this.spawnPositionForIndex(message.playerIndex);
      this.networkBeatStartMs = this.toLocalServerTime(
        message.serverStartTimeMs,
        message.serverNowMs
      );
      this.beatManager.setStartTime(this.networkBeatStartMs);
      this.lastTimeMs = performance.now();
      this.networkText = `Net: P${message.playerIndex + 1} connected`;
      this.roundLocked = false;
      this.state = "PLAYING";

      for (const networkPlayer of message.players) {
        if (networkPlayer.id !== this.playerId) {
          this.ensureRemotePlayer(networkPlayer.id, networkPlayer.index, networkPlayer.position);
        }
      }

      return;
    }

    if (message.type === "snapshot") {
      this.setPlayersFromNetwork(message.players);
      this.networkBullets = message.bullets;
      return;
    }

    if (message.type === "player_hp") {
      this.setPlayerHp(message.playerId, message.hp);
      return;
    }

    if (message.type === "round_over") {
      this.setPlayersFromNetwork(message.players);
      this.roundLocked = true;
      this.bullets = [];
      this.state = message.winnerId === this.playerId ? "ROUND WON" : "ROUND LOST";
      const nextStartLocalMs = this.toLocalServerTime(
        message.nextRoundStartTimeMs,
        message.serverNowMs
      );
      const seconds = Math.max(0, Math.ceil((nextStartLocalMs - performance.now()) / 1000));
      this.networkText = `Next round in ${seconds}s`;
      return;
    }

    if (message.type === "round_start") {
      this.setPlayersFromNetwork(message.players);
      this.bullets = [];
      this.roundLocked = false;
      this.state = "PLAYING";
      this.networkBeatStartMs = this.toLocalServerTime(
        message.serverStartTimeMs,
        message.serverNowMs
      );
      this.beatManager.setStartTime(this.networkBeatStartMs);
      this.lastTimeMs = performance.now();
      this.networkText = "Net: round start";
      return;
    }

    if (message.type === "player_joined") {
      if (message.player.id !== this.playerId) {
        this.ensureRemotePlayer(message.player.id, message.player.index, message.player.position);
      }
      return;
    }

    if (message.type === "player_left") {
      this.remotePlayers.delete(message.playerId);
      return;
    }

    if (message.type === "input_accepted") {
      const isLocal = message.playerId === this.playerId;
      const actor = isLocal
        ? this.player
        : this.ensureRemotePlayer(message.playerId, 1, message.position).player;

      actor.position = { ...message.position };

      if (message.action === "SHOOT") {
        if (isLocal) {
          this.hud.showFeedback(message.judgement, performance.now());
        }
      } else {
        actor.position = { ...message.resultPosition };
        if (isLocal) {
          this.hud.showFeedback("DASH", performance.now());
        }
      }

      const remote = this.remotePlayers.get(message.playerId);
      if (remote) {
        remote.aim = {
          x: actor.position.x + message.direction.x * 80,
          y: actor.position.y + message.direction.y * 80
        };
      }
      return;
    }

    if (message.type === "input_rejected") {
      this.hud.showFeedback(message.reason === "BEAT_ALREADY_USED" ? "USED" : "MISS", performance.now());
      this.networkText = `Net: rejected ${message.reason}`;
    }
  }

  private toLocalServerTime(serverTargetMs: number, serverNowMs: number): number {
    return performance.now() + (serverTargetMs - serverNowMs);
  }

  private sendNetworkInput(
    action: "SHOOT" | "MOVE",
    beatIndex: number,
    judgement: "PERFECT" | "GOOD" | "MISS",
    direction: Vector2
  ): void {
    this.inputCounter += 1;
    const normalizedDirection = normalize(direction);
    const resultPosition =
      action === "MOVE"
        ? getDashResult(this.player.position, normalizedDirection, MAP_WIDTH, MAP_HEIGHT)
        : { ...this.player.position };
    const sent = this.network.sendInput({
      type: "input",
      inputId: `${this.playerId}-${this.inputCounter}`,
      action,
      beatIndex,
      judgement,
      direction: normalizedDirection,
      position: this.player.position,
      resultPosition
    });

    if (!sent) {
      if (action === "SHOOT") {
        this.applyShoot(this.player, direction);
        this.hud.showFeedback(judgement, performance.now());
      } else {
        this.applyDash(this.player, direction);
        this.hud.showFeedback("DASH", performance.now());
      }
    }
  }

  private ensureRemotePlayer(playerId: string, playerIndex: number, position?: Vector2): RemotePlayer {
    const existing = this.remotePlayers.get(playerId);

    if (existing) {
      if (position) {
        existing.player.position = { ...position };
      }
      return existing;
    }

    const remote: RemotePlayer = {
      player: new Player(position ?? this.spawnPositionForIndex(playerIndex)),
      aim: { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 },
      color: playerIndex === 0 ? "#69b7a6" : "#d8b35e"
    };
    this.remotePlayers.set(playerId, remote);
    return remote;
  }

  private applyShoot(actor: Player, direction: Vector2): void {
    const ownerId = actor === this.player ? this.playerId : this.findRemotePlayerId(actor);
    this.bullets.push(new Bullet(actor.position, direction, ownerId));
  }

  private applyDash(actor: Player, direction: Vector2): void {
    actor.dash(direction, MAP_WIDTH, MAP_HEIGHT);
  }

  private spawnPositionForIndex(index: number): Vector2 {
    return index === 0 ? { x: MAP_WIDTH * 0.3, y: MAP_HEIGHT / 2 } : { x: MAP_WIDTH * 0.7, y: MAP_HEIGHT / 2 };
  }

  private resolveLocalPlayerBulletHit(bullet: Bullet, nowMs: number): void {
    if (!bullet.alive) {
      return;
    }

    if (bullet.ownerId !== this.playerId && bullet.collidesWith(this.player)) {
      if (this.player.takeDamage()) {
        this.hud.showFeedback("HIT", nowMs);
      }
      bullet.alive = false;
      return;
    }

    for (const [playerId, remote] of this.remotePlayers) {
      if (bullet.ownerId === playerId) {
        continue;
      }

      if (bullet.collidesWith(remote.player)) {
        if (!this.network.isConnected) {
          remote.player.takeDamage();
        }
        bullet.alive = false;
        return;
      }
    }
  }

  private setPlayerHp(playerId: string, hp: number): void {
    if (playerId === this.playerId) {
      this.player.hp = hp;
      return;
    }

    const remote = this.remotePlayers.get(playerId);
    if (remote) {
      remote.player.hp = hp;
    }
  }

  private setPlayersFromNetwork(players: Array<{ id: string; index: number; position: Vector2; hp: number }>): void {
    for (const networkPlayer of players) {
      if (networkPlayer.id === this.playerId) {
        this.player.position = { ...networkPlayer.position };
        this.player.hp = networkPlayer.hp;
      } else {
        const remote = this.ensureRemotePlayer(
          networkPlayer.id,
          networkPlayer.index,
          networkPlayer.position
        );
        remote.player.hp = networkPlayer.hp;
      }
    }
  }

  private getOpponentHp(): number | null {
    const firstRemote = this.remotePlayers.values().next();
    return firstRemote.done ? null : firstRemote.value.player.hp;
  }

  private drawNetworkBullets(): void {
    for (const bullet of this.networkBullets) {
      this.ctx.save();
      this.ctx.fillStyle = "#f1d76a";
      this.ctx.shadowColor = "#f1d76a";
      this.ctx.shadowBlur = 12;
      this.ctx.beginPath();
      this.ctx.arc(bullet.position.x, bullet.position.y, 5, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();
    }
  }

  private findRemotePlayerId(player: Player): string | null {
    for (const [playerId, remote] of this.remotePlayers) {
      if (remote.player === player) {
        return playerId;
      }
    }

    return null;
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
