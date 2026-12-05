import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { MovementPalette, PlacedFurnitureItem, RoomDimensions, RoomOpening } from '../types/roomfit';

interface ThreeRoomEditorProps {
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  items: PlacedFurnitureItem[];
  selectedId: string | null;
  palette?: MovementPalette;
  onSelect: (id: string | null) => void;
  onItemsChange: (items: PlacedFurnitureItem[], recordHistory?: boolean) => void;
  onCommitHistory: (previousItems: PlacedFurnitureItem[]) => void;
}

const DEFAULT_PALETTE = DESIGN_MOVEMENTS[12].palette;

function buildFurnitureMesh(item: PlacedFurnitureItem, palette: MovementPalette, isSelected: boolean): THREE.Group {
  const group = new THREE.Group();
  group.userData = { itemId: item.id };

  const w = Math.max(0.35, item.widthCm / 100);
  const d = Math.max(0.35, item.depthCm / 100);
  const variant = item.variant || 'chair';

  const makeMat = (hex: string, roughness = 0.72) =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness,
      metalness: 0.06,
      emissive: isSelected ? new THREE.Color('#0EA5E9') : new THREE.Color('#000000'),
      emissiveIntensity: isSelected ? 0.14 : 0,
    });

  const addBox = (
    bw: number,
    bh: number,
    bd: number,
    x: number,
    y: number,
    z: number,
    color: string
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), makeMat(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { itemId: item.id };
    group.add(mesh);
  };

  if (variant === 'sofa') {
    addBox(w - 0.06, 0.08, d - 0.06, 0, 0.04, 0, palette.woodFill);
    const armW = Math.max(0.14, w * 0.09);
    const backD = Math.max(0.18, d * 0.24);
    const seatD = d - backD;
    const seatW = w - armW * 2;
    const cw = seatW / 3 - 0.02;
    for (let i = -1; i <= 1; i++) {
      addBox(cw, 0.24, seatD, i * (seatW / 3), 0.2, backD * 0.5, palette.sofaFill);
    }
    addBox(w, 0.68, backD, 0, 0.42, -d / 2 + backD / 2, palette.sofaBack);
    addBox(armW, 0.44, d * 0.92, -w / 2 + armW / 2, 0.3, backD * 0.04, palette.sofaBack);
    addBox(armW, 0.44, d * 0.92, w / 2 - armW / 2, 0.3, backD * 0.04, palette.sofaBack);
    addBox(0.28, 0.22, 0.14, -w * 0.28, 0.43, -d * 0.14, palette.cushionAccent);
    addBox(0.28, 0.22, 0.14, w * 0.28, 0.43, -d * 0.14, palette.accentFill);
  } else if (variant === 'chair') {
    const armW = Math.max(0.08, w * 0.12);
    const backD = Math.max(0.14, d * 0.24);
    addBox(w - 0.06, 0.08, d - 0.06, 0, 0.04, 0, palette.woodFill);
    addBox(w - armW * 1.4, 0.22, d - backD * 0.8, 0, 0.2, backD * 0.3, palette.accentFill);
    addBox(w, 0.66, backD, 0, 0.41, -d / 2 + backD / 2, palette.accentStroke);
    addBox(armW, 0.42, d * 0.85, -w / 2 + armW / 2, 0.29, 0.04, palette.woodFill);
    addBox(armW, 0.42, d * 0.85, w / 2 - armW / 2, 0.29, 0.04, palette.woodFill);
    addBox(0.24, 0.18, 0.12, 0, 0.39, -d * 0.1, palette.cushionAccent);
  } else if (variant === 'table' || variant === 'desk') {
    const topH = variant === 'desk' ? 0.74 : 0.42;
    const lx = w * 0.38;
    const lz = d * 0.36;
    [
      [-lx, -lz],
      [lx, -lz],
      [lx, lz],
      [-lx, lz],
    ].forEach(([px, pz]) => addBox(0.06, topH, 0.06, px, topH / 2, pz, palette.woodStroke));
    addBox(w, 0.05, d, 0, topH + 0.025, 0, palette.woodFill);
    addBox(Math.min(0.32, w * 0.3), 0.03, Math.min(0.24, d * 0.36), -w * 0.14, topH + 0.065, 0, palette.sofaFill);
    addBox(0.11, 0.18, 0.11, w * 0.18, topH + 0.14, -0.02, palette.cushionAccent);
  } else if (variant === 'bed') {
    addBox(w, 0.18, d, 0, 0.09, 0, palette.woodFill);
    addBox(w - 0.08, 0.2, d - 0.1, 0, 0.28, 0.03, '#FAF7F2');
    addBox(w - 0.06, 0.07, d * 0.62, 0, 0.4, d * 0.16, palette.cushionAccent);
    addBox(w, 0.92, 0.12, 0, 0.46, -d / 2 + 0.06, palette.sofaBack);
    addBox(w * 0.34, 0.1, 0.32, -w * 0.22, 0.43, -d * 0.32, '#FFFFFF');
    addBox(w * 0.34, 0.1, 0.32, w * 0.22, 0.43, -d * 0.32, '#FFFFFF');
  } else if (variant === 'shelf') {
    const sh = item.name.toLowerCase().includes('wardrobe') ? 1.85 : 1.25;
    addBox(w, sh, d, 0, sh / 2, 0, palette.shelfFill);
    addBox(w + 0.04, 0.05, d + 0.04, 0, sh + 0.025, 0, palette.woodFill);
    addBox(0.16, 0.22, 0.14, -w * 0.2, sh + 0.16, 0, palette.cushionAccent);
    addBox(0.14, 0.28, 0.14, w * 0.22, sh + 0.19, 0, palette.accentFill);
  } else if (variant === 'plant') {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.34, 16),
      makeMat('#B66E4C')
    );
    pot.position.set(0, 0.17, 0);
    pot.castShadow = true;
    pot.userData = { itemId: item.id };
    group.add(pot);

    [
      [0, 0.58, 0, 0.24, '#4A7A58'],
      [-0.12, 0.5, 0.08, 0.18, '#689A74'],
      [0.12, 0.52, -0.06, 0.17, '#7FB38A'],
    ].forEach(([lx, ly, lz, rad, col]) => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(Number(rad), 14, 12), makeMat(String(col), 0.85));
      leaf.position.set(Number(lx), Number(ly), Number(lz));
      leaf.castShadow = true;
      leaf.userData = { itemId: item.id };
      group.add(leaf);
    });
  } else if (variant === 'lamp') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 16), makeMat(palette.woodStroke));
    base.position.set(0, 0.02, 0);
    base.userData = { itemId: item.id };
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 10), makeMat(palette.woodStroke));
    stem.position.set(0, 0.72, 0);
    stem.userData = { itemId: item.id };
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.28, 16),
      new THREE.MeshStandardMaterial({
        color: '#FAF2DC',
        emissive: '#FFE8A3',
        emissiveIntensity: 0.45,
        roughness: 0.5,
      })
    );
    shade.position.set(0, 1.45, 0);
    shade.userData = { itemId: item.id };
    group.add(base, stem, shade);
  }

  if (isSelected) {
    const ringGeo = new THREE.RingGeometry(Math.max(w, d) * 0.56, Math.max(w, d) * 0.62, 36);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#0284C7', side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.015;
    group.add(ring);
  }

  return group;
}

