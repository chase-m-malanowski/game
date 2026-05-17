import { createCamera, drawOrbitalView, findPieceAtOrbitalPoint, attachOrbitalCameraControls } from "./render3d.js";
import { drawTacticalView, findPieceAtTacticalPoint } from "./render2d.js";
import {
  advanceTurn,
  cancelQueuedManeuver,
  cancelScheduledBurn,
  clearQueuedAction,
  createEmptyManeuverPlan,
  createInitialState,
  getSelectedPiece,
  getVisiblePieces,
  queueAction,
  resetState,
  setPendingManeuverPlan,
  setScanPreviewMode,
  setScanPreviewAngles,
  setSelectedPiece,
  switchSide,
  toggleFog
} from "./state.js";
import { updateReadouts } from "./ui.js";

const state = createInitialState();
const camera = createCamera();
const uiState = {
  workflow: "idle"
};
const sideUiState = {
  Blue: {
    selectedPieceId: state.selectedPieceId,
    workflow: "idle",
    pendingManeuverPlan: structuredClone(state.pendingManeuverPlan),
    scanMode: state.scanPreviewMode,
    azimuthDeg: state.scanPreviewAzimuthDeg,
    elevationDeg: state.scanPreviewElevationDeg
  },
  Red: {
    selectedPieceId: state.pieces.find((piece) => piece.side === "Red")?.id ?? null,
    workflow: "idle",
    pendingManeuverPlan: createEmptyManeuverPlan(),
    scanMode: "off",
    azimuthDeg: 0,
    elevationDeg: 0
  }
};

const elements = {
  orbitalCanvas: document.getElementById("orbitalCanvas"),
  tacticalCanvas: document.getElementById("tacticalCanvas"),
  turnCounter: document.getElementById("turnCounter"),
  activeSide: document.getElementById("activeSide"),
  toggleFogButton: document.getElementById("toggleFogButton"),
  selectedReadout: document.getElementById("selectedReadout"),
  statusReadout: document.getElementById("statusReadout"),
  stepTurnButton: document.getElementById("stepTurnButton"),
  switchSideButton: document.getElementById("switchSideButton"),
  resetButton: document.getElementById("resetButton"),
  scanAzimuthInput: document.getElementById("scanAzimuthInput"),
  scanElevationInput: document.getElementById("scanElevationInput"),
  scanAzimuthValue: document.getElementById("scanAzimuthValue"),
  scanElevationValue: document.getElementById("scanElevationValue"),
  workflowStatus: document.getElementById("workflowStatus"),
  radarWorkflow: document.getElementById("radarWorkflow"),
  moveWorkflow: document.getElementById("moveWorkflow"),
  enterMoveModeButton: document.getElementById("enterMoveModeButton"),
  enterRadarModeButton: document.getElementById("enterRadarModeButton"),
  burn1DelayInput: document.getElementById("burn1DelayInput"),
  burn1DelayNumber: document.getElementById("burn1DelayNumber"),
  burn1RadialInput: document.getElementById("burn1RadialInput"),
  burn1InTrackInput: document.getElementById("burn1InTrackInput"),
  burn1CrossTrackInput: document.getElementById("burn1CrossTrackInput"),
  burn1DelayValue: document.getElementById("burn1DelayValue"),
  burn1RadialNumber: document.getElementById("burn1RadialNumber"),
  burn1InTrackNumber: document.getElementById("burn1InTrackNumber"),
  burn1CrossTrackNumber: document.getElementById("burn1CrossTrackNumber"),
  burn1RadialValue: document.getElementById("burn1RadialValue"),
  burn1InTrackValue: document.getElementById("burn1InTrackValue"),
  burn1CrossTrackValue: document.getElementById("burn1CrossTrackValue"),
  enableBurn2Input: document.getElementById("enableBurn2Input"),
  burn2Fields: document.getElementById("burn2Fields"),
  burn2DelayInput: document.getElementById("burn2DelayInput"),
  burn2DelayNumber: document.getElementById("burn2DelayNumber"),
  burn2DelayValue: document.getElementById("burn2DelayValue"),
  burn2RadialInput: document.getElementById("burn2RadialInput"),
  burn2InTrackInput: document.getElementById("burn2InTrackInput"),
  burn2CrossTrackInput: document.getElementById("burn2CrossTrackInput"),
  burn2RadialNumber: document.getElementById("burn2RadialNumber"),
  burn2InTrackNumber: document.getElementById("burn2InTrackNumber"),
  burn2CrossTrackNumber: document.getElementById("burn2CrossTrackNumber"),
  burn2RadialValue: document.getElementById("burn2RadialValue"),
  burn2InTrackValue: document.getElementById("burn2InTrackValue"),
  burn2CrossTrackValue: document.getElementById("burn2CrossTrackValue"),
  movePreviewReadout: document.getElementById("movePreviewReadout"),
  queueMoveButton: document.getElementById("queueMoveButton"),
  cancelMoveButton: document.getElementById("cancelMoveButton"),
  scanModeWideButton: document.getElementById("scanModeWideButton"),
  scanModeNarrowButton: document.getElementById("scanModeNarrowButton"),
  scanModeSigintButton: document.getElementById("scanModeSigintButton"),
  queueScanButton: document.getElementById("queueScanButton"),
  clearActionButton: document.getElementById("clearActionButton"),
  maneuverDashboard: document.getElementById("maneuverDashboard"),
  maneuverTimelineScale: document.getElementById("maneuverTimelineScale"),
  maneuverTimeline: document.getElementById("maneuverTimeline"),
  centerScanButton: document.getElementById("centerScanButton"),
  actionReadout: document.getElementById("actionReadout"),
  fleetReadout: document.getElementById("fleetReadout"),
  logReadout: document.getElementById("logReadout")
};

