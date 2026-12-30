(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // DOM References
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const titleScreen = document.getElementById("title-screen");
  const pauseScreen = document.getElementById("pause-screen");

  const hudFlow = document.getElementById("hud-flow");
  const hudBalance = document.getElementById("hud-balance");
  const hudCycle = document.getElementById("hud-cycle");
  const rheostatSlider = document.getElementById("rheostat-slider");
  const rheostatReadout = document.getElementById("rheostat-readout");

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
    cycle: 1,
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
    pointer: { x: 0, y: 0, active: false },
  };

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

    const showHud = nextMode !== "title";
    hud.classList.toggle("hidden", !showHud);
    hud.setAttribute("aria-hidden", String(!showHud));
  }

  function resetGame() {
    state.rheostat = 50;
    rheostatSlider.value = "50";
    rheostatReadout.textContent = "50 Ω";
    state.cycle = 1;
    createNetwork();
    updateHud();
  }

  function updateHud() {
    hudFlow.innerHTML = `${state.totalFlow.toFixed(1)} <small>μA</small>`;
    hudBalance.textContent = `${Math.round(state.balancePct)}%`;
    hudCycle.textContent = String(state.cycle).padStart(2, "0");
  }

  // ---------------------------------------------------------------------------
  // Simulation Update
  // ---------------------------------------------------------------------------
  function update(dt) {
    if (state.mode === "paused") return;

    state.time += dt;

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

    // Update bio-electric flow through each receptor using the rheostat value
    let flowSum = 0;
    let balanceSum = 0;
    const effectiveResistance = Math.max(8, state.rheostat);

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

    if (state.mode === "playing") {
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

  function render() {
    drawBackground();
    drawSpores();
    drawEdges();
    drawPulses();
    drawNodes();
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

  rheostatSlider.addEventListener("input", (e) => {
    state.rheostat = Number(e.target.value);
    rheostatReadout.textContent = `${state.rheostat} Ω`;
  });

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;
    state.pointer.active = true;
  });

  canvas.addEventListener("pointerleave", () => {
    state.pointer.active = false;
  });

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  createNetwork();
  resizeCanvas();
  setMode("title");
  requestAnimationFrame(loop);
})();
