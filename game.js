/**
 * G1718: Cryo Monochord
 * Canvas initialization, 2D cryogenic storage vault environment, game loop, and state management.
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
  LEVEL_COMPLETE: "LEVEL_COMPLETE",
});

class SoundManager {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.masterGain = null;
    this.ambientStarted = false;
    this.lastBridgeTick = 0;
  }

  ensureContext() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 1 : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    if (this.ctx && !this.ambientStarted) {
      this.startAmbient();
    }
  }

  startAmbient() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;

    // Subtle cryogenic pad: two detuned low oscillators through a soft lowpass filter
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 340;

    const ambGain = this.ctx.createGain();
    ambGain.gain.value = 0.035;

    const osc1 = this.ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.value = 110;

    const osc2 = this.ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.value = 164.81;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(ambGain);
    ambGain.connect(this.masterGain);

    osc1.start();
    osc2.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 1 : 0, this.ctx.currentTime, 0.04);
    }
    if (this.enabled) {
      this.playChime(587.33, 0.08);
    }
    return this.enabled;
  }

  playChime(freq = 523.25, duration = 0.09) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + duration);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + duration);
  }

  playBridgeTick() {
    const now = performance.now();
    if (now - this.lastBridgeTick < 85) return;
    this.lastBridgeTick = now;
    this.playChime(880, 0.03);
  }

  playSuccessChord() {
    this.playChime(523.25, 0.18);
    setTimeout(() => this.playChime(659.25, 0.2), 70);
    setTimeout(() => this.playChime(783.99, 0.25), 140);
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

/**
 * Reusable Frost-Valve Monochord component supporting arbitrary string lengths,
 * a movable bridge that divides the string, and exact mathematical target ratios.
 */
class Monochord {
  /**
   * @param {object} config
   * @param {string} config.id
   * @param {number} config.x1
   * @param {number} config.y1
   * @param {number} config.x2
   * @param {number} config.y2
   * @param {[number, number]} config.targetRatio
   * @param {number} [config.initialBridge=0.35]
   * @param {number} [config.baseFreq=220]
   */
  constructor({ id, x1, y1, x2, y2, targetRatio, initialBridge = 0.35, baseFreq = 220 }) {
    this.id = id;
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2;
    this.y2 = y2;
    this.targetRatio = targetRatio;
    this.bridgeRatio = initialBridge;
    this.targetBridgeRatio = initialBridge;
    this.baseFreq = baseFreq;
    this.tolerance = 0.02; // 2% positioning tolerance
    this.pluckEnergy = 0;
    this.active = false;
    this.valveAnim = 0;
  }

  toggleValve() {
    this.active = !this.active;
    return this.active;
  }

  get length() {
    return Math.hypot(this.x2 - this.x1, this.y2 - this.y1);
  }

  get targetPosition() {
    const [a, b] = this.targetRatio;
    return a / (a + b);
  }

  get isAligned() {
    return this.active && Math.abs(this.bridgeRatio - this.targetPosition) <= this.tolerance;
  }

  getStringSections() {
    const total = this.length;
    return {
      leftLength: total * this.bridgeRatio,
      rightLength: total * (1 - this.bridgeRatio),
    };
  }

  getFormattedCurrentRatio() {
    const { leftLength, rightLength } = this.getStringSections();
    if (leftLength <= rightLength) {
      return `1:${(rightLength / leftLength).toFixed(2)}`;
    }
    return `${(leftLength / rightLength).toFixed(2)}:1`;
  }

  getBridgePoint() {
    return {
      x: this.x1 + (this.x2 - this.x1) * this.bridgeRatio,
      y: this.y1 + (this.y2 - this.y1) * this.bridgeRatio,
    };
  }

  setBridgeRatio(ratio) {
    if (!this.active) return;
    this.targetBridgeRatio = Math.max(0.08, Math.min(0.92, ratio));
  }

  moveBridge(delta) {
    if (!this.active) return;
    this.setBridgeRatio(this.targetBridgeRatio + delta);
  }

  pluck() {
    if (!this.active) return;
    this.pluckEnergy = 1.0;
  }

  update(dt) {
    const targetAnim = this.active ? 1 : 0;
    this.valveAnim += (targetAnim - this.valveAnim) * Math.min(1, 10 * dt);
    this.bridgeRatio += (this.targetBridgeRatio - this.bridgeRatio) * Math.min(1, 18 * dt);
    if (this.pluckEnergy > 0) {
      this.pluckEnergy = Math.max(0, this.pluckEnergy - dt * 1.4);
    }
  }

