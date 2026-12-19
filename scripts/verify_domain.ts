import assert from 'node:assert/strict';
import { DESIGN_MOVEMENTS, getMovementById } from '../src/data/movements';
import { FURNITURE_REFERENCES } from '../src/data/furnitureReferences';
import { FURNITURE_MODELS_MANIFEST, getManifestEntryById } from '../src/data/furnitureModelsManifest';
import { DEFAULT_SCORE_WEIGHTS, CANONICAL_MOVEMENT_IDS, type PlacedFurnitureItem, type RoomDimensions, type RoomOpening } from '../src/types/roomfit';
import { evaluateRoomAesthetics, rethemeItemsToMovement } from '../src/utils/aestheticMatcher';
import { buildDeterministicRedesignProposal, interpretNLUInstructionLocally } from '../src/utils/aiRedesign';
import { deltaE2000, regenerateEnvelopeForLockedFurniture, regenerateFurnitureForLockedWalls } from '../src/utils/colorEngine';
import { generateArchitecturalLayouts } from '../src/utils/layoutSolver';
import { retrieveMatchingReferences } from '../src/utils/referenceRetriever';
import { analyzeRoom } from '../src/utils/roomAnalyzer';
import { buildRoomPolygon } from '../src/utils/roomShape';
import { computeExplainableScore, validateLayoutGeometry } from '../src/utils/scoring';

// 1. Verify all 30 canonical styles & 75 references
assert.equal(CANONICAL_MOVEMENT_IDS.length, 30, 'Expected 30 canonical style IDs');
assert.equal(DESIGN_MOVEMENTS.length, 30, 'Expected 30 full style specs');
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

// 4. Multi-room-type & Section 13 Solver Checks (8x10, 10x12, 12x14 bedrooms, 15x20 living, studio, L-shape, T-alcove, multi-openings, locks, budget, 30 styles)
const scandi = getMovementById('scandinavian-modern');
const artDeco = getMovementById('art-deco');
const japandi = getMovementById('japandi');
const indianContemp = getMovementById('indian-contemporary');
const modLuxury = getMovementById('modern-luxury');

const livingItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'sofa', catalogId: 'sofa-3', name: '3-Seat Sofa', widthM: 2.0, depthM: 0.88, x: 2.4, y: 1.2 }),
  mkItem({ id: 'coffee', catalogId: 'coffee-table', name: 'Coffee Table', shape: 'coffee-table', widthM: 1.15, depthM: 0.62, x: 2.4, y: 2.25, locked: true }),
  mkItem({ id: 'chair', catalogId: 'lounge-chair', name: 'Lounge Chair', shape: 'chair', widthM: 0.8, depthM: 0.8, x: 3.8, y: 2.2 }),
];
const livingLayouts = generateArchitecturalLayouts(livingItems, stdDims, stdOpenings, scandi.metricBias, scandi, { roomType: 'living' });
assert.ok(livingLayouts.length >= 1 && livingLayouts.length <= 5, 'Must generate up to 5 deduplicated living layouts');
assert.equal(livingLayouts[0].valid, true, 'Best living layout must be geometrically valid');
assert.ok(livingLayouts[0].designConcept && (livingLayouts[0].advantages?.length ?? 0) > 0, 'Must expose Section 10 design metadata');
const lockedCoffee = livingLayouts[0].items.find((i) => i.id === 'coffee')!;
assert.ok(Math.abs(lockedCoffee.x - 2.4) < 0.02 && Math.abs(lockedCoffee.y - 2.25) < 0.02, 'Locked coffee table must remain fixed');
assert.ok(livingLayouts[0].explainable && livingLayouts[0].explainable.explanations.length > 0, 'Must include plain-language explanations');

// Section 13: 8x10 ft bedroom (2.44x3.05m), 10x12 ft (3.05x3.66m), 12x14 ft (3.66x4.27m)
const bedSizes: Array<[string, RoomDimensions]> = [
  ['8x10ft', { widthM: 2.44, lengthM: 3.05, heightM: 2.75 }],
  ['10x12ft', { widthM: 3.05, lengthM: 3.66, heightM: 2.8 }],
  ['12x14ft', { widthM: 3.66, lengthM: 4.27, heightM: 2.85 }],
];
for (const [label, bDims] of bedSizes) {
  const compactBedItems: PlacedFurnitureItem[] = [
    mkItem({ id: 'bed', catalogId: 'queen-bed', name: 'Bed', shape: 'bed', widthM: label === '8x10ft' ? 1.4 : 1.6, depthM: 1.95, x: 1.2, y: 1.2 }),
    mkItem({ id: 'ns1', catalogId: 'side-table', name: 'Nightstand', shape: 'nightstand', widthM: 0.45, depthM: 0.42, x: 0.4, y: 0.6 }),
  ];
  const ops: RoomOpening[] = [
    { id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.25, widthM: 0.8 },
    { id: 'w1', kind: 'window', wall: 'top', offsetM: 0.6, widthM: 1.1 },
  ];
  const resB = generateArchitecturalLayouts(compactBedItems, bDims, ops, japandi.metricBias, japandi, { roomType: 'bedroom' });
  assert.equal(resB[0].valid, true, `Bedroom ${label} must resolve cleanly`);
}

