import "./styles.css";
import { GameScene } from "./scenes/GameScene";

const canvas = document.querySelector<HTMLCanvasElement>("#game");

if (!canvas) {
  throw new Error("Game canvas was not found.");
}

const scene = new GameScene(canvas);
scene.start();
