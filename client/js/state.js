import { PHYSICS, PIECE_STATS, SIDES } from "./constants.js";
import {
  applyRICBurn,
  normalizeSignedDegrees,
  positionToRICSpherical,
  propagateOrbit,
  orbitToPosition,
  shortestAngleDifferenceDeg
} from "./orbit.js";

function piece(id, side, type, orbit, overrides = {}) {
  return {
    id,
    side,
    type,
    label: `${side[0]}-${PIECE_STATS[type].label}-${id.split("-").pop()}`,
    orbit,
    dvRemaining: PIECE_STATS[type].dvBudget,
    queuedAction: null,
    visibleTo: {
      [SIDES.BLUE]: side === SIDES.BLUE,
      [SIDES.RED]: side === SIDES.RED
    },
    scanFixes: {},
    tracking: {
      [SIDES.BLUE]: { streak: 0, lastTurn: null, orbitKnown: false },
      [SIDES.RED]: { streak: 0, lastTurn: null, orbitKnown: false }
    },
    ...overrides
  };
}

function initialPieces() {
  const templates = [
    { type: "rook", count: 2, baseA: 45871, aStep: -3000, baseE: 0.02, eStep: 0.01, baseI: 4, iStep: 1.5, taOffset: 0 },
    { type: "knight", count: 2, baseA: 40371, aStep: 900, baseE: 0.05, eStep: 0.01, baseI: 14, iStep: 2, taOffset: 20 },
    { type: "bishop", count: 2, baseA: 41871, aStep: -1200, baseE: 0.16, eStep: 0.04, baseI: 17, iStep: 3, taOffset: 40 },
    { type: "queen", count: 1, baseA: 42500, aStep: 0, baseE: 0.08, eStep: 0, baseI: 9, iStep: 0, taOffset: 60 },
    { type: "mothership", count: 1, baseA: 42164, aStep: 0, baseE: 0.03, eStep: 0, baseI: 6, iStep: 0, taOffset: 80 },
    { type: "pawn", count: 8, baseA: 38371, aStep: 900, baseE: 0.01, eStep: 0.01, baseI: 7, iStep: 1.2, taOffset: 100 }
  ];

  function makeSide(side, sideIndex) {
    const pieces = [];
    let runningIndex = 1;
    const hemisphereOffset = sideIndex === 0 ? 0 : 180;
    const hiddenToEnemy = side === SIDES.RED;
    const raanBias = side === SIDES.BLUE ? 0 : 11;
    const argBias = side === SIDES.BLUE ? 0 : -17;
    const anomalyBias = side === SIDES.BLUE ? 0 : 9;
    const altitudeBias = side === SIDES.BLUE ? 0 : -220;
    const inclinationBias = side === SIDES.BLUE ? 0 : 0.8;

    for (const template of templates) {
      for (let idx = 0; idx < template.count; idx += 1) {
        const orbit = {
          semiMajorAxisKm: template.baseA + template.aStep * idx + altitudeBias + idx * (side === SIDES.RED ? 35 : 0),
          eccentricity: Math.min(0.26, template.baseE + template.eStep * idx),
          inclinationDeg: template.baseI + template.iStep * idx + inclinationBias,
          raanDeg: (hemisphereOffset + 14 * runningIndex + idx * 7 + raanBias) % 360,
          argumentOfPerigeeDeg: (hemisphereOffset + 35 * runningIndex + idx * 19 + argBias) % 360,
          trueAnomalyDeg: (hemisphereOffset + template.taOffset + idx * 24 + anomalyBias) % 360
        };

        const overrides = hiddenToEnemy
          ? {
              visibleTo: {
                [SIDES.BLUE]: false,
                [SIDES.RED]: true
              }
            }
          : {};

        pieces.push(piece(`${side.toLowerCase()}-${template.type}-${idx + 1}`, side, template.type, orbit, overrides));
        runningIndex += 1;
      }
    }

    return pieces;
  }

  return [...makeSide(SIDES.BLUE, 0), ...makeSide(SIDES.RED, 1)];
}

