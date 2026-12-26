/**
 * Mô hình mẫu: cụm bơm nước ly tâm dẫn động đai, dựng hoàn toàn bằng mã (không cần file).
 * Trục máy trùng trục X. Phía −X là puly, phía +X là cửa hút. Đơn vị mm.
 *
 * Kích thước lắp ghép lấy theo bảng tiêu chuẩn thông dụng: ổ lăn 6205 (25×52×15),
 * then bằng 6×6 cho trục Ø20, rãnh đai loại A góc 34°.
 */
import { BoxGeometry, Mesh, MeshStandardMaterial, Path, SphereGeometry, TorusGeometry } from 'three';
import {
  addHole, addHoleCircle, circlePattern, disc, extrudeX, extrudeY, hexagon, keyedCircle, merge, polygon, revolve,
} from './solidPrimitives.js';

const material = (name, color, metalness, roughness) =>
  Object.assign(new MeshStandardMaterial({ color, metalness, roughness }), { name });

const MATERIALS = () => ({
  paintedIron: material('Gang xám sơn chống gỉ', 0x943f2b, 0.05, 0.6),
  castIron: material('Gang xám', 0x8b959e, 0.55, 0.5),
  steel: material('Thép C45', 0xc9d2da, 0.92, 0.26),
  bearingSteel: material('Thép ổ lăn', 0xdde4ea, 0.95, 0.16),
  bronze: material('Đồng thanh', 0xd39a55, 0.88, 0.34),
  brass: material('Đồng thau', 0xe0b85e, 0.88, 0.32),
  zinc: material('Thép mạ kẽm', 0xaebac6, 0.85, 0.36),
  carbon: material('Graphit', 0x2d343b, 0.2, 0.62),
  ceramic: material('Gốm Al2O3', 0xe9e4d6, 0.02, 0.4),
});

/* ---------- Vỏ bơm: buồng xoắn có tiết diện tăng dần ---------- */

const VOLUTE = { inner: 62, outer: 90, wall: 8, top: 110 };

/** Biên ngoài của buồng xoắn kèm ống đẩy, đi theo chiều kim đồng hồ từ đỉnh ống. */
function voluteOuterPoints() {
  const { inner, outer, wall, top } = VOLUTE;
  const growth = (outer - inner) / (Math.PI * 2);
  const radius = (angle) => inner + growth * angle + wall;
  const leftWall = inner - wall;
  let exit = 0.2;
  while (radius(exit) * Math.cos(exit) > leftWall) exit += 0.002; // nơi vỏ xoắn gặp vách ống đẩy
  const points = [[outer + wall, top], [outer + wall, 0]];
  const steps = 96;
  for (let i = 1; i <= steps; i++) {
    const angle = Math.PI * 2 + ((exit - Math.PI * 2) * i) / steps;
    points.push([radius(angle) * Math.cos(angle), radius(angle) * Math.sin(angle)]);
  }
  points.push([leftWall, top]);
  return points;
}

/** Vách buồng xoắn: biên ngoài trừ đi lòng dẫn, hở ở miệng ống đẩy. */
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

/* ---------- Các chi tiết còn lại ---------- */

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
    const centre = (r) => -((r - 17) / 39) * 1.15; // cánh cong ngược chiều quay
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
  // Trục Ø20, rãnh trục sâu 3,5 mm → đáy then nằm ở bán kính 6,5 mm.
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

/* ---------- Danh mục chi tiết: hình học + chú thích + hướng tháo (mm) ---------- */

