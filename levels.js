(function () {
  "use strict";

  const SEVERITY_COUNTDOWNS = { 1: 25, 2: 20, 3: 16 };
  const SEVERITY_WORK = { 1: 80, 2: 95, 3: 110 };

  function makeEmergency(time, site, type, severity, requiredTeams) {
    const em = {
      time,
      site, // 0..7 index into RESCUE_DATA.sites
      type, // "fire" | "medical" | "collapse" | "hazmat"
      severity, // 1 | 2 | 3
      countdown: SEVERITY_COUNTDOWNS[severity],
      work: SEVERITY_WORK[severity]
    };
    if (Array.isArray(requiredTeams) && requiredTeams.length > 0) {
      em.requiredTeams = requiredTeams.slice();
    }
    return em;
  }

  const LEVELS = [
    {
      id: 1,
      name: "First Call",
      timeLimit: 120,
      rescueTarget: 4,
      casualtyLimit: 3,
      teamCounts: { fire: 1, medic: 1, heavy: 1 },
      supplyLimit: 99,
      switches: {
        hazmatEnabled: false,
        criticalAlerts: true,
        doubleSpawns: false,
        fastTimers: false,
        guidedHints: true
      },
      emergencies: [
        makeEmergency(1.0,  0, "fire",     1),
        makeEmergency(14.0, 2, "medical",  1),
        makeEmergency(27.0, 6, "collapse", 2),
        makeEmergency(38.0, 4, "fire",     3),
        makeEmergency(39.0, 1, "medical",  1)
      ]
    },
    {
      id: 2,
      name: "River Divide",
      timeLimit: 95,
      rescueTarget: 7,
      casualtyLimit: 3,
      teamCounts: { fire: 1, medic: 1, heavy: 1 },
      supplyLimit: 16,
      switches: {
        hazmatEnabled: true,
        criticalAlerts: true,
        doubleSpawns: false,
        fastTimers: false,
        riverDivide: true
      },
      emergencies: [
        makeEmergency(1.0,  7, "hazmat",   1),
        makeEmergency(4.0,  3, "fire",     1),
        makeEmergency(9.5,  2, "medical",  2),
        makeEmergency(14.0, 4, "collapse", 2),
        makeEmergency(19.0, 5, "hazmat",   3),
        makeEmergency(23.0, 0, "fire",     2),
        makeEmergency(29.0, 6, "medical",  3),
        makeEmergency(34.0, 2, "collapse", 2)
      ]
    },
    {
      id: 3,
      name: "Flood Alert",
      timeLimit: 100,
      rescueTarget: 6,
      casualtyLimit: 3,
      teamCounts: { fire: 2, medic: 1, heavy: 1 },
      supplyLimit: 15,
      switches: {
        hazmatEnabled: true,
        criticalAlerts: true,
        doubleSpawns: true,
        fastTimers: false,
        riverDivide: true,
        floodAlert: true
      },
      emergencies: [
        makeEmergency(1.0,  0, "medical",  1),
        makeEmergency(2.5,  2, "fire",     2),
        makeEmergency(6.5,  6, "collapse", 2),
        makeEmergency(10.5, 7, "hazmat",   3),
        makeEmergency(13.5, 1, "medical",  3),
        makeEmergency(18.0, 3, "fire",     2),
        makeEmergency(22.5, 4, "medical",  2),
        makeEmergency(27.0, 5, "hazmat",   3)
      ]
    },
    {
      id: 4,
      name: "Blackout",
      timeLimit: 105,
      rescueTarget: 7,
      casualtyLimit: 3,
      teamCounts: { fire: 2, medic: 2, heavy: 1 },
      supplyLimit: 16,
      switches: {
        hazmatEnabled: true,
        criticalAlerts: true,
        doubleSpawns: true,
        fastTimers: false,
        riverDivide: true,
        blackout: true
      },
      emergencies: [
        makeEmergency(1.0,  0, "fire",     1),
        makeEmergency(2.5,  7, "hazmat",   2),
        makeEmergency(6.0,  1, "medical",  2),
        makeEmergency(10.0, 5, "fire",     2),
        makeEmergency(14.0, 4, "collapse", 3),
        makeEmergency(18.0, 3, "medical",  2),
        makeEmergency(22.0, 2, "fire",     3),
        makeEmergency(26.0, 6, "hazmat",   2),
        makeEmergency(30.5, 0, "medical",  2),
        makeEmergency(35.0, 7, "collapse", 3)
      ]
    },
    {
      id: 5,
      name: "City Crisis",
      timeLimit: 120,
      rescueTarget: 8,
      casualtyLimit: 4,
      teamCounts: { fire: 2, medic: 2, heavy: 2 },
      supplyLimit: 26,
      switches: {
        hazmatEnabled: true,
        criticalAlerts: true,
        doubleSpawns: true,
        fastTimers: true,
        riverDivide: true,
        floodAlert: true,
        blackout: true,
        escalation: true
      },
      emergencies: [
        makeEmergency(1.0,  0, "fire",     1),
        makeEmergency(2.5,  2, "medical",  2),
        makeEmergency(6.0,  7, "hazmat",   3, ["heavy", "medic"]),
        makeEmergency(10.5, 4, "collapse", 2),
        makeEmergency(14.5, 3, "fire",     3, ["fire", "medic"]),
        makeEmergency(19.0, 1, "medical",  1),
        makeEmergency(23.5, 5, "hazmat",   2),
        makeEmergency(28.0, 6, "collapse", 3, ["fire", "heavy"]),
        makeEmergency(32.5, 0, "fire",     2),
        makeEmergency(37.0, 2, "medical",  2)
      ]
    }
  ];

  /**
   * Returns a fresh, deeply-cloned level state for clean resets and replays.
   */
  function loadLevel(index) {
    const safeIdx = Math.max(0, Math.min(LEVELS.length - 1, Number(index) || 0));
    const src = LEVELS[safeIdx];
    return {
      index: safeIdx,
      id: src.id,
      name: src.name,
      hq: { x: 98, y: 458 },
      timeLimit: src.timeLimit,
      timeRemaining: src.timeLimit,
      rescueTarget: src.rescueTarget,
      casualtyLimit: src.casualtyLimit,
      teamCounts: {
        fire: src.teamCounts.fire,
        medic: src.teamCounts.medic,
        heavy: src.teamCounts.heavy
      },
      supplyLimit: src.supplyLimit,
      suppliesLeft: src.supplyLimit,
      switches: { ...src.switches },
      emergencies: src.emergencies
        .map((e, i) => ({
          id: i + 1,
          time: e.time,
          site: e.site,
          type: e.type,
          severity: e.severity,
          countdown: e.countdown,
          work: e.work,
          requiredTeams: e.requiredTeams ? e.requiredTeams.slice() : null
        }))
        .sort((a, b) => a.time - b.time)
    };
  }

  window.loadLevel = loadLevel;

  window.RESCUE_DATA = {
    severityCountdowns: { ...SEVERITY_COUNTDOWNS },

    // Layout bounds inside the 960x540 logical canvas
    layout: {
      topHudHeight: 52,
      panelWidth: 224,
      panelX: 736,
      mapLeft: 12,
      mapTop: 64,
      mapRight: 724,
      mapBottom: 528
    },

    // Headquarters located clearly at the bottom-left of the city map
    hq: { x: 98, y: 458, label: "HEADQUARTERS" },

    // Eight fixed emergency sites spread cleanly across the playable city map
    sites: [
      { id: 1, name: "North Apartments", x: 132, y: 126 },
      { id: 2, name: "Oakwood Park",     x: 368, y: 132 },
      { id: 3, name: "East Plaza",       x: 616, y: 126 },
      { id: 4, name: "Metro Station",    x: 244, y: 282 },
      { id: 5, name: "Central Tower",    x: 472, y: 274 },
      { id: 6, name: "East Depot",       x: 650, y: 298 },
      { id: 7, name: "South Market",     x: 342, y: 450 },
      { id: 8, name: "Industrial Plant", x: 604, y: 454 }
    ],

    // Static top-down city geometry inside the playable map area
    city: {
      roadsV: [
        { x: 190, w: 34 },
        { x: 416, w: 34 },
        { x: 540, w: 28 }
      ],
      roadsH: [
        { y: 196, h: 32 },
        { y: 356, h: 32 }
      ],
      park: { x: 242, y: 78, w: 158, h: 102, label: "OAKWOOD PARK" },
      blocks: [
        { x: 30,  y: 78,  w: 144, h: 102 },
        { x: 468, y: 78,  w: 56,  h: 102 },
        { x: 584, y: 78,  w: 122, h: 102 },
        { x: 30,  y: 244, w: 144, h: 96 },
        { x: 242, y: 244, w: 158, h: 96 },
        { x: 468, y: 244, w: 56,  h: 96 },
        { x: 584, y: 244, w: 122, h: 96 },
        { x: 242, y: 404, w: 158, h: 106 },
        { x: 468, y: 404, w: 56,  h: 106 },
        { x: 584, y: 404, w: 122, h: 106 }
      ]
    },

    teamTypes: {
      fire: {
        id: "fire",
        name: "Fire",
        short: "FIRE",
        keyHint: "1",
        color: "#ef4444",
        glow: "rgba(239, 68, 68, 0.35)",
        speed: 220,
        baseWork: 18,
        bonusTypes: { fire: 2.3, collapse: 1.35 }
      },
      medic: {
        id: "medic",
        name: "Medical",
        short: "MED",
        keyHint: "2",
        color: "#f8fafc",
        glow: "rgba(248, 250, 252, 0.32)",
        speed: 220,
        baseWork: 18,
        bonusTypes: { medical: 2.4 }
      },
      heavy: {
        id: "heavy",
        name: "Rescue",
        short: "RESCUE",
        keyHint: "3",
        color: "#3b82f6",
        glow: "rgba(59, 130, 246, 0.35)",
        speed: 220,
        baseWork: 20,
        bonusTypes: { hazmat: 2.4, collapse: 2.1 }
      }
    },

    emergencyTypes: {
      fire: {
        id: "fire",
        label: "Structure Fire",
        short: "FIRE",
        color: "#ff6b4a",
        bestTeam: "fire"
      },
      medical: {
        id: "medical",
        label: "Medical Crisis",
        short: "MED",
        color: "#38bdf8",
        bestTeam: "medic"
      },
      collapse: {
        id: "collapse",
        label: "Building Collapse",
        short: "COLLAPSE",
        color: "#f59e0b",
        bestTeam: "heavy"
      },
      hazmat: {
        id: "hazmat",
        label: "Hazmat Leak",
        short: "HAZMAT",
        color: "#a3e635",
        bestTeam: "heavy"
      }
    },

    levels: LEVELS,
    loadLevel
  };
})();
