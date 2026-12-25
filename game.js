/**
 * G1718: Cryo Monochord
 * Core Canvas initialization, game loop, rendering system, and state management.
 */

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;

const GameState = Object.freeze({
  BOOT: "BOOT",
  TITLE: "TITLE",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  GAME_OVER: "GAME_OVER",
});

class StateManager {
  constructor(initialState = GameState.BOOT) {
    this.current = initialState;
    this.previous = null;
    this.elapsedInState = 0;
  }

  /**
   * Transition to a new game state.
   * @param {string} nextState
   */
  setState(nextState) {
    if (!Object.values(GameState).includes(nextState) || nextState === this.current) {
      return;
    }
    this.previous = this.current;
    this.current = nextState;
    this.elapsedInState = 0;
  }

  update(dt) {
    this.elapsedInState += dt;
  }
}

class Renderer {
  /**
   * @param {CanvasRenderingContext2D} ctx
   */
  constructor(ctx) {
    this.ctx = ctx;
  }

  clear() {
    const { ctx } = this;
    ctx.fillStyle = "#07101d";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  drawBackdrop() {
    const { ctx } = this;
    const gridSize = 64;

    ctx.save();
    ctx.strokeStyle = "rgba(120, 210, 255, 0.06)";
    ctx.lineWidth = 1;

    for (let x = 0; x <= LOGICAL_WIDTH; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }

    for (let y = 0; y <= LOGICAL_HEIGHT; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Render the current frame based on active game state.
   * @param {StateManager} stateManager
   * @param {number} fps
   */
  render(stateManager, fps) {
    this.clear();
    this.drawBackdrop();

    switch (stateManager.current) {
      case GameState.BOOT:
        this.drawCenteredMessage("INITIALIZING...", "Preparing G1718: Cryo Monochord");
        break;
      case GameState.TITLE:
        this.drawCenteredMessage(
          "G1718: CRYO MONOCHORD",
          "Press ENTER or Click to Enter Active State"
        );
        break;
      case GameState.PLAYING:
        this.drawCenteredMessage(
          "PLAYING STATE",
          "Engine ready — press P or ESC to pause"
        );
        break;
      case GameState.PAUSED:
        this.drawCenteredMessage("PAUSED", "Press P or ESC to resume");
        break;
      case GameState.GAME_OVER:
        this.drawCenteredMessage("GAME OVER", "Press ENTER to return to Title");
        break;
    }

    this.drawHud(stateManager.current, fps);
  }

  drawCenteredMessage(title, subtitle) {
    const { ctx } = this;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#e6f4ff";
    ctx.font = "600 44px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(title, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 20);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "400 20px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(subtitle, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 28);
    ctx.restore();
  }

  drawHud(stateName, fps) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = "rgba(186, 230, 253, 0.7)";
    ctx.font = "500 14px 'Consolas', monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(`STATE: ${stateName}`, 16, 16);
    ctx.fillText(`FPS: ${Math.round(fps)}`, 16, 36);
    ctx.restore();
  }
}

class Game {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.stateManager = new StateManager(GameState.BOOT);
    this.renderer = new Renderer(this.ctx);

    this.lastTimestamp = 0;
    this.fps = 60;
    this.rafId = null;

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.loop = this.loop.bind(this);
  }

  init() {
    this.configureCanvas();
    window.addEventListener("keydown", this.handleKeyDown);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);

    // Transition from BOOT to TITLE once initialization completes.
    this.stateManager.setState(GameState.TITLE);
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  configureCanvas() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = LOGICAL_WIDTH * dpr;
    this.canvas.height = LOGICAL_HEIGHT * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  handleKeyDown(event) {
    const { current } = this.stateManager;

    if (current === GameState.TITLE && (event.key === "Enter" || event.key === " ")) {
      this.stateManager.setState(GameState.PLAYING);
    } else if (
      (current === GameState.PLAYING || current === GameState.PAUSED) &&
      (event.key === "p" || event.key === "P" || event.key === "Escape")
    ) {
      this.stateManager.setState(
        current === GameState.PLAYING ? GameState.PAUSED : GameState.PLAYING
      );
    } else if (current === GameState.GAME_OVER && event.key === "Enter") {
      this.stateManager.setState(GameState.TITLE);
    }
  }

  handlePointerDown() {
    if (this.stateManager.current === GameState.TITLE) {
      this.stateManager.setState(GameState.PLAYING);
    }
  }

  update(dt) {
    this.stateManager.update(dt);
  }

  loop(timestamp) {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;

    // Cap delta time to avoid large jumps when switching browser tabs.
    const dt = Math.min(rawDt, 0.1);
    if (rawDt > 0) {
      this.fps = 0.9 * this.fps + 0.1 * (1 / rawDt);
    }

    this.update(dt);
    this.renderer.render(this.stateManager, this.fps);

    this.rafId = requestAnimationFrame(this.loop);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("gameCanvas");
  if (!canvas) {
    return;
  }
  const game = new Game(canvas);
  game.init();
});