const orbitalCtx = elements.orbitalCanvas.getContext("2d");
const tacticalCtx = elements.tacticalCanvas.getContext("2d");

function render() {
  const visiblePieces = getVisiblePieces(state, state.activeSide);
  const selectedPiece = getSelectedPiece(state);
  syncWorkflowUi(selectedPiece);
  updateManeuverLabels();
  drawOrbitalView(orbitalCtx, elements.orbitalCanvas, camera, state, visiblePieces, selectedPiece);
  drawTacticalView(tacticalCtx, elements.tacticalCanvas, state, visiblePieces, selectedPiece);
  updateReadouts(state, selectedPiece, elements, uiState);
}

function saveSideUi(side) {
  sideUiState[side] = {
    selectedPieceId: state.selectedPieceId,
    workflow: uiState.workflow,
    pendingManeuverPlan: structuredClone(state.pendingManeuverPlan),
    scanMode: state.scanPreviewMode,
    azimuthDeg: state.scanPreviewAzimuthDeg,
    elevationDeg: state.scanPreviewElevationDeg
  };
}

function restoreSideUi(side) {
  const saved = sideUiState[side];
  if (!saved) {
    return;
  }

  if (saved.selectedPieceId) {
    setSelectedPiece(state, saved.selectedPieceId);
  }
  uiState.workflow = saved.workflow;
  setPendingManeuverPlan(state, () => structuredClone(saved.pendingManeuverPlan));
  setScanPreviewMode(state, saved.scanMode);
  setScanPreviewAngles(state, saved.azimuthDeg, saved.elevationDeg);
  elements.scanAzimuthInput.value = String(saved.azimuthDeg);
  elements.scanElevationInput.value = String(saved.elevationDeg);
  syncManeuverInputsFromState();
}

function selectedPieceSupportsRadar(selectedPiece) {
  return selectedPiece &&
    selectedPiece.side === state.activeSide &&
    (selectedPiece.type === "pawn" || selectedPiece.type === "queen");
}

function selectedPieceSupportsManeuver(selectedPiece) {
  return selectedPiece && selectedPiece.side === state.activeSide;
}

