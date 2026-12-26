import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateLayouts,
  scoreLayout,
  validateLayoutGeometry,
  satOverlapDepth,
  getRotatedCorners,
  normalizeItem,
} from '../backend/spatial_engine.mjs';

const STD_OPENINGS = [
  { id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.5, widthM: 0.9 },
  { id: 'w1', kind: 'window', wall: 'top', offsetM: 1.5, widthM: 1.8 },
];

test('1. Small bedroom generates valid distinct layouts with metadata', () => {
  const res = generateLayouts({
    dimensions: { width: 3.6, length: 3.2 },
    openings: STD_OPENINGS,
    detected_items: [
      { id: 'bed', name: 'Queen Bed', shape: 'bed', widthM: 1.6, depthM: 2.0 },
      { id: 'ns1', name: 'Nightstand', shape: 'nightstand', widthM: 0.45, depthM: 0.45 },
      { id: 'wr', name: 'Wardrobe', shape: 'wardrobe', widthM: 1.2, depthM: 0.6 },
    ],
  });
  assert.ok(res.generationId.startsWith('gen-'));
  assert.ok(res.engine.includes('layr-spatial-engine'));
  assert.ok(res.candidateCount >= 30);
  assert.equal(res.fallbackUsed, false);
  assert.ok(res.layouts.length >= 1 && res.layouts.length <= 5);
  for (const layout of res.layouts) {
    assert.equal(layout.valid, true);
    assert.ok(layout.metrics.total >= 15 && layout.metrics.total <= 99);
    assert.ok(Array.isArray(layout.metrics.explanations));
  }
});

test('2. Large living room returns multiple distinct strategies', () => {
  const res = generateLayouts({
    dimensions: { width: 6.2, length: 5.0 },
    openings: [
      { id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.6, widthM: 0.95 },
      { id: 'w1', kind: 'window', wall: 'top', offsetM: 1.8, widthM: 2.4 },
    ],
    detected_items: [
      { id: 's1', name: '3-Seat Sofa', shape: 'sofa', widthM: 2.2, depthM: 0.95 },
      { id: 'c1', name: 'Coffee Table', shape: 'coffee-table', widthM: 1.1, depthM: 0.6 },
      { id: 'ch1', name: 'Lounge Chair', shape: 'chair', widthM: 0.8, depthM: 0.8 },
      { id: 'sh1', name: 'Bookshelf', shape: 'shelf', widthM: 1.2, depthM: 0.4 },
      { id: 'r1', name: 'Area Rug', shape: 'rug', widthM: 2.6, depthM: 1.8, heightM: 0.02 },
    ],
  });
  assert.equal(res.infeasible, false);
  assert.ok(res.layouts.length >= 2, `Expected >=2 distinct layouts, got ${res.layouts.length}`);
  const ids = new Set(res.layouts.map((l) => l.id));
  assert.equal(ids.size, res.layouts.length, 'Strategy IDs should be unique');
});

test('3. Empty room returns valid layout cleanly', () => {
  const res = generateLayouts({ dimensions: { width: 4.0, length: 3.5 }, openings: STD_OPENINGS, detected_items: [] });
  assert.equal(res.infeasible, false);
  assert.equal(res.layouts.length, 1);
  assert.equal(res.layouts[0].items.length, 0);
});

test('4. Irregular L-shaped room polygon rejects items in cut-out corner', () => {
  const lPoly = [
    { x: 0, y: 0 },
    { x: 5, y: 0 },
    { x: 5, y: 2.5 },
    { x: 2.5, y: 2.5 },
    { x: 2.5, y: 5 },
    { x: 0, y: 5 },
  ];
  const val = validateLayoutGeometry(
    [{ id: 'b1', name: 'Bed', shape: 'bed', widthM: 1.6, depthM: 2.0, x: 4.0, y: 4.0, rotation: 0 }],
    { width: 5, length: 5, polygon: lPoly },
    [],
  );
  assert.equal(val.valid, false);
  assert.ok(val.violations.some((v) => v.code === 'WALL_INTERSECTION'));
});

test('5. Overlapping furniture is rejected (including rotated SAT check)', () => {
  const a = normalizeItem({ id: 'a', name: 'Sofa', shape: 'sofa', widthM: 2.0, depthM: 0.9, x: 2.0, y: 2.0, rotation: 45 });
  const b = normalizeItem({ id: 'b', name: 'Chair', shape: 'chair', widthM: 0.9, depthM: 0.9, x: 2.3, y: 2.3, rotation: 45 });
  assert.ok(satOverlapDepth(getRotatedCorners(a), getRotatedCorners(b)) > 0.1);
  const val = validateLayoutGeometry([a, b], { width: 5, length: 5 }, []);
  assert.equal(val.valid, false);
  assert.ok(val.violations.some((v) => v.code === 'SOLID_OVERLAP'));
});

