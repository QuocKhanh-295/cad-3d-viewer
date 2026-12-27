/**
 * Sample model: a belt-driven centrifugal pump built entirely in code (no file needed).
 * The machine axis is the X axis. The pulley is at −X, the suction inlet at +X. Units are mm.
 *
 * Mating dimensions follow common standards: 6205 bearings (25×52×15),
 * a 6×6 parallel key for the Ø20 shaft, belt profile A with a 34° groove angle.
 */
import { BoxGeometry, Mesh, MeshStandardMaterial, Path, SphereGeometry, TorusGeometry } from 'three';
import {
  addHole, addHoleCircle, circlePattern, disc, extrudeX, extrudeY, hexagon, keyedCircle, merge, polygon, revolve,
} from './solidPrimitives.js';

const material = (name, color, metalness, roughness) =>
  Object.assign(new MeshStandardMaterial({ color, metalness, roughness }), { name });

const MATERIALS = () => ({
  paintedIron: material('Painted gray cast iron', 0x943f2b, 0.05, 0.6),
  castIron: material('Gray cast iron', 0x8b959e, 0.55, 0.5),
  steel: material('C45 steel', 0xc9d2da, 0.92, 0.26),
  bearingSteel: material('Bearing steel', 0xdde4ea, 0.95, 0.16),
  bronze: material('Bronze', 0xd39a55, 0.88, 0.34),
  brass: material('Brass', 0xe0b85e, 0.88, 0.32),
  zinc: material('Zinc-plated steel', 0xaebac6, 0.85, 0.36),
  carbon: material('Graphite', 0x2d343b, 0.2, 0.62),
  ceramic: material('Al2O3 ceramic', 0xe9e4d6, 0.02, 0.4),
});

/* ---------- Casing: volute with a growing cross-section ---------- */

const VOLUTE = { inner: 62, outer: 90, wall: 8, top: 110 };

/** Outer contour of the volute and discharge pipe, clockwise from the top of the pipe. */
function voluteOuterPoints() {
  const { inner, outer, wall, top } = VOLUTE;
  const growth = (outer - inner) / (Math.PI * 2);
  const radius = (angle) => inner + growth * angle + wall;
  const leftWall = inner - wall;
  let exit = 0.2;
  while (radius(exit) * Math.cos(exit) > leftWall) exit += 0.002; // where the volute meets the discharge pipe wall
  const points = [[outer + wall, top], [outer + wall, 0]];
  const steps = 96;
  for (let i = 1; i <= steps; i++) {
    const angle = Math.PI * 2 + ((exit - Math.PI * 2) * i) / steps;
    points.push([radius(angle) * Math.cos(angle), radius(angle) * Math.sin(angle)]);
  }
  points.push([leftWall, top]);
  return points;
}

/** Volute wall: the outer contour minus the flow channel, open at the discharge. */
function voluteWallShape() {
  const { inner, outer, top } = VOLUTE;
  const growth = (outer - inner) / (Math.PI * 2);
  let tongue = 0.05;
  while ((inner + growth * tongue) * Math.cos(tongue) > inner) tongue += 0.001;
  const lining = [[inner, top]];
  const steps = 110;
  for (let i = 0; i <= steps; i++) {
    const angle = tongue + ((Math.PI * 2 - tongue) * i) / steps;
    const r = inner + growth * angle;
    lining.push([r * Math.cos(angle), r * Math.sin(angle)]);
  }
  lining.push([outer, top]);
  return polygon([...voluteOuterPoints(), ...lining]);
}

function buildCasing(m) {
  const backWall = addHole(polygon(voluteOuterPoints()), 16);
  const frontWall = addHole(polygon(voluteOuterPoints()), 66);
  const coverSeat = addHoleCircle(addHole(disc(88), 66), 6, 76, 4, Math.PI / 6);
  const outletFlange = addHoleCircle(addHole(disc(40), 14), 4, 31, 4.5, Math.PI / 4);
  const outlet = extrudeY(outletFlange, VOLUTE.top, VOLUTE.top + 10);
  outlet.translate(67, 0, -(VOLUTE.inner + VOLUTE.outer) / 2);
  return [
    [extrudeX(backWall, 42, 50), m.paintedIron],
    [extrudeX(voluteWallShape(), 50, 84), m.paintedIron],
    [extrudeX(frontWall, 84, 90), m.paintedIron],
    [extrudeX(coverSeat, 90, 96), m.paintedIron],
    [outlet, m.paintedIron],
  ];
}