  render(ctx, time, isFocused) {
    const bp = this.getBridgePoint();
    const aligned = this.isAligned;
    const strokeColor = !this.active
      ? "rgba(125, 211, 252, 0.35)"
      : aligned
      ? "#6ee7b7"
      : isFocused
      ? "#e0f2fe"
      : "#bae6fd";
    const glowColor = aligned ? "#10b981" : "#38bdf8";

    // Draw two divided vibrating segments (still when valve is inactive)
    this.drawSegment(ctx, this.x1, this.y1, bp.x, bp.y, time, 1 / this.bridgeRatio, strokeColor, glowColor);
    this.drawSegment(ctx, bp.x, bp.y, this.x2, this.y2, time, 1 / (1 - this.bridgeRatio), strokeColor, glowColor);

    // Frost-valve anchor nodes with rotation/glow animation
    this.drawValve(ctx, this.x1, this.y1, time, aligned);
    this.drawValve(ctx, this.x2, this.y2, time, aligned);

    // Movable bridge
    ctx.save();
    if (isFocused) {
      ctx.strokeStyle = this.active ? "#38bdf8" : "rgba(125, 211, 252, 0.4)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = this.active ? 12 : 4;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = !this.active ? "#0a192c" : aligned ? "#065f46" : isFocused ? "#0e4a70" : "#0c2d48";
    ctx.strokeStyle = !this.active ? "rgba(125, 211, 252, 0.4)" : aligned ? "#6ee7b7" : isFocused ? "#e0f2fe" : "#7dd3fc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bp.x - 7, bp.y - 12, 14, 24, 3);
    ctx.fill();
    ctx.stroke();

    // Target & current ratio badge above bridge
    ctx.fillStyle = !this.active ? "rgba(148, 163, 184, 0.85)" : aligned ? "#6ee7b7" : "#fbbf24";
    ctx.font = "600 12px 'Consolas', monospace";
    ctx.textAlign = "center";
    const statusTag = !this.active ? "VALVE OFF" : aligned ? "ALIGNED" : this.getFormattedCurrentRatio();
    ctx.fillText(
      `T:${this.targetRatio[0]}:${this.targetRatio[1]} | ${statusTag}`,
      bp.x,
      bp.y - 18
    );
    ctx.restore();
  }

  drawSegment(ctx, sx, sy, ex, ey, time, freqScale, strokeColor, glowColor) {
    const midX = (sx + ex) * 0.5;
    const midY = (sy + ey) * 0.5;
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const amp = (2.5 + this.pluckEnergy * 7.5) * this.valveAnim;
    const vib = Math.sin(time * 8 * freqScale) * amp;

    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = this.active ? (this.isAligned ? 16 : 10) : 0;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = this.active ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(midX + nx * vib, midY + ny * vib, ex, ey);
    ctx.stroke();
    ctx.restore();
  }

  drawValve(ctx, vx, vy, time, aligned) {
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(this.valveAnim * Math.PI * 0.75 + (this.active ? time * 0.9 : 0));

    ctx.fillStyle = "#0c2744";
    ctx.strokeStyle = !this.active ? "rgba(125, 211, 252, 0.45)" : aligned ? "#6ee7b7" : "#7dd3fc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cryo-valve spokes
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(8, 0);
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 8);
    ctx.stroke();

    // Inner core glow
    ctx.fillStyle = !this.active ? "#1e3a5f" : aligned ? "#34d399" : "#38bdf8";
    ctx.shadowColor = this.active ? (aligned ? "#34d399" : "#38bdf8") : "transparent";
    ctx.shadowBlur = this.active ? 10 : 0;
    ctx.beginPath();
    ctx.arc(0, 0, 3.5 + this.valveAnim * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

const BarrierType = Object.freeze({
  RED: "RED",
  AMBER: "AMBER",
  CYAN: "CYAN",
});

const BARRIER_COLORS = Object.freeze({
  [BarrierType.RED]: { main: "#f87171", glow: "rgba(248, 113, 113, 0.7)", dim: "rgba(248, 113, 113, 0.18)" },
  [BarrierType.AMBER]: { main: "#fbbf24", glow: "rgba(251, 191, 36, 0.7)", dim: "rgba(251, 191, 36, 0.18)" },
  [BarrierType.CYAN]: { main: "#38bdf8", glow: "rgba(56, 189, 248, 0.7)", dim: "rgba(56, 189, 248, 0.18)" },
});

/**
 * Predictable repeating 3-phase barrier cycle (RED -> AMBER -> CYAN).
 */
class BarrierSystem {
  constructor() {
    this.phases = [BarrierType.RED, BarrierType.AMBER, BarrierType.CYAN];
    this.phaseIndex = 0;
    this.phaseDuration = 4.0;
    this.phaseTimer = 0;
    this.enabled = true;

    this.barriers = [
      { type: BarrierType.RED, x: 380, y: 290, w: 16, h: 100, anim: 1 },
      { type: BarrierType.AMBER, x: 632, y: 515, w: 16, h: 153, anim: 0 },
      { type: BarrierType.CYAN, x: 884, y: 290, w: 16, h: 100, anim: 0 },
    ];
  }

  configure(selectedLevel) {
    this.phaseIndex = 0;
    this.phaseTimer = 0;
    if (selectedLevel === 1) {
      this.enabled = false;
    } else if (selectedLevel === 2) {
      this.enabled = true;
      this.phaseDuration = 2.8; // Tighter, fair timing for Fracture Gallery
    } else {
      this.enabled = true;
      this.phaseDuration = 3.5;
    }
  }

  get currentPhase() {
    return this.phases[this.phaseIndex];
  }

  get timeRemaining() {
    return Math.max(0, this.phaseDuration - this.phaseTimer);
  }

  update(dt) {
    if (!this.enabled) return;
    this.phaseTimer += dt;
    if (this.phaseTimer >= this.phaseDuration) {
      this.phaseTimer -= this.phaseDuration;
      this.phaseIndex = (this.phaseIndex + 1) % this.phases.length;
    }

    const activeType = this.currentPhase;
    for (const b of this.barriers) {
      const target = b.type === activeType ? 1 : 0;
      b.anim += (target - b.anim) * Math.min(1, 10 * dt);
    }
  }

  getActiveBarriers() {
    if (!this.enabled) return [];
    const activeType = this.currentPhase;
    return this.barriers.filter((b) => b.type === activeType);
  }

  render(ctx) {
    if (!this.enabled) return;
    const warning = this.timeRemaining <= 0.8;
    const pulse = warning ? 0.55 + 0.45 * Math.sin(this.phaseTimer * 22) : 1;

    for (const b of this.barriers) {
      const palette = BARRIER_COLORS[b.type];
      const isActive = b.type === this.currentPhase;

      ctx.save();
      if (isActive) {
        ctx.shadowColor = palette.glow;
        ctx.shadowBlur = 16 * b.anim * pulse;
        ctx.fillStyle = palette.main;
        ctx.globalAlpha = 0.25 + 0.6 * b.anim * pulse;
        ctx.fillRect(b.x, b.y, b.w, b.h);

        ctx.globalAlpha = 0.95 * pulse;
        ctx.strokeStyle = palette.main;
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x, b.y, b.w, b.h);

        // Inner energy core line
        ctx.beginPath();
        ctx.moveTo(b.x + b.w / 2, b.y + 4);
        ctx.lineTo(b.x + b.w / 2, b.y + b.h - 4);
        ctx.stroke();
      } else {
        ctx.strokeStyle = palette.dim;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.setLineDash([]);
      }

      // Emitter caps
      ctx.globalAlpha = 1;
      ctx.fillStyle = isActive ? palette.main : "#1e293b";
      ctx.fillRect(b.x - 3, b.y - 4, b.w + 6, 6);
      ctx.fillRect(b.x - 3, b.y + b.h - 2, b.w + 6, 6);

      // Per-barrier countdown indicator
      if (isActive) {
        ctx.fillStyle = palette.main;
        ctx.font = "700 11px 'Consolas', monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${this.timeRemaining.toFixed(1)}s`, b.x + b.w / 2, b.y - 10);
      }
      ctx.restore();
    }
  }
}

/**
 * Brittle frost fracture hazards on icy surfaces with INACTIVE, WARNING, and ACTIVE states.
 */
class FrostFractureSystem {
  constructor() {
    this.cyclingEnabled = false;
    this.timer = 0;
    this.inactiveDuration = 3.0;
    this.warningDuration = 1.2;
    this.activeDuration = 1.8;

    this.zones = [
      { x: 460, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 0 },
      { x: 740, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 2.5 },
      { x: 270, y: 390, w: 80, h: 14, phaseOffset: 1.2 },
    ];
  }

  reset(selectedLevel) {
    this.timer = 0;
    this.cyclingEnabled = selectedLevel > 1;
    if (selectedLevel === 2) {
      this.zones = [
        { x: 320, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 0.0 },
        { x: 590, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 1.8 },
        { x: 880, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 3.4 },
        { x: 250, y: 390, w: 84, h: 14, phaseOffset: 1.1 },
        { x: 860, y: 390, w: 84, h: 14, phaseOffset: 2.7 },
      ];
    } else {
      this.zones = [
        { x: 460, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 0 },
        { x: 740, y: LOGICAL_HEIGHT - 52, w: 96, h: 16, phaseOffset: 2.5 },
        { x: 270, y: 390, w: 80, h: 14, phaseOffset: 1.2 },
      ];
    }
  }

  getZoneState(zone) {
    if (!this.cyclingEnabled) return "INACTIVE";
    const cycle = this.inactiveDuration + this.warningDuration + this.activeDuration;
    const t = (this.timer + zone.phaseOffset) % cycle;
    if (t < this.inactiveDuration) return "INACTIVE";
    if (t < this.inactiveDuration + this.warningDuration) return "WARNING";
    return "ACTIVE";
  }

  update(dt, environment, selectedLevel) {
    if (selectedLevel === 1 && !this.cyclingEnabled) {
      if (environment.monochords.some((m) => m.isAligned)) {
        this.cyclingEnabled = true;
      }
    }
    if (this.cyclingEnabled) {
      this.timer += dt;
    }
  }

  checkPlayerCollision(player) {
    if (!this.cyclingEnabled) return false;
    for (const z of this.zones) {
      if (this.getZoneState(z) !== "ACTIVE") continue;
      const hitX = player.x + player.width - 4 > z.x && player.x + 4 < z.x + z.w;
      const hitY = player.y + player.height >= z.y - 10 && player.y < z.y + z.h;
      if (hitX && hitY) return true;
    }
    return false;
  }

  render(ctx) {
    for (const z of this.zones) {
      const state = this.getZoneState(z);
      ctx.save();

      if (state === "INACTIVE") {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.35)";
        ctx.lineWidth = 1.4;
      } else if (state === "WARNING") {
        const pulse = 0.5 + 0.5 * Math.sin(this.timer * 20);
        ctx.strokeStyle = `rgba(251, 191, 36, ${0.55 + 0.45 * pulse})`;
        ctx.shadowColor = "#fbbf24";
        ctx.shadowBlur = 10 * pulse;
        ctx.lineWidth = 2;
      } else {
        ctx.strokeStyle = "#f87171";
        ctx.shadowColor = "#f87171";
        ctx.shadowBlur = 14;
        ctx.lineWidth = 2.5;
        ctx.fillStyle = "rgba(248, 113, 113, 0.32)";
        ctx.fillRect(z.x, z.y - 10, z.w, 12);
      }

      // Jagged visible crack lines
      ctx.beginPath();
      ctx.moveTo(z.x + 4, z.y + 2);
      ctx.lineTo(z.x + z.w * 0.3, z.y - 2);
      ctx.lineTo(z.x + z.w * 0.6, z.y + 3);
      ctx.lineTo(z.x + z.w - 4, z.y - 1);
      ctx.stroke();

      ctx.restore();
    }
  }
}

/**
 * Renders the single-screen 2D Cryogenic Storage Vault environment:
 * frozen walls, metallic structures, ice platforms, frost-valve monochord arrays,
 * glowing vibrating strings, movable bridge tracks, and frost fractures.
 */
class CryoVaultEnvironment {
  constructor() {
    this.time = 0;
    this.barrierSystem = new BarrierSystem();
    this.fractureSystem = new FrostFractureSystem();

    this.particles = Array.from({ length: 56 }, () => ({
      x: Math.random() * LOGICAL_WIDTH,
      y: Math.random() * LOGICAL_HEIGHT,
      r: 1 + Math.random() * 2.2,
      speedY: 10 + Math.random() * 22,
      driftX: (Math.random() - 0.5) * 8,
      alpha: 0.2 + Math.random() * 0.55,
    }));
    this.burstParticles = [];

    this.icePlatforms = [
      { x: 110, y: 540, w: 220, h: 24 },
      { x: 950, y: 540, w: 220, h: 24 },
      { x: 240, y: 390, w: 200, h: 22 },
      { x: 840, y: 390, w: 200, h: 22 },
      { x: 510, y: 265, w: 260, h: 22 },
    ];

    this.bridgeTrack = {
      x: 410,
      y: 470,
      w: 460,
      bridgeW: 130,
      bridgeH: 20,
    };

    this.monochords = [
      new Monochord({ id: "M1", x1: 84, y1: 210, x2: 490, y2: 210, targetRatio: [1, 2], initialBridge: 0.22, baseFreq: 220 }),
      new Monochord({ id: "M2", x1: 790, y1: 210, x2: 1196, y2: 210, targetRatio: [2, 3], initialBridge: 0.62, baseFreq: 261.63 }),
      new Monochord({ id: "M3", x1: 340, y1: 600, x2: 940, y2: 600, targetRatio: [1, 1], initialBridge: 0.28, baseFreq: 196 }),
    ];

    this.fractures = [
      [
        [68, 120], [105, 148], [92, 188], [126, 224],
      ],
      [
        [105, 148], [142, 142], [164, 166],
      ],
      [
        [1212, 140], [1174, 176], [1188, 218], [1152, 248],
      ],
      [
        [520, 668], [556, 636], [594, 650], [632, 622],
      ],
      [
        [270, 390], [292, 404], [318, 396],
      ],
      [
        [890, 390], [914, 405], [944, 395],
      ],
    ];
  }

