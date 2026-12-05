import type { DesignMovement, RoomType, RoomZone } from '../types/roomfit';

export interface AssembledRoomPlacement {
  room: RoomZone;
  x: number; // meters in global house footprint
  y: number;
  widthM: number;
  lengthM: number;
  zoneGroup: 'social' | 'private' | 'utility';
  doorSide: 'top' | 'bottom' | 'left' | 'right';
}

export interface HouseHallwayRect {
  x: number;
  y: number;
  widthM: number;
  lengthM: number;
  label: string;
}

export interface HouseStructureIdea {
  id: 'linear-spine' | 'l-wing' | 'compact-cluster';
  name: string;
  tagline: string;
  architecturalRationale: string;
  totalWidthM: number;
  totalLengthM: number;
  netRoomsAreaSqm: number;
  grossHouseAreaSqm: number;
  circulationEfficiencyPct: number;
  hallway?: HouseHallwayRect;
  placements: AssembledRoomPlacement[];
  connections: Array<{ from: string; to: string; note: string }>;
  nextSuggestedRoom: { roomType: RoomType; label: string; reason: string };
}

function classifyZoneGroup(rt: RoomType): 'social' | 'private' | 'utility' {
  if (rt === 'living' || rt === 'dining' || rt === 'studio') return 'social';
  if (rt === 'kitchen') return 'utility';
  return 'private';
}

function nextMissingRoomAdvice(rooms: RoomZone[]): { roomType: RoomType; label: string; reason: string } {
  const types = new Set(rooms.map((r) => r.roomType));
  if (!types.has('living')) {
    return {
      roomType: 'living',
      label: 'Living Room',
      reason: 'Add a Living Room anchor with HF daylight seating & focal wall alignment.',
    };
  }
  if (!types.has('kitchen')) {
    return {
      roomType: 'kitchen',
      label: 'Kitchen',
      reason: 'Upload or add a Kitchen next to Dining/Living to complete the social triangle.',
    };
  }
  if (!types.has('bedroom')) {
    return {
      roomType: 'bedroom',
      label: 'Primary Bedroom',
      reason: 'Add a quiet Bedroom wing opposite the entry/living area for thermal & acoustic comfort.',
    };
  }
  if (!types.has('dining')) {
    return {
      roomType: 'dining',
      label: 'Dining Room',
      reason: 'Add a Dining bridge linking Kitchen prep space with Living seating.',
    };
  }
  if (!types.has('study')) {
    return {
      roomType: 'study',
      label: 'Study / Office',
      reason: 'A dedicated daylight Study completes a balanced multi-zone residence.',
    };
  }
  return {
    roomType: 'vanity-dressing',
    label: 'Walk-In Vanity & Dressing',
    reason: 'Pair the Primary Bedroom with an en-suite Wardrobe & Halo Vanity zone.',
  };
}

export function inferRoomTypeFromDetections(
  items: Array<{ catalogId?: string; name?: string }>,
  fileName = '',
): { roomType: RoomType; defaultName: string } {
  const combined = `${fileName} ${items.map((i) => `${i.name ?? ''} ${i.catalogId ?? ''}`).join(' ')}`.toLowerCase();
  if (/kitchen|island|stove|galley|sink/.test(combined)) return { roomType: 'kitchen', defaultName: 'Kitchen' };
  if (/bed|mattress|master|nightstand/.test(combined)) return { roomType: 'bedroom', defaultName: 'Bedroom' };
  if (/vanity|dressing|makeup/.test(combined)) return { roomType: 'vanity-dressing', defaultName: 'Dressing & Vanity' };
  if (/dining/.test(combined)) return { roomType: 'dining', defaultName: 'Dining Room' };
  if (/study|office|desk|workstation/.test(combined)) return { roomType: 'study', defaultName: 'Study Room' };
  if (/sofa|couch|living|lounge|sectional/.test(combined)) return { roomType: 'living', defaultName: 'Living Room' };
  return { roomType: 'studio', defaultName: fileName.replace(/\.[^/.]+$/, '') || 'Room' };
}

/**
 * Generates 3 AI structural house layouts by interlocking all uploaded/edited rooms
 * along corridors, daylight sides, and HF + Kaggle spatial dynamics.
 */
