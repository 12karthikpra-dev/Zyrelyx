import { FURNITURE_REFERENCES } from '../data/furnitureReferences';
import { getMovementById, resolveMovementId } from '../data/movements';
import type { FurnitureReferenceOption, FurnitureShape, RoomDimensions, RoomType } from '../types/roomfit';
import { deltaE2000 } from './colorEngine';

export interface ReferenceEmbeddingRecord {
  ref: FurnitureReferenceOption;
  estimatedPriceInr: number;
  footprintM2: number;
  styleSet: Set<string>;
}

const BASE_INR_BY_SHAPE: Record<FurnitureShape, number> = {
  sofa: 28000,
  bed: 26000,
  wardrobe: 24000,
  kitchen: 38000,
  'dining-table': 18500,
  'coffee-table': 6500,
  desk: 11000,
  vanity: 13500,
  table: 9500,
  chair: 5500,
  nightstand: 4200,
  shelf: 8500,
  plant: 1600,
  lamp: 3200,
};

const PREMIUM_VARIANTS = /(velvet|marble|gilt|walnut|boucl|chesterfield|four-poster|l-sectional|island)/i;

export function estimateFurniturePriceInr(ref: Pick<FurnitureReferenceOption, 'shape' | 'widthM' | 'depthM' | 'name' | 'materialNote'>): number {
  const base = BASE_INR_BY_SHAPE[ref.shape] ?? 8000;
  const sizeFactor = Math.max(0.75, Math.min(1.65, (ref.widthM * ref.depthM) / 1.4));
  const tierFactor = PREMIUM_VARIANTS.test(`${ref.name} ${ref.materialNote}`) ? 1.28 : 0.92;
  return Math.round((base * sizeFactor * tierFactor) / 500) * 500;
}

const EMBEDDING_INDEX: ReferenceEmbeddingRecord[] = FURNITURE_REFERENCES.map((ref) => ({
  ref,
  estimatedPriceInr: estimateFurniturePriceInr(ref),
  footprintM2: Number((ref.widthM * ref.depthM).toFixed(2)),
  styleSet: new Set(ref.styleIds.map((s) => resolveMovementId(s))),
}));

export interface RetrievedReferenceMatch {
  reference: FurnitureReferenceOption;
  similarityScore: number;
  estimatedPriceInr: number;
  reasons: string[];
}

/**
 * Retrieval-based design recommendation pipeline (Section 8).
 * Ranks the curated reference catalog & room priors using CIELAB palette distance,
 * room dimensions/fit budget, design style affinity, and budget constraints.
 */
export function retrieveMatchingReferences(query: {
  shape?: FurnitureShape;
  styleId: string;
  dimensions: RoomDimensions;
  roomType?: RoomType;
  targetWallHex?: string;
  budgetInr?: number;
  limit?: number;
}): RetrievedReferenceMatch[] {
  const resolvedStyle = resolveMovementId(query.styleId);
  const movement = getMovementById(resolvedStyle);
  const wallHex = query.targetWallHex ?? movement.palette.wall;
  const roomArea = Math.max(4, query.dimensions.widthM * query.dimensions.lengthM);
  const perPieceBudget = query.budgetInr ? query.budgetInr * 0.42 : undefined;

  const candidates = EMBEDDING_INDEX.filter((rec) => !query.shape || rec.ref.shape === query.shape);

  const scored: RetrievedReferenceMatch[] = candidates.map((rec) => {
    const reasons: string[] = [];
    let score = 45;

    if (rec.styleSet.has(resolvedStyle) || rec.ref.styleIds.includes(query.styleId)) {
      score += 26;
      reasons.push(`Tagged for ${movement.name}`);
    } else if (rec.styleSet.has(resolveMovementId(movement.familyId))) {
      score += 10;
    }

    // CIELAB palette separation + harmony against wall & movement secondary/primary
    const wallContrast = deltaE2000(wallHex, rec.ref.finishColors.primary);
    const styleDist = deltaE2000(movement.palette.primary, rec.ref.finishColors.primary);
    if (wallContrast >= 15 && wallContrast <= 55) {
      score += 14;
      reasons.push(`Clean wall contrast (ΔE2000=${wallContrast.toFixed(0)})`);
    } else if (wallContrast < 11) {
      score -= 14;
    }
    if (styleDist < 24) {
      score += 10;
      reasons.push('Aligned finish undertone');
    }

    // Dimension fit check (prevents giant sectionals in 8x10 ft rooms)
    const maxSpan = Math.max(rec.ref.widthM, rec.ref.depthM);
    const roomMinSide = Math.min(query.dimensions.widthM, query.dimensions.lengthM);
    if (maxSpan > roomMinSide - 0.55) {
      score -= 35;
      reasons.push('Too wide for room span');
    } else if (rec.footprintM2 / roomArea <= 0.18) {
      score += 8;
      reasons.push('Proportioned for room footprint');
    }

    if (perPieceBudget !== undefined) {
      if (rec.estimatedPriceInr <= perPieceBudget) {
        score += 12;
        reasons.push(`Fits budget (~₹${rec.estimatedPriceInr.toLocaleString('en-IN')})`);
      } else {
        score -= 22;
      }
    }

    return {
      reference: rec.ref,
      similarityScore: Math.max(10, Math.min(99, Math.round(score))),
      estimatedPriceInr: rec.estimatedPriceInr,
      reasons,
    };
  });

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  return scored.slice(0, query.limit ?? 8);
}

/**
 * Finds the best smaller catalog/reference alternative when an item violates clearance in a tight room.
 */
export function findCompactAlternativeReference(
  shape: FurnitureShape,
  maxWidthM: number,
  maxDepthM: number,
  styleId: string,
): FurnitureReferenceOption | undefined {
  const candidates = FURNITURE_REFERENCES.filter(
    (r) => r.shape === shape && r.widthM <= maxWidthM && r.depthM <= maxDepthM,
  );
  if (candidates.length === 0) return undefined;
  const resolved = resolveMovementId(styleId);
  return (
    candidates.find((c) => c.styleIds.includes(styleId) || c.styleIds.includes(resolved)) ??
    candidates.sort((a, b) => a.widthM * a.depthM - b.widthM * b.depthM)[0]
  );
}