const PARTS = [
  {
    id: 'cover-bolts', name: 'Bulông nắp M8×20 (6 cái)', build: buildCoverBolts, explode: [500, 0, 0],
    material: 'Thép cấp bền 8.8, mạ kẽm',
    specs: [['Ren', 'M8 × 1,25'], ['Chiều dài thân', '20 mm'], ['Đầu lục giác', 's = 13 mm'], ['Vòng chia', 'Ø152 mm, cách đều 60°']],
    description: 'Ép nắp hút lên vỏ bơm để giữ kín buồng bơm. Siết đối xứng theo hình sao để nắp không bị vênh.',
  },
  {
    id: 'cover', name: 'Nắp hút', build: buildCover, explode: [424, 0, 0],
    material: 'Gang xám GX 200',
    specs: [['Đường kính ngoài', 'Ø172 mm'], ['Cửa hút', 'Ø40 mm'], ['Gờ định tâm', 'Ø131 mm']],
    description: 'Dẫn nước vào tâm cánh bơm và đậy kín buồng xoắn. Gờ định tâm giữ khe hở đều giữa nắp và mép cánh.',
  },
  {
    id: 'impeller-nut', name: 'Đai ốc hãm cánh bơm M14', build: buildImpellerNut, explode: [394, 0, 0],
    material: 'Đồng thau',
    specs: [['Ren', 'M14, chiều siết ngược chiều quay'], ['Đầu lục giác', 's = 21 mm'], ['Chiều cao', '12,8 mm']],
    description: 'Khoá cánh bơm theo phương dọc trục. Chiều ren chọn sao cho lực cản của nước có xu hướng siết chặt thêm.',
  },
  {
    id: 'impeller', name: 'Cánh bơm (bánh công tác)', build: buildImpeller, explode: [374, 0, 0],
    material: 'Đồng thanh đúc',
    specs: [['Đường kính', 'Ø112 mm'], ['Số cánh', '6, cong ngược chiều quay'], ['Kiểu', 'Hở, một đĩa sau'], ['Lỗ lắp trục', 'Ø18 mm']],
    description: 'Truyền cơ năng từ trục cho dòng nước. Lực ly tâm đẩy nước từ tâm ra mép cánh, tạo vùng áp thấp hút nước mới vào.',
  },
  {
    id: 'casing', name: 'Vỏ bơm (buồng xoắn)', build: buildCasing, explode: [318, 0, 0],
    material: 'Gang xám GX 200, sơn chống gỉ',
    specs: [['Chiều dày thành', '8 mm'], ['Bán kính xoắn', '62 → 90 mm'], ['Cửa đẩy', 'Ø28 mm']],
    description: 'Gom nước rời cánh bơm. Tiết diện buồng xoắn tăng dần làm dòng chảy chậm lại, biến động năng thành áp suất ở cửa đẩy.',
  },
  {
    id: 'seal', name: 'Phớt cơ khí', build: buildSeal, explode: [276, 0, 0],
    material: 'Graphit / gốm Al₂O₃, lò xo thép',
    specs: [['Đường kính trục', 'Ø25 mm'], ['Cặp mặt ma sát', 'Graphit – gốm'], ['Lực ép', 'Lò xo dọc trục']],
    description: 'Ngăn nước trong buồng bơm rò theo trục sang ổ lăn. Hai mặt phẳng ma sát luôn được lò xo ép sát vào nhau.',
  },
  {
    id: 'bearing-pump', name: 'Ổ lăn 6205 (phía bơm)', build: (m) => buildBearing(m, 13), explode: [48, 0, 0],
    material: 'Thép ổ lăn, vòng cách đồng thau',
    specs: [['Kích thước d × D × B', '25 × 52 × 15 mm'], ['Kiểu', 'Bi đỡ một dãy'], ['Số bi', '9']],
    description: 'Đỡ trục ở phía cánh bơm, chịu lực hướng kính và một phần lực dọc trục do áp suất nước gây ra.',
  },
  {
    id: 'shaft', name: 'Trục bậc', build: buildShaft, explode: [200, 0, 0],
    material: 'Thép C45, tôi cải thiện',
    specs: [['Chiều dài', '206 mm'], ['Ngõng lắp ổ lăn', 'Ø25 mm'], ['Vai trục', 'Ø32 mm'], ['Đoạn lắp puly', 'Ø20 mm, rãnh then 6 mm']],
    description: 'Truyền mô-men xoắn từ puly đến cánh bơm. Các bậc trục định vị ổ lăn, phớt và cánh bơm theo phương dọc trục.',
  },
  {
    id: 'key', name: 'Then bằng 6×6×28', build: buildKey, explode: [200, 34, 0],
    material: 'Thép C45',
    specs: [['Kích thước b × h × l', '6 × 6 × 28 mm'], ['Rãnh trên trục', 'sâu 3,5 mm'], ['Rãnh trên mayơ', 'sâu 2,8 mm']],
    description: 'Truyền mô-men giữa puly và trục qua hai mặt bên. Then thường được chọn yếu hơn trục để hỏng trước, bảo vệ trục khi quá tải.',
  },
  {
    id: 'housing', name: 'Gối đỡ trục', build: buildHousing, explode: [0, 0, 0],
    material: 'Gang xám GX 200, sơn chống gỉ',
    specs: [['Lỗ lắp ổ lăn', 'Ø52 mm (2 vị trí)'], ['Khoảng cách hai gờ chặn', '46 mm'], ['Tâm trục đến mặt đế', '95 mm']],
    description: 'Giữ hai ổ lăn đồng tâm, nối với vỏ bơm và truyền toàn bộ tải trọng xuống bệ máy qua bốn bulông nền.',
  },
  {
    id: 'bearing-pulley', name: 'Ổ lăn 6205 (phía puly)', build: (m) => buildBearing(m, -48), explode: [-42, 0, 0],
    material: 'Thép ổ lăn, vòng cách đồng thau',
    specs: [['Kích thước d × D × B', '25 × 52 × 15 mm'], ['Kiểu', 'Bi đỡ một dãy'], ['Số bi', '9']],
    description: 'Đỡ trục ở phía puly, chịu phần lớn lực căng đai theo phương hướng kính.',
  },
  {
    id: 'pulley', name: 'Puly đai thang 2 rãnh', build: buildPulley, explode: [-46, 0, 0],
    material: 'Gang xám GX 150',
    specs: [['Loại đai', 'A, hai rãnh'], ['Đường kính tính toán', 'Ø100 mm'], ['Góc rãnh', '34°'], ['Bề rộng', '35 mm']],
    description: 'Nhận chuyển động từ động cơ qua hai dây đai thang. Hai mặt nghiêng của rãnh tăng lực bám nhờ hiệu ứng chêm.',
  },
];

/** @returns {import('./modelLoaderAdapter.js').LoadedModel} */
export function buildDemoPump() {
  const materials = MATERIALS();
  return {
    ref: { kind: 'demo', name: 'Cụm bơm nước (mẫu)', byteLength: 0, fingerprint: 'demo-pump-1' },
    title: 'Cụm bơm nước ly tâm',
    description:
      'Bơm một tầng cánh, dẫn động bằng puly đai thang. Bấm vào từng chi tiết để xem vật liệu, thông số và chức năng.',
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
