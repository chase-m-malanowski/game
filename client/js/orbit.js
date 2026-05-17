import { PHYSICS } from "./constants.js";
import {
  addVec3,
  crossVec3,
  dotVec3,
  lengthVec3,
  normalizeVec3,
  rotateX,
  rotateZ,
  scaleVec3,
  toRadians,
  vec3
} from "./math.js";

function solveEccentricAnomaly(meanAnomaly, eccentricity) {
  let eccentricAnomaly = meanAnomaly;

  for (let i = 0; i < 6; i += 1) {
    const numerator = eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly;
    const denominator = 1 - eccentricity * Math.cos(eccentricAnomaly);
    eccentricAnomaly -= numerator / denominator;
  }

  return eccentricAnomaly;
}

function meanMotion(semiMajorAxisKm) {
  return Math.sqrt(PHYSICS.MU / Math.pow(semiMajorAxisKm, 3));
}

export function propagateOrbit(orbit, deltaSeconds) {
  const e = orbit.eccentricity;
  const nu = toRadians(orbit.trueAnomalyDeg);
  const currentE =
    2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  const currentM = currentE - e * Math.sin(currentE);
  const nextM = currentM + meanMotion(orbit.semiMajorAxisKm) * deltaSeconds;
  const nextE = solveEccentricAnomaly(nextM, e);
  const nextNu =
    2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(nextE / 2), Math.sqrt(1 - e) * Math.cos(nextE / 2));

  return {
    ...orbit,
    trueAnomalyDeg: ((nextNu * 180) / Math.PI + 360) % 360
  };
}

export function orbitToPosition(orbit) {
  return orbitToStateVectors(orbit).position;
}

export function orbitToStateVectors(orbit) {
  const nu = toRadians(orbit.trueAnomalyDeg);
  const i = toRadians(orbit.inclinationDeg);
  const raan = toRadians(orbit.raanDeg);
  const argPe = toRadians(orbit.argumentOfPerigeeDeg);
  const p = orbit.semiMajorAxisKm * (1 - orbit.eccentricity ** 2);
  const radius = p / (1 + orbit.eccentricity * Math.cos(nu));
  const perifocalPosition = vec3(radius * Math.cos(nu), radius * Math.sin(nu), 0);
  const perifocalVelocity = scaleVec3(
    vec3(-Math.sin(nu), orbit.eccentricity + Math.cos(nu), 0),
    Math.sqrt(PHYSICS.MU / p)
  );

  return {
    position: rotateZ(rotateX(rotateZ(perifocalPosition, argPe), i), raan),
    velocity: rotateZ(rotateX(rotateZ(perifocalVelocity, argPe), i), raan)
  };
}

export function sampleOrbitPath(orbit, sampleCount) {
  const points = [];
  for (let index = 0; index <= sampleCount; index += 1) {
    const sampleOrbit = {
      ...orbit,
      trueAnomalyDeg: (index / sampleCount) * 360
    };
    points.push(orbitToPosition(sampleOrbit));
  }
  return points;
}

export function derivePlaneAngleDeg(orbit) {
  return (orbit.raanDeg + orbit.argumentOfPerigeeDeg) % 360;
}

export function getRICFrame(orbit) {
  const { position, velocity } = orbitToStateVectors(orbit);
  const radial = normalizeVec3(position);
  const crossTrack = normalizeVec3(crossVec3(position, velocity));
  const inTrack = normalizeVec3(crossVec3(crossTrack, radial));
  return {
    radial,
    inTrack,
    crossTrack
  };
}