// Section 13: 15x20 ft living room (4.57x6.10m) & Small Studio & L-Shaped & Irregular T-Alcove & Multi-Door
const bigLiving: RoomDimensions = { widthM: 4.57, lengthM: 6.1, heightM: 3.0, budgetInr: 75000 };
const bigLivingRes = generateArchitecturalLayouts(livingItems, bigLiving, stdOpenings, modLuxury.metricBias, modLuxury, { roomType: 'living' });
assert.equal(bigLivingRes[0].valid, true, '15x20 ft living room must be valid');

const studioDims: RoomDimensions = { widthM: 3.9, lengthM: 4.5, heightM: 2.8 };
const studioItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'bed', catalogId: 'queen-bed', name: 'Bed', shape: 'bed', widthM: 1.45, depthM: 1.9, x: 1.0, y: 1.1 }),
  mkItem({ id: 'sofa', catalogId: 'sofa-3', name: 'Compact Sofa', shape: 'sofa', widthM: 1.5, depthM: 0.85, x: 2.9, y: 2.4 }),
];
assert.equal(generateArchitecturalLayouts(studioItems, studioDims, stdOpenings, scandi.metricBias, scandi, { roomType: 'studio' })[0].valid, true, 'Studio must solve cleanly');

const lPoly = buildRoomPolygon(5.2, 4.4, 'l-left');
const lDims: RoomDimensions = { widthM: 5.2, lengthM: 4.4, heightM: 2.8, shapePreset: 'l-left', polygon: lPoly };
const lRes = generateArchitecturalLayouts(livingItems, lDims, stdOpenings, indianContemp.metricBias, indianContemp, { polygon: lPoly, roomType: 'living' });
assert.ok(lRes.length >= 1, 'L-shaped room must generate candidate options');

const tPoly = buildRoomPolygon(5.0, 4.4, 't-alcove');
const tDims: RoomDimensions = { widthM: 5.0, lengthM: 4.4, heightM: 2.8, shapePreset: 't-alcove', polygon: tPoly };
const multiOpenings: RoomOpening[] = [
  { id: 'd1', kind: 'door', wall: 'bottom', offsetM: 0.8, widthM: 0.9 },
  { id: 'd2', kind: 'door', wall: 'right', offsetM: 1.8, widthM: 0.85 },
  { id: 'w1', kind: 'window', wall: 'top', offsetM: 1.4, widthM: 1.8 },
  { id: 'w2', kind: 'window', wall: 'left', offsetM: 1.2, widthM: 1.3 },
];
const tRes = generateArchitecturalLayouts(livingItems, tDims, multiOpenings, scandi.metricBias, scandi, { polygon: tPoly, roomType: 'living' });
assert.ok(tRes.length >= 1, 'Irregular T-alcove + multi-opening room must generate options');

// Section 2: Room analyzer confirmation rule
const uncalAnalysis = analyzeRoom({
  dimensions: { widthM: 4.2, lengthM: 3.6, heightM: 2.8, uncalibratedSource: true },
  openings: stdOpenings,
  items: livingItems,
  sourceKind: 'upload',
});
assert.equal(uncalAnalysis.requiresDimensionConfirmation, true, 'Uncalibrated upload must ask for dimension confirmation');

// Section 6: CIELAB & Lock modes
assert.ok(deltaE2000('#FFFFFF', '#000000') > 90, 'CIELAB DeltaE2000 separation for B/W');
const wallLockedOut = regenerateFurnitureForLockedWalls(livingItems, '#4D6B57', japandi);
assert.ok(wallLockedOut.palette.wallContrastDeltaE >= 14, 'Wall lock mode keeps furniture legible against green walls');
const furnLockedOut = regenerateEnvelopeForLockedFurniture(livingItems, modLuxury);
assert.ok(furnLockedOut.wallColor.startsWith('#'), 'Furniture lock mode yields valid wall HEX');

// Section 8: Reference image retrieval
const retrieved = retrieveMatchingReferences({ shape: 'sofa', styleId: 'japandi', dimensions: stdDims, budgetInr: 45000, limit: 3 });
assert.ok(retrieved.length > 0 && retrieved[0].similarityScore > 0, 'Reference retriever must rank relevant catalog matches');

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

// Infeasible oversized room check -> must flag conflict & never silently shrink
const tinyDims: RoomDimensions = { widthM: 1.8, lengthM: 1.8, heightM: 2.8 };
const giantItems: PlacedFurnitureItem[] = [
  mkItem({ id: 'giant', catalogId: 'wardrobe', name: 'Oversized Wardrobe', shape: 'wardrobe', widthM: 2.4, depthM: 0.8 }),
];
const infeasibleLayouts = generateArchitecturalLayouts(giantItems, tinyDims, stdOpenings, scandi.metricBias, scandi);
assert.equal(infeasibleLayouts[0].valid, false, 'Oversized wardrobe in tiny room must be marked invalid');
assert.ok(infeasibleLayouts[0].description.includes('Constraint conflict'), 'Infeasible layout must report blocking constraint');
assert.ok((infeasibleLayouts[0].fitConflicts?.length ?? 0) > 0, 'Infeasible layout must report fitConflicts instead of shrinking');

