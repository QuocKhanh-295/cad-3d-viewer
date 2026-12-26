/**
 * Các thuật toán tính hướng phân rã. Mỗi thuật toán là hàm thuần: nhận danh sách hộp bao,
 * trả về offset, không đụng tới scene. Thuật toán thông minh hơn (theo quan hệ lắp ghép,
 * phát hiện va chạm…) chỉ cần gọi `registerExplodeStrategy` là xuất hiện trong giao diện.
 *
 * @typedef {{center: number[], half: number[]}} Block  hộp bao: tâm và nửa kích thước theo x, y, z
 * @typedef {{id: string, label: string, compute: (blocks: Block[], options: {gap: number, maxSpread: number}) => number[][]}} ExplodeStrategy
 */

/** @type {Map<string, ExplodeStrategy>} */
const strategies = new Map();

export function registerExplodeStrategy(strategy) {
  strategies.set(strategy.id, strategy);
}

export const listExplodeStrategies = () => [...strategies.values()];

export function computeExplode(id, blocks, options) {
  const strategy = strategies.get(id) ?? strategies.get('auto');
  return limitSpread(strategy.compute(blocks, options), options.maxSpread);
}

const AXES = [0, 1, 2];
const volume = (block) => 8 * block.half[0] * block.half[1] * block.half[2];

function enclosing(blocks) {
  const min = AXES.map((a) => Math.min(...blocks.map((b) => b.center[a] - b.half[a])));
  const max = AXES.map((a) => Math.max(...blocks.map((b) => b.center[a] + b.half[a])));
  return { center: AXES.map((a) => (min[a] + max[a]) / 2), half: AXES.map((a) => (max[a] - min[a]) / 2) };
}

/** Chi tiết đứng yên làm gốc: chi tiết có hộp bao lớn nhất (thường là thân/vỏ). */
const anchorIndex = (blocks) => blocks.reduce((best, block, i) => (volume(block) > volume(blocks[best]) ? i : best), 0);

/**
 * Kéo từng chi tiết theo hướng trục đã gán cho tới khi hết chồng lấn với những chi tiết
 * đã xếp trước đó. Hai chi tiết không che nhau (bulông trên cùng một vòng chia) được đi
 * cùng một quãng, giống cách trình bày trong bản vẽ lắp.
 * @param {({axis: number, sign: 1|-1}|null)[]} directions  null = đứng yên
 */
function separate(blocks, directions, gap) {
  const offsets = blocks.map(() => [0, 0, 0]);
  const placed = blocks.map((_, i) => i).filter((i) => !directions[i]);
  const order = blocks
    .map((_, i) => i)
    .filter((i) => directions[i])
    .sort((i, j) => {
      const reach = (k) => directions[k].sign * blocks[k].center[directions[k].axis];
      return reach(i) - reach(j);
    });

  for (const i of order) {
    const { axis, sign } = directions[i];
    const block = blocks[i];
    const lateral = AXES.filter((a) => a !== axis);
    let travel = 0;
    for (const j of placed) {
      const other = blocks[j];
      const covers = lateral.every(
        (a) => Math.abs(block.center[a] - other.center[a] - offsets[j][a]) < (block.half[a] + other.half[a]) * 0.98,
      );
      if (!covers) continue;
      const otherEnd = sign * (other.center[axis] + offsets[j][axis]) + other.half[axis];
      const ownStart = sign * block.center[axis] - block.half[axis];
      travel = Math.max(travel, otherEnd + gap - ownStart);
    }
    offsets[i][axis] = sign * travel;
    placed.push(i);
  }
  return offsets;
}

function alongAxis(axis) {
  return (blocks, { gap }) => {
    const anchor = anchorIndex(blocks);
    const origin = blocks[anchor].center[axis];
    return separate(
      blocks,
      blocks.map((block, i) => (i === anchor ? null : { axis, sign: block.center[axis] >= origin ? 1 : -1 })),
      gap,
    );
  };
}

function radial(blocks, { gap }) {
  const all = enclosing(blocks);
  const reach = Math.max(...all.half);
  return blocks.map((block) => {
    const delta = AXES.map((a) => block.center[a] - all.center[a]);
    const distance = Math.hypot(...delta);
    if (distance < reach * 0.02) return [0, 0, 0]; // nằm đúng tâm cụm: không có hướng để đẩy
    const travel = distance * 1.1 + gap;
    return delta.map((value) => (value / distance) * travel);
  });
}

/** Mỗi chi tiết thoát ra theo mặt gần nhất của cụm (±X, ±Y, ±Z). */
function nearestFace(blocks, { gap }) {
  const all = enclosing(blocks);
  const anchor = anchorIndex(blocks);
  return separate(
    blocks,
    blocks.map((block, i) => {
      if (i === anchor) return null;
      const lean = AXES.map((a) => (block.center[a] - all.center[a]) / (all.half[a] || 1));
      const axis = AXES.reduce((best, a) => (Math.abs(lean[a]) > Math.abs(lean[best]) ? a : best), 0);
      return { axis, sign: lean[axis] >= 0 ? 1 : -1 };
    }),
    gap,
  );
}

/**
 * Tìm trục chung của cụm: trục mà phần lớn tâm chi tiết nằm gần sát (cụm trục – ổ lăn – puly).
 * Trả về -1 nếu cụm không có dạng đồng trục.
 */
function dominantAxis(blocks) {
  if (blocks.length < 3) return -1;
  const all = enclosing(blocks);
  const reach = Math.max(...all.half);
  const median = AXES.map((a) => blocks.map((b) => b.center[a]).sort((x, y) => x - y)[blocks.length >> 1]);
  let best = { axis: -1, score: 0 };
  for (const axis of AXES) {
    const lateral = AXES.filter((a) => a !== axis);
    const aligned = blocks.filter(
      (b) => Math.hypot(...lateral.map((a) => b.center[a] - median[a])) < reach * 0.14,
    );
    const positions = aligned.map((b) => b.center[axis]);
    const spread = (Math.max(...positions) - Math.min(...positions)) / (2 * all.half[axis] || 1);
    const score = aligned.length / blocks.length;
    if (score >= 0.6 && spread > 0.3 && score + spread > best.score) best = { axis, score: score + spread };
  }
  return best.axis;
}

/** Thu nhỏ đều nếu cụm trải ra quá xa; giữ nguyên tỉ lệ và thứ tự giữa các chi tiết. */
function limitSpread(offsets, maxSpread) {
  const longest = Math.max(0, ...offsets.map((offset) => Math.hypot(...offset)));
  if (longest <= maxSpread) return offsets;
  return offsets.map((offset) => offset.map((value) => (value * maxSpread) / longest));
}

registerExplodeStrategy({
  id: 'auto',
  label: 'Tự nhận dạng',
  compute(blocks, options) {
    const axis = dominantAxis(blocks);
    return axis >= 0 ? alongAxis(axis)(blocks, options) : nearestFace(blocks, options);
  },
});
registerExplodeStrategy({ id: 'axis-x', label: 'Dọc trục X', compute: alongAxis(0) });
registerExplodeStrategy({ id: 'axis-y', label: 'Dọc trục Y', compute: alongAxis(1) });
registerExplodeStrategy({ id: 'axis-z', label: 'Dọc trục Z', compute: alongAxis(2) });
registerExplodeStrategy({ id: 'radial', label: 'Toả ra từ tâm', compute: radial });
