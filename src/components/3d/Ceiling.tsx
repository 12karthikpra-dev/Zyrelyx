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
 * Builds the architectural room ceiling, warm perimeter LED cove trim,
 * modern center pendant light, and animated roof reveal slab.
 */
export function buildCeilingGroup(
  dimensions: RoomDimensions,
  movement: DesignMovement,
): CeilingHandle {
  const { widthM: W, lengthM: L, heightM: H } = dimensions;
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

  // Main ceiling slab + architectural parapet cap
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

  // Subtle recessed perimeter cove glow
  const coveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFF6E3'),
    emissive: new THREE.Color('#FFCA82'),
    emissiveIntensity: 0.25,
    roughness: 0.4,
    transparent: true,
    opacity: 1,
  });
  const cove = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.025, L * 0.72), coveMat);
  cove.position.set(W / 2, H - 0.01, L / 2);
  group.add(cove);

  // Center suspension pendant + PointLight
  const dropLen = Math.min(0.42, H * 0.16);
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, dropLen, 10),
    new THREE.MeshStandardMaterial({ color: pal.ink, metalness: 0.8, roughness: 0.25 }),
  );
  rod.position.set(W / 2, H - dropLen / 2, L / 2);
  group.add(rod);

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
  globe.position.set(W / 2, H - dropLen, L / 2);
  group.add(globe);

  const pendantLight = new THREE.PointLight('#FFCF91', 0.4, 9.5, 1.5);
  pendantLight.position.set(W / 2, H - dropLen - 0.08, L / 2);
  group.add(pendantLight);

  const setReveal = (reveal: number, walkthroughActive: boolean) => {
    const clamped = walkthroughActive ? 0 : Math.max(0, Math.min(1, reveal));
    // Lift smoothly up 2.4m and fade out in Dollhouse/Roof Reveal mode
    group.position.y = clamped * 2.4;
    const opacity = Math.max(0, 1 - clamped * 1.15);
    ceilingMat.opacity = opacity;
    roofRimMat.opacity = opacity;
    coveMat.opacity = opacity;
    pendantShadeMat.opacity = opacity;
    group.visible = opacity > 0.02;
  };

  return { group, pendantLight, pendantShadeMat, coveMat, setReveal };
}