  configureLevel(selectedLevel) {
    this.barrierSystem.configure(selectedLevel);
    if (selectedLevel === 1) {
      // Tutorial Vault: 1 monochord, 1 movable bridge, simple platforms, no barrier timing
      this.icePlatforms = [
        { x: 140, y: 530, w: 220, h: 22 },
        { x: 920, y: 530, w: 220, h: 22 },
      ];
      this.monochords = [
        new Monochord({
          id: "M1",
          x1: 240,
          y1: 360,
          x2: 1040,
          y2: 360,
          targetRatio: [1, 2],
          initialBridge: 0.2,
          baseFreq: 220,
        }),
      ];
    } else if (selectedLevel === 2) {
      // Fracture Gallery: 2 split monochord lanes, 2 target ratios, Red/Amber/Cyan barriers
      this.barrierSystem.enabled = true;
      this.icePlatforms = [
        { x: 100, y: 540, w: 200, h: 24 },
        { x: 980, y: 540, w: 200, h: 24 },
        { x: 220, y: 390, w: 220, h: 22 },
        { x: 830, y: 390, w: 220, h: 22 },
        { x: 490, y: 270, w: 300, h: 22 },
      ];
      this.monochords = [
        new Monochord({ id: "M1", x1: 90, y1: 225, x2: 560, y2: 225, targetRatio: [2, 3], initialBridge: 0.22, baseFreq: 220 }),
        new Monochord({ id: "M2", x1: 720, y1: 420, x2: 1190, y2: 420, targetRatio: [1, 3], initialBridge: 0.65, baseFreq: 261.63 }),
      ];
    } else {
      this.barrierSystem.enabled = true;
      this.icePlatforms = [
        { x: 110, y: 540, w: 220, h: 24 },
        { x: 950, y: 540, w: 220, h: 24 },
        { x: 240, y: 390, w: 200, h: 22 },
        { x: 840, y: 390, w: 200, h: 22 },
        { x: 510, y: 265, w: 260, h: 22 },
      ];
      this.monochords = [
        new Monochord({ id: "M1", x1: 84, y1: 210, x2: 490, y2: 210, targetRatio: [1, 2], initialBridge: 0.22, baseFreq: 220 }),
        new Monochord({ id: "M2", x1: 790, y1: 210, x2: 1196, y2: 210, targetRatio: [2, 3], initialBridge: 0.62, baseFreq: 261.63 }),
        new Monochord({ id: "M3", x1: 340, y1: 600, x2: 940, y2: 600, targetRatio: [1, 1], initialBridge: 0.28, baseFreq: 196 }),
      ];
    }
    this.fractureSystem.reset(selectedLevel);
  }

