/**
 * G1718: Cryo Monochord
 * Canvas initialization, cryogenic vault backdrop, game loop, state & menu management.
 */

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;

const GameState = Object.freeze({
  BOOT: "BOOT",
  TITLE: "TITLE",
  LEVEL_SELECT: "LEVEL_SELECT",
  INSTRUCTIONS: "INSTRUCTIONS",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  GAME_OVER: "GAME_OVER",
});

class SoundManager {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  ensureContext() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.playChime(587.33, 0.08);
    }
    return this.enabled;
  }

  playChime(freq = 523.25, duration = 0.09) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + duration);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }
}

class StateManager {
  constructor(initialState = GameState.BOOT) {
    this.current = initialState;
    this.previous = null;
    this.elapsedInState = 0;
  }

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
  constructor(ctx) {
    this.ctx = ctx;
    this.time = 0;
    this.particles = Array.from({ length: 48 }, () => ({
      x: Math.random() * LOGICAL_WIDTH,
      y: Math.random() * LOGICAL_HEIGHT,
      r: 1 + Math.random() * 2.2,
      speedY: 12 + Math.random() * 24,
      alpha: 0.2 + Math.random() * 0.55,
    }));
  }

  update(dt) {
    this.time += dt;
    for (const p of this.particles) {
      p.y += p.speedY * dt;
      if (p.y > LOGICAL_HEIGHT + 4) {
        p.y = -4;
        p.x = Math.random() * LOGICAL_WIDTH;
      }
    }
  }

  render(stateManager, fps, selectedLevel) {
    const { ctx } = this;
    ctx.fillStyle = "#040b16";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    this.drawCryoVaultBackdrop();
    this.drawFrostParticles();

    if (stateManager.current === GameState.PLAYING) {
      this.drawPlayingPlaceholder(selectedLevel);
    }

    this.drawHud(stateManager.current, fps, selectedLevel);
  }

