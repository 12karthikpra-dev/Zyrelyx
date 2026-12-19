import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DesignMovement, PlacedFurnitureItem } from '../../types/roomfit';
import { getContactShadowTexture, getFabricPBRMaps, getWoodPBRMaps } from './pbrTextures';

const glbCache = new Map<string, Promise<THREE.Group | null>>();
const gltfLoader = new GLTFLoader();

function loadCachedGLB(url: string): Promise<THREE.Group | null> {
  const existing = glbCache.get(url);
  if (existing) return existing;
  const p = new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      () => resolve(null),
    );
  });
  glbCache.set(url, p);
  return p;
}

function makeMat(
  color: string,
  roughness = 0.65,
  metalness = 0.05,
  map?: THREE.Texture,
  bumpMap?: THREE.Texture,
  roughnessMap?: THREE.Texture,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
    map: map ?? null,
    bumpMap: bumpMap ?? null,
    bumpScale: bumpMap ? 0.008 : 0,
    roughnessMap: roughnessMap ?? null,
  });
}

function addBeveledCushion(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  ry = 0,
): THREE.Mesh {
  const bevel = Math.min(0.025, w * 0.08, h * 0.18, d * 0.08);
  const hw = Math.max(0.02, w / 2 - bevel);
  const hd = Math.max(0.02, d / 2 - bevel);
  const r = Math.min(bevel * 1.5, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const depth = Math.max(0.015, h - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  ry = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d)), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(
  parent: THREE.Group,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  segs = 20,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(Math.max(0.005, rt), Math.max(0.005, rb), Math.max(0.01, h), segs),
    mat,
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export interface BuiltFurnitureResult {
  group: THREE.Group;
  lampLights: Array<{ light: THREE.PointLight; bulbMat: THREE.MeshStandardMaterial }>;
}

/**
 * Builds a measured, multi-part PBR furniture Group in room meters (1 unit = 1m),
 * centered at (item.x, 0, item.y) with Y-axis rotation matching 2D/Iso plan coordinates.
 * Automatically mounts item.modelUrl (.glb) when provided, falling back to procedural geometry.
 */
export function buildFurnitureGroup(
  item: PlacedFurnitureItem,
  movement: DesignMovement,
  options: {
    selected?: boolean;
    nightFactor?: number;
  } = {},
): BuiltFurnitureResult {
  const root = new THREE.Group();
  root.position.set(item.x, 0, item.y);
  root.rotation.y = -THREE.MathUtils.degToRad(item.rotation);
  root.userData = { itemId: item.id, isFurnitureRoot: true };

  const pal = movement.palette;
  const primaryHex = item.customColors?.primary ?? (item.colorRole === 'secondary' ? pal.secondary : item.colorRole === 'accent' ? pal.accent : item.colorRole === 'wood' ? pal.wood : pal.primary);
  const secondaryHex = item.customColors?.secondary ?? pal.secondary;
  const accentHex = item.customColors?.accent ?? pal.accent;
  const woodHex = item.customColors?.wood ?? pal.wood;

  const fabricMaps = getFabricPBRMaps(primaryHex);
  const woodMaps = getWoodPBRMaps(woodHex);
  const primaryMat = makeMat(primaryHex, 0.86, 0.02, fabricMaps.map, fabricMaps.bumpMap);
  const secondaryMat = makeMat(secondaryHex, 0.72, 0.04);
  const accentMat = makeMat(accentHex, 0.62, 0.08);
  const woodMat = makeMat(woodHex, 0.56, 0.05, woodMaps.map, woodMaps.bumpMap, woodMaps.roughnessMap);
  const darkMetalMat = makeMat(pal.ink, 0.34, 0.76);
  const brassMat = makeMat('#C8A252', 0.28, 0.82);
  const creamMat = makeMat('#F7F4EC', 0.86, 0.01);

  const w = item.widthM;
  const d = item.depthM;
  const h = item.heightM;
  const vtag = (item.variantTag ?? '').toLowerCase();
  const lampLights: BuiltFurnitureResult['lampLights'] = [];

  const procedural = new THREE.Group();
  procedural.name = 'procedural-body';
  root.add(procedural);

  if (item.shape === 'sofa') {
    const legH = 0.11;
    const isSectional = vtag.includes('sectional') || (d > 1.25 && w >= 2.0);
    const isLeftChaise = vtag.includes('left');
    const chaiseSign = isLeftChaise ? -1 : 1;
    const isCurved = vtag.includes('curved');

    if (isSectional) {
      const mainD = d * 0.54;
      const mainZ = -d * 0.22;
      // 6 tapered timber legs supporting L-sectional
      [
        [-w * 0.44, mainZ - mainD * 0.38],
        [0, mainZ - mainD * 0.38],
        [w * 0.44, mainZ - mainD * 0.38],
        [-w * 0.44, mainZ + mainD * 0.38],
        [chaiseSign * w * 0.16, d * 0.42],
        [chaiseSign * w * 0.44, d * 0.42],
      ].forEach(([lx, lz]) => addCylinder(procedural, 0.024, 0.015, legH, lx, legH / 2, lz, woodMat, 10));

      addBox(procedural, w * 0.96, 0.08, mainD, 0, legH + 0.04, mainZ, woodMat);
      addBox(procedural, w * 0.35, 0.08, d * 0.42, chaiseSign * w * 0.3, legH + 0.04, d * 0.25, woodMat);
      addBeveledCushion(procedural, w * 0.62, 0.21, mainD * 0.84, -chaiseSign * w * 0.16, legH + 0.19, mainZ + 0.03, primaryMat);
      addBeveledCushion(procedural, w * 0.34, 0.21, d * 0.86, chaiseSign * w * 0.3, legH + 0.19, d * 0.05, primaryMat);
      addBeveledCushion(procedural, w * 0.96, h - legH - 0.12, d * 0.14, 0, legH + (h - legH) * 0.48, -d * 0.42, primaryMat);
      addBeveledCushion(procedural, w * 0.11, h * 0.58, mainD * 0.9, -w * 0.435, legH + h * 0.3, mainZ + 0.03, primaryMat);
      addBeveledCushion(procedural, w * 0.11, h * 0.58, mainD * 0.9, w * 0.435, legH + h * 0.3, mainZ + 0.03, primaryMat);
      [-0.28, 0.0, 0.28].forEach((fx) => {
        addBeveledCushion(procedural, w * 0.24, h * 0.36, d * 0.12, w * fx, legH + 0.42, -d * 0.31, primaryMat);
      });
      addBeveledCushion(procedural, 0.28, 0.22, 0.11, chaiseSign * w * 0.28, legH + 0.39, d * 0.28, accentMat, 0.2);
    } else if (isCurved) {
      [-0.38, -0.19, 0, 0.19, 0.38].forEach((fx) => {
        const arcZ = (1 - Math.abs(fx) * 2.05) * d * 0.16;
        const rot = fx * 0.48;
        addBeveledCushion(procedural, w * 0.22, 0.26, d * 0.66, w * fx, legH + 0.16, arcZ, primaryMat, rot);
        addBeveledCushion(procedural, w * 0.23, h * 0.56, d * 0.16, w * fx * 1.04, legH + 0.43, arcZ - d * 0.26, primaryMat, rot);
      });
      addCylinder(procedural, w * 0.09, w * 0.08, h * 0.5, -w * 0.41, legH + 0.27, -d * 0.05, accentMat);
      addCylinder(procedural, w * 0.09, w * 0.08, h * 0.5, w * 0.41, legH + 0.27, -d * 0.05, accentMat);
    } else {
      // 4 tapered legs + timber deck + beveled seat/back cushions
      [
        [-w * 0.43, -d * 0.36],
        [w * 0.43, -d * 0.36],
        [-w * 0.43, d * 0.36],
        [w * 0.43, d * 0.36],
      ].forEach(([lx, lz]) => addCylinder(procedural, 0.025, 0.016, legH, lx, legH / 2, lz, woodMat, 10));
      addBox(procedural, w * 0.94, 0.09, d * 0.88, 0, legH + 0.045, 0, woodMat);
      const seatH = 0.21;
      [-0.3, 0, 0.3].forEach((fx) => {
        addBeveledCushion(procedural, w * 0.26, seatH, d * 0.74, w * fx, legH + 0.09 + seatH / 2, d * 0.04, primaryMat);
        addBeveledCushion(procedural, w * 0.25, h * 0.42, d * 0.14, w * fx, legH + 0.3 + h * 0.18, -d * 0.27, primaryMat);
      });
      addBeveledCushion(procedural, w * 0.94, h * 0.6, d * 0.14, 0, legH + h * 0.36, -d * 0.38, primaryMat);
      addBeveledCushion(procedural, w * 0.12, h * 0.5, d * 0.86, -w * 0.43, legH + h * 0.27, 0, primaryMat);
      addBeveledCushion(procedural, w * 0.12, h * 0.5, d * 0.86, w * 0.43, legH + h * 0.27, 0, primaryMat);
      addBeveledCushion(procedural, 0.26, 0.24, 0.1, -w * 0.31, legH + 0.4, -d * 0.14, accentMat, 0.22);
      addBeveledCushion(procedural, 0.26, 0.24, 0.1, w * 0.31, legH + 0.4, -d * 0.14, secondaryMat, -0.2);
    }
  } else if (item.shape === 'bed') {
    const legH = 0.13;
    [
      [-w * 0.45, -d * 0.45],
      [w * 0.45, -d * 0.45],
      [-w * 0.45, d * 0.45],
      [w * 0.45, d * 0.45],
    ].forEach(([lx, lz]) => {
      addCylinder(procedural, 0.03, 0.018, legH, lx, legH / 2, lz, woodMat, 12);
      addCylinder(procedural, 0.02, 0.018, 0.035, lx, 0.018, lz, brassMat, 12);
    });
    // Headboard & beveled mattress silhouette matched to reference variantTag
    const isArched = vtag.includes('arch') || vtag.includes('cane');
    const isSpindle = vtag.includes('spindle');
    const isTufted = vtag.includes('tufted');
    addBeveledCushion(procedural, w * 0.98, 0.16, d * 0.96, 0, legH + 0.08, 0, woodMat);
    if (isArched) {
      addCylinder(procedural, w * 0.48, w * 0.48, 0.09, 0, h * 0.56, -d * 0.46, woodMat, 28).rotation.x = Math.PI / 2;
      addBeveledCushion(procedural, w * 0.96, h * 0.56, 0.09, 0, h * 0.28, -d * 0.46, woodMat);
      addCylinder(procedural, w * 0.41, w * 0.41, 0.1, 0, h * 0.56, -d * 0.45, secondaryMat, 24).rotation.x = Math.PI / 2;
    } else if (isSpindle) {
      addBeveledCushion(procedural, w * 0.98, 0.06, 0.08, 0, h * 0.96, -d * 0.46, woodMat);
      for (let s = -4; s <= 4; s++) {
        addCylinder(procedural, 0.016, 0.016, h * 0.72, (w * 0.42 * s) / 4, h * 0.56, -d * 0.46, woodMat, 8);
      }
    } else {
      addBeveledCushion(procedural, w * 0.98, h, 0.11, 0, h / 2, -d * 0.46, woodMat);
      addBeveledCushion(procedural, w * 0.9, h * 0.72, 0.06, 0, h * 0.54, -d * 0.405, primaryMat);
    }
    if (isTufted) {
      addBeveledCushion(procedural, w * 0.74, 0.18, 0.36, 0, legH + 0.24, d * 0.42, accentMat);
    }
    // Plush beveled mattress, layered linen duvet fold, accent runner, and twin piped pillows
    addBeveledCushion(procedural, w * 0.91, 0.22, d * 0.88, 0, legH + 0.26, d * 0.02, creamMat);
    addBeveledCushion(procedural, w * 0.93, 0.095, d * 0.62, 0, legH + 0.38, d * 0.16, primaryMat);
    addBeveledCushion(procedural, w * 0.93, 0.065, d * 0.19, 0, legH + 0.42, d * 0.36, accentMat);
    addBeveledCushion(procedural, w * 0.36, 0.12, d * 0.22, -w * 0.22, legH + 0.42, -d * 0.29, creamMat, 0.04);
    addBeveledCushion(procedural, w * 0.36, 0.12, d * 0.22, w * 0.22, legH + 0.42, -d * 0.29, creamMat, -0.04);
    addBeveledCushion(procedural, w * 0.28, 0.1, d * 0.14, 0, legH + 0.42, -d * 0.21, secondaryMat);
  } else if (item.shape === 'chair') {
    const legH = h * 0.42;
    const isLounge = /lounge|arm/i.test(item.name) || w >= 0.65;
    const insetX = w * 0.37;
    const insetZ = d * 0.35;
    [
      [-insetX, -insetZ],
      [insetX, -insetZ],
      [-insetX, insetZ],
      [insetX, insetZ],
    ].forEach(([lx, lz]) => {
      const leg = addCylinder(procedural, 0.022, 0.013, legH, lx, legH / 2, lz, woodMat, 12);
      // Slight mid-century splay outward for a realistic tapered silhouette
      leg.rotation.z = lx > 0 ? 0.07 : -0.07;
      leg.rotation.x = lz > 0 ? -0.07 : 0.07;
    });
    // Wood underframe deck
    addBeveledCushion(procedural, w * 0.84, 0.045, d * 0.8, 0, legH + 0.015, 0, woodMat);
    if (isLounge) {
      // Sculpted beveled lounge seat, reclined upholstered back, wraparound arms & lumbar cushion
      addBeveledCushion(procedural, w * 0.78, 0.13, d * 0.74, 0, legH + 0.09, d * 0.04, primaryMat);
      const back = addBeveledCushion(
        procedural,
        w * 0.78,
        h - legH - 0.06,
        d * 0.16,
        0,
        legH + (h - legH) * 0.54,
        -d * 0.31,
        primaryMat,
      );
      back.rotation.x = -0.15;
      addBeveledCushion(procedural, w * 0.56, 0.22, 0.09, 0, legH + 0.24, -d * 0.16, accentMat);
      addBeveledCushion(procedural, 0.09, 0.21, d * 0.74, -w * 0.42, legH + 0.19, 0.01, woodMat);
      addBeveledCushion(procedural, 0.09, 0.21, d * 0.74, w * 0.42, legH + 0.19, 0.01, woodMat);
    } else {
      // Contoured dining / task chair with upholstered pad & curved timber cradle back
      addBeveledCushion(procedural, w * 0.8, 0.065, d * 0.74, 0, legH + 0.055, d * 0.03, primaryMat);
      const backPostL = addCylinder(procedural, 0.018, 0.016, h - legH, -w * 0.34, legH + (h - legH) * 0.48, -d * 0.33, woodMat, 10);
      const backPostR = addCylinder(procedural, 0.018, 0.016, h - legH, w * 0.34, legH + (h - legH) * 0.48, -d * 0.33, woodMat, 10);
      backPostL.rotation.x = -0.1;
      backPostR.rotation.x = -0.1;
      const backShell = addBeveledCushion(
        procedural,
        w * 0.82,
        Math.max(0.22, (h - legH) * 0.54),
        0.055,
        0,
        h - Math.max(0.14, (h - legH) * 0.3),
        -d * 0.35,
        secondaryMat,
      );
      backShell.rotation.x = -0.12;
    }
  } else if (item.shape === 'coffee-table' || item.shape === 'dining-table' || item.shape === 'table') {
    const topThick = Math.min(0.06, h * 0.14);
    const isRound = vtag.includes('round') || vtag.includes('oval') || vtag.includes('surfboard') || vtag.includes('drum');
    const isNested = vtag.includes('nested');
    const isDrum = vtag.includes('drum') || vtag.includes('sculpt');
    const topMat = vtag.includes('marble') ? creamMat : woodMat;
    if (isNested) {
      addCylinder(procedural, w * 0.34, w * 0.34, topThick, -w * 0.16, h - topThick / 2, -d * 0.08, woodMat, 28);
      addCylinder(procedural, w * 0.28, w * 0.28, topThick, w * 0.2, h * 0.78, d * 0.14, primaryMat, 28);
      addCylinder(procedural, w * 0.16, w * 0.22, h - topThick, -w * 0.16, (h - topThick) / 2, -d * 0.08, secondaryMat, 18);
      addCylinder(procedural, w * 0.12, w * 0.16, h * 0.78 - topThick, w * 0.2, (h * 0.78 - topThick) / 2, d * 0.14, brassMat, 18);
    } else if (isRound) {
      const rx = vtag.includes('oval') || vtag.includes('surfboard') ? 1 : d / Math.max(0.1, w);
      const topCyl = addCylinder(procedural, w * 0.49, w * 0.49, topThick, 0, h - topThick / 2, 0, topMat, 32);
      topCyl.scale.set(1, 1, Math.max(0.55, Math.min(1.15, rx)));
      const baseCyl = addCylinder(
        procedural,
        isDrum ? w * 0.34 : w * 0.16,
        isDrum ? w * 0.38 : w * 0.22,
        h - topThick,
        0,
        (h - topThick) / 2,
        0,
        isDrum ? secondaryMat : darkMetalMat,
        24,
      );
      baseCyl.scale.set(1, 1, Math.max(0.55, Math.min(1.15, rx)));
    } else {
      addBeveledCushion(procedural, w, topThick, d, 0, h - topThick / 2, 0, topMat);
      const insetX = w * 0.42;
      const insetZ = d * 0.4;
      [
        [-insetX, -insetZ],
        [insetX, -insetZ],
        [-insetX, insetZ],
        [insetX, insetZ],
      ].forEach(([lx, lz]) => {
        const leg = addCylinder(procedural, 0.025, 0.016, h - topThick, lx, (h - topThick) / 2, lz, woodMat, 12);
        leg.rotation.z = lx > 0 ? 0.05 : -0.05;
        leg.rotation.x = lz > 0 ? -0.05 : 0.05;
        addCylinder(procedural, 0.019, 0.016, 0.04, lx * 1.02, 0.02, lz * 1.02, brassMat, 10);
      });
    }
    // Styled tabletop art book + ceramic bowl/vessel + warm candle accent
    addBeveledCushion(procedural, 0.24, 0.032, 0.18, -w * 0.14, h + 0.016, 0.03, accentMat, 0.16);
    addCylinder(procedural, 0.065, 0.042, 0.11, w * 0.14, h + 0.055, -0.03, creamMat, 18);
    addCylinder(procedural, 0.028, 0.028, 0.06, w * 0.02, h + 0.03, -0.08, brassMat, 14);
    if (item.shape === 'dining-table' && w >= 1.1) {
      const chairOffsets = [
        [-w * 0.25, -d * 0.52, 0],
        [w * 0.25, -d * 0.52, 0],
        [-w * 0.25, d * 0.52, Math.PI],
        [w * 0.25, d * 0.52, Math.PI],
      ];
      chairOffsets.forEach(([cx, cz, cry]) => {
        const ch = new THREE.Group();
        ch.position.set(cx, 0, cz);
        ch.rotation.y = cry;
        addBeveledCushion(ch, 0.42, 0.06, 0.4, 0, 0.46, 0, primaryMat);
        addBeveledCushion(ch, 0.4, 0.36, 0.05, 0, 0.67, -0.18, primaryMat);
        [
          [-0.17, -0.16],
          [0.17, -0.16],
          [-0.17, 0.16],
          [0.17, 0.16],
        ].forEach(([lx, lz]) => addCylinder(ch, 0.016, 0.012, 0.44, lx, 0.22, lz, woodMat, 8));
        procedural.add(ch);
      });
    }
  } else if (item.shape === 'desk' || item.shape === 'vanity') {
    const deskH = item.shape === 'vanity' ? 0.76 : h;
    addBeveledCushion(procedural, w, 0.046, d, 0, deskH - 0.023, 0, woodMat);
    addBox(procedural, w * 0.92, 0.1, d * 0.84, 0, deskH - 0.092, 0, secondaryMat);
    // Twin drawer fronts with brushed brass hardware pulls
    [-w * 0.24, w * 0.24].forEach((dx) => {
      addBeveledCushion(procedural, w * 0.4, 0.075, 0.022, dx, deskH - 0.092, d * 0.43, woodMat);
      addCylinder(procedural, 0.008, 0.008, 0.09, dx, deskH - 0.092, d * 0.448, brassMat, 8).rotation.z = Math.PI / 2;
    });
    [
      [-w * 0.45, -d * 0.4],
      [w * 0.45, -d * 0.4],
      [-w * 0.45, d * 0.4],
      [w * 0.45, d * 0.4],
    ].forEach(([lx, lz]) => {
      addCylinder(procedural, 0.021, 0.015, deskH - 0.04, lx, (deskH - 0.04) / 2, lz, darkMetalMat, 10);
      addCylinder(procedural, 0.018, 0.015, 0.045, lx, 0.022, lz, brassMat, 10);
    });
    if (item.shape === 'vanity') {
      // Halo mirror & tufted vanity ottoman stool
      const mirrorMat = makeMat('#D9EAE8', 0.08, 0.85);
      addCylinder(procedural, 0.28, 0.28, 0.03, 0, deskH + 0.34, -d * 0.38, brassMat, 28).rotation.x = Math.PI / 2;
      addCylinder(procedural, 0.25, 0.25, 0.036, 0, deskH + 0.34, -d * 0.37, mirrorMat, 28).rotation.x = Math.PI / 2;
      addCylinder(procedural, 0.21, 0.19, 0.07, 0, 0.035, d * 0.42, brassMat, 22);
      addCylinder(procedural, 0.2, 0.2, 0.36, 0, 0.24, d * 0.42, accentMat, 22);
      addCylinder(procedural, 0.2, 0.18, 0.08, 0, 0.43, d * 0.42, primaryMat, 22);
    } else {
      // Desk blotter mat, slim aluminum display, and articulated desk lamp
      addBox(procedural, Math.min(w * 0.48, 0.62), 0.008, d * 0.48, 0, deskH + 0.004, d * 0.08, secondaryMat);
      addBox(procedural, 0.56, 0.34, 0.02, 0, deskH + 0.24, -d * 0.22, darkMetalMat);
      addBox(procedural, 0.08, 0.12, 0.08, 0, deskH + 0.06, -d * 0.22, darkMetalMat);
      addCylinder(procedural, 0.065, 0.075, 0.02, -w * 0.34, deskH + 0.01, -d * 0.16, brassMat, 14);
      addCylinder(procedural, 0.01, 0.01, 0.28, -w * 0.34, deskH + 0.15, -d * 0.16, brassMat, 8);
      addCylinder(procedural, 0.055, 0.085, 0.09, -w * 0.31, deskH + 0.28, -d * 0.12, accentMat, 16);
    }
  } else if (item.shape === 'wardrobe' || item.shape === 'nightstand') {
    const skirtH = item.shape === 'nightstand' ? 0.12 : 0.07;
    addBeveledCushion(procedural, w, h - skirtH, d, 0, (h - skirtH) / 2 + skirtH, 0, woodMat);
    if (item.shape === 'wardrobe') {
      addBox(procedural, w * 0.94, skirtH, d * 0.92, 0, skirtH / 2, 0, darkMetalMat);
      addBeveledCushion(procedural, w * 0.46, h * 0.86, 0.028, -w * 0.24, h * 0.51, d * 0.5, primaryMat);
      addBeveledCushion(procedural, w * 0.46, h * 0.86, 0.028, w * 0.24, h * 0.51, d * 0.5, primaryMat);
      addCylinder(procedural, 0.009, 0.009, 0.34, -0.045, h * 0.52, d * 0.524, brassMat, 8);
      addCylinder(procedural, 0.009, 0.009, 0.34, 0.045, h * 0.52, d * 0.524, brassMat, 8);
    } else {
      [
        [-w * 0.38, -d * 0.36],
        [w * 0.38, -d * 0.36],
        [-w * 0.38, d * 0.36],
        [w * 0.38, d * 0.36],
      ].forEach(([lx, lz]) => addCylinder(procedural, 0.018, 0.012, skirtH, lx, skirtH / 2, lz, brassMat, 10));
      addBeveledCushion(procedural, w * 0.84, (h - skirtH) * 0.4, 0.024, 0, h * 0.72, d * 0.5, primaryMat);
      addBeveledCushion(procedural, w * 0.84, (h - skirtH) * 0.4, 0.024, 0, h * 0.44, d * 0.5, secondaryMat);
      addCylinder(procedural, 0.008, 0.008, 0.12, 0, h * 0.72, d * 0.522, brassMat, 8).rotation.z = Math.PI / 2;
      addCylinder(procedural, 0.008, 0.008, 0.12, 0, h * 0.44, d * 0.522, brassMat, 8).rotation.z = Math.PI / 2;
      addCylinder(procedural, 0.09, 0.11, 0.18, 0, h + 0.16, 0, creamMat, 16);
      addCylinder(procedural, 0.02, 0.02, 0.14, 0, h + 0.07, 0, brassMat, 10);
    }
  } else if (item.shape === 'shelf') {
    if (vtag === 'tv-console') {
      // Credenza console + wall-mounted / stand flatscreen TV
      const cabH = Math.min(0.56, h * 0.45);
      addBox(procedural, w, cabH - 0.1, d, 0, (cabH - 0.1) / 2 + 0.1, 0, woodMat);
      [-w * 0.42, w * 0.42].forEach((lx) => addCylinder(procedural, 0.02, 0.015, 0.1, lx, 0.05, 0, darkMetalMat));
      addBox(procedural, w * 0.3, cabH - 0.14, 0.02, -w * 0.32, cabH * 0.56, d * 0.5, secondaryMat);
      addBox(procedural, w * 0.3, cabH - 0.14, 0.02, w * 0.32, cabH * 0.56, d * 0.5, secondaryMat);
      // 55" OLED Screen
      const tvW = Math.min(w * 0.82, 1.32);
      const tvH = 0.74;
      addBox(procedural, tvW, tvH, 0.035, 0, cabH + 0.12 + tvH / 2, -d * 0.12, darkMetalMat);
      addBox(procedural, tvW * 0.94, tvH * 0.9, 0.04, 0, cabH + 0.12 + tvH / 2, -d * 0.1, makeMat('#1A2226', 0.18, 0.3));
      addBox(procedural, 0.14, 0.14, 0.04, 0, cabH + 0.06, -d * 0.12, darkMetalMat);
    } else {
      // Tall open bookshelf with staggered books & vessels
      addBox(procedural, w, h, 0.03, 0, h / 2, -d * 0.48, woodMat);
      addBox(procedural, 0.035, h, d, -w * 0.48, h / 2, 0, woodMat);
      addBox(procedural, 0.035, h, d, w * 0.48, h / 2, 0, woodMat);
      [0.08, 0.35, 0.64, 0.94].forEach((f) => addBox(procedural, w * 0.96, 0.035, d * 0.96, 0, h * f, 0, woodMat));
      addBox(procedural, 0.18, 0.24, d * 0.65, -w * 0.24, h * 0.35 + 0.14, 0.02, accentMat);
      addBox(procedural, 0.16, 0.22, d * 0.65, w * 0.18, h * 0.64 + 0.13, 0.02, secondaryMat);
      addCylinder(procedural, 0.07, 0.05, 0.18, -w * 0.2, h * 0.64 + 0.11, 0, creamMat, 14);
    }
  } else if (item.shape === 'kitchen') {
    const stoneMat = makeMat(secondaryHex, 0.35, 0.08);
    addBox(procedural, w, h - 0.05, d * 0.92, 0, (h - 0.05) / 2, 0, woodMat);
    addBox(procedural, w, 0.05, d, 0, h - 0.025, 0, stoneMat);
    // Steel sink basin + arched faucet + induction cooktop
    addBox(procedural, 0.64, 0.02, 0.44, -w * 0.24, h + 0.005, 0, darkMetalMat);
    addCylinder(procedural, 0.015, 0.015, 0.22, -w * 0.24, h + 0.11, -d * 0.26, brassMat, 10);
    addBox(procedural, 0.72, 0.015, 0.48, w * 0.22, h + 0.008, 0, makeMat('#16191D', 0.15, 0.35));
  } else if (item.shape === 'plant') {
    const potH = h * 0.36;
    addCylinder(procedural, w * 0.34, w * 0.25, potH, 0, potH / 2, 0, creamMat, 18);
    addCylinder(procedural, w * 0.31, w * 0.31, 0.02, 0, potH - 0.01, 0, darkMetalMat, 18);
    const leafMat = makeMat('#3F6E52', 0.62, 0.04);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const stem = new THREE.Mesh(
        new THREE.SphereGeometry(w * 0.24, 12, 10),
        leafMat,
      );
      stem.scale.set(1.2, 0.35, 0.7);
      stem.position.set(
        Math.cos(ang) * w * 0.18,
        potH + h * (0.28 + (i % 3) * 0.11),
        Math.sin(ang) * w * 0.18,
      );
      stem.rotation.set(0.35 * Math.sin(ang), -ang, 0.35 * Math.cos(ang));
      stem.castShadow = true;
      procedural.add(stem);
    }
  } else if (item.shape === 'lamp') {
    const night = options.nightFactor ?? 0.2;
    addCylinder(procedural, w * 0.35, w * 0.38, 0.03, 0, 0.015, 0, brassMat, 20);
    addCylinder(procedural, 0.018, 0.022, h * 0.82, 0, h * 0.42, 0, brassMat, 12);
    const shadeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF5DF'),
      emissive: new THREE.Color('#FFBA63'),
      emissiveIntensity: 0.4 + night * 1.4,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const shade = addCylinder(procedural, w * 0.32, w * 0.46, h * 0.24, 0, h * 0.86, 0, shadeMat, 24);
    shade.castShadow = false;

    const ptLight = new THREE.PointLight('#FFBE76', 0.25 + night * 2.6, 5.2, 1.8);
    ptLight.position.set(0, h * 0.82, 0);
    root.add(ptLight);
    lampLights.push({ light: ptLight, bulbMat: shadeMat });
  }

  // Optional external .glb model override (Phase 3 asset pipeline)
  if (item.modelUrl) {
    loadCachedGLB(item.modelUrl).then((gltfScene) => {
      if (!gltfScene) return;
      const instance = gltfScene.clone(true);
      const box = new THREE.Box3().setFromObject(instance);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.x > 0 && size.y > 0 && size.z > 0) {
        const sx = item.widthM / size.x;
        const sy = item.heightM / size.y;
        const sz = item.depthM / size.z;
        instance.scale.set(sx, sy, sz);
        const scaledBox = new THREE.Box3().setFromObject(instance);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        instance.position.set(-center.x, -scaledBox.min.y, -center.z);
        instance.traverse((node) => {
          if ((node as THREE.Mesh).isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;
          }
        });
        procedural.visible = false;
        root.add(instance);
      }
    });
  }

  // Grounding contact shadow / soft ambient occlusion underlay positioned above rug plane (0.008m) so rugs never mask AO shadows
  const contactGeo = new THREE.PlaneGeometry(w * 1.18, d * 1.18);
  const contactMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const contactPlane = new THREE.Mesh(contactGeo, contactMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.011;
  root.add(contactPlane);

  // Selection ring & Lock badge on floor plane
  if (options.selected || item.locked) {
    const ringColor = options.selected ? '#F6C945' : '#2C7A92';
    const ringGeo = new THREE.RingGeometry(
      Math.max(w, d) * 0.54,
      Math.max(w, d) * 0.59,
      36,
    );
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: options.selected ? 0.92 : 0.6,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    root.add(ring);
  }

  return { group: root, lampLights };
}