export function stateVectorsToOrbit(position, velocity) {
  const rMag = lengthVec3(position);
  const vMag = lengthVec3(velocity);
  const hVec = crossVec3(position, velocity);
  const hMag = lengthVec3(hVec);
  const nVec = crossVec3(vec3(0, 0, 1), hVec);
  const nMag = lengthVec3(nVec);
  const eVec = scaleVec3(
    addVec3(
      scaleVec3(position, vMag * vMag - PHYSICS.MU / rMag),
      scaleVec3(velocity, -dotVec3(position, velocity))
    ),
    1 / PHYSICS.MU
  );
  const eccentricity = lengthVec3(eVec);
  const energy = (vMag * vMag) / 2 - PHYSICS.MU / rMag;
  const semiMajorAxisKm = Math.abs(energy) < 1e-8 ? rMag : -PHYSICS.MU / (2 * energy);
  const inclinationDeg = (Math.acos(hVec.z / (hMag || 1)) * 180) / Math.PI;
  const raanDeg = normalizeDegrees((Math.atan2(nVec.y, nVec.x) * 180) / Math.PI);

  let argumentOfPerigeeDeg = 0;
  let trueAnomalyDeg = 0;

  if (eccentricity > 1e-6 && nMag > 1e-6) {
    const arg = Math.acos(clampUnit(dotVec3(nVec, eVec) / (nMag * eccentricity)));
    argumentOfPerigeeDeg = ((eVec.z >= 0 ? arg : Math.PI * 2 - arg) * 180) / Math.PI;
    const nu = Math.acos(clampUnit(dotVec3(eVec, position) / (eccentricity * rMag)));
    trueAnomalyDeg = ((dotVec3(position, velocity) >= 0 ? nu : Math.PI * 2 - nu) * 180) / Math.PI;
  } else if (nMag > 1e-6) {
    const nu = Math.acos(clampUnit(dotVec3(nVec, position) / (nMag * rMag)));
    trueAnomalyDeg = ((position.z >= 0 ? nu : Math.PI * 2 - nu) * 180) / Math.PI;
  } else {
    trueAnomalyDeg = normalizeDegrees((Math.atan2(position.y, position.x) * 180) / Math.PI);
  }

  return {
    semiMajorAxisKm,
    eccentricity,
    inclinationDeg,
    raanDeg,
    argumentOfPerigeeDeg: normalizeDegrees(argumentOfPerigeeDeg),
    trueAnomalyDeg: normalizeDegrees(trueAnomalyDeg)
  };
}

function clampUnit(value) {
  return Math.max(-1, Math.min(1, value));
}

export function positionToRICSpherical(originOrbit, originPosition, targetPosition) {
  const rel = {
    x: targetPosition.x - originPosition.x,
    y: targetPosition.y - originPosition.y,
    z: targetPosition.z - originPosition.z
  };
  const range = Math.sqrt(rel.x * rel.x + rel.y * rel.y + rel.z * rel.z);
  const frame = getRICFrame(originOrbit);
  const localX = -dotVec3(rel, frame.radial);
  const localY = dotVec3(rel, frame.inTrack);
  const localZ = dotVec3(rel, frame.crossTrack);
  const azimuthDeg = normalizeSignedDegrees((Math.atan2(localY, localX) * 180) / Math.PI);
  const elevationDeg = (Math.asin(localZ / (range || 1)) * 180) / Math.PI;
  return { azimuthDeg, elevationDeg, rangeKm: range };
}

export function positionToLocalSpherical(origin, target) {
  const rel = {
    x: target.x - origin.x,
    y: target.y - origin.y,
    z: target.z - origin.z
  };
  const range = Math.sqrt(rel.x * rel.x + rel.y * rel.y + rel.z * rel.z);
  const azimuthDeg = (((Math.atan2(rel.y, rel.x) * 180) / Math.PI) + 360) % 360;
  const elevationDeg = (Math.asin(rel.z / (range || 1)) * 180) / Math.PI;
  return { azimuthDeg, elevationDeg, rangeKm: range };
}

export function directionFromAzEl(azimuthDeg, elevationDeg) {
  const az = toRadians(azimuthDeg);
  const el = toRadians(elevationDeg);
  return vec3(
    Math.cos(el) * Math.cos(az),
    Math.cos(el) * Math.sin(az),
    Math.sin(el)
  );
}

export function directionFromRICAzEl(orbit, azimuthDeg, elevationDeg) {
  const az = toRadians(azimuthDeg);
  const el = toRadians(elevationDeg);
  const frame = getRICFrame(orbit);
  const x = Math.cos(el) * Math.cos(az);
  const y = Math.cos(el) * Math.sin(az);
  const z = Math.sin(el);
  return addVec3(
    addVec3(scaleVec3(frame.radial, -x), scaleVec3(frame.inTrack, y)),
    scaleVec3(frame.crossTrack, z)
  );
}

export function ricVectorToInertial(orbit, radial, inTrack, crossTrack) {
  const frame = getRICFrame(orbit);
  return addVec3(
    addVec3(scaleVec3(frame.radial, radial), scaleVec3(frame.inTrack, inTrack)),
    scaleVec3(frame.crossTrack, crossTrack)
  );
}

export function applyRICBurn(orbit, burn) {
  const { position, velocity } = orbitToStateVectors(orbit);
  const deltaV = ricVectorToInertial(
    orbit,
    burn.radial ?? 0,
    burn.inTrack ?? 0,
    burn.crossTrack ?? 0
  );
  return stateVectorsToOrbit(position, addVec3(velocity, scaleVec3(deltaV, 0.001)));
}

export function normalizeDegrees(value) {
  return ((value % 360) + 360) % 360;
}

export function normalizeSignedDegrees(value) {
  const wrapped = normalizeDegrees(value);
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function shortestAngleDifferenceDeg(a, b) {
  const diff = normalizeDegrees(a - b + 180) - 180;
  return diff < -180 ? diff + 360 : diff;
}