/* ---------- Remaining parts ---------- */

function buildCover(m) {
  const plate = addHoleCircle(addHole(disc(86), 28), 6, 76, 4.5, Math.PI / 6);
  const flange = addHoleCircle(addHole(disc(44), 20), 4, 35, 4.5, Math.PI / 4);
  return [
    [extrudeX(plate, 96, 106), m.castIron],
    [revolve([[24, 83], [65.5, 83], [65.5, 96], [28, 96], [28, 134], [20, 134], [20, 92]]), m.castIron],
    [extrudeX(flange, 134, 144), m.castIron],
  ];
}

function buildCoverBolts(m) {
  const geometries = circlePattern(6, 76, Math.PI / 6).flatMap(([x, y]) => [
    extrudeX(hexagon(13), 106, 111.3).translate(0, y, -x),
    revolve([[0, 86], [3.2, 86], [4, 87], [4, 106], [0, 106]], 24).translate(0, y, -x),
  ]);
  return [[merge(geometries), m.zinc]];
}

function buildImpeller(m) {
  const vane = (() => {
    const centre = (r) => -((r - 17) / 39) * 1.15; // backward-curved vanes
    const side = (sign) =>
      Array.from({ length: 19 }, (_, i) => {
        const r = 17 + (39 * i) / 18;
        const angle = centre(r) + (sign * 1.7) / r;
        return [r * Math.cos(angle), r * Math.sin(angle)];
      });
    return polygon([...side(-1), ...side(1).reverse()]);
  })();
  const vanes = Array.from({ length: 6 }, (_, i) => extrudeX(vane, 65, 80).rotateX((i * Math.PI) / 3));
  return [
    [revolve([[9, 61], [56, 61], [56, 65], [19, 65], [15, 69], [15, 82], [9, 82]]), m.bronze],
    [merge(vanes), m.bronze],
  ];
}

function buildImpellerNut(m) {
  return [[extrudeX(addHole(hexagon(21), 7), 82, 94.8), m.brass]];
}

function buildSeal(m) {
  const springs = [56.2, 58, 59.8].map((x) => new TorusGeometry(14.2, 0.75, 12, 64).rotateY(Math.PI / 2).translate(x, 0, 0));
  return [
    [revolve([[12.8, 44], [16, 44], [16, 50], [12.8, 50]], 64), m.ceramic],
    [revolve([[12.5, 50], [15.6, 50], [15.6, 55], [12.5, 55]], 64), m.carbon],
    [merge(springs), m.steel],
  ];
}

function buildShaft(m) {
  const seat = keyedCircle(10, 6, -3.5);
  const body = [
    [0, -66], [12.5, -66], [12.5, -33], [16, -33], [16, 13], [12.5, 13], [12.5, 61],
    [9, 61], [9, 81.5], [7, 81.5], [7, 97], [6, 98], [0, 98],
  ];
  return [
    [extrudeX(seat, -108, -66, 64), m.steel],
    [revolve(body), m.steel],
  ];
}

function buildKey(m) {
  // Ø20 shaft with a 3.5 mm deep keyway, so the bottom of the key sits at radius 6.5 mm.
  return [[new BoxGeometry(28, 6, 6).translate(-83.5, 9.5, 0), m.brass]];
}

function buildBearing(m, x0) {
  const centre = x0 + 7.5;
  const pitch = 19.25, ball = 3.97;
  const groove = (shoulder, sign) => {
    const half = Math.sqrt(ball ** 2 - (pitch - shoulder) ** 2);
    const limit = Math.asin(half / ball);
    return Array.from({ length: 13 }, (_, i) => {
      const angle = -limit + (2 * limit * i) / 12;
      return [pitch + sign * ball * Math.cos(angle), centre + ball * Math.sin(angle)];
    });
  };
  const x1 = x0 + 15;
  const inner = [[12.5, x1 - 1], [12.5, x0 + 1], [13.5, x0], [16.6, x0], ...groove(16.6, -1), [16.6, x1], [13.5, x1]];
  const outer = [[26, x0 + 1], [26, x1 - 1], [25, x1], [21.9, x1], ...groove(21.9, 1).reverse(), [21.9, x0], [25, x0]];
  const balls = circlePattern(9, pitch).map(([y, z]) => new SphereGeometry(ball - 0.05, 24, 16).translate(centre, y, z));
  return [
    [revolve(outer), m.bearingSteel],
    [revolve(inner), m.bearingSteel],
    [merge(balls), m.bearingSteel],
    [revolve([[18.4, centre - 4.6], [20.1, centre - 4.6], [20.1, centre - 3], [18.4, centre - 3]]), m.brass],
    [revolve([[18.4, centre + 3], [20.1, centre + 3], [20.1, centre + 4.6], [18.4, centre + 4.6]]), m.brass],
  ];
}

