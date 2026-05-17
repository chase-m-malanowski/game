import { PHYSICS, PIECE_STATS, SCAN_RULES } from "./constants.js";
import { normalizeSignedDegrees, positionToRICSpherical } from "./orbit.js";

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

function drawGrid(ctx, width, height, maxRadiusPx) {
  ctx.save();
  ctx.strokeStyle = "rgba(0, 255, 65, 0.16)";
  ctx.lineWidth = 1;

  for (let ring = 1; ring <= 6; ring += 1) {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, (maxRadiusPx * ring) / 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let spoke = 0; spoke < 12; spoke += 1) {
    const angle = (spoke / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(width / 2, height / 2);
    ctx.lineTo(
      width / 2 + Math.cos(angle) * maxRadiusPx,
      height / 2 + Math.sin(angle) * maxRadiusPx
    );
    ctx.stroke();
  }

  ctx.restore();
}

function projectPiece(state, piece, width, height, maxRadiusPx) {
  const perspectiveX = state.activeSide === "Red" ? -piece.position.x : piece.position.x;
  const perspectiveY = state.activeSide === "Red" ? -piece.position.y : piece.position.y;
  const planarRadiusKm = Math.sqrt(perspectiveX * perspectiveX + perspectiveY * perspectiveY);
  const angle = Math.atan2(perspectiveY, perspectiveX);
  const radiusScale = Math.min(1, planarRadiusKm / 46000);
  return {
    x: width / 2 + Math.cos(angle) * radiusScale * maxRadiusPx,
    y: height / 2 + Math.sin(angle) * radiusScale * maxRadiusPx
  };
}

function drawFixEllipse(ctx, point, fix) {
  const alongTrackPx = Math.max(8, fix.uncertainty * 1.05);
  const crossTrackPx = Math.max(4, fix.uncertainty * 0.42);
  ctx.save();
  ctx.strokeStyle = "rgba(255, 96, 96, 0.85)";
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.ellipse(point.x, point.y, alongTrackPx, crossTrackPx, Math.PI / 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLocalScanScope(ctx, canvas, state, selectedPiece, displayedScan, visiblePieces) {
  const box = {
    x: canvas.width - 250,
    y: canvas.height - 190,
    w: 220,
    h: 150
  };

  ctx.save();
  ctx.fillStyle = "rgba(3, 8, 5, 0.92)";
  ctx.strokeStyle = "rgba(0, 255, 65, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeRect(box.x, box.y, box.w, box.h);

  ctx.strokeStyle = "rgba(0, 255, 65, 0.18)";
  for (let i = 1; i < 4; i += 1) {
    const x = box.x + (box.w * i) / 4;
    const y = box.y + (box.h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x, box.y);
    ctx.lineTo(x, box.y + box.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(box.x, y);
    ctx.lineTo(box.x + box.w, y);
    ctx.stroke();
  }

  ctx.fillStyle = "#7cc793";
  ctx.font = "12px Space Mono, monospace";
  ctx.fillText("Local Scan Scope", box.x + 10, box.y + 16);
  ctx.fillText("AZ", box.x + box.w - 22, box.y + box.h - 8);
  ctx.fillText("EL", box.x + 6, box.y + 30);

  const azToX = (az) => box.x + ((az + 180) / 360) * box.w;
  const elToY = (el) => box.y + box.h - ((el + 90) / 180) * box.h;
  const halfAz = displayedScan.rule.azimuthDeg / 2;
  const halfEl = displayedScan.rule.elevationDeg / 2;
  const left = azToX(normalizeSignedDegrees(displayedScan.azimuthDeg - halfAz));
  const right = azToX(normalizeSignedDegrees(displayedScan.azimuthDeg + halfAz));
  const top = elToY(displayedScan.elevationDeg + halfEl);
  const bottom = elToY(displayedScan.elevationDeg - halfEl);

  ctx.fillStyle = "rgba(246, 255, 135, 0.18)";
  ctx.strokeStyle = "rgba(246, 255, 135, 0.95)";
  ctx.lineWidth = 2;
  if (left <= right) {
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeRect(left, top, right - left, bottom - top);
  } else {
    ctx.fillRect(box.x, top, right - box.x, bottom - top);
    ctx.strokeRect(box.x, top, right - box.x, bottom - top);
    ctx.fillRect(left, top, box.x + box.w - left, bottom - top);
    ctx.strokeRect(left, top, box.x + box.w - left, bottom - top);
  }

  const aimX = azToX(displayedScan.azimuthDeg);
  const aimY = elToY(displayedScan.elevationDeg);
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(aimX, box.y);
  ctx.lineTo(aimX, box.y + box.h);
  ctx.moveTo(box.x, aimY);
  ctx.lineTo(box.x + box.w, aimY);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const piece of visiblePieces) {
    if (piece.id === selectedPiece.id || piece.side === selectedPiece.side) {
      continue;
    }

    const local = positionToRICSpherical(selectedPiece.orbit, selectedPiece.position, piece.position);
    const az = local.azimuthDeg;
    const el = local.elevationDeg;
    const px = azToX(az);
    const py = elToY(el);
    const inside =
      Math.abs(normalizeSignedDegrees(az - displayedScan.azimuthDeg)) <= halfAz &&
      Math.abs(el - displayedScan.elevationDeg) <= halfEl;

    ctx.beginPath();
    ctx.fillStyle = inside ? "#f6ff87" : "rgba(216, 255, 227, 0.65)";
    ctx.arc(px, py, inside ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#f6ff87";
  ctx.fillText(
    `${displayedScan.label} az ${displayedScan.azimuthDeg.toFixed(0)} el ${displayedScan.elevationDeg.toFixed(0)}`,
    box.x + 10,
    box.y + box.h + 16
  );
  ctx.restore();
}

function drawProjectedScan(ctx, state, piece, scanRule, width, height, maxRadiusPx, azimuthDeg, label) {
  const center = projectPiece(state, piece, width, height, maxRadiusPx);
  const earthCenter = { x: width / 2, y: height / 2 };
  const inward = {
    x: earthCenter.x - center.x,
    y: earthCenter.y - center.y
  };
  const inwardLength = Math.hypot(inward.x, inward.y) || 1;
  const radialIn = {
    x: inward.x / inwardLength,
    y: inward.y / inwardLength
  };
  const inTrack = {
    x: radialIn.y,
    y: -radialIn.x
  };
  const halfAz = scanRule.azimuthDeg / 2;
  const rangeOuter = (scanRule.maxRangeKm / 30000) * (maxRadiusPx * 0.42);
  const rangeInner = (scanRule.minRangeKm / 30000) * (maxRadiusPx * 0.42);

  function localDirection(angleDeg) {
    const radians = (angleDeg * Math.PI) / 180;
    return {
      x: radialIn.x * Math.cos(radians) + inTrack.x * Math.sin(radians),
      y: radialIn.y * Math.cos(radians) + inTrack.y * Math.sin(radians)
    };
  }

  const leftDir = localDirection(azimuthDeg - halfAz);
  const rightDir = localDirection(azimuthDeg + halfAz);
  const centerDir = localDirection(azimuthDeg);

  function linePoint(direction, radius) {
    return {
      x: center.x + direction.x * radius,
      y: center.y + direction.y * radius
    };
  }

  ctx.save();
  ctx.strokeStyle = "rgba(246, 255, 135, 0.95)";
  ctx.fillStyle = "rgba(246, 255, 135, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const leftInner = linePoint(leftDir, rangeInner);
  const leftOuter = linePoint(leftDir, rangeOuter);
  const rightInner = linePoint(rightDir, rangeInner);
  const rightOuter = linePoint(rightDir, rangeOuter);
  ctx.moveTo(leftInner.x, leftInner.y);
  ctx.lineTo(leftOuter.x, leftOuter.y);
  ctx.lineTo(rightOuter.x, rightOuter.y);
  ctx.lineTo(rightInner.x, rightInner.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(center.x, center.y);
  const aimPoint = linePoint(centerDir, rangeOuter);
  ctx.lineTo(aimPoint.x, aimPoint.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#f6ff87";
  ctx.font = "12px Space Mono, monospace";
  ctx.fillText(label, center.x + 12, center.y + 18);
  ctx.restore();
}

export function drawTacticalView(ctx, canvas, state, visiblePieces, selectedPiece) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const maxRadiusPx = Math.min(canvas.width, canvas.height) * 0.42;
  drawGrid(ctx, canvas.width, canvas.height, maxRadiusPx);

  const displayedScan = getDisplayedScan(state, selectedPiece);
  if (selectedPiece && displayedScan) {
    drawProjectedScan(
      ctx,
      state,
      selectedPiece,
      displayedScan.rule,
      canvas.width,
      canvas.height,
      maxRadiusPx,
      displayedScan.azimuthDeg,
      displayedScan.label
    );
    drawLocalScanScope(ctx, canvas, state, selectedPiece, displayedScan, visiblePieces);
  }

  for (const piece of visiblePieces) {
    const point = projectPiece(state, piece, canvas.width, canvas.height, maxRadiusPx);
    const isSelected = piece.id === state.selectedPieceId;
    const palette = PIECE_STATS[piece.type];
    const isFriendly = piece.side === state.activeSide;
    const isEnemyGodView = !state.fogEnabled && piece.side !== state.activeSide;
    const fix = piece.scanFixes?.[state.activeSide];
    const isMarkedEnemy = piece.side !== state.activeSide && Boolean(fix);
    const trackedEnemy = piece.side !== state.activeSide && piece.tracking?.[state.activeSide]?.orbitKnown;

    ctx.strokeStyle = isMarkedEnemy || trackedEnemy || isEnemyGodView ? "#ff6b6b" : isFriendly ? palette.color : "rgba(216, 255, 227, 0.9)";
    ctx.fillStyle = isMarkedEnemy || trackedEnemy
      ? "rgba(255, 107, 107, 0.2)"
      : isEnemyGodView
        ? "rgba(255, 107, 107, 0.14)"
        : isFriendly
          ? palette.color
          : "rgba(216, 255, 227, 0.12)";
    ctx.lineWidth = isSelected ? 3 : 1.5;

    if (piece.side === state.activeSide) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, isSelected ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const size = isSelected ? 8 : isEnemyGodView ? 5 : 7;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y - size);
      ctx.lineTo(point.x + size, point.y);
      ctx.lineTo(point.x, point.y + size);
      ctx.lineTo(point.x - size, point.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = isMarkedEnemy || trackedEnemy || isEnemyGodView ? "#ff8b8b" : palette.color;
    ctx.font = "12px Space Mono, monospace";
    ctx.fillText(piece.label, point.x + 10, point.y - 10);
    if (fix && piece.side !== state.activeSide) {
      drawFixEllipse(ctx, point, fix);
      ctx.fillStyle = "#ff8b8b";
      ctx.fillText(`u=${fix.uncertainty.toFixed(1)} t=${fix.turnsRemaining}`, point.x + 10, point.y + 14);
    }
  }
}

export function findPieceAtTacticalPoint(canvas, state, visiblePieces, x, y) {
  const maxRadiusPx = Math.min(canvas.width, canvas.height) * 0.42;
  let best = null;
  let bestDistance = 20;

  for (const piece of visiblePieces) {
    const point = projectPiece(state, piece, canvas.width, canvas.height, maxRadiusPx);
    const dx = x - point.x;
    const dy = y - point.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < bestDistance) {
      best = piece;
      bestDistance = distance;
    }
  }

  return best;
}