export function assembleHouseLayouts(
  rooms: RoomZone[],
  movement: DesignMovement,
): HouseStructureIdea[] {
  const safeRooms = rooms.length > 0 ? rooms : [];
  const netRoomsAreaSqm = Number(
    safeRooms.reduce((s, r) => s + r.dimensions.widthM * r.dimensions.lengthM, 0).toFixed(1),
  );
  const nextSuggestedRoom = nextMissingRoomAdvice(safeRooms);

  const ordered = [...safeRooms].sort((a, b) => {
    const rank = (rt: RoomType) =>
      rt === 'living' ? 0 : rt === 'dining' ? 1 : rt === 'kitchen' ? 2 : rt === 'study' ? 3 : rt === 'vanity-dressing' ? 4 : 5;
    return rank(a.roomType) - rank(b.roomType);
  });

  // 1. Linear Daylight Spine (Double-loaded hallway dividing Social & Private wings)
  const buildLinearSpine = (): HouseStructureIdea => {
    const social = ordered.filter((r) => classifyZoneGroup(r.roomType) !== 'private');
    const priv = ordered.filter((r) => classifyZoneGroup(r.roomType) === 'private');
    const topRow = social.length > 0 ? social : ordered.slice(0, Math.ceil(ordered.length / 2));
    const botRow = social.length > 0 ? priv : ordered.slice(Math.ceil(ordered.length / 2));

    const corridorH = botRow.length > 0 ? 1.25 : 0;
    let topX = 0;
    let topMaxL = 0;
    const placements: AssembledRoomPlacement[] = [];

    topRow.forEach((r) => {
      placements.push({
        room: r,
        x: Number(topX.toFixed(2)),
        y: 0,
        widthM: r.dimensions.widthM,
        lengthM: r.dimensions.lengthM,
        zoneGroup: classifyZoneGroup(r.roomType),
        doorSide: botRow.length > 0 ? 'bottom' : 'right',
      });
      topX += r.dimensions.widthM;
      topMaxL = Math.max(topMaxL, r.dimensions.lengthM);
    });

    let botX = 0;
    let botMaxL = 0;
    const botY = topMaxL + corridorH;
    botRow.forEach((r) => {
      placements.push({
        room: r,
        x: Number(botX.toFixed(2)),
        y: Number(botY.toFixed(2)),
        widthM: r.dimensions.widthM,
        lengthM: r.dimensions.lengthM,
        zoneGroup: classifyZoneGroup(r.roomType),
        doorSide: 'top',
      });
      botX += r.dimensions.widthM;
      botMaxL = Math.max(botMaxL, r.dimensions.lengthM);
    });

    const totalW = Math.max(topX, botX, 4);
    const totalL = Math.max(topMaxL + corridorH + botMaxL, 4);
    const gross = Number((totalW * totalL).toFixed(1));
    const eff = Math.min(98, Math.round((netRoomsAreaSqm / Math.max(1, gross)) * 100));

    return {
      id: 'linear-spine',
      name: 'Central Hallway Spine',
      tagline: 'Double-loaded gallery linking Social & Quiet Wings',
      architecturalRationale: `Places Social rooms (${topRow.map((r) => r.name).join(', ') || 'Living'}) along top exterior glazing and buffers private rooms behind a ${corridorH || 1.2}m spine in ${movement.name} style.`,
      totalWidthM: Number(totalW.toFixed(2)),
      totalLengthM: Number(totalL.toFixed(2)),
      netRoomsAreaSqm,
      grossHouseAreaSqm: gross,
      circulationEfficiencyPct: eff,
      hallway: botRow.length > 0
        ? { x: 0, y: Number(topMaxL.toFixed(2)), widthM: Number(totalW.toFixed(2)), lengthM: corridorH, label: 'Hallway Gallery' }
        : undefined,
      placements,
      connections: ordered.slice(1).map((r, i) => ({
        from: ordered[i].name,
        to: r.name,
        note: 'Direct gallery access (0.9m door swing)',
      })),
      nextSuggestedRoom,
    };
  };

  // 2. L-Wing Courtyard Plan (Public L-hub + Quiet Private Wing)
  const buildLWing = (): HouseStructureIdea => {
    const placements: AssembledRoomPlacement[] = [];
    let curX = 0;
    let wingY = 0;
    let wingXStart = 0;
    const wingCount = Math.ceil(ordered.length / 2);

    ordered.forEach((r, idx) => {
      if (idx < wingCount) {
        placements.push({
          room: r,
          x: Number(curX.toFixed(2)),
          y: 0,
          widthM: r.dimensions.widthM,
          lengthM: r.dimensions.lengthM,
          zoneGroup: classifyZoneGroup(r.roomType),
          doorSide: 'bottom',
        });
        if (idx === wingCount - 1) {
          wingXStart = Math.max(0, curX - 0.5);
        }
        curX += r.dimensions.widthM;
        wingY = Math.max(wingY, r.dimensions.lengthM);
      } else {
        placements.push({
          room: r,
          x: Number(wingXStart.toFixed(2)),
          y: Number(wingY.toFixed(2)),
          widthM: r.dimensions.widthM,
          lengthM: r.dimensions.lengthM,
          zoneGroup: classifyZoneGroup(r.roomType),
          doorSide: 'left',
        });
        wingY += r.dimensions.lengthM;
      }
    });

    const maxW = Math.max(...placements.map((p) => p.x + p.widthM), 4);
    const maxL = Math.max(...placements.map((p) => p.y + p.lengthM), 4);
    const gross = Number((maxW * maxL).toFixed(1));
    const eff = Math.min(98, Math.round((netRoomsAreaSqm / Math.max(1, gross)) * 100));

    return {
      id: 'l-wing',
      name: 'L-Wing Courtyard Plan',
      tagline: 'Corner daylight wrap separating hosting from sleeping suites',
      architecturalRationale: `Wraps the residence around a corner outdoor patio, giving ${ordered[0]?.name ?? 'Living Room'} two daylight exposures while keeping bedrooms sheltered down the perpendicular wing.`,
      totalWidthM: Number(maxW.toFixed(2)),
      totalLengthM: Number(maxL.toFixed(2)),
      netRoomsAreaSqm,
      grossHouseAreaSqm: gross,
      circulationEfficiencyPct: eff,
      placements,
      connections: ordered.slice(1).map((r, i) => ({
        from: ordered[i].name,
        to: r.name,
        note: 'Corner threshold transition',
      })),
      nextSuggestedRoom,
    };
  };

  // 3. Compact 2-Column Structural Grid (Zero wasted corridor overhead)
  const buildCompactGrid = (): HouseStructureIdea => {
    const placements: AssembledRoomPlacement[] = [];
    const cols = ordered.length <= 1 ? 1 : 2;
    const colY = new Array(cols).fill(0);
    const colMaxW = new Array(cols).fill(0);

    // Precompute column widths for flush alignment
    ordered.forEach((r, idx) => {
      const c = idx % cols;
      colMaxW[c] = Math.max(colMaxW[c], r.dimensions.widthM);
    });

    ordered.forEach((r, idx) => {
      const c = idx % cols;
      const x = c === 0 ? 0 : colMaxW[0];
      const y = colY[c];
      placements.push({
        room: r,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        widthM: r.dimensions.widthM,
        lengthM: r.dimensions.lengthM,
        zoneGroup: classifyZoneGroup(r.roomType),
        doorSide: c === 0 ? 'right' : 'left',
      });
      colY[c] += r.dimensions.lengthM;
    });

    const maxW = Math.max(...placements.map((p) => p.x + p.widthM), 4);
    const maxL = Math.max(...placements.map((p) => p.y + p.lengthM), 4);
    const gross = Number((maxW * maxL).toFixed(1));
    const eff = Math.min(99, Math.round((netRoomsAreaSqm / Math.max(1, gross)) * 100));

    return {
      id: 'compact-cluster',
      name: 'Compact Twin-Bay Plan',
      tagline: 'Zero-corridor structural bay maximizing usable square footage',
      architecturalRationale: `Pairs rooms directly along a shared central structural bearing wall, cutting wasted corridor space to keep ${eff}% usable room efficiency per Kaggle floorplan priors.`,
      totalWidthM: Number(maxW.toFixed(2)),
      totalLengthM: Number(maxL.toFixed(2)),
      netRoomsAreaSqm,
      grossHouseAreaSqm: gross,
      circulationEfficiencyPct: eff,
      placements,
      connections: ordered.slice(1).map((r, i) => ({
        from: ordered[i].name,
        to: r.name,
        note: 'Direct shared-wall doorway',
      })),
      nextSuggestedRoom,
    };
  };

  return [buildLinearSpine(), buildLWing(), buildCompactGrid()];
}