export function createInitialState() {
  const pieces = initialPieces().map((currentPiece) => ({
    ...currentPiece,
    position: orbitToPosition(currentPiece.orbit)
  }));

  return {
    turn: 0,
    elapsedHours: 0,
    sideTurns: {
      [SIDES.BLUE]: 0,
      [SIDES.RED]: 0
    },
    activeSide: SIDES.BLUE,
    fogEnabled: true,
    selectedPieceId: pieces[0]?.id ?? null,
    pendingManeuverPlan: createEmptyManeuverPlan(),
    scanPreviewMode: "off",
    scanPreviewAzimuthDeg: 0,
    scanPreviewElevationDeg: 0,
    log: [
      "Sandbox initialized.",
      "Select a piece, queue a scan action, then advance the turn."
    ],
    pieces
  };
}

export function getSelectedPiece(state) {
  return state.pieces.find((currentPiece) => currentPiece.id === state.selectedPieceId) ?? null;
}

export function toggleFog(state) {
  state.fogEnabled = !state.fogEnabled;
}

export function switchSide(state) {
  state.activeSide = state.activeSide === SIDES.BLUE ? SIDES.RED : SIDES.BLUE;
  const activePiece = state.pieces.find((piece) => piece.side === state.activeSide);
  if (activePiece) {
    state.selectedPieceId = activePiece.id;
  }
}

export function setSelectedPiece(state, pieceId) {
  state.selectedPieceId = pieceId;
}

export function setScanPreviewMode(state, mode) {
  state.scanPreviewMode = mode;
}

export function setScanPreviewAngles(state, azimuthDeg, elevationDeg) {
  state.scanPreviewAzimuthDeg = normalizeSignedDegrees(azimuthDeg);
  state.scanPreviewElevationDeg = elevationDeg;
}

function createEmptyBurn() {
  return {
    radial: 0,
    inTrack: 0,
    crossTrack: 0
  };
}

export function createEmptyManeuverPlan() {
  return {
    burn1DelayHours: 0,
    burn1: createEmptyBurn(),
    burn2Enabled: false,
    burn2DelayHours: 6,
    burn2: createEmptyBurn()
  };
}

export function setPendingManeuverPlan(state, updater) {
  const nextPlan = updater(structuredClone(state.pendingManeuverPlan));
  const turnHours = PHYSICS.TURN_DURATION / 3600;
  nextPlan.burn1DelayHours = Math.max(0, Math.min(turnHours, nextPlan.burn1DelayHours ?? 0));
  nextPlan.burn2DelayHours = Math.max(0.5, Math.min(48, nextPlan.burn2DelayHours ?? 6));
  if (nextPlan.burn2Enabled && nextPlan.burn2DelayHours <= nextPlan.burn1DelayHours) {
    nextPlan.burn2DelayHours = Math.min(48, Math.max(nextPlan.burn1DelayHours + 0.5, 0.5));
  }
  state.pendingManeuverPlan = nextPlan;
}

export function queueAction(state, pieceId, action) {
  const piece = state.pieces.find((currentPiece) => currentPiece.id === pieceId);
  if (!piece) {
    return false;
  }

  if (piece.side !== state.activeSide) {
    appendLog(state, `Cannot queue action: ${piece.label} is not on the active side.`);
    return false;
  }

  piece.queuedAction = action;
  appendLog(state, `${piece.label} queued ${action.type}.`);
  return true;
}

export function clearQueuedAction(state, pieceId) {
  const piece = state.pieces.find((currentPiece) => currentPiece.id === pieceId);
  if (!piece?.queuedAction) {
    return false;
  }

  appendLog(state, `${piece.label} cleared queued action.`);
  piece.queuedAction = null;
  return true;
}

export function cancelScheduledBurn(state, pieceId) {
  const piece = state.pieces.find((currentPiece) => currentPiece.id === pieceId);
  if (!piece || piece.side !== state.activeSide) {
    return false;
  }

  if (piece.queuedAction?.type === "maneuver" && piece.queuedAction.plan?.burn2Enabled) {
    piece.queuedAction.plan.burn2Enabled = false;
    piece.queuedAction.plan.burn2 = createEmptyBurn();
    appendLog(state, `${piece.label} removed queued burn 2.`);
    return true;
  }

  if (!piece.pendingFollowUpBurn) {
    return false;
  }

  delete piece.pendingFollowUpBurn;
  appendLog(state, `${piece.label} canceled scheduled burn 2.`);
  return true;
}

