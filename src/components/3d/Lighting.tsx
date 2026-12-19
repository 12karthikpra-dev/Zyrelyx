import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { DesignMovement, RoomDimensions, RoomOpening } from '../../types/roomfit';
import type { CeilingHandle } from './Ceiling';
import type { BuiltFurnitureResult } from './FurnitureModel';

export interface LightingPreset {
  hour: number;
  label: string;
  sunColor: string;
  skyHex: string;
  hemiSky: string;
  hemiGround: string;
  sunIntensity: number;
  hemiIntensity: number;
  exposure: number;
  azimuthDeg: number;
  elevationDeg: number;
  nightFactor: number;
}

export const DAY_NIGHT_PRESETS: LightingPreset[] = [
  {
    hour: 6,
    label: '6 AM Sunrise',
    sunColor: '#FFB37B',
    skyHex: '#E9D6CA',
    hemiSky: '#FFDCC2',
    hemiGround: '#5A4A3F',
    sunIntensity: 1.55,
    hemiIntensity: 0.58,
    exposure: 1.0,
    azimuthDeg: -70,
    elevationDeg: 18,
    nightFactor: 0.35,
  },
  {
    hour: 10,
    label: '10 AM Daylight',
    sunColor: '#FFF5E4',
    skyHex: '#D7E7E6',
    hemiSky: '#EFF8FF',
    hemiGround: '#7B6F5F',
    sunIntensity: 2.35,
    hemiIntensity: 0.78,
    exposure: 1.08,
    azimuthDeg: -35,
    elevationDeg: 46,
    nightFactor: 0.05,
  },
  {
    hour: 13,
    label: '1 PM Noon',
    sunColor: '#FFFDF8',
    skyHex: '#CFE3E4',
    hemiSky: '#FFFFFF',
    hemiGround: '#877B69',
    sunIntensity: 2.65,
    hemiIntensity: 0.88,
    exposure: 1.12,
    azimuthDeg: 10,
    elevationDeg: 66,
    nightFactor: 0.0,
  },
  {
    hour: 17,
    label: '5 PM Golden Hour',
    sunColor: '#FFAC5E',
    skyHex: '#E4CDB8',
    hemiSky: '#FFD7AE',
    hemiGround: '#5B4636',
    sunIntensity: 2.0,
    hemiIntensity: 0.62,
    exposure: 1.04,
    azimuthDeg: 58,
    elevationDeg: 22,
    nightFactor: 0.38,
  },
  {
    hour: 19,
    label: '7 PM Sunset',
    sunColor: '#D97C63',
    skyHex: '#505E73',
    hemiSky: '#7C85A8',
    hemiGround: '#322923',
    sunIntensity: 0.65,
    hemiIntensity: 0.38,
    exposure: 0.96,
    azimuthDeg: 85,
    elevationDeg: 9,
    nightFactor: 0.76,
  },
  {
    hour: 22,
    label: '10 PM Night',
    sunColor: '#7A92C8',
    skyHex: '#18222B',
    hemiSky: '#2E3D59',
    hemiGround: '#1D1814',
    sunIntensity: 0.25,
    hemiIntensity: 0.26,
    exposure: 0.95,
    azimuthDeg: 120,
    elevationDeg: 32,
    nightFactor: 1.0,
  },
];

