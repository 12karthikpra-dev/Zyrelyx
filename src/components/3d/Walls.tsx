import * as THREE from 'three';
import type { DesignMovement, RoomDimensions, RoomOpening, WallSide, WallTreatment } from '../../types/roomfit';
import { getArtworkTexture, getWallTexture } from './pbrTextures';

export const WALL_THICKNESS_M = 0.15;
export const DOOR_HEIGHT_M = 2.12;
export const WINDOW_SILL_M = 0.85;
export const WINDOW_TOP_M = 2.25;

export interface WallSegmentHandle {
  group: THREE.Group;
  midX: number;
  midZ: number;
  outX: number;
  outZ: number;
}

export interface WallGroupHandle {
  group: THREE.Group;
  wallContainers: Partial<Record<WallSide, THREE.Group>>;
  segments: WallSegmentHandle[];
  glassMaterials: THREE.MeshPhysicalMaterial[];
}

function addSegBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d)),
    mat,
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function ensureClockwisePolygon(pts: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  let signedArea = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    signedArea += a.x * b.y - b.x * a.y;
  }
  // In screen/plan coordinates (x right, y down), signedArea > 0 means clockwise
  return signedArea >= 0 ? pts : [...pts].reverse();
}

/**
 * Builds perimeter architectural walls of a room (supporting standard rectangles and L-Shape / Bay / T-Alcove polygons)
 * with 0.15m thickness, real door/window cutouts, interior-facing curtains, AI movement artwork, and baseboards.
 */
