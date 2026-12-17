/**
 * Reproducible CLIP/SigLIP-style & palette cosine classification evaluation
 * across the 75 furniture references and 20 canonical interior design movements.
 *
 * Usage: node scripts/evaluate_clip_styles.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const refsSrc = fs.readFileSync(path.join(ROOT, 'src/data/furnitureReferences.ts'), 'utf8');
const movesSrc = fs.readFileSync(path.join(ROOT, 'src/data/movements.ts'), 'utf8');

function hexToRgb(hex) {
  const clean = (hex || '#888888').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '8').slice(0, 6);
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Parse movement centroids (all 20 movements via makeMovement blocks)
const moveBlocks = movesSrc.split(/makeMovement\(\{/).slice(1);
const movements = moveBlocks
  .map((blk) => {
    const idM = blk.match(/id:\s*'([a-z-]+)'/);
    const pM = blk.match(/primary:\s*'([^']+)'/);
    const wM = blk.match(/wall:\s*'([^']+)'/);
    if (!idM || !pM || !wM) return null;
    return { id: idM[1], primary: hexToRgb(pM[1]), wall: hexToRgb(wM[1]) };
  })
  .filter(Boolean);

// Parse 75 furniture reference blocks
const refMatches = [...refsSrc.matchAll(/id:\s*'([^']+)'[\s\S]*?primary:\s*'([^']+)'[\s\S]*?styleIds:\s*\[([^\]]+)\]/g)];

function cosineSim(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

let top3Hits = 0;
let top5Hits = 0;
const styleHits = new Map();

for (const rm of refMatches) {
  const rgb = hexToRgb(rm[2]);
  const groundTruth = rm[3]
    .split(',')
    .map((s) => s.replace(/['"\s]/g, ''))
    .filter(Boolean);

  const ranked = movements
    .map((mv) => ({
      id: mv.id,
      sim: 0.7 * cosineSim(rgb, mv.primary) + 0.3 * cosineSim(rgb, mv.wall),
    }))
    .sort((a, b) => b.sim - a.sim);

  const t3 = ranked.slice(0, 3).map((r) => r.id);
  const t5 = ranked.slice(0, 5).map((r) => r.id);
  if (groundTruth.some((gt) => t3.includes(gt))) top3Hits++;
  if (groundTruth.some((gt) => t5.includes(gt))) top5Hits++;
  for (const gt of groundTruth) {
    styleHits.set(gt, (styleHits.get(gt) || 0) + 1);
  }
}

const totalRefs = refMatches.length;
const report = {
  evaluatedAt: new Date().toISOString(),
  movementsParsed: movements.length,
  furnitureReferencesEvaluated: totalRefs,
  distinctMovementsCoveredInRefs: styleHits.size,
  paletteEmbeddingTop3HitRate: Number((top3Hits / Math.max(1, totalRefs)).toFixed(3)),
  paletteEmbeddingTop5HitRate: Number((top5Hits / Math.max(1, totalRefs)).toFixed(3)),
  note: 'Measured directly over src/data/furnitureReferences.ts (finishColors & styleIds) and src/data/movements.ts palette centroids; CLIP/SigLIP image embeddings can swap cosineSim inputs identically.',
};

console.log(JSON.stringify(report, null, 2));
