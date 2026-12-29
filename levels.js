window.RESCUE_DATA = {
  teamTypes: {
    fire: {
      id: "fire",
      name: "Fire Engine",
      short: "FIRE",
      color: "#ff5c4d",
      glow: "rgba(255, 92, 77, 0.35)",
      speed: 145,
      baseWork: 18,
      bonusTypes: { fire: 2.3, collapse: 1.35 }
    },
    medic: {
      id: "medic",
      name: "MedEvac",
      short: "MED",
      color: "#38bdf8",
      glow: "rgba(56, 189, 248, 0.35)",
      speed: 165,
      baseWork: 18,
      bonusTypes: { medical: 2.4 }
    },
    heavy: {
      id: "heavy",
      name: "Heavy Hazmat",
      short: "HAZ",
      color: "#fbbf24",
      glow: "rgba(251, 191, 36, 0.35)",
      speed: 120,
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
      hq: { x: 480, y: 265 },
      maxStability: 100,
      failPenalty: 25,
      teams: [
        { type: "fire", callsign: "Engine 1" },
        { type: "medic", callsign: "Medic 1" }
      ],
      zones: [
        { type: "block", x: 110, y: 100, w: 150, h: 90 },
        { type: "block", x: 700, y: 100, w: 150, h: 90 },
        { type: "block", x: 130, y: 320, w: 160, h: 90 },
        { type: "block", x: 670, y: 320, w: 160, h: 90 }
      ],
      emergencies: [
        { time: 1.0, x: 220, y: 145, type: "fire", work: 85, duration: 24, critical: false },
        { time: 4.0, x: 760, y: 155, type: "medical", work: 80, duration: 24, critical: false },
        { time: 10.0, x: 210, y: 360, type: "medical", work: 85, duration: 23, critical: false },
        { time: 14.0, x: 740, y: 355, type: "fire", work: 90, duration: 23, critical: false },
        { time: 20.0, x: 480, y: 115, type: "fire", work: 95, duration: 22, critical: true },
        { time: 23.0, x: 480, y: 400, type: "medical", work: 90, duration: 22, critical: false }
      ]
    },
    {
      id: 2,
      name: "Industrial District",
      subtitle: "Heavy Hazmat joins the fleet. Watch chemical leaks.",
      hq: { x: 140, y: 260 },
      maxStability: 100,
      failPenalty: 25,
      teams: [
        { type: "fire", callsign: "Engine 1" },
        { type: "medic", callsign: "Medic 1" },
        { type: "heavy", callsign: "Hazmat 1" }
      ],
      zones: [
        { type: "water", x: 440, y: 64, w: 68, h: 388 },
        { type: "bridge", x: 432, y: 145, w: 84, h: 36 },
        { type: "bridge", x: 432, y: 340, w: 84, h: 36 },
        { type: "block", x: 580, y: 105, w: 210, h: 110 },
        { type: "block", x: 590, y: 295, w: 220, h: 110 }
      ],
      emergencies: [
        { time: 1.0, x: 310, y: 140, type: "hazmat", work: 95, duration: 25, critical: false },
        { time: 3.5, x: 685, y: 155, type: "fire", work: 95, duration: 25, critical: false },
        { time: 9.0, x: 720, y: 350, type: "medical", work: 85, duration: 23, critical: false },
        { time: 12.5, x: 300, y: 375, type: "collapse", work: 105, duration: 26, critical: false },
        { time: 18.0, x: 840, y: 140, type: "hazmat", work: 100, duration: 24, critical: true },
        { time: 21.0, x: 615, y: 245, type: "fire", work: 95, duration: 24, critical: false },
        { time: 27.0, x: 820, y: 365, type: "medical", work: 90, duration: 21, critical: true },
        { time: 30.0, x: 340, y: 230, type: "collapse", work: 100, duration: 25, critical: false }
      ]
    },
    {
      id: 3,
      name: "Rush Hour Gridlock",
      subtitle: "Overlapping critical calls. Chain dispatches from the field.",
      hq: { x: 480, y: 260 },
      maxStability: 100,
      failPenalty: 25,
      teams: [
        { type: "fire", callsign: "Engine 1" },
        { type: "medic", callsign: "Medic 1" },
        { type: "heavy", callsign: "Hazmat 1" }
      ],
      zones: [
        { type: "block", x: 110, y: 95, w: 180, h: 110 },
        { type: "block", x: 670, y: 95, w: 180, h: 110 },
        { type: "block", x: 110, y: 315, w: 180, h: 110 },
        { type: "block", x: 670, y: 315, w: 180, h: 110 }
      ],
      emergencies: [
        { time: 1.0, x: 185, y: 145, type: "medical", work: 85, duration: 21, critical: false },
        { time: 2.5, x: 775, y: 145, type: "fire", work: 95, duration: 22, critical: false },
        { time: 5.5, x: 195, y: 370, type: "collapse", work: 105, duration: 24, critical: false },
        { time: 10.5, x: 770, y: 370, type: "hazmat", work: 105, duration: 23, critical: true },
        { time: 13.5, x: 480, y: 110, type: "medical", work: 90, duration: 19, critical: true },
        { time: 17.0, x: 340, y: 255, type: "fire", work: 95, duration: 22, critical: false },
        { time: 21.5, x: 635, y: 255, type: "medical", work: 90, duration: 20, critical: false },
        { time: 25.0, x: 130, y: 255, type: "hazmat", work: 105, duration: 23, critical: false },
        { time: 29.0, x: 845, y: 260, type: "collapse", work: 110, duration: 23, critical: true },
        { time: 33.0, x: 480, y: 405, type: "fire", work: 100, duration: 21, critical: false }
      ]
    },
    {
      id: 4,
      name: "Harbor Storm",
      subtitle: "Four units active. Split forces across both sides of the bay.",
      hq: { x: 480, y: 260 },
      maxStability: 100,
      failPenalty: 20,
      teams: [
        { type: "fire", callsign: "Engine 1" },
        { type: "fire", callsign: "Engine 2" },
        { type: "medic", callsign: "Medic 1" },
        { type: "heavy", callsign: "Hazmat 1" }
      ],
      zones: [
        { type: "water", x: 60, y: 365, w: 840, h: 75 },
        { type: "bridge", x: 240, y: 356, w: 60, h: 92 },
        { type: "bridge", x: 660, y: 356, w: 60, h: 92 },
        { type: "block", x: 120, y: 105, w: 190, h: 120 },
        { type: "block", x: 650, y: 105, w: 190, h: 120 }
      ],
      emergencies: [
        { time: 1.0, x: 155, y: 155, type: "fire", work: 95, duration: 22, critical: false },
        { time: 2.0, x: 805, y: 155, type: "hazmat", work: 105, duration: 24, critical: false },
        { time: 4.5, x: 270, y: 400, type: "medical", work: 85, duration: 20, critical: false },
        { time: 8.0, x: 690, y: 400, type: "fire", work: 95, duration: 22, critical: false },
        { time: 12.0, x: 480, y: 110, type: "collapse", work: 115, duration: 23, critical: true },
        { time: 15.0, x: 115, y: 295, type: "medical", work: 90, duration: 19, critical: true },
        { time: 18.5, x: 845, y: 295, type: "fire", work: 100, duration: 21, critical: false },
        { time: 22.0, x: 360, y: 195, type: "hazmat", work: 105, duration: 23, critical: false },
        { time: 25.0, x: 605, y: 195, type: "medical", work: 90, duration: 19, critical: false },
        { time: 29.0, x: 145, y: 400, type: "collapse", work: 115, duration: 24, critical: true },
        { time: 32.0, x: 815, y: 400, type: "fire", work: 100, duration: 21, critical: false },
        { time: 35.5, x: 480, y: 405, type: "medical", work: 95, duration: 20, critical: true }
      ]
    },
    {
      id: 5,
      name: "Citywide Blackout",
      subtitle: "Final Crisis: coordinate all four teams under relentless pressure.",
      hq: { x: 480, y: 260 },
      maxStability: 100,
      failPenalty: 20,
      teams: [
        { type: "fire", callsign: "Engine 1" },
        { type: "medic", callsign: "Medic 1" },
        { type: "medic", callsign: "Medic 2" },
        { type: "heavy", callsign: "Hazmat 1" }
      ],
      zones: [
        { type: "block", x: 95, y: 90, w: 170, h: 105 },
        { type: "block", x: 695, y: 90, w: 170, h: 105 },
        { type: "block", x: 95, y: 315, w: 170, h: 105 },
        { type: "block", x: 695, y: 315, w: 170, h: 105 },
        { type: "block", x: 395, y: 90, w: 170, h: 75 }
      ],
      emergencies: [
        { time: 0.8, x: 150, y: 140, type: "fire", work: 100, duration: 21, critical: false },
        { time: 1.8, x: 810, y: 140, type: "medical", work: 90, duration: 19, critical: false },
        { time: 3.5, x: 165, y: 365, type: "hazmat", work: 110, duration: 23, critical: true },
        { time: 6.5, x: 800, y: 365, type: "medical", work: 90, duration: 19, critical: false },
        { time: 10.0, x: 480, y: 120, type: "collapse", work: 120, duration: 24, critical: true },
        { time: 13.0, x: 310, y: 245, type: "fire", work: 100, duration: 20, critical: false },
        { time: 16.0, x: 650, y: 245, type: "medical", work: 90, duration: 18, critical: true },
        { time: 19.0, x: 110, y: 255, type: "collapse", work: 115, duration: 23, critical: false },
        { time: 22.0, x: 850, y: 255, type: "hazmat", work: 110, duration: 22, critical: true },
        { time: 25.0, x: 480, y: 405, type: "medical", work: 95, duration: 18, critical: false },
        { time: 28.0, x: 260, y: 125, type: "fire", work: 105, duration: 20, critical: true },
        { time: 31.0, x: 700, y: 125, type: "medical", work: 95, duration: 18, critical: false },
        { time: 34.0, x: 270, y: 390, type: "hazmat", work: 115, duration: 23, critical: true },
        { time: 36.5, x: 690, y: 390, type: "fire", work: 105, duration: 20, critical: false },
        { time: 39.5, x: 480, y: 195, type: "collapse", work: 125, duration: 23, critical: true }
      ]
    }
  ]
};
