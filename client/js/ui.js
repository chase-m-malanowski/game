import { PHYSICS, PIECE_STATS, SCAN_RULES } from "./constants.js";
import { derivePlaneAngleDeg } from "./orbit.js";

function burnMagnitude(burn) {
  return Math.sqrt(
    burn.radial * burn.radial +
    burn.inTrack * burn.inTrack +
    burn.crossTrack * burn.crossTrack
  );
}

function formatBurnVector(burn) {
  return `R ${burn.radial.toFixed(0)} / I ${burn.inTrack.toFixed(0)} / C ${burn.crossTrack.toFixed(0)}`;
}

function getManeuverTimelineEntries(state) {
  return state.pieces.flatMap((piece) => {
    const entries = [];
    if (piece.queuedAction?.type === "maneuver") {
      entries.push({
        piece,
        kind: "queued-burn1",
        label: "Burn 1",
        remainingHours: piece.queuedAction.plan.burn1DelayHours,
        originalHours: piece.queuedAction.plan.burn1DelayHours,
        burn: piece.queuedAction.plan.burn1
      });
      if (piece.queuedAction.plan?.burn2Enabled) {
        entries.push({
          piece,
          kind: "queued-burn2",
          label: "Burn 2",
          remainingHours: piece.queuedAction.plan.burn2DelayHours,
          originalHours: piece.queuedAction.plan.burn2DelayHours,
          burn: piece.queuedAction.plan.burn2
        });
      }
      return entries;
    }

    if (piece.pendingFollowUpBurn) {
      return [{
        piece,
        kind: "scheduled-burn2",
        label: "Burn 2",
        remainingHours: piece.pendingFollowUpBurn.remainingSeconds / 3600,
        originalHours: (piece.pendingFollowUpBurn.originalDelaySeconds ?? piece.pendingFollowUpBurn.remainingSeconds) / 3600,
        burn: piece.pendingFollowUpBurn.burn
      }];
    }

    return [];
  });
}

function renderTimelineScale(horizonHours) {
  const tickHours = [];
  const turnHours = PHYSICS.TURN_DURATION / 3600;
  for (let hour = 0; hour <= horizonHours + 0.001; hour += turnHours) {
    tickHours.push(Number(hour.toFixed(1)));
  }

  const ticksHtml = tickHours.map((hour) => {
    const left = (hour / horizonHours) * 100;
    return `
      <div class="timeline-tick turn" style="left:${left}%;">
        <span class="timeline-tick-label">+${hour.toFixed(0)}h</span>
      </div>
    `;
  }).join("");

  return `
    <div class="timeline-scale-label">Timeline</div>
    <div class="timeline-track">
      ${ticksHtml}
    </div>
  `;
}

function renderScheduledRow(entry, horizonHours, selectedPiece, activeSide) {
  const { piece, kind, label, remainingHours, originalHours, burn } = entry;
  const left = Math.max(0, Math.min(100, (remainingHours / horizonHours) * 100));
  const windowWidth = Math.max(2, (Math.min(originalHours, horizonHours) / horizonHours) * 100);
  const selectedClass = selectedPiece?.id === piece.id ? " selected" : "";
  const sideClass = piece.side === "Red" ? " enemy" : "";
  const stateLabel = kind.startsWith("queued") ? "Queued" : "Scheduled";
  const canControl = piece.side === activeSide;
  const cancelButton =
    !canControl
      ? ""
      : kind === "queued-burn1"
        ? `<button data-timeline-action="cancel-burn1" data-piece-id="${piece.id}">Cancel Burn 1</button>`
        : kind === "queued-burn2" || kind === "scheduled-burn2"
          ? `<button data-timeline-action="cancel-burn2" data-piece-id="${piece.id}">Cancel Burn 2</button>`
          : "";

  return `
    <div class="timeline-row">
      <div class="timeline-meta">
        <div class="timeline-piece${selectedClass}">${piece.label} | ${piece.side}</div>
        <div class="timeline-detail">
          ${label} | ${stateLabel} | ETA ${remainingHours.toFixed(1)} h | ${burnMagnitude(burn).toFixed(1)} m/s | ${formatBurnVector(burn)}
        </div>
      </div>
      <div class="timeline-track">
        <div class="timeline-window${sideClass}" style="left:0%; width:${windowWidth}%"></div>
        <div class="timeline-marker${sideClass}${selectedClass}" style="left:${left}%"></div>
      </div>
      <div class="timeline-actions">
        ${cancelButton}
      </div>
    </div>
  `;
}

