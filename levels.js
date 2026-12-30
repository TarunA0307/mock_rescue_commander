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
      emergencies: [
        { time: 1.0,  siteIndex: 7, type: "hazmat",   work: 95,  duration: 25, critical: false },
        { time: 3.5,  siteIndex: 3, type: "fire",     work: 95,  duration: 25, critical: false },
        { time: 9.0,  siteIndex: 2, type: "medical",  work: 85,  duration: 23, critical: false },
        { time: 12.5, siteIndex: 4, type: "collapse", work: 105, duration: 26, critical: false },
        { time: 18.0, siteIndex: 5, type: "hazmat",   work: 100, duration: 23, critical: true },
        { time: 21.0, siteIndex: 0, type: "fire",     work: 95,  duration: 24, critical: false },
        { time: 27.0, siteIndex: 1, type: "medical",  work: 90,  duration: 21, critical: true },
        { time: 30.0, siteIndex: 6, type: "collapse", work: 100, duration: 25, critical: false }
      ]
    },
    {
      id: 3,
      name: "Rush Hour Gridlock",
      subtitle: "Overlapping critical calls across the city.",
      hq: { x: 98, y: 458 },
      maxStability: 100,
      failPenalty: 25,
      teamCounts: { fire: 1, medic: 1, heavy: 1 },
      emergencies: [
        { time: 1.0,  siteIndex: 0, type: "medical",  work: 85,  duration: 21, critical: false },
        { time: 2.5,  siteIndex: 2, type: "fire",     work: 95,  duration: 22, critical: false },
        { time: 5.5,  siteIndex: 6, type: "collapse", work: 105, duration: 24, critical: false },
        { time: 10.5, siteIndex: 7, type: "hazmat",   work: 105, duration: 22, critical: true },
        { time: 13.5, siteIndex: 1, type: "medical",  work: 90,  duration: 19, critical: true },
        { time: 17.0, siteIndex: 3, type: "fire",     work: 95,  duration: 22, critical: false },
        { time: 21.5, siteIndex: 4, type: "medical",  work: 90,  duration: 20, critical: false },
        { time: 25.0, siteIndex: 5, type: "hazmat",   work: 105, duration: 23, critical: false },
        { time: 29.0, siteIndex: 2, type: "collapse", work: 110, duration: 22, critical: true },
        { time: 33.0, siteIndex: 0, type: "fire",     work: 100, duration: 21, critical: false }
      ]
    },
    {
      id: 4,
      name: "Harbor Storm",
      subtitle: "Extra Fire Engine deployed to handle surging crises.",
      hq: { x: 98, y: 458 },
      maxStability: 100,
      failPenalty: 20,
      teamCounts: { fire: 1, medic: 1, heavy: 1 },
      emergencies: [
        { time: 1.0,  siteIndex: 0, type: "fire",     work: 95,  duration: 22, critical: false },
        { time: 2.0,  siteIndex: 7, type: "hazmat",   work: 105, duration: 24, critical: false },
        { time: 4.5,  siteIndex: 1, type: "medical",  work: 85,  duration: 20, critical: false },
        { time: 8.0,  siteIndex: 5, type: "fire",     work: 95,  duration: 22, critical: false },
        { time: 12.0, siteIndex: 4, type: "collapse", work: 115, duration: 22, critical: true },
        { time: 15.0, siteIndex: 3, type: "medical",  work: 90,  duration: 19, critical: true },
        { time: 18.5, siteIndex: 2, type: "fire",     work: 100, duration: 21, critical: false },
        { time: 22.0, siteIndex: 6, type: "hazmat",   work: 105, duration: 23, critical: false },
        { time: 25.0, siteIndex: 0, type: "medical",  work: 90,  duration: 19, critical: false },
        { time: 29.0, siteIndex: 7, type: "collapse", work: 115, duration: 23, critical: true },
        { time: 32.0, siteIndex: 5, type: "fire",     work: 100, duration: 21, critical: false },
        { time: 35.5, siteIndex: 1, type: "medical",  work: 95,  duration: 20, critical: true }
      ]
    },
    {
      id: 5,
      name: "Citywide Blackout",
      subtitle: "Final Crisis: coordinate all teams across all 8 sites.",
      hq: { x: 98, y: 458 },
      maxStability: 100,
      failPenalty: 20,
      teamCounts: { fire: 1, medic: 1, heavy: 1 },
      emergencies: [
        { time: 0.8,  siteIndex: 0, type: "fire",     work: 100, duration: 21, critical: false },
        { time: 1.8,  siteIndex: 2, type: "medical",  work: 90,  duration: 19, critical: false },
        { time: 3.5,  siteIndex: 7, type: "hazmat",   work: 110, duration: 22, critical: true },
        { time: 6.5,  siteIndex: 6, type: "medical",  work: 90,  duration: 19, critical: false },
        { time: 10.0, siteIndex: 4, type: "collapse", work: 120, duration: 23, critical: true },
        { time: 13.0, siteIndex: 3, type: "fire",     work: 100, duration: 20, critical: false },
        { time: 16.0, siteIndex: 1, type: "medical",  work: 90,  duration: 18, critical: true },
        { time: 19.0, siteIndex: 5, type: "collapse", work: 115, duration: 23, critical: false },
        { time: 22.0, siteIndex: 7, type: "hazmat",   work: 110, duration: 21, critical: true },
        { time: 25.0, siteIndex: 0, type: "medical",  work: 95,  duration: 18, critical: false },
        { time: 28.0, siteIndex: 2, type: "fire",     work: 105, duration: 20, critical: true },
        { time: 31.0, siteIndex: 6, type: "medical",  work: 95,  duration: 18, critical: false },
        { time: 34.0, siteIndex: 5, type: "hazmat",   work: 115, duration: 22, critical: true },
        { time: 36.5, siteIndex: 3, type: "fire",     work: 105, duration: 20, critical: false },
        { time: 39.5, siteIndex: 4, type: "collapse", work: 125, duration: 22, critical: true }
      ]
    }
  ]
};