export function cancelQueuedManeuver(state, pieceId) {
  const piece = state.pieces.find((currentPiece) => currentPiece.id === pieceId);
  if (!piece || piece.side !== state.activeSide || piece.queuedAction?.type !== "maneuver") {
    return false;
  }

  piece.queuedAction = null;
  appendLog(state, `${piece.label} canceled queued burn 1.`);
  return true;
}

export function resetState(targetState) {
  const fresh = createInitialState();
  Object.assign(targetState, fresh);
}

function appendLog(state, line) {
  state.log = [line, ...state.log].slice(0, 12);
}

function getScanDuration(type) {
  if (type === "wide_scan") {
    return 1;
  }
  if (type === "narrow_scan") {
    return 3;
  }
  if (type === "sigint_scan") {
    return 2;
  }
  return 0;
}

function getScanBaseUncertainty(type) {
  if (type === "wide_scan") {
    return 40;
  }
  if (type === "narrow_scan") {
    return 12;
  }
  if (type === "sigint_scan") {
    return 22;
  }
  return 0;
}

function getScanRuleForAction(action) {
  if (!action) {
    return null;
  }
  if (action.type === "wide_scan") {
    return { azimuthDeg: 60, elevationDeg: 30, minRangeKm: 8000, maxRangeKm: 24000 };
  }
  if (action.type === "narrow_scan") {
    return { azimuthDeg: 18, elevationDeg: 10, minRangeKm: 6000, maxRangeKm: 18000 };
  }
  if (action.type === "sigint_scan") {
    return { azimuthDeg: 120, elevationDeg: 50, minRangeKm: 10000, maxRangeKm: 30000 };
  }
  return null;
}

function burnMagnitude(burn) {
  return Math.sqrt(
    burn.radial * burn.radial +
    burn.inTrack * burn.inTrack +
    burn.crossTrack * burn.crossTrack
  );
}

function maneuverPlanCost(plan) {
  return burnMagnitude(plan.burn1) + (plan.burn2Enabled ? burnMagnitude(plan.burn2) : 0);
}

function breakEnemyTracking(piece) {
  for (const side of [SIDES.BLUE, SIDES.RED]) {
    if (side === piece.side) {
      continue;
    }

    piece.tracking[side] = { streak: 0, lastTurn: null, orbitKnown: false };
    delete piece.scanFixes[side];
    piece.visibleTo[side] = false;
  }
}

function burnLabel(burn) {
  return `R ${burn.radial.toFixed(0)} / I ${burn.inTrack.toFixed(0)} / C ${burn.crossTrack.toFixed(0)}`;
}

function applyManeuverPlan(piece, plan) {
  const burn1DelaySeconds = plan.burn1DelayHours * 3600;
  const burn1Cost = burnMagnitude(plan.burn1);
  piece.orbit = propagateOrbit(piece.orbit, burn1DelaySeconds);
  piece.position = orbitToPosition(piece.orbit);
  if (burn1Cost > 0) {
    piece.orbit = applyRICBurn(piece.orbit, plan.burn1);
    piece.position = orbitToPosition(piece.orbit);
    piece.dvRemaining -= burn1Cost;
    breakEnemyTracking(piece);
  }
  piece.turnPropagationOffsetSeconds = burn1DelaySeconds;

  if (plan.burn2Enabled) {
    const burn2RemainingSeconds = Math.max(0, (plan.burn2DelayHours - plan.burn1DelayHours) * 3600);
    piece.pendingFollowUpBurn = {
      remainingSeconds: burn2RemainingSeconds,
      originalDelaySeconds: plan.burn2DelayHours * 3600,
      burn: structuredClone(plan.burn2)
    };
  } else {
    delete piece.pendingFollowUpBurn;
  }
}