function syncWorkflowUi(selectedPiece) {
  const radarCapable = selectedPieceSupportsRadar(selectedPiece);
  const maneuverCapable = selectedPieceSupportsManeuver(selectedPiece);
  if (!radarCapable && uiState.workflow === "radar") {
    uiState.workflow = "idle";
    setScanPreviewMode(state, "off");
  }
  if (!maneuverCapable && uiState.workflow === "move") {
    uiState.workflow = "idle";
    setPendingManeuverPlan(state, () => createEmptyManeuverPlan());
  }
  if (radarCapable && uiState.workflow === "radar") {
    if (selectedPiece.type === "queen" && state.scanPreviewMode !== "sigint") {
      setScanPreviewMode(state, "sigint");
    }
    if (selectedPiece.type === "pawn" && (state.scanPreviewMode === "off" || state.scanPreviewMode === "sigint")) {
      setScanPreviewMode(state, "wide");
    }
  }

  elements.moveWorkflow.classList.toggle("hidden", uiState.workflow !== "move");
  elements.radarWorkflow.classList.toggle("hidden", uiState.workflow !== "radar");
  elements.enterMoveModeButton.disabled = !maneuverCapable;
  elements.enterMoveModeButton.classList.toggle("active", uiState.workflow === "move");
  elements.enterRadarModeButton.disabled = !radarCapable;
  elements.enterRadarModeButton.classList.toggle("active", uiState.workflow === "radar");
  elements.workflowStatus.textContent =
    uiState.workflow === "radar"
      ? "Radar Mode"
      : uiState.workflow === "move"
        ? "Maneuver Mode"
        : maneuverCapable || radarCapable
          ? "Selectable"
          : "No Actions";

  elements.burn2Fields.classList.toggle("hidden", !state.pendingManeuverPlan.burn2Enabled);

  elements.scanModeWideButton.classList.toggle("active", state.scanPreviewMode === "wide");
  elements.scanModeNarrowButton.classList.toggle("active", state.scanPreviewMode === "narrow");
  elements.scanModeSigintButton.classList.toggle("active", state.scanPreviewMode === "sigint");

  elements.scanModeWideButton.disabled = !selectedPiece || selectedPiece.type !== "pawn";
  elements.scanModeNarrowButton.disabled = !selectedPiece || selectedPiece.type !== "pawn";
  elements.scanModeSigintButton.disabled = !selectedPiece || selectedPiece.side !== state.activeSide || selectedPiece.type !== "queen";
  elements.queueScanButton.disabled = !selectedPiece || selectedPiece.side !== state.activeSide || state.scanPreviewMode === "off";
  elements.queueMoveButton.disabled =
    !selectedPiece ||
    selectedPiece.side !== state.activeSide ||
    !maneuverPlanHasMagnitude(state.pendingManeuverPlan);
}

function syncManeuverInputsFromState() {
  const plan = state.pendingManeuverPlan;
  elements.burn1DelayInput.value = String(plan.burn1DelayHours);
  elements.burn1DelayNumber.value = String(plan.burn1DelayHours);
  elements.burn1RadialInput.value = String(plan.burn1.radial);
  elements.burn1InTrackInput.value = String(plan.burn1.inTrack);
  elements.burn1CrossTrackInput.value = String(plan.burn1.crossTrack);
  elements.burn1RadialNumber.value = String(plan.burn1.radial);
  elements.burn1InTrackNumber.value = String(plan.burn1.inTrack);
  elements.burn1CrossTrackNumber.value = String(plan.burn1.crossTrack);
  elements.enableBurn2Input.checked = plan.burn2Enabled;
  elements.burn2DelayInput.value = String(plan.burn2DelayHours);
  elements.burn2DelayNumber.value = String(plan.burn2DelayHours);
  elements.burn2RadialInput.value = String(plan.burn2.radial);
  elements.burn2InTrackInput.value = String(plan.burn2.inTrack);
  elements.burn2CrossTrackInput.value = String(plan.burn2.crossTrack);
  elements.burn2RadialNumber.value = String(plan.burn2.radial);
  elements.burn2InTrackNumber.value = String(plan.burn2.inTrack);
  elements.burn2CrossTrackNumber.value = String(plan.burn2.crossTrack);
}

