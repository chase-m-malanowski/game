import { PHYSICS, PIECE_STATS, SCAN_RULES, VIEW } from "./constants.js";
import {
  addVec3,
  clamp,
  rotateX,
  rotateY,
  scaleVec3,
  subVec3,
  vec3
} from "./math.js";
import { applyRICBurn, directionFromRICAzEl, normalizeSignedDegrees, orbitToPosition, propagateOrbit, sampleOrbitPath } from "./orbit.js";

function getDisplayedScan(state, selectedPiece) {
  if (!selectedPiece) {
    return null;
  }

  if (selectedPiece.queuedAction) {
    const mode =
      selectedPiece.queuedAction.type === "wide_scan"
        ? "wide"
        : selectedPiece.queuedAction.type === "narrow_scan"
          ? "narrow"
          : selectedPiece.queuedAction.type === "sigint_scan"
            ? "sigint"
            : null;
    if (!mode) {
      return null;
    }

    return {
      rule: SCAN_RULES[mode],
      azimuthDeg: selectedPiece.queuedAction.azimuthDeg,
      elevationDeg: selectedPiece.queuedAction.elevationDeg,
      label: `${SCAN_RULES[mode].label} queued`
    };
  }

  const rule = SCAN_RULES[state.scanPreviewMode];
  if (!rule) {
    return null;
  }

  return {
    rule,
    azimuthDeg: state.scanPreviewAzimuthDeg,
    elevationDeg: state.scanPreviewElevationDeg,
    label: `${rule.label} preview`
  };
}

function worldToCamera(worldPoint, camera) {
  let point = subVec3(worldPoint, camera.target);
  point = rotateY(point, -camera.yaw);
  point = rotateX(point, -camera.pitch);
  point.z -= camera.distance;
  return point;
}

function cameraToScreen(point, width, height) {
  const perspective = 800 / Math.max(300, 800 - point.z);
  return {
    x: width / 2 + point.x * perspective,
    y: height / 2 - point.y * perspective,
    scale: perspective,
    depth: point.z
  };
}

function projectPoint(worldPoint, camera, canvas) {
  return cameraToScreen(worldToCamera(worldPoint, camera), canvas.width, canvas.height);
}