function buildHousing(m) {
  const barrel = [
    [26, -52], [36, -52], [36, 32], [55, 32], [55, 42], [26, 42], [26, 13], [22, 13], [22, -33], [26, -33],
  ];
  const web = polygon([[-20, -30], [-46, -85], [46, -85], [20, -30]]);
  const base = polygon([[-46, -60], [26, -60], [26, 60], [-46, 60]]);
  for (const [x, z] of [[-34, -48], [14, -48], [-34, 48], [14, 48]]) addHole(base, 5.5, x, z);
  return [
    [revolve(barrel), m.paintedIron],
    [extrudeX(web, -17, -3), m.paintedIron],
    [new BoxGeometry(60, 54, 10).translate(-10, -58, 0), m.paintedIron],
    [extrudeY(base, -95, -85), m.paintedIron],
  ];
}

function buildPulley(m) {
  const hub = disc(17);
  hub.holes.push(keyedCircle(10, 6, 2.8, Path));
  const web = addHoleCircle(addHole(disc(34), 17), 5, 25.5, 5.5, Math.PI / 2);
  const rim = [
    [34, -101], [53.3, -101],
    [53.3, -97.51], [41.3, -93.84], [41.3, -88.16], [53.3, -84.49],
    [53.3, -82.51], [41.3, -78.84], [41.3, -73.16], [53.3, -69.49],
    [53.3, -66], [34, -66],
  ];
  return [
    [extrudeX(hub, -101, -66), m.castIron],
    [extrudeX(web, -90, -77), m.castIron],
    [revolve(rim), m.castIron],
  ];
}

/* ---------- Part list: geometry + annotation + removal direction (mm) ---------- */