export function buildWallsGroup(
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  movement: DesignMovement,
  overrides?: {
    wallColorOverride?: string;
    wallTreatmentOverride?: WallTreatment;
  },
): WallGroupHandle {
  const { widthM: W, lengthM: L, heightM: H, polygon } = dimensions;
  const pal = movement.palette;
  const root = new THREE.Group();
  root.name = 'architectural-walls';

  const frameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.wood),
    roughness: 0.52,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.surface),
    roughness: 0.62,
  });
  const doorLeafMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.wood),
    roughness: 0.48,
    metalness: 0.04,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#C8A252'),
    roughness: 0.3,
    metalness: 0.82,
  });
  const curtainMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.secondary),
    roughness: 0.86,
    metalness: 0.01,
  });
  const sheerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.surface),
    roughness: 0.9,
    transparent: true,
    opacity: 0.44,
  });
  const artworkTex = getArtworkTexture(
    movement.artworkStyle || 'minimal-canvas',
    pal.accent,
    pal.secondary,
    pal.primary,
    pal.surface,
  );
  const artworkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFFFFF'),
    map: artworkTex,
    roughness: 0.55,
  });
  const matboardMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.surface),
    roughness: 0.86,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#CBE8EE'),
    transparent: true,
    opacity: 0.32,
    roughness: 0.1,
    metalness: 0.02,
    reflectivity: 0.75,
    ior: 1.5,
  });

  const rectPoly: Array<{ x: number; y: number }> = [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: L },
    { x: 0, y: L },
  ];
  const poly = polygon && polygon.length >= 3 ? ensureClockwisePolygon(polygon) : rectPoly;

  // Map each edge to its closest cardinal WallSide to attach user doors/windows accurately
  interface EdgeSpec {
    idx: number;
    p0: { x: number; y: number };
    p1: { x: number; y: number };
    span: number;
    outX: number;
    outZ: number;
    cardinalSide: WallSide;
  }

  const edges: EdgeSpec[] = poly.map((p0, idx) => {
    const p1 = poly[(idx + 1) % poly.length];
    const dx = p1.x - p0.x;
    const dz = p1.y - p0.y;
    const span = Math.max(0.2, Math.hypot(dx, dz));
    const outX = dz / span;
    const outZ = -dx / span;
    const cardinalSide: WallSide =
      Math.abs(outZ) >= Math.abs(outX)
        ? outZ < 0
          ? 'top'
          : 'bottom'
        : outX < 0
        ? 'left'
        : 'right';
    return { idx, p0, p1, span, outX, outZ, cardinalSide };
  });

  // For each cardinal side, pick the longest edge facing that direction to host openings on that side
  const sideHostEdgeIdx = new Map<WallSide, number>();
  (['top', 'right', 'bottom', 'left'] as WallSide[]).forEach((side) => {
    const matching = edges
      .filter((e) => e.cardinalSide === side)
      .sort((a, b) => b.span - a.span);
    if (matching[0]) sideHostEdgeIdx.set(side, matching[0].idx);
  });

  const wallContainers: Partial<Record<WallSide, THREE.Group>> = {};
  const segments: WallSegmentHandle[] = [];
  const wallTreatment = overrides?.wallTreatmentOverride ?? movement.wallTreatment;
  let artworkCount = 0;

  for (const edge of edges) {
    const wallGroup = new THREE.Group();
    wallGroup.name = `wall-edge-${edge.idx}-${edge.cardinalSide}`;
    if (!wallContainers[edge.cardinalSide]) {
      wallContainers[edge.cardinalSide] = wallGroup;
    }
    root.add(wallGroup);

    const span = edge.span;
    const isShadeWall = edge.outX > 0.45 || edge.outZ > 0.45;
    const baseWallColor =
      overrides?.wallColorOverride || (isShadeWall ? pal.wallShade : pal.wall);
    const wallTex = getWallTexture(
      wallTreatment,
      baseWallColor,
      pal.accent,
      pal.wood,
      span,
      H,
    );
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.88,
      metalness: 0.01,
    });

    const dx = edge.p1.x - edge.p0.x;
    const dz = edge.p1.y - edge.p0.y;
    const angle = -Math.atan2(dz, dx);

    const localWall = new THREE.Group();
    localWall.position.set(
      edge.p0.x + (edge.outX * WALL_THICKNESS_M) / 2,
      0,
      edge.p0.y + (edge.outZ * WALL_THICKNESS_M) / 2,
    );
    localWall.rotation.y = angle;
    wallGroup.add(localWall);

    // Local +Z points directly INTO the room interior for all clockwise edges
    const inwardSign = 1;
    segments.push({
      group: wallGroup,
      midX: (edge.p0.x + edge.p1.x) / 2,
      midZ: (edge.p0.y + edge.p1.y) / 2,
      outX: edge.outX,
      outZ: edge.outZ,
    });

    const isHostForSide = sideHostEdgeIdx.get(edge.cardinalSide) === edge.idx;
    const wallOps = isHostForSide
      ? openings
          .filter((o) => o.wall === edge.cardinalSide && o.widthM < span - 0.16)
          .map((o) => ({
            ...o,
            start: Math.max(0.05, Math.min(span - 0.2, o.offsetM)),
            end: Math.min(span - 0.05, Math.max(0.05, o.offsetM) + o.widthM),
          }))
          .sort((a, b) => a.start - b.start)
      : [];

    // Continuous baseboard strip along bottom
    addSegBox(localWall, span + WALL_THICKNESS_M, 0.09, WALL_THICKNESS_M + 0.018, span / 2, 0.045, 0, trimMat, false);

    let cursor = 0;
    for (const op of wallOps) {
      if (op.start > cursor + 0.02) {
        const segW = op.start - cursor;
        addSegBox(localWall, segW, H, WALL_THICKNESS_M, cursor + segW / 2, H / 2, 0, wallMat);
      }

      const opW = Math.max(0.3, op.end - op.start);
      const ox = op.start + opW / 2;

      if (op.kind === 'door') {
        const doorTop = Math.min(DOOR_HEIGHT_M, H - 0.15);
        if (H > doorTop + 0.02) {
          addSegBox(localWall, opW, H - doorTop, WALL_THICKNESS_M, ox, doorTop + (H - doorTop) / 2, 0, wallMat);
        }
        addSegBox(localWall, opW + 0.04, 0.055, WALL_THICKNESS_M + 0.025, ox, doorTop + 0.025, 0, frameMat);
        addSegBox(localWall, 0.05, doorTop, WALL_THICKNESS_M + 0.025, op.start + 0.025, doorTop / 2, 0, frameMat);
        addSegBox(localWall, 0.05, doorTop, WALL_THICKNESS_M + 0.025, op.end - 0.025, doorTop / 2, 0, frameMat);

        // Open architectural door leaf hinged 28deg inward with raised trim molding & lever handle
        const leafGroup = new THREE.Group();
        leafGroup.position.set(op.start + 0.04, 0, 0);
        leafGroup.rotation.y = -0.45;
        const leafW = opW - 0.08;
        const leafH = doorTop - 0.02;
        addSegBox(leafGroup, leafW, leafH, 0.04, leafW / 2, leafH / 2, 0, doorLeafMat);
        addSegBox(leafGroup, leafW * 0.68, leafH * 0.34, 0.048, leafW / 2, leafH * 0.68, 0, trimMat, false);
        addSegBox(leafGroup, leafW * 0.68, leafH * 0.34, 0.048, leafW / 2, leafH * 0.28, 0, trimMat, false);
        addSegBox(leafGroup, 0.1, 0.024, 0.068, opW - 0.16, 1.02, 0, handleMat, false);
        localWall.add(leafGroup);

        // Interior wall light switch beside doorway (1.25m mounting height)
        const swX = op.end + 0.14 < span - 0.1 ? op.end + 0.14 : Math.max(0.12, op.start - 0.14);
        const swZ = inwardSign * (WALL_THICKNESS_M / 2 + 0.008);
        addSegBox(localWall, 0.09, 0.13, 0.014, swX, 1.25, swZ, trimMat, false);
        addSegBox(localWall, 0.03, 0.05, 0.018, swX, 1.25, swZ + inwardSign * 0.004, handleMat, false);
      } else {
        const sillH = Math.min(WINDOW_SILL_M, H * 0.35);
        const topEdge = Math.min(WINDOW_TOP_M, H - 0.15);
        const winH = Math.max(0.4, topEdge - sillH);
        addSegBox(localWall, opW, sillH, WALL_THICKNESS_M, ox, sillH / 2, 0, wallMat);
        if (H > topEdge + 0.02) {
          addSegBox(localWall, opW, H - topEdge, WALL_THICKNESS_M, ox, topEdge + (H - topEdge) / 2, 0, wallMat);
        }
        addSegBox(localWall, opW + 0.06, 0.05, WALL_THICKNESS_M + 0.06, ox, sillH + 0.02, 0, trimMat);
        addSegBox(localWall, opW + 0.04, 0.045, WALL_THICKNESS_M + 0.02, ox, topEdge - 0.02, 0, frameMat);
        addSegBox(localWall, 0.045, winH, WALL_THICKNESS_M + 0.02, op.start + 0.022, sillH + winH / 2, 0, frameMat);
        addSegBox(localWall, 0.045, winH, WALL_THICKNESS_M + 0.02, op.end - 0.022, sillH + winH / 2, 0, frameMat);
        if (opW > 0.9) {
          addSegBox(localWall, 0.035, winH, WALL_THICKNESS_M + 0.01, ox, sillH + winH / 2, 0, frameMat);
        }
        const glassMesh = addSegBox(localWall, opW - 0.08, winH - 0.08, 0.018, ox, sillH + winH / 2, 0, glassMat, false);
        glassMesh.receiveShadow = false;

        // Tailored floor-to-top pleated drapery + sheer inner veil flanking window on interior side
        const curtainTopY = Math.min(H - 0.1, topEdge + 0.14);
        const drapeOffsetZ = inwardSign * (WALL_THICKNESS_M / 2 + 0.052);
        const rodW = opW + 0.48;
        const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, rodW, 10), handleMat);
        rodMesh.rotation.z = Math.PI / 2;
        rodMesh.position.set(ox, curtainTopY, drapeOffsetZ);
        localWall.add(rodMesh);
        [-rodW / 2, rodW / 2].forEach((fx) => {
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), handleMat);
          finial.position.set(ox + fx, curtainTopY, drapeOffsetZ);
          localWall.add(finial);
        });
        addSegBox(localWall, opW - 0.04, curtainTopY - 0.06, 0.012, ox, (curtainTopY - 0.06) / 2, drapeOffsetZ - inwardSign * 0.016, sheerMat, false);
        const leftDrapeX = Math.max(0.16, op.start - 0.02);
        const rightDrapeX = Math.min(span - 0.16, op.end + 0.02);
        const pleatGeo = new THREE.CylinderGeometry(0.026, 0.03, curtainTopY - 0.04, 10);
        [leftDrapeX, rightDrapeX].forEach((cx) => {
          for (let p = -2; p <= 2; p++) {
            const pleat = new THREE.Mesh(pleatGeo, curtainMat);
            pleat.position.set(cx + p * 0.042, (curtainTopY - 0.04) / 2, drapeOffsetZ + (p % 2 === 0 ? 0.008 : -0.004));
            pleat.castShadow = true;
            pleat.receiveShadow = true;
            localWall.add(pleat);
          }
        });
      }

      cursor = Math.max(cursor, op.end);
    }

    if (cursor < span - 0.01) {
      const remW = span - cursor;
      addSegBox(localWall, remW, H, WALL_THICKNESS_M, cursor + remW / 2, H / 2, 0, wallMat);
    }

    // Mount framed AI movement focal artwork (up to 2 clean gallery pieces) when free of openings
    if (artworkCount < 2 && wallOps.length === 0 && edge.cardinalSide !== 'bottom' && span >= 1.8) {
      artworkCount += 1;
      const artZ = inwardSign * (WALL_THICKNESS_M / 2 + 0.018);
      const artW = artworkCount === 1 ? Math.min(1.15, span * 0.34) : Math.min(0.76, span * 0.24);
      const artH = artworkCount === 1 ? 0.74 : 0.56;
      const artY = Math.min(H - 0.55, 1.48);
      addSegBox(localWall, artW + 0.08, artH + 0.08, 0.026, span * 0.5, artY, artZ, frameMat, false);
      addSegBox(localWall, artW + 0.02, artH + 0.02, 0.029, span * 0.5, artY, artZ + inwardSign * 0.004, matboardMat, false);
      addSegBox(localWall, artW * 0.84, artH * 0.8, 0.032, span * 0.5, artY, artZ + inwardSign * 0.007, artworkMat, false);
    }

    // Corner cap filler column cleanly joining mitered corners
    addSegBox(localWall, WALL_THICKNESS_M, H, WALL_THICKNESS_M, span, H / 2, 0, wallMat, true);
  }

  return { group: root, wallContainers, segments, glassMaterials: [glassMat] };
}

/**
 * Dynamically flattens camera-facing walls in overview / dollhouse mode using true outward normals,
 * keeping sightlines unobstructed for rectangular, L-shaped, Bay Studio, and T-Alcove footprints.
 */
export function applyWallCutaway(
  handle: WallGroupHandle,
  cameraPos: THREE.Vector3,
  _dimensions: RoomDimensions,
  cutawayEnabled: boolean,
): void {
  for (const seg of handle.segments) {
    const dot = (cameraPos.x - seg.midX) * seg.outX + (cameraPos.z - seg.midZ) * seg.outZ;
    const shouldDrop = cutawayEnabled && dot > 0.65;
    const targetScaleY = shouldDrop ? 0.06 : 1;
    seg.group.scale.y += (targetScaleY - seg.group.scale.y) * 0.22;
  }
}
