export const PHYSICS = {
  MU: 398600,
  EARTH_RADIUS: 6371,
  TURN_DURATION: 21600
};

export const SIDES = {
  BLUE: "Blue",
  RED: "Red"
};

export const PIECE_STATS = {
  pawn: { label: "Pawn", dvBudget: 400, color: "#00ff41" },
  knight: { label: "Knight", dvBudget: 600, color: "#87ff9a" },
  bishop: { label: "Bishop", dvBudget: 1200, color: "#d8ffe3" },
  rook: { label: "Rook", dvBudget: 300, color: "#fbffcc" },
  queen: { label: "Queen", dvBudget: 900, color: "#8fffe0" },
  mothership: { label: "Mothership", dvBudget: 200, color: "#ffffff" }
};

export const SCAN_RULES = {
  off: null,
  wide: { label: "Wide", azimuthDeg: 60, elevationDeg: 30, minRangeKm: 8000, maxRangeKm: 24000 },
  narrow: { label: "Narrow", azimuthDeg: 18, elevationDeg: 10, minRangeKm: 6000, maxRangeKm: 18000 },
  sigint: { label: "SIGINT", azimuthDeg: 120, elevationDeg: 50, minRangeKm: 10000, maxRangeKm: 30000 }
};

export const VIEW = {
  orbitPathSamples: 128,
  earthRadiusScaleKm: PHYSICS.EARTH_RADIUS,
  worldScaleKm: 47000
};