function updateManeuverLabels() {
  const plan = state.pendingManeuverPlan;
  elements.burn1DelayValue.textContent = `${plan.burn1DelayHours.toFixed(1)} h`;
  elements.burn1RadialValue.textContent = `${plan.burn1.radial.toFixed(0)} m/s`;
  elements.burn1InTrackValue.textContent = `${plan.burn1.inTrack.toFixed(0)} m/s`;
  elements.burn1CrossTrackValue.textContent = `${plan.burn1.crossTrack.toFixed(0)} m/s`;
  elements.burn2DelayValue.textContent = `${plan.burn2DelayHours.toFixed(1)} h`;
  elements.burn2RadialValue.textContent = `${plan.burn2.radial.toFixed(0)} m/s`;
  elements.burn2InTrackValue.textContent = `${plan.burn2.inTrack.toFixed(0)} m/s`;
  elements.burn2CrossTrackValue.textContent = `${plan.burn2.crossTrack.toFixed(0)} m/s`;
}

function maneuverPlanHasMagnitude(plan) {
  const burnMagnitude = (burn) =>
    Math.sqrt(
      burn.radial * burn.radial +
      burn.inTrack * burn.inTrack +
      burn.crossTrack * burn.crossTrack
    );
  return burnMagnitude(plan.burn1) > 0.01 || (plan.burn2Enabled && burnMagnitude(plan.burn2) > 0.01);
}

function handleCanvasPick(event, canvas, picker) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (event.clientX - rect.left) * scaleX;
  const y = (event.clientY - rect.top) * scaleY;
  const piece = picker(x, y);
  if (piece) {
    setSelectedPiece(state, piece.id);
    saveSideUi(state.activeSide);
    render();
  }
}

elements.stepTurnButton.addEventListener("click", () => {
  advanceTurn(state);
  uiState.workflow = "idle";
  setPendingManeuverPlan(state, () => createEmptyManeuverPlan());
  setScanPreviewMode(state, "off");
  saveSideUi(state.activeSide);
  render();
});

elements.switchSideButton.addEventListener("click", () => {
  saveSideUi(state.activeSide);
  switchSide(state);
  restoreSideUi(state.activeSide);
  render();
});

elements.toggleFogButton.addEventListener("click", () => {
  toggleFog(state);
  render();
});

elements.resetButton.addEventListener("click", () => {
  resetState(state);
  uiState.workflow = "idle";
  setPendingManeuverPlan(state, () => createEmptyManeuverPlan());
  sideUiState.Blue = {
    selectedPieceId: state.selectedPieceId,
    workflow: "idle",
    pendingManeuverPlan: createEmptyManeuverPlan(),
    scanMode: "off",
    azimuthDeg: 0,
    elevationDeg: 0
  };
  sideUiState.Red = {
    selectedPieceId: state.pieces.find((piece) => piece.side === "Red")?.id ?? null,
    workflow: "idle",
    pendingManeuverPlan: createEmptyManeuverPlan(),
    scanMode: "off",
    azimuthDeg: 0,
    elevationDeg: 0
  };
  elements.scanAzimuthInput.value = "0";
  elements.scanElevationInput.value = "0";
  syncManeuverInputsFromState();
  render();
});

function syncScanAnglesFromInputs() {
  setScanPreviewAngles(
    state,
    Number(elements.scanAzimuthInput.value),
    Number(elements.scanElevationInput.value)
  );
  saveSideUi(state.activeSide);
  render();
}

elements.scanAzimuthInput.addEventListener("input", syncScanAnglesFromInputs);
elements.scanElevationInput.addEventListener("input", syncScanAnglesFromInputs);
elements.centerScanButton.addEventListener("click", () => {
  elements.scanAzimuthInput.value = "0";
  elements.scanElevationInput.value = "0";
  syncScanAnglesFromInputs();
});

elements.enterMoveModeButton.addEventListener("click", () => {
  const selectedPiece = getSelectedPiece(state);
  if (!selectedPieceSupportsManeuver(selectedPiece)) {
    return;
  }
  uiState.workflow = "move";
  syncManeuverInputsFromState();
  updateManeuverLabels();
  saveSideUi(state.activeSide);
  render();
});