function resolveFollowUpBurns(state) {
  for (const piece of state.pieces) {
    let remainingStepSeconds = Math.max(0, PHYSICS.TURN_DURATION - (piece.turnPropagationOffsetSeconds ?? 0));

    while (remainingStepSeconds > 0) {
      const scheduled = piece.pendingFollowUpBurn;
      if (!scheduled) {
        piece.orbit = propagateOrbit(piece.orbit, remainingStepSeconds);
        piece.position = orbitToPosition(piece.orbit);
        remainingStepSeconds = 0;
        continue;
      }

      if (scheduled.remainingSeconds > remainingStepSeconds) {
        piece.orbit = propagateOrbit(piece.orbit, remainingStepSeconds);
        piece.position = orbitToPosition(piece.orbit);
        scheduled.remainingSeconds -= remainingStepSeconds;
        remainingStepSeconds = 0;
        continue;
      }

      if (scheduled.remainingSeconds > 0) {
        piece.orbit = propagateOrbit(piece.orbit, scheduled.remainingSeconds);
        piece.position = orbitToPosition(piece.orbit);
        remainingStepSeconds -= scheduled.remainingSeconds;
      }

      const burn = scheduled.burn;
      const cost = burnMagnitude(burn);
      if (piece.dvRemaining < cost) {
        appendLog(state, `${piece.label} could not execute follow-up burn; insufficient delta-v.`);
        delete piece.pendingFollowUpBurn;
        continue;
      }

      piece.orbit = applyRICBurn(piece.orbit, burn);
      piece.position = orbitToPosition(piece.orbit);
      piece.dvRemaining -= cost;
      breakEnemyTracking(piece);
      appendLog(state, `${piece.label} executed follow-up burn (${burnLabel(burn)}).`);
      delete piece.pendingFollowUpBurn;
    }

    delete piece.turnPropagationOffsetSeconds;
  }
}

function isTargetInSector(originPiece, targetPiece, action) {
  const local = positionToRICSpherical(originPiece.orbit, originPiece.position, targetPiece.position);
  const scanRule = getScanRuleForAction(action);
  if (!scanRule) {
    return false;
  }

  const halfAzimuth = scanRule.azimuthDeg / 2;
  const halfElevation = scanRule.elevationDeg / 2;
  const azimuthDelta = Math.abs(shortestAngleDifferenceDeg(local.azimuthDeg, action.azimuthDeg));
  const elevationDelta = Math.abs(local.elevationDeg - action.elevationDeg);

  return (
    azimuthDelta <= halfAzimuth &&
    elevationDelta <= halfElevation &&
    local.rangeKm >= scanRule.minRangeKm &&
    local.rangeKm <= scanRule.maxRangeKm
  );
}

function edgePenalty(originPiece, targetPiece, action) {
  const local = positionToRICSpherical(originPiece.orbit, originPiece.position, targetPiece.position);
  const scanRule = getScanRuleForAction(action);
  const halfAzimuth = scanRule.azimuthDeg / 2;
  const halfElevation = scanRule.elevationDeg / 2;
  const azimuthMargin = halfAzimuth - Math.abs(shortestAngleDifferenceDeg(local.azimuthDeg, action.azimuthDeg));
  const elevationMargin = halfElevation - Math.abs(local.elevationDeg - action.elevationDeg);
  const rangeMargin = Math.min(
    local.rangeKm - scanRule.minRangeKm,
    scanRule.maxRangeKm - local.rangeKm
  );

  if (
    azimuthMargin <= scanRule.azimuthDeg * 0.1 ||
    elevationMargin <= scanRule.elevationDeg * 0.1 ||
    rangeMargin <= (scanRule.maxRangeKm - scanRule.minRangeKm) * 0.1
  ) {
    return 4;
  }

  return 0;
}

function ageFixesAndVisibility(state) {
  for (const piece of state.pieces) {
    for (const side of [SIDES.BLUE, SIDES.RED]) {
      const fix = piece.scanFixes[side];
      if (!fix) {
        continue;
      }

      fix.turnsRemaining -= 1;
      fix.age += 1;
      fix.uncertainty = Number((fix.uncertainty * (fix.age === 1 ? 1.25 : fix.age === 2 ? 1.6 / 1.25 : 1.35)).toFixed(1));

      if (fix.turnsRemaining <= 0) {
        delete piece.scanFixes[side];
        if (piece.side !== side && !piece.tracking[side].orbitKnown) {
          piece.visibleTo[side] = false;
        }
      }
    }
  }
}

