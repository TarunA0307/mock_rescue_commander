window.RESCUE_DATA = {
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
  // (none overlap the top HUD bar y<52, right command panel x>736, or HQ)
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
      // Top row
      { x: 30,  y: 78,  w: 144, h: 102 },
      { x: 468, y: 78,  w: 56,  h: 102 },
      { x: 584, y: 78,  w: 122, h: 102 },
      // Middle row
      { x: 30,  y: 244, w: 144, h: 96 },
      { x: 242, y: 244, w: 158, h: 96 },
      { x: 468, y: 244, w: 56,  h: 96 },
      { x: 584, y: 244, w: 122, h: 96 },
      // Bottom row (left block reserved for Headquarters)
      { x: 242, y: 404, w: 158, h: 106 },
      { x: 468, y: 404, w: 56,  h: 106 },
      { x: 584, y: 404, w: 122, h: 106 }
    ]
  },

  teamTypes: {
    fire: {
      id: "fire",
      name: "Fire Engine",
      short: "FIRE",
      keyHint: "1",
      color: "#ff5c4d",
      glow: "rgba(255, 92, 77, 0.35)",
      speed: 145,
      baseWork: 18,
      bonusTypes: { fire: 2.3, collapse: 1.35 }
    },
    medic: {
      id: "medic",
      name: "Medical Unit",
      short: "MED",
      keyHint: "2",
      color: "#38bdf8",
      glow: "rgba(56, 189, 248, 0.35)",
      speed: 165,
      baseWork: 18,
      bonusTypes: { medical: 2.4 }
    },
    heavy: {
      id: "heavy",
      name: "Rescue Squad",
      short: "RESCUE",
      keyHint: "3",
      color: "#fbbf24",
      glow: "rgba(251, 191, 36, 0.35)",
      speed: 125,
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

  levels: [
    {
      id: 1,
      name: "Downtown First Response",
      subtitle: "Match units to emergencies. Speed and priority matter.",
      hq: { x: 98, y: 458 },
      maxStability: 100,
      failPenalty: 25,
      teams: [
        { type: "fire", callsign: "Fire Engine" },
        { type: "medic", callsign: "Medical Unit" },
        { type: "heavy", callsign: "Rescue Squad" }
      ],
      emergencies: [
        { time: 1.0,  siteIndex: 0, type: "fire",     work: 85, duration: 24, critical: false },
        { time: 4.0,  siteIndex: 2, type: "medical",  work: 80, duration: 24, critical: false },
        { time: 10.0, siteIndex: 6, type: "medical",  work: 85, duration: 23, critical: false },
        { time: 14.0, siteIndex: 7, type: "fire",     work: 90, duration: 23, critical: false },
        { time: 20.0, siteIndex: 1, type: "fire",     work: 95, duration: 22, critical: true },
        { time: 23.0, siteIndex: 4, type: "collapse", work: 90, duration: 23, critical: false }
      ]
    },
    {
      id: 2,
      name: "Industrial District",
      subtitle: "Watch hazmat leaks and prioritize short-timer calls.",
      hq: { x: 98, y: 458 },
      maxStability: 100,
      failPenalty: 25,
      teams: [
        { type: "fire", callsign: "Fire Engine" },
        { type: "medic", callsign: "Medical Unit" },
        { type: "heavy", callsign: "Rescue Squad" }
      ],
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
      teams: [
        { type: "fire", callsign: "Fire Engine" },
        { type: "medic", callsign: "Medical Unit" },
        { type: "heavy", callsign: "Rescue Squad" }
      ],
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
      teams: [
        { type: "fire", callsign: "Fire Engine 1" },
        { type: "medic", callsign: "Medical Unit" },
        { type: "heavy", callsign: "Rescue Squad" },
        { type: "fire", callsign: "Fire Engine 2" }
      ],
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
      teams: [
        { type: "fire", callsign: "Fire Engine" },
        { type: "medic", callsign: "Medical 1" },
        { type: "heavy", callsign: "Rescue Squad" },
        { type: "medic", callsign: "Medical 2" }
      ],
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
