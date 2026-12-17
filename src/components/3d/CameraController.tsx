import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import gsap from 'gsap';
import type { PlacedFurnitureItem, RoomDimensions, RoomOpening } from '../../types/roomfit';

export type CameraPresetName = 'overview' | 'top' | 'entry' | 'focus' | 'walkthrough';

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  savePreviousView: () => void;
  restorePreviousView: () => void;
  goToPreset: (
    preset: Exclude<CameraPresetName, 'walkthrough'>,
    dimensions: RoomDimensions,
    openings: RoomOpening[],
    focusItem?: PlacedFurnitureItem | null,
    durationSec?: number,
  ) => void;
  dispose: () => void;
}

/**
 * Creates an OrbitControls rig with GSAP-animated transitions between overhead
 * overview, top plan, doorway threshold entry, and focused furniture close-up.
 */
export function createCameraRig(
  domElement: HTMLElement,
  dimensions: RoomDimensions,
  reducedMotion = false,
): CameraRig {
  const aspect = domElement.clientWidth / Math.max(1, domElement.clientHeight);
  const camera = new THREE.PerspectiveCamera(46, aspect, 0.08, 120);

  const cx = dimensions.widthM / 2;
  const cz = dimensions.lengthM / 2;
  const span = Math.max(dimensions.widthM, dimensions.lengthM);

  camera.position.set(cx + span * 0.92, span * 0.85 + 1.1, cz + span * 0.95);

  const controls = new OrbitControls(camera, domElement);
  controls.target.set(cx, 0.45, cz);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.4;
  controls.maxDistance = Math.max(18, span * 4.5);
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.update();

  let savedPos: THREE.Vector3 | null = null;
  let savedTarget: THREE.Vector3 | null = null;

  const animateTo = (px: number, py: number, pz: number, tx: number, ty: number, tz: number, sec: number) => {
    const dur = reducedMotion ? 0 : sec;
    if (dur <= 0) {
      camera.position.set(px, py, pz);
      controls.target.set(tx, ty, tz);
      controls.update();
      return;
    }
    gsap.killTweensOf(camera.position);
    gsap.killTweensOf(controls.target);
    gsap.to(camera.position, { x: px, y: py, z: pz, duration: dur, ease: 'power2.inOut' });
    gsap.to(controls.target, {
      x: tx,
      y: ty,
      z: tz,
      duration: dur,
      ease: 'power2.inOut',
      onUpdate: () => controls.update(),
    });
  };

  const savePreviousView = () => {
    savedPos = camera.position.clone();
    savedTarget = controls.target.clone();
  };

  const restorePreviousView = () => {
    if (savedPos && savedTarget) {
      animateTo(savedPos.x, savedPos.y, savedPos.z, savedTarget.x, savedTarget.y, savedTarget.z, 0.75);
    } else {
      animateTo(cx + span * 0.92, span * 0.85 + 1.1, cz + span * 0.95, cx, 0.45, cz, 0.75);
    }
  };

  const goToPreset: CameraRig['goToPreset'] = (preset, dims, openings, focusItem, durationSec = 0.8) => {
    const rx = dims.widthM / 2;
    const rz = dims.lengthM / 2;
    const rSpan = Math.max(dims.widthM, dims.lengthM);

    if (preset === 'top') {
      animateTo(rx, rSpan * 1.38 + 1.2, rz + 0.08, rx, 0.2, rz, durationSec);
      return;
    }
    if (preset === 'entry') {
      const door = openings.find((o) => o.kind === 'door');
      const dx =
        door?.wall === 'left'
          ? 0.65
          : door?.wall === 'right'
          ? dims.widthM - 0.65
          : door
          ? door.offsetM + door.widthM / 2
          : rx;
      const dz =
        door?.wall === 'top'
          ? 0.65
          : door?.wall === 'bottom'
          ? dims.lengthM - 0.65
          : door
          ? door.offsetM + door.widthM / 2
          : dims.lengthM - 0.65;
      animateTo(dx, 1.65, dz, rx, 0.75, rz, durationSec);
      return;
    }
    if (preset === 'focus' && focusItem) {
      savePreviousView();
      const rad = -THREE.MathUtils.degToRad(focusItem.rotation);
      const forwardX = Math.sin(rad);
      const forwardZ = Math.cos(rad);
      const dist = Math.max(focusItem.widthM, focusItem.depthM) * 1.35 + 1.1;
      animateTo(
        focusItem.x + forwardX * dist + 0.45,
        Math.max(1.25, focusItem.heightM + 0.85),
        focusItem.y + forwardZ * dist + 0.45,
        focusItem.x,
        Math.max(0.35, focusItem.heightM * 0.45),
        focusItem.y,
        durationSec,
      );
      return;
    }
    animateTo(rx + rSpan * 0.92, rSpan * 0.85 + 1.1, rz + rSpan * 0.95, rx, 0.45, rz, durationSec);
  };

  return {
    camera,
    controls,
    savePreviousView,
    restorePreviousView,
    goToPreset,
    dispose: () => {
      gsap.killTweensOf(camera.position);
      gsap.killTweensOf(controls.target);
      controls.dispose();
    },
  };
}
