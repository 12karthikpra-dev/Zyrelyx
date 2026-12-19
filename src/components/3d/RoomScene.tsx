import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
  DesignMovement,
  FloorFinish,
  OverlaySettings,
  PlacedFurnitureItem,
  RoomDimensions,
  RoomOpening,
  RoomShapePreset,
  RoomType,
} from '../../types/roomfit';
import type { AssembledRoomPlacement } from '../../utils/houseBuilder';
import { ROOM_SHAPE_PRESETS } from '../../utils/roomShape';
import { getBoundingBox, getOpeningCenter } from '../../utils/scoring';
import { apiClient } from '../../api/client';
import { DESIGN_MOVEMENTS, getMovementById } from '../../data/movements';
import { getDefaultReferenceFor } from '../../data/furnitureReferences';
import { buildCeilingGroup, type CeilingHandle } from './Ceiling';
import { createCameraRig, type CameraPresetName, type CameraRig } from './CameraController';
import { buildFloorAndRugGroup } from './Floor';
import { buildFurnitureGroup, type BuiltFurnitureResult } from './FurnitureModel';
import { applyTimeOfDay, createLightingRig, DAY_NIGHT_PRESETS, interpolateLightingPreset, type LightingRig } from './Lighting';
import { applyWallCutaway, buildWallsGroup, WALL_THICKNESS_M, type WallGroupHandle } from './Walls';
import { createWalkthroughState, stepWalkthrough, type WalkthroughState } from './Walkthrough';

export interface RoomSceneProps {
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  items: PlacedFurnitureItem[];
  beforeItems?: PlacedFurnitureItem[];
  movement: DesignMovement;
  wallColorOverride?: string;
  floorFinishOverride?: FloorFinish;
  onChangeWallColor?: (hex?: string) => void;
  onChangeFloorFinish?: (finish?: FloorFinish) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onChangeItems?: (items: PlacedFurnitureItem[], commit?: boolean) => void;
  overlays?: OverlaySettings;
  mode: 'realistic' | 'walkthrough';
  onModeChange?: (mode: 'realistic' | 'walkthrough') => void;
  timeOfDayHours?: number;
  onTimeOfDayChange?: (hours: number) => void;
  housePlacements?: AssembledRoomPlacement[];
  activeRoomId?: string;
  onSelectRoom?: (roomId: string) => void;
  rooms?: Array<{ id: string; name: string; dimensions: RoomDimensions }>;
  onReshapeRoom?: (patch: {
    widthM?: number;
    lengthM?: number;
    heightM?: number;
    shapePreset?: RoomShapePreset;
  }) => void;
  onQuickAddRoom?: (roomType: RoomType, label: string) => void;
  onSelectMovementId?: (movementId: string) => void;
  onTriggerRedesign?: (instruction?: string) => void;
  onAutoArrange?: () => void;
  reducedMotion?: boolean;
  onRenderSnapshotReady?: (captureFn: (() => string | null) | null) => void;
  className?: string;
}

