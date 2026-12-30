(function () {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = 960;
  const HEIGHT = 540;
  const DATA = window.RESCUE_DATA;
  const LEVELS = DATA.levels;
  const LAYOUT = DATA.layout;
  const SITES = DATA.sites;
  const CITY = DATA.city;
  const MAP_TOP = LAYOUT.mapTop;
  const MAP_BOTTOM = LAYOUT.mapBottom;
  const MAP_LEFT = LAYOUT.mapLeft;
  const MAP_RIGHT = LAYOUT.mapRight;
  const PANEL_X = LAYOUT.panelX;
  const PANEL_W = LAYOUT.panelWidth;
  const HUD_H = LAYOUT.topHudHeight;

  // --- Minimal Web Audio Synth (no external files, unlocked on first click) ---
  const AudioFX = {
    ctx: null,
    unlocked: false,
    muted: false,
    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      if (window.AudioContext || window.webkitAudioContext) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        this.unlocked = true;
      }
    },
    tone(freq, dur, type, vol, slideTo) {
      if (this.muted || !this.unlocked || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      }
      gain.gain.setValueAtTime(vol || 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    },
    click() {
      this.tone(480, 0.05, "sine", 0.05, 600);
    },
    dispatch() {
      this.tone(520, 0.09, "triangle", 0.07, 740);
    },
    spawn(critical) {
      if (critical) {
        this.tone(660, 0.12, "sawtooth", 0.05, 880);
        setTimeout(() => this.tone(880, 0.12, "sawtooth", 0.05, 1046), 110);
      } else {
        this.tone(440, 0.1, "sine", 0.05, 550);
      }
    },
    urgent() {
      this.tone(920, 0.09, "square", 0.04, 780);
      setTimeout(() => this.tone(920, 0.11, "square", 0.04, 1040), 110);
    },
    rescue() {
      this.tone(587, 0.12, "triangle", 0.08, 880);
      setTimeout(() => this.tone(880, 0.16, "triangle", 0.07, 1174), 70);
    },
    fail() {
      this.tone(220, 0.25, "sawtooth", 0.08, 110);
    },
    gameOver() {
      [311, 261, 196].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.24, "sawtooth", 0.06), i * 150);
      });
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.18, "triangle", 0.08), i * 85);
      });
    }
  };

  // --- Shared Game Data ---
  let activeLevel = null;
  let currentLevelIndex = 0;
  let levelTime = 0;
  let timeRemaining = 75;
  let rescueTarget = 5;
  let casualtyLimit = 3;
  let suppliesLeft = 12;
  let stability = 100;
  let maxStability = 100;
  let totalScore = 0;
  let levelStartScore = 0;
  let levelScore = 0;
  let rescuedCount = 0;
  let failedCount = 0;
  let correctDispatches = 0;
  let totalDispatchAttempts = 0;
  let campaignRescues = 0;
  let campaignCorrect = 0;
  let campaignAttempts = 0;
  let levelStartCampaignRescues = 0;
  let levelStartCampaignCorrect = 0;
  let levelStartCampaignAttempts = 0;
  let gameOverReason = "";

  function getAccuracyPercent() {
    if (totalDispatchAttempts === 0) return 100;
    return Math.round((correctDispatches / totalDispatchAttempts) * 100);
  }

  function getOverallAccuracyPercent() {
    const corr = campaignCorrect;
    const att = campaignAttempts;
    if (att === 0) return 100;
    return Math.round((corr / att) * 100);
  }

  let teams = [];
  let pendingSpawns = [];
  let emergencies = [];
  let particles = [];
  let popups = [];
  let selectedTeamId = null;
  let selectedEmergencyId = null;
  let hoveredEmergencyId = null;
  let shakeTimer = 0;
  let uiPulse = 0;
  let howtoReturnState = "menu";
  let bridgeLowered = true;
  let floodgateOpen = true;
  let powerMode = "lights"; // "lights" | "bridge" (Blackout level: never both)

  const RIVER_X = 388;
  const RIVER_W = 40;
  const RIVER_CENTER_X = RIVER_X + RIVER_W / 2;
  const RIVER_TOP = 126;
  const BRIDGE_Y = 266;
  const BRIDGE_H = 44;
  const BRIDGE_CENTER_Y = BRIDGE_Y + BRIDGE_H / 2;
  const DETOUR_Y = 96;
  const LOWER_FLOOD_Y = 344;
  const PARK_ADJACENT_SITES = new Set([1, 2, 4, 5]); // site IDs beside/in Oakwood Park

  function isRiverLevel() {
    return Boolean(activeLevel && activeLevel.switches && activeLevel.switches.riverDivide);
  }

  function isFloodLevel() {
    return Boolean(activeLevel && activeLevel.switches && activeLevel.switches.floodAlert);
  }

  function isBlackoutLevel() {
    return Boolean(activeLevel && activeLevel.switches && activeLevel.switches.blackout);
  }

  function hasMapLight() {
    return !isBlackoutLevel() || powerMode === "lights";
  }

  function togglePowerMode() {
    if (!isBlackoutLevel() || stateManager.current !== "playing") return;
    powerMode = powerMode === "lights" ? "bridge" : "lights";
    if (powerMode === "lights") {
      // Without power the bridge stays raised
      bridgeLowered = false;
    } else {
      bridgeLowered = true;
    }
    AudioFX.click();
    addPopup(
      (MAP_LEFT + MAP_RIGHT) / 2,
      BRIDGE_Y - 12,
      powerMode === "lights"
        ? "POWER -> LIGHTS (BRIDGE RAISED)"
        : "POWER -> BRIDGE (LIGHTS OFF)",
      powerMode === "lights" ? "#facc15" : "#38bdf8"
    );
    for (const t of teams) {
      if (t.state === "moving" && t.targetX !== null && t.targetY !== null) {
        t.waypoints = buildWaypoints(t.x, t.y, t.targetX, t.targetY);
      } else if (t.state === "returning") {
        t.waypoints = buildWaypoints(t.x, t.y, t.homeX, t.homeY);
      }
    }
  }

  function getVehicleSpeed(team) {
    if (isFloodLevel() && floodgateOpen && team.y >= LOWER_FLOOD_Y) {
      return VEHICLE_SPEED * 0.5; // open floodgate halves speed on lower roads
    }
    return VEHICLE_SPEED;
  }

  function toggleFloodgate() {
    if (!isFloodLevel() || stateManager.current !== "playing") return;
    floodgateOpen = !floodgateOpen;
    AudioFX.click();
    addPopup(
      (MAP_LEFT + MAP_RIGHT) / 2,
      floodgateOpen ? LOWER_FLOOD_Y + 24 : CITY.park.y + 40,
      floodgateOpen ? "FLOODGATE OPEN: LOWER ROADS FLOODED" : "FLOODGATE CLOSED: PARK FLOODED",
      floodgateOpen ? "#38bdf8" : "#f97316"
    );
  }

  function buildWaypoints(sx, sy, ex, ey) {
    if (!isRiverLevel()) {
      return [{ x: ex, y: ey }];
    }
    const crossesWestToEast = sx < RIVER_CENTER_X && ex > RIVER_CENTER_X;
    const crossesEastToWest = sx > RIVER_CENTER_X && ex < RIVER_CENTER_X;
    if (!crossesWestToEast && !crossesEastToWest) {
      return [{ x: ex, y: ey }];
    }
    const westX = RIVER_X - 18;
    const eastX = RIVER_X + RIVER_W + 18;
    if (bridgeLowered) {
      return crossesWestToEast
        ? [
            { x: westX, y: BRIDGE_CENTER_Y },
            { x: eastX, y: BRIDGE_CENTER_Y },
            { x: ex, y: ey }
          ]
        : [
            { x: eastX, y: BRIDGE_CENTER_Y },
            { x: westX, y: BRIDGE_CENTER_Y },
            { x: ex, y: ey }
          ];
    }
    // Bridge raised -> long detour road around the northern end of the river
    return crossesWestToEast
      ? [
          { x: westX - 24, y: DETOUR_Y },
          { x: eastX + 28, y: DETOUR_Y },
          { x: ex, y: ey }
        ]
      : [
          { x: eastX + 28, y: DETOUR_Y },
          { x: westX - 24, y: DETOUR_Y },
          { x: ex, y: ey }
        ];
  }

  function toggleBridge() {
    if (!isRiverLevel() || stateManager.current !== "playing") return;
    if (isBlackoutLevel() && powerMode !== "bridge") {
      AudioFX.fail();
      addPopup(RIVER_CENTER_X, BRIDGE_Y - 10, "NO BRIDGE POWER — PRESS E", "#f87171");
      return;
    }
    bridgeLowered = !bridgeLowered;
    AudioFX.click();
    addPopup(
      RIVER_CENTER_X,
      BRIDGE_Y - 10,
      bridgeLowered ? "BRIDGE LOWERED" : "BRIDGE RAISED (DETOUR)",
      bridgeLowered ? "#4ade80" : "#facc15"
    );
    // Reroute any vehicles currently travelling across the river
    for (const t of teams) {
      if (t.state === "moving" && t.targetX !== null && t.targetY !== null) {
        t.waypoints = buildWaypoints(t.x, t.y, t.targetX, t.targetY);
      } else if (t.state === "returning") {
        t.waypoints = buildWaypoints(t.x, t.y, t.homeX, t.homeY);
      }
    }
  }

  // --- Pointer & Scaled Coordinate Conversion ---
  const pointer = {
    x: -100,
    y: -100,
    down: false,
    inside: false
  };

  function getCanvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const style = window.getComputedStyle(canvas);
    const borderLeft = parseFloat(style.borderLeftWidth) || 0;
    const borderTop = parseFloat(style.borderTopWidth) || 0;
    const borderRight = parseFloat(style.borderRightWidth) || 0;
    const borderBottom = parseFloat(style.borderBottomWidth) || 0;
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingTop = parseFloat(style.paddingTop) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const paddingBottom = parseFloat(style.paddingBottom) || 0;

    const contentLeft = rect.left + borderLeft + paddingLeft;
    const contentTop = rect.top + borderTop + paddingTop;
    const contentWidth = rect.width - borderLeft - borderRight - paddingLeft - paddingRight;
    const contentHeight = rect.height - borderTop - borderBottom - paddingTop - paddingBottom;

    const scaleX = canvas.width / (contentWidth || 1);
    const scaleY = canvas.height / (contentHeight || 1);

    return {
      x: (clientX - contentLeft) * scaleX,
      y: (clientY - contentTop) * scaleY
    };
  }

  function isPointInRect(px, py, rect) {
    return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
  }

  // --- Reusable Clickable Canvas Button Helper ---
  let activeButtons = [];

  function clearButtons() {
    activeButtons = [];
  }

  function drawButton(opts) {
    const {
      id,
      x,
      y,
      w,
      h,
      label,
      sublabel = "",
      variant = "secondary", // "primary" | "secondary" | "danger" | "ghost"
      radius = 7,
      fontSize = 13,
      subFontSize = 10,
      disabled = false,
      onClick
    } = opts;

    const hovered = !disabled && pointer.inside && isPointInRect(pointer.x, pointer.y, { x, y, w, h });
    const pressed = hovered && pointer.down;
    const offsetY = pressed ? 1 : 0;

    let bg = "#112545";
    let border = "rgba(56, 189, 248, 0.35)";
    let textColor = "#f1f5f9";
    let subColor = "#7dd3fc";

    if (variant === "primary") {
      bg = hovered ? "#0ea5e9" : "#0284c7";
      border = hovered ? "#bae6fd" : "#7dd3fc";
      textColor = "#ffffff";
      subColor = "#e0f2fe";
    } else if (variant === "danger") {
      bg = hovered ? "#dc2626" : "#991b1b";
      border = hovered ? "#fca5a5" : "#f87171";
      textColor = "#ffffff";
      subColor = "#fecaca";
    } else if (variant === "ghost") {
      bg = hovered ? "rgba(56, 189, 248, 0.14)" : "rgba(15, 32, 61, 0.65)";
      border = hovered ? "rgba(125, 211, 252, 0.7)" : "rgba(148, 163, 184, 0.3)";
    } else if (hovered) {
      bg = "#1b3a68";
      border = "#7dd3fc";
    }

    if (disabled) {
      bg = "#0f172a";
      border = "rgba(100, 116, 139, 0.25)";
      textColor = "#64748b";
      subColor = "#475569";
    }

    ctx.save();
    ctx.fillStyle = bg;
    drawRoundedRect(x, y + offsetY, w, h, radius);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = hovered ? 1.8 : 1.2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = textColor;
    ctx.font = `bold ${fontSize}px Segoe UI, sans-serif`;

    if (sublabel) {
      ctx.fillText(label, x + w / 2, y + offsetY + h * 0.38);
      ctx.fillStyle = subColor;
      ctx.font = `600 ${subFontSize}px Segoe UI, sans-serif`;
      ctx.fillText(sublabel, x + w / 2, y + offsetY + h * 0.7);
    } else {
      ctx.fillText(label, x + w / 2, y + offsetY + h / 2);
    }
    ctx.restore();

    if (!disabled && typeof onClick === "function") {
      activeButtons.push({ id, x, y, w, h, onClick });
    }

    return hovered;
  }

  function triggerButtonAt(px, py) {
    for (let i = activeButtons.length - 1; i >= 0; i--) {
      const btn = activeButtons[i];
      if (isPointInRect(px, py, btn)) {
        AudioFX.click();
        btn.onClick();
        return true;
      }
    }
    return false;
  }

  // --- General Helpers ---
  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawTacticalBackdrop() {
    ctx.fillStyle = "#0a192f";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
  }

  function addPopup(x, y, text, color) {
    popups.push({ x, y, text, color, life: 1.35, maxLife: 1.35 });
  }

  function addParticles(x, y, color, count) {
    if (particles.length > 90) return;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 90;
      particles.push({
        kind: "spark",
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2 + Math.random() * 3,
        color,
        life: 0.5 + Math.random() * 0.45,
        maxLife: 0.95
      });
    }
  }

  function addSmokePuff(x, y) {
    if (particles.length > 100) return;
    particles.push({
      kind: "smoke",
      x: x + (Math.random() - 0.5) * 14,
      y: y - 4 + (Math.random() - 0.5) * 6,
      vx: (Math.random() - 0.5) * 10 + 6,
      vy: -18 - Math.random() * 14,
      r: 5 + Math.random() * 5,
      color: Math.random() > 0.35 ? "#334155" : "#475569",
      life: 1.0 + Math.random() * 0.45,
      maxLife: 1.45
    });
  }

  function updateEffects(dt) {
    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "smoke") {
        p.r += 7 * dt;
      } else {
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y -= 24 * dt;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }
  }

  // --- Level Lifecycle ---
  function startLevel(index, keepTotalScore) {
    activeLevel = DATA.loadLevel(index);
    currentLevelIndex = activeLevel.index;
    const lvl = activeLevel;
    if (!keepTotalScore) {
      totalScore = 0;
      levelStartScore = 0;
      campaignRescues = 0;
      campaignCorrect = 0;
      campaignAttempts = 0;
      levelStartCampaignRescues = 0;
      levelStartCampaignCorrect = 0;
      levelStartCampaignAttempts = 0;
    } else {
      levelStartScore = totalScore;
      levelStartCampaignRescues = campaignRescues;
      levelStartCampaignCorrect = campaignCorrect;
      levelStartCampaignAttempts = campaignAttempts;
    }
    levelScore = 0;
    levelTime = 0;
    timeRemaining = lvl.timeRemaining;
    rescueTarget = lvl.rescueTarget;
    casualtyLimit = lvl.casualtyLimit;
    suppliesLeft = lvl.suppliesLeft;
    maxStability = lvl.casualtyLimit;
    stability = lvl.casualtyLimit;
    rescuedCount = 0;
    failedCount = 0;
    correctDispatches = 0;
    totalDispatchAttempts = 0;
    gameOverReason = "";
    shakeTimer = 0;
    particles = [];
    popups = [];
    emergencies = [];
    hoveredEmergencyId = null;

    pendingSpawns = lvl.emergencies;

    const typeOrder = ["fire", "medic", "heavy"];
    const teamSpecs = [];
    const counts = lvl.teamCounts || { fire: 1, medic: 1, heavy: 1 };
    for (const type of typeOrder) {
      const n = Math.max(0, counts[type] || 0);
      for (let i = 0; i < n; i++) {
        teamSpecs.push({
          type,
          callsign: n > 1 ? `${DATA.teamTypes[type].name} ${i + 1}` : DATA.teamTypes[type].name
        });
      }
    }

    const count = teamSpecs.length;
    teams = teamSpecs.map((t, i) => {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const offset = count > 1 ? 26 : 0;
      const spec = DATA.teamTypes[t.type];
      return {
        id: i + 1,
        callsign: t.callsign,
        type: t.type,
        spec,
        x: lvl.hq.x + Math.cos(angle) * offset,
        y: lvl.hq.y + Math.sin(angle) * offset,
        homeX: lvl.hq.x + Math.cos(angle) * offset,
        homeY: lvl.hq.y + Math.sin(angle) * offset,
        state: "idle",
        targetX: null,
        targetY: null,
        targetEmergencyId: null,
        angle: 0
      };
    });

    selectedTeamId = teams.length > 0 ? teams[0].id : null;
    selectedEmergencyId = null;
    powerMode = "lights";
    bridgeLowered = !isBlackoutLevel(); // Blackout starts with lights ON, bridge RAISED
    floodgateOpen = true;
    stateManager.setState("playing");
  }

  function restartLevel() {
    totalScore = levelStartScore;
    campaignRescues = levelStartCampaignRescues;
    campaignCorrect = levelStartCampaignCorrect;
    campaignAttempts = levelStartCampaignAttempts;
    startLevel(currentLevelIndex, true);
  }

  function resetAllGameData() {
    currentLevelIndex = 0;
    activeLevel = null;
    totalScore = 0;
    levelStartScore = 0;
    levelScore = 0;
    rescuedCount = 0;
    failedCount = 0;
    correctDispatches = 0;
    totalDispatchAttempts = 0;
    campaignRescues = 0;
    campaignCorrect = 0;
    campaignAttempts = 0;
    levelStartCampaignRescues = 0;
    levelStartCampaignCorrect = 0;
    levelStartCampaignAttempts = 0;
    gameOverReason = "";
    teams = [];
    pendingSpawns = [];
    emergencies = [];
    particles = [];
    popups = [];
    selectedTeamId = null;
    selectedEmergencyId = null;
    hoveredEmergencyId = null;
    bridgeLowered = true;
    floodgateOpen = true;
    powerMode = "lights";
  }

  const VEHICLE_SPEED = 220; // pixels per second

  function getSupplyCost(emergency) {
    if (!emergency) return 0;
    // Level 1 has no supply pressure; from Level 2 onward each dispatch costs severity
    if (!activeLevel || activeLevel.id < 2) return 0;
    return emergency.severity;
  }

  function dispatchTeamToEmergency(team, emergency) {
    if (!team || !emergency) return;
    const cost = getSupplyCost(emergency);
    suppliesLeft = Math.max(0, suppliesLeft - cost);
    team.targetEmergencyId = emergency.id;
    team.targetX = emergency.x;
    team.targetY = emergency.y;
    team.waypoints = buildWaypoints(team.x, team.y, emergency.x, emergency.y);
    team.state = dist(team.x, team.y, emergency.x, emergency.y) <= 18 ? "working" : "moving";
    AudioFX.dispatch();

    const nextIdle = teams.find((t) => t.id !== team.id && t.state === "idle");
    if (nextIdle) {
      selectedTeamId = nextIdle.id;
    }
  }

  function getRequiredTeams(emergency) {
    if (!emergency) return [];
    if (Array.isArray(emergency.requiredTeams) && emergency.requiredTeams.length > 0) {
      return emergency.requiredTeams;
    }
    return [emergency.meta.bestTeam];
  }

  function isEscalationLevel() {
    return Boolean(activeLevel && activeLevel.switches && activeLevel.switches.escalation);
  }

  function tryDispatchTypeToEmergency(type, emergency) {
    if (!emergency) return false;
    const reqTypes = getRequiredTeams(emergency);
    const spec = DATA.teamTypes[type];

    // Wrong team type: cost 50 score, count failed attempt, and show which team(s) are needed
    if (!reqTypes.includes(type)) {
      const neededLabel = reqTypes
        .map((rt) => (DATA.teamTypes[rt] ? DATA.teamTypes[rt].name.toUpperCase() : rt.toUpperCase()))
        .join(" + ");
      totalDispatchAttempts += 1;
      totalScore = Math.max(0, totalScore - 50);
      shakeTimer = 0.16;
      AudioFX.fail();
      addPopup(emergency.x, emergency.y - 24, `-50 • NEED ${neededLabel}`, "#f87171");
      return false;
    }

    // Never send two teams of the same type to one emergency
    const alreadyAssigned = teams.some(
      (t) => t.targetEmergencyId === emergency.id && t.type === type
    );
    if (alreadyAssigned) {
      AudioFX.click();
      addPopup(
        emergency.x,
        emergency.y - 24,
        `${spec ? spec.name : type} ALREADY SENT`,
        "#facc15"
      );
      return false;
    }

    // Require a free (idle) team of the matching type
    const freeUnit = teams.find((t) => t.type === type && t.state === "idle");
    if (!freeUnit) {
      AudioFX.click();
      addPopup(
        emergency.x,
        emergency.y - 24,
        `NO ${spec ? spec.name.toUpperCase() : type} FREE`,
        "#facc15"
      );
      return false;
    }

    // Require sufficient supplies (from Level 2 onward, cost equals severity)
    const cost = getSupplyCost(emergency);
    if (cost > suppliesLeft) {
      shakeTimer = 0.14;
      AudioFX.fail();
      addPopup(
        emergency.x,
        emergency.y - 24,
        `NEED ${cost} SUPPLY (${suppliesLeft} LEFT)`,
        "#f87171"
      );
      return false;
    }

    totalDispatchAttempts += 1;
    correctDispatches += 1;
    selectedTeamId = freeUnit.id;
    dispatchTeamToEmergency(freeUnit, emergency);

    // Clear selection only once all required teams have been assigned
    const allDispatched = reqTypes.every((rt) =>
      teams.some((t) => t.targetEmergencyId === emergency.id && t.type === rt)
    );
    if (allDispatched) {
      selectedEmergencyId = null;
    }
    return true;
  }

  function recallTeamToHQ(team) {
    if (!team) return;
    team.targetEmergencyId = null;
    team.targetX = team.homeX;
    team.targetY = team.homeY;
    team.waypoints = buildWaypoints(team.x, team.y, team.homeX, team.homeY);
    team.state = dist(team.x, team.y, team.homeX, team.homeY) > 6 ? "returning" : "idle";
    AudioFX.dispatch();
  }

  function moveTeamToPoint(team, x, y) {
    if (!team) return;
    team.targetEmergencyId = null;
    team.targetX = clamp(x, MAP_LEFT + 18, MAP_RIGHT - 18);
    team.targetY = clamp(y, MAP_TOP + 18, MAP_BOTTOM - 18);
    team.waypoints = buildWaypoints(team.x, team.y, team.targetX, team.targetY);
    team.state = "moving";
    AudioFX.dispatch();
  }

  function findNearestEmergency(px, py, maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const em of emergencies) {
      const d = dist(px, py, em.x, em.y);
      if (d <= bestDist) {
        bestDist = d;
        best = em;
      }
    }
    return best;
  }

  function refreshHoveredEmergency() {
    hoveredEmergencyId = null;
    if (stateManager.current !== "playing" || !pointer.inside) return;
    const nearest = findNearestEmergency(pointer.x, pointer.y, 28);
    if (nearest) {
      hoveredEmergencyId = nearest.id;
    }
  }

  function updateCursor() {
    if (!pointer.inside) {
      canvas.style.cursor = "default";
      return;
    }
    const overButton = activeButtons.some((b) => isPointInRect(pointer.x, pointer.y, b));
    if (overButton) {
      canvas.style.cursor = "pointer";
      return;
    }
    if (stateManager.current === "playing") {
      if (hoveredEmergencyId !== null) {
        canvas.style.cursor = "pointer";
        return;
      }
      if (teams.some((t) => dist(pointer.x, pointer.y, t.x, t.y) <= 18)) {
        canvas.style.cursor = "pointer";
        return;
      }
    }
    canvas.style.cursor = "default";
  }

  // --- Shared Battlefield Draw Helpers ---
  function drawBattlefield() {
    ctx.save();
    ctx.fillStyle = "#0a192f";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (shakeTimer > 0) {
      const mag = (shakeTimer / 0.28) * 5;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    drawMap();
    drawDispatchLines();
    drawSmokeParticles();
    drawTeams();
    drawEmergencies(); // Always on top of smoke & vehicles
    drawBurstParticlesAndPopups();
    drawGuidedHint();
    drawTopHUD(stateManager.current === "playing");
    drawCommandPanel(stateManager.current === "playing");
    ctx.restore();
  }

  function getGuidedHintText() {
    if (!activeLevel || !activeLevel.switches) {
      return null;
    }
    if (activeLevel.switches.blackout && activeLevel.switches.floodAlert) {
      const pTxt = powerMode === "lights" ? "LIGHTS" : "BRIDGE";
      const bTxt = bridgeLowered ? "OPEN" : "RAISED";
      const gTxt = floodgateOpen ? "OPEN" : "CLOSED";
      return `Power [E]: ${pTxt} • Bridge [Q]: ${bTxt} • Gate [W]: ${gTxt} • Sev1/2 rise after 12s!`;
    }
    if (activeLevel.switches.blackout) {
      return powerMode === "lights"
        ? "Power [E]: LIGHTS ON (Bridge RAISED) — click E to power bridge."
        : "Power [E]: BRIDGE ON (Lights OFF — click emergency to reveal info!).";
    }
    if (activeLevel.switches.floodAlert) {
      return floodgateOpen
        ? "Gate [W]: OPEN (lower roads 0.5× speed) • Bridge [Q]: " + (bridgeLowered ? "LOWERED" : "RAISED")
        : "Gate [W]: CLOSED (park flooded — faster timers nearby!) • Bridge [Q]: " + (bridgeLowered ? "LOWERED" : "RAISED");
    }
    if (activeLevel.switches.riverDivide) {
      return bridgeLowered
        ? "Bridge [Q]: LOWERED — short crossing. Click or press Q to raise."
        : "Bridge [Q]: RAISED — vehicles take the long north detour!";
    }
    if (!activeLevel.switches.guidedHints) {
      return null;
    }
    if (emergencies.length === 0) {
      return "Stand by — first emergency call incoming...";
    }

    const selEm =
      selectedEmergencyId !== null
        ? emergencies.find((e) => e.id === selectedEmergencyId)
        : null;
    const anyTeamEnRouteOrWorking = teams.some(
      (t) => t.state === "moving" || t.state === "working"
    );

    // Step 4: Two cases with different severities — compare severity & time
    if (emergencies.length >= 2) {
      const sevs = new Set(emergencies.map((e) => e.severity));
      if (sevs.size >= 2 && !selEm) {
        return "Compare severity & time — save the RED short-timer case first!";
      }
    }

    // Step 3: Team dispatched — watch arrival & work bar
    if (anyTeamEnRouteOrWorking && !selEm) {
      return "Watch arrival — countdown stops once the matching team works!";
    }

    // Step 2: Emergency selected — choose matching team
    if (selEm) {
      const req = DATA.teamTypes[selEm.meta.bestTeam];
      if (req) {
        return `Choose the matching team: press ${req.keyHint} for ${req.name}!`;
      }
    }

    // Step 1: Click the emergency
    return "Click the emergency site on the city map to inspect it.";
  }

  function drawGuidedHint() {
    if (stateManager.current !== "playing") return;
    const hint = getGuidedHintText();
    if (!hint) return;

    const centerX = (MAP_LEFT + MAP_RIGHT) / 2;
    const y = MAP_TOP + 8;
    ctx.save();
    ctx.font = "bold 12px Segoe UI, sans-serif";
    const tw = Math.min(MAP_RIGHT - MAP_LEFT - 24, ctx.measureText(hint).width + 32);
    ctx.fillStyle = "rgba(7, 19, 38, 0.92)";
    drawRoundedRect(centerX - tw / 2, y, tw, 26, 13);
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#e0f2fe";
    ctx.fillText(hint, centerX, y + 17, tw - 16);
    ctx.restore();
  }

  function drawMap() {
    const lvl = activeLevel || LEVELS[currentLevelIndex];

    // Grass / city base inside playable map area
    ctx.fillStyle = "#0e223d";
    ctx.fillRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);

    // Subtle city ground grid
    ctx.strokeStyle = "rgba(56, 189, 248, 0.05)";
    ctx.lineWidth = 1;
    for (let x = MAP_LEFT; x <= MAP_RIGHT; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, MAP_TOP);
      ctx.lineTo(x, MAP_BOTTOM);
      ctx.stroke();
    }
    for (let y = MAP_TOP; y <= MAP_BOTTOM; y += 32) {
      ctx.beginPath();
      ctx.moveTo(MAP_LEFT, y);
      ctx.lineTo(MAP_RIGHT, y);
      ctx.stroke();
    }

    // 1. Roads (textured asphalt)
    ctx.fillStyle = "#1c2838";
    for (const r of CITY.roadsV) {
      ctx.fillRect(r.x, MAP_TOP, r.w, MAP_BOTTOM - MAP_TOP);
    }
    for (const r of CITY.roadsH) {
      ctx.fillRect(MAP_LEFT, r.y, MAP_RIGHT - MAP_LEFT, r.h);
    }

    // Subtle deterministic asphalt grain texture (zero per-frame allocations/flicker)
    ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
    for (const r of CITY.roadsV) {
      for (let gy = MAP_TOP + 6; gy < MAP_BOTTOM; gy += 16) {
        const ox = ((gy * 7) % (r.w - 8)) + 4;
        ctx.fillRect(r.x + ox, gy, 2, 2);
      }
    }
    for (const r of CITY.roadsH) {
      for (let gx = MAP_LEFT + 6; gx < MAP_RIGHT; gx += 16) {
        const oy = ((gx * 5) % (r.h - 8)) + 4;
        ctx.fillRect(gx, r.y + oy, 2, 2);
      }
    }

    // Road curb highlights
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1;
    for (const r of CITY.roadsV) {
      ctx.beginPath();
      ctx.moveTo(r.x, MAP_TOP);
      ctx.lineTo(r.x, MAP_BOTTOM);
      ctx.moveTo(r.x + r.w, MAP_TOP);
      ctx.lineTo(r.x + r.w, MAP_BOTTOM);
      ctx.stroke();
    }
    for (const r of CITY.roadsH) {
      ctx.beginPath();
      ctx.moveTo(MAP_LEFT, r.y);
      ctx.lineTo(MAP_RIGHT, r.y);
      ctx.moveTo(MAP_LEFT, r.y + r.h);
      ctx.lineTo(MAP_RIGHT, r.y + r.h);
      ctx.stroke();
    }

    // Dashed yellow centerlines
    ctx.save();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    for (const r of CITY.roadsV) {
      ctx.beginPath();
      ctx.moveTo(r.x + r.w / 2, MAP_TOP);
      ctx.lineTo(r.x + r.w / 2, MAP_BOTTOM);
      ctx.stroke();
    }
    for (const r of CITY.roadsH) {
      ctx.beginPath();
      ctx.moveTo(MAP_LEFT, r.y + r.h / 2);
      ctx.lineTo(MAP_RIGHT, r.y + r.h / 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Intersection patches & subtle crosswalk stripes
    for (const rv of CITY.roadsV) {
      for (const rh of CITY.roadsH) {
        ctx.fillStyle = "#223044";
        ctx.fillRect(rv.x + 1, rh.y + 1, rv.w - 2, rh.h - 2);
        ctx.fillStyle = "rgba(226, 232, 240, 0.25)";
        for (let sx = rv.x + 4; sx < rv.x + rv.w - 4; sx += 6) {
          ctx.fillRect(sx, rh.y + 2, 3, 4);
          ctx.fillRect(sx, rh.y + rh.h - 6, 3, 4);
        }
      }
    }

    // 2. City Park (Oakwood Park)
    const park = CITY.park;
    ctx.fillStyle = "#164e36";
    drawRoundedRect(park.x, park.y, park.w, park.h, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(74, 222, 128, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Park walking paths
    ctx.strokeStyle = "#b8a88a";
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(park.x + 8, park.y + park.h / 2);
    ctx.lineTo(park.x + park.w - 8, park.y + park.h / 2);
    ctx.moveTo(park.x + park.w / 2, park.y + 8);
    ctx.lineTo(park.x + park.w / 2, park.y + park.h - 8);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Small park pond with animated water shimmer
    const pondX = park.x + 44;
    const pondY = park.y + 34;
    ctx.fillStyle = "#1d4ed8";
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.ellipse(pondX, pondY, 22, 14, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
    ctx.lineWidth = 1.2;
    const ripple = (levelTime * 1.4) % 1;
    ctx.beginPath();
    ctx.ellipse(pondX, pondY, 6 + ripple * 13, 3 + ripple * 8, -0.2, 0, Math.PI * 2);
    ctx.globalAlpha = (1 - ripple) * 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Park trees (top-down canopies)
    const trees = [
      [park.x + 18, park.y + 20, 8],
      [park.x + 138, park.y + 24, 10],
      [park.x + 116, park.y + 18, 7],
      [park.x + 26, park.y + 82, 9],
      [park.x + 56, park.y + 84, 7],
      [park.x + 130, park.y + 78, 10],
      [park.x + 104, park.y + 84, 6]
    ];
    for (const [tx, ty, tr] of trees) {
      ctx.fillStyle = "#15803d";
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.arc(tx - 2, ty - 2, tr * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "rgba(187, 247, 208, 0.8)";
    ctx.font = "bold 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(park.label, park.x + park.w / 2, park.y + park.h - 8);

    // 3. Building Blocks (top-down rooftops with lit windows)
    const lightsOn = hasMapLight();
    for (let bi = 0; bi < CITY.blocks.length; bi++) {
      const b = CITY.blocks[bi];
      // Sidewalk rim
      ctx.fillStyle = "#1e2e45";
      drawRoundedRect(b.x, b.y, b.w, b.h, 6);
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Inner building footprint
      const pad = 7;
      const bw = b.w - pad * 2;
      const bh = b.h - pad * 2;
      ctx.fillStyle = "#132946";
      drawRoundedRect(b.x + pad, b.y + pad, bw, bh, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.18)";
      ctx.stroke();

      // Subtle rooftop sub-sections & lit windows
      const subRects =
        bw > 70
          ? [
              { x: b.x + pad + 4, y: b.y + pad + 5, w: (bw - 10) / 2, h: bh - 10 },
              { x: b.x + pad + (bw - 10) / 2 + 6, y: b.y + pad + 5, w: (bw - 10) / 2, h: bh - 10 }
            ]
          : [{ x: b.x + pad + 5, y: b.y + pad + 6, w: bw - 10, h: bh - 12 }];

      for (let si = 0; si < subRects.length; si++) {
        const sr = subRects[si];
        ctx.fillStyle = "#183358";
        ctx.fillRect(sr.x, sr.y, sr.w, sr.h);

        // Deterministic lit windows grid (dims automatically during blackout)
        for (let wy = sr.y + 6; wy < sr.y + sr.h - 8; wy += 12) {
          for (let wx = sr.x + 6; wx < sr.x + sr.w - 8; wx += 11) {
            const hash = (bi * 17 + si * 31 + wx * 3 + wy * 7) % 10;
            if (!lightsOn) {
              ctx.fillStyle = "rgba(30, 41, 59, 0.65)";
            } else if (hash < 4) {
              ctx.fillStyle = "rgba(253, 224, 71, 0.42)"; // warm lit window
            } else if (hash < 6) {
              ctx.fillStyle = "rgba(125, 211, 252, 0.28)"; // cool office light
            } else {
              ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
            }
            ctx.fillRect(wx, wy, 5, 5);
          }
        }
      }
    }

    // 4. Eight fixed emergency site markers (always subtly visible)
    for (const site of SITES) {
      const isActive = emergencies.some((e) => e.siteId === site.id);
      ctx.save();
      ctx.beginPath();
      ctx.arc(site.x, site.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? "rgba(255,255,255,0.03)" : "rgba(15, 23, 42, 0.65)";
      ctx.fill();
      ctx.strokeStyle = isActive ? "rgba(255,255,255,0.05)" : "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!isActive) {
        ctx.fillStyle = "rgba(203, 213, 225, 0.55)";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`S${site.id}`, site.x, site.y + 3);
      }
      ctx.restore();
    }

    // 5. River Divide: river, long north detour road & central bridge
    if (isRiverLevel()) {
      // Long detour road around the northern end of the river
      ctx.save();
      ctx.fillStyle = "#223044";
      ctx.fillRect(324, DETOUR_Y - 14, 176, 28);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
      ctx.lineWidth = 1;
      ctx.strokeRect(324, DETOUR_Y - 14, 176, 28);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.5)";
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(328, DETOUR_Y);
      ctx.lineTo(496, DETOUR_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("LONG DETOUR ROAD", RIVER_CENTER_X, DETOUR_Y - 19);

      // River channel (stops at RIVER_TOP so detour wraps around the end)
      ctx.fillStyle = "#0b3b66";
      ctx.fillRect(RIVER_X, RIVER_TOP, RIVER_W, MAP_BOTTOM - RIVER_TOP);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(RIVER_X, RIVER_TOP, RIVER_W, MAP_BOTTOM - RIVER_TOP);

      // Subtle animated water streaks
      ctx.strokeStyle = "rgba(125, 211, 252, 0.25)";
      ctx.lineWidth = 1.5;
      const waveOff = (levelTime * 22) % 34;
      for (let wy = RIVER_TOP + waveOff; wy < MAP_BOTTOM - 8; wy += 34) {
        ctx.beginPath();
        ctx.moveTo(RIVER_X + 10, wy);
        ctx.lineTo(RIVER_X + 10, wy + 12);
        ctx.moveTo(RIVER_X + 28, wy + 8);
        ctx.lineTo(RIVER_X + 28, wy + 20);
        ctx.stroke();
      }

      // Central Bridge (lowered = short road crossing, raised = gate open/blocked)
      const bx = RIVER_X - 8;
      const bw = RIVER_W + 16;
      if (bridgeLowered) {
        ctx.fillStyle = "#2b3b52";
        drawRoundedRect(bx, BRIDGE_Y, bw, BRIDGE_H, 4);
        ctx.fill();
        ctx.strokeStyle = "#4ade80";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(bx + 4, BRIDGE_CENTER_Y);
        ctx.lineTo(bx + bw - 4, BRIDGE_CENTER_Y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Raised warning bars
        ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
        ctx.fillRect(bx, BRIDGE_Y, bw, BRIDGE_H);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(bx, BRIDGE_Y + 4, 8, BRIDGE_H - 8);
        ctx.fillRect(bx + bw - 8, BRIDGE_Y + 4, 8, BRIDGE_H - 8);
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx + 8, BRIDGE_Y + 6);
        ctx.lineTo(bx + 22, BRIDGE_Y + 18);
        ctx.moveTo(bx + bw - 8, BRIDGE_Y + 6);
        ctx.lineTo(bx + bw - 22, BRIDGE_Y + 18);
        ctx.stroke();
      }
      ctx.fillStyle = bridgeLowered ? "#4ade80" : "#facc15";
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        bridgeLowered ? "BRIDGE OPEN" : "BRIDGE RAISED",
        RIVER_CENTER_X,
        BRIDGE_Y + BRIDGE_H + 12
      );
      // Optional Flood Alert overlays
      if (isFloodLevel()) {
        if (floodgateOpen) {
          // Open floodgate: floods the lower roads (half speed)
          ctx.fillStyle = "rgba(14, 116, 144, 0.34)";
          ctx.fillRect(MAP_LEFT, LOWER_FLOOD_Y, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - LOWER_FLOOD_Y);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.5)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(MAP_LEFT, LOWER_FLOOD_Y);
          ctx.lineTo(MAP_RIGHT, LOWER_FLOOD_Y);
          ctx.stroke();
          ctx.fillStyle = "#bae6fd";
          ctx.font = "bold 10px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("FLOODED LOWER ROADS (0.5× SPEED)", 290, LOWER_FLOOD_Y + 14);
        } else {
          // Closed floodgate: floods the park (speeds up nearby countdowns)
          const p = CITY.park;
          ctx.fillStyle = "rgba(14, 116, 144, 0.55)";
          drawRoundedRect(p.x, p.y, p.w, p.h, 8);
          ctx.fill();
          ctx.strokeStyle = "#f97316";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = "#ffedd5";
          ctx.font = "bold 10px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("PARK FLOODED!", p.x + p.w / 2, p.y + p.h / 2 - 4);
          ctx.fillText("NEARBY TIMERS 1.6×", p.x + p.w / 2, p.y + p.h / 2 + 10);
        }
      }

      ctx.restore();
    }

    // 6. Headquarters Compound (clearly labelled at bottom left)
    const hq = (activeLevel && activeLevel.hq) || DATA.hq;
    const padX = 28;
    const padY = 404;
    const padW = 148;
    const padH = 108;

    ctx.save();
    ctx.fillStyle = "#0b2545";
    drawRoundedRect(padX, padY, padW, padH, 8);
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Helipad / dispatch circle
    ctx.beginPath();
    ctx.arc(hq.x, hq.y, 28, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.fill();
    ctx.strokeStyle = "rgba(125, 211, 252, 0.7)";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(125, 211, 252, 0.45)";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("H", hq.x, hq.y + 7);

    // Label banner
    ctx.fillStyle = "#0284c7";
    drawRoundedRect(padX + 12, padY + padH - 22, padW - 24, 16, 4);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.fillText("HEADQUARTERS", padX + padW / 2, padY + padH - 10);
    ctx.restore();

    // Blackout dim overlay when lights are unpowered
    if (isBlackoutLevel() && !hasMapLight()) {
      ctx.save();
      ctx.fillStyle = "rgba(2, 6, 23, 0.56)";
      ctx.fillRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);
      ctx.restore();
    }

    // Outer map border
    ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);
  }

  function drawDispatchLines() {
    for (const team of teams) {
      if ((team.state === "moving" || team.state === "returning") && team.targetX !== null) {
        const pts =
          team.waypoints && team.waypoints.length > 0
            ? team.waypoints
            : [{ x: team.targetX, y: team.targetY }];
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(team.x, team.y);
        for (const wp of pts) {
          ctx.lineTo(wp.x, wp.y);
        }
        ctx.strokeStyle = team.state === "returning" ? "#94a3b8" : team.spec.color;
        ctx.globalAlpha = team.state === "returning" ? 0.45 : 0.85;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    const sel = teams.find((t) => t.id === selectedTeamId);
    if (sel && hoveredEmergencyId !== null && stateManager.current === "playing") {
      const em = emergencies.find((e) => e.id === hoveredEmergencyId);
      if (em) {
        const d = dist(sel.x, sel.y, em.x, em.y);
        const eta = (d / sel.spec.speed).toFixed(1);
        const mult = sel.spec.bonusTypes[em.type] || 1.0;
        const isMatch = mult > 1.5;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sel.x, sel.y);
        ctx.lineTo(em.x, em.y);
        ctx.strokeStyle = isMatch ? "#4ade80" : "#94a3b8";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        const mx = (sel.x + em.x) / 2;
        const my = (sel.y + em.y) / 2 - 10;
        const label = isMatch ? `ETA ${eta}s • ${mult.toFixed(1)}x MATCH` : `ETA ${eta}s`;
        ctx.font = "bold 11px Segoe UI, sans-serif";
        const tw = ctx.measureText(label).width + 14;
        ctx.fillStyle = "rgba(8, 17, 36, 0.9)";
        drawRoundedRect(mx - tw / 2, my - 11, tw, 20, 5);
        ctx.fill();
        ctx.strokeStyle = isMatch ? "#4ade80" : "#475569";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = isMatch ? "#4ade80" : "#e2e8f0";
        ctx.textAlign = "center";
        ctx.fillText(label, mx, my + 3);
        ctx.restore();
      }
    }
  }

  const SEVERITY_COLORS = {
    1: "#facc15", // yellow
    2: "#f97316", // orange
    3: "#ef4444"  // red
  };

  function getSeverityColor(severity) {
    return SEVERITY_COLORS[severity] || "#facc15";
  }

  function drawEmergencyIcon(type, cx, cy, size, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;

    if (type === "fire") {
      // Flame icon
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(size * 0.9, -size * 0.1, size * 0.65, size * 0.6);
      ctx.quadraticCurveTo(0, size * 1.15, -size * 0.65, size * 0.6);
      ctx.quadraticCurveTo(-size * 0.9, -size * 0.1, 0, -size);
      ctx.closePath();
      ctx.fill();
    } else if (type === "medical") {
      // Medical cross icon
      const thick = size * 0.56;
      const len = size * 1.75;
      drawRoundedRect(-thick / 2, -len / 2, thick, len, 2);
      ctx.fill();
      drawRoundedRect(-len / 2, -thick / 2, len, thick, 2);
      ctx.fill();
    } else {
      // Trapped person icon (collapse / hazmat rescue)
      ctx.beginPath();
      ctx.arc(0, -size * 0.52, size * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, size * 0.28);
      ctx.lineCap = "round";
      // Torso
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.12);
      ctx.lineTo(0, size * 0.58);
      ctx.stroke();
      // Raised arms (calling for rescue)
      ctx.beginPath();
      ctx.moveTo(-size * 0.65, -size * 0.28);
      ctx.lineTo(0, size * 0.08);
      ctx.lineTo(size * 0.65, -size * 0.28);
      ctx.stroke();
      // Legs
      ctx.beginPath();
      ctx.moveTo(-size * 0.42, size * 0.95);
      ctx.lineTo(0, size * 0.54);
      ctx.lineTo(size * 0.42, size * 0.95);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawEmergencies() {
    for (const em of emergencies) {
      const isHovered = em.id === hoveredEmergencyId;
      const isSelected = em.id === selectedEmergencyId;
      const revealInfo = hasMapLight() || isSelected;
      const sevColor = revealInfo ? getSeverityColor(em.severity) : "#64748b";
      const pulseR = 20 + Math.sin(em.pulse) * 3.5 + (revealInfo && em.severity >= 3 ? 3 : 0);

      // Short spawn alert pulse ring
      if (em.alertTimer > 0) {
        const prog = 1 - em.alertTimer / em.alertDuration;
        ctx.save();
        ctx.beginPath();
        ctx.arc(em.x, em.y, 18 + prog * 34, 0, Math.PI * 2);
        ctx.strokeStyle = sevColor;
        ctx.globalAlpha = Math.max(0, 1 - prog) * 0.85;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();
      }

      if (isSelected) {
        ctx.save();
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(em.x, em.y, 28, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      const workers = teams.filter(
        (t) => t.state === "working" && t.targetEmergencyId === em.id
      );
      const hasCorrectTeam = workers.some((w) => w.type === em.meta.bestTeam);
      em.stabilized = hasCorrectTeam;

      // Countdown ring & seconds ring (around the emergency beacon)
      const timeRatio = clamp(em.timeLeft / em.duration, 0, 1);
      const ringR = 22;
      ctx.save();
      ctx.beginPath();
      ctx.arc(em.x, em.y, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.lineWidth = 4;
      ctx.stroke();

      if (timeRatio > 0) {
        ctx.beginPath();
        ctx.arc(
          em.x,
          em.y,
          ringR,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * timeRatio
        );
        ctx.strokeStyle = hasCorrectTeam
          ? "#4ade80"
          : timeRatio > 0.35
          ? sevColor
          : "#ef4444";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(em.x, em.y, isSelected || isHovered ? 18 : 16, 0, Math.PI * 2);
      ctx.fillStyle = "#0e2240";
      ctx.fill();
      ctx.lineWidth = isSelected || isHovered ? 3 : 2;
      ctx.strokeStyle = isSelected ? "#ffffff" : hasCorrectTeam ? "#4ade80" : sevColor;
      ctx.stroke();

      // Type icon colored by severity (1 yellow, 2 orange, 3 red)
      drawEmergencyIcon(em.type, em.x, em.y, 8, sevColor);

      if (isSelected) {
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("1:FIRE 2:MED 3:RESCUE", em.x, em.y - 31);
      } else if (revealInfo && em.severity >= 3 && !hasCorrectTeam) {
        ctx.fillStyle = "#ef4444";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CRITICAL", em.x, em.y - 29);
      }

      // Seconds number pill below the ring (hidden in blackout until clicked)
      if (revealInfo) {
        const secs = Math.max(0, Math.ceil(em.timeLeft));
        const secText = `${secs}s`;
        ctx.font = "bold 11px Segoe UI, sans-serif";
        const pillW = 34;
        const pillH = 16;
        ctx.fillStyle = "rgba(7, 19, 38, 0.92)";
        drawRoundedRect(em.x - pillW / 2, em.y + 24, pillW, pillH, 4);
        ctx.fill();
        ctx.strokeStyle = hasCorrectTeam ? "#4ade80" : secs <= 5 ? "#ef4444" : sevColor;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = hasCorrectTeam ? "#4ade80" : secs <= 5 ? "#f87171" : "#f8fafc";
        ctx.textAlign = "center";
        ctx.fillText(secText, em.x, em.y + 36);
      } else {
        ctx.font = "bold 10px Segoe UI, sans-serif";
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        drawRoundedRect(em.x - 16, em.y + 24, 32, 15, 4);
        ctx.fill();
        ctx.fillStyle = "#94a3b8";
        ctx.textAlign = "center";
        ctx.fillText("?s", em.x, em.y + 35);
      }

      // Rescue progress bar underneath while working or progressed
      const progRatio = clamp(em.progress / em.work, 0, 1);
      if (hasCorrectTeam || progRatio > 0) {
        const barW = 46;
        const barX = em.x - barW / 2;
        ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
        ctx.fillRect(barX, em.y + 42, barW, 6);
        ctx.fillStyle = "#4ade80";
        ctx.fillRect(barX, em.y + 42, barW * progRatio, 6);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.lineWidth = 0.8;
        ctx.strokeRect(barX, em.y + 42, barW, 6);
      }
      ctx.restore();
    }
  }

  function drawTeams() {
    const flashOn = Math.floor(levelTime * 8) % 2 === 0;
    for (const team of teams) {
      const isSelected = team.id === selectedTeamId;
      ctx.save();
      ctx.translate(team.x, team.y);

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      // Soft glow
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fillStyle = team.spec.glow;
      ctx.fill();

      // Rotate vehicle along direction of travel
      ctx.rotate(team.angle);

      // Tires
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-7, -8, 5, 3);
      ctx.fillRect(3, -8, 5, 3);
      ctx.fillRect(-7, 5, 5, 3);
      ctx.fillRect(3, 5, 5, 3);

      // Vehicle chassis
      ctx.fillStyle = team.spec.color;
      drawRoundedRect(-10, -6.5, 20, 13, 3.5);
      ctx.fill();
      ctx.strokeStyle = "#081124";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Windshield
      ctx.fillStyle = "#0e2240";
      ctx.fillRect(3, -4.5, 4, 9);

      // Headlights
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(8.5, -4.5, 2, 2.5);
      ctx.fillRect(8.5, 2, 2, 2.5);

      // Flashing dual roof strobe lights while travelling or working
      if (team.state === "moving" || team.state === "working") {
        const primaryLight = flashOn ? "#ef4444" : team.type === "medic" ? "#ffffff" : "#38bdf8";
        const secondaryLight = flashOn ? (team.type === "medic" ? "#ffffff" : "#38bdf8") : "#ef4444";

        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = primaryLight;
        ctx.beginPath();
        ctx.arc(-2, -3.5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = secondaryLight;
        ctx.beginPath();
        ctx.arc(-2, 3.5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = primaryLight;
        ctx.beginPath();
        ctx.arc(-2, -3, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = secondaryLight;
        ctx.beginPath();
        ctx.arc(-2, 3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawSmokeParticles() {
    for (const p of particles) {
      if (p.kind !== "smoke") continue;
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1) * 0.48;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBurstParticlesAndPopups() {
    for (const p of particles) {
      if (p.kind === "smoke") continue;
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of popups) {
      const alpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 11.5px Segoe UI, sans-serif";
      const tw = ctx.measureText(pop.text).width + 14;
      const px = clamp(pop.x, MAP_LEFT + tw / 2 + 4, MAP_RIGHT - tw / 2 - 4);
      const py = pop.y;

      ctx.fillStyle = "rgba(7, 19, 38, 0.9)";
      drawRoundedRect(px - tw / 2, py - 12, tw, 18, 5);
      ctx.fill();
      ctx.strokeStyle = pop.color;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, px, py + 1);
      ctx.restore();
    }
  }

  function drawTopHUD(interactive) {
    const lvl = activeLevel || LEVELS[currentLevelIndex];
    ctx.fillStyle = "#071326";
    ctx.fillRect(0, 0, WIDTH, HUD_H);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HUD_H);
    ctx.lineTo(WIDTH, HUD_H);
    ctx.stroke();

    // Helper for crisp non-overlapping metric columns
    function drawMetric(x, w, label, value, valueColor, highlightDanger) {
      if (highlightDanger) {
        ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
        drawRoundedRect(x - 4, 6, w + 4, HUD_H - 12, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(239, 68, 68, 0.55)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.textAlign = "left";
      ctx.fillStyle = highlightDanger ? "#f87171" : "#94a3b8";
      ctx.font = "bold 9.5px Segoe UI, sans-serif";
      ctx.fillText(label, x, 19, w);

      ctx.fillStyle = valueColor;
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.fillText(value, x, 38, w);
    }

    // 1. Level out of 5 & level name
    ctx.textAlign = "left";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.fillText(`LEVEL ${lvl.id} / 5`, 12, 19, 142);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText(lvl.name, 12, 38, 144);

    // Subtle divider
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.beginPath();
    ctx.moveTo(164, 10);
    ctx.lineTo(164, HUD_H - 10);
    ctx.stroke();

    // 2. Metrics (non-overlapping fixed columns)
    drawMetric(174, 62, "SCORE", `${totalScore}`, "#38bdf8", false);
    drawMetric(
      244,
      54,
      "TIME",
      `${Math.ceil(timeRemaining)}s`,
      timeRemaining <= 15 ? "#f87171" : "#f8fafc",
      false
    );
    drawMetric(306, 68, "RESCUES", `${rescuedCount}/${rescueTarget}`, "#4ade80", false);

    // Turn casualties red when only one more would lose the level
    const oneCasualtyLeft = failedCount >= casualtyLimit - 1;
    drawMetric(
      384,
      86,
      "CASUALTIES",
      `${failedCount}/${casualtyLimit}`,
      oneCasualtyLeft ? "#ef4444" : "#f8fafc",
      oneCasualtyLeft
    );

    drawMetric(482, 72, "SUPPLIES", `${suppliesLeft}`, "#7dd3fc", false);
    drawMetric(564, 78, "ACCURACY", `${getAccuracyPercent()}%`, "#e2e8f0", false);

    // Divider before buttons
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.beginPath();
    ctx.moveTo(652, 10);
    ctx.lineTo(652, HUD_H - 10);
    ctx.stroke();

    // 3. Action buttons
    drawButton({
      id: "pauseBtn",
      x: 664,
      y: 12,
      w: 66,
      h: 28,
      label: stateManager.current === "paused" ? "RESUME" : "PAUSE",
      fontSize: 10.5,
      radius: 5,
      disabled: !interactive,
      onClick: () => stateManager.setState("paused")
    });
    drawButton({
      id: "muteBtn",
      x: 738,
      y: 12,
      w: 66,
      h: 28,
      label: AudioFX.muted ? "SFX: OFF" : "SFX: ON",
      variant: AudioFX.muted ? "danger" : "secondary",
      fontSize: 10,
      radius: 5,
      disabled: !interactive,
      onClick: () => {
        AudioFX.muted = !AudioFX.muted;
      }
    });
    drawButton({
      id: "restartBtn",
      x: 812,
      y: 12,
      w: 70,
      h: 28,
      label: "RESTART",
      fontSize: 10.5,
      radius: 5,
      disabled: !interactive,
      onClick: () => restartLevel()
    });
    drawButton({
      id: "menuBtn",
      x: 890,
      y: 12,
      w: 58,
      h: 28,
      label: "MENU",
      fontSize: 10.5,
      radius: 5,
      disabled: !interactive,
      onClick: () => stateManager.setState("menu")
    });
  }

  function drawTeamIcon(type, cx, cy, size, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    if (type === "fire") {
      // Stylized flame icon
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(size * 0.9, -size * 0.1, size * 0.65, size * 0.6);
      ctx.quadraticCurveTo(0, size * 1.15, -size * 0.65, size * 0.6);
      ctx.quadraticCurveTo(-size * 0.9, -size * 0.1, 0, -size);
      ctx.closePath();
      ctx.fill();
    } else if (type === "medic") {
      // Medical cross icon
      const thick = size * 0.56;
      const len = size * 1.7;
      drawRoundedRect(-thick / 2, -len / 2, thick, len, 2);
      ctx.fill();
      drawRoundedRect(-len / 2, -thick / 2, len, thick, 2);
      ctx.fill();
    } else {
      // Rescue shield icon
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.85, -size * 0.55);
      ctx.lineTo(size * 0.72, size * 0.35);
      ctx.quadraticCurveTo(0, size * 1.05, 0, size * 1.05);
      ctx.quadraticCurveTo(0, size * 1.05, -size * 0.72, size * 0.35);
      ctx.lineTo(-size * 0.85, -size * 0.55);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCommandPanel(interactive) {
    // Reserved right-side command panel background
    ctx.fillStyle = "#071326";
    ctx.fillRect(PANEL_X, HUD_H, PANEL_W, HEIGHT - HUD_H);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PANEL_X, HUD_H);
    ctx.lineTo(PANEL_X, HEIGHT);
    ctx.stroke();

    const innerX = PANEL_X + 12;
    const innerW = PANEL_W - 24;

    ctx.textAlign = "left";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.fillText("COMMAND PANEL", innerX, HUD_H + 22);

    ctx.fillStyle = "#64748b";
    ctx.font = "10px Segoe UI, sans-serif";
    ctx.fillText("TEAM TYPES (AVAILABLE / TOTAL)", innerX, HUD_H + 38);

    // One card per team type: Fire (1), Medical (2), Rescue (3)
    const typeList = ["fire", "medic", "heavy"];
    const selTeam = teams.find((t) => t.id === selectedTeamId);
    let curY = HUD_H + 48;

    typeList.forEach((type) => {
      const spec = DATA.teamTypes[type];
      const matching = teams.filter((t) => t.type === type);
      const total = matching.length;
      const availableUnits = matching.filter((t) => t.state === "idle");
      const available = availableUnits.length;
      const isUnavailable = available === 0;
      const isSelected = !isUnavailable && selTeam && selTeam.type === type;
      const h = 64;
      const hovered =
        interactive &&
        !isUnavailable &&
        pointer.inside &&
        isPointInRect(pointer.x, pointer.y, { x: innerX, y: curY, w: innerW, h });

      // Card background & border (greyed out when unavailable)
      if (isUnavailable) {
        ctx.fillStyle = "#0f172a";
      } else if (isSelected) {
        ctx.fillStyle = "#16325c";
      } else if (hovered) {
        ctx.fillStyle = "#13294d";
      } else {
        ctx.fillStyle = "#0e203d";
      }
      drawRoundedRect(innerX, curY, innerW, h, 8);
      ctx.fill();

      ctx.lineWidth = isSelected ? 2 : hovered ? 1.5 : 1;
      ctx.strokeStyle = isUnavailable
        ? "rgba(100, 116, 139, 0.35)"
        : isSelected
        ? "#ffffff"
        : hovered
        ? "#7dd3fc"
        : "rgba(56, 189, 248, 0.28)";
      ctx.stroke();

      // Left key badge (1 / 2 / 3)
      ctx.fillStyle = isUnavailable ? "#334155" : spec.color;
      drawRoundedRect(innerX + 10, curY + 16, 26, 32, 6);
      ctx.fill();
      ctx.fillStyle = isUnavailable
        ? "#64748b"
        : type === "medic"
        ? "#0f172a"
        : "#ffffff";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(spec.keyHint, innerX + 23, curY + 37);

      // Type icon badge
      const iconBg = isUnavailable ? "#1e293b" : "rgba(15, 23, 42, 0.8)";
      ctx.fillStyle = iconBg;
      ctx.beginPath();
      ctx.arc(innerX + 57, curY + 32, 15, 0, Math.PI * 2);
      ctx.fill();
      drawTeamIcon(type, innerX + 57, curY + 32, 8, isUnavailable ? "#475569" : spec.color);

      // Name & available/total count
      ctx.textAlign = "left";
      ctx.fillStyle = isUnavailable ? "#64748b" : "#f8fafc";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.fillText(spec.name, innerX + 80, curY + 24);

      ctx.fillStyle = isUnavailable ? "#475569" : "#4ade80";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText(`${available} / ${total} AVAILABLE`, innerX + 80, curY + 44);

      if (isUnavailable) {
        ctx.fillStyle = "#475569";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.fillText("BUSY", innerX + innerW - 36, curY + 18);
      }

      if (interactive && !isUnavailable) {
        activeButtons.push({
          id: `type-card-${type}`,
          x: innerX,
          y: curY,
          w: innerW,
          h,
          onClick: () => {
            const em =
              selectedEmergencyId !== null
                ? emergencies.find((e) => e.id === selectedEmergencyId)
                : null;
            if (em) {
              tryDispatchTypeToEmergency(type, em);
            } else if (availableUnits[0]) {
              selectedTeamId = availableUnits[0].id;
            }
          }
        });
      }

      curY += h + 8;
    });

    // Selected emergency information card
    const boxY = Math.max(curY + 8, 322);
    const boxH = 166;
    ctx.fillStyle = "#0b1c36";
    drawRoundedRect(innerX, boxY, innerW, boxH, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const selEm =
      selectedEmergencyId !== null
        ? emergencies.find((e) => e.id === selectedEmergencyId)
        : null;

    ctx.textAlign = "left";
    if (selEm) {
      const sevColor = getSeverityColor(selEm.severity);
      const reqTypes = getRequiredTeams(selEm);
      const reqLabel = reqTypes
        .map((rt) => {
          const tt = DATA.teamTypes[rt];
          return tt ? `${tt.short}[${tt.keyHint}]` : rt;
        })
        .join("+");
      const reqPrimaryColor =
        reqTypes.length === 1 && DATA.teamTypes[reqTypes[0]]
          ? DATA.teamTypes[reqTypes[0]].color
          : "#facc15";
      const secsLabel = selEm.stabilized
        ? `${Math.max(0, Math.ceil(selEm.timeLeft))}s (HOLD)`
        : `${Math.max(0, Math.ceil(selEm.timeLeft))}s`;

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText(selEm.meta.label.toUpperCase(), innerX + 10, boxY + 18);

      const supplyCost = getSupplyCost(selEm);
      const supplyText =
        supplyCost === 0
          ? "Free (L1)"
          : reqTypes.length > 1
          ? `${supplyCost}/team (×${reqTypes.length})`
          : `${supplyCost} Supply`;
      const supplyColor = supplyCost > suppliesLeft ? "#f87171" : "#7dd3fc";

      const rows = [
        { k: "Site:", v: selEm.siteName || `S${selEm.siteId}`, c: "#cbd5e1" },
        { k: "Severity:", v: `Level ${selEm.severity}`, c: sevColor },
        { k: "Seconds Left:", v: secsLabel, c: selEm.stabilized ? "#4ade80" : selEm.timeLeft <= 6 ? "#f87171" : "#f8fafc" },
        { k: "Teams Req.:", v: reqLabel, c: reqPrimaryColor },
        { k: "Supply Cost:", v: supplyText, c: supplyColor }
      ];
      rows.forEach((row, i) => {
        const ry = boxY + 37 + i * 17;
        ctx.textAlign = "left";
        ctx.fillStyle = "#94a3b8";
        ctx.font = "10px Segoe UI, sans-serif";
        ctx.fillText(row.k, innerX + 10, ry);
        ctx.textAlign = "right";
        ctx.fillStyle = row.c;
        ctx.font = "bold 10px Segoe UI, sans-serif";
        ctx.fillText(row.v, innerX + innerW - 10, ry);
      });
      ctx.textAlign = "left";

      const quickBtns = [
        { type: "fire", label: "1:FIRE" },
        { type: "medic", label: "2:MED" },
        { type: "heavy", label: "3:RES" }
      ];
      quickBtns.forEach((qb, i) => {
        const bw = 56;
        const bx = innerX + 10 + i * 62;
        const avail = teams.filter((t) => t.type === qb.type && t.state === "idle");
        drawButton({
          id: `dispatch-${qb.type}`,
          x: bx,
          y: boxY + 122,
          w: bw,
          h: 32,
          label: qb.label,
          variant: selEm.meta.bestTeam === qb.type ? "primary" : "secondary",
          fontSize: 10,
          radius: 5,
          disabled: !interactive || avail.length === 0,
          onClick: () => {
            tryDispatchTypeToEmergency(qb.type, selEm);
          }
        });
      });
    } else {
      ctx.fillStyle = "#7dd3fc";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText("EMERGENCY INFO", innerX + 10, boxY + 26);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Segoe UI, sans-serif";
      ctx.fillText("Click an emergency site", innerX + 10, boxY + 52);
      ctx.fillText("to view details & dispatch:", innerX + 10, boxY + 70);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText("1 Fire  •  2 Med  •  3 Rescue", innerX + 10, boxY + 102);
      ctx.fillStyle = "#64748b";
      ctx.font = "10px Segoe UI, sans-serif";
      ctx.fillText("Click empty map to deselect", innerX + 10, boxY + 132);
    }

    // Optional Power [E], Bridge [Q] & Floodgate [W] switches
    if (isBlackoutLevel() && isFloodLevel()) {
      drawButton({
        id: "powerSwitchBtn",
        x: innerX,
        y: HEIGHT - 120,
        w: innerW,
        h: 22,
        label: powerMode === "lights" ? "POWER [E]: LIGHTS ON" : "POWER [E]: BRIDGE ON",
        variant: powerMode === "lights" ? "primary" : "secondary",
        fontSize: 9.5,
        radius: 4,
        disabled: !interactive,
        onClick: () => togglePowerMode()
      });
      drawButton({
        id: "bridgeSwitchBtn",
        x: innerX,
        y: HEIGHT - 95,
        w: innerW,
        h: 22,
        label:
          powerMode !== "bridge"
            ? "BRIDGE [Q]: NO POWER"
            : bridgeLowered
            ? "BRIDGE [Q]: LOWERED"
            : "BRIDGE [Q]: RAISED",
        variant: powerMode !== "bridge" ? "danger" : bridgeLowered ? "primary" : "danger",
        fontSize: 9.5,
        radius: 4,
        disabled: !interactive,
        onClick: () => toggleBridge()
      });
      drawButton({
        id: "floodgateSwitchBtn",
        x: innerX,
        y: HEIGHT - 70,
        w: innerW,
        h: 22,
        label: floodgateOpen ? "GATE [W]: OPEN" : "GATE [W]: CLOSED",
        variant: floodgateOpen ? "secondary" : "danger",
        fontSize: 9.5,
        radius: 4,
        disabled: !interactive,
        onClick: () => toggleFloodgate()
      });
    } else if (isBlackoutLevel()) {
      drawButton({
        id: "powerSwitchBtn",
        x: innerX,
        y: HEIGHT - 102,
        w: innerW,
        h: 25,
        label: powerMode === "lights" ? "POWER [E]: LIGHTS ON" : "POWER [E]: BRIDGE ON",
        variant: powerMode === "lights" ? "primary" : "secondary",
        fontSize: 10,
        radius: 5,
        disabled: !interactive,
        onClick: () => togglePowerMode()
      });
      drawButton({
        id: "bridgeSwitchBtn",
        x: innerX,
        y: HEIGHT - 73,
        w: innerW,
        h: 25,
        label:
          powerMode !== "bridge"
            ? "BRIDGE [Q]: NO POWER"
            : bridgeLowered
            ? "BRIDGE [Q]: LOWERED"
            : "BRIDGE [Q]: RAISED",
        variant: powerMode !== "bridge" ? "danger" : bridgeLowered ? "primary" : "danger",
        fontSize: 10,
        radius: 5,
        disabled: !interactive,
        onClick: () => toggleBridge()
      });
    } else if (isFloodLevel()) {
      drawButton({
        id: "bridgeSwitchBtn",
        x: innerX,
        y: HEIGHT - 102,
        w: innerW,
        h: 25,
        label: bridgeLowered ? "BRIDGE [Q]: LOWERED" : "BRIDGE [Q]: RAISED",
        variant: bridgeLowered ? "primary" : "danger",
        fontSize: 10,
        radius: 5,
        disabled: !interactive,
        onClick: () => toggleBridge()
      });
      drawButton({
        id: "floodgateSwitchBtn",
        x: innerX,
        y: HEIGHT - 73,
        w: innerW,
        h: 25,
        label: floodgateOpen ? "FLOODGATE [W]: OPEN" : "FLOODGATE [W]: CLOSED",
        variant: floodgateOpen ? "secondary" : "danger",
        fontSize: 10,
        radius: 5,
        disabled: !interactive,
        onClick: () => toggleFloodgate()
      });
    } else if (isRiverLevel()) {
      drawButton({
        id: "bridgeSwitchBtn",
        x: innerX,
        y: HEIGHT - 76,
        w: innerW,
        h: 30,
        label: bridgeLowered ? "BRIDGE [Q]: LOWERED" : "BRIDGE [Q]: RAISED",
        variant: bridgeLowered ? "primary" : "danger",
        fontSize: 10.5,
        radius: 6,
        disabled: !interactive,
        onClick: () => toggleBridge()
      });
    }

    // Bottom shortcuts footer inside the command panel
    ctx.textAlign = "left";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.fillText(`Accuracy: ${getAccuracyPercent()}% (${correctDispatches}/${totalDispatchAttempts})`, innerX, HEIGHT - 34);
    ctx.fillStyle = "#64748b";
    ctx.font = "10px Segoe UI, sans-serif";
    ctx.fillText("P: Pause  •  R: Restart  •  M: Mute", innerX, HEIGHT - 18);
  }

  function drawModalCard(title, subtitle, accent, stats, actionButtons) {
    ctx.fillStyle = "rgba(6, 15, 31, 0.8)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const cardW = 470;
    const cardH = 300;
    const cx = (WIDTH - cardW) / 2;
    const cy = (HEIGHT - cardH) / 2;

    ctx.fillStyle = "#0e203d";
    drawRoundedRect(cx, cy, cardW, cardH, 12);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = "bold 26px Segoe UI, sans-serif";
    ctx.fillText(title, WIDTH / 2, cy + 48);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "14px Segoe UI, sans-serif";
    ctx.fillText(subtitle, WIDTH / 2, cy + 74);

    stats.forEach((st, i) => {
      const sy = cy + 106 + i * 23;
      ctx.textAlign = "left";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px Segoe UI, sans-serif";
      ctx.fillText(st.label, cx + 60, sy);

      ctx.textAlign = "right";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.fillText(st.value, cx + cardW - 60, sy);
    });

    const bw = actionButtons.length > 2 ? 128 : 168;
    const bgap = 14;
    const startX = WIDTH / 2 - (actionButtons.length * bw + (actionButtons.length - 1) * bgap) / 2;
    const by = cy + cardH - 64;

    actionButtons.forEach((btn, idx) => {
      drawButton({
        id: btn.id,
        x: startX + idx * (bw + bgap),
        y: by,
        w: bw,
        h: 40,
        label: btn.label,
        variant: btn.variant || "secondary",
        fontSize: 12,
        onClick: btn.onClick
      });
    });
  }

  // --- Separate Update & Draw Functions for Each State ---

  // 1. MENU
  function updateMenu(dt) {
    uiPulse += dt;
  }

  function drawMenu() {
    drawTacticalBackdrop();

    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.fillText("TACTICAL DISPATCH STRATEGY", WIDTH / 2, 76);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 50px Segoe UI, sans-serif";
    ctx.fillText("Rescue Commander", WIDTH / 2, 130);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "15px Segoe UI, sans-serif";
    ctx.fillText(
      "Click an emergency, then press 1 for Fire, 2 for Medical or 3 for Rescue.",
      WIDTH / 2,
      166
    );

    ctx.fillStyle = "#94a3b8";
    ctx.font = "14px Segoe UI, sans-serif";
    ctx.fillText(
      "Save red, short-timer cases first. Too many casualties loses the level.",
      WIDTH / 2,
      192
    );

    // Quick Key Strip
    ctx.fillStyle = "rgba(15, 34, 66, 0.85)";
    drawRoundedRect(175, 218, 610, 74, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const legend = [
      { key: "1", title: "FIRE", color: "#ef4444", textColor: "#ffffff", desc: "Fires & heat" },
      { key: "2", title: "MEDICAL", color: "#f8fafc", textColor: "#0f172a", desc: "Medical crises" },
      { key: "3", title: "RESCUE", color: "#3b82f6", textColor: "#ffffff", desc: "Hazmat & collapse" }
    ];
    legend.forEach((item, i) => {
      const cx = 278 + i * 202;
      ctx.fillStyle = item.color;
      drawRoundedRect(cx - 58, 236, 28, 28, 6);
      ctx.fill();
      ctx.fillStyle = item.textColor;
      ctx.font = "bold 15px Segoe UI, sans-serif";
      ctx.fillText(item.key, cx - 44, 255);

      ctx.textAlign = "left";
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(item.title, cx - 22, 247);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Segoe UI, sans-serif";
      ctx.fillText(item.desc, cx - 22, 263);
      ctx.textAlign = "center";
    });

    // Primary Start & How To Play Buttons
    drawButton({
      id: "startCampaign",
      x: WIDTH / 2 - 205,
      y: 322,
      w: 195,
      h: 48,
      label: "START",
      variant: "primary",
      fontSize: 16,
      radius: 8,
      onClick: () => startLevel(0, false)
    });

    drawButton({
      id: "howToPlay",
      x: WIDTH / 2 + 10,
      y: 322,
      w: 195,
      h: 48,
      label: "HOW TO PLAY",
      variant: "secondary",
      fontSize: 15,
      radius: 8,
      onClick: () => {
        howtoReturnState = "menu";
        stateManager.setState("howto");
      }
    });

    ctx.fillStyle = "#64748b";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText("P pauses  •  R restarts", WIDTH / 2, 396);

    // Sector Select Row
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.fillText("OR JUMP TO LEVEL:", WIDTH / 2, 424);

    LEVELS.forEach((lvl, idx) => {
      const bw = 136;
      const bgap = 12;
      const bx = (WIDTH - (5 * bw + 4 * bgap)) / 2 + idx * (bw + bgap);
      drawButton({
        id: `lvl-${lvl.id}`,
        x: bx,
        y: 438,
        w: bw,
        h: 44,
        label: `LEVEL ${lvl.id}`,
        sublabel: lvl.name.split(" ")[0],
        variant: "ghost",
        fontSize: 12,
        subFontSize: 10,
        radius: 6,
        onClick: () => startLevel(idx, false)
      });
    });
  }

  // 2. HOWTO
  function updateHowto(dt) {
    uiPulse += dt;
  }

  function drawHowto() {
    drawTacticalBackdrop();

    ctx.fillStyle = "rgba(14, 32, 61, 0.94)";
    drawRoundedRect(110, 48, WIDTH - 220, HEIGHT - 96, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText("SIMPLE GUIDE", WIDTH / 2, 84);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 32px Segoe UI, sans-serif";
    ctx.fillText("How To Play", WIDTH / 2, 120);

    // Simple numbered steps
    const steps = [
      {
        badge: "1",
        color: "#38bdf8",
        title: "Click an emergency, then press a team key:",
        detail: "1 for Fire   •   2 for Medical   •   3 for Rescue"
      },
      {
        badge: "!",
        color: "#ef4444",
        title: "Save red, short-timer cases first.",
        detail: "Critical calls run out of time quickly — prioritize them!"
      },
      {
        badge: "×",
        color: "#f59e0b",
        title: "Too many casualties loses the level.",
        detail: "Every missed emergency drops City Stability. Hit 0% and you fail."
      },
      {
        badge: "P/R",
        color: "#4ade80",
        title: "P pauses and R restarts.",
        detail: "You can also press Space/Esc to pause, or click the HUD buttons."
      }
    ];

    steps.forEach((s, i) => {
      const y = 160 + i * 64;
      const boxX = 160;
      const boxW = WIDTH - 320;

      ctx.fillStyle = "rgba(11, 28, 54, 0.9)";
      drawRoundedRect(boxX, y, boxW, 52, 8);
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = s.color;
      drawRoundedRect(boxX + 12, y + 10, 38, 32, 6);
      ctx.fill();
      ctx.fillStyle = "#071326";
      ctx.textAlign = "center";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(s.badge, boxX + 31, y + 31);

      ctx.textAlign = "left";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.fillText(s.title, boxX + 64, y + 22);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText(s.detail, boxX + 64, y + 40);
    });

    // Footer buttons
    drawButton({
      id: "howtoBack",
      x: WIDTH / 2 - 185,
      y: 432,
      w: 165,
      h: 42,
      label: howtoReturnState === "paused" ? "BACK TO PAUSE" : "BACK",
      variant: "secondary",
      fontSize: 13,
      onClick: () => stateManager.setState(howtoReturnState)
    });

    drawButton({
      id: "howtoPlayNow",
      x: WIDTH / 2 + 20,
      y: 432,
      w: 165,
      h: 42,
      label: howtoReturnState === "paused" ? "RESUME" : "START",
      variant: "primary",
      fontSize: 14,
      onClick: () => {
        if (howtoReturnState === "paused") {
          stateManager.setState("playing");
        } else {
          startLevel(0, false);
        }
      }
    });
  }

  function checkWinLossConditions() {
    // 1. Complete level as soon as the rescue target is reached
    if (rescuedCount >= rescueTarget) {
      const timeBonus = Math.round(timeRemaining * 5);
      levelScore += timeBonus;
      totalScore += timeBonus;
      campaignRescues += rescuedCount;
      campaignCorrect += correctDispatches;
      campaignAttempts += totalDispatchAttempts;
      AudioFX.win();
      stateManager.setState(currentLevelIndex < LEVELS.length - 1 ? "levelcomplete" : "win");
      return true;
    }

    // 2. Lose if casualties reach the limit
    if (failedCount >= casualtyLimit) {
      gameOverReason = `Casualty limit reached (${failedCount}/${casualtyLimit})`;
      AudioFX.gameOver();
      stateManager.setState("gameover");
      return true;
    }

    // 3. Lose if time ends before reaching the target
    if (timeRemaining <= 0) {
      gameOverReason = `Time ran out (${rescuedCount}/${rescueTarget} rescued)`;
      AudioFX.gameOver();
      stateManager.setState("gameover");
      return true;
    }

    // 4. Lose if supplies run out (or cannot afford enough remaining calls) with target impossible
    if (activeLevel && activeLevel.id >= 2) {
      let activeCompleteAssigned = 0;
      let partialExtraCost = 0;
      const fullyAssignedIds = new Set();
      const partialIds = new Set();

      for (const em of emergencies) {
        if (em.resolved) continue;
        const req = getRequiredTeams(em);
        const missing = req.filter(
          (rt) =>
            !teams.some(
              (t) =>
                (t.state === "moving" || t.state === "working") &&
                t.targetEmergencyId === em.id &&
                t.type === rt
            )
        );
        if (missing.length === 0) {
          activeCompleteAssigned += 1;
          fullyAssignedIds.add(em.id);
        } else if (missing.length < req.length) {
          partialIds.add(em.id);
          partialExtraCost += missing.length * em.severity;
        }
      }

      const needed = rescueTarget - rescuedCount - activeCompleteAssigned;
      if (needed > 0) {
        const remainingCosts = [];
        for (const em of emergencies) {
          if (em.resolved || fullyAssignedIds.has(em.id)) continue;
          const req = getRequiredTeams(em);
          if (partialIds.has(em.id)) {
            const missingCount = req.filter(
              (rt) =>
                !teams.some(
                  (t) =>
                    (t.state === "moving" || t.state === "working") &&
                    t.targetEmergencyId === em.id &&
                    t.type === rt
                )
            ).length;
            remainingCosts.push(missingCount * em.severity);
          } else {
            remainingCosts.push(req.length * em.severity);
          }
        }
        for (const sp of pendingSpawns) {
          const teamCount = sp.requiredTeams ? sp.requiredTeams.length : 1;
          remainingCosts.push(teamCount * sp.severity);
        }
        remainingCosts.sort((a, b) => a - b);
        let affordable = 0;
        let budget = suppliesLeft;
        for (const c of remainingCosts) {
          if (c <= budget) {
            budget -= c;
            affordable += 1;
          } else {
            break;
          }
        }
        if (affordable < needed) {
          gameOverReason = "Not enough supplies left to reach rescue target";
          AudioFX.gameOver();
          stateManager.setState("gameover");
          return true;
        }
      }
    }

    return false;
  }

  // 3. PLAYING
  function updatePlaying(dt) {
    updateEffects(dt);

    const lvl = activeLevel || LEVELS[currentLevelIndex];
    levelTime += dt;
    timeRemaining = Math.max(0, timeRemaining - dt);

    if (checkWinLossConditions()) {
      return;
    }

    // Spawn scheduled emergencies at their times; never place two on one site
    // (if a site is occupied, delay that emergency until the site is free)
    for (let i = 0; i < pendingSpawns.length; ) {
      const next = pendingSpawns[i];
      if (next.time > levelTime) {
        break; // pendingSpawns is sorted by scheduled time
      }
      const site = SITES[next.site] || SITES[0];
      const occupied = emergencies.some((e) => e.siteId === site.id);
      if (occupied) {
        i += 1; // keep queued and check later schedules on free sites
        continue;
      }

      pendingSpawns.splice(i, 1);
      emergencies.push({
        id: next.id,
        siteId: site.id,
        siteName: site.name,
        x: site.x,
        y: site.y,
        type: next.type,
        meta: DATA.emergencyTypes[next.type],
        severity: next.severity,
        requiredTeams: next.requiredTeams ? next.requiredTeams.slice() : null,
        waitTime: 0,
        work: 3 * next.severity, // 3 seconds multiplied by severity
        progress: 0,
        arrivalTimeLeft: null,
        resolved: false,
        urgentPlayed: false,
        duration: next.countdown,
        timeLeft: next.countdown,
        critical: next.severity >= 3,
        pulse: 0,
        alertTimer: 0.95,
        alertDuration: 0.95
      });
      AudioFX.spawn(next.severity >= 3);
    }

    // Update teams (vehicles travel at 220 px/s along waypoints)
    for (const team of teams) {
      if (team.state === "moving") {
        if (team.targetEmergencyId !== null) {
          const targetEm = emergencies.find((e) => e.id === team.targetEmergencyId);
          if (!targetEm) {
            // Emergency expired/gone while travelling -> turn back to Headquarters safely
            team.targetEmergencyId = null;
            team.targetX = team.homeX;
            team.targetY = team.homeY;
            team.waypoints = buildWaypoints(team.x, team.y, team.homeX, team.homeY);
            team.state = "returning";
            continue;
          }
          team.targetX = targetEm.x;
          team.targetY = targetEm.y;
        }

        const wps =
          team.waypoints && team.waypoints.length > 0
            ? team.waypoints
            : [{ x: team.targetX, y: team.targetY }];
        const wp = wps[0];
        const isFinal = wps.length === 1;
        const dx = wp.x - team.x;
        const dy = wp.y - team.y;
        const d = Math.hypot(dx, dy);
        const arrivalRadius = isFinal && team.targetEmergencyId !== null ? 18 : 6;

        if (d <= arrivalRadius) {
          if (!isFinal) {
            wps.shift();
          } else if (team.targetEmergencyId !== null) {
            team.state = "working";
            team.waypoints = [];
            const em = emergencies.find((e) => e.id === team.targetEmergencyId);
            if (em && em.arrivalTimeLeft === null) {
              em.arrivalTimeLeft = em.timeLeft;
            }
          } else {
            team.x = team.targetX;
            team.y = team.targetY;
            team.state = "idle";
            team.targetX = null;
            team.targetY = null;
            team.waypoints = [];
          }
        } else {
          team.angle = Math.atan2(dy, dx);
          const step = Math.min(d, getVehicleSpeed(team) * dt);
          team.x += (dx / d) * step;
          team.y += (dy / d) * step;
        }
      } else if (team.state === "returning") {
        const wps =
          team.waypoints && team.waypoints.length > 0
            ? team.waypoints
            : [{ x: team.homeX, y: team.homeY }];
        const wp = wps[0];
        const isFinal = wps.length === 1;
        const dx = wp.x - team.x;
        const dy = wp.y - team.y;
        const d = Math.hypot(dx, dy);
        if (d <= 6) {
          if (!isFinal) {
            wps.shift();
          } else {
            team.x = team.homeX;
            team.y = team.homeY;
            team.state = "idle";
            team.targetX = null;
            team.targetY = null;
            team.targetEmergencyId = null;
            team.waypoints = [];
          }
        } else {
          team.angle = Math.atan2(dy, dx);
          const step = Math.min(d, getVehicleSpeed(team) * dt);
          team.x += (dx / d) * step;
          team.y += (dy / d) * step;
        }
      } else if (team.state === "working") {
        const targetEm = emergencies.find((e) => e.id === team.targetEmergencyId);
        if (!targetEm) {
          team.targetEmergencyId = null;
          team.targetX = team.homeX;
          team.targetY = team.homeY;
          team.waypoints = buildWaypoints(team.x, team.y, team.homeX, team.homeY);
          team.state = "returning";
        } else {
          team.angle = Math.atan2(targetEm.y - team.y, targetEm.x - team.x);
        }
      }
    }

    // Update emergencies
    for (let i = emergencies.length - 1; i >= 0; i--) {
      const em = emergencies[i];
      em.pulse += dt * (em.critical ? 5.5 : 3.2);
      if (em.alertTimer > 0) {
        em.alertTimer = Math.max(0, em.alertTimer - dt);
      }

      // Ambient rising smoke puffs at active fire emergencies (drawn beneath icons)
      if (em.type === "fire" && Math.random() < dt * 4.5) {
        addSmokePuff(em.x, em.y);
      }

      const workers = teams.filter(
        (t) => t.state === "working" && t.targetEmergencyId === em.id
      );

      // Dual-team cases require ALL listed team types to be on-site
      const reqTypes = getRequiredTeams(em);
      const hasAllRequired = reqTypes.every((rt) => workers.some((w) => w.type === rt));
      em.stabilized = hasAllRequired;

      if (hasAllRequired) {
        if (em.arrivalTimeLeft === null) {
          em.arrivalTimeLeft = em.timeLeft;
        }
        em.progress = Math.min(em.work, em.progress + dt);
      }

      // Stop countdown only when all required team(s) are working on-site
      if (!hasAllRequired) {
        const parkSpeedup =
          isFloodLevel() && !floodgateOpen && PARK_ADJACENT_SITES.has(em.siteId)
            ? 1.6
            : 1.0;
        em.timeLeft -= dt * parkSpeedup;

        // Urgent warning sound at 5 seconds (once per emergency)
        if (!em.urgentPlayed && em.timeLeft <= 5 && em.timeLeft > 0) {
          em.urgentPlayed = true;
          AudioFX.urgent();
        }

        // Level 5 escalation: waiting severity 1 or 2 cases rise one level after 12 seconds
        if (isEscalationLevel() && em.severity < 3) {
          em.waitTime = (em.waitTime || 0) + dt;
          if (em.waitTime >= 12) {
            em.waitTime = 0;
            em.severity += 1;
            em.critical = em.severity >= 3;
            em.work = 3 * em.severity;
            em.duration = DATA.severityCountdowns[em.severity];
            em.timeLeft = Math.min(em.timeLeft, em.duration);
            AudioFX.spawn(em.severity >= 3);
            addPopup(em.x, em.y - 26, `ESCALATED -> SEV ${em.severity}!`, "#f97316");
          }
        }
      }

      if (!em.resolved && em.progress >= em.work) {
        em.resolved = true;
        const secsAtArrival = Math.max(
          0,
          Math.floor(em.arrivalTimeLeft !== null ? em.arrivalTimeLeft : em.timeLeft)
        );
        const baseScore = 100 * em.severity;
        const timeBonus = 5 * secsAtArrival;
        const lowerWaiting =
          em.severity === 3 &&
          emergencies.some(
            (other) => other.id !== em.id && !other.resolved && other.severity < 3
          );
        const priorityBonus = lowerWaiting ? 200 : 0;
        const gained = baseScore + timeBonus + priorityBonus;

        levelScore += gained;
        totalScore += gained;
        rescuedCount += 1;
        if (selectedEmergencyId === em.id) selectedEmergencyId = null;

        for (const w of workers) {
          w.targetEmergencyId = null;
          w.targetX = w.homeX;
          w.targetY = w.homeY;
          w.waypoints = buildWaypoints(w.x, w.y, w.homeX, w.homeY);
          w.state = "returning";
        }

        addParticles(em.x, em.y, em.meta.color, 18);
        if (priorityBonus > 0) {
          addPopup(em.x, em.y - 16, `+${gained} PRIORITY!`, "#facc15");
          addPopup(em.x, em.y - 32, `+200 SEV-3 BONUS`, "#4ade80");
        } else {
          addPopup(em.x, em.y - 16, `+${gained}`, "#4ade80");
        }
        AudioFX.rescue();
        emergencies.splice(i, 1);

        if (checkWinLossConditions()) {
          return;
        }
        continue;
      }

      if (em.timeLeft <= 0) {
        failedCount += 1;
        stability = Math.max(0, casualtyLimit - failedCount);
        shakeTimer = 0.28;
        if (selectedEmergencyId === em.id) selectedEmergencyId = null;

        for (const t of teams) {
          if (t.targetEmergencyId === em.id) {
            t.targetEmergencyId = null;
            t.targetX = t.homeX;
            t.targetY = t.homeY;
            t.waypoints = buildWaypoints(t.x, t.y, t.homeX, t.homeY);
            t.state = "returning";
          }
        }

        addParticles(em.x, em.y, "#ef4444", 16);
        addPopup(em.x, em.y - 16, "Lost", "#ef4444");
        AudioFX.fail();
        emergencies.splice(i, 1);

        if (checkWinLossConditions()) {
          return;
        }
      }
    }

    refreshHoveredEmergency();

    checkWinLossConditions();
  }

  function drawPlaying() {
    drawBattlefield();
  }

  // 4. PAUSED
  function updatePaused(dt) {
    uiPulse += dt;
  }

  function drawPaused() {
    drawBattlefield();
    drawModalCard(
      "PAUSED",
      `Sector ${currentLevelIndex + 1}: ${LEVELS[currentLevelIndex].name}`,
      "#38bdf8",
      [
        { label: "Stability", value: `${Math.round(stability)}%` },
        { label: "Rescued / Missed", value: `${rescuedCount} / ${failedCount}` },
        { label: "Current Score", value: `${totalScore}` }
      ],
      [
        {
          id: "pauseResume",
          label: "RESUME",
          variant: "primary",
          onClick: () => stateManager.setState("playing")
        },
        {
          id: "pauseRestart",
          label: "RESTART LEVEL",
          variant: "secondary",
          onClick: () => restartLevel()
        },
        {
          id: "pauseMenu",
          label: "MAIN MENU",
          variant: "ghost",
          onClick: () => stateManager.setState("menu")
        }
      ]
    );
  }

  // 5. LEVELCOMPLETE
  function updateLevelcomplete(dt) {
    updateEffects(dt);
  }

  function drawLevelcomplete() {
    drawBattlefield();
    drawModalCard(
      `LEVEL ${currentLevelIndex + 1} REPORT`,
      LEVELS[currentLevelIndex].name,
      "#38bdf8",
      [
        { label: "Rescues", value: `${rescuedCount}` },
        { label: "Casualties", value: `${failedCount}` },
        { label: "Accuracy", value: `${getAccuracyPercent()}%` },
        { label: "Supplies Left", value: `${suppliesLeft}` },
        { label: "Score", value: `${totalScore}` }
      ],
      [
        {
          id: "nextLevel",
          label: "NEXT LEVEL",
          variant: "primary",
          onClick: () => startLevel(currentLevelIndex + 1, true)
        },
        {
          id: "replayLevel",
          label: "REPLAY",
          variant: "secondary",
          onClick: () => restartLevel()
        }
      ]
    );
  }

  // 6. GAMEOVER
  function updateGameover(dt) {
    updateEffects(dt);
  }

  function drawGameover() {
    drawBattlefield();
    drawModalCard(
      "LEVEL FAILED",
      gameOverReason || `${LEVELS[currentLevelIndex].name} overwhelmed`,
      "#f87171",
      [
        { label: "Rescued / Casualties", value: `${rescuedCount} / ${failedCount}` },
        { label: "Accuracy", value: `${getAccuracyPercent()}% (${correctDispatches}/${totalDispatchAttempts})` },
        { label: "Score", value: `${totalScore}` }
      ],
      [
        {
          id: "retryLevel",
          label: "RETRY LEVEL",
          variant: "primary",
          onClick: () => restartLevel()
        },
        {
          id: "gameoverMenu",
          label: "MAIN MENU",
          variant: "secondary",
          onClick: () => stateManager.setState("menu")
        }
      ]
    );
  }

  // 7. WIN
  function updateWin(dt) {
    updateEffects(dt);
  }

  function drawWin() {
    drawBattlefield();
    drawModalCard(
      "VICTORY!",
      "All 5 City Sectors Saved",
      "#4ade80",
      [
        { label: "Total Score", value: `${totalScore}` },
        { label: "Overall Accuracy", value: `${getOverallAccuracyPercent()}%` },
        { label: "Total Rescues", value: `${campaignRescues}` }
      ],
      [
        {
          id: "playAgain",
          label: "PLAY AGAIN",
          variant: "primary",
          onClick: () => {
            resetAllGameData();
            startLevel(0, false);
          }
        },
        {
          id: "winMenu",
          label: "MAIN MENU",
          variant: "secondary",
          onClick: () => {
            resetAllGameData();
            stateManager.setState("menu");
          }
        }
      ]
    );
  }

  // --- State Manager ---
  const stateManager = {
    current: "menu",
    states: {
      menu: { update: updateMenu, draw: drawMenu },
      howto: { update: updateHowto, draw: drawHowto },
      playing: { update: updatePlaying, draw: drawPlaying },
      paused: { update: updatePaused, draw: drawPaused },
      levelcomplete: { update: updateLevelcomplete, draw: drawLevelcomplete },
      gameover: { update: updateGameover, draw: drawGameover },
      win: { update: updateWin, draw: drawWin }
    },
    setState(name) {
      if (!this.states[name]) return;
      this.current = name;
      pointer.down = false;
      hoveredEmergencyId = null;
    },
    update(dt) {
      this.states[this.current].update(dt);
    },
    draw() {
      clearButtons();
      this.states[this.current].draw();
      updateCursor();
    }
  };

  // --- Input Listeners ---
  canvas.addEventListener("mousemove", (e) => {
    const pt = getCanvasPoint(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = true;
    refreshHoveredEmergency();
  });

  canvas.addEventListener("mouseleave", () => {
    pointer.inside = false;
    pointer.down = false;
    hoveredEmergencyId = null;
  });

  canvas.addEventListener("mousedown", (e) => {
    AudioFX.unlock(); // Start Web Audio only after the first click
    const pt = getCanvasPoint(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = true;
    if (e.button === 0) {
      pointer.down = true;
    }

    // Check reusable canvas buttons first
    if (e.button === 0 && triggerButtonAt(pt.x, pt.y)) {
      return;
    }

    if (stateManager.current !== "playing") return;

    // Right-click stages selected team at map point (strictly inside playable map)
    if (e.button === 2) {
      const sel = teams.find((t) => t.id === selectedTeamId);
      if (
        sel &&
        pt.x >= MAP_LEFT &&
        pt.x <= MAP_RIGHT &&
        pt.y >= MAP_TOP &&
        pt.y <= MAP_BOTTOM
      ) {
        moveTeamToPoint(sel, pt.x, pt.y);
      }
      return;
    }

    // Left-click team on map
    for (const team of teams) {
      if (dist(pt.x, pt.y, team.x, team.y) <= 18) {
        selectedTeamId = team.id;
        AudioFX.click();
        return;
      }
    }

    // Left-click emergency: always choose the nearest one to the mouse pointer
    const nearestEm = findNearestEmergency(pt.x, pt.y, 28);
    if (nearestEm) {
      selectedEmergencyId = nearestEm.id;
      AudioFX.click();
      return;
    }

    // Left-click HQ to recall selected team
    const sel = teams.find((t) => t.id === selectedTeamId);
    const hq = (activeLevel && activeLevel.hq) || DATA.hq;
    if (sel && dist(pt.x, pt.y, hq.x, hq.y) <= 34) {
      recallTeamToHQ(sel);
      return;
    }

    // Clicking empty map space clears the emergency selection
    if (
      pt.x >= MAP_LEFT &&
      pt.x <= MAP_RIGHT &&
      pt.y >= MAP_TOP &&
      pt.y <= MAP_BOTTOM
    ) {
      selectedEmergencyId = null;
    }
  });

  window.addEventListener("mouseup", () => {
    pointer.down = false;
  });

  window.addEventListener("blur", () => {
    pointer.down = false;
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  window.addEventListener("keydown", (e) => {
    const st = stateManager.current;

    if (st === "menu") {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        startLevel(0, false);
      } else if (e.key === "h" || e.key === "H") {
        howtoReturnState = "menu";
        stateManager.setState("howto");
      }
      return;
    }

    if (st === "howto") {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        stateManager.setState(howtoReturnState);
      }
      return;
    }

    if (e.key === "m" || e.key === "M") {
      AudioFX.muted = !AudioFX.muted;
      if (stateManager.current === "playing") {
        addPopup(
          (MAP_LEFT + MAP_RIGHT) / 2,
          MAP_TOP + 54,
          AudioFX.muted ? "SOUND MUTED" : "SOUND ON",
          AudioFX.muted ? "#f87171" : "#4ade80"
        );
      }
      return;
    }

    if (st === "playing") {
      if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
        const keyMap = { "1": "fire", "2": "medic", "3": "heavy" };
        const wantedType = keyMap[e.key];
        const em =
          selectedEmergencyId !== null
            ? emergencies.find((item) => item.id === selectedEmergencyId)
            : null;

        if (em && wantedType) {
          tryDispatchTypeToEmergency(wantedType, em);
        } else {
          const idx = Number(e.key) - 1;
          if (teams[idx]) selectedTeamId = teams[idx].id;
        }
      } else if (e.key === "p" || e.key === "P" || e.key === " " || e.key === "Escape") {
        e.preventDefault();
        stateManager.setState("paused");
      } else if (e.key === "q" || e.key === "Q") {
        toggleBridge();
      } else if (e.key === "w" || e.key === "W") {
        toggleFloodgate();
      } else if (e.key === "e" || e.key === "E") {
        togglePowerMode();
      } else if (e.key === "r" || e.key === "R") {
        restartLevel();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const idle = teams.filter((t) => t.state === "idle");
        if (idle.length > 0) {
          const curIdx = idle.findIndex((t) => t.id === selectedTeamId);
          selectedTeamId = idle[(curIdx + 1) % idle.length].id;
        }
      }
      return;
    }

    if (st === "paused") {
      if (e.key === "p" || e.key === "P" || e.key === " " || e.key === "Escape") {
        e.preventDefault();
        stateManager.setState("playing");
      } else if (e.key === "q" || e.key === "Q") {
        toggleBridge();
      } else if (e.key === "w" || e.key === "W") {
        toggleFloodgate();
      } else if (e.key === "e" || e.key === "E") {
        togglePowerMode();
      } else if (e.key === "r" || e.key === "R") {
        restartLevel();
      }
    }
  });

  // --- Main Delta-Time Loop ---
  let lastTime = performance.now();
  function loop(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    stateManager.update(dt);
    stateManager.draw();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
