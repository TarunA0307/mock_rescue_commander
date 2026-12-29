(function () {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = 960;
  const HEIGHT = 540;
  const MAP_TOP = 56;
  const MAP_BOTTOM = 456;
  const MAP_LEFT = 16;
  const MAP_RIGHT = 944;

  const DATA = window.RESCUE_DATA;
  const LEVELS = DATA.levels;

  // --- Minimal Web Audio Synth (no external assets) ---
  const AudioFX = {
    ctx: null,
    muted: false,
    ensure() {
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },
    tone(freq, dur, type, vol, slideTo) {
      if (this.muted) return;
      this.ensure();
      if (!this.ctx) return;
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
        this.tone(660, 0.14, "sawtooth", 0.05, 880);
      } else {
        this.tone(440, 0.1, "sine", 0.05, 550);
      }
    },
    rescue() {
      this.tone(587, 0.12, "triangle", 0.08, 880);
      setTimeout(() => this.tone(880, 0.16, "triangle", 0.07, 1174), 70);
    },
    fail() {
      this.tone(220, 0.25, "sawtooth", 0.08, 110);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.18, "triangle", 0.08), i * 85);
      });
    }
  };

  // --- Shared Game Data ---
  let currentLevelIndex = 0;
  let levelTime = 0;
  let stability = 100;
  let maxStability = 100;
  let totalScore = 0;
  let levelScore = 0;
  let rescuedCount = 0;
  let failedCount = 0;

  let teams = [];
  let pendingSpawns = [];
  let emergencies = [];
  let particles = [];
  let popups = [];
  let selectedTeamId = null;
  let hoveredEmergencyId = null;
  let shakeTimer = 0;
  let uiPulse = 0;
  let howtoReturnState = "menu";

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
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 90;
      particles.push({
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

  function updateEffects(dt) {
    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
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
    currentLevelIndex = index;
    const lvl = LEVELS[index];
    if (!keepTotalScore) {
      totalScore = 0;
    }
    levelScore = 0;
    levelTime = 0;
    maxStability = lvl.maxStability;
    stability = lvl.maxStability;
    rescuedCount = 0;
    failedCount = 0;
    shakeTimer = 0;
    particles = [];
    popups = [];
    emergencies = [];
    hoveredEmergencyId = null;

    pendingSpawns = lvl.emergencies
      .map((e, idx) => ({ ...e, id: idx + 1 }))
      .sort((a, b) => a.time - b.time);

    const count = lvl.teams.length;
    teams = lvl.teams.map((t, i) => {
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
    stateManager.setState("playing");
  }

  function dispatchTeamToEmergency(team, emergency) {
    if (!team || !emergency) return;
    team.targetEmergencyId = emergency.id;
    team.targetX = emergency.x;
    team.targetY = emergency.y;
    team.state = dist(team.x, team.y, emergency.x, emergency.y) <= 18 ? "working" : "moving";
    AudioFX.dispatch();

    const nextIdle = teams.find((t) => t.id !== team.id && t.state === "idle");
    if (nextIdle) {
      selectedTeamId = nextIdle.id;
    }
  }

  function recallTeamToHQ(team) {
    if (!team) return;
    team.targetEmergencyId = null;
    team.targetX = team.homeX;
    team.targetY = team.homeY;
    team.state = dist(team.x, team.y, team.homeX, team.homeY) > 6 ? "moving" : "idle";
    AudioFX.dispatch();
  }

  function moveTeamToPoint(team, x, y) {
    if (!team) return;
    team.targetEmergencyId = null;
    team.targetX = clamp(x, MAP_LEFT + 18, MAP_RIGHT - 18);
    team.targetY = clamp(y, MAP_TOP + 18, MAP_BOTTOM - 18);
    team.state = "moving";
    AudioFX.dispatch();
  }

  function refreshHoveredEmergency() {
    hoveredEmergencyId = null;
    if (stateManager.current !== "playing" || !pointer.inside) return;
    for (const em of emergencies) {
      if (dist(pointer.x, pointer.y, em.x, em.y) <= 24) {
        hoveredEmergencyId = em.id;
        break;
      }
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
    drawEmergencies();
    drawTeams();
    drawParticlesAndPopups();
    drawTopHUD(stateManager.current === "playing");
    drawBottomTeamBar(stateManager.current === "playing");
    ctx.restore();
  }

  function drawMap() {
    const lvl = LEVELS[currentLevelIndex];

    ctx.fillStyle = "#0b1c36";
    ctx.fillRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.07)";
    ctx.lineWidth = 1;
    for (let x = MAP_LEFT; x <= MAP_RIGHT; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, MAP_TOP);
      ctx.lineTo(x, MAP_BOTTOM);
      ctx.stroke();
    }
    for (let y = MAP_TOP; y <= MAP_BOTTOM; y += 40) {
      ctx.beginPath();
      ctx.moveTo(MAP_LEFT, y);
      ctx.lineTo(MAP_RIGHT, y);
      ctx.stroke();
    }

    for (const z of lvl.zones) {
      if (z.type === "water") {
        ctx.fillStyle = "#061326";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
        ctx.strokeRect(z.x, z.y, z.w, z.h);
      } else if (z.type === "bridge") {
        ctx.fillStyle = "#203758";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.strokeRect(z.x, z.y, z.w, z.h);
      } else if (z.type === "block") {
        ctx.fillStyle = "#112747";
        drawRoundedRect(z.x, z.y, z.w, z.h, 8);
        ctx.fill();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
        ctx.stroke();
      }
    }

    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);

    const hq = lvl.hq;
    ctx.save();
    ctx.beginPath();
    ctx.arc(hq.x, hq.y, 34, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.1)";
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("COMMAND HQ", hq.x, hq.y + 46);
    ctx.restore();
  }

  function drawDispatchLines() {
    for (const team of teams) {
      if (team.state === "moving" && team.targetX !== null) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(team.x, team.y);
        ctx.lineTo(team.targetX, team.targetY);
        ctx.strokeStyle = team.spec.color;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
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

  function drawEmergencies() {
    for (const em of emergencies) {
      const isHovered = em.id === hoveredEmergencyId;
      const pulseR = 20 + Math.sin(em.pulse) * 4 + (em.critical ? 3 : 0);

      ctx.save();
      ctx.beginPath();
      ctx.arc(em.x, em.y, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = em.meta.color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = em.critical ? 3 : 2;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(em.x, em.y, isHovered ? 18 : 16, 0, Math.PI * 2);
      ctx.fillStyle = "#0e2240";
      ctx.fill();
      ctx.lineWidth = isHovered ? 3 : 2;
      ctx.strokeStyle = em.critical ? "#ffffff" : em.meta.color;
      ctx.stroke();

      ctx.fillStyle = em.meta.color;
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(em.meta.short, em.x, em.y + 3.5);

      if (em.critical) {
        ctx.fillStyle = "#ef4444";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.fillText("CRITICAL", em.x, em.y - 23);
      }

      const barW = 46;
      const barX = em.x - barW / 2;
      const timeRatio = clamp(em.timeLeft / em.duration, 0, 1);
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(barX, em.y + 21, barW, 5);
      ctx.fillStyle = timeRatio > 0.4 ? "#facc15" : "#ef4444";
      ctx.fillRect(barX, em.y + 21, barW * timeRatio, 5);

      const progRatio = clamp(em.progress / em.work, 0, 1);
      if (progRatio > 0) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
        ctx.fillRect(barX, em.y + 28, barW, 5);
        ctx.fillStyle = "#4ade80";
        ctx.fillRect(barX, em.y + 28, barW * progRatio, 5);
      }
      ctx.restore();
    }
  }

  function drawTeams() {
    for (const team of teams) {
      const isSelected = team.id === selectedTeamId;
      ctx.save();
      ctx.translate(team.x, team.y);

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fillStyle = team.spec.glow;
      ctx.fill();

      ctx.rotate(team.angle);
      ctx.fillStyle = team.spec.color;
      drawRoundedRect(-10, -7, 20, 14, 4);
      ctx.fill();
      ctx.strokeStyle = "#081124";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(6, -3, 3, 6);
      ctx.restore();

      ctx.save();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${team.id}`, team.x, team.y - 16);
      ctx.restore();
    }
  }

  function drawParticlesAndPopups() {
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of popups) {
      ctx.save();
      ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  function drawTopHUD(interactive) {
    const lvl = LEVELS[currentLevelIndex];
    ctx.fillStyle = "#071326";
    ctx.fillRect(0, 0, WIDTH, 48);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.2)";
    ctx.beginPath();
    ctx.moveTo(0, 48);
    ctx.lineTo(WIDTH, 48);
    ctx.stroke();

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`LEVEL ${lvl.id}/5`, 18, 20);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText(lvl.name, 18, 38);

    const stabRatio = clamp(stability / maxStability, 0, 1);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.fillText(`CITY STABILITY: ${Math.round(stability)}%`, 285, 19);
    ctx.fillStyle = "#1e293b";
    drawRoundedRect(285, 25, 190, 12, 4);
    ctx.fill();
    ctx.fillStyle = stabRatio > 0.5 ? "#4ade80" : stabRatio > 0.25 ? "#facc15" : "#ef4444";
    if (stabRatio > 0) {
      drawRoundedRect(285, 25, 190 * stabRatio, 12, 4);
      ctx.fill();
    }

    const remaining = pendingSpawns.length + emergencies.length;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.fillText("CALLS LEFT", 510, 19);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 15px Segoe UI, sans-serif";
    ctx.fillText(`${remaining}`, 510, 38);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.fillText("SCORE", 605, 19);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 15px Segoe UI, sans-serif";
    ctx.fillText(`${totalScore}`, 605, 38);

    drawButton({
      id: "pauseBtn",
      x: 735,
      y: 10,
      w: 66,
      h: 28,
      label: stateManager.current === "paused" ? "RESUME" : "PAUSE",
      fontSize: 11,
      radius: 5,
      disabled: !interactive,
      onClick: () => stateManager.setState("paused")
    });
    drawButton({
      id: "muteBtn",
      x: 808,
      y: 10,
      w: 64,
      h: 28,
      label: AudioFX.muted ? "UNMUTE" : "MUTE",
      fontSize: 11,
      radius: 5,
      disabled: !interactive,
      onClick: () => {
        AudioFX.muted = !AudioFX.muted;
      }
    });
    drawButton({
      id: "restartBtn",
      x: 879,
      y: 10,
      w: 65,
      h: 28,
      label: "RESTART",
      fontSize: 11,
      radius: 5,
      disabled: !interactive,
      onClick: () => startLevel(currentLevelIndex, false)
    });
  }

  function drawBottomTeamBar(interactive) {
    ctx.fillStyle = "#071326";
    ctx.fillRect(0, 464, WIDTH, 76);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.2)";
    ctx.beginPath();
    ctx.moveTo(0, 464);
    ctx.lineTo(WIDTH, 464);
    ctx.stroke();

    const cardW = 195;
    const gap = 12;
    const startX = 18;

    teams.forEach((team, idx) => {
      const x = startX + idx * (cardW + gap);
      const y = 472;
      const h = 60;
      const isSelected = team.id === selectedTeamId;
      const hovered = interactive && pointer.inside && isPointInRect(pointer.x, pointer.y, { x, y, w: cardW, h });

      ctx.fillStyle = isSelected ? "#16325c" : hovered ? "#13294d" : "#0e203d";
      drawRoundedRect(x, y, cardW, h, 7);
      ctx.fill();
      ctx.lineWidth = isSelected ? 2 : hovered ? 1.5 : 1;
      ctx.strokeStyle = isSelected ? "#ffffff" : hovered ? "#7dd3fc" : "rgba(56, 189, 248, 0.25)";
      ctx.stroke();

      ctx.fillStyle = team.spec.color;
      drawRoundedRect(x + 8, y + 10, 6, 40, 3);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(`[${team.id}] ${team.callsign}`, x + 22, y + 25);

      const statusLabel =
        team.state === "idle" ? "READY" : team.state === "moving" ? "EN ROUTE" : "ON SITE";
      const statusColor =
        team.state === "idle" ? "#4ade80" : team.state === "moving" ? "#facc15" : "#38bdf8";

      ctx.fillStyle = statusColor;
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText(`${team.spec.short} • ${statusLabel}`, x + 22, y + 44);

      if (interactive) {
        activeButtons.push({
          id: `team-${team.id}`,
          x,
          y,
          w: cardW,
          h,
          onClick: () => {
            selectedTeamId = team.id;
          }
        });
      }
    });

    ctx.textAlign = "right";
    ctx.fillStyle = "#64748b";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillText("Click unit (or 1-4) -> Click emergency to dispatch", WIDTH - 18, 496);
    ctx.fillText("Right-click: stage / Space: pause / Tab: cycle idle", WIDTH - 18, 516);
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
      const sy = cy + 114 + i * 26;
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
    ctx.fillText("TACTICAL DISPATCH STRATEGY", WIDTH / 2, 70);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 46px Segoe UI, sans-serif";
    ctx.fillText("RESCUE COMMANDER", WIDTH / 2, 120);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "15px Segoe UI, sans-serif";
    ctx.fillText(
      "Prioritize rescue teams across simultaneous emergencies through 5 escalating sectors.",
      WIDTH / 2,
      154
    );

    // Legend Card
    ctx.fillStyle = "rgba(15, 34, 66, 0.85)";
    drawRoundedRect(130, 182, 700, 114, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const legend = [
      { title: "FIRE ENGINE", color: "#ff5c4d", desc: "2.3x vs Structure Fires" },
      { title: "MEDEVAC", color: "#38bdf8", desc: "Fastest • 2.4x vs Medical" },
      { title: "HEAVY HAZMAT", color: "#fbbf24", desc: "2.4x vs Hazmat & Collapse" }
    ];
    legend.forEach((item, i) => {
      const cx = 245 + i * 235;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(cx, 212, 9 + Math.sin(uiPulse * 3 + i) * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(item.title, cx, 242);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText(item.desc, cx, 264);
    });

    // Action Buttons
    drawButton({
      id: "startCampaign",
      x: WIDTH / 2 - 205,
      y: 326,
      w: 200,
      h: 46,
      label: "START CAMPAIGN",
      variant: "primary",
      fontSize: 15,
      radius: 8,
      onClick: () => startLevel(0, false)
    });

    drawButton({
      id: "howToPlay",
      x: WIDTH / 2 + 10,
      y: 326,
      w: 195,
      h: 46,
      label: "HOW TO PLAY",
      variant: "secondary",
      fontSize: 15,
      radius: 8,
      onClick: () => {
        howtoReturnState = "menu";
        stateManager.setState("howto");
      }
    });

    // Sector Select Row
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText("OR JUMP TO SECTOR:", WIDTH / 2, 408);

    LEVELS.forEach((lvl, idx) => {
      const bw = 136;
      const bgap = 12;
      const bx = (WIDTH - (5 * bw + 4 * bgap)) / 2 + idx * (bw + bgap);
      drawButton({
        id: `lvl-${lvl.id}`,
        x: bx,
        y: 424,
        w: bw,
        h: 46,
        label: `SECTOR ${lvl.id}`,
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
    drawRoundedRect(88, 40, WIDTH - 176, HEIGHT - 80, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText("FIELD MANUAL", WIDTH / 2, 74);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 30px Segoe UI, sans-serif";
    ctx.fillText("HOW TO PLAY", WIDTH / 2, 108);

    const colLeft = 128;
    const colRight = 505;
    ctx.textAlign = "left";

    // Left column: Objective & Units
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText("1. MATCH UNITS FOR SPEED", colLeft, 152);

    const unitRows = [
      { color: "#ff5c4d", name: "Fire Engine", desc: "2.3x on Structure Fires, 1.35x on Collapse" },
      { color: "#38bdf8", name: "MedEvac", desc: "Fastest speed • 2.4x on Medical Crises" },
      { color: "#fbbf24", name: "Heavy Hazmat", desc: "2.4x on Hazmat Leaks, 2.1x on Collapse" }
    ];
    unitRows.forEach((u, i) => {
      const ry = 182 + i * 44;
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.arc(colLeft + 8, ry - 2, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(u.name, colLeft + 24, ry + 2);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText(u.desc, colLeft + 24, ry + 20);
    });

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText("2. READ THE BARS", colLeft, 336);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText("• Yellow/Red bar: Time left before call fails.", colLeft, 360);
    ctx.fillText("• Green bar: Rescue progress while units work.", colLeft, 382);
    ctx.fillText("• CRITICAL calls give bonus points & higher urgency.", colLeft, 404);

    // Right column: Controls & Strategy
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText("3. CONTROLS", colRight, 152);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px Segoe UI, sans-serif";
    const controls = [
      "Left-Click Unit (or keys 1–4): Select team",
      "Left-Click Emergency: Dispatch selected team",
      "Right-Click Map: Stage unit anywhere on field",
      "Left-Click HQ: Recall selected unit to base",
      "Tab: Cycle to next idle unit",
      "Space / Esc: Pause or resume game",
      "R: Restart level  •  M: Toggle sound"
    ];
    controls.forEach((line, i) => {
      ctx.fillText(`• ${line}`, colRight, 180 + i * 24);
    });

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText("4. COMMAND TIPS", colRight, 366);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText("• Stack multiple teams on one call to rescue faster.", colRight, 390);
    ctx.fillText("• Re-assign units mid-mission if a closer call hits.", colRight, 412);

    // Footer buttons
    drawButton({
      id: "howtoBack",
      x: WIDTH / 2 - 190,
      y: 438,
      w: 170,
      h: 40,
      label: howtoReturnState === "paused" ? "BACK TO PAUSE" : "BACK TO MENU",
      variant: "secondary",
      fontSize: 13,
      onClick: () => stateManager.setState(howtoReturnState)
    });

    drawButton({
      id: "howtoPlayNow",
      x: WIDTH / 2 + 20,
      y: 438,
      w: 170,
      h: 40,
      label: howtoReturnState === "paused" ? "RESUME MISSION" : "START CAMPAIGN",
      variant: "primary",
      fontSize: 13,
      onClick: () => {
        if (howtoReturnState === "paused") {
          stateManager.setState("playing");
        } else {
          startLevel(0, false);
        }
      }
    });
  }

  // 3. PLAYING
  function updatePlaying(dt) {
    updateEffects(dt);

    const lvl = LEVELS[currentLevelIndex];
    levelTime += dt;

    // Spawn scheduled emergencies
    while (pendingSpawns.length > 0 && pendingSpawns[0].time <= levelTime) {
      const next = pendingSpawns.shift();
      emergencies.push({
        id: next.id,
        x: next.x,
        y: next.y,
        type: next.type,
        meta: DATA.emergencyTypes[next.type],
        work: next.work,
        progress: 0,
        duration: next.duration,
        timeLeft: next.duration,
        critical: next.critical,
        pulse: 0
      });
      AudioFX.spawn(next.critical);
    }

    // Update teams
    for (const team of teams) {
      if (team.state === "moving") {
        if (team.targetEmergencyId !== null) {
          const targetEm = emergencies.find((e) => e.id === team.targetEmergencyId);
          if (!targetEm) {
            team.state = "idle";
            team.targetEmergencyId = null;
            team.targetX = null;
            team.targetY = null;
            continue;
          }
          team.targetX = targetEm.x;
          team.targetY = targetEm.y;
        }

        const dx = team.targetX - team.x;
        const dy = team.targetY - team.y;
        const d = Math.hypot(dx, dy);
        const arrivalRadius = team.targetEmergencyId !== null ? 18 : 5;

        if (d <= arrivalRadius) {
          if (team.targetEmergencyId !== null) {
            team.state = "working";
          } else {
            team.x = team.targetX;
            team.y = team.targetY;
            team.state = "idle";
            team.targetX = null;
            team.targetY = null;
          }
        } else {
          team.angle = Math.atan2(dy, dx);
          const step = Math.min(d, team.spec.speed * dt);
          team.x += (dx / d) * step;
          team.y += (dy / d) * step;
        }
      } else if (team.state === "working") {
        const targetEm = emergencies.find((e) => e.id === team.targetEmergencyId);
        if (!targetEm) {
          team.state = "idle";
          team.targetEmergencyId = null;
          team.targetX = null;
          team.targetY = null;
        } else {
          team.angle = Math.atan2(targetEm.y - team.y, targetEm.x - team.x);
        }
      }
    }

    // Update emergencies
    for (let i = emergencies.length - 1; i >= 0; i--) {
      const em = emergencies[i];
      em.pulse += dt * (em.critical ? 5.5 : 3.2);

      const workers = teams.filter(
        (t) => t.state === "working" && t.targetEmergencyId === em.id
      );

      if (workers.length > 0) {
        let totalRate = 0;
        for (const w of workers) {
          const mult = w.spec.bonusTypes[em.type] || 1.0;
          totalRate += w.spec.baseWork * mult;
        }
        em.progress += totalRate * dt;
      }

      const timerRate = workers.length > 0 ? 0.55 : 1.0;
      em.timeLeft -= dt * timerRate;

      if (em.progress >= em.work) {
        const bonus = Math.round(em.timeLeft * 6) + (em.critical ? 120 : 0);
        const gained = 100 + Math.max(0, bonus);
        levelScore += gained;
        totalScore += gained;
        rescuedCount += 1;

        for (const w of workers) {
          w.state = "idle";
          w.targetEmergencyId = null;
          w.targetX = null;
          w.targetY = null;
        }

        addParticles(em.x, em.y, em.meta.color, 18);
        addPopup(em.x, em.y - 16, `+${gained} RESCUED`, "#4ade80");
        AudioFX.rescue();
        emergencies.splice(i, 1);
        continue;
      }

      if (em.timeLeft <= 0) {
        stability = Math.max(0, stability - lvl.failPenalty);
        failedCount += 1;
        shakeTimer = 0.28;

        for (const t of teams) {
          if (t.targetEmergencyId === em.id) {
            t.state = "idle";
            t.targetEmergencyId = null;
            t.targetX = null;
            t.targetY = null;
          }
        }

        addParticles(em.x, em.y, "#ef4444", 16);
        addPopup(em.x, em.y - 16, `-${lvl.failPenalty}% STABILITY`, "#f87171");
        AudioFX.fail();
        emergencies.splice(i, 1);

        if (stability <= 0) {
          stateManager.setState("gameover");
          return;
        }
      }
    }

    refreshHoveredEmergency();

    if (pendingSpawns.length === 0 && emergencies.length === 0 && stability > 0) {
      const stabilityBonus = Math.round(stability * 5);
      levelScore += stabilityBonus;
      totalScore += stabilityBonus;
      AudioFX.win();
      stateManager.setState(currentLevelIndex < LEVELS.length - 1 ? "levelcomplete" : "win");
    }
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
          id: "pauseHowto",
          label: "HOW TO PLAY",
          variant: "secondary",
          onClick: () => {
            howtoReturnState = "paused";
            stateManager.setState("howto");
          }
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
      `SECTOR ${currentLevelIndex + 1} SECURED`,
      LEVELS[currentLevelIndex].name,
      "#38bdf8",
      [
        { label: "Rescued", value: `${rescuedCount}` },
        { label: "Missed", value: `${failedCount}` },
        { label: "Stability Bonus", value: `+${Math.round(stability * 5)}` },
        { label: "Total Score", value: `${totalScore}` }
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
          onClick: () => startLevel(currentLevelIndex, false)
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
      "CITY STABILITY LOST",
      `${LEVELS[currentLevelIndex].name} overwhelmed`,
      "#f87171",
      [
        { label: "Rescued", value: `${rescuedCount}` },
        { label: "Missed", value: `${failedCount}` },
        { label: "Score", value: `${totalScore}` }
      ],
      [
        {
          id: "retryLevel",
          label: "RETRY LEVEL",
          variant: "primary",
          onClick: () => startLevel(currentLevelIndex, false)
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
    const rank =
      totalScore >= 7500 ? "S" : totalScore >= 6000 ? "A" : totalScore >= 4500 ? "B" : "C";
    drawModalCard(
      "ALL SECTORS SAVED!",
      "You are Rescue Commander",
      "#4ade80",
      [
        { label: "Final Score", value: `${totalScore}` },
        { label: "Commander Rank", value: rank },
        { label: "Final Stability", value: `${Math.round(stability)}%` }
      ],
      [
        {
          id: "playAgain",
          label: "PLAY AGAIN",
          variant: "primary",
          onClick: () => startLevel(0, false)
        },
        {
          id: "winMenu",
          label: "MAIN MENU",
          variant: "secondary",
          onClick: () => stateManager.setState("menu")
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
    AudioFX.ensure();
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

    // Right-click stages selected team at map point
    if (e.button === 2) {
      const sel = teams.find((t) => t.id === selectedTeamId);
      if (sel && pt.y >= MAP_TOP && pt.y <= MAP_BOTTOM) {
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

    // Left-click emergency to dispatch selected team
    const sel = teams.find((t) => t.id === selectedTeamId);
    for (const em of emergencies) {
      if (dist(pt.x, pt.y, em.x, em.y) <= 26) {
        if (sel) {
          dispatchTeamToEmergency(sel, em);
        }
        return;
      }
    }

    // Left-click HQ to recall selected team
    const hq = LEVELS[currentLevelIndex].hq;
    if (sel && dist(pt.x, pt.y, hq.x, hq.y) <= 34) {
      recallTeamToHQ(sel);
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
      return;
    }

    if (st === "playing") {
      if (e.key >= "1" && e.key <= "4") {
        const idx = Number(e.key) - 1;
        if (teams[idx]) selectedTeamId = teams[idx].id;
      } else if (e.key === " " || e.key === "Escape") {
        e.preventDefault();
        stateManager.setState("paused");
      } else if (e.key === "r" || e.key === "R") {
        startLevel(currentLevelIndex, false);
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
      if (e.key === " " || e.key === "Escape") {
        e.preventDefault();
        stateManager.setState("playing");
      } else if (e.key === "r" || e.key === "R") {
        startLevel(currentLevelIndex, false);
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
