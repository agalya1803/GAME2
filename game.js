(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // DOM References
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const statusBar = document.getElementById("status-bar");
  const titleScreen = document.getElementById("title-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const levelCompleteScreen = document.getElementById("level-complete-screen");
  const levelCompleteTitle = document.getElementById("level-complete-title");
  const levelCompleteStats = document.getElementById("level-complete-stats");
  const gameOverScreen = document.getElementById("game-over-screen");
  const gameOverStats = document.getElementById("game-over-stats");
  const btnNextLevel = document.getElementById("btn-next-level");
  const btnReplayLevel = document.getElementById("btn-replay-level");
  const btnTryAgain = document.getElementById("btn-try-again");
  const btnOverQuit = document.getElementById("btn-over-quit");

  const hudLevel = document.getElementById("hud-level");
  const hudScore = document.getElementById("hud-score");
  const hudFlow = document.getElementById("hud-flow");
  const hudResistance = document.getElementById("hud-resistance");
  const hudRhythm = document.getElementById("hud-rhythm");
  const hudWarning = document.getElementById("hud-warning");
  const hudBalance = document.getElementById("hud-balance");
  const rheostatSlider = document.getElementById("rheostat-slider");
  const rheostatReadout = document.getElementById("rheostat-readout");
  const indicatorPills = Array.from(document.querySelectorAll(".indicator-pill"));

  const RESISTANCE_LEVELS = [15, 35, 55, 75, 95];
  const RESISTANCE_LABELS = ["MIN", "LOW", "MED", "HIGH", "MAX"];

  const btnStart = document.getElementById("btn-start");
  const btnPause = document.getElementById("btn-pause");
  const btnResume = document.getElementById("btn-resume");
  const btnReset = document.getElementById("btn-reset");
  const btnQuit = document.getElementById("btn-quit");

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    mode: "title", // "title" | "playing" | "paused"
    width: 0,
    height: 0,
    dpr: 1,
    time: 0,
    lastFrame: 0,
    level: 1,
    score: 0,
    rheostat: 50, // Global resistance setting (10 - 100 Ω)
    totalFlow: 0,
    balancePct: 0,
    core: null,
    receptors: [],
    edges: [],
    spores: [],
    pulses: [],
    grove: {
      mushrooms: [],
      roots: [],
      stalactites: [],
      backHills: [],
      frontHills: [],
    },
    conveyor: {
      x: 0,
      y: 0,
      width: 0,
      height: 28,
      offset: 0,
      speedRatio: 0.5, // 0..1 normalized belt speed
      speedValue: 8.0, // display cm/s
      pods: [],
    },
    rheostatArrays: [],
    barriers: [],
    deadEnds: [],
    sparks: [],
    popups: [], // floating collision / pass feedback texts
    shakeTimer: 0,
    selectedArrayId: null,
    hoveredArrayId: null,
    dragState: null, // { id, startY, startLevel, moved }
    arrayFlash: {}, // { [id]: intensity 0..1 }
    rhythm: {
      phaseIndex: 0,
      timer: 0,
      duration: 8.0, // beginner-friendly Level 1 tempo (speeds up on higher levels)
      beatPulse: 0, // 0..1 decay on phase shift
      streak: 0,
      syncedBeats: 0,
      feedbackText: "",
      feedbackTimer: 0,
      feedbackColor: "#4be3b5",
    },
    objectives: {
      cleanPasses: 0,
      targetPasses: 5,
      syncedBeats: 0,
      targetBeats: 3,
      collisions: 0,
      maxCollisions: 5,
      completed: false,
    },
    keysHeld: new Set(),
    pointer: { x: 0, y: 0, active: false },
  };

  const RHYTHM_PHASES = [
    { name: "SURGE", target: 30, color: "#4be3b5", rgb: "75, 227, 181" },
    { name: "STEADY", target: 55, color: "#f5b951", rgb: "245, 185, 81" },
    { name: "DAMPEN", target: 80, color: "#57d6ff", rgb: "87, 214, 255" },
  ];

  // ---------------------------------------------------------------------------
  // Canvas Setup & DPR Scaling
  // ---------------------------------------------------------------------------
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    state.width = Math.max(320, rect.width || window.innerWidth);
    state.height = Math.max(320, rect.height || window.innerHeight);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(state.width * state.dpr);
    canvas.height = Math.round(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    layoutNetwork();
    buildGrove();
    buildGameplayObjects();
    if (state.spores.length === 0) {
      seedSpores(60);
    }
  }

  // ---------------------------------------------------------------------------
  // Subterranean Fungal Grove Generator
  // ---------------------------------------------------------------------------
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildGrove() {
    const w = state.width;
    const h = state.height;
    const rng = seededRandom(42719);

    // Undulating cavern floor layers
    const backHills = [];
    const frontHills = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const x = (w / steps) * i;
      backHills.push({
        x,
        y: h - 76 - Math.sin(i * 0.9) * 28 - rng() * 18,
      });
      frontHills.push({
        x,
        y: h - 38 - Math.cos(i * 1.1 + 0.5) * 22 - rng() * 14,
      });
    }

    // Stalactites & upper cavern rock ceiling points
    const stalactites = [];
    const stalCount = Math.max(10, Math.floor(w / 95));
    for (let i = 0; i < stalCount; i++) {
      const x = (w / stalCount) * i + rng() * (w / stalCount) * 0.7;
      stalactites.push({
        x,
        width: 28 + rng() * 48,
        length: 36 + rng() * 78,
      });
    }

    // Hanging roots & glowing fungal tendrils
    const roots = [];
    const rootCount = Math.max(10, Math.floor(w / 85));
    for (let i = 0; i < rootCount; i++) {
      const x = rng() * w;
      roots.push({
        x,
        length: 70 + rng() * 145,
        sway: (rng() - 0.5) * 26,
        phase: rng() * Math.PI * 2,
        hasBeads: rng() > 0.35,
        hue: rng() > 0.4 ? "75, 227, 181" : "87, 214, 255",
      });
    }

    // Glowing mushrooms anchored along the grove floor
    const palettes = [
      { cap: "#2fe0ad", glow: "47, 224, 173", spot: "#b8ffea" },
      { cap: "#46c8ff", glow: "70, 200, 255", spot: "#c9f1ff" },
      { cap: "#f0b44c", glow: "240, 180, 76", spot: "#ffe8b6" },
      { cap: "#9c7dff", glow: "156, 125, 255", spot: "#e2d8ff" },
    ];

    const mushrooms = [];
    const mushCount = Math.max(14, Math.floor(w / 62));
    for (let i = 0; i < mushCount; i++) {
      const x = (i / mushCount) * w + (rng() - 0.5) * 38;
      const isForeground = rng() > 0.45;
      const baseLine = isForeground ? h - 22 - rng() * 28 : h - 60 - rng() * 28;
      const scale = isForeground ? 0.85 + rng() * 0.75 : 0.5 + rng() * 0.5;
      const palette = palettes[Math.floor(rng() * palettes.length)];
      mushrooms.push({
        x,
        y: baseLine,
        stemHeight: (26 + rng() * 48) * scale,
        capWidth: (20 + rng() * 26) * scale,
        capHeight: (11 + rng() * 14) * scale,
        lean: (rng() - 0.5) * 18 * scale,
        palette,
        isForeground,
        phase: rng() * Math.PI * 2,
      });
    }

    mushrooms.sort((a, b) => Number(a.isForeground) - Number(b.isForeground));

    state.grove = {
      mushrooms,
      roots,
      stalactites,
      backHills,
      frontHills,
    };
  }

  // ---------------------------------------------------------------------------
  // Main Conveyor, Hyphae Rheostat Arrays, Barriers & Dormant Dead-Ends
  // ---------------------------------------------------------------------------
  const BARRIER_COLORS = [
    { name: "red", label: "RED", hex: "#ff5c6c", rgb: "255, 92, 108" },
    { name: "amber", label: "AMBER", hex: "#f5b951", rgb: "245, 185, 81" },
    { name: "cyan", label: "CYAN", hex: "#57d6ff", rgb: "87, 214, 255" },
  ];

  function buildGameplayObjects() {
    const w = state.width;
    const h = state.height;

    // 1. Main Conveyor System spanning the lower-mid grove
    const convWidth = Math.min(w * 0.78, 860);
    const convX = (w - convWidth) * 0.5;
    const convY = h * 0.72;
    const convHeight = 28;

    state.conveyor.x = convX;
    state.conveyor.y = convY;
    state.conveyor.width = convWidth;
    state.conveyor.height = convHeight;

    // Seed conveyor nutrient pods if empty
    if (state.conveyor.pods.length === 0) {
      for (let i = 0; i < 6; i++) {
        const col = BARRIER_COLORS[i % BARRIER_COLORS.length];
        state.conveyor.pods.push({
          t: i / 6,
          color: col,
          radius: 7,
          lastBarrierId: -1,
        });
      }
    }

    // 2. Hyphae-Network Rheostat Arrays (3 interactive banks above the conveyor)
    const arrayCount = 3;
    const existingLevels = state.rheostatArrays.map((a) => a.level);
    state.rheostatArrays = Array.from({ length: arrayCount }, (_, i) => {
      const ratio = (i + 1) / (arrayCount + 1);
      const x = convX + convWidth * ratio;
      const y = convY - 46;
      const level = existingLevels[i] ?? (i === 1 ? 3 : 2); // 0..4 => 15, 35, 55, 75, 95 Ω
      const color = BARRIER_COLORS[i % BARRIER_COLORS.length];
      return {
        id: i,
        x,
        y,
        width: 70,
        height: 28,
        level,
        resistance: RESISTANCE_LEVELS[level],
        color,
      };
    });

    // 3. Color-Coded Barrier Objects (RED, AMBER, CYAN) seated along the conveyor
    state.barriers = [0, 1, 2].map((i) => {
      const ratio = (i + 1) / 4;
      const x = convX + convWidth * ratio;
      const phaseIndex = i % BARRIER_COLORS.length;
      return {
        id: i,
        x,
        y: convY + convHeight * 0.5,
        height: 58,
        phaseIndex,
        color: BARRIER_COLORS[phaseIndex],
        active: true,
        phase: i * 1.4,
      };
    });

    // 4. Dormant Spore Dead-End Obstacles (branch terminals + conveyor pathway hazards)
    state.deadEnds = [
      { id: 0, baseX: convX - 58, baseY: convY + convHeight * 0.5, x: convX - 58, y: convY + convHeight * 0.5, radius: 18, anchorX: convX, anchorY: convY + convHeight * 0.5, dangerRadius: 34, warned: false, onPath: false, pattern: "vertical", amp: 24, speed: 1.1, phase: 0 },
      { id: 1, baseX: convX + convWidth + 58, baseY: convY + convHeight * 0.5, x: convX + convWidth + 58, y: convY + convHeight * 0.5, radius: 18, anchorX: convX + convWidth, anchorY: convY + convHeight * 0.5, dangerRadius: 34, warned: false, onPath: false, pattern: "vertical", amp: 24, speed: 1.1, phase: Math.PI },
      { id: 2, baseX: convX + convWidth * 0.16, baseY: convY - 122, x: convX + convWidth * 0.16, y: convY - 122, radius: 15, anchorX: state.rheostatArrays[0].x, anchorY: state.rheostatArrays[0].y - 13, dangerRadius: 30, warned: false, onPath: false, pattern: "orbit", amp: 14, speed: 0.9, phase: 0.6 },
      { id: 3, baseX: convX + convWidth * 0.84, baseY: convY - 122, x: convX + convWidth * 0.84, y: convY - 122, radius: 15, anchorX: state.rheostatArrays[2].x, anchorY: state.rheostatArrays[2].y - 13, dangerRadius: 30, warned: false, onPath: false, pattern: "orbit", amp: 14, speed: 0.9, phase: 2.2 },
      // Pathway hazard dead-ends patrolling smoothly along the conveyor track
      { id: 4, baseX: convX + convWidth * 0.37, baseY: convY + convHeight + 18, x: convX + convWidth * 0.37, y: convY + convHeight + 18, radius: 13, anchorX: convX + convWidth * 0.37, anchorY: convY + convHeight, dangerRadius: 32, warned: false, onPath: true, pattern: "horizontal", amp: 46, speed: 1.0, phase: 0 },
      { id: 5, baseX: convX + convWidth * 0.63, baseY: convY + convHeight + 18, x: convX + convWidth * 0.63, y: convY + convHeight + 18, radius: 13, anchorX: convX + convWidth * 0.63, anchorY: convY + convHeight, dangerRadius: 32, warned: false, onPath: true, pattern: "horizontal", amp: 46, speed: 1.0, phase: Math.PI },
    ];
  }

  // ---------------------------------------------------------------------------
  // Network Initialization (Mycelium Core + Receptor Nodes + Hyphae)
  // ---------------------------------------------------------------------------
  function seedSpores(count) {
    state.spores = Array.from({ length: count }, () => ({
      x: Math.random() * state.width,
      y: Math.random() * state.height,
      r: 0.9 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 14,
      alpha: 0.15 + Math.random() * 0.45,
      hue: Math.random() > 0.35 ? "75, 227, 181" : "245, 185, 81",
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function createNetwork() {
    const receptorCount = 6;
    state.receptors = Array.from({ length: receptorCount }, (_, i) => ({
      id: i,
      angle: (Math.PI * 2 * i) / receptorCount - Math.PI / 2,
      distRatio: 0.28 + (i % 2) * 0.08,
      x: 0,
      y: 0,
      radius: 15,
      targetFlow: 14 + (i % 3) * 4,
      currentFlow: 0,
      charge: 0,
      bias: 0.8 + (i % 3) * 0.2,
      pulsePhase: i * 1.1,
    }));

    state.pulses = [];
    layoutNetwork();
  }

  function layoutNetwork() {
    const cx = state.width * 0.5;
    const cy = state.height * 0.52;
    const minDim = Math.min(state.width, state.height);

    state.core = {
      x: cx,
      y: cy,
      radius: Math.max(24, minDim * 0.045),
      voltage: 1200, // abstract bio-electric potential
    };

    state.edges = [];

    state.receptors.forEach((node) => {
      const dist = minDim * node.distRatio;
      node.x = cx + Math.cos(node.angle) * dist * 1.15;
      node.y = cy + Math.sin(node.angle) * dist * 0.92;

      // Control point gives each hypha a natural organic curve
      const midAngle = node.angle + (node.id % 2 === 0 ? 0.22 : -0.22);
      const ctrlDist = dist * 0.55;
      state.edges.push({
        from: state.core,
        to: node,
        cx: cx + Math.cos(midAngle) * ctrlDist * 1.1,
        cy: cy + Math.sin(midAngle) * ctrlDist * 0.88,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function quadPoint(p0, cp, p1, t) {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * cp.x + t * t * p1.x,
      y: u * u * p0.y + 2 * u * t * cp.y + t * t * p1.y,
    };
  }

  function setMode(nextMode) {
    state.mode = nextMode;

    titleScreen.classList.toggle("hidden", nextMode !== "title");
    titleScreen.setAttribute("aria-hidden", String(nextMode !== "title"));

    pauseScreen.classList.toggle("hidden", nextMode !== "paused");
    pauseScreen.setAttribute("aria-hidden", String(nextMode !== "paused"));

    if (levelCompleteScreen) {
      levelCompleteScreen.classList.toggle("hidden", nextMode !== "levelComplete");
      levelCompleteScreen.setAttribute("aria-hidden", String(nextMode !== "levelComplete"));
    }

    if (gameOverScreen) {
      gameOverScreen.classList.toggle("hidden", nextMode !== "gameOver");
      gameOverScreen.setAttribute("aria-hidden", String(nextMode !== "gameOver"));
    }

    const showHud = nextMode !== "title";
    hud.classList.toggle("hidden", !showHud);
    hud.setAttribute("aria-hidden", String(!showHud));
    statusBar.classList.toggle("hidden", !showHud);
    statusBar.setAttribute("aria-hidden", String(!showHud));
  }

  function resetGame() {
    state.rheostat = 50;
    rheostatSlider.value = "50";
    rheostatReadout.textContent = "50 Ω";
    state.level = 1;
    state.score = 0;
    state.totalFlow = 0;
    state.balancePct = 0;
    state.shakeTimer = 0;
    state.sparks = [];
    state.popups = [];
    state.pulses = [];
    state.arrayFlash = {};
    state.selectedArrayId = null;
    state.hoveredArrayId = null;
    state.dragState = null;
    state.keysHeld.clear();
    state.conveyor.offset = 0;
    state.conveyor.pods = [];
    state.rhythm.phaseIndex = 0;
    state.rhythm.timer = 0;
    state.rhythm.duration = 8.0;
    state.rhythm.beatPulse = 0.8;
    state.rhythm.streak = 0;
    state.rhythm.syncedBeats = 0;
    state.rhythm.feedbackText = "";
    state.rhythm.feedbackTimer = 0;
    state.objectives.cleanPasses = 0;
    state.objectives.syncedBeats = 0;
    state.objectives.collisions = 0;
    state.objectives.completed = false;
    createNetwork();
    buildGameplayObjects();
    updateHud();
    updateRheostatIndicators();
    if (state.mode === "paused" || state.mode === "gameOver" || state.mode === "levelComplete") {
      setMode("playing");
    }
  }

  function getEffectiveResistance() {
    if (!state.rheostatArrays.length) return Math.max(8, state.rheostat);
    const coilAvg =
      state.rheostatArrays.reduce((sum, a) => sum + a.resistance, 0) /
      state.rheostatArrays.length;
    return Math.max(10, state.rheostat * 0.5 + coilAvg * 0.5);
  }

  function cycleRheostatArray(index, delta = 1) {
    const arr = state.rheostatArrays[index];
    if (!arr) return;
    const max = RESISTANCE_LEVELS.length;
    arr.level = (arr.level + delta + max) % max;
    arr.resistance = RESISTANCE_LEVELS[arr.level];
    state.selectedArrayId = arr.id;
    state.arrayFlash[arr.id] = 1;
    updateRheostatIndicators();
    updateHud();
  }

  function setRheostatArrayLevel(index, nextLevel) {
    const arr = state.rheostatArrays[index];
    if (!arr) return;
    const clamped = Math.max(0, Math.min(RESISTANCE_LEVELS.length - 1, nextLevel));
    if (clamped === arr.level) return;
    arr.level = clamped;
    arr.resistance = RESISTANCE_LEVELS[clamped];
    state.selectedArrayId = arr.id;
    state.arrayFlash[arr.id] = 1;
    updateRheostatIndicators();
    updateHud();
  }

  function hitTestRheostatArray(px, py) {
    for (const arr of state.rheostatArrays) {
      const halfW = arr.width * 0.5 + 8;
      const halfH = arr.height * 0.5 + 8;
      if (px >= arr.x - halfW && px <= arr.x + halfW && py >= arr.y - halfH && py <= arr.y + halfH) {
        return arr;
      }
    }
    return null;
  }

  function updateRheostatIndicators() {
    for (const pill of indicatorPills) {
      const id = Number(pill.dataset.arrayId);
      const arr = state.rheostatArrays[id];
      if (!arr) continue;
      const valEl = pill.querySelector(".indicator-val");
      const stateEl = pill.querySelector(".indicator-state");
      if (valEl) valEl.textContent = `${arr.resistance}Ω`;
      if (stateEl) stateEl.textContent = RESISTANCE_LABELS[arr.level];
      pill.classList.toggle("selected", state.selectedArrayId === id);
    }
  }

  function updateHud() {
    hudLevel.textContent = String(state.level).padStart(2, "0");
    hudScore.textContent = String(Math.floor(state.score)).padStart(4, "0");
    hudFlow.innerHTML = `${state.totalFlow.toFixed(1)} <small>μA</small>`;
    if (hudResistance) {
      hudResistance.innerHTML = `${Math.round(getEffectiveResistance())} <small>Ω</small>`;
    }
    if (hudRhythm) {
      const phase = RHYTHM_PHASES[state.rhythm.phaseIndex];
      const streak = state.rhythm.streak > 0 ? ` ${state.rhythm.streak}x` : "";
      hudRhythm.innerHTML = `${phase.name} <small>${phase.target}Ω${streak}</small>`;
      hudRhythm.style.color = phase.color;
    }
    if (hudWarning) {
      const anyDanger = state.shakeTimer > 0 || state.deadEnds.some((d) => d.warned);
      hudWarning.classList.toggle("hidden", !anyDanger);
      hudWarning.textContent = state.shakeTimer > 0 ? "! COLLISION" : "! HAZARD";
    }
    if (hudBalance) {
      hudBalance.textContent = `${Math.round(state.balancePct)}%`;
    }
  }

  function spawnSparks(x, y, colorHex, count = 8) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 45 + Math.random() * 75;
      state.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.2,
        maxLife: 0.65,
        color: colorHex,
      });
    }
  }

  function spawnPopup(x, y, text, color) {
    state.popups.push({
      x,
      y,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  // ---------------------------------------------------------------------------
  // Simulation Update
  // ---------------------------------------------------------------------------
  function update(dt) {
    if (state.mode === "paused") return;

    state.time += dt;

    // Smooth continuous keyboard adjustment for master rheostat
    if (state.mode === "playing" && state.keysHeld.size > 0) {
      const inc =
        state.keysHeld.has("ArrowUp") ||
        state.keysHeld.has("ArrowRight") ||
        state.keysHeld.has("w") ||
        state.keysHeld.has("W") ||
        state.keysHeld.has("+") ||
        state.keysHeld.has("=");
      const dec =
        state.keysHeld.has("ArrowDown") ||
        state.keysHeld.has("ArrowLeft") ||
        state.keysHeld.has("s") ||
        state.keysHeld.has("S") ||
        state.keysHeld.has("-") ||
        state.keysHeld.has("_");
      const speed = state.keysHeld.has("Shift") ? 72 : 38; // Ω per second

      if (inc && !dec) {
        state.rheostat = Math.min(100, state.rheostat + speed * dt);
        rheostatSlider.value = String(Math.round(state.rheostat));
        rheostatReadout.textContent = `${Math.round(state.rheostat)} Ω`;
      } else if (dec && !inc) {
        state.rheostat = Math.max(10, state.rheostat - speed * dt);
        rheostatSlider.value = String(Math.round(state.rheostat));
        rheostatReadout.textContent = `${Math.round(state.rheostat)} Ω`;
      }
    }

    // Drift ambient spores
    for (const s of state.spores) {
      s.x += (s.vx + Math.sin(state.time * 0.6 + s.phase) * 8) * dt;
      s.y += s.vy * dt;

      if (s.y < -10) {
        s.y = state.height + 10;
        s.x = Math.random() * state.width;
      }
      if (s.x < -10) s.x = state.width + 10;
      if (s.x > state.width + 10) s.x = -10;
    }

    // Update bio-electric flow through each receptor using combined resistance
    let flowSum = 0;
    let balanceSum = 0;
    const effectiveResistance = getEffectiveResistance();

    for (let i = 0; i < state.receptors.length; i++) {
      const node = state.receptors[i];
      const rawFlow = (state.core.voltage / (effectiveResistance * node.bias)) * 0.85;
      node.currentFlow += (rawFlow - node.currentFlow) * Math.min(1, dt * 4.5);

      const error = Math.abs(node.currentFlow - node.targetFlow) / node.targetFlow;
      const nodeBalance = Math.max(0, 1 - error);
      node.charge += (nodeBalance - node.charge) * Math.min(1, dt * 3.5);

      flowSum += node.currentFlow;
      balanceSum += nodeBalance;

      // Spawn nutrient pulses along the edge
      if (Math.random() < dt * (1.2 + node.currentFlow * 0.08)) {
        state.pulses.push({
          edgeIndex: i,
          t: 0,
          speed: 0.28 + Math.min(0.9, node.currentFlow * 0.025),
          size: 2.5 + Math.random() * 2,
          balanced: nodeBalance > 0.72,
        });
      }
    }

    state.totalFlow = flowSum;
    state.balancePct = (balanceSum / Math.max(1, state.receptors.length)) * 100;

    // Advance pulses
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const p = state.pulses[i];
      p.t += p.speed * dt;
      if (p.t >= 1) {
        state.pulses.splice(i, 1);
      }
    }

    // Decay interaction flash highlights on rheostat banks
    for (const key of Object.keys(state.arrayFlash)) {
      state.arrayFlash[key] = Math.max(0, state.arrayFlash[key] - dt * 3.2);
    }

    // Advance main conveyor belt & nutrient pods driven by combined resistance
    // Lower effective resistance => higher belt speed; higher resistance => slower speed
    const normRes = Math.max(0, Math.min(1, (effectiveResistance - 12) / 88));
    const speedRatio = 1 - normRes;
    // Level 2+ introduces subtle sinusoidal conveyor surge modulation for extra challenge
    const surgeWave = state.level >= 2 ? 1 + Math.sin(state.time * (1.2 + state.level * 0.25)) * 0.22 : 1;
    const baseMultiplier = state.level >= 2 ? 1.18 : 1.0;
    const beltSpeed = (0.03 + speedRatio * 0.22) * baseMultiplier * surgeWave;
    state.conveyor.speedRatio = Math.min(1, speedRatio * baseMultiplier);
    state.conveyor.speedValue = (2.5 + speedRatio * 18.5) * baseMultiplier * surgeWave;
    state.conveyor.offset = (state.conveyor.offset + beltSpeed * state.conveyor.width * dt) % 28;

    // Barrier color cycling: synced with rhythm on Level 1, faster independent cycle on Level 2+
    const barrierCycleSpeed = state.level >= 2 ? Math.max(1.8, 3.4 - (state.level - 2) * 0.35) : 0;
    for (const b of state.barriers) {
      if (state.level >= 2) {
        b.phaseIndex = (Math.floor(state.time / barrierCycleSpeed) + b.id) % BARRIER_COLORS.length;
      } else {
        b.phaseIndex = (state.rhythm.phaseIndex + b.id) % BARRIER_COLORS.length;
      }
      b.color = BARRIER_COLORS[b.phaseIndex];
    }

    // Advance collision sparks & floating popups
    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    }
    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const s = state.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.92;
      s.vy *= 0.92;
      s.life -= dt;
      if (s.life <= 0) state.sparks.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.y -= 28 * dt;
      p.life -= dt;
      if (p.life <= 0) state.popups.splice(i, 1);
    }

    // Update moving dormant spore dead-end obstacles with predictable patterns
    const moveScale = state.level >= 2 ? 1 + (state.level - 2) * 0.18 : 0.45;
    for (const d of state.deadEnds) {
      const t = state.time * d.speed * moveScale + d.phase;
      if (d.pattern === "horizontal") {
        d.x = d.baseX + Math.sin(t) * d.amp;
        d.y = d.baseY;
      } else if (d.pattern === "vertical") {
        d.x = d.baseX;
        d.y = d.baseY + Math.sin(t) * d.amp;
      } else if (d.pattern === "orbit") {
        d.x = d.baseX + Math.cos(t) * d.amp;
        d.y = d.baseY + Math.sin(t) * (d.amp * 0.65);
      }

      if (state.pointer.active) {
        const dist = Math.hypot(state.pointer.x - d.x, state.pointer.y - d.y);
        d.warned = dist <= d.dangerRadius;
      } else {
        d.warned = false;
      }
    }

    for (const pod of state.conveyor.pods) {
      const px = state.conveyor.x + 14 + pod.t * (state.conveyor.width - 28);
      const py = state.conveyor.y + state.conveyor.height * 0.5;
      let speedFactor = 1;
      let nearAny = false;

      // Highlight nearby pathway dead-end warning when a pod approaches
      for (const d of state.deadEnds) {
        if (d.onPath && Math.abs(px - d.x) < 26) {
          d.warned = true;
        }
      }

      for (const b of state.barriers) {
        const dist = b.x - px;
        if (dist > 0 && dist < 24 && pod.color.name !== b.color.name) {
          speedFactor = 0.55; // Brief slow-down when approaching a mismatched gate
        }

        // Collision check when pod crosses barrier plane
        if (Math.abs(px - b.x) < pod.radius + 5) {
          nearAny = true;
          if (state.mode === "playing" && pod.lastBarrierId !== b.id) {
            pod.lastBarrierId = b.id;
            if (pod.color.name === b.color.name) {
              state.score += 20;
              if (state.level === 1 && !state.objectives.completed) {
                state.objectives.cleanPasses += 1;
              }
              spawnSparks(b.x, py, b.color.hex, 7);
              spawnPopup(b.x, py - 34, "+20 PASS", b.color.hex);
            } else {
              state.score = Math.max(0, state.score - 35);
              state.rhythm.streak = 0;
              state.shakeTimer = 0.18;
              state.objectives.collisions += 1;
              spawnSparks(b.x, py, "#ff5c6c", 12);
              spawnPopup(b.x, py - 34, "-35 COLLISION", "#ff5c6c");

              if (state.objectives.collisions >= state.objectives.maxCollisions) {
                if (gameOverStats) {
                  gameOverStats.textContent =
                    `Level ${String(state.level).padStart(2, "0")} failed after ${state.objectives.collisions} barrier collisions. Final Score: ${Math.floor(state.score)}.`;
                }
                setMode("gameOver");
              }
            }
          }
        }
      }

      if (!nearAny) {
        pod.lastBarrierId = -1;
      }

      pod.t = (pod.t + beltSpeed * speedFactor * dt) % 1;
    }

    // Advance rhythm-based phase system during gameplay
    const rh = state.rhythm;
    rh.beatPulse = Math.max(0, rh.beatPulse - dt * 2.4);
    if (rh.feedbackTimer > 0) {
      rh.feedbackTimer = Math.max(0, rh.feedbackTimer - dt);
    }

    if (state.mode === "playing") {
      rh.timer += dt;
      const phase = RHYTHM_PHASES[rh.phaseIndex];
      const diff = Math.abs(effectiveResistance - phase.target);
      const inSync = diff <= 12;

      // Score accrues faster when synced with the active rhythm phase
      const syncMultiplier = inSync ? 1.8 + rh.streak * 0.25 : 0.45;
      state.score += (state.balancePct / 100) * 12 * syncMultiplier * dt;

      if (rh.timer >= rh.duration) {
        rh.timer -= rh.duration;
        rh.beatPulse = 1;

        if (diff <= 6) {
          rh.streak = Math.min(8, rh.streak + 1);
          rh.syncedBeats += 1;
          if (state.level === 1 && !state.objectives.completed) {
            state.objectives.syncedBeats += 1;
          }
          const bonus = 150 + rh.streak * 25;
          state.score += bonus;
          rh.feedbackText = `PERFECT! +${bonus}  (${rh.streak}x)`;
          rh.feedbackColor = "#f5b951";
        } else if (diff <= 14) {
          rh.streak = Math.min(8, rh.streak + 1);
          rh.syncedBeats += 1;
          if (state.level === 1 && !state.objectives.completed) {
            state.objectives.syncedBeats += 1;
          }
          const bonus = 75 + rh.streak * 15;
          state.score += bonus;
          rh.feedbackText = `SYNC +${bonus}  (${rh.streak}x)`;
          rh.feedbackColor = "#4be3b5";
        } else {
          rh.streak = 0;
          rh.feedbackText = `MISS  (TARGET ${phase.target}Ω)`;
          rh.feedbackColor = "#ff7b7b";
        }
        rh.feedbackTimer = 1.6;

        // Level up every 3 synced beats
        if (rh.syncedBeats > 0 && rh.syncedBeats % 3 === 0) {
          state.level += 1;
          rh.duration = Math.max(4.5, 8.0 - (state.level - 1) * 0.55);
        }

        // Advance to next rhythm phase
        rh.phaseIndex = (rh.phaseIndex + 1) % RHYTHM_PHASES.length;
      }

      // Check stage completion objectives (works for Level 1, Level 2, etc.)
      if (
        !state.objectives.completed &&
        state.objectives.cleanPasses >= state.objectives.targetPasses &&
        state.objectives.syncedBeats >= state.objectives.targetBeats
      ) {
        state.objectives.completed = true;
        if (levelCompleteTitle) {
          levelCompleteTitle.innerHTML = `Level <span>${String(state.level).padStart(2, "0")}</span> Cleared`;
        }
        if (levelCompleteStats) {
          levelCompleteStats.textContent =
            `Score: ${Math.floor(state.score)}  ·  Clean Passes: ${state.objectives.cleanPasses}  ·  Synced Beats: ${state.objectives.syncedBeats}`;
        }
        setMode("levelComplete");
      }

      updateHud();
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function drawHillLayer(points, fillStyle) {
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(0, state.height);
    ctx.lineTo(points[0].x, points[0].y);
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const mx = (curr.x + next.x) * 0.5;
      const my = (curr.y + next.y) * 0.5;
      ctx.quadraticCurveTo(curr.x, curr.y, mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.lineTo(state.width, state.height);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  function drawMushroom(m) {
    const pulse = 0.85 + Math.sin(state.time * 1.8 + m.phase) * 0.15;
    const topX = m.x + m.lean;
    const topY = m.y - m.stemHeight;

    // Soft bioluminescent aura
    const auraR = m.capWidth * 2.2;
    const aura = ctx.createRadialGradient(topX, topY, 2, topX, topY, auraR);
    aura.addColorStop(0, `rgba(${m.palette.glow}, ${(0.28 * pulse).toFixed(3)})`);
    aura.addColorStop(1, `rgba(${m.palette.glow}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(topX, topY, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Curved stem
    ctx.beginPath();
    ctx.moveTo(m.x - m.capWidth * 0.11, m.y + 4);
    ctx.quadraticCurveTo(m.x + m.lean * 0.35, m.y - m.stemHeight * 0.5, topX, topY + 2);
    ctx.strokeStyle = m.isForeground ? "#1d3130" : "#142324";
    ctx.lineWidth = Math.max(3, m.capWidth * 0.22);
    ctx.lineCap = "round";
    ctx.stroke();

    // Glowing cap dome
    ctx.beginPath();
    ctx.moveTo(topX - m.capWidth * 0.55, topY + m.capHeight * 0.28);
    ctx.quadraticCurveTo(topX, topY - m.capHeight * 1.25, topX + m.capWidth * 0.55, topY + m.capHeight * 0.28);
    ctx.quadraticCurveTo(topX, topY + m.capHeight * 0.55, topX - m.capWidth * 0.55, topY + m.capHeight * 0.28);
    ctx.closePath();
    ctx.fillStyle = m.palette.cap;
    ctx.globalAlpha = m.isForeground ? 0.9 : 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Bright underside gill rim
    ctx.beginPath();
    ctx.ellipse(topX, topY + m.capHeight * 0.28, m.capWidth * 0.42, m.capHeight * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${m.palette.glow}, ${(0.55 * pulse).toFixed(3)})`;
    ctx.fill();

    // Subtle bioluminescent cap spots
    ctx.fillStyle = m.palette.spot;
    ctx.globalAlpha = m.isForeground ? 0.72 * pulse : 0.4 * pulse;
    ctx.beginPath();
    ctx.arc(topX - m.capWidth * 0.18, topY - m.capHeight * 0.18, Math.max(1.2, m.capWidth * 0.06), 0, Math.PI * 2);
    ctx.arc(topX + m.capWidth * 0.14, topY - m.capHeight * 0.3, Math.max(1, m.capWidth * 0.05), 0, Math.PI * 2);
    ctx.arc(topX + m.capWidth * 0.26, topY - m.capHeight * 0.02, Math.max(0.9, m.capWidth * 0.04), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBackground() {
    ctx.clearRect(0, 0, state.width, state.height);

    // Deep subterranean cavern backdrop gradient
    const sky = ctx.createLinearGradient(0, 0, 0, state.height);
    sky.addColorStop(0, "#05090b");
    sky.addColorStop(0.45, "#0a1618");
    sky.addColorStop(0.82, "#0d1f1d");
    sky.addColorStop(1, "#071110");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, state.width, state.height);

    // Subtle organic radial glow behind the Spore Core
    const glow = ctx.createRadialGradient(
      state.core.x,
      state.core.y,
      10,
      state.core.x,
      state.core.y,
      Math.min(state.width, state.height) * 0.52
    );
    glow.addColorStop(0, "rgba(75, 227, 181, 0.16)");
    glow.addColorStop(0.55, "rgba(25, 62, 56, 0.09)");
    glow.addColorStop(1, "rgba(7, 11, 13, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, state.width, state.height);

    // Hanging roots & luminous fungal tendrils
    for (const r of state.grove.roots) {
      const swayX = Math.sin(state.time * 0.8 + r.phase) * 8;
      ctx.beginPath();
      ctx.moveTo(r.x, 0);
      ctx.quadraticCurveTo(r.x + r.sway + swayX * 0.5, r.length * 0.55, r.x + swayX, r.length);
      ctx.strokeStyle = "rgba(28, 52, 48, 0.72)";
      ctx.lineWidth = 2;
      ctx.stroke();

      if (r.hasBeads) {
        const bx = r.x + swayX;
        const by = r.length;
        ctx.beginPath();
        ctx.fillStyle = `rgba(${r.hue}, 0.7)`;
        ctx.shadowColor = `rgba(${r.hue}, 0.9)`;
        ctx.shadowBlur = 10;
        ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // Upper cavern rock ceiling & stalactites
    ctx.fillStyle = "#040809";
    for (const s of state.grove.stalactites) {
      ctx.beginPath();
      ctx.moveTo(s.x - s.width * 0.5, 0);
      ctx.lineTo(s.x + s.width * 0.5, 0);
      ctx.lineTo(s.x, s.length);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle concentric soil rings around the network
    ctx.save();
    ctx.strokeStyle = "rgba(114, 232, 194, 0.055)";
    ctx.lineWidth = 1;
    const baseR = Math.min(state.width, state.height) * 0.14;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(state.core.x, state.core.y, baseR * i, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Distant grove floor & background mushrooms
    drawHillLayer(state.grove.backHills, "#0a1514");
    for (const m of state.grove.mushrooms) {
      if (!m.isForeground) drawMushroom(m);
    }

    // Soft subterranean mist above the floor
    const mist = ctx.createLinearGradient(0, state.height - 150, 0, state.height);
    mist.addColorStop(0, "rgba(18, 52, 46, 0)");
    mist.addColorStop(1, "rgba(22, 66, 56, 0.22)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, state.height - 150, state.width, 150);

    // Foreground floor & glowing mushrooms
    drawHillLayer(state.grove.frontHills, "#060d0c");
    for (const m of state.grove.mushrooms) {
      if (m.isForeground) drawMushroom(m);
    }
  }

  function drawSpores() {
    for (const s of state.spores) {
      const flicker = 0.7 + Math.sin(state.time * 2 + s.phase) * 0.3;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${s.hue}, ${(s.alpha * flicker).toFixed(3)})`;
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEdges() {
    state.edges.forEach((edge) => {
      const charge = edge.to.charge;
      const lineGlow = 0.25 + charge * 0.55;

      // Outer hyphae glow
      ctx.beginPath();
      ctx.moveTo(edge.from.x, edge.from.y);
      ctx.quadraticCurveTo(edge.cx, edge.cy, edge.to.x, edge.to.y);
      ctx.strokeStyle = `rgba(75, 227, 181, ${(lineGlow * 0.28).toFixed(3)})`;
      ctx.lineWidth = 8 + charge * 4;
      ctx.lineCap = "round";
      ctx.stroke();

      // Core filament
      ctx.beginPath();
      ctx.moveTo(edge.from.x, edge.from.y);
      ctx.quadraticCurveTo(edge.cx, edge.cy, edge.to.x, edge.to.y);
      ctx.strokeStyle = `rgba(114, 232, 194, ${lineGlow.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function drawPulses() {
    for (const p of state.pulses) {
      const edge = state.edges[p.edgeIndex];
      if (!edge) continue;
      const pt = quadPoint(edge.from, { x: edge.cx, y: edge.cy }, edge.to, p.t);

      ctx.beginPath();
      ctx.fillStyle = p.balanced ? "rgba(245, 185, 81, 0.95)" : "rgba(87, 214, 255, 0.85)";
      ctx.shadowColor = p.balanced ? "#f5b951" : "#57d6ff";
      ctx.shadowBlur = 12;
      ctx.arc(pt.x, pt.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawNodes() {
    // Receptor nodes
    for (const node of state.receptors) {
      const pulse = 1 + Math.sin(state.time * 2.4 + node.pulsePhase) * 0.08;
      const r = node.radius * pulse;

      // Halo
      const halo = ctx.createRadialGradient(node.x, node.y, r * 0.3, node.x, node.y, r * 2.4);
      halo.addColorStop(
        0,
        node.charge > 0.72 ? "rgba(75, 227, 181, 0.38)" : "rgba(87, 214, 255, 0.28)"
      );
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(node.x, node.y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Ring
      ctx.beginPath();
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#0b1417";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = node.charge > 0.72 ? "#4be3b5" : "#57d6ff";
      ctx.stroke();

      // Charge arc
      ctx.beginPath();
      ctx.arc(
        node.x,
        node.y,
        r + 5,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.max(0.06, node.charge)
      );
      ctx.lineWidth = 2;
      ctx.strokeStyle = node.charge > 0.72 ? "#f5b951" : "rgba(87, 214, 255, 0.55)";
      ctx.stroke();
    }

    // Central Spore Core
    const core = state.core;
    const corePulse = 1 + Math.sin(state.time * 1.9) * 0.06;
    const cr = core.radius * corePulse;

    const coreGlow = ctx.createRadialGradient(core.x, core.y, cr * 0.2, core.x, core.y, cr * 3.1);
    coreGlow.addColorStop(0, "rgba(245, 185, 81, 0.65)");
    coreGlow.addColorStop(0.45, "rgba(245, 185, 81, 0.16)");
    coreGlow.addColorStop(1, "rgba(245, 185, 81, 0)");
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(core.x, core.y, cr * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(core.x, core.y, cr, 0, Math.PI * 2);
    ctx.fillStyle = "#16120a";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#f5b951";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(core.x, core.y, cr * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = "#f5b951";
    ctx.fill();
  }

  function drawConveyorSystem() {
    const c = state.conveyor;
    if (!c.width) return;

    // Connecting hyphae conduit lines from central core to rheostat arrays
    ctx.save();
    for (const arr of state.rheostatArrays) {
      ctx.beginPath();
      ctx.moveTo(state.core.x, state.core.y + state.core.radius);
      ctx.quadraticCurveTo(
        (state.core.x + arr.x) * 0.5,
        arr.y - 26,
        arr.x,
        arr.y - arr.height * 0.5
      );
      ctx.strokeStyle = `rgba(${arr.color.rgb}, 0.28)`;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Short drop stem to conveyor
      ctx.beginPath();
      ctx.moveTo(arr.x, arr.y + arr.height * 0.5);
      ctx.lineTo(arr.x, c.y);
      ctx.strokeStyle = `rgba(${arr.color.rgb}, 0.45)`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();

    // Conveyor outer casing
    const r = c.height * 0.5;
    const glowAlpha = 0.28 + c.speedRatio * 0.35;
    ctx.save();
    ctx.fillStyle = "#0b1518";
    ctx.strokeStyle = `rgba(114, 232, 194, ${glowAlpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(c.x, c.y, c.width, c.height, r);
    ctx.fill();
    ctx.stroke();

    // Clip animated belt chevrons inside the track
    ctx.clip();
    ctx.strokeStyle = `rgba(75, 227, 181, ${(0.22 + c.speedRatio * 0.38).toFixed(3)})`;
    ctx.lineWidth = 2;
    for (let x = c.x - 28 + c.offset; x < c.x + c.width + 28; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x - 6, c.y + 6);
      ctx.lineTo(x + 4, c.y + c.height * 0.5);
      ctx.lineTo(x - 6, c.y + c.height - 6);
      ctx.stroke();
    }
    ctx.restore();

    // Moving nutrient pods on the conveyor with subtle motion trails
    const trailLen = 10 + c.speedRatio * 24;
    for (const pod of c.pods) {
      const px = c.x + 14 + pod.t * (c.width - 28);
      const py = c.y + c.height * 0.5;

      const trail = ctx.createLinearGradient(px - trailLen, py, px, py);
      trail.addColorStop(0, `rgba(${pod.color.rgb}, 0)`);
      trail.addColorStop(1, `rgba(${pod.color.rgb}, ${(0.25 + c.speedRatio * 0.4).toFixed(3)})`);
      ctx.strokeStyle = trail;
      ctx.lineWidth = pod.radius * 1.1;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(Math.max(c.x + 8, px - trailLen), py);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.beginPath();
      ctx.fillStyle = pod.color.hex;
      ctx.shadowColor = pod.color.hex;
      ctx.shadowBlur = 10;
      ctx.arc(px, py, pod.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.fillStyle = "#071012";
      ctx.arc(px, py, pod.radius * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live conveyor speed readout beneath the belt
    ctx.fillStyle = "rgba(182, 224, 212, 0.85)";
    ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      `BELT SPEED  ${c.speedValue.toFixed(1)} cm/s`,
      c.x + c.width - 10,
      c.y + c.height + 16
    );

    // Level 1 beginner tutorial banner above the rheostat arrays
    if (state.mode === "playing" && state.level === 1) {
      const phase = RHYTHM_PHASES[state.rhythm.phaseIndex];
      const eff = getEffectiveResistance();
      const aligned = Math.abs(eff - phase.target) <= 12;
      const tipText = aligned
        ? `LEVEL 1 TUTORIAL  ·  ALIGNED! Hold near ${phase.target}Ω for bonus points`
        : `LEVEL 1 TUTORIAL  ·  Use ↑/↓ keys or click/drag R1–R3 to match ${phase.target}Ω`;

      ctx.save();
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      const tw = ctx.measureText(tipText).width;
      const bx = state.width * 0.5 - tw * 0.5 - 14;
      const by = Math.max(82, c.y - 122);
      ctx.fillStyle = aligned ? "rgba(16, 42, 34, 0.86)" : "rgba(10, 20, 24, 0.84)";
      ctx.strokeStyle = aligned ? "rgba(75, 227, 181, 0.65)" : "rgba(245, 185, 81, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + 28, 26, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = aligned ? "#7ef0cb" : "#ffe3a8";
      ctx.textAlign = "center";
      ctx.fillText(tipText, state.width * 0.5, by + 17);

      // Compact Level 1 objective progress beneath tutorial pill
      const passDone = state.objectives.cleanPasses >= state.objectives.targetPasses;
      const beatDone = state.objectives.syncedBeats >= state.objectives.targetBeats;
      const objText =
        `${passDone ? "✓" : "○"} Clean Passes: ${Math.min(state.objectives.cleanPasses, state.objectives.targetPasses)}/${state.objectives.targetPasses}` +
        `    ${beatDone ? "✓" : "○"} Synced Beats: ${Math.min(state.objectives.syncedBeats, state.objectives.targetBeats)}/${state.objectives.targetBeats}`;
      ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(212, 238, 228, 0.85)";
      ctx.fillText(objText, state.width * 0.5, by + 40);
      ctx.restore();
    } else if (state.mode === "playing" && state.level >= 2) {
      const badgeText = `LEVEL ${String(state.level).padStart(2, "0")}  ·  FAST BARRIER CYCLE  ·  SURGE BELT`;
      ctx.save();
      ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
      const tw = ctx.measureText(badgeText).width;
      const bx = state.width * 0.5 - tw * 0.5 - 12;
      const by = Math.max(82, c.y - 120);
      ctx.fillStyle = "rgba(38, 20, 24, 0.82)";
      ctx.strokeStyle = "rgba(255, 92, 108, 0.5)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + 24, 24, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ff9aa4";
      ctx.textAlign = "center";
      ctx.fillText(badgeText, state.width * 0.5, by + 16);
      ctx.restore();
    }

    // Rhythm phase bar & timing cue on the left side beneath the conveyor
    if (state.mode === "playing") {
      const rh = state.rhythm;
      const phase = RHYTHM_PHASES[rh.phaseIndex];
      const progress = Math.min(1, rh.timer / rh.duration);
      const eff = getEffectiveResistance();
      const diff = Math.abs(eff - phase.target);
      const inSync = diff <= 12;

      const barX = c.x + 10;
      const barY = c.y + c.height + 12;
      const barW = Math.min(230, c.width * 0.42);
      const barH = 5;

      // Track background
      ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 3);
      ctx.fill();

      // Phase progress fill
      ctx.fillStyle = phase.color;
      ctx.shadowColor = phase.color;
      ctx.shadowBlur = rh.beatPulse * 14 + (inSync ? 6 : 0);
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * progress, barH, 3);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Phase label + target resistance
      ctx.textAlign = "left";
      ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = inSync ? "#ffe3a8" : phase.color;
      const streakTxt = rh.streak > 0 ? `  ·  ${rh.streak}x` : "";
      ctx.fillText(
        `${phase.name}  TARGET ${phase.target}Ω${streakTxt}`,
        barX,
        barY + 17
      );

      // Floating timing reward feedback above conveyor center
      if (rh.feedbackTimer > 0 && rh.feedbackText) {
        const alpha = Math.min(1, rh.feedbackTimer / 0.6);
        const rise = (1.6 - rh.feedbackTimer) * 14;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.font = "700 14px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = rh.feedbackColor;
        ctx.shadowColor = rh.feedbackColor;
        ctx.shadowBlur = 12;
        ctx.fillText(rh.feedbackText, c.x + c.width * 0.5, c.y - 82 - rise);
        ctx.restore();
      }
    }
  }

  function drawRheostatArrays() {
    for (const arr of state.rheostatArrays) {
      const x = arr.x - arr.width * 0.5;
      const y = arr.y - arr.height * 0.5;
      const isHovered = state.hoveredArrayId === arr.id;
      const isSelected = state.selectedArrayId === arr.id;
      const flash = state.arrayFlash[arr.id] || 0;

      // Selection / hover outer halo
      if (isSelected || isHovered || flash > 0.01) {
        ctx.save();
        ctx.strokeStyle = isSelected ? "#f5b951" : arr.color.hex;
        ctx.globalAlpha = Math.min(1, (isSelected ? 0.8 : 0.48) + flash * 0.4);
        ctx.lineWidth = isSelected ? 2.4 : 1.8;
        ctx.shadowColor = isSelected ? "#f5b951" : arr.color.hex;
        ctx.shadowBlur = 12 + flash * 14;
        ctx.beginPath();
        ctx.roundRect(x - 5, y - 5, arr.width + 10, arr.height + 10, 11);
        ctx.stroke();
        ctx.restore();
      }

      // Body housing
      ctx.fillStyle = isHovered ? "#13262b" : "#0c191c";
      ctx.strokeStyle = arr.color.hex;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(x, y, arr.width, arr.height, 8);
      ctx.fill();
      ctx.stroke();

      // 5 adjustable resistance coil bars inside array
      const coilCount = RESISTANCE_LEVELS.length;
      const padX = 7;
      const gap = 3;
      const barW = (arr.width - padX * 2 - gap * (coilCount - 1)) / coilCount;
      for (let i = 0; i < coilCount; i++) {
        const active = i <= arr.level;
        const bx = x + padX + i * (barW + gap);
        const by = y + 6;
        ctx.fillStyle = active ? arr.color.hex : "rgba(138, 168, 159, 0.2)";
        if (active) {
          ctx.shadowColor = arr.color.hex;
          ctx.shadowBlur = 8 + flash * 8;
        }
        ctx.fillRect(bx, by, barW, arr.height - 12);
        ctx.shadowBlur = 0;
      }

      // Ohm readout + level label above bank
      ctx.fillStyle = isSelected ? "#ffe3a8" : "#dceee8";
      ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${arr.resistance}Ω · ${RESISTANCE_LABELS[arr.level]}`, arr.x, y - 8);

      // Subtle interaction cue beneath hovered/selected bank
      if (isHovered || isSelected) {
        ctx.fillStyle = "rgba(220, 238, 232, 0.72)";
        ctx.font = "500 9px 'Segoe UI', system-ui, sans-serif";
        ctx.fillText("DRAG ↑↓ · CLICK", arr.x, y + arr.height + 15);
      }
    }
  }

  function drawBarriers() {
    for (const b of state.barriers) {
      const pulse = 0.65 + Math.sin(state.time * 3.2 + b.phase) * 0.35;
      const topY = b.y - b.height * 0.5;
      const botY = b.y + b.height * 0.5;

      // Energy gate beam
      ctx.beginPath();
      ctx.moveTo(b.x, topY);
      ctx.lineTo(b.x, botY);
      ctx.strokeStyle = `rgba(${b.color.rgb}, ${(0.45 + 0.35 * pulse).toFixed(3)})`;
      ctx.lineWidth = 5;
      ctx.shadowColor = b.color.hex;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Crisp inner beam
      ctx.beginPath();
      ctx.moveTo(b.x, topY);
      ctx.lineTo(b.x, botY);
      ctx.strokeStyle = "#ffffff";
      ctx.globalAlpha = 0.45 * pulse;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Top & bottom gate pillars
      for (const py of [topY, botY]) {
        ctx.beginPath();
        ctx.fillStyle = "#0a1316";
        ctx.strokeStyle = b.color.hex;
        ctx.lineWidth = 2;
        ctx.arc(b.x, py, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Clear barrier phase label above top pillar
      ctx.fillStyle = b.color.hex;
      ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.color.label, b.x, topY - 10);
    }
  }

  function drawDeadEnds() {
    for (const d of state.deadEnds) {
      const pulse = 0.6 + Math.sin(state.time * 4.5 + d.id) * 0.4;

      // Predictable guide track showing the obstacle's exact movement path
      ctx.save();
      ctx.strokeStyle = "rgba(138, 168, 159, 0.22)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      if (d.pattern === "horizontal") {
        ctx.moveTo(d.baseX - d.amp, d.baseY);
        ctx.lineTo(d.baseX + d.amp, d.baseY);
      } else if (d.pattern === "vertical") {
        ctx.moveTo(d.baseX, d.baseY - d.amp);
        ctx.lineTo(d.baseX, d.baseY + d.amp);
      } else if (d.pattern === "orbit") {
        ctx.ellipse(d.baseX, d.baseY, d.amp, d.amp * 0.65, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();

      // Dormant branch stem
      ctx.beginPath();
      ctx.moveTo(d.anchorX, d.anchorY);
      ctx.lineTo(d.x, d.y);
      ctx.strokeStyle = d.warned ? "rgba(255, 110, 92, 0.72)" : "rgba(88, 98, 96, 0.55)";
      ctx.lineWidth = 4;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Danger warning ring when hovered or pod approaches
      if (d.warned) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.radius + 7 + pulse * 3, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 110, 92, ${(0.45 + pulse * 0.35).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Encrusted dormant spore bulb
      ctx.beginPath();
      ctx.fillStyle = d.warned ? "#261414" : "#141a1b";
      ctx.strokeStyle = d.warned ? "#ff6e5c" : "#4b5a59";
      ctx.lineWidth = 2.5;
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle inner dead-end X / seal mark
      ctx.strokeStyle = d.warned ? "rgba(255, 130, 110, 0.9)" : "rgba(180, 125, 92, 0.55)";
      ctx.lineWidth = 2;
      const m = d.radius * 0.42;
      ctx.beginPath();
      ctx.moveTo(d.x - m, d.y - m);
      ctx.lineTo(d.x + m, d.y + m);
      ctx.moveTo(d.x + m, d.y - m);
      ctx.lineTo(d.x - m, d.y + m);
      ctx.stroke();

      // Warning badge near dangerous dead-end
      if (d.warned) {
        ctx.fillStyle = "#ff8575";
        ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("! HAZARD", d.x, d.y + d.radius + 14);
      }
    }
  }

  function drawCollisionEffects() {
    for (const s of state.sparks) {
      const a = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const p of state.popups) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = "center";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }

  function render() {
    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = (state.shakeTimer / 0.18) * 4;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }
    drawBackground();
    drawSpores();
    drawEdges();
    drawPulses();
    drawDeadEnds();
    drawConveyorSystem();
    drawRheostatArrays();
    drawBarriers();
    drawCollisionEffects();
    drawNodes();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Main Loop
  // ---------------------------------------------------------------------------
  function loop(timestamp) {
    if (!state.lastFrame) state.lastFrame = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastFrame) / 1000);
    state.lastFrame = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  window.addEventListener("resize", resizeCanvas);

  btnStart.addEventListener("click", () => setMode("playing"));
  btnPause.addEventListener("click", () => setMode("paused"));
  btnResume.addEventListener("click", () => setMode("playing"));
  btnReset.addEventListener("click", resetGame);
  btnQuit.addEventListener("click", () => setMode("title"));

  if (btnNextLevel) {
    btnNextLevel.addEventListener("click", () => {
      state.level += 1;
      state.objectives.cleanPasses = 0;
      state.objectives.syncedBeats = 0;
      state.objectives.collisions = 0;
      state.objectives.completed = false;
      state.rhythm.duration = Math.max(4.5, 8.0 - (state.level - 1) * 0.55);
      setMode("playing");
      updateHud();
    });
  }
  if (btnReplayLevel) {
    btnReplayLevel.addEventListener("click", () => {
      resetGame();
      setMode("playing");
    });
  }
  if (btnTryAgain) {
    btnTryAgain.addEventListener("click", () => {
      resetGame();
      setMode("playing");
    });
  }
  if (btnOverQuit) {
    btnOverQuit.addEventListener("click", () => {
      resetGame();
      setMode("title");
    });
  }

  rheostatSlider.addEventListener("input", (e) => {
    state.rheostat = Number(e.target.value);
    rheostatReadout.textContent = `${state.rheostat} Ω`;
  });

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    state.pointer.x = px;
    state.pointer.y = py;
    state.pointer.active = true;

    if (state.dragState) {
      const dy = state.dragState.startY - py;
      if (Math.abs(dy) > 6) state.dragState.moved = true;
      const steps = Math.round(dy / 18);
      setRheostatArrayLevel(state.dragState.id, state.dragState.startLevel + steps);
      canvas.style.cursor = "ns-resize";
      return;
    }

    const hit = hitTestRheostatArray(px, py);
    state.hoveredArrayId = hit ? hit.id : null;
    canvas.style.cursor = hit ? "ns-resize" : "crosshair";
  });

  canvas.addEventListener("pointerleave", () => {
    state.pointer.active = false;
    state.hoveredArrayId = null;
    if (!state.dragState) canvas.style.cursor = "crosshair";
  });

  // Click to select & cycle, or drag vertically to adjust resistance
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = hitTestRheostatArray(px, py);

    if (hit) {
      state.selectedArrayId = hit.id;
      state.dragState = {
        id: hit.id,
        startY: py,
        startLevel: hit.level,
        moved: false,
      };
      updateRheostatIndicators();
    } else {
      state.selectedArrayId = null;
      updateRheostatIndicators();
    }
  });

  window.addEventListener("pointerup", () => {
    if (state.dragState && !state.dragState.moved) {
      cycleRheostatArray(state.dragState.id, 1);
    }
    state.dragState = null;
  });

  // Scroll wheel over any rheostat array bank to vary resistance up/down
  canvas.addEventListener(
    "wheel",
    (e) => {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      for (const arr of state.rheostatArrays) {
        const halfW = arr.width * 0.5 + 8;
        const halfH = arr.height * 0.5 + 8;
        if (px >= arr.x - halfW && px <= arr.x + halfW && py >= arr.y - halfH && py <= arr.y + halfH) {
          e.preventDefault();
          cycleRheostatArray(arr.id, e.deltaY < 0 ? 1 : -1);
          break;
        }
      }
    },
    { passive: false }
  );

  // Clicking or scrolling a bottom status bar indicator pill adjusts its coil
  for (const pill of indicatorPills) {
    pill.addEventListener("click", () => {
      cycleRheostatArray(Number(pill.dataset.arrayId), 1);
    });
    pill.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        cycleRheostatArray(Number(pill.dataset.arrayId), e.deltaY < 0 ? 1 : -1);
      },
      { passive: false }
    );
  }

  // Smooth keyboard controls:
  // ArrowUp/ArrowRight/W/+ increase resistance, ArrowDown/ArrowLeft/S/- decrease
  // Hold Shift for faster ramping; 1/2/3 cycle R1/R2/R3 coil banks; Space pauses
  const CONTROL_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "w",
    "W",
    "s",
    "S",
    "+",
    "=",
    "-",
    "_",
    "Shift",
  ]);

  window.addEventListener("keydown", (e) => {
    if (e.key === " " && state.mode !== "title") {
      e.preventDefault();
      setMode(state.mode === "playing" ? "paused" : "playing");
      return;
    }

    if (e.key === "r" || e.key === "R") {
      if (!e.repeat && state.mode !== "title") resetGame();
      return;
    }

    if (state.mode !== "playing") return;

    if (e.key === "1" || e.key === "2" || e.key === "3") {
      if (!e.repeat) cycleRheostatArray(Number(e.key) - 1, 1);
      return;
    }

    if (CONTROL_KEYS.has(e.key)) {
      if (e.key.startsWith("Arrow")) e.preventDefault();
      state.keysHeld.add(e.key);
    }
  });

  window.addEventListener("keyup", (e) => {
    state.keysHeld.delete(e.key);
  });

  window.addEventListener("blur", () => {
    state.keysHeld.clear();
  });

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  createNetwork();
  resizeCanvas();
  updateRheostatIndicators();
  setMode("title");
  requestAnimationFrame(loop);
})();