function formatOrbit(piece) {
  const blueTrack = piece.tracking?.Blue;
  const redTrack = piece.tracking?.Red;
  const pendingFollowUpBurn = piece.pendingFollowUpBurn;
  return [
    `ID: ${piece.id}`,
    `Label: ${piece.label}`,
    `Side: ${piece.side}`,
    `Type: ${PIECE_STATS[piece.type].label}`,
    `a: ${piece.orbit.semiMajorAxisKm.toFixed(0)} km`,
    `e: ${piece.orbit.eccentricity.toFixed(3)}`,
    `i: ${piece.orbit.inclinationDeg.toFixed(1)} deg`,
    `RAAN: ${piece.orbit.raanDeg.toFixed(1)} deg`,
    `omega: ${piece.orbit.argumentOfPerigeeDeg.toFixed(1)} deg`,
    `nu: ${piece.orbit.trueAnomalyDeg.toFixed(1)} deg`,
    `Plane angle: ${derivePlaneAngleDeg(piece.orbit).toFixed(1)} deg`,
    `Delta-v remaining: ${piece.dvRemaining.toFixed(0)} m/s`,
    `Position: (${piece.position.x.toFixed(0)}, ${piece.position.y.toFixed(0)}, ${piece.position.z.toFixed(0)}) km`,
    pendingFollowUpBurn
      ? `Burn 2 ETA: ${(pendingFollowUpBurn.remainingSeconds / 3600).toFixed(1)} h (${burnMagnitude(pendingFollowUpBurn.burn).toFixed(1)} m/s)`
      : "Burn 2 ETA: none",
    `Tracked by Blue: streak ${blueTrack?.streak ?? 0}${blueTrack?.orbitKnown ? " orbit-known" : ""}`,
    `Tracked by Red: streak ${redTrack?.streak ?? 0}${redTrack?.orbitKnown ? " orbit-known" : ""}`
  ].join("\n");
}

