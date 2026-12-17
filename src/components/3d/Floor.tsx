import * as THREE from 'three';
import type { DesignMovement, FloorFinish, PlacedFurnitureItem, RoomDimensions } from '../../types/roomfit';
import { getFloorPBRMaps, getRugTexture } from './pbrTextures';
import { WALL_THICKNESS_M } from './Walls';

/**
 * Builds the world-scaled PBR room floor slab, recessed outer base plinth,
 * and coordinated styled area rug anchored beneath primary seating.
 */
export function buildFloorAndRugGroup(
  dimensions: RoomDimensions,
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
  overrides?: {
    floorFinishOverride?: FloorFinish;
  },
): THREE.Group {
  const { widthM: W, lengthM: L } = dimensions;
  const pal = movement.palette;
  const floorFinish = overrides?.floorFinishOverride ?? movement.floorFinish;
  const group = new THREE.Group();
  group.name = 'room-floor-and-rug';

  const maps = getFloorPBRMaps(floorFinish, pal.floor, pal.wood, W, L);
  const floorMat = new THREE.MeshStandardMaterial({
    map: maps.map,
    roughnessMap: maps.roughnessMap,
    bumpMap: maps.bumpMap,
    bumpScale: 0.008,
    roughness: floorFinish === 'marble' ? 0.42 : 0.76,
    metalness: 0.02,
  });

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(W, 0.08, L), floorMat);
  floorMesh.position.set(W / 2, -0.04, L / 2);
  floorMesh.receiveShadow = true;
  floorMesh.userData = { isFloorTarget: true };
  group.add(floorMesh);

  // Architectural outer plinth base under floor + walls
  const plinthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.ink),
    roughness: 0.85,
  });
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(W + WALL_THICKNESS_M * 2 + 0.04, 0.14, L + WALL_THICKNESS_M * 2 + 0.04),
    plinthMat,
  );
  plinth.position.set(W / 2, -0.11, L / 2);
  plinth.receiveShadow = true;
  group.add(plinth);

  // Coordinated 3D Area Rug anchored around the primary sofa/coffee-table or bed
  const anchor =
    items.find((i) => i.shape === 'coffee-table') ??
    items.find((i) => i.shape === 'sofa' || i.shape === 'bed');

  const rugW = anchor?.shape === 'bed' ? Math.min(W * 0.78, anchor.widthM + 0.9) : Math.min(W * 0.68, 2.75);
  const rugD = anchor?.shape === 'bed' ? Math.min(L * 0.65, anchor.depthM + 0.5) : Math.min(L * 0.58, 1.95);
  const rx = anchor ? Math.max(rugW / 2 + 0.15, Math.min(W - rugW / 2 - 0.15, anchor.x)) : W / 2;
  const rz = anchor ? Math.max(rugD / 2 + 0.15, Math.min(L - rugD / 2 - 0.15, anchor.y)) : L / 2;

  const rugTex = getRugTexture(movement.rugPattern, pal.rug, pal.rugAccent);
  const rugMat = new THREE.MeshStandardMaterial({
    map: rugTex,
    roughness: 0.92,
    metalness: 0.01,
  });
  const rugMesh = new THREE.Mesh(new THREE.BoxGeometry(rugW, 0.012, rugD), rugMat);
  rugMesh.position.set(rx, 0.006, rz);
  rugMesh.receiveShadow = true;
  rugMesh.castShadow = false;
  group.add(rugMesh);

  return group;
}
