import type * as THREE from 'three';

export const WORLD_PALETTE = {
  sea: '#6DCABB',
  seaLight: '#B1DFCB',
  seaDeep: '#4F8F8B',
  cream: '#EBF2E2',
  sage: '#A0A898',
  forest: '#366347',
  leaf: '#62A886',
  sun: '#EDD35D',
  sunEdge: '#C99A3A',
  brick: '#C0483B',
  orange: '#E8895A',
  ink: '#1F2420',
  white: '#FFFFFF',
} as const;

const WORLD_HEX_SET = new Set<string>(
  Object.values(WORLD_PALETTE).map((c) => c.toUpperCase())
);

export function assertWorldPaletteColor(hex: string): void {
  if (import.meta.env.DEV && !WORLD_HEX_SET.has(hex.toUpperCase())) {
    throw new Error(`[toon.ts] Material colour "${hex}" is not in the Section 2 palette.`);
  }
}

export function createToonRamp(three: typeof THREE): THREE.DataTexture {
  const gradData = new Uint8Array([115, 190, 255]);
  const tex = new three.DataTexture(gradData, 3, 1, three.RedFormat);
  tex.minFilter = three.NearestFilter;
  tex.magFilter = three.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createHatchTexture(
  three: typeof THREE,
  baseHex: string,
  hatchAlpha = 0.28
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Sparse diagonal ink hatching in shadow/cliff areas
  ctx.strokeStyle = `rgba(31, 36, 32, ${hatchAlpha})`;
  ctx.lineWidth = 2;
  for (let i = -256; i < 512; i += 18) {
    if ((Math.abs(i) / 18) % 3 === 0) continue;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 256);
    ctx.stroke();
  }

  const tex = new three.CanvasTexture(canvas);
  tex.wrapS = three.RepeatWrapping;
  tex.wrapT = three.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createInkOutlineMaterial(
  three: typeof THREE,
  lineWidthPx = 2.2,
  width = 1920,
  height = 1000
): THREE.ShaderMaterial {
  return new three.ShaderMaterial({
    side: three.BackSide,
    uniforms: {
      uInkColor: { value: new three.Color(WORLD_PALETTE.ink) },
      uLineWidthPx: { value: lineWidthPx },
      uResolution: { value: new three.Vector2(width, height) },
      uBoilSeed: { value: 1.0 },
    },
    vertexShader: `
      uniform float uLineWidthPx;
      uniform vec2 uResolution;
      uniform float uBoilSeed;
      void main() {
        // Blend face normal with radial direction so hard box corners stay sealed
        vec3 pushDir = normalize(mix(normal, normalize(position + vec3(0.0001)), 0.35));
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 viewDir = normalize(normalMatrix * pushDir);
        vec2 clipNormal = (projectionMatrix * vec4(viewDir, 0.0)).xy;
        float len = length(clipNormal);
        vec2 dir2D = len > 0.0001 ? clipNormal / len : vec2(0.0);

        // Modulate width +/- 35% by noise, re-seeded at 10fps
        float n = sin(position.x * 13.7 + position.y * 11.3 + position.z * 9.1 + uBoilSeed * 6.2831);
        float px = uLineWidthPx * (1.0 + 0.35 * n);
        clipPos.xy += dir2D * (px * 2.0 / uResolution) * clipPos.w;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uInkColor;
      void main() {
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `,
  });
}
