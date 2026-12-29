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

  // --- Game State ---
  let screen = "title"; // "title" | "playing" | "levelComplete" | "gameover" | "victory"
  let paused = false;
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
  let hoverPos = { x: -100, y: -100 };
  let hoveredEmergencyId = null;
  let shakeTimer = 0;
  let buttons = []; // interactive UI hitboxes recalculated per frame

  // --- Helpers ---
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
    paused = false;
    shakeTimer = 0;
    particles = [];
    popups = [];
    emergencies = [];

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
        state: "idle", // "idle" | "moving" | "working"
        targetX: null,
        targetY: null,
        targetEmergencyId: null,
        angle: 0
      };
    });

    selectedTeamId = teams.length > 0 ? teams[0].id : null;
    screen = "playing";
  }

  function dispatchTeamToEmergency(team, emergency) {
    if (!team || !emergency) return;
    team.targetEmergencyId = emergency.id;
    team.targetX = emergency.x;
    team.targetY = emergency.y;

    if (dist(team.x, team.y, emergency.x, emergency.y) <= 18) {
      team.state = "working";
    } else {
      team.state = "moving";
    }
    AudioFX.dispatch();

    // Auto-select next idle team if available for rapid multi-dispatch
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

  // --- Update Loop ---
  function update(dt) {
    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    // Update particles & popups even on transitions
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

    if (screen !== "playing" || paused) return;

    const lvl = LEVELS[currentLevelIndex];
    levelTime += dt;

    // 1. Spawn scheduled emergencies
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

    // 2. Update teams
    for (const team of teams) {
      if (team.state === "moving") {
        // If target emergency already resolved/failed, stop on-site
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

    // 3. Update emergencies
    for (let i = emergencies.length - 1; i >= 0; i--) {
      const em = emergencies[i];
      em.pulse += dt * (em.critical ? 5.5 : 3.2);

      // Work contributed by teams on-site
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

      // Countdown timer (slowed slightly while actively being worked on)
      const timerRate = workers.length > 0 ? 0.55 : 1.0;
      em.timeLeft -= dt * timerRate;

      if (em.progress >= em.work) {
        // Rescued!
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
        // Failed!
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
          screen = "gameover";
          return;
        }
      }
    }

    // 4. Check level win
    if (pendingSpawns.length === 0 && emergencies.length === 0 && stability > 0) {
      const stabilityBonus = Math.round(stability * 5);
      levelScore += stabilityBonus;
      totalScore += stabilityBonus;
      AudioFX.win();
      if (currentLevelIndex < LEVELS.length - 1) {
        screen = "levelComplete";
      } else {
        screen = "victory";
      }
    }
  }

  // --- Rendering ---
  function render() {
    buttons = [];
    ctx.save();

    // Navy background
    ctx.fillStyle = "#0a192f";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (shakeTimer > 0) {
      const mag = (shakeTimer / 0.28) * 5;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    if (screen === "title") {
      renderTitleScreen();
      ctx.restore();
      return;
    }

    renderMap();
    renderDispatchLines();
    renderEmergencies();
    renderTeams();
    renderParticlesAndPopups();
    renderTopHUD();
    renderBottomTeamBar();

    if (paused && screen === "playing") {
      renderPauseOverlay();
    } else if (screen === "levelComplete") {
      renderEndOverlay(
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
            primary: true,
            action: () => startLevel(currentLevelIndex + 1, true)
          },
          {
            id: "retryLevel",
            label: "REPLAY",
            primary: false,
            action: () => startLevel(currentLevelIndex, false)
          }
        ]
      );
    } else if (screen === "gameover") {
      renderEndOverlay(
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
            primary: true,
            action: () => startLevel(currentLevelIndex, false)
          },
          {
            id: "mainMenu",
            label: "MAIN MENU",
            primary: false,
            action: () => {
              screen = "title";
            }
          }
        ]
      );
    } else if (screen === "victory") {
      const rank = totalScore >= 7500 ? "S" : totalScore >= 6000 ? "A" : totalScore >= 4500 ? "B" : "C";
      renderEndOverlay(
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
            primary: true,
            action: () => startLevel(0, false)
          },
          {
            id: "mainMenu",
            label: "MAIN MENU",
            primary: false,
            action: () => {
              screen = "title";
            }
          }
        ]
      );
    }

    ctx.restore();
  }

  function renderMap() {
    const lvl = LEVELS[currentLevelIndex];

    // Map frame background
    ctx.fillStyle = "#0b1c36";
    ctx.fillRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);

    // Subtle tactical grid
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

    // Zones (water, city blocks, bridges)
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

    // Map outer border
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MAP_LEFT, MAP_TOP, MAP_RIGHT - MAP_LEFT, MAP_BOTTOM - MAP_TOP);

    // HQ Command Pad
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

  function renderDispatchLines() {
    // Active routes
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

    // Hover preview line for selected team
    const sel = teams.find((t) => t.id === selectedTeamId);
    if (sel && hoveredEmergencyId !== null && screen === "playing" && !paused) {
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

        // ETA tooltip near midpoint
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

  function renderEmergencies() {
    for (const em of emergencies) {
      const isHovered = em.id === hoveredEmergencyId;
      const pulseR = 20 + Math.sin(em.pulse) * 4 + (em.critical ? 3 : 0);

      // Outer pulse ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(em.x, em.y, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = em.meta.color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = em.critical ? 3 : 2;
      ctx.stroke();
      ctx.restore();

      // Core beacon
      ctx.save();
      ctx.beginPath();
      ctx.arc(em.x, em.y, isHovered ? 18 : 16, 0, Math.PI * 2);
      ctx.fillStyle = "#0e2240";
      ctx.fill();
      ctx.lineWidth = isHovered ? 3 : 2;
      ctx.strokeStyle = em.critical ? "#ffffff" : em.meta.color;
      ctx.stroke();

      // Type badge
      ctx.fillStyle = em.meta.color;
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(em.meta.short, em.x, em.y + 3.5);

      if (em.critical) {
        ctx.fillStyle = "#ef4444";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.fillText("CRITICAL", em.x, em.y - 23);
      }

      // Urgency bar (timeLeft)
      const barW = 46;
      const barX = em.x - barW / 2;
      const timeRatio = clamp(em.timeLeft / em.duration, 0, 1);
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(barX, em.y + 21, barW, 5);
      ctx.fillStyle = timeRatio > 0.4 ? "#facc15" : "#ef4444";
      ctx.fillRect(barX, em.y + 21, barW * timeRatio, 5);

      // Rescue progress bar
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

  function renderTeams() {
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

      // Glow
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fillStyle = team.spec.glow;
      ctx.fill();

      // Unit body
      ctx.rotate(team.angle);
      ctx.fillStyle = team.spec.color;
      drawRoundedRect(-10, -7, 20, 14, 4);
      ctx.fill();
      ctx.strokeStyle = "#081124";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Direction nose
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(6, -3, 3, 6);
      ctx.restore();

      // Unit number tag
      ctx.save();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${team.id}`, team.x, team.y - 16);
      ctx.restore();
    }
  }

  function renderParticlesAndPopups() {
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

  function renderTopHUD() {
    const lvl = LEVELS[currentLevelIndex];
    ctx.fillStyle = "#071326";
    ctx.fillRect(0, 0, WIDTH, 48);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.2)";
    ctx.beginPath();
    ctx.moveTo(0, 48);
    ctx.lineTo(WIDTH, 48);
    ctx.stroke();

    // Level Title
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`LEVEL ${lvl.id}/5`, 18, 20);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 14px Segoe UI, sans-serif";
    ctx.fillText(lvl.name, 18, 38);

    // Stability Bar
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

    // Calls Remaining & Score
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

    // Top-right HUD Buttons
    addHUDButton("pauseBtn", 735, 10, 66, 28, paused ? "RESUME" : "PAUSE", () => {
      paused = !paused;
    });
    addHUDButton("muteBtn", 808, 10, 64, 28, AudioFX.muted ? "UNMUTE" : "MUTE", () => {
      AudioFX.muted = !AudioFX.muted;
    });
    addHUDButton("restartBtn", 879, 10, 65, 28, "RESTART", () => {
      startLevel(currentLevelIndex, false);
    });
  }

  function addHUDButton(id, x, y, w, h, label, action) {
    ctx.fillStyle = "#112545";
    drawRoundedRect(x, y, w, h, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x + w / 2, y + 18);

    buttons.push({ id, x, y, w, h, action });
  }

  function renderBottomTeamBar() {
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

      ctx.fillStyle = isSelected ? "#16325c" : "#0e203d";
      drawRoundedRect(x, y, cardW, h, 7);
      ctx.fill();
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.strokeStyle = isSelected ? "#ffffff" : "rgba(56, 189, 248, 0.25)";
      ctx.stroke();

      // Color bar
      ctx.fillStyle = team.spec.color;
      drawRoundedRect(x + 8, y + 10, 6, 40, 3);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(`[${team.id}] ${team.callsign}`, x + 22, y + 25);

      const statusLabel =
        team.state === "idle"
          ? "READY"
          : team.state === "moving"
          ? "EN ROUTE"
          : "ON SITE";
      const statusColor =
        team.state === "idle"
          ? "#4ade80"
          : team.state === "moving"
          ? "#facc15"
          : "#38bdf8";

      ctx.fillStyle = statusColor;
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.fillText(`${team.spec.short} • ${statusLabel}`, x + 22, y + 44);

      buttons.push({
        id: `team-${team.id}`,
        x,
        y,
        w: cardW,
        h,
        action: () => {
          selectedTeamId = team.id;
        }
      });
    });

    // Quick controls hint on the right
    ctx.textAlign = "right";
    ctx.fillStyle = "#64748b";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillText("Click unit (or 1-4) -> Click emergency to dispatch", WIDTH - 18, 496);
    ctx.fillText("Right-click: stage / Space: pause / Tab: cycle idle", WIDTH - 18, 516);
  }

  function renderTitleScreen() {
    // Subtle tactical grid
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

    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.fillText("TACTICAL DISPATCH STRATEGY", WIDTH / 2, 74);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 46px Segoe UI, sans-serif";
    ctx.fillText("RESCUE COMMANDER", WIDTH / 2, 124);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "15px Segoe UI, sans-serif";
    ctx.fillText(
      "Prioritize rescue teams across simultaneous emergencies through 5 escalating sectors.",
      WIDTH / 2,
      158
    );

    // Legend Card
    ctx.fillStyle = "rgba(15, 34, 66, 0.85)";
    drawRoundedRect(130, 186, 700, 118, 10);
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
      ctx.arc(cx, 218, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(item.title, cx, 248);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText(item.desc, cx, 270);
    });

    // Primary Start Button
    const startBtn = { x: WIDTH / 2 - 110, y: 332, w: 220, h: 46 };
    ctx.fillStyle = "#0284c7";
    drawRoundedRect(startBtn.x, startBtn.y, startBtn.w, startBtn.h, 8);
    ctx.fill();
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px Segoe UI, sans-serif";
    ctx.fillText("START CAMPAIGN", WIDTH / 2, startBtn.y + 29);
    buttons.push({
      id: "startCampaign",
      ...startBtn,
      action: () => startLevel(0, false)
    });

    // Level Select Row
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText("OR JUMP TO SECTOR:", WIDTH / 2, 412);

    LEVELS.forEach((lvl, idx) => {
      const bw = 136;
      const bgap = 12;
      const bx = (WIDTH - (5 * bw + 4 * bgap)) / 2 + idx * (bw + bgap);
      const by = 428;
      const bh = 44;

      ctx.fillStyle = "#112545";
      drawRoundedRect(bx, by, bw, bh, 6);
      ctx.fill();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.fillText(`SECTOR ${lvl.id}`, bx + bw / 2, by + 20);
      ctx.fillStyle = "#7dd3fc";
      ctx.font = "10px Segoe UI, sans-serif";
      ctx.fillText(lvl.name.split(" ")[0], bx + bw / 2, by + 35);

      buttons.push({
        id: `lvl-${lvl.id}`,
        x: bx,
        y: by,
        w: bw,
        h: bh,
        action: () => startLevel(idx, false)
      });
    });
  }

  function renderPauseOverlay() {
    ctx.fillStyle = "rgba(6, 15, 31, 0.72)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 34px Segoe UI, sans-serif";
    ctx.fillText("PAUSED", WIDTH / 2, HEIGHT / 2 - 12);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "15px Segoe UI, sans-serif";
    ctx.fillText("Press SPACE or click RESUME to continue", WIDTH / 2, HEIGHT / 2 + 22);
  }

  function renderEndOverlay(title, subtitle, accent, stats, actionButtons) {
    ctx.fillStyle = "rgba(6, 15, 31, 0.82)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const cardW = 460;
    const cardH = 290;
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

    // Stats rows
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

    // Action buttons
    const bw = 165;
    const bgap = 18;
    const startX = WIDTH / 2 - (actionButtons.length * bw + (actionButtons.length - 1) * bgap) / 2;
    const by = cy + cardH - 64;

    actionButtons.forEach((btn, idx) => {
      const bx = startX + idx * (bw + bgap);
      ctx.fillStyle = btn.primary ? "#0284c7" : "#1e293b";
      drawRoundedRect(bx, by, bw, 40, 7);
      ctx.fill();
      ctx.strokeStyle = btn.primary ? "#7dd3fc" : "#475569";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.fillText(btn.label, bx + bw / 2, by + 25);

      buttons.push({
        id: btn.id,
        x: bx,
        y: by,
        w: bw,
        h: 40,
        action: btn.action
      });
    });
  }

  // --- Input Handling ---
  function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * WIDTH,
      y: ((clientY - rect.top) / rect.height) * HEIGHT
    };
  }

  canvas.addEventListener("mousemove", (e) => {
    hoverPos = getCanvasCoords(e.clientX, e.clientY);
    hoveredEmergencyId = null;
    if (screen === "playing") {
      for (const em of emergencies) {
        if (dist(hoverPos.x, hoverPos.y, em.x, em.y) <= 24) {
          hoveredEmergencyId = em.id;
          break;
        }
      }
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    AudioFX.ensure();
    const pos = getCanvasCoords(e.clientX, e.clientY);

    // Check UI buttons first (reverse order so top-most wins)
    if (e.button === 0) {
      for (let i = buttons.length - 1; i >= 0; i--) {
        const b = buttons[i];
        if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
          b.action();
          return;
        }
      }
    }

    if (screen !== "playing" || paused) return;

    // Right-click stages selected team at map point
    if (e.button === 2) {
      const sel = teams.find((t) => t.id === selectedTeamId);
      if (sel && pos.y >= MAP_TOP && pos.y <= MAP_BOTTOM) {
        moveTeamToPoint(sel, pos.x, pos.y);
      }
      return;
    }

    // Left-click: 1) check if clicking a team on the map
    for (const team of teams) {
      if (dist(pos.x, pos.y, team.x, team.y) <= 18) {
        selectedTeamId = team.id;
        return;
      }
    }

    // 2) check if clicking an emergency
    const sel = teams.find((t) => t.id === selectedTeamId);
    for (const em of emergencies) {
      if (dist(pos.x, pos.y, em.x, em.y) <= 26) {
        if (sel) {
          dispatchTeamToEmergency(sel, em);
        }
        return;
      }
    }

    // 3) check if clicking HQ to recall selected team
    const hq = LEVELS[currentLevelIndex].hq;
    if (sel && dist(pos.x, pos.y, hq.x, hq.y) <= 34) {
      recallTeamToHQ(sel);
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  window.addEventListener("keydown", (e) => {
    if (screen === "title") {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        startLevel(0, false);
      }
      return;
    }

    if (e.key >= "1" && e.key <= "4") {
      const idx = Number(e.key) - 1;
      if (teams[idx]) selectedTeamId = teams[idx].id;
    } else if (e.key === " " && screen === "playing") {
      e.preventDefault();
      paused = !paused;
    } else if (e.key === "r" || e.key === "R") {
      startLevel(currentLevelIndex, false);
    } else if (e.key === "m" || e.key === "M") {
      AudioFX.muted = !AudioFX.muted;
    } else if (e.key === "Tab" && screen === "playing") {
      e.preventDefault();
      const idle = teams.filter((t) => t.state === "idle");
      if (idle.length > 0) {
        const curIdx = idle.findIndex((t) => t.id === selectedTeamId);
        selectedTeamId = idle[(curIdx + 1) % idle.length].id;
      }
    }
  });

  // --- Main Delta-Time Loop ---
  let lastTime = performance.now();
  function loop(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
