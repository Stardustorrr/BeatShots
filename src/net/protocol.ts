import type { BeatAction, BeatJudgement } from "../systems/BeatManager";
import type { Vector2 } from "../types";

export type NetworkPlayerInfo = {
  id: string;
  index: number;
  position: Vector2;
  hp: number;
};

export type NetworkBulletInfo = {
  id: string;
  ownerId: string;
  position: Vector2;
};

export type ClientInputMessage = {
  type: "input";
  inputId: string;
  action: BeatAction;
  beatIndex: number;
  judgement: BeatJudgement;
  direction: Vector2;
  position: Vector2;
  resultPosition: Vector2;
};

export type ClientMessage = ClientInputMessage;

export type ServerMessage =
  | {
      type: "welcome";
      playerId: string;
      playerIndex: number;
      bpm: number;
      mapWidth: number;
      mapHeight: number;
      serverNowMs: number;
      serverStartTimeMs: number;
      players: NetworkPlayerInfo[];
    }
  | {
      type: "player_joined";
      player: NetworkPlayerInfo;
    }
  | {
      type: "player_left";
      playerId: string;
    }
  | {
      type: "input_accepted";
      inputId: string;
      playerId: string;
      action: BeatAction;
      beatIndex: number;
      judgement: BeatJudgement;
      direction: Vector2;
      position: Vector2;
      resultPosition: Vector2;
    }
  | {
      type: "snapshot";
      serverNowMs: number;
      players: NetworkPlayerInfo[];
      bullets: NetworkBulletInfo[];
    }
  | {
      type: "player_hp";
      playerId: string;
      hp: number;
    }
  | {
      type: "round_over";
      winnerId: string | null;
      loserId: string;
      nextRoundStartTimeMs: number;
      serverNowMs: number;
      players: NetworkPlayerInfo[];
    }
  | {
      type: "round_start";
      serverStartTimeMs: number;
      serverNowMs: number;
      players: NetworkPlayerInfo[];
    }
  | {
      type: "input_rejected";
      inputId: string;
      reason: string;
    }
  | {
      type: "room_full";
    };