elements.enterRadarModeButton.addEventListener("click", () => {
  const selectedPiece = getSelectedPiece(state);
  if (!selectedPieceSupportsRadar(selectedPiece)) {
    return;
  }
  uiState.workflow = "radar";
  if (selectedPiece.type === "pawn" && (state.scanPreviewMode === "off" || state.scanPreviewMode === "sigint")) {
    setScanPreviewMode(state, "wide");
  }
  if (selectedPiece.type === "queen") {
    setScanPreviewMode(state, "sigint");
  }
  saveSideUi(state.activeSide);
  render();
});

elements.scanModeWideButton.addEventListener("click", () => {
  setScanPreviewMode(state, "wide");
  saveSideUi(state.activeSide);
  render();
});

elements.scanModeNarrowButton.addEventListener("click", () => {
  setScanPreviewMode(state, "narrow");
  saveSideUi(state.activeSide);
  render();
});

elements.scanModeSigintButton.addEventListener("click", () => {
  setScanPreviewMode(state, "sigint");
  saveSideUi(state.activeSide);
  render();
});

function updateManeuverPlan(mutator) {
  setPendingManeuverPlan(state, (plan) => {
    mutator(plan);
    return plan;
  });
  syncManeuverInputsFromState();
  updateManeuverLabels();
  saveSideUi(state.activeSide);
  render();
}

function bindBurnControl(rangeInput, numberInput, updater) {
  rangeInput.addEventListener("input", (event) => {
    const value = Number(event.target.value);
    numberInput.value = String(value);
    updateManeuverPlan((plan) => updater(plan, value));
  });

  numberInput.addEventListener("input", (event) => {
    const min = Number(numberInput.min);
    const max = Number(numberInput.max);
    const raw = Number(event.target.value);
    const value = Number.isFinite(raw) ? Math.max(min, Math.min(max, raw)) : 0;
    rangeInput.value = String(value);
    updateManeuverPlan((plan) => updater(plan, value));
  });
}

bindBurnControl(elements.burn1RadialInput, elements.burn1RadialNumber, (plan, value) => {
  plan.burn1.radial = value;
});
elements.burn1DelayInput.addEventListener("input", (event) => {
  const value = Number(event.target.value);
  elements.burn1DelayNumber.value = String(value);
  updateManeuverPlan((plan) => {
    plan.burn1DelayHours = value;
  });
});
elements.burn1DelayNumber.addEventListener("input", (event) => {
  const raw = Number(event.target.value);
  const value = Number.isFinite(raw) ? Math.max(0, Math.min(6, raw)) : 0;
  elements.burn1DelayInput.value = String(value);
  updateManeuverPlan((plan) => {
    plan.burn1DelayHours = value;
  });
});
bindBurnControl(elements.burn1InTrackInput, elements.burn1InTrackNumber, (plan, value) => {
  plan.burn1.inTrack = value;
});
bindBurnControl(elements.burn1CrossTrackInput, elements.burn1CrossTrackNumber, (plan, value) => {
  plan.burn1.crossTrack = value;
});
elements.enableBurn2Input.addEventListener("change", (event) => updateManeuverPlan((plan) => {
  plan.burn2Enabled = event.target.checked;
}));
elements.burn2DelayInput.addEventListener("input", (event) => {
  const value = Number(event.target.value);
  elements.burn2DelayNumber.value = String(value);
  updateManeuverPlan((plan) => {
    plan.burn2DelayHours = value;
  });
});
elements.burn2DelayNumber.addEventListener("input", (event) => {
  const raw = Number(event.target.value);
  const value = Number.isFinite(raw) ? Math.max(0.5, Math.min(48, raw)) : 6;
  elements.burn2DelayInput.value = String(value);
  updateManeuverPlan((plan) => {
    plan.burn2DelayHours = value;
  });
});
bindBurnControl(elements.burn2RadialInput, elements.burn2RadialNumber, (plan, value) => {
  plan.burn2.radial = value;
});
bindBurnControl(elements.burn2InTrackInput, elements.burn2InTrackNumber, (plan, value) => {
  plan.burn2.inTrack = value;
});
bindBurnControl(elements.burn2CrossTrackInput, elements.burn2CrossTrackNumber, (plan, value) => {
  plan.burn2.crossTrack = value;
});