function drawEarth(ctx, camera, canvas) {
  ctx.save();
  ctx.strokeStyle = "rgba(0, 255, 65, 0.4)";
  ctx.lineWidth = 1;
  const radius = VIEW.earthRadiusScaleKm;

  for (let axis = 0; axis < 3; axis += 1) {
    ctx.beginPath();
    for (let step = 0; step <= 64; step += 1) {
      const angle = (step / 64) * Math.PI * 2;
      const base = [
        vec3(radius * Math.cos(angle), radius * Math.sin(angle), 0),
        vec3(radius * Math.cos(angle), 0, radius * Math.sin(angle)),
        vec3(0, radius * Math.cos(angle), radius * Math.sin(angle))
      ][axis];
      const screen = projectPoint(base, camera, canvas);
      if (step === 0) {
        ctx.moveTo(screen.x, screen.y);
      } else {
        ctx.lineTo(screen.x, screen.y);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawOrbitPath(ctx, camera, canvas, piece, state, isVisible, isSelected) {
  const tracking = piece.tracking?.[state.activeSide];
  const orbitKnownToActive = piece.side !== state.activeSide && Boolean(tracking?.orbitKnown);
  if (state.fogEnabled && piece.side !== state.activeSide && !orbitKnownToActive) {
    return;
  }

  const path = sampleOrbitPath(piece.orbit, VIEW.orbitPathSamples);
  ctx.save();
  if (state.fogEnabled) {
    ctx.strokeStyle = piece.side === state.activeSide
      ? isSelected
        ? "rgba(230, 255, 238, 0.98)"
        : "rgba(140, 190, 156, 0.35)"
      : isSelected
        ? "rgba(255, 96, 96, 0.92)"
        : "rgba(255, 96, 96, 0.34)";
    ctx.setLineDash(piece.side === state.activeSide && isSelected ? [] : piece.side !== state.activeSide && isSelected ? [] : [6, 6]);
  } else {
    ctx.strokeStyle = piece.side === state.activeSide
      ? isSelected
        ? "rgba(230, 255, 238, 0.98)"
        : "rgba(216, 255, 227, 0.42)"
      : "rgba(255, 96, 96, 0.22)";
    ctx.setLineDash(piece.side === state.activeSide && isSelected ? [] : [6, 6]);
  }
  ctx.lineWidth = isSelected ? 3 : 1.2;
  ctx.beginPath();
  path.forEach((point, index) => {
    const screen = projectPoint(point, camera, canvas);
    if (index === 0) {
      ctx.moveTo(screen.x, screen.y);
    } else {
      ctx.lineTo(screen.x, screen.y);
    }
  });
  ctx.stroke();
  ctx.restore();
}

function drawScanSector(ctx, camera, canvas, piece, scanRule, azimuthDeg, elevationDeg, label) {
  const origin = piece.position;
  const centerAzimuth = normalizeSignedDegrees(azimuthDeg);
  const halfAz = scanRule.azimuthDeg / 2;
  const halfEl = scanRule.elevationDeg / 2;
  const corners = [
    [centerAzimuth - halfAz, elevationDeg - halfEl],
    [centerAzimuth + halfAz, elevationDeg - halfEl],
    [centerAzimuth + halfAz, elevationDeg + halfEl],
    [centerAzimuth - halfAz, elevationDeg + halfEl]
  ];

  ctx.save();
  ctx.strokeStyle = "rgba(246, 255, 135, 0.95)";
  ctx.fillStyle = "rgba(246, 255, 135, 0.18)";
  ctx.lineWidth = 2;
  const projected = [];

  for (const [azimuthDeg, elevationDeg] of corners) {
    const direction = directionFromRICAzEl(piece.orbit, azimuthDeg, elevationDeg);
    projected.push({
      near: projectPoint(addVec3(origin, scaleVec3(direction, scanRule.minRangeKm)), camera, canvas),
      far: projectPoint(addVec3(origin, scaleVec3(direction, scanRule.maxRangeKm)), camera, canvas)
    });
  }

  ctx.beginPath();
  projected.forEach((corner, index) => {
    if (index === 0) {
      ctx.moveTo(corner.near.x, corner.near.y);
    } else {
      ctx.lineTo(corner.near.x, corner.near.y);
    }
  });
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  projected.forEach((corner, index) => {
    if (index === 0) {
      ctx.moveTo(corner.far.x, corner.far.y);
    } else {
      ctx.lineTo(corner.far.x, corner.far.y);
    }
  });
  ctx.closePath();
  ctx.stroke();

  for (const corner of projected) {
    ctx.beginPath();
    ctx.moveTo(corner.near.x, corner.near.y);
    ctx.lineTo(corner.far.x, corner.far.y);
    ctx.stroke();
  }

  const centerDirection = directionFromRICAzEl(piece.orbit, centerAzimuth, elevationDeg);
  const centerNear = projectPoint(addVec3(origin, scaleVec3(centerDirection, scanRule.minRangeKm)), camera, canvas);
  const centerFar = projectPoint(addVec3(origin, scaleVec3(centerDirection, scanRule.maxRangeKm)), camera, canvas);
  const originScreen = projectPoint(origin, camera, canvas);
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(originScreen.x, originScreen.y);
  ctx.lineTo(centerFar.x, centerFar.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#f6ff87";
  ctx.font = "12px Space Mono, monospace";
  ctx.fillText(label, centerNear.x + 8, centerNear.y - 8);

  ctx.restore();
}

function drawFixRing(ctx, screen, fix) {
  ctx.save();
  ctx.strokeStyle = "rgba(255, 96, 96, 0.85)";
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, Math.max(8, fix.uncertainty * 0.7), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPreviewOrbit(ctx, camera, canvas, orbit, color) {
  const path = sampleOrbitPath(orbit, VIEW.orbitPathSamples);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.setLineDash([10, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  path.forEach((point, index) => {
    const screen = projectPoint(point, camera, canvas);
    if (index === 0) {
      ctx.moveTo(screen.x, screen.y);
    } else {
      ctx.lineTo(screen.x, screen.y);
    }
  });
  ctx.stroke();
  ctx.restore();
}

function formatOrbitSummary(label, orbit) {
  return `${label}: a ${orbit.semiMajorAxisKm.toFixed(0)} km  e ${orbit.eccentricity.toFixed(3)}  i ${orbit.inclinationDeg.toFixed(1)} deg  RAAN ${orbit.raanDeg.toFixed(1)} deg  w ${orbit.argumentOfPerigeeDeg.toFixed(1)} deg  nu ${orbit.trueAnomalyDeg.toFixed(1)} deg`;
}

function drawBurnEventMarker(ctx, camera, canvas, orbitAtEvent, color, label) {
  const eventPosition = orbitToPosition(orbitAtEvent);
  const eventScreen = projectPoint(eventPosition, camera, canvas);
  ctx.save();
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.fillStyle = color.replace("0.95", "0.18").replace("0.92", "0.18").replace("0.88", "0.18");
  ctx.arc(eventScreen.x, eventScreen.y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "12px Space Mono, monospace";
  ctx.fillText(label, eventScreen.x + 10, eventScreen.y - 10);
  ctx.restore();
}

function drawManeuverOverlay(ctx, state, burn1EventOrbit, burn1Orbit, burn2EventOrbit, burn2PostOrbit) {
  const lines = [
    "Maneuver Preview",
    `Burn 1 event: +${state.pendingManeuverPlan.burn1DelayHours.toFixed(1)} h at nu ${burn1EventOrbit.trueAnomalyDeg.toFixed(1)} deg`,
    formatOrbitSummary("Burn 1 orbit", burn1Orbit)
  ];
  if (burn2EventOrbit) {
    lines.push(`Burn 2 event: +${state.pendingManeuverPlan.burn2DelayHours.toFixed(1)} h at nu ${burn2EventOrbit.trueAnomalyDeg.toFixed(1)} deg`);
  }
  if (burn2PostOrbit) {
    lines.push(formatOrbitSummary("Burn 2 orbit", burn2PostOrbit));
  }

  ctx.save();
  ctx.fillStyle = "rgba(6, 17, 11, 0.84)";
  ctx.strokeStyle = "rgba(123, 195, 255, 0.3)";
  const height = 18 + lines.length * 18 + 12;
  ctx.fillRect(18, 18, 720, height);
  ctx.strokeRect(18, 18, 720, height);
  ctx.fillStyle = "#d9f3e1";
  ctx.font = "12px Space Mono, monospace";
  lines.forEach((line, index) => {
    ctx.fillText(line, 30, 38 + index * 18);
  });
  ctx.restore();
}

export function createCamera() {
  return {
    yaw: 0.55,
    pitch: -0.45,
    distance: 105000,
    target: vec3(0, 0, 0)
  };
}

export function drawOrbitalView(ctx, canvas, camera, state, visiblePieces, selectedPiece) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawEarth(ctx, camera, canvas);

  for (const piece of state.pieces) {
    drawOrbitPath(
      ctx,
      camera,
      canvas,
      piece,
      state,
      visiblePieces.some((visible) => visible.id === piece.id),
      piece.id === state.selectedPieceId
    );
  }

  const displayedScan = getDisplayedScan(state, selectedPiece);
  if (selectedPiece && displayedScan) {
    drawScanSector(
      ctx,
      camera,
      canvas,
      selectedPiece,
      displayedScan.rule,
      displayedScan.azimuthDeg,
      displayedScan.elevationDeg,
      displayedScan.label
    );
  }

  if (selectedPiece && selectedPiece.side === state.activeSide && state.pendingManeuverPlan && state.pendingManeuverPlan.burn1) {
    const burn1Magnitude =
      Math.abs(state.pendingManeuverPlan.burn1.radial) +
      Math.abs(state.pendingManeuverPlan.burn1.inTrack) +
      Math.abs(state.pendingManeuverPlan.burn1.crossTrack);
    const burn2Magnitude = state.pendingManeuverPlan.burn2Enabled
      ? Math.abs(state.pendingManeuverPlan.burn2.radial) +
        Math.abs(state.pendingManeuverPlan.burn2.inTrack) +
        Math.abs(state.pendingManeuverPlan.burn2.crossTrack)
      : 0;
    if ((burn1Magnitude > 0 || burn2Magnitude > 0) && state.scanPreviewMode === "off") {
      const burn1EventOrbit = propagateOrbit(selectedPiece.orbit, state.pendingManeuverPlan.burn1DelayHours * 3600);
      const burn1Orbit = burn1Magnitude > 0
        ? applyRICBurn(burn1EventOrbit, state.pendingManeuverPlan.burn1)
        : burn1EventOrbit;
      drawPreviewOrbit(ctx, camera, canvas, burn1Orbit, "rgba(123, 195, 255, 0.72)");
      drawBurnEventMarker(
        ctx,
        camera,
        canvas,
        burn1EventOrbit,
        "rgba(123, 195, 255, 0.92)",
        `Burn 1 @ nu ${burn1EventOrbit.trueAnomalyDeg.toFixed(1)} deg`
      );
      let burn2EventOrbit = null;
      let burn2PostOrbit = null;

      if (state.pendingManeuverPlan.burn2Enabled) {
        let burn2Orbit = burn1Orbit;
        burn2Orbit = propagateOrbit(
          burn2Orbit,
          Math.max(0, (state.pendingManeuverPlan.burn2DelayHours - state.pendingManeuverPlan.burn1DelayHours) * 3600)
        );
        burn2EventOrbit = burn2Orbit;
        burn2PostOrbit = applyRICBurn(burn2Orbit, state.pendingManeuverPlan.burn2);
        drawPreviewOrbit(ctx, camera, canvas, burn2PostOrbit, "rgba(255, 170, 120, 0.72)");
        drawBurnEventMarker(
          ctx,
          camera,
          canvas,
          burn2EventOrbit,
          "rgba(255, 170, 120, 0.95)",
          `Burn 2 @ nu ${burn2EventOrbit.trueAnomalyDeg.toFixed(1)} deg`
        );
      }
      drawManeuverOverlay(ctx, state, burn1EventOrbit, burn1Orbit, burn2EventOrbit, burn2PostOrbit);
    }
  }

  if (selectedPiece?.side === state.activeSide && selectedPiece.pendingFollowUpBurn) {
    const scheduledOrbit = propagateOrbit(selectedPiece.orbit, selectedPiece.pendingFollowUpBurn.remainingSeconds);
    drawBurnEventMarker(
      ctx,
      camera,
      canvas,
      scheduledOrbit,
      "rgba(255, 122, 122, 0.92)",
      `Scheduled burn @ nu ${scheduledOrbit.trueAnomalyDeg.toFixed(1)} deg`
    );
  }

  for (const piece of visiblePieces) {
    const screen = projectPoint(piece.position, camera, canvas);
    const isSelected = piece.id === state.selectedPieceId;
    const fix = piece.scanFixes?.[state.activeSide];
    const isEnemyGodView = !state.fogEnabled && piece.side !== state.activeSide;
    const isMarkedEnemy = piece.side !== state.activeSide && Boolean(fix);
    const trackedEnemy = piece.side !== state.activeSide && piece.tracking?.[state.activeSide]?.orbitKnown;
    const showLabel = isSelected || isMarkedEnemy || trackedEnemy;
    if (isSelected) {
      ctx.beginPath();
      ctx.fillStyle = "rgba(170, 245, 197, 0.18)";
      ctx.arc(screen.x, screen.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.fillStyle = isMarkedEnemy || trackedEnemy || isEnemyGodView ? "#ff6b6b" : PIECE_STATS[piece.type].color;
    ctx.arc(screen.x, screen.y, isSelected ? 7 : isEnemyGodView ? 4 : 5, 0, Math.PI * 2);
    ctx.fill();

    if (fix && piece.side !== state.activeSide) {
      drawFixRing(ctx, screen, fix);
    }

    if (showLabel) {
      ctx.fillStyle = (isMarkedEnemy || trackedEnemy)
        ? "#ff8b8b"
        : isEnemyGodView
          ? "#ff8b8b"
          : PIECE_STATS[piece.type].color;
      ctx.font = "12px Space Mono, monospace";
      ctx.fillText(piece.label, screen.x + 8, screen.y - 8);
    }
    if (fix && piece.side !== state.activeSide) {
      ctx.fillStyle = "#ff8b8b";
      ctx.fillText(`u=${fix.uncertainty.toFixed(1)}`, screen.x + 8, screen.y + 14);
    }
  }
}

export function findPieceAtOrbitalPoint(canvas, camera, pieces, x, y) {
  let best = null;
  let bestDistance = 20;
  for (const piece of pieces) {
    const screen = projectPoint(piece.position, camera, canvas);
    const dx = x - screen.x;
    const dy = y - screen.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < bestDistance) {
      best = piece;
      bestDistance = distance;
    }
  }
  return best;
}

export function attachOrbitalCameraControls(canvas, camera, redraw) {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
  });

  window.addEventListener("pointerup", () => {
    dragging = false;
  });

  window.addEventListener("pointermove", (event) => {
    if (!dragging) {
      return;
    }

    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    camera.yaw += dx * 0.005;
    camera.pitch = clamp(camera.pitch + dy * 0.005, -1.4, 1.4);
    redraw();
  });

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    camera.distance = clamp(camera.distance + event.deltaY * 40, 30000, 180000);
    redraw();
  });
}
