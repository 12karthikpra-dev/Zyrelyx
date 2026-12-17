import * as THREE from 'three';
import type { DesignMovement, RoomDimensions, RoomOpening, WallSide, WallTreatment } from '../../types/roomfit';
import { getWallTexture } from './pbrTextures';

export const WALL_THICKNESS_M = 0.15;
export const DOOR_HEIGHT_M = 2.12;
export const WINDOW_SILL_M = 0.85;
export const WINDOW_TOP_M = 2.25;

export interface WallGroupHandle {
  group: THREE.Group;
  wallContainers: Record<WallSide, THREE.Group>;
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

/**
 * Builds all 4 architectural walls of a room with real 0.15m wall thickness,
 * cut-out doorways (with frames + ajar door leaf), cut-out windows (with sills,
 * mullions, transparent glass & movement curtains), artwork, and skirting baseboards.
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
  const { widthM: W, lengthM: L, heightM: H } = dimensions;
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
    roughness: 0.88,
    metalness: 0.01,
  });
  const artworkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.accent),
    roughness: 0.72,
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

  const sides: WallSide[] = ['top', 'right', 'bottom', 'left'];
  const wallContainers = {} as Record<WallSide, THREE.Group>;
  const wallTreatment = overrides?.wallTreatmentOverride ?? movement.wallTreatment;
  let placedArtwork = false;

  for (const wall of sides) {
    const wallGroup = new THREE.Group();
    wallGroup.name = `wall-${wall}`;
    wallContainers[wall] = wallGroup;
    root.add(wallGroup);

    const isHoriz = wall === 'top' || wall === 'bottom';
    const span = isHoriz ? W : L;
    const baseWallColor =
      overrides?.wallColorOverride ||
      (wall === 'right' || wall === 'bottom' ? pal.wallShade : pal.wall);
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

    // Local coordinate group oriented so +X runs along the wall [0..span], +Y up [0..H], +Z perpendicular outward
    const localWall = new THREE.Group();
    const inwardSign = wall === 'top' || wall === 'right' ? 1 : -1;
    if (wall === 'top') {
      localWall.position.set(0, 0, -WALL_THICKNESS_M / 2);
    } else if (wall === 'bottom') {
      localWall.position.set(0, 0, L + WALL_THICKNESS_M / 2);
    } else if (wall === 'left') {
      localWall.position.set(-WALL_THICKNESS_M / 2, 0, 0);
      localWall.rotation.y = -Math.PI / 2;
    } else {
      localWall.position.set(W + WALL_THICKNESS_M / 2, 0, 0);
      localWall.rotation.y = -Math.PI / 2;
    }
    wallGroup.add(localWall);

    // Low 0.14m curb plinth always kept visible even when upper wall drops during cutaway
    const curbGroup = new THREE.Group();
    curbGroup.userData = { isCutawayKeep: true };
    wallGroup.add(curbGroup);

    const wallOps = openings
      .filter((o) => o.wall === wall)
      .map((o) => ({
        ...o,
        start: Math.max(0.05, Math.min(span - 0.3, o.offsetM)),
        end: Math.min(span - 0.05, Math.max(0.25, o.offsetM + o.widthM)),
      }))
      .sort((a, b) => a.start - b.start);

    // Corner extension slightly covers shared wall joints cleanly
    let cursor = -WALL_THICKNESS_M;
    const totalEnd = span + WALL_THICKNESS_M;

    for (const op of wallOps) {
      if (op.start > cursor + 0.02) {
        const segW = op.start - cursor;
        const cx = cursor + segW / 2;
        addSegBox(localWall, segW, H, WALL_THICKNESS_M, cx, H / 2, 0, wallMat);
        // Baseboard trim
        addSegBox(localWall, segW, 0.09, WALL_THICKNESS_M + 0.018, cx, 0.045, 0, trimMat, false);
      }

      const opW = Math.max(0.3, op.end - op.start);
      const ox = op.start + opW / 2;

      if (op.kind === 'door') {
        const doorTop = Math.min(H - 0.15, DOOR_HEIGHT_M);
        const headH = H - doorTop;
        if (headH > 0.04) {
          addSegBox(localWall, opW, headH, WALL_THICKNESS_M, ox, doorTop + headH / 2, 0, wallMat);
        }
        addSegBox(localWall, 0.05, doorTop, WALL_THICKNESS_M + 0.025, op.start + 0.025, doorTop / 2, 0, frameMat);
        addSegBox(localWall, 0.05, doorTop, WALL_THICKNESS_M + 0.025, op.end - 0.025, doorTop / 2, 0, frameMat);
        addSegBox(localWall, opW + 0.06, 0.05, WALL_THICKNESS_M + 0.03, ox, doorTop - 0.025, 0, frameMat);

        const leafGroup = new THREE.Group();
        const isInteriorEdge = wall === 'top' || wall === 'right';
        leafGroup.position.set(op.start + 0.04, 0, 0);
        leafGroup.rotation.y = isInteriorEdge ? -0.72 : 0.72;
        const leafW = Math.max(0.4, opW - 0.08);
        addSegBox(leafGroup, leafW, doorTop - 0.04, 0.042, leafW / 2, (doorTop - 0.04) / 2, 0, doorLeafMat);
        addSegBox(leafGroup, 0.11, 0.024, 0.09, leafW - 0.09, 0.98, 0, handleMat);
        localWall.add(leafGroup);
      } else {
        const sillH = Math.min(H - 0.5, WINDOW_SILL_M);
        const topEdge = Math.min(H - 0.15, WINDOW_TOP_M);
        const winH = Math.max(0.4, topEdge - sillH);

        addSegBox(localWall, opW, sillH, WALL_THICKNESS_M, ox, sillH / 2, 0, wallMat);
        addSegBox(localWall, opW, 0.09, WALL_THICKNESS_M + 0.018, ox, 0.045, 0, trimMat, false);
        const headH = H - (sillH + winH);
        if (headH > 0.04) {
          addSegBox(localWall, opW, headH, WALL_THICKNESS_M, ox, sillH + winH + headH / 2, 0, wallMat);
        }

        addSegBox(localWall, opW + 0.06, 0.04, WALL_THICKNESS_M + 0.05, ox, sillH + 0.02, 0, frameMat);
        addSegBox(localWall, opW + 0.04, 0.04, WALL_THICKNESS_M + 0.02, ox, sillH + winH - 0.02, 0, frameMat);
        addSegBox(localWall, 0.045, winH, WALL_THICKNESS_M + 0.02, op.start + 0.022, sillH + winH / 2, 0, frameMat);
        addSegBox(localWall, 0.045, winH, WALL_THICKNESS_M + 0.02, op.end - 0.022, sillH + winH / 2, 0, frameMat);
        if (opW >= 1.2) {
          addSegBox(localWall, 0.032, winH - 0.06, 0.045, ox, sillH + winH / 2, 0, frameMat);
        }
        addSegBox(localWall, opW - 0.06, winH - 0.06, 0.016, ox, sillH + winH / 2, 0, glassMat, false);

        // Tailored floor-to-top pleated drapery flanking window on interior side
        const curtainTopY = Math.min(H - 0.1, topEdge + 0.14);
        const drapeOffsetZ = inwardSign * (WALL_THICKNESS_M / 2 + 0.045);
        addSegBox(localWall, opW + 0.42, 0.022, 0.022, ox, curtainTopY, drapeOffsetZ, handleMat, false);
        addSegBox(localWall, 0.18, curtainTopY - 0.04, 0.065, Math.max(0.14, op.start - 0.05), (curtainTopY - 0.04) / 2, drapeOffsetZ, curtainMat);
        addSegBox(localWall, 0.18, curtainTopY - 0.04, 0.065, Math.min(span - 0.14, op.end + 0.05), (curtainTopY - 0.04) / 2, drapeOffsetZ, curtainMat);
      }
      cursor = op.end;
    }

    if (cursor < totalEnd - 0.01) {
      const segW = totalEnd - cursor;
      const cx = cursor + segW / 2;
      addSegBox(localWall, segW, H, WALL_THICKNESS_M, cx, H / 2, 0, wallMat);
      addSegBox(localWall, segW, 0.09, WALL_THICKNESS_M + 0.018, cx, 0.045, 0, trimMat, false);
    }

    // Mount framed focal artwork on clean back/side wall when free of openings
    if (!placedArtwork && wallOps.length === 0 && (wall === 'top' || wall === 'left' || wall === 'right') && span >= 2.2) {
      placedArtwork = true;
      const artZ = inwardSign * (WALL_THICKNESS_M / 2 + 0.018);
      const artW = Math.min(1.1, span * 0.3);
      const artH = 0.72;
      const artY = Math.min(H - 0.55, 1.48);
      addSegBox(localWall, artW + 0.08, artH + 0.08, 0.026, span * 0.5, artY, artZ, frameMat, false);
      addSegBox(localWall, artW + 0.02, artH + 0.02, 0.029, span * 0.5, artY, artZ + inwardSign * 0.004, matboardMat, false);
      addSegBox(localWall, artW * 0.76, artH * 0.74, 0.032, span * 0.5, artY, artZ + inwardSign * 0.007, artworkMat, false);
    }
  }

  return { group: root, wallContainers, glassMaterials: [glassMat] };
}

/**
 * Dynamically flattens camera-facing walls in overview / dollhouse mode so
 * sightlines into the room stay completely unobstructed, while restoring full
 * walls during eye-level Walkthrough or when cutaway is toggled off.
 */
export function applyWallCutaway(
  handle: WallGroupHandle,
  cameraPos: THREE.Vector3,
  dimensions: RoomDimensions,
  cutawayEnabled: boolean,
): void {
  const cx = dimensions.widthM / 2;
  const cz = dimensions.lengthM / 2;
  const dx = cameraPos.x - cx;
  const dz = cameraPos.z - cz;

  const dropWall: Record<WallSide, boolean> = {
    top: cutawayEnabled && dz < -0.65,
    bottom: cutawayEnabled && dz > 0.65,
    left: cutawayEnabled && dx < -0.65,
    right: cutawayEnabled && dx > 0.65,
  };

  (['top', 'bottom', 'left', 'right'] as WallSide[]).forEach((side) => {
    const grp = handle.wallContainers[side];
    if (!grp) return;
    const targetScaleY = dropWall[side] ? 0.06 : 1;
    grp.scale.y += (targetScaleY - grp.scale.y) * 0.22;
  });
}
