import * as THREE from 'three';
import type { DesignMovement, FloorFinish, PlacedFurnitureItem, RoomDimensions } from '../../types/roomfit';
import { clampItemsToReshapedRoom } from '../../utils/roomShape';
import { getFabricPBRMaps, getFloorPBRMaps, getRugTexture } from './pbrTextures';
import { WALL_THICKNESS_M } from './Walls';

function buildExtrudedPolygonSlab(
  pts: Array<{ x: number; y: number }>,
  thickness: number,
  worldW: number,
  worldL: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  const uvAttr = geo.attributes.uv;
  if (uvAttr) {
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) / Math.max(1, worldW), uvAttr.getY(i) / Math.max(1, worldL));
    }
    uvAttr.needsUpdate = true;
  }
  geo.rotateX(Math.PI / 2);
  return geo;
}

/**
 * Builds the world-scaled PBR room floor slab (supports rectangles and custom L/Bay/T polygons),
 * recessed outer base plinth, and coordinated styled area rug anchored inside walkable floor bounds.
 */
export function buildFloorAndRugGroup(
  dimensions: RoomDimensions,
  items: PlacedFurnitureItem[],
  movement: DesignMovement,
  overrides?: {
    floorFinishOverride?: FloorFinish;
  },
): THREE.Group {
  const { widthM: W, lengthM: L, polygon } = dimensions;
  const hasPoly = Boolean(polygon && polygon.length >= 3);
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
    roughness: floorFinish === 'marble' ? 0.36 : floorFinish === 'concrete' ? 0.68 : 0.64,
    metalness: floorFinish === 'marble' ? 0.05 : 0.02,
    envMapIntensity: floorFinish === 'marble' ? 0.82 : 0.44,
  });

  const plinthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.ink),
    roughness: 0.85,
  });

  if (hasPoly && polygon) {
    const floorGeo = buildExtrudedPolygonSlab(polygon, 0.08, W, L);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, 0, 0);
    floorMesh.receiveShadow = true;
    floorMesh.userData = { isFloorTarget: true };
    group.add(floorMesh);

    // Offset outer plinth around polygon centroid
    const cx = polygon.reduce((s, p) => s + p.x, 0) / polygon.length;
    const cy = polygon.reduce((s, p) => s + p.y, 0) / polygon.length;
    const scaleX = (W + WALL_THICKNESS_M * 2 + 0.04) / Math.max(1, W);
    const scaleZ = (L + WALL_THICKNESS_M * 2 + 0.04) / Math.max(1, L);
    const plinthPts = polygon.map((p) => ({
      x: cx + (p.x - cx) * scaleX,
      y: cy + (p.y - cy) * scaleZ,
    }));
    const plinthMesh = new THREE.Mesh(buildExtrudedPolygonSlab(plinthPts, 0.14, W, L), plinthMat);
    plinthMesh.position.set(0, -0.04, 0);
    plinthMesh.receiveShadow = true;
    group.add(plinthMesh);
  } else {
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(W, 0.08, L), floorMat);
    floorMesh.position.set(W / 2, -0.04, L / 2);
    floorMesh.receiveShadow = true;
    floorMesh.userData = { isFloorTarget: true };
    group.add(floorMesh);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(W + WALL_THICKNESS_M * 2 + 0.04, 0.14, L + WALL_THICKNESS_M * 2 + 0.04),
      plinthMat,
    );
    plinth.position.set(W / 2, -0.11, L / 2);
    plinth.receiveShadow = true;
    group.add(plinth);
  }

  // Coordinated 3D Area Rug anchored around primary seating inside reshaped boundaries
  const safeItems = hasPoly ? clampItemsToReshapedRoom(items, dimensions) : items;
  const anchor =
    safeItems.find((i) => i.shape === 'coffee-table') ??
    safeItems.find((i) => i.shape === 'sofa' || i.shape === 'bed');

  const rugW = Math.min(hasPoly ? W * 0.48 : W * 0.68, anchor?.shape === 'bed' ? anchor.widthM + 0.8 : 2.55);
  const rugD = Math.min(hasPoly ? L * 0.46 : L * 0.58, anchor?.shape === 'bed' ? anchor.depthM + 0.45 : 1.85);
  const fallbackZ = hasPoly ? L * 0.68 : L / 2;
  const rx = anchor ? Math.max(rugW / 2 + 0.15, Math.min(W - rugW / 2 - 0.15, anchor.x)) : W / 2;
  const rz = anchor ? Math.max(rugD / 2 + 0.15, Math.min(L - rugD / 2 - 0.15, anchor.y)) : fallbackZ;

  const rugTex = getRugTexture(movement.rugPattern, pal.rug, pal.rugAccent);
  const rugPile = getFabricPBRMaps(pal.rug);
  const rugMat = new THREE.MeshStandardMaterial({
    map: rugTex,
    bumpMap: rugPile.bumpMap,
    bumpScale: 0.004,
    roughness: 0.92,
    metalness: 0.01,
  });
  const borderMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.rugAccent),
    roughness: 0.94,
  });
  const rugBorder = new THREE.Mesh(new THREE.BoxGeometry(rugW + 0.035, 0.005, rugD + 0.035), borderMat);
  rugBorder.position.set(rx, 0.0025, rz);
  rugBorder.receiveShadow = true;
  group.add(rugBorder);

  const rugMesh = new THREE.Mesh(new THREE.BoxGeometry(rugW, 0.008, rugD), rugMat);
  rugMesh.position.set(rx, 0.004, rz);
  rugMesh.receiveShadow = true;
  rugMesh.castShadow = false;
  group.add(rugMesh);

  return group;
}