test('6. Blocking an entrance invalidates the layout', () => {
  const val = validateLayoutGeometry(
    [{ id: 's1', name: 'Sofa', shape: 'sofa', widthM: 2.0, depthM: 0.9, x: 0.95, y: 3.55, rotation: 0 }],
    { width: 4.8, length: 3.9 },
    [{ id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.5, widthM: 0.9 }],
  );
  assert.equal(val.valid, false);
  assert.ok(val.violations.some((v) => v.code === 'DOOR_SWING_BLOCKED'));
});

test('7. Blocking a window reduces estimated daylight score', () => {
  const dims = { width: 4.8, length: 3.9 };
  const openings = [{ id: 'w1', kind: 'window', wall: 'top', offsetM: 1.5, widthM: 1.8 }];
  const clearRoom = scoreLayout(
    [
      { id: 'wr', name: 'Wardrobe', shape: 'wardrobe', widthM: 1.2, depthM: 0.6, heightM: 2.1, x: 0.8, y: 3.2, rotation: 180 },
      { id: 'dk', name: 'Desk', shape: 'desk', widthM: 1.2, depthM: 0.6, x: 2.4, y: 1.0, rotation: 0 },
    ],
    dims,
    openings,
  );
  const blockedRoom = scoreLayout(
    [
      { id: 'wr', name: 'Wardrobe', shape: 'wardrobe', widthM: 1.2, depthM: 0.6, heightM: 2.1, x: 2.4, y: 0.4, rotation: 0 },
      { id: 'dk', name: 'Desk', shape: 'desk', widthM: 1.2, depthM: 0.6, x: 2.4, y: 1.8, rotation: 0 },
    ],
    dims,
    openings,
  );
  assert.ok(blockedRoom.light < clearRoom.light, `Expected blocked daylight (${blockedRoom.light}) < clear (${clearRoom.light})`);
});

test('8. Locked furniture stays fixed across generated layouts', () => {
  const res = generateLayouts({
    dimensions: { width: 5.0, length: 4.2 },
    openings: STD_OPENINGS,
    detected_items: [
      { id: 'sofa-locked', name: 'Locked Sofa', shape: 'sofa', widthM: 2.0, depthM: 0.9, x: 1.5, y: 1.6, rotation: 0, locked: true },
      { id: 'ct', name: 'Coffee Table', shape: 'coffee-table', widthM: 1.0, depthM: 0.55 },
      { id: 'ch', name: 'Chair', shape: 'chair', widthM: 0.8, depthM: 0.8 },
    ],
  });
  assert.ok(res.layouts.length >= 1);
  for (const layout of res.layouts) {
    const sofa = layout.items.find((i) => i.id === 'sofa-locked');
    assert.ok(sofa);
    assert.equal(sofa.x, 1.5);
    assert.equal(sofa.y, 1.6);
    assert.equal(sofa.rotation, 0);
  }
});

test('9. Oversized furniture / insufficient space reports infeasible cleanly (never returns invalid as valid)', () => {
  const res = generateLayouts({
    dimensions: { width: 2.2, length: 2.2 },
    openings: [{ id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.2, widthM: 0.9 }],
    detected_items: [
      { id: 'b1', name: 'Huge King Bed', shape: 'bed', widthM: 2.2, depthM: 2.1 },
      { id: 'w1', name: 'Giant Wardrobe', shape: 'wardrobe', widthM: 2.0, depthM: 0.7 },
    ],
  });
  assert.equal(res.infeasible, true);
  assert.equal(res.layouts.length, 0);
  assert.ok(res.conflictingConstraints.length > 0);
  assert.ok(res.warnings.length > 0);
});

test('10. Budget compatibility alters score when budget is exceeded vs met', () => {
  const items = [
    { id: 's1', name: 'Sofa', shape: 'sofa', widthM: 2.2, depthM: 0.9, x: 2.4, y: 1.2, rotation: 0, estimatedPriceInr: 45000 },
  ];
  const under = scoreLayout(items, { width: 5, length: 4, budgetInr: 60000 }, STD_OPENINGS);
  const over = scoreLayout(items, { width: 5, length: 4, budgetInr: 20000 }, STD_OPENINGS);
  assert.ok(under.budget > over.budget, `Expected under-budget (${under.budget}) > over-budget (${over.budget})`);
});
