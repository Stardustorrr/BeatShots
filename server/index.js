import { WebSocketServer } from "ws";

const PORT = Number(process.env.BEATSHOT_WS_PORT ?? 3001);
const BPM = 120;
const BEAT_DURATION_MS = 60_000 / BPM;
const MAP_WIDTH = 1600;
const MAP_HEIGHT = 900;
const MAX_PLAYERS = 2;
const MAX_HP = 5;
const ROUND_RESTART_DELAY_MS = 5000;
const BULLET_SPEED = 800;
const BULLET_RADIUS = 5;
const PLAYER_RADIUS = 20;
const DASH_DISTANCE = 120;
const SNAPSHOT_INTERVAL_MS = 50;

const clients = new Map();
const usedInputs = new Map();
const bullets = new Map();
let nextPlayerNumber = 1;
let nextBulletId = 1;
let startTimeMs = Date.now() + 2000;
let roundActive = true;
let roundRestartTimer = null;
let lastTickMs = Date.now();

const wss = new WebSocketServer({ port: PORT });

wss.on("error", (error) => {
  console.error("WebSocket server error:", error);
});

wss.on("connection", (socket) => {
  if (clients.size >= MAX_PLAYERS) {
    send(socket, { type: "room_full" });
    socket.close(1000, "Room is full");
    return;
  }

  const playerId = `p${nextPlayerNumber}`;
  nextPlayerNumber += 1;
  const playerIndex = clients.size;
  const player = {
    id: playerId,
    index: playerIndex,
    position: spawnPositionForIndex(playerIndex),
    hp: MAX_HP
  };

  clients.set(socket, player);
  usedInputs.set(playerId, new Set());

  if (clients.size === 1) {
    resetRound(Date.now() + 2000);
  }

  send(socket, {
    type: "welcome",
    playerId,
    playerIndex,
    bpm: BPM,
    mapWidth: MAP_WIDTH,
    mapHeight: MAP_HEIGHT,
    serverNowMs: Date.now(),
    serverStartTimeMs: startTimeMs,
    players: [...clients.values()]
  });
  broadcast({ type: "player_joined", player }, socket);

  socket.on("message", (raw) => {
    let message;

    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (message.type === "input") {
      handleInput(socket, message);
    }
  });

  socket.on("close", () => {
    clients.delete(socket);
    usedInputs.delete(playerId);
    broadcast({ type: "player_left", playerId });
  });

  socket.on("error", (error) => {
    console.error(`Socket error from ${playerId}:`, error);
  });
});

function handleInput(socket, message) {
  const player = clients.get(socket);

  if (!player) {
    return;
  }

  if (!roundActive) {
    reject(socket, message.inputId, "ROUND_NOT_ACTIVE");
    return;
  }

  const input = sanitizeInput(message);

  if (!input) {
    reject(socket, message.inputId, "INVALID_INPUT");
    return;
  }

  if (Date.now() < startTimeMs) {
    reject(socket, input.inputId, "NOT_STARTED");
    return;
  }

  const currentServerBeat = Math.round((Date.now() - startTimeMs) / BEAT_DURATION_MS);

  if (Math.abs(input.beatIndex - currentServerBeat) > 2) {
    reject(socket, input.inputId, "BEAT_TOO_FAR");
    return;
  }

  const expectedAction = actionForBeat(input.beatIndex);

  if (input.action !== expectedAction) {
    reject(socket, input.inputId, "WRONG_BEAT_ACTION");
    return;
  }

  const playerUsedInputs = usedInputs.get(player.id);

  if (!playerUsedInputs || playerUsedInputs.has(input.beatIndex)) {
    reject(socket, input.inputId, "BEAT_ALREADY_USED");
    return;
  }

  if (!validateAndApplyAction(player, input)) {
    reject(socket, input.inputId, "POSITION_REJECTED");
    return;
  }

  playerUsedInputs.add(input.beatIndex);

  broadcast({
    type: "input_accepted",
    inputId: input.inputId,
    playerId: player.id,
    action: input.action,
    beatIndex: input.beatIndex,
    judgement: input.judgement,
    direction: input.direction,
    position: player.position,
    resultPosition: player.position
  });
}

function sanitizeInput(message) {
  const action = message.action === "SHOOT" || message.action === "MOVE" ? message.action : null;
  const beatIndex = Number(message.beatIndex);

  if (!message.inputId || !action || !Number.isInteger(beatIndex)) {
    return null;
  }

  return {
    inputId: String(message.inputId).slice(0, 80),
    action,
    judgement: ["PERFECT", "GOOD", "MISS"].includes(message.judgement)
      ? message.judgement
      : "GOOD",
    beatIndex,
    direction: sanitizeVector(message.direction),
    position: sanitizePosition(message.position),
    resultPosition: sanitizePosition(message.resultPosition ?? message.position)
  };
}

function validateAndApplyAction(player, input) {
  if (input.action === "SHOOT") {
    spawnBullet(player, input.direction);
    return true;
  }

  const resultPosition = getDashResult(player.position, input.direction);
  const dx = resultPosition.x - player.position.x;
  const dy = resultPosition.y - player.position.y;
  const distance = Math.hypot(dx, dy);

  if (distance > DASH_DISTANCE + 1) {
    return false;
  }

  player.position = resultPosition;
  return true;
}

function spawnBullet(player, direction) {
  const unit = normalizeVector(direction);

  if (unit.x === 0 && unit.y === 0) {
    return;
  }

  const id = `b${nextBulletId}`;
  nextBulletId += 1;
  bullets.set(id, {
    id,
    ownerId: player.id,
    position: { ...player.position },
    velocity: {
      x: unit.x * BULLET_SPEED,
      y: unit.y * BULLET_SPEED
    }
  });
}