function queueSelectedAction(type) {
  const selectedPiece = getSelectedPiece(state);
  if (!selectedPiece) {
    return;
  }

  const allowed =
    selectedPiece.side === state.activeSide &&
    ((type === "sigint_scan" && selectedPiece.type === "queen") ||
      ((type === "wide_scan" || type === "narrow_scan") && selectedPiece.type === "pawn"));

  if (!allowed) {
    return;
  }

  queueAction(state, selectedPiece.id, {
    type,
    azimuthDeg: state.scanPreviewAzimuthDeg,
    elevationDeg: state.scanPreviewElevationDeg
  });
  uiState.workflow = "idle";
  setScanPreviewMode(state, "off");
  saveSideUi(state.activeSide);
  render();
}

elements.queueScanButton.addEventListener("click", () => {
  if (state.scanPreviewMode === "wide") {
    queueSelectedAction("wide_scan");
  } else if (state.scanPreviewMode === "narrow") {
    queueSelectedAction("narrow_scan");
  } else if (state.scanPreviewMode === "sigint") {
    queueSelectedAction("sigint_scan");
  }
});

elements.queueMoveButton.addEventListener("click", () => {
  const selectedPiece = getSelectedPiece(state);
  if (!selectedPiece || selectedPiece.side !== state.activeSide) {
    return;
  }

  queueAction(state, selectedPiece.id, {
    type: "maneuver",
    plan: structuredClone(state.pendingManeuverPlan)
  });
  uiState.workflow = "idle";
  setPendingManeuverPlan(state, () => createEmptyManeuverPlan());
  saveSideUi(state.activeSide);
  render();
});

elements.cancelMoveButton.addEventListener("click", () => {
  uiState.workflow = "idle";
  setPendingManeuverPlan(state, () => createEmptyManeuverPlan());
  saveSideUi(state.activeSide);
  render();
});

elements.maneuverTimeline.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-timeline-action]");
  if (!button) {
    return;
  }

  const { timelineAction, pieceId } = button.dataset;
  if (!pieceId) {
    return;
  }

  let changed = false;
  if (timelineAction === "cancel-burn1") {
    changed = cancelQueuedManeuver(state, pieceId);
  } else if (timelineAction === "cancel-burn2") {
    changed = cancelScheduledBurn(state, pieceId);
  }

  if (!changed) {
    return;
  }

  saveSideUi(state.activeSide);
  render();
});

elements.clearActionButton.addEventListener("click", () => {
  const selectedPiece = getSelectedPiece(state);
  if (selectedPiece) {
    clearQueuedAction(state, selectedPiece.id);
  }
  uiState.workflow = "idle";
  setPendingManeuverPlan(state, () => createEmptyManeuverPlan());
  setScanPreviewMode(state, "off");
  saveSideUi(state.activeSide);
  render();
});

elements.orbitalCanvas.addEventListener("click", (event) => {
  handleCanvasPick(event, elements.orbitalCanvas, (x, y) =>
    findPieceAtOrbitalPoint(elements.orbitalCanvas, camera, state.pieces, x, y)
  );
});

elements.tacticalCanvas.addEventListener("click", (event) => {
  handleCanvasPick(event, elements.tacticalCanvas, (x, y) =>
    findPieceAtTacticalPoint(elements.tacticalCanvas, state, getVisiblePieces(state, state.activeSide), x, y)
  );
});

attachOrbitalCameraControls(elements.orbitalCanvas, camera, render);
elements.scanAzimuthInput.value = String(state.scanPreviewAzimuthDeg);
elements.scanElevationInput.value = String(state.scanPreviewElevationDeg);
syncManeuverInputsFromState();
updateManeuverLabels();
render();
