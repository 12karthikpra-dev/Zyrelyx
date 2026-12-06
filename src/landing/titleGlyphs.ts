import type * as THREE from 'three';
import { WORLD_PALETTE } from './toon';

// 5x7 glyph grids: '#' = full block, 'g' = grooved (recessed 40% depth for maze-like look)
const GLYPHS: Record<string, string[]> = {
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  R: [
    '####.',
    '#g..#',
    '#..g#',
    '####.',
    '#g#..',
    '#..#.',
    '#...#',
  ],
  O: [
    '.###.',
    '#g..#',
    '#...#',
    '#..g#',
    '#...#',
    '#g..#',
    '.###.',
  ],
  M: [
    '#...#',
    '##.##',
    '#g#g#',
    '#.#.#',
    '#...#',
    '#...#',
    '#...#',
  ],
  F: [
    '#####',
    '#g...',
    '#....',
    '####.',
    '#g...',
    '#....',
    '#....',
  ],
  I: [
    '.###.',
    '..#..',
    '..g..',
    '..#..',
    '..#..',
    '..g..',
    '.###.',
  ],
  T: [
    '#####',
    '..g..',
    '..#..',
    '..#..',
    '..g..',
    '..#..',
    '..#..',
  ],
};

function buildGlyphMesh(
  three: typeof THREE,
  char: string,
  cellSize: number,
  depth: number,
  frontMat: THREE.Material,
  sideMat: THREE.Material,
  outlineMat: THREE.Material
): THREE.Group {
  const grid = GLYPHS[char] ?? GLYPHS.O;
  const group = new three.Group();
  const cols = 5;
  const rows = 7;

  // Multi-material: [right, left, top, bottom, front(+z), back(-z)]
  const mats = [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = grid[r][c];
      if (ch === '.') continue;
      const isGroove = ch === 'g';
      const cellDepth = isGroove ? depth * 0.6 : depth;
      const zShift = isGroove ? -depth * 0.2 : 0;

      const geo = new three.BoxGeometry(cellSize * 1.02, cellSize * 1.02, cellDepth);
      const mesh = new three.Mesh(geo, mats);
      mesh.position.set(
        (c - (cols - 1) / 2) * cellSize,
        ((rows - 1) / 2 - r) * cellSize,
        zShift
      );

      const outline = new three.Mesh(geo, outlineMat);
      outline.position.copy(mesh.position);
      group.add(mesh, outline);
    }
  }

  return group;
}

export function createRoomFitTitleGroup(
  three: typeof THREE,
  ramp: THREE.DataTexture,
  outlineMat: THREE.Material
): { group: THREE.Group; letterGroups: THREE.Group[]; disposables: Array<{ dispose: () => void }> } {
  const frontMat = new three.MeshToonMaterial({
    color: WORLD_PALETTE.cream,
    gradientMap: ramp,
  });
  const sideMat = new three.MeshToonMaterial({
    color: WORLD_PALETTE.sage,
    gradientMap: ramp,
  });

  const cellSize = 0.14;
  const depth = cellSize * 0.92;
  const letterSpacing = cellSize * 5.9;
  const rowSpacing = cellSize * 8.2;

  const root = new three.Group();
  const letterGroups: THREE.Group[] = [];

  const rows = [['L', 'A', 'Y', 'R']];

  rows.forEach((letters, rowIdx) => {
    const rowWidth = (letters.length - 1) * letterSpacing;
    letters.forEach((ch, colIdx) => {
      const lg = buildGlyphMesh(three, ch, cellSize, depth, frontMat, sideMat, outlineMat);
      const tilt = ((rowIdx * 4 + colIdx) % 2 === 0 ? 1 : -1) * 0.024;
      const scaleJitter = 1 + ((colIdx % 3) - 1) * 0.015;
      lg.position.set(
        colIdx * letterSpacing - rowWidth / 2,
        rowIdx === 0 ? rowSpacing * 0.55 : -rowSpacing * 0.45,
        0
      );
      lg.rotation.z = tilt;
      lg.scale.setScalar(scaleJitter);
      lg.userData.baseY = lg.position.y;
      lg.userData.phase = rowIdx * 1.7 + colIdx * 0.9;
      root.add(lg);
      letterGroups.push(lg);
    });
  });

  return {
    group: root,
    letterGroups,
    disposables: [frontMat, sideMat],
  };
}
