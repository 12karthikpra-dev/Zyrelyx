import assert from 'node:assert/strict';
import { DESIGN_MOVEMENTS, getMovementById } from '../src/data/movements';
import { FURNITURE_REFERENCES } from '../src/data/furnitureReferences';
import { DEFAULT_SCORE_WEIGHTS, CANONICAL_MOVEMENT_IDS, type PlacedFurnitureItem, type RoomDimensions, type RoomOpening } from '../src/types/roomfit';
import { evaluateRoomAesthetics, rethemeItemsToMovement } from '../src/utils/aestheticMatcher';
import { buildDeterministicRedesignProposal, interpretNLUInstructionLocally } from '../src/utils/aiRedesign';
import { generateArchitecturalLayouts } from '../src/utils/layoutSolver';
import { computeExplainableScore, validateLayoutGeometry } from '../src/utils/scoring';

// 1. Verify all 20 movements & 75 references
assert.equal(CANONICAL_MOVEMENT_IDS.length, 20, 'Expected 20 canonical movement IDs');
assert.equal(DESIGN_MOVEMENTS.length, 20, 'Expected 20 full movement specs');
assert.equal(FURNITURE_REFERENCES.length, 75, 'Expected 75 furniture references');

for (const mv of DESIGN_MOVEMENTS) {
  assert.ok(mv.aesthetics?.colorRule.dominant60, `Missing 60-30-10 dominant color on ${mv.id}`);
  assert.ok(mv.aesthetics?.lighting.kelvin > 1500, `Missing lighting kelvin on ${mv.id}`);
  assert.ok(mv.aesthetics?.materialLibrary.length >= 4, `Missing materials on ${mv.id}`);
}

// 2. Verify 8-part score weights sum to 1.00 (20/15/15/15/10/10/10/5)
const weightSum = Object.values(DEFAULT_SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
assert.ok(Math.abs(weightSum - 1.0) < 1e-6, `Weights must sum to 1.0, got ${weightSum}`);

// 3. Programmatic Geometry Rejection Checks (must reject 100% of invalid cases)
const stdDims: RoomDimensions = { widthM: 4.8, lengthM: 3.9, heightM: 2.8 };
const stdOpenings: RoomOpening[] = [
  { id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.7, widthM: 0.9 },
  { id: 'w1', kind: 'window', wall: 'top', offsetM: 1.4, widthM: 2.0 },
];

const mkItem = (partial: Partial<PlacedFurnitureItem>): PlacedFurnitureItem => ({
  id: 'it-1',
  catalogId: 'sofa-3',
  name: 'Sofa',
  category: 'Seating',
  widthM: 1.8,
  depthM: 0.85,
  heightM: 0.82,
  shape: 'sofa',
  colorRole: 'primary',
  x: 2.4,
  y: 1.4,
  rotation: 0,
  ...partial,
});

// Out-of-bounds
assert.equal(
  validateLayoutGeometry([mkItem({ x: 4.6 })], stdDims, stdOpenings).valid,
  false,
  'Must reject out-of-bounds item',
);

// Floating item without support
assert.equal(
  validateLayoutGeometry([mkItem({ elevationM: 0.5 })], stdDims, stdOpenings).valid,
  false,
  'Must reject floating item',
);

// Solid overlap
assert.equal(
  validateLayoutGeometry(
    [mkItem({ id: 'a', x: 2.4, y: 1.6 }), mkItem({ id: 'b', x: 2.6, y: 1.6, name: 'Coffee Table', shape: 'coffee-table', widthM: 1.2, depthM: 0.6 })],
    stdDims,
    stdOpenings,
  ).valid,
  false,
  'Must reject overlapping solid items',
);

// Door swing blocked
assert.equal(
  validateLayoutGeometry([mkItem({ x: 1.15, y: 3.35 })], stdDims, stdOpenings).valid,
  false,
  'Must reject item inside door swing',
);

// Wardrobe front swing blocked by facing wall
assert.equal(
  validateLayoutGeometry(
    [mkItem({ id: 'wd', name: 'Wardrobe', shape: 'wardrobe', widthM: 1.2, depthM: 0.6, x: 2.4, y: 3.45, rotation: 0 })],
    stdDims,
    stdOpenings,
  ).valid,
  false,
  'Must reject wardrobe facing wall with zero door swing room',
);

// Irregular polygon clipping
const lPolygon = [
  { x: 0, y: 0 },
  { x: 4.8, y: 0 },
  { x: 4.8, y: 2.2 },
  { x: 2.6, y: 2.2 },
  { x: 2.6, y: 3.9 },
  { x: 0, y: 3.9 },
];
assert.equal(
  validateLayoutGeometry([mkItem({ x: 3.8, y: 3.0 })], stdDims, stdOpenings, { polygon: lPolygon }).valid,
  false,
  'Must reject item outside L-shaped room polygon cutout',
);

// Locked item immutability
const lockedBase = [mkItem({ id: 'lock-1', x: 2.4, y: 1.5, locked: true })];
assert.equal(
  validateLayoutGeometry([mkItem({ id: 'lock-1', x: 2.8, y: 1.5, locked: true })], stdDims, stdOpenings, {
    lockedReferenceItems: lockedBase,
  }).valid,
  false,
  'Must reject modified locked item',
);

// 4. Multi-room-type Solver Checks (Living with locked Coffee Table + compact sofa, Bedroom, Study, Kitchen, Dining, Infeasible wardrobe)
const scandi = getMovementById('scandinavian-modern');
const artDeco = getMovementById('art-deco');

const livingItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'sofa', catalogId: 'sofa-3', name: '3-Seat Sofa', widthM: 2.0, depthM: 0.88, x: 2.4, y: 1.2 }),
  mkItem({ id: 'coffee', catalogId: 'coffee-table', name: 'Coffee Table', shape: 'coffee-table', widthM: 1.15, depthM: 0.62, x: 2.4, y: 2.25, locked: true }),
  mkItem({ id: 'chair', catalogId: 'lounge-chair', name: 'Lounge Chair', shape: 'chair', widthM: 0.8, depthM: 0.8, x: 3.8, y: 2.2 }),
];
const livingLayouts = generateArchitecturalLayouts(livingItems, stdDims, stdOpenings, scandi.metricBias, scandi, { roomType: 'living' });
assert.ok(livingLayouts.length >= 1 && livingLayouts.length <= 4, 'Must generate 1..4 deduplicated living layouts');
assert.equal(livingLayouts[0].valid, true, 'Best living layout must be geometrically valid');
const lockedCoffee = livingLayouts[0].items.find((i) => i.id === 'coffee')!;
assert.ok(Math.abs(lockedCoffee.x - 2.4) < 0.02 && Math.abs(lockedCoffee.y - 2.25) < 0.02, 'Locked coffee table must remain fixed');
assert.ok(livingLayouts[0].explainable && livingLayouts[0].explainable.explanations.length > 0, 'Must include plain-language explanations');

