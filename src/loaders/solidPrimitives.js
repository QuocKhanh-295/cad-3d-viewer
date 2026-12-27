/**
 * Parametric machine solids. The rotation axis is X; units are mm.
 * Every solid is watertight, so section cuts are filled correctly.
 */
import {
  BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Path, Shape,
} from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const SMOOTH_COS = Math.cos((35 * Math.PI) / 180);

/**
 * Revolves a closed profile around the X axis.
 * Unlike LatheGeometry, shoulders and grooves stay sharp and only evenly curved stretches are smoothed.
 * @param {[number, number][]} profile  points as [radius, x]
 */
export function revolve(profile, segments = 96) {
  let area = 0;
  profile.forEach(([r, x], i) => {
    const [r2, x2] = profile[(i + 1) % profile.length];
    area += r * x2 - r2 * x;
  });
  const points = area > 0 ? profile : [...profile].reverse();
  const count = points.length;

  const normals = points.map(([r, x], i) => {
    const [r2, x2] = points[(i + 1) % count];
    const length = Math.hypot(r2 - r, x2 - x) || 1;
    return [(x2 - x) / length, -(r2 - r) / length];
  });
  const blend = (a, b) => {
    if (a[0] * b[0] + a[1] * b[1] < SMOOTH_COS) return a;
    const sum = [a[0] + b[0], a[1] + b[1]];
    const length = Math.hypot(...sum);
    return [sum[0] / length, sum[1] / length];
  };

  const position = [];
  const normal = [];
  const index = [];
  for (let i = 0; i < count; i++) {
    const start = points[i];
    const end = points[(i + 1) % count];
    if (start[0] < 1e-6 && end[0] < 1e-6) continue; // segment lies on the rotation axis
    const own = normals[i];
    const n0 = blend(own, normals[(i - 1 + count) % count]);
    const n1 = blend(own, normals[(i + 1) % count]);
    const base = position.length / 3;
    for (let s = 0; s <= segments; s++) {
      const angle = ((s % segments) / segments) * Math.PI * 2;
      const c = Math.cos(angle), k = Math.sin(angle);
      position.push(start[1], start[0] * c, start[0] * k, end[1], end[0] * c, end[0] * k);
      normal.push(n0[1], n0[0] * c, n0[0] * k, n1[1], n1[0] * c, n1[0] * k);
    }
    for (let s = 0; s < segments; s++) {
      const a = base + s * 2;
      if (start[0] > 1e-6) index.push(a, a + 2, a + 1);
      if (end[0] > 1e-6) index.push(a + 1, a + 2, a + 3);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Extrudes a 2D profile along X from x0 to x1. In the profile: x → −Z, y → +Y. */
export function extrudeX(shape, x0, x1, curveSegments = 48) {
  const geometry = new ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments });
  geometry.rotateY(Math.PI / 2).translate(x0, 0, 0);
  return finish(geometry);
}

/** Extrudes a 2D profile along Y from y0 to y1. In the profile: x → +X, y → −Z. */
export function extrudeY(shape, y0, y1, curveSegments = 48) {
  const geometry = new ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments });
  geometry.rotateX(-Math.PI / 2).translate(0, y0, 0);
  return finish(geometry);
}

function finish(geometry) {
  geometry.deleteAttribute('uv');
  geometry.clearGroups();
  return toCreasedNormals(geometry, Math.PI / 6);
}

/** Merges several solids into one mesh (balls, bolts…). */
export function merge(geometries) {
  const flat = geometries.map((geometry) => {
    const copy = geometry.index ? geometry.toNonIndexed() : geometry;
    copy.deleteAttribute('uv');
    return copy;
  });
  return mergeGeometries(flat);
}

export function polygon(points) {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  return shape;
}

export function disc(radius) {
  return new Shape().absarc(0, 0, radius, 0, Math.PI * 2, false);
}

export function addHole(shape, radius, x = 0, y = 0) {
  shape.holes.push(new Path().absarc(x, y, radius, 0, Math.PI * 2, true));
  return shape;
}

/** Drills `count` evenly spaced holes on a pitch circle of radius `pitchRadius`. */
export function addHoleCircle(shape, count, pitchRadius, radius, phase = 0) {
  for (const [x, y] of circlePattern(count, pitchRadius, phase)) addHole(shape, radius, x, y);
  return shape;
}

export function circlePattern(count, radius, phase = 0) {
  return Array.from({ length: count }, (_, i) => {
    const angle = phase + (i / count) * Math.PI * 2;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
}

/** Circle with a keyway on the +Y side. Negative `depth` cuts inward (shaft); positive cuts outward (bore). */
export function keyedCircle(radius, keyWidth, depth, PathType = Shape) {
  const half = keyWidth / 2;
  const angle = Math.asin(half / radius);
  const path = new PathType();
  path.moveTo(half, radius * Math.cos(angle));
  path.lineTo(half, radius + depth);
  path.lineTo(-half, radius + depth);
  path.lineTo(-half, radius * Math.cos(angle));
  path.absarc(0, 0, radius, Math.PI / 2 + angle, Math.PI / 2 - angle + Math.PI * 2, false);
  path.closePath();
  return path;
}

/** Regular hexagon by wrench size (distance across flats). */
export function hexagon(acrossFlats) {
  return polygon(circlePattern(6, acrossFlats / Math.sqrt(3), Math.PI / 6));
}