export const RoomScene: React.FC<RoomSceneProps> = ({
  dimensions,
  openings,
  items,
  beforeItems,
  movement,
  wallColorOverride,
  floorFinishOverride,
  onChangeWallColor,
  onChangeFloorFinish,
  selectedId = null,
  onSelect,
  onChangeItems,
  overlays,
  mode,
  onModeChange,
  timeOfDayHours = 13,
  onTimeOfDayChange,
  housePlacements,
  activeRoomId,
  onSelectRoom,
  rooms,
  onReshapeRoom,
  onQuickAddRoom,
  onSelectMovementId,
  onTriggerRedesign,
  onAutoArrange,
  reducedMotion = false,
  onRenderSnapshotReady,
  className = '',
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [localHour, setLocalHour] = useState<number>(timeOfDayHours);
  const [roofReveal, setRoofReveal] = useState<number>(0.92);
  const [cutawayEnabled, setCutawayEnabled] = useState<boolean>(true);
  const [floorLevel, setFloorLevel] = useState<'ground' | 'all'>('ground');
  const [showBefore, setShowBefore] = useState<boolean>(false);
  const [materialsOpen, setMaterialsOpen] = useState<boolean>(false);
  const [reshapeOpen, setReshapeOpen] = useState<boolean>(false);
  const [redesignOpen, setRedesignOpen] = useState<boolean>(false);
  const [quickPrompt, setQuickPrompt] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [polyHavenMaterials, setPolyHavenMaterials] = useState<Array<{ id: string; name: string; thumbnail_url?: string }>>([]);

  useEffect(() => {
    if (!materialsOpen || polyHavenMaterials.length > 0) return;
    Promise.allSettled([apiClient.getMaterials('wood'), apiClient.getMaterials('stone')]).then((results) => {
      const merged: Array<{ id: string; name: string; thumbnail_url?: string }> = [];
      for (const r of results) {
        if (r.status === 'fulfilled' && Array.isArray(r.value.materials)) {
          merged.push(...r.value.materials.slice(0, 3));
        }
      }
      if (merged.length > 0) setPolyHavenMaterials(merged);
    });
  }, [materialsOpen, polyHavenMaterials.length]);

  const displayedItems = showBefore && beforeItems && beforeItems.length > 0 ? beforeItems : items;
  const displayedItemsRef = useRef(displayedItems);
  displayedItemsRef.current = displayedItems;

  useEffect(() => {
    setLocalHour(timeOfDayHours);
  }, [timeOfDayHours]);

  const effectiveHour = onTimeOfDayChange ? timeOfDayHours : localHour;
  const lightingPreset = useMemo(() => interpolateLightingPreset(effectiveHour), [effectiveHour]);

  const isHouseMode = Boolean(housePlacements && housePlacements.length > 1);
  const effectiveDims = useMemo<RoomDimensions>(() => {
    if (!isHouseMode || !housePlacements) return dimensions;
    const maxW = Math.max(...housePlacements.map((p) => p.x + p.widthM), dimensions.widthM);
    const maxL = Math.max(...housePlacements.map((p) => p.y + p.lengthM), dimensions.lengthM);
    return { widthM: maxW, lengthM: maxL, heightM: dimensions.heightM };
  }, [dimensions, housePlacements, isHouseMode]);

  // Mutable refs so render loop always reads latest React state cleanly
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const roofRevealRef = useRef(roofReveal);
  roofRevealRef.current = roofReveal;
  const cutawayRef = useRef(cutawayEnabled);
  cutawayRef.current = cutawayEnabled;
  const hourRef = useRef(effectiveHour);
  hourRef.current = effectiveHour;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onChangeItemsRef = useRef(onChangeItems);
  onChangeItemsRef.current = onChangeItems;
  const onSelectRoomRef = useRef(onSelectRoom);
  onSelectRoomRef.current = onSelectRoom;

  // Engine handles
  const cameraRigRef = useRef<CameraRig | null>(null);
  const lightingRigRef = useRef<LightingRig | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const wallHandlesRef = useRef<WallGroupHandle[]>([]);
  const ceilingHandlesRef = useRef<CeilingHandle[]>([]);
  const furnitureGroupRef = useRef<THREE.Group | null>(null);
  const overlayGroupRef = useRef<THREE.Group | null>(null);
  const lampLightsRef = useRef<BuiltFurnitureResult['lampLights']>([]);
  const walkthroughRef = useRef<WalkthroughState>(createWalkthroughState(dimensions, openings));

  const dragStateRef = useRef<{
    itemId: string;
    offsetX: number;
    offsetZ: number;
    workingItems: PlacedFurnitureItem[];
  } | null>(null);

  // Initialize Three.js renderer + camera + lighting + resize loop once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: window.innerWidth >= 768,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL 3D context could not be initialized on this device.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 560);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const cameraRig = createCameraRig(container, effectiveDims, reducedMotion);
    cameraRigRef.current = cameraRig;

    const lightingRig = createLightingRig(renderer, scene, effectiveDims);
    lightingRigRef.current = lightingRig;

    const furnGroup = new THREE.Group();
    furnGroup.name = 'furniture-layer';
    scene.add(furnGroup);
    furnitureGroupRef.current = furnGroup;

    const ovGroup = new THREE.Group();
    ovGroup.name = 'ergonomic-overlays';
    scene.add(ovGroup);
    overlayGroupRef.current = ovGroup;

    onRenderSnapshotReady?.(() => {
      renderer.render(scene, cameraRig.camera);
      return renderer.domElement.toDataURL('image/png');
    });

    const handleResize = () => {
      if (!container || !rendererRef.current || !cameraRigRef.current) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      cameraRigRef.current.camera.aspect = w / h;
      cameraRigRef.current.camera.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Raycasting & interactive floor-plane drag
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const findFurnitureId = (obj: THREE.Object3D | null): { itemId?: string; roomId?: string } => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur.userData?.itemId) return { itemId: cur.userData.itemId, roomId: cur.userData.roomId };
        if (cur.userData?.houseRoomId) return { roomId: cur.userData.houseRoomId };
        cur = cur.parent;
      }
      return {};
    };

    const onPointerDown = (e: PointerEvent) => {
      if (modeRef.current === 'walkthrough') {
        walkthroughRef.current.dragLook.dragging = true;
        walkthroughRef.current.dragLook.lastX = e.clientX;
        walkthroughRef.current.dragLook.lastY = e.clientY;
        return;
      }
      if (e.button !== 0 || !furnitureGroupRef.current) return;
      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, cameraRig.camera);
      const hits = raycaster.intersectObjects(furnitureGroupRef.current.children, true);
      if (hits.length > 0) {
        const meta = findFurnitureId(hits[0].object);
        if (meta.itemId) {
          onSelectRef.current?.(meta.itemId);
          const item = itemsRef.current.find((it) => it.id === meta.itemId);
          if (item && !item.locked && raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
            cameraRig.controls.enabled = false;
            dragStateRef.current = {
              itemId: item.id,
              offsetX: item.x - hitPoint.x,
              offsetZ: item.y - hitPoint.z,
              workingItems: itemsRef.current,
            };
          }
          return;
        }
      }
      // Click on another room floor in Whole House 3D enters/selects that room
      if (isHouseMode && onSelectRoomRef.current) {
        const roomHits = raycaster.intersectObjects(scene.children, true);
        for (const h of roomHits) {
          const rMeta = findFurnitureId(h.object);
          if (rMeta.roomId) {
            onSelectRoomRef.current(rMeta.roomId);
            return;
          }
        }
      }
      onSelectRef.current?.(null);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (modeRef.current === 'walkthrough') {
        if (!walkthroughRef.current.dragLook.dragging) return;
        const dx = e.clientX - walkthroughRef.current.dragLook.lastX;
        const dy = e.clientY - walkthroughRef.current.dragLook.lastY;
        walkthroughRef.current.dragLook.lastX = e.clientX;
        walkthroughRef.current.dragLook.lastY = e.clientY;
        walkthroughRef.current.yaw -= dx * 0.0045;
        walkthroughRef.current.pitch = Math.max(-0.65, Math.min(0.65, walkthroughRef.current.pitch - dy * 0.0038));
        return;
      }
      const drag = dragStateRef.current;
      if (!drag || !onChangeItemsRef.current) return;
      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, cameraRig.camera);
      if (!raycaster.ray.intersectPlane(floorPlane, hitPoint)) return;

      const targetItem = drag.workingItems.find((i) => i.id === drag.itemId);
      if (!targetItem) return;
      const box = getBoundingBox(targetItem);
      const minX = Math.min(dimensions.widthM * 0.5, box.effW / 2 + 0.08);
      const maxX = Math.max(minX, dimensions.widthM - box.effW / 2 - 0.08);
      const minY = Math.min(dimensions.lengthM * 0.5, box.effD / 2 + 0.08);
      const maxY = Math.max(minY, dimensions.lengthM - box.effD / 2 - 0.08);
      const cx = Number(Math.max(minX, Math.min(maxX, hitPoint.x + drag.offsetX)).toFixed(2));
      const cy = Number(Math.max(minY, Math.min(maxY, hitPoint.z + drag.offsetZ)).toFixed(2));
      const movedBox = getBoundingBox({ ...targetItem, x: cx, y: cy });
      const collides = drag.workingItems.some((o) => {
        if (o.id === drag.itemId) return false;
        const ob = getBoundingBox(o);
        return (
          Math.min(movedBox.maxX, ob.maxX) - Math.max(movedBox.minX, ob.minX) > 0.03 &&
          Math.min(movedBox.maxY, ob.maxY) - Math.max(movedBox.minY, ob.minY) > 0.03
        );
      });
      if (collides) return;
      const next = drag.workingItems.map((it) =>
        it.id === drag.itemId ? { ...it, x: cx, y: cy } : it,
      );
      drag.workingItems = next;
      onChangeItemsRef.current(next, false);
    };

    const onPointerUp = () => {
      if (modeRef.current === 'walkthrough') {
        walkthroughRef.current.dragLook.dragging = false;
        return;
      }
      if (dragStateRef.current) {
        onChangeItemsRef.current?.(dragStateRef.current.workingItems, true);
        dragStateRef.current = null;
        cameraRig.controls.enabled = true;
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      if (modeRef.current === 'walkthrough' || !furnitureGroupRef.current) return;
      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, cameraRig.camera);
      const hits = raycaster.intersectObjects(furnitureGroupRef.current.children, true);
      if (hits.length > 0) {
        const meta = findFurnitureId(hits[0].object);
        const item = itemsRef.current.find((i) => i.id === meta.itemId);
        if (item) {
          onSelectRef.current?.(item.id);
          cameraRig.goToPreset('focus', effectiveDims, openings, item, 0.75);
        }
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('dblclick', onDoubleClick);

    const onKeyDown = (e: KeyboardEvent) => {
      if (modeRef.current !== 'walkthrough') return;
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') walkthroughRef.current.keys.forward = true;
      if (k === 's' || e.key === 'ArrowDown') walkthroughRef.current.keys.back = true;
      if (k === 'a' || e.key === 'ArrowLeft') walkthroughRef.current.keys.left = true;
      if (k === 'd' || e.key === 'ArrowRight') walkthroughRef.current.keys.right = true;
      if (e.key === 'Escape') {
        onModeChange?.('realistic');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') walkthroughRef.current.keys.forward = false;
      if (k === 's' || e.key === 'ArrowDown') walkthroughRef.current.keys.back = false;
      if (k === 'a' || e.key === 'ArrowLeft') walkthroughRef.current.keys.left = false;
      if (k === 'd' || e.key === 'ArrowRight') walkthroughRef.current.keys.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    let fpsWindowStart = performance.now();
    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      frameCount += 1;
      if (now - fpsWindowStart >= 600) {
        const measured = Math.round((frameCount * 1000) / Math.max(1, now - fpsWindowStart));
        setFps(measured);
        frameCount = 0;
        fpsWindowStart = now;
      }

      const inWalk = modeRef.current === 'walkthrough';
      walkthroughRef.current.active = inWalk;
      cameraRig.controls.enabled = !inWalk && !dragStateRef.current;

      if (inWalk) {
        stepWalkthrough(
          walkthroughRef.current,
          cameraRig.camera,
          effectiveDims,
          openings,
          itemsRef.current,
          dt,
          isHouseMode
            ? {
                minX: 0.25,
                maxX: effectiveDims.widthM - 0.25,
                minZ: 0.25,
                maxZ: effectiveDims.lengthM - 0.25,
              }
            : undefined,
        );
      } else {
        cameraRig.controls.update();
      }

      wallHandlesRef.current.forEach((wh) => {
        applyWallCutaway(wh, cameraRig.camera.position, effectiveDims, cutawayRef.current && !inWalk);
      });
      ceilingHandlesRef.current.forEach((ch) => {
        ch.setReveal(roofRevealRef.current, inWalk);
      });

      renderer.render(scene, cameraRig.camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('dblclick', onDoubleClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      onRenderSnapshotReady?.(null);
      cameraRig.dispose();
      lightingRig.dispose();
      renderer.dispose();
    };
    // Rebuild WebGL scene when room structure or house mode toggles cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dimensions.widthM, dimensions.lengthM, dimensions.heightM, isHouseMode]);

  // Rebuild architectural shell (Floor, Walls, Ceiling) whenever room dims / openings / style / house placements update
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const oldShell = scene.getObjectByName('architecture-shell');
    if (oldShell) scene.remove(oldShell);

    const shell = new THREE.Group();
    shell.name = 'architecture-shell';
    const wallsList: WallGroupHandle[] = [];
    const ceilingsList: CeilingHandle[] = [];

    if (isHouseMode && housePlacements) {
      for (const p of housePlacements) {
        const rmGroup = new THREE.Group();
        rmGroup.position.set(p.x, 0, p.y);
        rmGroup.userData = { houseRoomId: p.room.id };
        const rmDims = p.room.dimensions;
        const rmMove = getMovementById(p.room.selectedMovementId || movement.id);
        const rmItems = p.room.id === activeRoomId ? items : p.room.editorItems;

        const floorGrp = buildFloorAndRugGroup(rmDims, rmItems, rmMove, {
          floorFinishOverride: p.room.id === activeRoomId ? floorFinishOverride : p.room.floorFinishOverride,
        });
        floorGrp.traverse((n) => {
          n.userData = { ...n.userData, houseRoomId: p.room.id };
        });
        const wallH = buildWallsGroup(rmDims, p.room.openings, rmMove, {
          wallColorOverride: p.room.id === activeRoomId ? wallColorOverride : p.room.wallColorOverride,
        });
        const ceilH = buildCeilingGroup(rmDims, rmMove);
        wallsList.push(wallH);
        ceilingsList.push(ceilH);
        rmGroup.add(floorGrp, wallH.group, ceilH.group);

        // Optional upper mezzanine wireframe preview when floorLevel === 'all'
        if (floorLevel === 'all') {
          const upperSlab = new THREE.Mesh(
            new THREE.BoxGeometry(rmDims.widthM + WALL_THICKNESS_M * 2, 0.12, rmDims.lengthM + WALL_THICKNESS_M * 2),
            new THREE.MeshStandardMaterial({
              color: rmMove.palette.wallShade,
              transparent: true,
              opacity: 0.48,
              roughness: 0.85,
            }),
          );
          upperSlab.position.set(rmDims.widthM / 2, rmDims.heightM + 0.18, rmDims.lengthM / 2);
          rmGroup.add(upperSlab);
        }
        shell.add(rmGroup);
      }
    } else {
      const floorGrp = buildFloorAndRugGroup(dimensions, displayedItemsRef.current, movement, { floorFinishOverride });
      const wallH = buildWallsGroup(dimensions, openings, movement, { wallColorOverride });
      const ceilH = buildCeilingGroup(dimensions, movement);
      wallsList.push(wallH);
      ceilingsList.push(ceilH);
      shell.add(floorGrp, wallH.group, ceilH.group);

      if (floorLevel === 'all') {
        const upperGlass = new THREE.Mesh(
          new THREE.BoxGeometry(dimensions.widthM + WALL_THICKNESS_M * 2, dimensions.heightM * 0.72, dimensions.lengthM + WALL_THICKNESS_M * 2),
          new THREE.MeshPhysicalMaterial({
            color: movement.palette.accentSoft,
            transparent: true,
            opacity: 0.22,
            roughness: 0.15,
          }),
        );
        upperGlass.position.set(dimensions.widthM / 2, dimensions.heightM + dimensions.heightM * 0.42, dimensions.lengthM / 2);
        shell.add(upperGlass);
      }
    }

    wallHandlesRef.current = wallsList;
    ceilingHandlesRef.current = ceilingsList;
    scene.add(shell);
  }, [activeRoomId, dimensions, displayedItems.length, floorFinishOverride, floorLevel, housePlacements, isHouseMode, movement, openings, showBefore, wallColorOverride]);

  // Rebuild furniture layer whenever items / selection / movement / hour changes
  useEffect(() => {
    const fg = furnitureGroupRef.current;
    if (!fg) return;
    fg.clear();
    const collectedLamps: BuiltFurnitureResult['lampLights'] = [];

    if (isHouseMode && housePlacements) {
      for (const p of housePlacements) {
        const roomLayer = new THREE.Group();
        roomLayer.position.set(p.x, 0, p.y);
        const rmMove = getMovementById(p.room.selectedMovementId || movement.id);
        const rmItems = p.room.id === activeRoomId ? displayedItems : p.room.editorItems;
        for (const it of rmItems) {
          const built = buildFurnitureGroup(it, rmMove, {
            selected: p.room.id === activeRoomId && it.id === selectedId,
            nightFactor: lightingPreset.nightFactor,
          });
          built.group.userData.roomId = p.room.id;
          roomLayer.add(built.group);
          collectedLamps.push(...built.lampLights);
        }
        fg.add(roomLayer);
      }
    } else {
      for (const it of displayedItems) {
        const built = buildFurnitureGroup(it, movement, {
          selected: it.id === selectedId,
          nightFactor: lightingPreset.nightFactor,
        });
        fg.add(built.group);
        collectedLamps.push(...built.lampLights);
      }
    }
    lampLightsRef.current = collectedLamps;
  }, [activeRoomId, displayedItems, housePlacements, isHouseMode, lightingPreset.nightFactor, movement, selectedId]);

  // Rebuild 3D ergonomic overlays (walkway corridor path + door swing arcs)
  useEffect(() => {
    const og = overlayGroupRef.current;
    if (!og) return;
    og.clear();
    if (!overlays) return;

    if (overlays.walkways) {
      const doors = openings.filter((o) => o.kind === 'door');
      const wins = openings.filter((o) => o.kind === 'window');
      const primaryDoor = doors[0] ? getOpeningCenter(doors[0], dimensions) : null;
      const targetWin = wins[0]
        ? getOpeningCenter(wins[0], dimensions)
        : { x: dimensions.widthM / 2, y: dimensions.lengthM / 2 };
      if (primaryDoor) {
        const start = new THREE.Vector3(primaryDoor.x, 0.018, primaryDoor.y);
        const end = new THREE.Vector3(targetWin.x, 0.018, targetWin.y);
        const len = start.distanceTo(end);
        const mid = start.clone().lerp(end, 0.5);
        const strip = new THREE.Mesh(
          new THREE.PlaneGeometry(0.9, Math.max(0.2, len)),
          new THREE.MeshBasicMaterial({
            color: '#2B8E82',
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
          }),
        );
        strip.position.copy(mid);
        strip.rotation.x = -Math.PI / 2;
        strip.rotation.z = -Math.atan2(end.x - start.x, end.z - start.z);
        og.add(strip);
      }
    }

    if (overlays.doorSwing) {
      openings
        .filter((o) => o.kind === 'door')
        .forEach((door) => {
          const dc = getOpeningCenter(door, dimensions);
          const arc = new THREE.Mesh(
            new THREE.RingGeometry(0.8, 0.85, 28, 1, 0, Math.PI / 2),
            new THREE.MeshBasicMaterial({
              color: '#D96B27',
              transparent: true,
              opacity: 0.6,
              side: THREE.DoubleSide,
            }),
          );
          arc.position.set(dc.x, 0.018, dc.y);
          arc.rotation.x = -Math.PI / 2;
          og.add(arc);
        });
    }
  }, [dimensions, openings, overlays]);

  // Apply Day-to-Night lighting dynamically without recreating geometry
  useEffect(() => {
    const rig = lightingRigRef.current;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    if (!rig || !renderer || !scene) return;
    applyTimeOfDay(
      rig,
      renderer,
      scene,
      effectiveDims,
      openings,
      effectiveHour,
      ceilingHandlesRef.current[0] ?? null,
      lampLightsRef.current,
      movement,
    );
  }, [effectiveDims, effectiveHour, openings, items, movement]);

  // Sync walkthrough entry pose when switching into walkthrough mode
  useEffect(() => {
    if (mode === 'walkthrough') {
      walkthroughRef.current = {
        ...createWalkthroughState(dimensions, openings),
        active: true,
      };
      setCutawayEnabled(false);
    } else {
      walkthroughRef.current.active = false;
      cameraRigRef.current?.goToPreset('overview', effectiveDims, openings, null, 0.7);
    }
  }, [dimensions, effectiveDims, mode, openings]);

  const setHour = (val: number) => {
    if (onTimeOfDayChange) onTimeOfDayChange(val);
    else setLocalHour(val);
  };

  const triggerPreset = (preset: Exclude<CameraPresetName, 'walkthrough'>) => {
    if (mode === 'walkthrough') onModeChange?.('realistic');
    const selectedItem = items.find((i) => i.id === selectedId) ?? null;
    cameraRigRef.current?.goToPreset(preset, effectiveDims, openings, selectedItem, 0.75);
  };

  const holdKey = (key: 'forward' | 'back' | 'left' | 'right', down: boolean) => {
    walkthroughRef.current.keys[key] = down;
  };

  const toggleFullscreen = () => {
    const el = wrapperRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => null);
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => null);
    }
  };

  if (webglError) {
    return (
      <div className={`w-full h-full flex items-center justify-center p-6 bg-rf-cream font-mono text-xs text-rf-ink ${className}`}>
        {webglError}
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      data-testid="room-scene-3d"
      className={`relative w-full h-full overflow-hidden rounded-[6px] select-none ${className}`}
    >
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Unified Top HUD Container (wraps cleanly without overlap at narrower center pane widths) */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        {/* Top-Left Lighting & Time-of-Day Control Bar (Phase 4 Day-to-Night Slider) */}
        <div className="flex flex-col gap-1.5 max-w-[310px] pointer-events-auto">
          <div className="rf-app-card px-2.5 py-1.5 flex flex-col gap-1 bg-rf-white/95">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold text-rf-ink">
              <span>Sunlight &amp; Lamps</span>
              <span className="px-1.5 py-0.5 rounded bg-rf-sun/45 border border-rf-ink/30">
                {lightingPreset.label}
              </span>
            </div>
            <input
              type="range"
              aria-label="Time of day lighting slider"
              min={6}
              max={22}
              step={0.25}
              value={effectiveHour}
              onChange={(e) => setHour(Number(e.target.value))}
              className="w-full accent-[#2D5A52] cursor-pointer h-1.5"
            />
            <div className="flex flex-wrap gap-1">
              {DAY_NIGHT_PRESETS.map((p) => (
                <button
                  key={p.hour}
                  type="button"
                  onClick={() => setHour(p.hour)}
                  className={`px-1.5 py-0.5 rounded border font-mono text-[9px] font-semibold cursor-pointer ${
                    Math.abs(effectiveHour - p.hour) < 0.75
                      ? 'bg-rf-ink text-white border-rf-ink'
                      : 'bg-rf-cream text-rf-ink border-rf-ink/35 hover:bg-rf-sun/35'
                  }`}
                >
                  {p.hour <= 12 ? `${p.hour}${p.hour === 12 ? 'PM' : 'AM'}` : `${p.hour - 12}PM`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Top-Right Camera, Roof Reveal & Floor Controls (Phase 2 & 5) */}
        <div className="flex flex-col items-end gap-1.5 max-w-full pointer-events-auto">
        <div className="rf-app-card px-2 py-1.5 flex flex-wrap items-center gap-1 bg-rf-white/95">
          <button
            type="button"
            onClick={() => triggerPreset('overview')}
            title="Reset 3D overview camera"
            className="px-2 py-1 rounded border border-rf-ink/45 bg-rf-cream hover:bg-rf-sun font-mono text-[9.5px] font-bold text-rf-ink cursor-pointer"
          >
            Reset Camera
          </button>
          <button
            type="button"
            onClick={() => triggerPreset('entry')}
            className="px-2 py-1 rounded border border-rf-ink/45 bg-rf-cream hover:bg-rf-sun font-mono text-[9.5px] font-bold text-rf-ink cursor-pointer"
          >
            Door View
          </button>
          {selectedId && (
            <button
              type="button"
              onClick={() => triggerPreset('focus')}
              className="px-2 py-1 rounded border border-rf-ink bg-rf-sun font-mono text-[9.5px] font-bold text-rf-ink cursor-pointer"
            >
              Focus Item
            </button>
          )}
          <button
            type="button"
            onClick={() => onModeChange?.(mode === 'walkthrough' ? 'realistic' : 'walkthrough')}
            className={`px-2 py-1 rounded border border-rf-ink font-mono text-[9.5px] font-bold cursor-pointer ${
              mode === 'walkthrough' ? 'bg-rf-forest text-white' : 'bg-rf-ink text-white'
            }`}
          >
            {mode === 'walkthrough' ? 'Exit Walk' : 'Walkthrough'}
          </button>
          {beforeItems && beforeItems.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBefore((b) => !b)}
              className={`px-2 py-1 rounded border border-rf-ink font-mono text-[9.5px] font-bold cursor-pointer ${
                showBefore ? 'bg-rf-sun text-rf-ink' : 'bg-rf-white text-rf-ink'
              }`}
              title="Compare before vs after at identical camera angle"
            >
              {showBefore ? 'Viewing: Before' : 'Before / After'}
            </button>
          )}
          {(onChangeWallColor || onChangeFloorFinish) && (
            <button
              type="button"
              onClick={() => {
                setMaterialsOpen((v) => !v);
                setReshapeOpen(false);
                setRedesignOpen(false);
              }}
              className={`px-2 py-1 rounded border border-rf-ink font-mono text-[9.5px] font-bold cursor-pointer ${
                materialsOpen ? 'bg-rf-sun text-rf-ink' : 'bg-rf-cream text-rf-ink'
              }`}
              title="Customize wall colour & floor material live"
            >
              Finishes
            </button>
          )}
          {onReshapeRoom && (
            <button
              type="button"
              data-testid="scene-reshape-btn"
              onClick={() => {
                setReshapeOpen((v) => !v);
                setMaterialsOpen(false);
                setRedesignOpen(false);
              }}
              className={`px-2 py-1 rounded border border-rf-ink font-mono text-[9.5px] font-bold cursor-pointer ${
                reshapeOpen ? 'bg-rf-sun text-rf-ink' : 'bg-rf-cream text-rf-ink'
              }`}
              title="Reshape room dimensions, corners (L-Shape / Bay), and house layout"
            >
              Reshape
            </button>
          )}
          {(onTriggerRedesign || onSelectMovementId) && (
            <button
              type="button"
              data-testid="scene-redesign-btn"
              onClick={() => {
                setRedesignOpen((v) => !v);
                setMaterialsOpen(false);
                setReshapeOpen(false);
              }}
              className={`px-2 py-1 rounded border border-rf-ink font-mono text-[9.5px] font-bold cursor-pointer ${
                redesignOpen ? 'bg-rf-sun text-rf-ink' : 'bg-rf-forest text-white'
              }`}
              title="AI Redesign room or switch among all 20 interior movements"
            >
              AI Redesign
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle full-screen 3D visualization"
            className="px-2 py-1 rounded border border-rf-ink/45 bg-rf-cream hover:bg-rf-sun font-mono text-[9.5px] font-bold text-rf-ink cursor-pointer"
          >
            {isFullscreen ? 'Exit Full' : 'Fullscreen'}
          </button>
        </div>

        {reshapeOpen && onReshapeRoom && (
          <div
            data-testid="reshape-house-panel"
            className="rf-app-card px-3 py-2.5 flex flex-col gap-2 bg-rf-white/95 font-mono text-[9.5px] text-rf-ink w-[305px] max-w-full"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="uppercase text-[10px]">Reshape Room &amp; House</strong>
              <span className="text-rf-muted">{dimensions.widthM.toFixed(1)}×{dimensions.lengthM.toFixed(1)}×{dimensions.heightM.toFixed(1)}m</span>
            </div>
            <div>
              <span className="block font-bold mb-1">Footprint Shape</span>
              <div className="flex flex-wrap gap-1">
                {ROOM_SHAPE_PRESETS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onReshapeRoom({ shapePreset: sp.id })}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold cursor-pointer ${
                      (dimensions.shapePreset ?? 'rectangle') === sp.id
                        ? 'bg-rf-ink text-white border-rf-ink'
                        : 'bg-rf-cream text-rf-ink border-rf-ink/40'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex flex-col gap-0.5">
                <span className="font-bold">Width ({dimensions.widthM.toFixed(1)}m)</span>
                <input
                  type="range"
                  aria-label="Room width meters"
                  min={2.6}
                  max={10.5}
                  step={0.1}
                  value={dimensions.widthM}
                  onChange={(e) => onReshapeRoom({ widthM: Number(e.target.value) })}
                  className="accent-[#2D5A52] cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="font-bold">Length ({dimensions.lengthM.toFixed(1)}m)</span>
                <input
                  type="range"
                  aria-label="Room length meters"
                  min={2.6}
                  max={10.5}
                  step={0.1}
                  value={dimensions.lengthM}
                  onChange={(e) => onReshapeRoom({ lengthM: Number(e.target.value) })}
                  className="accent-[#2D5A52] cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="font-bold">Height ({dimensions.heightM.toFixed(1)}m)</span>
                <input
                  type="range"
                  aria-label="Ceiling height meters"
                  min={2.2}
                  max={4.5}
                  step={0.1}
                  value={dimensions.heightM}
                  onChange={(e) => onReshapeRoom({ heightM: Number(e.target.value) })}
                  className="accent-[#2D5A52] cursor-pointer"
                />
              </label>
            </div>
            {(rooms && rooms.length > 0) || onQuickAddRoom ? (
              <div className="pt-1 border-t border-rf-ink/20 flex flex-col gap-1">
                {rooms && rooms.length > 0 && onSelectRoom && (
                  <div className="flex flex-wrap gap-1">
                    {rooms.map((rm) => (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => onSelectRoom(rm.id)}
                        className={`px-1.5 py-0.5 rounded border text-[9px] cursor-pointer ${
                          activeRoomId === rm.id ? 'bg-rf-sun font-bold border-rf-ink' : 'bg-rf-white border-rf-ink/35'
                        }`}
                      >
                        {rm.name}
                      </button>
                    ))}
                  </div>
                )}
                {onQuickAddRoom && (
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => onQuickAddRoom('bedroom', 'Bedroom')}
                      className="px-1.5 py-0.5 rounded border border-rf-ink/40 bg-rf-cream hover:bg-rf-sun text-[9px] font-bold cursor-pointer"
                    >
                      + Bedroom
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickAddRoom('kitchen', 'Kitchen')}
                      className="px-1.5 py-0.5 rounded border border-rf-ink/40 bg-rf-cream hover:bg-rf-sun text-[9px] font-bold cursor-pointer"
                    >
                      + Kitchen
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickAddRoom('dining', 'Dining Room')}
                      className="px-1.5 py-0.5 rounded border border-rf-ink/40 bg-rf-cream hover:bg-rf-sun text-[9px] font-bold cursor-pointer"
                    >
                      + Dining
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        {redesignOpen && (
          <div
            data-testid="scene-redesign-panel"
            className="rf-app-card px-3 py-2.5 flex flex-col gap-2 bg-rf-white/95 font-mono text-[9.5px] text-rf-ink w-[305px] max-w-full"
          >
            <div className="flex items-center gap-2">
              {(() => {
                const heroImg = getDefaultReferenceFor('sofa-3', movement.id)?.imageUrl || movement.backdropUrl;
                return heroImg ? (
                  <img
                    src={heroImg}
                    alt={movement.name}
                    className="w-12 h-9 rounded border border-rf-ink object-cover shrink-0"
                  />
                ) : null;
              })()}
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[10px]">{movement.name}</strong>
                <span className="text-[8.5px] text-rf-muted block truncate">{movement.family}</span>
              </div>
            </div>
            <div className="flex gap-1">
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="e.g. Art Deco brass or Minimalism…"
                className="flex-1 min-w-0 px-2 py-1 rounded border border-rf-ink/45 bg-rf-white text-[9.5px] outline-none"
              />
              {onTriggerRedesign && (
                <button
                  type="button"
                  onClick={() => {
                    onTriggerRedesign(quickPrompt.trim() || undefined);
                    setRedesignOpen(false);
                  }}
                  className="px-2 py-1 rounded border border-rf-ink bg-rf-forest text-white font-bold cursor-pointer shrink-0"
                >
                  Redesign
                </button>
              )}
            </div>
            {onSelectMovementId && (
              <div className="max-h-[115px] overflow-y-auto flex flex-wrap gap-1 pr-0.5">
                {DESIGN_MOVEMENTS.map((mv) => (
                  <button
                    key={mv.id}
                    type="button"
                    onClick={() => onSelectMovementId(mv.id)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[8.5px] cursor-pointer ${
                      mv.id === movement.id ? 'bg-rf-sun font-bold border-rf-ink' : 'bg-rf-cream border-rf-ink/35'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full border border-rf-ink/50" style={{ backgroundColor: mv.palette.accent }} />
                    <span>{mv.name}</span>
                  </button>
                ))}
              </div>
            )}
            {onAutoArrange && (
              <button
                type="button"
                onClick={() => onAutoArrange()}
                className="w-full py-1 rounded border border-rf-ink bg-rf-cream hover:bg-rf-sun font-bold text-[9.5px] cursor-pointer"
              >
                ↻ Auto-Arrange All Furniture
              </button>
            )}
          </div>
        )}

        {materialsOpen && (onChangeWallColor || onChangeFloorFinish) && (
          <div className="rf-app-card px-2.5 py-2 flex flex-col gap-1.5 bg-rf-white/95 font-mono text-[9.5px] text-rf-ink max-w-[285px]">
            {onChangeWallColor && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">Wall Paint</span>
                <div className="flex items-center gap-1">
                  {[
                    movement.palette.wall,
                    movement.palette.surface,
                    '#EFECE6',
                    '#E5DDD0',
                    '#1F3D37',
                    '#2E3540',
                  ].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set wall paint ${hex}`}
                      onClick={() => onChangeWallColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-4 h-4 rounded-full border cursor-pointer ${
                        wallColorOverride === hex ? 'border-rf-ink scale-110 ring-1 ring-rf-ink' : 'border-rf-ink/40'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom wall colour picker"
                    value={wallColorOverride || movement.palette.wall}
                    onChange={(e) => onChangeWallColor(e.target.value)}
                    className="w-5 h-4 p-0 border border-rf-ink/40 rounded cursor-pointer"
                  />
                </div>
              </div>
            )}
            {onChangeFloorFinish && (
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <span className="font-bold">Floor</span>
                <div className="flex flex-wrap gap-1">
                  {(['oak-planks', 'parquet', 'marble', 'terracotta', 'concrete'] as FloorFinish[]).map((fl) => (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => onChangeFloorFinish(fl)}
                      className={`px-1.5 py-0.5 rounded border text-[9px] cursor-pointer ${
                        (floorFinishOverride ?? movement.floorFinish) === fl
                          ? 'bg-rf-ink text-white border-rf-ink'
                          : 'bg-rf-cream text-rf-ink border-rf-ink/35'
                      }`}
                    >
                      {fl.replace('-planks', '')}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {polyHavenMaterials.length > 0 && (
              <div className="pt-1 border-t border-rf-ink/15 flex flex-col gap-1">
                <span className="font-bold text-[9px] text-rf-forest">Poly Haven v2 Live Materials</span>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {polyHavenMaterials.map((mat) => (
                    <button
                      key={mat.id}
                      type="button"
                      title={`Apply ${mat.name} texture finish`}
                      onClick={() => {
                        const low = `${mat.id} ${mat.name}`.toLowerCase();
                        onChangeFloorFinish?.(
                          low.includes('marble') ? 'marble' : low.includes('stone') || low.includes('concrete') ? 'concrete' : low.includes('oak') ? 'oak-planks' : 'parquet',
                        );
                      }}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-rf-ink/35 bg-rf-cream hover:bg-rf-sun/40 text-[8.5px] shrink-0 cursor-pointer"
                    >
                      {mat.thumbnail_url && (
                        <img src={mat.thumbnail_url} alt={mat.name} className="w-3.5 h-3.5 rounded-sm object-cover" />
                      )}
                      <span className="max-w-[68px] truncate">{mat.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(wallColorOverride || floorFinishOverride) && (
              <button
                type="button"
                onClick={() => {
                  onChangeWallColor?.(undefined);
                  onChangeFloorFinish?.(undefined);
                }}
                className="self-end text-[9px] underline text-rf-forest cursor-pointer"
              >
                Reset to {movement.name}
              </button>
            )}
          </div>
        )}

        {mode !== 'walkthrough' && (
          <div className="rf-app-card px-2.5 py-1.5 flex items-center gap-2 bg-rf-white/95 font-mono text-[9.5px] font-semibold text-rf-ink">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <span>Roof Reveal</span>
              <input
                type="range"
                aria-label="Roof reveal lift"
                min={0}
                max={1}
                step={0.05}
                value={roofReveal}
                onChange={(e) => setRoofReveal(Number(e.target.value))}
                className="w-16 accent-[#2D5A52] cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={() => setCutawayEnabled((v) => !v)}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                cutawayEnabled ? 'bg-rf-sun/80 border-rf-ink' : 'bg-rf-white border-rf-ink/40'
              }`}
            >
              {cutawayEnabled ? 'Cutaway' : '4 Walls'}
            </button>
            <button
              type="button"
              onClick={() => setFloorLevel((f) => (f === 'ground' ? 'all' : 'ground'))}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                floorLevel === 'all' ? 'bg-rf-ink text-white border-rf-ink' : 'bg-rf-white border-rf-ink/40'
              }`}
              title="Toggle 2-Storey Mezzanine Shell"
            >
              {floorLevel === 'ground' ? '1F' : '1F+2F'}
            </button>
          </div>
        )}
        </div>
      </div>

      {/* Bottom Walkthrough Navigation HUD & Mobile D-Pad */}
      {mode === 'walkthrough' ? (
        <div className="absolute bottom-3 left-3 right-3 z-20 flex items-end justify-between gap-2 pointer-events-none">
          <div className="rf-app-card px-2.5 py-1.5 bg-rf-white/95 font-mono text-[10px] text-rf-ink pointer-events-auto">
            <strong className="block">Eye-Level Walkthrough (1.65 m)</strong>
            <span>Drag view to look around · WASD / Arrows to walk · Esc to exit</span>
          </div>

          <div className="grid grid-cols-3 gap-1 pointer-events-auto rf-app-card p-1.5 bg-rf-white/95">
            <span />
            <button
              type="button"
              aria-label="Walk forward"
              onPointerDown={() => holdKey('forward', true)}
              onPointerUp={() => holdKey('forward', false)}
              onPointerLeave={() => holdKey('forward', false)}
              className="w-8 h-8 rounded border border-rf-ink bg-rf-cream active:bg-rf-sun font-mono text-xs font-bold cursor-pointer"
            >
              ↑
            </button>
            <span />
            <button
              type="button"
              aria-label="Strafe left"
              onPointerDown={() => holdKey('left', true)}
              onPointerUp={() => holdKey('left', false)}
              onPointerLeave={() => holdKey('left', false)}
              className="w-8 h-8 rounded border border-rf-ink bg-rf-cream active:bg-rf-sun font-mono text-xs font-bold cursor-pointer"
            >
              ←
            </button>
            <button
              type="button"
              aria-label="Walk backward"
              onPointerDown={() => holdKey('back', true)}
              onPointerUp={() => holdKey('back', false)}
              onPointerLeave={() => holdKey('back', false)}
              className="w-8 h-8 rounded border border-rf-ink bg-rf-cream active:bg-rf-sun font-mono text-xs font-bold cursor-pointer"
            >
              ↓
            </button>
            <button
              type="button"
              aria-label="Strafe right"
              onPointerDown={() => holdKey('right', true)}
              onPointerUp={() => holdKey('right', false)}
              onPointerLeave={() => holdKey('right', false)}
              className="w-8 h-8 rounded border border-rf-ink bg-rf-cream active:bg-rf-sun font-mono text-xs font-bold cursor-pointer"
            >
              →
            </button>
          </div>
        </div>
      ) : (
        <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2">
          <div className="px-2.5 py-0.5 rounded rf-app-card bg-[#FCFBF9] border border-rf-ink font-mono text-[9.5px] font-semibold text-rf-ink shadow-sm">
            {isHouseMode
              ? 'Whole House 3D · Click any room floor to edit · Drag items · Orbit to inspect'
              : `${movement.name} · ${dimensions.widthM.toFixed(1)}×${dimensions.lengthM.toFixed(1)}m · Drag item to move · Double-click to focus`}
          </div>
          <div className="px-2 py-0.5 rounded rf-app-card bg-[#FCFBF9] border border-rf-ink font-mono text-[9.5px] font-bold text-rf-forest shadow-sm">
            {fps} FPS
          </div>
        </div>
      )}
    </div>
  );
};

export default RoomScene;