export interface LightingRig {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  envPMREM: THREE.PMREMGenerator;
  envTarget: THREE.WebGLRenderTarget;
  dispose: () => void;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function interpolateLightingPreset(hour: number): LightingPreset {
  const h = Math.max(6, Math.min(22, hour));
  let lower = DAY_NIGHT_PRESETS[0];
  let upper = DAY_NIGHT_PRESETS[DAY_NIGHT_PRESETS.length - 1];
  for (let i = 0; i < DAY_NIGHT_PRESETS.length - 1; i++) {
    if (h >= DAY_NIGHT_PRESETS[i].hour && h <= DAY_NIGHT_PRESETS[i + 1].hour) {
      lower = DAY_NIGHT_PRESETS[i];
      upper = DAY_NIGHT_PRESETS[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, upper.hour - lower.hour);
  const t = Math.max(0, Math.min(1, (h - lower.hour) / span));

  const sunC = new THREE.Color(lower.sunColor).lerp(new THREE.Color(upper.sunColor), t);
  const skyC = new THREE.Color(lower.skyHex).lerp(new THREE.Color(upper.skyHex), t);
  const hSkyC = new THREE.Color(lower.hemiSky).lerp(new THREE.Color(upper.hemiSky), t);
  const hGndC = new THREE.Color(lower.hemiGround).lerp(new THREE.Color(upper.hemiGround), t);

  return {
    hour: h,
    label: t < 0.5 ? lower.label : upper.label,
    sunColor: `#${sunC.getHexString()}`,
    skyHex: `#${skyC.getHexString()}`,
    hemiSky: `#${hSkyC.getHexString()}`,
    hemiGround: `#${hGndC.getHexString()}`,
    sunIntensity: lerpNum(lower.sunIntensity, upper.sunIntensity, t),
    hemiIntensity: lerpNum(lower.hemiIntensity, upper.hemiIntensity, t),
    exposure: lerpNum(lower.exposure, upper.exposure, t),
    azimuthDeg: lerpNum(lower.azimuthDeg, upper.azimuthDeg, t),
    elevationDeg: lerpNum(lower.elevationDeg, upper.elevationDeg, t),
    nightFactor: lerpNum(lower.nightFactor, upper.nightFactor, t),
  };
}

/**
 * Sets up PMREM RoomEnvironment reflections, crisp PCF soft shadow sunlight,
 * and hemisphere bounce fill for the room scene.
 */
export function createLightingRig(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  dimensions: RoomDimensions,
): LightingRig {
  const envPMREM = new THREE.PMREMGenerator(renderer);
  const envTarget = envPMREM.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.55;

  const hemi = new THREE.HemisphereLight('#EFF8FF', '#7B6F5F', 0.78);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#FFF5E4', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = Math.max(dimensions.widthM, dimensions.lengthM) * 0.95;
  sun.shadow.camera.left = -reach;
  sun.shadow.camera.right = reach;
  sun.shadow.camera.top = reach;
  sun.shadow.camera.bottom = -reach;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 32;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.016;
  sun.shadow.radius = 2.6;
  sun.target.position.set(dimensions.widthM / 2, 0.3, dimensions.lengthM / 2);
  scene.add(sun, sun.target);

  return {
    sun,
    hemi,
    envPMREM,
    envTarget,
    dispose: () => {
      envTarget.dispose();
      envPMREM.dispose();
    },
  };
}

/**
 * Applies interpolated Day-to-Night lighting across sky backdrop, sun shadows,
 * environment intensity, ceiling pendant lights, and practical floor lamps.
 */
export function applyTimeOfDay(
  rig: LightingRig,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  dimensions: RoomDimensions,
  openings: RoomOpening[],
  hour: number,
  ceiling?: CeilingHandle | null,
  lampLights: BuiltFurnitureResult['lampLights'] = [],
  movement?: DesignMovement,
): LightingPreset {
  const preset = interpolateLightingPreset(hour);
  const cx = dimensions.widthM / 2;
  const cz = dimensions.lengthM / 2;

  // Align baseline sun azimuth near primary window side for realistic beams through glass
  const primaryWin = openings.find((o) => o.kind === 'window');
  const winOffsetDeg =
    primaryWin?.wall === 'top'
      ? 180
      : primaryWin?.wall === 'left'
      ? -90
      : primaryWin?.wall === 'right'
      ? 90
      : 0;

  const az = THREE.MathUtils.degToRad(preset.azimuthDeg + winOffsetDeg);
  const el = THREE.MathUtils.degToRad(preset.elevationDeg);
  const radius = Math.max(8, Math.max(dimensions.widthM, dimensions.lengthM) * 2.1);

  rig.sun.position.set(
    cx + Math.sin(az) * Math.cos(el) * radius,
    Math.max(1.2, Math.sin(el) * radius),
    cz + Math.cos(az) * Math.cos(el) * radius,
  );
  rig.sun.target.position.set(cx, 0.35, cz);
  rig.sun.color.set(preset.sunColor);
  rig.sun.intensity = preset.sunIntensity;

  const hemiColor = new THREE.Color(preset.hemiSky);
  if (movement?.aesthetics?.lighting?.ambientTint) {
    hemiColor.lerp(new THREE.Color(movement.aesthetics.lighting.ambientTint), 0.28);
  }
  rig.hemi.color.copy(hemiColor);
  rig.hemi.groundColor.set(preset.hemiGround);
  rig.hemi.intensity = preset.hemiIntensity * (movement?.aesthetics?.lighting?.intensity ? 0.85 + movement.aesthetics.lighting.intensity * 0.22 : 1);

  scene.background = new THREE.Color(preset.skyHex);
  scene.environmentIntensity = lerpNum(0.68, 0.22, preset.nightFactor);
  renderer.toneMappingExposure = preset.exposure;

  // Ramps warm practical room lights on smoothly from afternoon through 10 PM night
  const lampPower = Math.pow(preset.nightFactor, 0.85);
  if (ceiling) {
    ceiling.pendantLight.intensity = 0.25 + lampPower * 2.4;
    if (movement?.aesthetics?.lighting?.ambientTint) {
      ceiling.pendantLight.color.set('#FFCF91').lerp(new THREE.Color(movement.aesthetics.lighting.ambientTint), 0.3);
    }
    ceiling.pendantShadeMat.emissiveIntensity = 0.25 + lampPower * 1.35;
    ceiling.coveMat.emissiveIntensity = 0.15 + lampPower * 1.1;
  }
  for (const lamp of lampLights) {
    lamp.light.intensity = 0.2 + lampPower * 2.8;
    lamp.bulbMat.emissiveIntensity = 0.35 + lampPower * 1.65;
  }

  return preset;
}
