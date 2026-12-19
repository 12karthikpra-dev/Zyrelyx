import * as THREE from 'three';
import type { DesignMovement, RoomDimensions } from '../../types/roomfit';
import { WALL_THICKNESS_M } from './Walls';

export interface CeilingHandle {
  group: THREE.Group;
  pendantLight: THREE.PointLight;
  pendantShadeMat: THREE.MeshStandardMaterial;
  coveMat: THREE.MeshStandardMaterial;
  setReveal: (reveal: number, walkthroughActive: boolean) => void;
}

/**
 * Builds the architectural room ceiling (supporting rectangles & polygonal L/Bay/T shapes),
 * warm perimeter LED cove trim, modern center pendant light, and animated roof reveal slab.
 */
export function buildCeilingGroup(
  dimensions: RoomDimensions,
  movement: DesignMovement,
): CeilingHandle {
  const { widthM: W, lengthM: L, heightM: H, polygon } = dimensions;
  const hasPoly = Boolean(polygon && polygon.length >= 3);
  const pal = movement.palette;
  const group = new THREE.Group();
  group.name = 'ceiling-and-roof';

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.surface),
    roughness: 0.88,
    transparent: true,
    opacity: 1,
    side: THREE.DoubleSide,
  });

  const roofRimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(pal.wood),
    roughness: 0.56,
    transparent: true,
    opacity: 1,
  });

  const pendantCx = W / 2;
  const pendantCz = hasPoly ? L * 0.66 : L / 2;

  if (hasPoly && polygon) {
    const cx = polygon.reduce((s, p) => s + p.x, 0) / polygon.length;
    const cy = polygon.reduce((s, p) => s + p.y, 0) / polygon.length;
    const mkPolyRoof = (pts: Array<{ x: number; y: number }>, thickness: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i].x, pts[i].y);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: thickness, bevelEnabled: false });
      geo.rotateX(Math.PI / 2);
      return geo;
    };

    const slabScaleX = (W + WALL_THICKNESS_M * 2) / Math.max(1, W);
    const slabScaleZ = (L + WALL_THICKNESS_M * 2) / Math.max(1, L);
    const slabPts = polygon.map((p) => ({
      x: cx + (p.x - cx) * slabScaleX,
      y: cy + (p.y - cy) * slabScaleZ,
    }));
    const slab = new THREE.Mesh(mkPolyRoof(slabPts, 0.09), ceilingMat);
    slab.position.set(0, H + 0.09, 0);
    slab.receiveShadow = true;
    group.add(slab);

    const rimScaleX = (W + WALL_THICKNESS_M * 2 + 0.08) / Math.max(1, W);
    const rimScaleZ = (L + WALL_THICKNESS_M * 2 + 0.08) / Math.max(1, L);
    const rimPts = polygon.map((p) => ({
      x: cx + (p.x - cx) * rimScaleX,
      y: cy + (p.y - cy) * rimScaleZ,
    }));
    const parapet = new THREE.Mesh(mkPolyRoof(rimPts, 0.06), roofRimMat);
    parapet.position.set(0, H + 0.14, 0);
    group.add(parapet);
  } else {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(W + WALL_THICKNESS_M * 2, 0.09, L + WALL_THICKNESS_M * 2),
      ceilingMat,
    );
    slab.position.set(W / 2, H + 0.045, L / 2);
    slab.receiveShadow = true;
    group.add(slab);

    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(W + WALL_THICKNESS_M * 2 + 0.08, 0.06, L + WALL_THICKNESS_M * 2 + 0.08),
      roofRimMat,
    );
    parapet.position.set(W / 2, H + 0.11, L / 2);
    group.add(parapet);
  }

  // Subtle recessed perimeter cove glow
  const coveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFF6E3'),
    emissive: new THREE.Color('#FFCA82'),
    emissiveIntensity: 0.25,
    roughness: 0.4,
    transparent: true,
    opacity: 1,
  });
  const cove = new THREE.Mesh(new THREE.BoxGeometry(W * (hasPoly ? 0.46 : 0.72), 0.025, L * (hasPoly ? 0.42 : 0.72)), coveMat);
  cove.position.set(pendantCx, H - 0.01, pendantCz);
  group.add(cove);

  // Center suspension pendant + brushed brass canopy & ring + PointLight
  const dropLen = Math.min(0.42, H * 0.16);
  const brassMat = new THREE.MeshStandardMaterial({ color: '#C8A252', metalness: 0.85, roughness: 0.26, transparent: true, opacity: 1 });
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.024, 16), brassMat);
  canopy.position.set(pendantCx, H - 0.012, pendantCz);
  group.add(canopy);

  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, dropLen, 10),
    brassMat,
  );
  rod.position.set(pendantCx, H - dropLen / 2, pendantCz);
  group.add(rod);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.032, 24), brassMat);
  collar.position.set(pendantCx, H - dropLen + 0.045, pendantCz);
  group.add(collar);

  const pendantShadeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFF8EC'),
    emissive: new THREE.Color('#FFC678'),
    emissiveIntensity: 0.35,
    roughness: 0.45,
    transparent: true,
    opacity: 1,
  });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), pendantShadeMat);
  globe.scale.set(1.25, 0.72, 1.25);
  globe.position.set(pendantCx, H - dropLen, pendantCz);
  group.add(globe);

  const pendantLight = new THREE.PointLight('#FFCF91', 0.4, 9.5, 1.5);
  pendantLight.position.set(pendantCx, H - dropLen - 0.08, pendantCz);
  group.add(pendantLight);

  const setReveal = (reveal: number, walkthroughActive: boolean) => {
    const clamped = walkthroughActive ? 0 : Math.max(0, Math.min(1, reveal));
    group.position.y = clamped * 2.4;
    const opacity = Math.max(0, 1 - clamped * 1.15);
    ceilingMat.opacity = opacity;
    roofRimMat.opacity = opacity;
    coveMat.opacity = opacity;
    brassMat.opacity = opacity;
    pendantShadeMat.opacity = opacity;
    group.visible = opacity > 0.02;
  };

  return { group, pendantLight, pendantShadeMat, coveMat, setReveal };
}
