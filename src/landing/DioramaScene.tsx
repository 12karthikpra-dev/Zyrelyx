import React, { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '../components/HandDrawn';
import { SAMPLE_PRESETS } from '../data/presets';
import type { DesignMovement } from '../types/roomfit';
import { createRoomFitTitleGroup } from './titleGlyphs';
import {
  assertWorldPaletteColor,
  createHatchTexture,
  createInkOutlineMaterial,
  createToonRamp,
  WORLD_PALETTE,
} from './toon';

interface DioramaSceneProps {
  movement: DesignMovement;
  dollying: boolean;
  onReady?: () => void;
  onFpsFallback: () => void;
}

const PRESET = SAMPLE_PRESETS[0];

const DioramaScene: React.FC<DioramaSceneProps> = ({
  movement,
  dollying,
  onReady,
  onFpsFallback,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const movementRef = useRef(movement);
  movementRef.current = movement;
  const dollyingRef = useRef(dollying);
  dollyingRef.current = dollying;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const updateRoomColorsRef = useRef<((m: DesignMovement) => void) | null>(null);

  useEffect(() => {
    updateRoomColorsRef.current?.(movement);
  }, [movement]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let animId = 0;
    let cleanupFn: (() => void) | null = null;

    (async () => {
      const THREE = await import('three');
      if (disposed) return;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: window.innerWidth >= 768,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        onFpsFallback();
        return;
      }

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        35,
        container.clientWidth / Math.max(1, container.clientHeight),
        0.1,
        100
      );

      const ramp = createToonRamp(THREE);
      const outlineMat = createInkOutlineMaterial(
        THREE,
        2.2,
        container.clientWidth || 1280,
        container.clientHeight || 720
      );
      const cliffTex = createHatchTexture(THREE, WORLD_PALETTE.sage, 0.3);

      // Dev-time palette validation for world materials
      Object.values(WORLD_PALETTE).forEach(assertWorldPaletteColor);

      const ambient = new THREE.AmbientLight(0xffffff, 0.86);
      const dirLight = new THREE.DirectionalLight(0xffffff, 0.82);
      dirLight.position.set(4, 8, 6);
      scene.add(ambient, dirLight);

      const planetGroup = new THREE.Group();
      planetGroup.position.set(0, 0.48, 0);
      scene.add(planetGroup);

      const makeOutlined = (
        geo: InstanceType<typeof THREE.BufferGeometry<import('three').NormalBufferAttributes>>,
        mat: InstanceType<typeof THREE.Material>,
        pos: [number, number, number],
        rot: [number, number, number] = [0, 0, 0]
      ) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.rotation.set(rot[0], rot[1], rot[2]);
        const outline = new THREE.Mesh(geo, outlineMat);
        mesh.add(outline);
        return mesh;
      };

      // 1. Irregular rocky island base with flattened top so grass & lake sit cleanly above
      const rockGeo = new THREE.IcosahedronGeometry(2.1, 2);
      const rockPos = rockGeo.attributes.position;
      for (let i = 0; i < rockPos.count; i++) {
        const vx = rockPos.getX(i);
        const vy = rockPos.getY(i);
        const vz = rockPos.getZ(i);
        const n = 1 + 0.08 * Math.sin(vx * 3.1 + vz * 2.7) * Math.cos(vy * 2.5);
        const clampedY = Math.min(0.68, vy * 0.88) * n;
        rockPos.setXYZ(i, vx * n, clampedY, vz * n);
      }
      rockGeo.computeVertexNormals();
      const rockMat = new THREE.MeshToonMaterial({ map: cliffTex, gradientMap: ramp });
      planetGroup.add(makeOutlined(rockGeo, rockMat, [0, -0.22, 0]));

      // Grass cap sitting cleanly above the flattened cliff top
      const grassGeo = new THREE.CylinderGeometry(1.96, 2.08, 0.34, 16);
      const grassMat = new THREE.MeshToonMaterial({
        color: WORLD_PALETTE.leaf,
        gradientMap: ramp,
      });
      planetGroup.add(makeOutlined(grassGeo, grassMat, [0, 0.56, 0]));

      // Central lake visible between ROOM and FIT
      const lakeMat = new THREE.MeshToonMaterial({
        color: WORLD_PALETTE.seaDeep,
        gradientMap: ramp,
      });
      const lakeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 16), lakeMat);
      lakeMesh.position.set(-0.08, 0.72, 0.12);
      planetGroup.add(lakeMesh);

      // Water squiggles
      const squiggleMat = new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.white });
      const squiggles: Array<InstanceType<typeof THREE.Mesh>> = [];
      for (let i = 0; i < 3; i++) {
        const sq = new THREE.Mesh(new THREE.BoxGeometry(0.32 - i * 0.05, 0.02, 0.045), squiggleMat);
        sq.position.set(-0.28 + i * 0.22, 0.76, 0.02 + i * 0.16);
        sq.userData.baseX = sq.position.x;
        sq.userData.phase = i * 2.1;
        planetGroup.add(sq);
        squiggles.push(sq);
      }

      // 2. Brick-red tower / structure on left edge
      const brickMat = new THREE.MeshToonMaterial({ color: WORLD_PALETTE.brick, gradientMap: ramp });
      const orangeMat = new THREE.MeshToonMaterial({ color: WORLD_PALETTE.orange, gradientMap: ramp });
      const creamMat = new THREE.MeshToonMaterial({ color: WORLD_PALETTE.cream, gradientMap: ramp });
      const forestMat = new THREE.MeshToonMaterial({ color: WORLD_PALETTE.forest, gradientMap: ramp });

      planetGroup.add(makeOutlined(new THREE.BoxGeometry(0.54, 0.82, 0.54), brickMat, [-1.46, 1.02, 0.18], [0, 0.2, 0.12]));
      planetGroup.add(makeOutlined(new THREE.ConeGeometry(0.45, 0.42, 6), orangeMat, [-1.52, 1.56, 0.18], [0, 0, 0.12]));

      // Small background house with chimney smoke
      planetGroup.add(makeOutlined(new THREE.BoxGeometry(0.42, 0.36, 0.42), creamMat, [-0.58, 0.9, -1.05]));
      planetGroup.add(makeOutlined(new THREE.ConeGeometry(0.34, 0.26, 4), orangeMat, [-0.58, 1.2, -1.05], [0, Math.PI / 4, 0]));

      const smokePuffs: Array<InstanceType<typeof THREE.Mesh>> = [];
      for (let i = 0; i < 3; i++) {
        const puff = makeOutlined(new THREE.IcosahedronGeometry(0.09 + i * 0.02, 0), creamMat, [-0.48, 1.44 + i * 0.24, -1.05]);
        puff.userData.offset = i * 0.33;
        planetGroup.add(puff);
        smokePuffs.push(puff);
      }

      // Trees around the island
      const treeCoords: Array<[number, number, number, number]> = [
        [-1.18, 0.86, 0.85, 1.0],
        [-0.88, 0.84, 1.15, 0.85],
        [1.45, 0.84, -0.58, 0.92],
        [0.85, 0.86, -1.22, 1.08],
        [-1.25, 0.84, -0.65, 0.82],
      ];
      treeCoords.forEach(([tx, ty, tz, s]) => {
        planetGroup.add(
          makeOutlined(
            new THREE.ConeGeometry(0.24 * s, 0.58 * s, 7),
            forestMat,
            [tx, ty + 0.24 * s, tz]
          )
        );
      });

      // 3. Cutaway house showing furnished miniature room cleanly visible on the right
      const roomGroup = new THREE.Group();
      roomGroup.position.set(1.12, 0.84, 0.28);
      roomGroup.rotation.y = -0.45;
      planetGroup.add(roomGroup);

      const scale = 0.23;
      const rw = PRESET.dimensions.widthM * scale;
      const rl = PRESET.dimensions.lengthM * scale;
      const wh = 0.46;

      const rmFloorMat = new THREE.MeshToonMaterial({ color: movementRef.current.palette.floor, gradientMap: ramp });
      const rmWallMat = new THREE.MeshToonMaterial({ color: movementRef.current.palette.wall, gradientMap: ramp });
      const rmRugMat = new THREE.MeshToonMaterial({ color: movementRef.current.palette.rug, gradientMap: ramp });

      roomGroup.add(makeOutlined(new THREE.BoxGeometry(rw, 0.06, rl), rmFloorMat, [0, 0, 0]));
      roomGroup.add(makeOutlined(new THREE.BoxGeometry(rw, wh, 0.045), rmWallMat, [0, wh / 2, -rl / 2]));
      roomGroup.add(makeOutlined(new THREE.BoxGeometry(0.045, wh, rl), rmWallMat, [-rw / 2, wh / 2, 0]));
      roomGroup.add(new THREE.Mesh(new THREE.BoxGeometry(rw * 0.55, 0.015, rl * 0.52), rmRugMat));

      const itemMats: Array<{ mat: InstanceType<typeof THREE.MeshToonMaterial>; role: 'primary' | 'secondary' | 'wood' }> = [];
      let plantMesh: InstanceType<typeof THREE.Object3D> | null = null;

      // Framed gallery print & back window on cutaway walls
      const accentArtMat = new THREE.MeshToonMaterial({ color: movementRef.current.palette.secondary, gradientMap: ramp });
      itemMats.push({ mat: accentArtMat, role: 'secondary' });
      const wallFrameMat = new THREE.MeshToonMaterial({ color: movementRef.current.palette.wood, gradientMap: ramp });
      itemMats.push({ mat: wallFrameMat, role: 'wood' });
      roomGroup.add(makeOutlined(new THREE.BoxGeometry(0.28, 0.2, 0.018), wallFrameMat, [-0.14, 0.28, -rl / 2 + 0.025]));
      roomGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.15, 0.02), accentArtMat));
      roomGroup.children[roomGroup.children.length - 1].position.set(-0.14, 0.28, -rl / 2 + 0.028);

      const addMiniPart = (
        parent: InstanceType<typeof THREE.Group>,
        geo: InstanceType<typeof THREE.BufferGeometry<import('three').NormalBufferAttributes>>,
        mat: InstanceType<typeof THREE.Material>,
        pos: [number, number, number],
        rot: [number, number, number] = [0, 0, 0],
        outlined = true,
      ) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.rotation.set(rot[0], rot[1], rot[2]);
        if (outlined) mesh.add(new THREE.Mesh(geo, outlineMat));
        parent.add(mesh);
        return mesh;
      };

      for (const det of PRESET.detectedItems) {
        const role =
          det.catalogId === 'sofa-3'
            ? 'primary'
            : det.catalogId === 'lounge-chair' || det.catalogId === 'floor-plant'
            ? 'secondary'
            : 'wood';
        const mat = new THREE.MeshToonMaterial({ color: movementRef.current.palette[role], gradientMap: ramp });
        const woodPartMat = new THREE.MeshToonMaterial({ color: movementRef.current.palette.wood, gradientMap: ramp });
        itemMats.push({ mat, role });
        itemMats.push({ mat: woodPartMat, role: 'wood' });

        const mw = det.widthM * scale;
        const md = det.depthM * scale;
        const mh = det.heightM * scale;
        const px = (det.x - PRESET.dimensions.widthM / 2) * scale;
        const pz = (det.y - PRESET.dimensions.lengthM / 2) * scale;

        const grp = new THREE.Group();
        grp.position.set(px, 0.03, pz);
        grp.rotation.y = -(det.rotation * Math.PI) / 180;

        if (det.catalogId === 'sofa-3') {
          // Timber plinth + 4 legs + seat deck + backrest + armrests
          [[-mw * 0.42, -md * 0.34], [mw * 0.42, -md * 0.34], [-mw * 0.42, md * 0.34], [mw * 0.42, md * 0.34]].forEach(([lx, lz]) =>
            addMiniPart(grp, new THREE.CylinderGeometry(0.01, 0.008, mh * 0.16, 6), woodPartMat, [lx, mh * 0.08, lz], [0, 0, 0], false),
          );
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.94, mh * 0.12, md * 0.86), woodPartMat, [0, mh * 0.18, 0]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.84, mh * 0.28, md * 0.76), mat, [0, mh * 0.36, md * 0.04]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.94, mh * 0.56, md * 0.18), mat, [0, mh * 0.62, -md * 0.36]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.12, mh * 0.44, md * 0.84), mat, [-mw * 0.43, mh * 0.42, 0]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.12, mh * 0.44, md * 0.84), mat, [mw * 0.43, mh * 0.42, 0]);
        } else if (det.catalogId === 'lounge-chair') {
          // Sculpted mid-century accent armchair with angled backrest, slim arms & tapered legs
          const seatY = mh * 0.4;
          [[-mw * 0.36, -md * 0.34], [mw * 0.36, -md * 0.34], [-mw * 0.36, md * 0.34], [mw * 0.36, md * 0.34]].forEach(([lx, lz]) =>
            addMiniPart(grp, new THREE.CylinderGeometry(0.009, 0.006, seatY * 0.85, 6), woodPartMat, [lx, seatY * 0.42, lz], [0, 0, 0], false),
          );
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.82, mh * 0.1, md * 0.78), woodPartMat, [0, seatY, 0]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.76, mh * 0.16, md * 0.72), mat, [0, seatY + mh * 0.11, md * 0.03]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.78, mh * 0.52, md * 0.16), mat, [0, seatY + mh * 0.32, -md * 0.31], [-0.16, 0, 0]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.11, mh * 0.24, md * 0.72), woodPartMat, [-mw * 0.41, seatY + mh * 0.18, 0.01]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.11, mh * 0.24, md * 0.72), woodPartMat, [mw * 0.41, seatY + mh * 0.18, 0.01]);
        } else if (det.catalogId === 'coffee-table') {
          addMiniPart(grp, new THREE.CylinderGeometry(mw * 0.48, mw * 0.48, mh * 0.2, 16), mat, [0, mh * 0.86, 0]);
          [[-mw * 0.28, -md * 0.24], [mw * 0.28, -md * 0.24], [-mw * 0.28, md * 0.24], [mw * 0.28, md * 0.24]].forEach(([lx, lz]) =>
            addMiniPart(grp, new THREE.CylinderGeometry(0.008, 0.006, mh * 0.8, 6), woodPartMat, [lx, mh * 0.4, lz], [0, 0, 0], false),
          );
        } else if (det.catalogId === 'bookshelf') {
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.09, mh, md), mat, [-mw * 0.45, mh / 2, 0]);
          addMiniPart(grp, new THREE.BoxGeometry(mw * 0.09, mh, md), mat, [mw * 0.45, mh / 2, 0]);
          [0.08, 0.4, 0.7, 0.96].forEach((f) => addMiniPart(grp, new THREE.BoxGeometry(mw * 0.95, mh * 0.06, md * 0.94), mat, [0, mh * f, 0]));
        } else if (det.catalogId === 'floor-plant') {
          const potMat = new THREE.MeshToonMaterial({ color: WORLD_PALETTE.cream, gradientMap: ramp });
          addMiniPart(grp, new THREE.CylinderGeometry(mw * 0.36, mw * 0.26, mh * 0.36, 10), potMat, [0, mh * 0.18, 0]);
          addMiniPart(grp, new THREE.IcosahedronGeometry(mw * 0.42, 1), mat, [0, mh * 0.64, 0]);
          plantMesh = grp;
        } else {
          addMiniPart(grp, new THREE.BoxGeometry(mw, mh, md), mat, [0, mh / 2, 0]);
        }

        roomGroup.add(grp);
      }

      // 400ms smooth color crossfade targets for room interior only
      const targetColors = {
        floor: new THREE.Color(movementRef.current.palette.floor),
        wall: new THREE.Color(movementRef.current.palette.wall),
        rug: new THREE.Color(movementRef.current.palette.rug),
        primary: new THREE.Color(movementRef.current.palette.primary),
        secondary: new THREE.Color(movementRef.current.palette.secondary),
        wood: new THREE.Color(movementRef.current.palette.wood),
      };

      updateRoomColorsRef.current = (m: DesignMovement) => {
        targetColors.floor.set(m.palette.floor);
        targetColors.wall.set(m.palette.wall);
        targetColors.rug.set(m.palette.rug);
        targetColors.primary.set(m.palette.primary);
        targetColors.secondary.set(m.palette.secondary);
        targetColors.wood.set(m.palette.wood);
      };

      // 4. 3D Block Title "ROOM / FIT" standing on the planet
      const title = createRoomFitTitleGroup(THREE, ramp, outlineMat);
      title.group.position.set(0, 0.92, 2.02);
      title.group.rotation.x = -0.14;
      title.group.scale.setScalar(0.64);
      scene.add(title.group);

      // Pointer yaw +/- 4 deg with damping 0.08
      let targetYaw = 0;
      let targetPitch = 0;
      let curYaw = 0;
      let curPitch = 0;
      const onPointerMove = (e: PointerEvent) => {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        targetYaw = nx * ((4 * Math.PI) / 180);
        targetPitch = ny * ((2.5 * Math.PI) / 180);
      };
      window.addEventListener('pointermove', onPointerMove, { passive: true });

      let isHidden = document.hidden;
      let isOffscreen = false;
      const onVis = () => {
        isHidden = document.hidden;
      };
      document.addEventListener('visibilitychange', onVis);

      const obs = new IntersectionObserver(
        (entries) => {
          isOffscreen = !entries[0]?.isIntersecting;
        },
        { threshold: 0.05 }
      );
      obs.observe(container);

      const onResize = () => {
        if (!container) return;
        const w = container.clientWidth;
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        outlineMat.uniforms.uResolution.value.set(w, h);
      };
      window.addEventListener('resize', onResize);

      let frameCount = 0;
      const startTime = performance.now();
      let lastNow = startTime;
      let fpsChecked = false;
      let lastBoil = 0;
      let dollyTimeSec = 0;

      onReadyRef.current?.();

      const animate = (now: number) => {
        if (disposed) return;
        animId = requestAnimationFrame(animate);
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;
        if (isHidden || isOffscreen) return;

        if (!fpsChecked) {
          frameCount++;
          const elapsed = now - startTime;
          if (elapsed >= 2000) {
            fpsChecked = true;
            if ((frameCount / elapsed) * 1000 < 30) {
              onFpsFallback();
              return;
            }
          }
        }

        // 10 fps line boil
        if (!reduced && now - lastBoil > 100) {
          lastBoil = now;
          outlineMat.uniforms.uBoilSeed.value = (outlineMat.uniforms.uBoilSeed.value + 1.37) % 10;
        }

        // Smooth 400ms color crossfade for room interior
        const colorStep = Math.min(1, dt / 0.14);
        rmFloorMat.color.lerp(targetColors.floor, colorStep);
        rmWallMat.color.lerp(targetColors.wall, colorStep);
        rmRugMat.color.lerp(targetColors.rug, colorStep);
        for (const entry of itemMats) {
          entry.mat.color.lerp(targetColors[entry.role], colorStep);
        }

        curYaw += (targetYaw - curYaw) * 0.08;
        curPitch += (targetPitch - curPitch) * 0.08;

        if (!reduced) {
          const t = now * 0.001;
          planetGroup.rotation.y = Math.sin(t * 0.25) * 0.14 + curYaw * 0.5;

          title.letterGroups.forEach((lg) => {
            lg.position.y =
              (lg.userData.baseY as number) + Math.sin(t * 1.6 + (lg.userData.phase as number)) * 0.018;
          });

          smokePuffs.forEach((puff) => {
            const p = (t * 0.45 + (puff.userData.offset as number)) % 1;
            puff.position.y = 1.38 + p * 0.65;
            puff.scale.setScalar(0.6 + p * 0.7);
          });

          squiggles.forEach((sq) => {
            sq.position.x =
              (sq.userData.baseX as number) + Math.sin(t * 0.9 + (sq.userData.phase as number)) * 0.08;
          });

          if (plantMesh) {
            plantMesh.rotation.z = Math.sin(t * 2.1) * 0.04;
          }
        }

        // BEGIN transition: 800ms (t=100..900ms) dolly + 12deg roll, planet left/85%, letters right/140%
        if (dollyingRef.current) {
          dollyTimeSec = Math.min(0.8, dollyTimeSec + dt);
          const p = dollyTimeSec / 0.8;
          const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          planetGroup.position.x = -2.1 * ease;
          planetGroup.scale.setScalar(1 - 0.15 * ease);
          title.group.position.x = 2.5 * ease;
          title.group.scale.setScalar(0.64 * (1 + 0.4 * ease));
          camera.position.set(curYaw * 2.5, 2.75 - 0.55 * ease + curPitch * 1.5, 9.6 - 2.6 * ease);
          camera.lookAt(0, 0.22, 0);
          camera.rotateZ(0.21 * ease);
        } else {
          dollyTimeSec = 0;
          planetGroup.position.x = 0;
          planetGroup.scale.setScalar(1);
          title.group.position.x = 0;
          title.group.scale.setScalar(0.64);
          camera.position.set(curYaw * 3.5, 2.75 + curPitch * 1.5, 9.6);
          camera.lookAt(0, 0.12, 0);
        }

        renderer.render(scene, camera);
      };

      animId = requestAnimationFrame(animate);

      cleanupFn = () => {
        cancelAnimationFrame(animId);
        window.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('resize', onResize);
        obs.disconnect();

        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        });
        [rockMat, grassMat, lakeMat, squiggleMat, brickMat, orangeMat, creamMat, forestMat, rmFloorMat, rmWallMat, rmRugMat, outlineMat, ramp, cliffTex].forEach((d) => d.dispose());
        itemMats.forEach((m) => m.mat.dispose());
        title.disposables.forEach((d) => d.dispose());
        renderer.dispose();
      };
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      cleanupFn?.();
    };
  }, [onFpsFallback, reduced]);

  return <div ref={containerRef} className="w-full h-full" />;
};

export default DioramaScene;