export function updateReadouts(state, selectedPiece, elements, uiState) {
  elements.turnCounter.textContent = `Turn ${state.turn}`;
  elements.activeSide.textContent = `Active: ${state.activeSide}`;
  elements.toggleFogButton.textContent = `Fog: ${state.fogEnabled ? "On" : "Off"}`;
  elements.scanAzimuthValue.textContent = `${state.scanPreviewAzimuthDeg.toFixed(0)} deg`;
  elements.scanElevationValue.textContent = `${state.scanPreviewElevationDeg.toFixed(0)} deg`;

  elements.selectedReadout.textContent = selectedPiece
    ? formatOrbit(selectedPiece)
    : "No piece selected";

  const scanRule = SCAN_RULES[state.scanPreviewMode];
  const maneuverPlan = state.pendingManeuverPlan;
  const burn1Cost = maneuverPlan ? burnMagnitude(maneuverPlan.burn1) : 0;
  const burn2Cost = maneuverPlan?.burn2Enabled ? burnMagnitude(maneuverPlan.burn2) : 0;
  elements.statusReadout.textContent = [
    `Total pieces: ${state.pieces.length}`,
    `Mission elapsed: ${state.elapsedHours.toFixed(1)} h`,
    `Visible to ${state.activeSide}: ${
      state.fogEnabled ? state.pieces.filter((piece) => piece.side === state.activeSide || piece.visibleTo[state.activeSide]).length : state.pieces.length
    }`,
    `Fog enabled: ${state.fogEnabled}`,
    `Workflow: ${uiState.workflow}`,
    `Radar mode: ${scanRule ? scanRule.label : "Off"}`,
    scanRule
      ? `Sector: ${scanRule.azimuthDeg} deg az / ${scanRule.elevationDeg} deg el / ${scanRule.minRangeKm}-${scanRule.maxRangeKm} km`
      : "Sector: none",
    selectedPiece?.scanFixes?.[state.activeSide]
      ? `Current fix on selected: u=${selectedPiece.scanFixes[state.activeSide].uncertainty.toFixed(1)} / ttl=${selectedPiece.scanFixes[state.activeSide].turnsRemaining}`
      : "Current fix on selected: none",
    selectedPiece?.tracking?.[state.activeSide]?.orbitKnown
      ? "Current contact class: orbit-known"
      : selectedPiece?.scanFixes?.[state.activeSide]
        ? "Current contact class: marked blip only"
        : "Current contact class: no contact",
    "",
    "Active display stack:",
    "- 3D geometry + scan sector",
    "- 2D tactical plot + local scope",
    "- piece inspector always visible"
  ].join("\n");

  elements.actionReadout.textContent = selectedPiece
    ? [
        `Command state: ${
          uiState.workflow === "radar"
            ? "aiming radar"
            : uiState.workflow === "move"
              ? "planning maneuver"
              : "idle"
        }`,
        `Queued action: ${selectedPiece.queuedAction ? selectedPiece.queuedAction.type : "none"}`,
        `Selection: ${selectedPiece.side === state.activeSide ? "active side" : "contact only"}`,
        `Available now: ${
          selectedPiece.side !== state.activeSide
            ? "none"
            : selectedPiece.type === "pawn"
            ? "wide_scan, narrow_scan"
            : selectedPiece.type === "queen"
              ? "sigint_scan"
              : "none yet"
        }`,
        scanRule ? `Aim: az ${state.scanPreviewAzimuthDeg.toFixed(0)} / el ${state.scanPreviewElevationDeg.toFixed(0)}` : "Aim: inactive",
        `Burn 1: ${burn1Cost.toFixed(1)} m/s at +${maneuverPlan.burn1DelayHours.toFixed(1)} h`,
        maneuverPlan?.burn2Enabled ? `Burn 2: ${burn2Cost.toFixed(1)} m/s at +${maneuverPlan.burn2DelayHours.toFixed(1)} h` : "Burn 2: off",
        selectedPiece?.pendingFollowUpBurn
          ? `Scheduled burn 2: ${(selectedPiece.pendingFollowUpBurn.remainingSeconds / 3600).toFixed(1)} h remaining (${selectedPiece.pendingFollowUpBurn.originalDelaySeconds ? (selectedPiece.pendingFollowUpBurn.originalDelaySeconds / 3600).toFixed(1) : (selectedPiece.pendingFollowUpBurn.remainingSeconds / 3600).toFixed(1)} h original)`
          : "Scheduled burn 2: none",
        uiState.workflow === "radar"
          ? "Flow: choose mode -> aim -> queue scan"
          : uiState.workflow === "move"
            ? "Flow: shape burns in R/I/C and set ETA -> queue maneuver"
            : "Flow: press Radar to enter aiming mode"
      ].join("\n")
    : "No piece selected";

  elements.movePreviewReadout.textContent = maneuverPlan
    ? [
        `Burn 1: ${formatBurnVector(maneuverPlan.burn1)}`,
        `Burn 1 cost: ${burn1Cost.toFixed(1)} m/s at +${maneuverPlan.burn1DelayHours.toFixed(1)} h`,
        maneuverPlan.burn2Enabled
          ? `Burn 2: ${formatBurnVector(maneuverPlan.burn2)}`
          : "Burn 2: disabled",
        maneuverPlan.burn2Enabled ? `Burn 2 cost: ${burn2Cost.toFixed(1)} m/s at +${maneuverPlan.burn2DelayHours.toFixed(1)} h` : "",
        maneuverPlan.burn2Enabled ? `Burn 2 executes at mission time ${(state.elapsedHours + maneuverPlan.burn2DelayHours).toFixed(1)} h if left scheduled.` : "",
        selectedPiece ? `Delta-v after plan: ${(selectedPiece.dvRemaining - burn1Cost - burn2Cost).toFixed(1)} m/s` : "",
        "Effect: any executed burn breaks enemy track locks and removes their fixes."
      ].filter(Boolean).join("\n")
    : "Select a maneuver option.";

  elements.fleetReadout.textContent = [
    `Blue: 16`,
    `  P8 N2 B2 R2 Q1 M1`,
    `Red: 16`,
    `  P8 N2 B2 R2 Q1 M1`,
    "",
    `Visible to ${state.activeSide}: ${
      state.fogEnabled
        ? state.pieces.filter((piece) => piece.side === state.activeSide || piece.visibleTo[state.activeSide]).length
        : state.pieces.length
    }`
  ].join("\n");

  const maneuverTimelineEntries = getManeuverTimelineEntries(state);
  elements.maneuverDashboard.classList.toggle("hidden", maneuverTimelineEntries.length === 0);
  if (maneuverTimelineEntries.length === 0) {
    elements.maneuverTimelineScale.innerHTML = "";
    elements.maneuverTimeline.innerHTML = "";
  } else {
    const maxRemainingHours = Math.max(...maneuverTimelineEntries.map((entry) => entry.remainingHours));
    const turnHours = PHYSICS.TURN_DURATION / 3600;
    const horizonHours = Math.max(turnHours * 4, Math.ceil(maxRemainingHours / turnHours) * turnHours);
    elements.maneuverTimelineScale.innerHTML = renderTimelineScale(horizonHours);
    elements.maneuverTimeline.innerHTML = maneuverTimelineEntries
      .sort((left, right) => left.remainingHours - right.remainingHours)
      .map((entry) => renderScheduledRow(entry, horizonHours, selectedPiece, state.activeSide))
      .join("");
  }

  elements.logReadout.textContent = state.log.join("\n");
}
