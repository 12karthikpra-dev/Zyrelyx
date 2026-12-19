import * as THREE from 'three';
import type { PlacedFurnitureItem, RoomDimensions, RoomOpening } from '../../types/roomfit';
import { getBoundingBox } from '../../utils/scoring';

export const EYE_HEIGHT_M = 1.65;
export const WALK_SPEED_MPS = 2.4;
const PERSON_RADIUS_M = 0.26;

export interface WalkthroughState {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector2;
  yaw: number;
  pitch: number;
  displayYaw: number;
  displayPitch: number;
  walkPhase: number;
  keys: { forward: boolean; back: boolean; left: boolean; right: boolean };
  dragLook: { dragging: boolean; lastX: number; lastY: number };
}

export function createWalkthroughState(
  dimensions: RoomDimensions,
  openings: RoomOpening[],
): WalkthroughState {
  const door = openings.find((o) => o.kind === 'door');
  const cx = dimensions.widthM / 2;
  const cz = dimensions.lengthM / 2;

  let startX = cx;
  let startZ = dimensions.lengthM - 0.55;
  if (door) {
    if (door.wall === 'bottom') {
      startX = door.offsetM + door.widthM / 2;
      startZ = dimensions.lengthM - 0.45;
    } else if (door.wall === 'top') {
      startX = door.offsetM + door.widthM / 2;
      startZ = 0.45;
    } else if (door.wall === 'left') {
      startX = 0.45;
      startZ = door.offsetM + door.widthM / 2;
    } else {
      startX = dimensions.widthM - 0.45;
      startZ = door.offsetM + door.widthM / 2;
    }
  }

  const initialYaw = Math.atan2(cx - startX, cz - startZ);
  return {
    active: false,
    position: new THREE.Vector3(startX, EYE_HEIGHT_M, startZ),
    velocity: new THREE.Vector2(0, 0),
    yaw: initialYaw,
    pitch: -0.04,
    displayYaw: initialYaw,
    displayPitch: -0.04,
    walkPhase: 0,
    keys: { forward: false, back: false, left: false, right: false },
    dragLook: { dragging: false, lastX: 0, lastY: 0 },
  };
}

/**
 * Steps the eye-level walkthrough camera with smooth look/velocity damping, natural walking bob,
 * and strict collision handling against walls, doorways, and furniture bounding boxes.
 */
export function stepWalkthrough(
  state: WalkthroughState,
  camera: THREE.PerspectiveCamera,
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  items: PlacedFurnitureItem[],
  dtSec: number,
  worldBounds?: { minX: number; maxX: number; minZ: number; maxZ: number },
): void {
  if (!state.active) return;

  const lookAlpha = Math.min(1, dtSec * 14);
  state.displayYaw += (state.yaw - state.displayYaw) * lookAlpha;
  state.displayPitch += (state.pitch - state.displayPitch) * lookAlpha;

  const moveForward = (state.keys.forward ? 1 : 0) - (state.keys.back ? 1 : 0);
  const moveStrafe = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);

  let targetVx = 0;
  let targetVz = 0;
  if (moveForward !== 0 || moveStrafe !== 0) {
    const dirX = Math.sin(state.displayYaw);
    const dirZ = Math.cos(state.displayYaw);
    const rightX = -dirZ;
    const rightZ = dirX;
    const rawVx = dirX * moveForward + rightX * moveStrafe;
    const rawVz = dirZ * moveForward + rightZ * moveStrafe;
    const mag = Math.hypot(rawVx, rawVz) || 1;
    targetVx = (rawVx / mag) * WALK_SPEED_MPS;
    targetVz = (rawVz / mag) * WALK_SPEED_MPS;
  }

  const moveAlpha = Math.min(1, dtSec * 10);
  state.velocity.x += (targetVx - state.velocity.x) * moveAlpha;
  state.velocity.y += (targetVz - state.velocity.y) * moveAlpha;

  const speed = state.velocity.length();
  if (speed > 0.02) {
    state.walkPhase += dtSec * 7.2 * Math.min(1, speed / WALK_SPEED_MPS);
    let nx = state.position.x + state.velocity.x * dtSec;
    let nz = state.position.z + state.velocity.y * dtSec;

    const minX = worldBounds?.minX ?? PERSON_RADIUS_M;
    const maxX = worldBounds?.maxX ?? dimensions.widthM - PERSON_RADIUS_M;
    const minZ = worldBounds?.minZ ?? PERSON_RADIUS_M;
    const maxZ = worldBounds?.maxZ ?? dimensions.lengthM - PERSON_RADIUS_M;

    const insideDoorSpan = (wall: RoomOpening['wall'], coord: number) =>
      openings.some((o) => o.kind === 'door' && o.wall === wall && coord >= o.offsetM + 0.15 && coord <= o.offsetM + o.widthM - 0.15);

    if (!worldBounds) {
      if (nx < minX && !insideDoorSpan('left', nz)) nx = minX;
      if (nx > maxX && !insideDoorSpan('right', nz)) nx = maxX;
      if (nz < minZ && !insideDoorSpan('top', nx)) nz = minZ;
      if (nz > maxZ && !insideDoorSpan('bottom', nx)) nz = maxZ;
      nx = Math.max(-0.45, Math.min(dimensions.widthM + 0.45, nx));
      nz = Math.max(-0.45, Math.min(dimensions.lengthM + 0.45, nz));
    } else {
      nx = Math.max(minX, Math.min(maxX, nx));
      nz = Math.max(minZ, Math.min(maxZ, nz));
    }

    for (const it of items) {
      if (it.heightM < 0.25) continue;
      const box = getBoundingBox(it);
      const pad = PERSON_RADIUS_M * 0.72;
      if (nx > box.minX - pad && nx < box.maxX + pad && nz > box.minY - pad && nz < box.maxY + pad) {
        const dLeft = Math.abs(nx - (box.minX - pad));
        const dRight = Math.abs(box.maxX + pad - nx);
        const dTop = Math.abs(nz - (box.minY - pad));
        const dBot = Math.abs(box.maxY + pad - nz);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) nx = box.minX - pad;
        else if (m === dRight) nx = box.maxX + pad;
        else if (m === dTop) nz = box.minY - pad;
        else nz = box.maxY + pad;
      }
    }

    state.position.set(nx, EYE_HEIGHT_M + Math.sin(state.walkPhase) * 0.012, nz);
  } else {
    state.position.y += (EYE_HEIGHT_M - state.position.y) * Math.min(1, dtSec * 8);
  }

  camera.position.copy(state.position);
  const lookTarget = new THREE.Vector3(
    state.position.x + Math.sin(state.displayYaw) * Math.cos(state.displayPitch) * 2.0,
    state.position.y + Math.sin(state.displayPitch) * 2.0,
    state.position.z + Math.cos(state.displayYaw) * Math.cos(state.displayPitch) * 2.0,
  );
  camera.lookAt(lookTarget);
}