const PARTS = [
  {
    id: 'cover-bolts', name: 'Cover bolts M8×20 (6 pcs)', build: buildCoverBolts, explode: [500, 0, 0],
    material: 'Grade 8.8 steel, zinc-plated',
    specs: [['Thread', 'M8 × 1.25'], ['Shank length', '20 mm'], ['Hex head', '13 mm across flats'], ['Pitch circle', 'Ø152 mm, spaced 60° apart']],
    description: 'Clamp the suction cover to the casing to keep the pump chamber sealed. Tighten in a star pattern so the cover does not warp.',
  },
  {
    id: 'cover', name: 'Suction cover', build: buildCover, explode: [424, 0, 0],
    material: 'Gray cast iron EN-GJL-200',
    specs: [['Outer diameter', 'Ø172 mm'], ['Suction inlet', 'Ø40 mm'], ['Locating spigot', 'Ø131 mm']],
    description: 'Guides water into the eye of the impeller and closes the volute. The locating spigot keeps an even gap between the cover and the vanes.',
  },
  {
    id: 'impeller-nut', name: 'Impeller nut M14', build: buildImpellerNut, explode: [394, 0, 0],
    material: 'Brass',
    specs: [['Thread', 'M14, tightens against rotation'], ['Hex size', '21 mm across flats'], ['Height', '12.8 mm']],
    description: 'Locks the impeller axially. The thread direction is chosen so that the drag of the water tends to tighten it further.',
  },
  {
    id: 'impeller', name: 'Impeller', build: buildImpeller, explode: [374, 0, 0],
    material: 'Cast bronze',
    specs: [['Diameter', 'Ø112 mm'], ['Vanes', '6, backward-curved'], ['Type', 'Semi-open, single back shroud'], ['Shaft bore', 'Ø18 mm']],
    description: 'Transfers mechanical energy from the shaft to the water. Centrifugal force drives water from the eye to the rim, creating a low-pressure zone that draws in more water.',
  },
  {
    id: 'casing', name: 'Pump casing (volute)', build: buildCasing, explode: [318, 0, 0],
    material: 'Gray cast iron EN-GJL-200, painted',
    specs: [['Wall thickness', '8 mm'], ['Volute radius', '62 → 90 mm'], ['Discharge outlet', 'Ø28 mm']],
    description: 'Collects the water leaving the impeller. The growing cross-section of the volute slows the flow and turns kinetic energy into pressure at the outlet.',
  },
  {
    id: 'seal', name: 'Mechanical seal', build: buildSeal, explode: [276, 0, 0],
    material: 'Graphite / Al₂O₃ ceramic, steel spring',
    specs: [['Shaft diameter', 'Ø25 mm'], ['Seal faces', 'Graphite – ceramic'], ['Closing force', 'Axial spring']],
    description: 'Stops water in the pump chamber from leaking along the shaft to the bearings. The spring keeps the two flat faces pressed together.',
  },
  {
    id: 'bearing-pump', name: 'Bearing 6205 (pump side)', build: (m) => buildBearing(m, 13), explode: [48, 0, 0],
    material: 'Bearing steel, brass cage',
    specs: [['Size d × D × B', '25 × 52 × 15 mm'], ['Type', 'Single-row deep groove ball bearing'], ['Balls', '9']],
    description: 'Supports the shaft on the impeller side. Carries the radial load and part of the axial load caused by water pressure.',
  },
  {
    id: 'shaft', name: 'Stepped shaft', build: buildShaft, explode: [200, 0, 0],
    material: 'C45 steel, quenched and tempered',
    specs: [['Length', '206 mm'], ['Bearing seats', 'Ø25 mm'], ['Shoulder', 'Ø32 mm'], ['Pulley seat', 'Ø20 mm, 6 mm keyway']],
    description: 'Transmits torque from the pulley to the impeller. The steps locate the bearings, seal and impeller axially.',
  },
  {
    id: 'key', name: 'Parallel key 6×6×28', build: buildKey, explode: [200, 34, 0],
    material: 'C45 steel',
    specs: [['Size b × h × l', '6 × 6 × 28 mm'], ['Shaft keyway', '3.5 mm deep'], ['Hub keyway', '2.8 mm deep']],
    description: 'Transmits torque between the pulley and the shaft through its two side faces. Keys are usually made weaker than the shaft, so under overload the key fails first and protects it.',
  },
  {
    id: 'housing', name: 'Bearing housing', build: buildHousing, explode: [0, 0, 0],
    material: 'Gray cast iron EN-GJL-200, painted',
    specs: [['Bearing bores', 'Ø52 mm (2 places)'], ['Distance between shoulders', '46 mm'], ['Shaft center to base', '95 mm']],
    description: 'Keeps the two bearings aligned, connects to the pump casing and carries the whole load to the machine base through four foundation bolts.',
  },
  {
    id: 'bearing-pulley', name: 'Bearing 6205 (pulley side)', build: (m) => buildBearing(m, -48), explode: [-42, 0, 0],
    material: 'Bearing steel, brass cage',
    specs: [['Size d × D × B', '25 × 52 × 15 mm'], ['Type', 'Single-row deep groove ball bearing'], ['Balls', '9']],
    description: 'Supports the shaft on the pulley side and carries most of the radial load from belt tension.',
  },
  {
    id: 'pulley', name: 'V-belt pulley, 2 grooves', build: buildPulley, explode: [-46, 0, 0],
    material: 'Gray cast iron EN-GJL-150',
    specs: [['Belt profile', 'A, two grooves'], ['Pitch diameter', 'Ø100 mm'], ['Groove angle', '34°'], ['Width', '35 mm']],
    description: 'Receives motion from the motor through two V-belts. The inclined groove walls increase grip through the wedge effect.',
  },
];

/** @returns {import('./modelLoaderAdapter.js').LoadedModel} */
export function buildDemoPump() {
  const materials = MATERIALS();
  return {
    ref: { kind: 'demo', name: 'Water pump (sample)', byteLength: 0, fingerprint: 'demo-pump-1' },
    title: 'Centrifugal pump assembly',
    description:
      'A single-stage pump driven by a V-belt pulley. Click any part to see its material, specifications and function.',
    bytes: null,
    parts: PARTS.map(({ id, name, build, explode, material: materialName, specs, description }) => ({
      id,
      name,
      objects: build(materials).map(([geometry, meshMaterial]) => new Mesh(geometry, meshMaterial)),
      annotation: { material: materialName, specs, description },
      explode,
    })),
  };
}