  spawnBurst(x, y, color = "#7dd3fc", count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 40 + Math.random() * 90;
      this.burstParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.65,
        maxLife: 0.65,
        color,
      });
    }
  }

  update(dt, selectedLevel = 1) {
    this.time += dt;
    this.barrierSystem.update(dt);
    this.fractureSystem.update(dt, this, selectedLevel);
    for (const m of this.monochords) {
      m.update(dt);
    }
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const bp = this.burstParticles[i];
      bp.x += bp.vx * dt;
      bp.y += bp.vy * dt;
      bp.life -= dt;
      if (bp.life <= 0) this.burstParticles.splice(i, 1);
    }
    for (const p of this.particles) {
      p.y += p.speedY * dt;
      p.x += p.driftX * dt;
      if (p.y > LOGICAL_HEIGHT + 6) {
        p.y = -6;
        p.x = Math.random() * LOGICAL_WIDTH;
      }
      if (p.x < 0) p.x = LOGICAL_WIDTH;
      if (p.x > LOGICAL_WIDTH) p.x = 0;
    }
  }

  render(ctx, activeMonochord = null) {
    this.drawVaultBackground(ctx);
    this.drawMetallicStructures(ctx);
    this.drawFrozenWalls(ctx);
    this.drawMovableBridgeTrack(ctx);
    this.drawIcePlatforms(ctx);
    this.barrierSystem.render(ctx);
    this.drawMonochordStringsAndValves(ctx, activeMonochord);
    this.drawFrostFractures(ctx);
    this.fractureSystem.render(ctx);
    this.drawFrostParticles(ctx);
  }

  drawVaultBackground(ctx) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    bgGrad.addColorStop(0, "#030914");
    bgGrad.addColorStop(0.55, "#061528");
    bgGrad.addColorStop(1, "#040c18");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Cryogenic chamber light beams
    const beamX = [210, 640, 1070];
    for (const bx of beamX) {
      const grad = ctx.createLinearGradient(bx, 0, bx, LOGICAL_HEIGHT);
      grad.addColorStop(0, "rgba(56, 189, 248, 0.13)");
      grad.addColorStop(0.5, "rgba(14, 165, 233, 0.04)");
      grad.addColorStop(1, "rgba(56, 189, 248, 0.09)");
      ctx.fillStyle = grad;
      ctx.fillRect(bx - 65, 0, 130, LOGICAL_HEIGHT);
    }

    // Subtle background vault grid
    ctx.save();
    ctx.strokeStyle = "rgba(125, 211, 252, 0.045)";
    ctx.lineWidth = 1;
    for (let x = 64; x < LOGICAL_WIDTH; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }
    for (let y = 64; y < LOGICAL_HEIGHT; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawMetallicStructures(ctx) {
    ctx.save();
    // Vertical steel pillars
    const pillars = [190, 624, 1058];
    for (const px of pillars) {
      const pGrad = ctx.createLinearGradient(px, 0, px + 32, 0);
      pGrad.addColorStop(0, "#0b1726");
      pGrad.addColorStop(0.5, "#1a3048");
      pGrad.addColorStop(1, "#0b1726");
      ctx.fillStyle = pGrad;
      ctx.fillRect(px, 48, 32, LOGICAL_HEIGHT - 96);

      ctx.strokeStyle = "rgba(125, 211, 252, 0.22)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, 48.5, 31, LOGICAL_HEIGHT - 97);

      // Rivet / panel joints
      ctx.fillStyle = "rgba(186, 230, 253, 0.28)";
      for (let ry = 90; ry < LOGICAL_HEIGHT - 80; ry += 85) {
        ctx.fillRect(px + 6, ry, 20, 3);
      }
    }

    // Overhead cryo-conduit pipes
    ctx.fillStyle = "#102338";
    ctx.fillRect(48, 66, LOGICAL_WIDTH - 96, 12);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.strokeRect(48, 66, LOGICAL_WIDTH - 96, 12);
    ctx.restore();
  }

  drawFrozenWalls(ctx) {
    ctx.save();
    const wallThickness = 52;

    // Left, right, ceiling, floor icy walls
    const wallGrad = ctx.createLinearGradient(0, 0, wallThickness, 0);
    wallGrad.addColorStop(0, "#0c223a");
    wallGrad.addColorStop(0.75, "#153a5e");
    wallGrad.addColorStop(1, "#2a628f");

    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, wallThickness, LOGICAL_HEIGHT);

    const rightGrad = ctx.createLinearGradient(LOGICAL_WIDTH - wallThickness, 0, LOGICAL_WIDTH, 0);
    rightGrad.addColorStop(0, "#2a628f");
    rightGrad.addColorStop(0.25, "#153a5e");
    rightGrad.addColorStop(1, "#0c223a");
    ctx.fillStyle = rightGrad;
    ctx.fillRect(LOGICAL_WIDTH - wallThickness, 0, wallThickness, LOGICAL_HEIGHT);

    // Ceiling & floor
    ctx.fillStyle = "#0f2b47";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, wallThickness);
    ctx.fillRect(0, LOGICAL_HEIGHT - wallThickness, LOGICAL_WIDTH, wallThickness);

    // Frosted inner rim highlights
    ctx.strokeStyle = "rgba(186, 230, 253, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      wallThickness,
      wallThickness,
      LOGICAL_WIDTH - wallThickness * 2,
      LOGICAL_HEIGHT - wallThickness * 2
    );

    // Ceiling icicles
    ctx.fillStyle = "rgba(186, 230, 253, 0.45)";
    for (let x = 76; x < LOGICAL_WIDTH - 76; x += 48) {
      const len = 10 + ((x * 17) % 18);
      ctx.beginPath();
      ctx.moveTo(x - 6, wallThickness);
      ctx.lineTo(x + 6, wallThickness);
      ctx.lineTo(x, wallThickness + len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawIcePlatforms(ctx) {
    ctx.save();
    for (const plat of this.icePlatforms) {
      const grad = ctx.createLinearGradient(plat.x, plat.y, plat.x, plat.y + plat.h);
      grad.addColorStop(0, "rgba(186, 230, 253, 0.82)");
      grad.addColorStop(0.35, "rgba(56, 189, 248, 0.45)");
      grad.addColorStop(1, "rgba(12, 74, 110, 0.72)");

      ctx.fillStyle = grad;
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

      // Top frost highlight
      ctx.fillStyle = "rgba(240, 249, 255, 0.9)";
      ctx.fillRect(plat.x, plat.y, plat.w, 3);

      // Crystalline border
      ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
    }
    ctx.restore();
  }

  drawMovableBridgeTrack(ctx) {
    const { x, y, w, bridgeW, bridgeH } = this.bridgeTrack;
    ctx.save();

    // Metallic rail track
    ctx.fillStyle = "#0b1a2c";
    ctx.fillRect(x, y + 6, w, 8);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y + 6, w, 8);

    // Track end-stops
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(x - 4, y + 2, 6, 16);
    ctx.fillRect(x + w - 2, y + 2, 6, 16);

    // Sliding bridge position
    const bx = this.getBridgeX();

    const bGrad = ctx.createLinearGradient(bx, y, bx, y + bridgeH);
    bGrad.addColorStop(0, "#bae6fd");
    bGrad.addColorStop(0.4, "#0284c7");
    bGrad.addColorStop(1, "#082f49");
    ctx.fillStyle = bGrad;
    ctx.fillRect(bx, y, bridgeW, bridgeH);

    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, y, bridgeW, bridgeH);

    // Bridge status lights
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(bx + 12, y + bridgeH / 2, 3, 0, Math.PI * 2);
    ctx.arc(bx + bridgeW - 12, y + bridgeH / 2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  getBridgeX() {
    const { x, w, bridgeW } = this.bridgeTrack;
    const travel = w - bridgeW;
    const t = (Math.sin(this.time * 0.85) + 1) * 0.5;
    return x + travel * t;
  }

  getSolidPlatforms() {
    const { y, bridgeW, bridgeH } = this.bridgeTrack;
    return [
      ...this.icePlatforms,
      { x: this.getBridgeX(), y, w: bridgeW, h: bridgeH },
    ];
  }

  drawMonochordStringsAndValves(ctx, activeMonochord = null) {
    for (const m of this.monochords) {
      m.render(ctx, this.time, m === activeMonochord);
    }
  }

  drawFrostFractures(ctx) {
    ctx.save();
    ctx.strokeStyle = "rgba(224, 242, 254, 0.52)";
    ctx.lineWidth = 1.4;
    ctx.shadowColor = "rgba(125, 211, 252, 0.65)";
    ctx.shadowBlur = 6;

    for (const path of this.fractures) {
      ctx.beginPath();
      path.forEach(([fx, fy], idx) => {
        if (idx === 0) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFrostParticles(ctx) {
    ctx.save();
    for (const p of this.particles) {
      ctx.fillStyle = `rgba(186, 230, 253, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const bp of this.burstParticles) {
      ctx.globalAlpha = Math.max(0, bp.life / bp.maxLife);
      ctx.fillStyle = bp.color;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.width = 28;
    this.height = 44;
    this.vx = 0;
    this.vy = 0;
    this.speed = 260;
    this.jumpForce = -520;
    this.gravity = 1280;
    this.grounded = false;
    this.facing = 1;
    this.animTime = 0;
    this.state = "idle";
    this.nearbyValve = null;
  }

  update(dt, keys, environment) {
    const moveLeft = keys.has("ArrowLeft") || keys.has("KeyA");
    const moveRight = keys.has("ArrowRight") || keys.has("KeyD");
    const jumpPressed = keys.has("ArrowUp") || keys.has("KeyW") || keys.has("Space");

    let targetVx = 0;
    if (moveLeft) targetVx -= this.speed;
    if (moveRight) targetVx += this.speed;

    // Smooth horizontal acceleration/deceleration
    const accel = this.grounded ? 14 : 9;
    this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);
    if (Math.abs(this.vx) < 2 && targetVx === 0) this.vx = 0;

    if (targetVx !== 0) {
      this.facing = targetVx > 0 ? 1 : -1;
    }

    if (jumpPressed && this.grounded) {
      this.vy = this.jumpForce;
      this.grounded = false;
    }

    this.vy += this.gravity * dt;

    // Horizontal movement + wall & active barrier collision
    this.x += this.vx * dt;
    const minX = 52;
    const maxX = LOGICAL_WIDTH - 52 - this.width;
    if (this.x < minX) {
      this.x = minX;
      this.vx = 0;
    } else if (this.x > maxX) {
      this.x = maxX;
      this.vx = 0;
    }

    for (const b of environment.barrierSystem.getActiveBarriers()) {
      const overlapsY = this.y + this.height > b.y + 2 && this.y < b.y + b.h - 2;
      const overlapsX = this.x + this.width > b.x && this.x < b.x + b.w;
      if (overlapsY && overlapsX) {
        if (this.vx > 0) {
          this.x = b.x - this.width;
        } else if (this.vx < 0) {
          this.x = b.x + b.w;
        }
        this.vx = 0;
      }
    }

    // Vertical movement + platform/floor collision
    const prevBottom = this.y + this.height;
    this.y += this.vy * dt;
    this.grounded = false;

    const minY = 52;
    const floorY = LOGICAL_HEIGHT - 52 - this.height;
    if (this.y < minY) {
      this.y = minY;
      this.vy = 0;
    } else if (this.y >= floorY) {
      this.y = floorY;
      this.vy = 0;
      this.grounded = true;
    }

    // Solid platforms & movable bridge
    if (this.vy >= 0) {
      for (const plat of environment.getSolidPlatforms()) {
        const withinX = this.x + this.width > plat.x + 2 && this.x < plat.x + plat.w - 2;
        const crossedTop = prevBottom <= plat.y + 6 && this.y + this.height >= plat.y;
        if (withinX && crossedTop) {
          this.y = plat.y - this.height;
          this.vy = 0;
          this.grounded = true;
          break;
        }
      }
    }

    // Animation state
    this.state = Math.abs(this.vx) > 15 ? "walk" : "idle";
    this.animTime += dt;

    // Check nearby monochord bridge or valve
    this.nearbyMonochord = this.findNearbyMonochord(environment);
    if (this.nearbyMonochord) {
      if (keys.has("KeyQ")) this.nearbyMonochord.moveBridge(-0.35 * dt);
      if (keys.has("KeyE")) this.nearbyMonochord.moveBridge(0.35 * dt);
    }
  }

  findNearbyMonochord(environment) {
    const cx = this.x + this.width / 2;
    const cy = this.y + this.height / 2;
    for (const m of environment.monochords) {
      const bp = m.getBridgePoint();
      if (
        Math.hypot(cx - bp.x, cy - bp.y) < 72 ||
        Math.hypot(cx - m.x1, cy - m.y1) < 60 ||
        Math.hypot(cx - m.x2, cy - m.y2) < 60
      ) {
        return m;
      }
    }
    return null;
  }

  render(ctx) {
    const isWalking = this.state === "walk";
    const bob = isWalking
      ? Math.abs(Math.sin(this.animTime * 12)) * -3
      : Math.sin(this.animTime * 3) * 1.6;
    const stride = isWalking ? Math.sin(this.animTime * 12) * 6 : 0;

    ctx.save();
    ctx.translate(this.x + this.width / 2, this.y + bob);
    ctx.scale(this.facing, 1);

    // Legs
    ctx.fillStyle = "#0f2942";
    ctx.fillRect(-8 + stride * 0.5, 28, 6, 16);
    ctx.fillRect(2 - stride * 0.5, 28, 6, 16);

    // Cryo-suit torso
    ctx.fillStyle = "#164e63";
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 1.5;
    ctx.fillRect(-11, 12, 22, 18);
    ctx.strokeRect(-11, 12, 22, 18);

    // Glowing frost-core
    ctx.fillStyle = "#38bdf8";
    ctx.shadowColor = "#38bdf8";
    ctx.shadowBlur = 8;
    ctx.fillRect(-3, 17, 6, 6);
    ctx.shadowBlur = 0;

    // Helmet & visor
    ctx.fillStyle = "#0c2d48";
    ctx.beginPath();
    ctx.roundRect(-10, -2, 20, 15, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#bae6fd";
    ctx.fillRect(1, 3, 7, 4);

    ctx.restore();

    // Interaction prompt near monochord
    if (this.nearbyMonochord) {
      ctx.save();
      ctx.fillStyle = "rgba(186, 230, 253, 0.92)";
      ctx.font = "600 12px 'Consolas', monospace";
      ctx.textAlign = "center";
      const prompt = this.nearbyMonochord.active
        ? "[V] DEACTIVATE  [Q/E] BRIDGE  [F] PLUCK"
        : "[V] ACTIVATE FROST VALVE";
      ctx.fillText(prompt, this.x + this.width / 2, this.y - 12);
      ctx.restore();
    }
  }
}

class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    this.environment = new CryoVaultEnvironment();
  }

  update(dt, selectedLevel) {
    this.environment.update(dt, selectedLevel);
  }

  render(stateManager, fps, selectedLevel, player, selectedMonochord) {
    const activeMonochord = selectedMonochord || (player ? player.nearbyMonochord : null);
    this.environment.render(this.ctx, activeMonochord);
    if (stateManager.current === GameState.PLAYING || stateManager.current === GameState.PAUSED) {
      player.render(this.ctx);
    }
    this.drawHud(stateManager, fps, selectedLevel, activeMonochord, player);
  }

  drawHud(stateManager, fps, selectedLevel, activeMonochord, player) {
    const { ctx } = this;
    const stateName = stateManager.current;
    const monochords = this.environment.monochords;
    const tunedCount = monochords.filter((m) => m.isAligned).length;
    const puzzleSolved = tunedCount === monochords.length;
    const displayMono = activeMonochord || monochords[0];
    const currentRatio = displayMono.getFormattedCurrentRatio();
    const aligned = displayMono.isAligned;
    const bridgePct = Math.round(displayMono.bridgeRatio * 100);

    const levelNames = ["", "TUTORIAL VAULT", "FRACTURE GALLERY", "ABSOLUTE ZERO", "CORE MONOCHORD"];
    const levelLabel = `SECTOR 0${selectedLevel}: ${levelNames[selectedLevel] || "VAULT"}`;

    const secs = Math.floor(stateManager.elapsedInState);
    const timerStr = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

    ctx.save();
    // Frosted HUD top bar
    ctx.fillStyle = "rgba(4, 12, 24, 0.72)";
    ctx.fillRect(52, 6, LOGICAL_WIDTH - 104, 48);
    ctx.strokeStyle = "rgba(125, 211, 252, 0.22)";
    ctx.lineWidth = 1;
    ctx.strokeRect(52, 6, LOGICAL_WIDTH - 104, 48);

    // Left: Title, Level, Timer, Player Status
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#e0f2fe";
    ctx.font = "700 12px 'Consolas', monospace";
    ctx.fillText(`G1718: CRYO MONOCHORD  |  ${levelLabel}  |  ${timerStr}`, 64, 12);

    const playerStatus = stateName === GameState.GAME_OVER
      ? "FAILURE"
      : stateName === GameState.LEVEL_COMPLETE
      ? "VICTORY"
      : player && !player.grounded
      ? "AIRBORNE"
      : player && player.nearbyMonochord
      ? "AT MONOCHORD"
      : "ACTIVE";
    ctx.fillStyle = stateName === GameState.GAME_OVER ? "#f87171" : stateName === GameState.LEVEL_COMPLETE ? "#34d399" : "#7dd3fc";
    ctx.font = "600 11px 'Consolas', monospace";
    ctx.fillText(`PLAYER: ${playerStatus}  |  FPS: ${Math.round(fps)}`, 64, 32);

    // Center: Objective, Barrier Phase, Hazard Warning
    ctx.textAlign = "center";
    const bs = this.environment.barrierSystem;
    const fs = this.environment.fractureSystem;
    const hasActiveFracture = fs.cyclingEnabled && fs.zones.some((z) => fs.getZoneState(z) === "ACTIVE");
    const hasWarnFracture = fs.cyclingEnabled && fs.zones.some((z) => fs.getZoneState(z) === "WARNING");

    ctx.fillStyle = puzzleSolved ? "#34d399" : "#bae6fd";
    ctx.font = "600 11px 'Consolas', monospace";
    ctx.fillText(
      puzzleSolved ? "OBJECTIVE: CHAMBER HARMONIZED" : `OBJECTIVE: ALIGN MONOCHORDS (${tunedCount}/${monochords.length})`,
      LOGICAL_WIDTH / 2,
      12
    );

    if (hasActiveFracture) {
      ctx.fillStyle = "#f87171";
      ctx.fillText("HAZARD: FRACTURE ACTIVE", LOGICAL_WIDTH / 2, 32);
    } else if (hasWarnFracture) {
      ctx.fillStyle = "#fbbf24";
      ctx.fillText("HAZARD: FRACTURE WARNING", LOGICAL_WIDTH / 2, 32);
    } else if (bs.enabled) {
      ctx.fillStyle = BARRIER_COLORS[bs.currentPhase].main;
      ctx.fillText(`BARRIER: ${bs.currentPhase} (${bs.timeRemaining.toFixed(1)}s)`, LOGICAL_WIDTH / 2, 32);
    } else {
      ctx.fillStyle = "rgba(125, 211, 252, 0.7)";
      ctx.fillText("BARRIERS: OFFLINE (TUTORIAL)", LOGICAL_WIDTH / 2, 32);
    }

    // Right: Target Ratio, Current Ratio, Bridge Position, Lane Status
    ctx.textAlign = "right";
    ctx.fillStyle = aligned ? "#6ee7b7" : "#fbbf24";
    ctx.font = "700 12px 'Consolas', monospace";
    const feedback = aligned ? "ALIGNED" : "MISALIGNED";
    ctx.fillText(
      `[${displayMono.id}] T:${displayMono.targetRatio[0]}:${displayMono.targetRatio[1]} | C:${currentRatio} | BRIDGE:${bridgePct}% | ${feedback}`,
      LOGICAL_WIDTH - 64,
      12
    );

    ctx.fillStyle = puzzleSolved ? "#34d399" : "#7dd3fc";
    ctx.font = "600 11px 'Consolas', monospace";
    const laneSummary = monochords
      .map((m) => `${m.id}[${m.targetRatio[0]}:${m.targetRatio[1]}]:${m.isAligned ? "OK" : m.getFormattedCurrentRatio()}`)
      .join("  |  ");
    ctx.fillText(laneSummary, LOGICAL_WIDTH - 64, 32);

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
    this.player = new Player(150, LOGICAL_HEIGHT - 52 - 44);
    this.keys = new Set();
    this.selectedLevel = 1;
    this.selectedMonochord = this.renderer.environment.monochords[0];
    this.draggingMonochord = null;

    this.lastTimestamp = 0;
    this.fps = 60;

    this.screens = {
      [GameState.TITLE]: document.getElementById("screenTitle"),
      [GameState.LEVEL_SELECT]: document.getElementById("screenLevels"),
      [GameState.INSTRUCTIONS]: document.getElementById("screenInstructions"),
      [GameState.PAUSED]: document.getElementById("screenPaused"),
      [GameState.GAME_OVER]: document.getElementById("screenGameOver"),
      [GameState.LEVEL_COMPLETE]: document.getElementById("screenLevelComplete"),
    };

    this.loop = this.loop.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerUp = this.handlePointerUp.bind(this);
  }

  init() {
    this.configureCanvas();
    this.bindMenuEvents();
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    window.addEventListener("pointermove", this.handlePointerMove);
    window.addEventListener("pointerup", this.handlePointerUp);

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

  startSector() {
    this.player.x = 150;
    this.player.y = LOGICAL_HEIGHT - 52 - 44;
    this.player.vx = 0;
    this.player.vy = 0;
    this.renderer.environment.configureLevel(this.selectedLevel);
    this.selectedMonochord = this.renderer.environment.monochords[0];
    this.transitionTo(GameState.PLAYING);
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
    const btnRetry = document.getElementById("btnRetry");
    const btnGameOverMenu = document.getElementById("btnGameOverMenu");
    const btnNextLevel = document.getElementById("btnNextLevel");
    const btnLevelRestart = document.getElementById("btnLevelRestart");
    const btnLevelCompleteMenu = document.getElementById("btnLevelCompleteMenu");
    const levelCards = document.querySelectorAll(".level-card");

    const syncSoundButtons = () => {
      const label = `SOUND: ${this.sound.enabled ? "ON" : "OFF"}`;
      btnSound.textContent = label;
      btnSound.setAttribute("aria-pressed", String(this.sound.enabled));
      btnPauseSound.textContent = label;
    };

    btnPlay.addEventListener("click", () => {
      this.sound.playChime(659.25, 0.12);
      this.startSector();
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
      this.startSector();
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

    btnRetry.addEventListener("click", () => {
      this.sound.playChime(659.25, 0.12);
      this.startSector();
    });

    btnGameOverMenu.addEventListener("click", () => {
      this.sound.playChime(392, 0.1);
      this.transitionTo(GameState.TITLE);
    });

    btnNextLevel.addEventListener("click", () => {
      this.sound.playChime(659.25, 0.12);
      this.selectedLevel = this.selectedLevel < 4 ? this.selectedLevel + 1 : 1;
      document.getElementById("selectedLevelTag").textContent = `SECTOR 0${this.selectedLevel}`;
      document.getElementById("pauseSectorLabel").textContent = `SECTOR 0${this.selectedLevel}`;
      this.startSector();
    });

    btnLevelRestart.addEventListener("click", () => {
      this.sound.playChime(587.33, 0.1);
      this.startSector();
    });

    btnLevelCompleteMenu.addEventListener("click", () => {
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
    this.keys.add(event.code);
    const { current } = this.stateManager;

    // R for instant restart
    if (
      event.code === "KeyR" &&
      (current === GameState.PLAYING || current === GameState.PAUSED || current === GameState.GAME_OVER)
    ) {
      this.sound.playChime(659.25, 0.12);
      this.startSector();
      return;
    }

    if (current === GameState.PLAYING && event.code === "Tab") {
      event.preventDefault();
      const list = this.renderer.environment.monochords;
      const idx = list.indexOf(this.selectedMonochord);
      this.selectedMonochord = list[(idx + 1) % list.length];
      this.sound.playChime(523.25, 0.06);
      return;
    }

    // E for interaction (toggle frost valve)
    if (current === GameState.PLAYING && (event.code === "KeyE" || event.code === "KeyV")) {
      const m = this.player.nearbyMonochord || this.selectedMonochord;
      if (m) {
        const nowActive = m.toggleValve();
        this.sound.playChime(nowActive ? 659.25 : 349.23, 0.14);
        this.renderer.environment.spawnBurst(m.x1, m.y1, nowActive ? "#38bdf8" : "#64748b", 10);
        this.renderer.environment.spawnBurst(m.x2, m.y2, nowActive ? "#38bdf8" : "#64748b", 10);
      }
      return;
    }

    if (current === GameState.PLAYING && event.code === "KeyF") {
      const m = this.player.nearbyMonochord || this.selectedMonochord;
      if (m) {
        m.pluck();
        this.sound.playChime(m.baseFreq / m.bridgeRatio, 0.16);
        this.sound.playChime(m.baseFreq / (1 - m.bridgeRatio), 0.16);
      }
      return;
    }

    // Space or Enter for confirmation in menus/overlays
    if (current === GameState.TITLE && (event.key === "Enter" || event.code === "Space")) {
      event.preventDefault();
      this.sound.playChime(659.25, 0.12);
      this.startSector();
    } else if (current === GameState.GAME_OVER && (event.key === "Enter" || event.code === "Space")) {
      event.preventDefault();
      this.sound.playChime(659.25, 0.12);
      this.startSector();
    } else if (current === GameState.PAUSED && event.code === "Space") {
      event.preventDefault();
      this.sound.playChime(587.33, 0.08);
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

  handleKeyUp(event) {
    this.keys.delete(event.code);
  }

  getLogicalPointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  handlePointerDown(event) {
    if (this.stateManager.current !== GameState.PLAYING) return;
    const pt = this.getLogicalPointer(event);
    for (const m of this.renderer.environment.monochords) {
      const bp = m.getBridgePoint();
      if (Math.hypot(pt.x - bp.x, pt.y - bp.y) <= 28) {
        this.selectedMonochord = m;
        if (m.active) {
          this.draggingMonochord = m;
          this.sound.playChime(587.33, 0.06);
        } else {
          this.sound.playChime(260, 0.06);
        }
        break;
      }
      if (Math.hypot(pt.x - m.x1, pt.y - m.y1) <= 20 || Math.hypot(pt.x - m.x2, pt.y - m.y2) <= 20) {
        this.selectedMonochord = m;
        const nowActive = m.toggleValve();
        this.sound.playChime(nowActive ? 659.25 : 349.23, 0.14);
        break;
      }
    }
  }

  handlePointerMove(event) {
    if (!this.draggingMonochord || this.stateManager.current !== GameState.PLAYING) return;
    const m = this.draggingMonochord;
    const pt = this.getLogicalPointer(event);
    const dx = m.x2 - m.x1;
    const dy = m.y2 - m.y1;
    const lenSq = dx * dx + dy * dy || 1;
    const t = ((pt.x - m.x1) * dx + (pt.y - m.y1) * dy) / lenSq;
    m.setBridgeRatio(t);
    this.sound.playBridgeTick();
  }

  handlePointerUp() {
    this.draggingMonochord = null;
  }

  loop(timestamp) {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(rawDt, 0.1);

    if (rawDt > 0) {
      this.fps = 0.9 * this.fps + 0.1 * (1 / rawDt);
    }

    this.stateManager.update(dt);
    this.renderer.update(dt, this.selectedLevel);
    if (this.stateManager.current === GameState.PLAYING) {
      this.player.update(dt, this.keys, this.renderer.environment);
      if (this.renderer.environment.fractureSystem.checkPlayerCollision(this.player)) {
        this.sound.playChime(196, 0.22);
        this.transitionTo(GameState.GAME_OVER);
      } else if (this.renderer.environment.monochords.every((m) => m.isAligned)) {
        document.getElementById("completeSectorLabel").textContent = `SECTOR 0${this.selectedLevel} HARMONIZED`;
        this.sound.playSuccessChord();
        for (const m of this.renderer.environment.monochords) {
          const bp = m.getBridgePoint();
          this.renderer.environment.spawnBurst(bp.x, bp.y, "#34d399", 18);
        }
        this.transitionTo(GameState.LEVEL_COMPLETE);
      }
      if (this.player.nearbyMonochord) {
        this.selectedMonochord = this.player.nearbyMonochord;
      } else if (this.selectedMonochord) {
        if (this.keys.has("KeyQ")) this.selectedMonochord.moveBridge(-0.35 * dt);
        if (this.keys.has("KeyE")) this.selectedMonochord.moveBridge(0.35 * dt);
      }
    }
    this.renderer.render(
      this.stateManager,
      this.fps,
      this.selectedLevel,
      this.player,
      this.selectedMonochord
    );

    requestAnimationFrame(this.loop);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("gameCanvas");
  if (!canvas) return;
  const game = new Game(canvas);
  game.init();
});
