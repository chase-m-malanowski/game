const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function toRadians(degrees) {
  return degrees * DEG2RAD;
}

export function toDegrees(radians) {
  return radians * RAD2DEG;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function addVec3(a, b) {
  return vec3(a.x + b.x, a.y + b.y, a.z + b.z);
}

export function subVec3(a, b) {
  return vec3(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function scaleVec3(v, scalar) {
  return vec3(v.x * scalar, v.y * scalar, v.z * scalar);
}

export function dotVec3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a, b) {
  return vec3(
    a.y * b.z - a.z * b.y,
    a.z * b.x - a.x * b.z,
    a.x * b.y - a.y * b.x
  );
}

export function lengthVec3(v) {
  return Math.sqrt(dotVec3(v, v));
}

export function normalizeVec3(v) {
  const length = lengthVec3(v) || 1;
  return scaleVec3(v, 1 / length);
}

export function rotateX(v, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}

export function rotateY(v, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

export function rotateZ(v, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}