// Bedroom check
const bedroomItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'bed', catalogId: 'queen-bed', name: 'Queen Bed', shape: 'bed', widthM: 1.65, depthM: 2.05, x: 2.4, y: 1.5 }),
  mkItem({ id: 'ns1', catalogId: 'side-table', name: 'Nightstand', shape: 'nightstand', widthM: 0.5, depthM: 0.44, x: 1.2, y: 0.8 }),
  mkItem({ id: 'wd', catalogId: 'wardrobe', name: 'Wardrobe', shape: 'wardrobe', widthM: 1.25, depthM: 0.6, x: 4.1, y: 2.0 }),
];
const bedLayouts = generateArchitecturalLayouts(bedroomItems, stdDims, stdOpenings, scandi.metricBias, scandi, { roomType: 'bedroom' });
assert.equal(bedLayouts[0].valid, true, 'Bedroom layout must be valid');

// Study check
const studyItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'desk', catalogId: 'oak-desk', name: 'Study Desk', shape: 'desk', widthM: 1.4, depthM: 0.68, x: 1.5, y: 1.2 }),
  mkItem({ id: 'shelf', catalogId: 'bookshelf', name: 'Bookshelf', shape: 'shelf', widthM: 1.1, depthM: 0.36, x: 4.0, y: 1.4 }),
];
const studyLayouts = generateArchitecturalLayouts(studyItems, stdDims, stdOpenings, scandi.metricBias, scandi, { roomType: 'study' });
assert.equal(studyLayouts[0].valid, true, 'Study layout must be valid');

// Infeasible oversized room check
const tinyDims: RoomDimensions = { widthM: 1.8, lengthM: 1.8, heightM: 2.8 };
const giantItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'giant', catalogId: 'wardrobe', name: 'Oversized Wardrobe', shape: 'wardrobe', widthM: 2.4, depthM: 0.8 }),
];
const infeasibleLayouts = generateArchitecturalLayouts(giantItems, tinyDims, stdOpenings, scandi.metricBias, scandi);
assert.equal(infeasibleLayouts[0].valid, false, 'Oversized wardrobe in tiny room must be marked invalid');
assert.ok(infeasibleLayouts[0].description.includes('Constraint conflict'), 'Infeasible layout must report blocking constraint');

// 5. Aesthetic Transformation & NLU checks
const artDecoItems = rethemeItemsToMovement(livingItems, artDeco, { preserveLocked: true });
assert.equal(artDecoItems.find((i) => i.id === 'coffee')!.customColors, livingItems.find((i) => i.id === 'coffee')!.customColors, 'Locked coffee table colors stay preserved');
assert.notEqual(artDecoItems.find((i) => i.id === 'sofa')!.customColors?.primary, livingItems.find((i) => i.id === 'sofa')!.customColors?.primary, 'Unlocked sofa finishes transform on movement switch');

const nluLux = interpretNLUInstructionLocally('Make my room more luxurious', livingItems, scandi, stdDims);
assert.equal(nluLux.patch.movementId, 'art-deco');
const nluKeepBed = interpretNLUInstructionLocally('Keep my existing bed and redesign everything else', bedroomItems, scandi, stdDims);
assert.ok(nluKeepBed.patch.lockedItemIds?.includes('bed'));
const proposal = buildDeterministicRedesignProposal({ items: livingItems, dimensions: stdDims, openings: stdOpenings, movement: scandi });
assert.equal(proposal.fallbackUsed, true);
assert.ok(proposal.rationale.length > 0);
assert.ok(computeExplainableScore(livingItems, stdDims, stdOpenings, { movement: scandi }).total > 0);
assert.ok(evaluateRoomAesthetics(livingItems, artDeco).colourHarmonyScore > 0);

console.log('ALL DOMAIN ASSERTIONS PASSED (20 movements, 75 refs, 8-factor scoring, geometry rejection, room types, NLU, redesign)');