export const ThreeRoomEditor: React.FC<ThreeRoomEditorProps> = ({
  dimensions,
  openings,
  items,
  selectedId,
  palette = DEFAULT_PALETTE,
  onSelect,
  onItemsChange,
  onCommitHistory,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const roomGroupRef = useRef<THREE.Group | null>(null);
  const furnitureGroupRef = useRef<THREE.Group | null>(null);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const dimsRef = useRef(dimensions);
  dimsRef.current = dimensions;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onItemsChangeRef = useRef(onItemsChange);
  onItemsChangeRef.current = onItemsChange;
  const onCommitRef = useRef(onCommitHistory);
  onCommitRef.current = onCommitHistory;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#E8F3FE');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(4.8, 4.6, 5.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 2.6;
    controls.maxDistance = 14;
    controls.target.set(0, 0.5, 0);

    const hemi = new THREE.HemisphereLight('#FFFDF9', '#D5CEC3', 0.9);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#FFF7E8', 1.15);
    dirLight.position.set(-4.5, 6.5, 3.2);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    scene.add(dirLight);

    const roomGroup = new THREE.Group();
    const furnitureGroup = new THREE.Group();
    scene.add(roomGroup, furnitureGroup);
    roomGroupRef.current = roomGroup;
    furnitureGroupRef.current = furnitureGroup;

    // Drag & raycast state
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    let draggingId: string | null = null;
    let dragOffset = new THREE.Vector3();
    let snapshot: PlacedFurnitureItem[] = [];
    let moved = false;

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(furnitureGroup.children, true);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData?.itemId as string | undefined;
        if (hitId) {
          onSelectRef.current(hitId);
          draggingId = hitId;
          controls.enabled = false;
          snapshot = itemsRef.current.map((i) => ({ ...i }));
          moved = false;
          if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
            const targetItem = itemsRef.current.find((it) => it.id === hitId);
            if (targetItem) {
              const worldX = targetItem.x - dimsRef.current.width / 2;
              const worldZ = targetItem.y - dimsRef.current.length / 2;
              dragOffset.set(worldX - hitPoint.x, 0, worldZ - hitPoint.z);
            }
          }
          return;
        }
      }
      onSelectRef.current(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!draggingId) return;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
        const rawX = hitPoint.x + dragOffset.x + dimsRef.current.width / 2;
        const rawY = hitPoint.z + dragOffset.z + dimsRef.current.length / 2;
        const margin = 0.35;
        const nextX = Number(Math.min(Math.max(rawX, margin), dimsRef.current.width - margin).toFixed(2));
        const nextY = Number(Math.min(Math.max(rawY, margin), dimsRef.current.length - margin).toFixed(2));
        moved = true;
        onItemsChangeRef.current(
          itemsRef.current.map((it) => (it.id === draggingId ? { ...it, x: nextX, y: nextY } : it)),
          false
        );
      }
    };

    const handlePointerUp = () => {
      if (draggingId && moved) {
        onCommitRef.current(snapshot);
      }
      draggingId = null;
      controls.enabled = true;
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild room shell whenever dimensions, openings, or movement palette changes
  useEffect(() => {
    const roomGroup = roomGroupRef.current;
    if (!roomGroup) return;
    roomGroup.clear();

    const w = dimensions.width;
    const l = dimensions.length;
    const h = dimensions.height;

    // Architectural cutaway floor slab + surface
    const slabMesh = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.28, 0.12, l + 0.28),
      new THREE.MeshStandardMaterial({ color: '#E0D8CA', roughness: 0.9 })
    );
    slabMesh.position.set(-0.04, -0.061, -0.04);
    slabMesh.receiveShadow = true;
    roomGroup.add(slabMesh);

    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, l),
      new THREE.MeshStandardMaterial({ color: palette.floor, roughness: 0.85 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    roomGroup.add(floorMesh);

    const grid = new THREE.GridHelper(Math.max(w, l), Math.round(Math.max(w, l) * 2), palette.grid, palette.grid);
    grid.position.y = 0.004;
    roomGroup.add(grid);

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.62, 0.014, l * 0.52),
      new THREE.MeshStandardMaterial({ color: palette.rug, roughness: 0.95 })
    );
    rug.position.set(0, 0.007, 0);
    rug.receiveShadow = true;
    roomGroup.add(rug);

    // Back-Right thick architectural wall (z = -l/2)
    const wallBack = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.14, h, 0.14),
      new THREE.MeshStandardMaterial({ color: palette.wallRight, roughness: 0.9 })
    );
    wallBack.position.set(-0.07, h / 2, -l / 2 - 0.07);
    wallBack.castShadow = true;
    wallBack.receiveShadow = true;
    roomGroup.add(wallBack);

    // Back-Left thick architectural wall (x = -w/2)
    const wallLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, h, l + 0.14),
      new THREE.MeshStandardMaterial({ color: palette.wallLeft, roughness: 0.9 })
    );
    wallLeft.position.set(-w / 2 - 0.07, h / 2, -0.07);
    wallLeft.castShadow = true;
    wallLeft.receiveShadow = true;
    roomGroup.add(wallLeft);

    // Low front cutaway wall rim along right & front edges (architectural dollhouse cutout)
    const lowRimRight = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.24, l),
      new THREE.MeshStandardMaterial({ color: '#EAE3D6', roughness: 0.9 })
    );
    lowRimRight.position.set(w / 2 + 0.06, 0.12, 0);
    roomGroup.add(lowRimRight);

    // Window pane + mullion on back-left wall
    const win = openings.find((o) => o.type === 'window');
    if (win) {
      const winW = Math.min(l * 0.72, win.widthM);
      const wz = (win.offsetRatio - 0.5) * l * 0.45;
      const winMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, h * 0.56, winW),
        new THREE.MeshStandardMaterial({
          color: palette.windowTint,
          roughness: 0.2,
          transparent: true,
          opacity: 0.82,
        })
      );
      winMesh.position.set(-w / 2 + 0.01, h * 0.52, wz);
      roomGroup.add(winMesh);

      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, h * 0.58, 0.04),
        new THREE.MeshStandardMaterial({ color: '#4A463E', roughness: 0.7 })
      );
      mullion.position.set(-w / 2 + 0.02, h * 0.52, wz);
      roomGroup.add(mullion);
    }

    // Entry door threshold & swing clearance marker on front edge
    const door = openings.find((o) => o.type === 'door');
    if (door) {
      const dx = (door.offsetRatio - 0.5) * w;
      const threshold = new THREE.Mesh(
        new THREE.BoxGeometry(door.widthM, 0.02, 0.12),
        new THREE.MeshStandardMaterial({ color: '#A65E0A', roughness: 0.6 })
      );
      threshold.position.set(dx, 0.01, l / 2 + 0.04);
      roomGroup.add(threshold);
    }

    // Wall art frame on back wall
    const art = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.28, h * 0.36, 0.04),
      new THREE.MeshStandardMaterial({ color: palette.featureWallAccent, roughness: 0.55 })
    );
    art.position.set(-w * 0.12, h * 0.56, -l / 2 + 0.02);
    roomGroup.add(art);
  }, [dimensions, openings, palette]);

  // Rebuild furniture meshes when items, selection, or palette changes
  useEffect(() => {
    const fg = furnitureGroupRef.current;
    if (!fg) return;
    fg.clear();

    items.forEach((item) => {
      const mesh = buildFurnitureMesh(item, palette, item.id === selectedId);
      mesh.position.set(item.x - dimensions.width / 2, 0, item.y - dimensions.length / 2);
      mesh.rotation.y = (-item.rotation * Math.PI) / 180;
      fg.add(mesh);
    });
  }, [items, selectedId, palette, dimensions.width, dimensions.length]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[460px] rounded-sm overflow-hidden cursor-grab active:cursor-grabbing"
      aria-label="Interactive Three.js 3D Room Editor"
    />
  );
};