function applyScanFix(targetPiece, observingSide, fix) {
  const tracking = targetPiece.tracking[observingSide];
  const wasOrbitKnown = tracking.orbitKnown;
  tracking.streak = tracking.lastTurn === fix.scanSideTurn - 1 ? tracking.streak + 1 : 1;
  tracking.lastTurn = fix.scanSideTurn;
  if (tracking.streak >= 3) {
    tracking.orbitKnown = true;
  }
  targetPiece.scanFixes[observingSide] = fix;
  targetPiece.visibleTo[observingSide] = true;
  return !wasOrbitKnown && tracking.orbitKnown;
}

function resolveQueuedActions(state) {
  const actingPieces = state.pieces.filter(
    (piece) => piece.side === state.activeSide && piece.queuedAction
  );

  if (actingPieces.length === 0) {
    appendLog(state, `No queued actions for ${state.activeSide}.`);
    return;
  }

  for (const actor of actingPieces) {
    const action = actor.queuedAction;
    if (action.type === "maneuver") {
      const totalCost = maneuverPlanCost(action.plan);
      if (actor.dvRemaining < totalCost) {
        appendLog(state, `${actor.label} lacks delta-v for planned maneuver.`);
        actor.queuedAction = null;
        continue;
      }

      applyManeuverPlan(actor, action.plan);
      if (burnMagnitude(action.plan.burn1) > 0) {
        appendLog(state, `${actor.label} executed burn 1 at +${action.plan.burn1DelayHours.toFixed(1)} h (${burnLabel(action.plan.burn1)}).`);
      } else {
        appendLog(state, `${actor.label} held burn 1 slot until +${action.plan.burn1DelayHours.toFixed(1)} h.`);
      }
      if (action.plan.burn2Enabled) {
        appendLog(state, `${actor.label} scheduled burn 2 at +${action.plan.burn2DelayHours.toFixed(1)} hours.`);
      }
      actor.queuedAction = null;
      continue;
    }

    if (action.type !== "wide_scan" && action.type !== "narrow_scan" && action.type !== "sigint_scan") {
      actor.queuedAction = null;
      continue;
    }

    const targets = state.pieces.filter((piece) => piece.side !== actor.side);
    const matches = [];

    for (const target of targets) {
      if (!isTargetInSector(actor, target, action)) {
        continue;
      }

      const uncertainty =
        getScanBaseUncertainty(action.type) +
        edgePenalty(actor, target, action) +
        (target.orbit.eccentricity >= 0.2 ? 6 : target.orbit.eccentricity >= 0.1 ? 3 : 0);

      matches.push({ target, uncertainty });
    }

    if (matches.length === 0) {
      appendLog(
        state,
        `${actor.label} ${action.type.replace("_", " ")} found no contacts at az ${action.azimuthDeg.toFixed(0)} / el ${action.elevationDeg.toFixed(0)}.`
      );
      actor.queuedAction = null;
      continue;
    }

    for (const match of matches) {
      const orbitJustDetermined = applyScanFix(match.target, actor.side, {
        sourcePieceId: actor.id,
        uncertainty: match.uncertainty,
        age: 0,
        turnsRemaining: getScanDuration(action.type),
        centroid: { ...match.target.position },
        scanSideTurn: state.sideTurns[actor.side] + 1
      });
      if (orbitJustDetermined) {
        appendLog(
          state,
          `Enemy ${match.target.type} orbit determined!`
        );
      }
      appendLog(
        state,
        `${actor.label} acquired ${match.target.label} with uncertainty ${match.uncertainty.toFixed(1)}${
          match.target.tracking[actor.side].orbitKnown ? " and locked orbit" : ""
        }.`
      );
    }

    actor.queuedAction = null;
  }
}

export function advanceTurn(state) {
  ageFixesAndVisibility(state);
  resolveQueuedActions(state);
  state.sideTurns[state.activeSide] += 1;
  state.turn += 1;
   state.elapsedHours += PHYSICS.TURN_DURATION / 3600;
  resolveFollowUpBurns(state);

  appendLog(state, `Turn ${state.turn} complete for ${state.activeSide}.`);
}

export function getVisiblePieces(state, side) {
  if (!state.fogEnabled) {
    return state.pieces;
  }

  return state.pieces.filter(
    (piece) => piece.side === side || piece.visibleTo[side] || piece.tracking[side].orbitKnown
  );
}