function sanitizeVector(value) {
  return normalizeVector({
    x: clampFinite(value?.x, -1, 1),
    y: clampFinite(value?.y, -1, 1)
  });
}

function sanitizePosition(value) {
  return {
    x: clampFinite(value?.x, 0, MAP_WIDTH),
    y: clampFinite(value?.y, 0, MAP_HEIGHT)
  };
}

function spawnPositionForIndex(index) {
  return index === 0
    ? { x: MAP_WIDTH * 0.3, y: MAP_HEIGHT / 2 }
    : { x: MAP_WIDTH * 0.7, y: MAP_HEIGHT / 2 };
}

function resetRound(nextStartTimeMs) {
  startTimeMs = nextStartTimeMs;
  roundActive = true;
  usedInputs.clear();
  bullets.clear();

  for (const player of clients.values()) {
    player.hp = MAX_HP;
    player.position = spawnPositionForIndex(player.index);
    usedInputs.set(player.id, new Set());
  }
}

function endRound(loserId, winnerId) {
  roundActive = false;
  const nextRoundStartTimeMs = Date.now() + ROUND_RESTART_DELAY_MS;
  broadcast({
    type: "round_over",
    winnerId,
    loserId,
    nextRoundStartTimeMs,
    serverNowMs: Date.now(),
    players: [...clients.values()]
  });

  if (roundRestartTimer) {
    clearTimeout(roundRestartTimer);
  }

  roundRestartTimer = setTimeout(() => {
    resetRound(Date.now() + 1000);
    broadcast({
      type: "round_start",
      serverStartTimeMs: startTimeMs,
      serverNowMs: Date.now(),
      players: [...clients.values()]
    });
  }, ROUND_RESTART_DELAY_MS);
}

function findPlayerById(playerId) {
  for (const player of clients.values()) {
    if (player.id === playerId) {
      return player;
    }
  }

  return null;
}

function tick() {
  const nowMs = Date.now();
  const deltaSeconds = Math.min(0.1, (nowMs - lastTickMs) / 1000);
  lastTickMs = nowMs;

  if (!roundActive) {
    return;
  }

  for (const bullet of bullets.values()) {
    bullet.position.x += bullet.velocity.x * deltaSeconds;
    bullet.position.y += bullet.velocity.y * deltaSeconds;

    if (
      bullet.position.x < -40 ||
      bullet.position.y < -40 ||
      bullet.position.x > MAP_WIDTH + 40 ||
      bullet.position.y > MAP_HEIGHT + 40
    ) {
      bullets.delete(bullet.id);
      continue;
    }

    for (const player of clients.values()) {
      if (player.id === bullet.ownerId || player.hp <= 0) {
        continue;
      }

      if (circlesOverlap(bullet.position, BULLET_RADIUS, player.position, PLAYER_RADIUS)) {
        bullets.delete(bullet.id);
        applyDamage(player, bullet.ownerId);
        break;
      }
    }
  }

  broadcastSnapshot();
}

function applyDamage(player, attackerId) {
  player.hp = Math.max(0, player.hp - 1);
  broadcast({
    type: "player_hp",
    playerId: player.id,
    hp: player.hp
  });

  if (player.hp === 0) {
    endRound(player.id, attackerId);
  }
}

function broadcastSnapshot() {
  if (clients.size === 0) {
    return;
  }

  broadcast({
    type: "snapshot",
    serverNowMs: Date.now(),
    players: [...clients.values()],
    bullets: [...bullets.values()].map((bullet) => ({
      id: bullet.id,
      ownerId: bullet.ownerId,
      position: bullet.position
    }))
  });
}

function getDashResult(position, direction) {
  const unit = normalizeVector(direction);

  if (unit.x === 0 && unit.y === 0) {
    return { ...position };
  }

  return {
    x: clampFinite(position.x + unit.x * DASH_DISTANCE, PLAYER_RADIUS, MAP_WIDTH - PLAYER_RADIUS),
    y: clampFinite(position.y + unit.y * DASH_DISTANCE, PLAYER_RADIUS, MAP_HEIGHT - PLAYER_RADIUS)
  };
}

function normalizeVector(vector) {
  const length = Math.hypot(Number(vector.x), Number(vector.y));

  if (!Number.isFinite(length) || length === 0) {
    return { x: 0, y: 0 };
  }

  return {
    x: Number(vector.x) / length,
    y: Number(vector.y) / length
  };
}

function circlesOverlap(aPosition, aRadius, bPosition, bRadius) {
  const dx = aPosition.x - bPosition.x;
  const dy = aPosition.y - bPosition.y;
  const radius = aRadius + bRadius;
  return dx * dx + dy * dy <= radius * radius;
}

function actionForBeat(beatIndex) {
  const beatInBar = (beatIndex % 4) + 1;
  return beatInBar === 1 || beatInBar === 3 ? "SHOOT" : "MOVE";
}

function clampFinite(value, min, max) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return Math.min(max, Math.max(min, number));
}

function reject(socket, inputId, reason) {
  send(socket, {
    type: "input_rejected",
    inputId: inputId ? String(inputId).slice(0, 80) : "",
    reason
  });
}

function broadcast(message, exceptSocket = null) {
  for (const socket of clients.keys()) {
    if (socket !== exceptSocket && socket.readyState === socket.OPEN) {
      send(socket, message);
    }
  }
}

function send(socket, message) {
  try {
    socket.send(JSON.stringify(message));
  } catch (error) {
    console.error("Failed to send WebSocket message:", error);
  }
}

console.log(`BeatShot WebSocket server listening on ws://localhost:${PORT}`);

setInterval(tick, SNAPSHOT_INTERVAL_MS);