// 5. Aesthetic Transformation & Section 12 NLU checks
const artDecoItems = rethemeItemsToMovement(livingItems, artDeco, { preserveLocked: true });
assert.equal(artDecoItems.find((i) => i.id === 'coffee')!.customColors, livingItems.find((i) => i.id === 'coffee')!.customColors, 'Locked coffee table colors stay preserved');
assert.notEqual(artDecoItems.find((i) => i.id === 'sofa')!.customColors?.primary, livingItems.find((i) => i.id === 'sofa')!.customColors?.primary, 'Unlocked sofa finishes transform on movement switch');

const nluLux = interpretNLUInstructionLocally('Make my room more luxurious', livingItems, scandi, stdDims);
assert.equal(nluLux.patch.movementId, 'modern-luxury');
const nluJapandi = interpretNLUInstructionLocally('Convert this bedroom into a Japandi bedroom', bedroomItems, scandi, stdDims);
assert.equal(nluJapandi.patch.movementId, 'japandi');
const nluBudget = interpretNLUInstructionLocally('Redesign this room under ₹50,000', livingItems, scandi, stdDims);
assert.equal(nluBudget.patch.budgetInr, 50000);
const nluGreenWall = interpretNLUInstructionLocally('Make the furniture match my green walls', livingItems, scandi, stdDims);
assert.equal(nluGreenWall.patch.lockWallMode, true);
const nluKeepBed = interpretNLUInstructionLocally('Keep my existing bed and redesign everything else', bedroomItems, scandi, stdDims);
assert.ok(nluKeepBed.patch.lockedItemIds?.includes('bed'));
const proposal = buildDeterministicRedesignProposal({ items: livingItems, dimensions: stdDims, openings: stdOpenings, movement: scandi });
assert.equal(proposal.fallbackUsed, true);
assert.ok(proposal.rationale.length > 0 && proposal.structuredReasoning?.designStyle);
assert.ok(computeExplainableScore(livingItems, stdDims, stdOpenings, { movement: scandi }).total > 0);
assert.ok(evaluateRoomAesthetics(livingItems, artDeco).colourHarmonyScore > 0);

// 6. Phase 5 & Phase 12 Living Room + 75-Reference Manifest Checks (4.8 x 3.9 x 2.75m)
assert.equal(FURNITURE_MODELS_MANIFEST.length, 75, '75-reference 3D manifest must cover every item');
const sectionalManifest = getManifestEntryById('sofa-08-loft-arched-sectional');
assert.equal(sectionalManifest?.shape, 'L-shaped');
assert.equal(sectionalManifest?.collisionGeometry.type, 'l-shape');

const phase12LivingDims: RoomDimensions = { widthM: 4.8, lengthM: 3.9, heightM: 2.75 };
const phase12Items: PlacedFurnitureItem[] = [
  mkItem({ id: 'sofa-l', catalogId: 'sofa-3', name: 'Loft Linen L-Sectional Sofa', referenceId: 'sofa-08-loft-arched-sectional', variantTag: 'sectional', widthM: 2.55, depthM: 1.55, heightM: 0.82, shape: 'sofa', x: 1.8, y: 1.3 }),
  mkItem({ id: 'sofa-c', catalogId: 'sofa-3', name: 'Curved Sofa', referenceId: 'sofa-09-mediterranean-curved', variantTag: 'curved', widthM: 2.1, depthM: 0.95, heightM: 0.8, shape: 'sofa', x: 3.6, y: 2.4 }),
  mkItem({ id: 'ct', catalogId: 'coffee-table', name: 'Coffee Table', shape: 'coffee-table', widthM: 1.0, depthM: 0.6, heightM: 0.42, x: 2.0, y: 2.3 }),
  mkItem({ id: 'tv', catalogId: 'tv-console', name: 'TV Console', variantTag: 'tv-console', shape: 'shelf', widthM: 1.6, depthM: 0.42, heightM: 1.2, x: 2.4, y: 3.45 }),
  mkItem({ id: 'plant', catalogId: 'floor-plant', name: 'Floor Plant', shape: 'plant', widthM: 0.48, depthM: 0.48, heightM: 1.15, x: 4.2, y: 0.6 }),
  mkItem({ id: 'lamp', catalogId: 'floor-lamp', name: 'Floor Lamp', shape: 'lamp', widthM: 0.4, depthM: 0.4, heightM: 1.65, x: 0.5, y: 0.6 }),
];
const p12Res = generateArchitecturalLayouts(phase12Items, phase12LivingDims, stdOpenings, scandi.metricBias, scandi, { roomType: 'living' });
assert.equal(p12Res[0].valid, true, 'Phase 12 realistic living room with L-sectional, curved sofa, TV console, lamp & plant must solve validly');

console.log('ALL PHASE 1-12 DOMAIN & MANIFEST ASSERTIONS PASSED');