  drawCryoVaultBackdrop() {
    const { ctx, time } = this;

    // Vertical cryogenic light beams
    const beamPositions = [220, 640, 1060];
    for (const bx of beamPositions) {
      const grad = ctx.createLinearGradient(bx, 0, bx, LOGICAL_HEIGHT);
      grad.addColorStop(0, "rgba(56, 189, 248, 0.10)");
      grad.addColorStop(0.5, "rgba(14, 165, 233, 0.03)");
      grad.addColorStop(1, "rgba(56, 189, 248, 0.08)");
      ctx.fillStyle = grad;
      ctx.fillRect(bx - 55, 0, 110, LOGICAL_HEIGHT);
    }

    // Subtle frozen vault grid
    ctx.save();
    ctx.strokeStyle = "rgba(125, 211, 252, 0.055)";
    ctx.lineWidth = 1;
    const gridSize = 64;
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

    // Subtle monochord resonance wave
    ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += 16) {
      const y = LOGICAL_HEIGHT * 0.82 + Math.sin(x * 0.012 + time * 1.8) * 14;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawFrostParticles() {
    const { ctx } = this;
    ctx.save();
    for (const p of this.particles) {
      ctx.fillStyle = `rgba(186, 230, 253, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPlayingPlaceholder(selectedLevel) {
    const { ctx } = this;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e0f2fe";
    ctx.font = "600 36px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(`SECTOR 0${selectedLevel} ACTIVE`, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 16);
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "400 18px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("Press P or ESC to open Stasis Pause Menu", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 24);
    ctx.restore();
  }

  drawHud(stateName, fps, selectedLevel) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = "rgba(186, 230, 253, 0.65)";
    ctx.font = "500 13px 'Consolas', monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(`STATE: ${stateName} | SECTOR: 0${selectedLevel} | FPS: ${Math.round(fps)}`, 16, 14);
    ctx.restore();
  }
}

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.stateManager = new StateManager(GameState.BOOT);
    this.renderer = new Renderer(this.ctx);
    this.sound = new SoundManager();
    this.selectedLevel = 1;

    this.lastTimestamp = 0;
    this.fps = 60;

    this.screens = {
      [GameState.TITLE]: document.getElementById("screenTitle"),
      [GameState.LEVEL_SELECT]: document.getElementById("screenLevels"),
      [GameState.INSTRUCTIONS]: document.getElementById("screenInstructions"),
      [GameState.PAUSED]: document.getElementById("screenPaused"),
    };

    this.loop = this.loop.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  init() {
    this.configureCanvas();
    this.bindMenuEvents();
    window.addEventListener("keydown", this.handleKeyDown);

    this.transitionTo(GameState.TITLE);
    this.lastTimestamp = performance.now();
    requestAnimationFrame(this.loop);
  }

  configureCanvas() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = LOGICAL_WIDTH * dpr;
    this.canvas.height = LOGICAL_HEIGHT * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  transitionTo(nextState) {
    this.stateManager.setState(nextState);
    for (const [stateKey, el] of Object.entries(this.screens)) {
      if (!el) continue;
      const isActive = stateKey === nextState;
      if (isActive) {
        el.hidden = false;
        requestAnimationFrame(() => el.classList.add("active"));
      } else {
        el.classList.remove("active");
        setTimeout(() => {
          if (this.stateManager.current !== stateKey) {
            el.hidden = true;
          }
        }, 260);
      }
    }
  }

  bindMenuEvents() {
    const btnPlay = document.getElementById("btnPlay");
    const btnLevels = document.getElementById("btnLevels");
    const btnInstructions = document.getElementById("btnInstructions");
    const btnSound = document.getElementById("btnSound");
    const btnLevelsBack = document.getElementById("btnLevelsBack");
    const btnLevelsPlay = document.getElementById("btnLevelsPlay");
    const btnInstructionsBack = document.getElementById("btnInstructionsBack");
    const btnResume = document.getElementById("btnResume");
    const btnPauseSound = document.getElementById("btnPauseSound");
    const btnExitToMenu = document.getElementById("btnExitToMenu");
    const levelCards = document.querySelectorAll(".level-card");

    const syncSoundButtons = () => {
      const label = `SOUND: ${this.sound.enabled ? "ON" : "OFF"}`;
      btnSound.textContent = label;
      btnSound.setAttribute("aria-pressed", String(this.sound.enabled));
      btnPauseSound.textContent = label;
    };

    btnPlay.addEventListener("click", () => {
      this.sound.playChime(659.25, 0.12);
      this.transitionTo(GameState.PLAYING);
    });

    btnLevels.addEventListener("click", () => {
      this.sound.playChime(523.25, 0.08);
      this.transitionTo(GameState.LEVEL_SELECT);
    });

    btnInstructions.addEventListener("click", () => {
      this.sound.playChime(523.25, 0.08);
      this.transitionTo(GameState.INSTRUCTIONS);
    });

    btnSound.addEventListener("click", () => {
      this.sound.toggle();
      syncSoundButtons();
    });

    btnPauseSound.addEventListener("click", () => {
      this.sound.toggle();
      syncSoundButtons();
    });

    btnLevelsBack.addEventListener("click", () => {
      this.sound.playChime(440, 0.08);
      this.transitionTo(GameState.TITLE);
    });

    btnLevelsPlay.addEventListener("click", () => {
      this.sound.playChime(659.25, 0.12);
      this.transitionTo(GameState.PLAYING);
    });

    btnInstructionsBack.addEventListener("click", () => {
      this.sound.playChime(440, 0.08);
      this.transitionTo(GameState.TITLE);
    });

    btnResume.addEventListener("click", () => {
      this.sound.playChime(587.33, 0.08);
      this.transitionTo(GameState.PLAYING);
    });

    btnExitToMenu.addEventListener("click", () => {
      this.sound.playChime(392, 0.1);
      this.transitionTo(GameState.TITLE);
    });

    levelCards.forEach((card) => {
      card.addEventListener("click", () => {
        this.sound.playChime(587.33, 0.07);
        levelCards.forEach((c) => c.classList.remove("selected"));
        card.classList.add("selected");
        this.selectedLevel = Number(card.dataset.level) || 1;
        document.getElementById("selectedLevelTag").textContent = `SECTOR 0${this.selectedLevel}`;
        document.getElementById("pauseSectorLabel").textContent = `SECTOR 0${this.selectedLevel}`;
      });
    });
  }

  handleKeyDown(event) {
    const { current } = this.stateManager;

    if (current === GameState.TITLE && event.key === "Enter") {
      this.sound.playChime(659.25, 0.12);
      this.transitionTo(GameState.PLAYING);
    } else if (
      (current === GameState.PLAYING || current === GameState.PAUSED) &&
      (event.key === "p" || event.key === "P" || event.key === "Escape")
    ) {
      this.sound.playChime(493.88, 0.08);
      this.transitionTo(current === GameState.PLAYING ? GameState.PAUSED : GameState.PLAYING);
    } else if (
      (current === GameState.LEVEL_SELECT || current === GameState.INSTRUCTIONS) &&
      event.key === "Escape"
    ) {
      this.sound.playChime(440, 0.08);
      this.transitionTo(GameState.TITLE);
    }
  }

  loop(timestamp) {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(rawDt, 0.1);

    if (rawDt > 0) {
      this.fps = 0.9 * this.fps + 0.1 * (1 / rawDt);
    }

    this.stateManager.update(dt);
    this.renderer.update(dt);
    this.renderer.render(this.stateManager, this.fps, this.selectedLevel);

    requestAnimationFrame(this.loop);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("gameCanvas");
  if (!canvas) return;
  const game = new Game(canvas);
  game.init();
});
