import React, { Suspense, lazy, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProject } from '../context/ProjectContext';
import { getMovementById } from '../data/movements';
import type { PlacedFurnitureItem, RoomType } from '../types/roomfit';
import { assembleHouseLayouts, type HouseStructureIdea } from '../utils/houseBuilder';
import { ROOM_SHAPE_PRESETS } from '../utils/roomShape';
import { Pill } from '../app/components/Pill';
import { Slab } from './Slab';

const LazyRoomScene = lazy(() => import('./3d/RoomScene'));

interface HouseStructurePlannerProps {
  compact?: boolean;
  onSelectRoom?: (roomId: string) => void;
}

const ROOM_TYPE_BADGE: Record<RoomType, string> = {
  living: 'Social',
  dining: 'Dining',
  kitchen: 'Kitchen',
  bedroom: 'Private',
  study: 'Study',
  'vanity-dressing': 'Dressing',
  studio: 'Studio',
};

function renderMiniFurnitureSvg(
  item: PlacedFurnitureItem,
  originX: number,
  originY: number,
  scale: number,
  fill: string,
  stroke: string
) {
  const cx = (originX + item.x) * scale;
  const cy = (originY + item.y) * scale;
  const w = Math.max(6, item.widthM * scale);
  const d = Math.max(6, item.depthM * scale);
  const itemFill = item.customColors?.primary ?? fill;
  const itemStroke = item.customColors?.wood ?? stroke;
  const vtag = (item.variantTag ?? '').toLowerCase();
  const isRoundOrOval =
    vtag === 'round' ||
    vtag === 'round-marble' ||
    vtag === 'oval' ||
    vtag === 'pedestal-oval' ||
    vtag === 'pedestal' ||
    vtag === 'nested';

  return (
    <g key={item.id} transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${item.rotation})`}>
      {isRoundOrOval || item.shape === 'plant' ? (
        <ellipse
          cx={0}
          cy={0}
          rx={(w / 2).toFixed(1)}
          ry={(d / 2).toFixed(1)}
          fill={itemFill}
          fillOpacity={0.92}
          stroke={itemStroke}
          strokeWidth={1.15}
        />
      ) : (
        <rect
          x={(-w / 2).toFixed(1)}
          y={(-d / 2).toFixed(1)}
          width={w.toFixed(1)}
          height={d.toFixed(1)}
          rx={vtag === 'curved' ? Math.max(4, d * 0.35) : 2}
          fill={itemFill}
          fillOpacity={0.92}
          stroke={itemStroke}
          strokeWidth={1.15}
        />
      )}
      {item.shape === 'sofa' && (
        <rect
          x={(-w / 2).toFixed(1)}
          y={(-d / 2).toFixed(1)}
          width={w.toFixed(1)}
          height={Math.max(3, d * 0.28).toFixed(1)}
          rx={1.5}
          fill={stroke}
          fillOpacity={0.28}
        />
      )}
      {item.shape === 'bed' && (
        <>
          <rect
            x={(-w * 0.42).toFixed(1)}
            y={(-d * 0.44).toFixed(1)}
            width={(w * 0.36).toFixed(1)}
            height={(d * 0.22).toFixed(1)}
            rx={1.5}
            fill="#FFFFFF"
            fillOpacity={0.85}
          />
          <rect
            x={(w * 0.06).toFixed(1)}
            y={(-d * 0.44).toFixed(1)}
            width={(w * 0.36).toFixed(1)}
            height={(d * 0.22).toFixed(1)}
            rx={1.5}
            fill="#FFFFFF"
            fillOpacity={0.85}
          />
        </>
      )}
    </g>
  );
}

export const HouseStructurePlanner: React.FC<HouseStructurePlannerProps> = ({
  compact = false,
  onSelectRoom,
}) => {
  const navigate = useNavigate();
  const {
    state,
    activeRoom,
    selectedMovement,
    selectActiveRoom,
    addRoomZone,
    reshapeActiveRoom,
    selectMovement,
    requestRedesignProposal,
    applyRedesignProposal,
    reoptimizeEditor,
  } = useProject();
  const rooms = state.rooms && state.rooms.length > 0 ? state.rooms : [];

  const ideas = useMemo(
    () => assembleHouseLayouts(rooms, selectedMovement),
    [rooms, selectedMovement]
  );

  const [selectedIdeaId, setSelectedIdeaId] = useState<HouseStructureIdea['id']>('linear-spine');
  const [houseView, setHouseView] = useState<'2d' | 'realistic' | 'walkthrough'>('2d');
  const activeIdea = ideas.find((i) => i.id === selectedIdeaId) ?? ideas[0];

  if (!activeIdea) return null;

  const padM = 0.8;
  const vbW = 760;
  const vbH = compact ? 380 : 460;
  const worldW = Math.max(4, activeIdea.totalWidthM + padM * 2);
  const worldH = Math.max(4, activeIdea.totalLengthM + padM * 2);
  const pxPerM = Math.min((vbW - 40) / worldW, (vbH - 44) / worldH);
  const offsetPxX = (vbW - activeIdea.totalWidthM * pxPerM) / 2;
  const offsetPxY = (vbH - activeIdea.totalLengthM * pxPerM) / 2;

  return (
    <div className="space-y-4">
      {/* Architecture Idea Switcher Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {ideas.map((idea) => {
          const isSel = idea.id === activeIdea.id;
          return (
            <button
              key={idea.id}
              type="button"
              onClick={() => setSelectedIdeaId(idea.id)}
              data-testid={`house-idea-${idea.id}`}
              className={`text-left rounded-[3px] border p-3 transition-all ${
                isSel
                  ? 'border-rf-ink bg-rf-sun/20 ring-2 ring-rf-ink/20'
                  : 'border-rf-line bg-white hover:border-rf-ink/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-rf-ink">{idea.name}</span>
                <Pill variant={isSel ? 'good' : 'neutral'}>{idea.circulationEfficiencyPct}% Eff.</Pill>
              </div>
              <p className="text-[11px] font-medium text-rf-ink/80 mt-0.5">{idea.tagline}</p>
              <p className="text-[10px] font-mono text-rf-muted mt-1.5">
                {idea.totalWidthM}m × {idea.totalLengthM}m · Net {idea.netRoomsAreaSqm}m² / Gross{' '}
                {idea.grossHouseAreaSqm}m²
              </p>
            </button>
          );
        })}
      </div>

      {/* Connected Whole-House Architectural Blueprint */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_290px] gap-4 items-start">
        <div className="rounded-[3px] border border-rf-line bg-rf-paper p-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-rf-muted">
                Assembled Residence Plan · {rooms.length} Room{rooms.length === 1 ? '' : 's'} Connected
              </p>
              <p className="text-xs text-rf-ink font-medium">{activeIdea.architecturalRationale}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHouseView('2d')}
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                  houseView === '2d' ? 'bg-rf-ink text-white border-rf-ink' : 'bg-white text-rf-ink border-rf-line'
                }`}
              >
                2D House
              </button>
              <button
                type="button"
                onClick={() => setHouseView('realistic')}
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                  houseView === 'realistic' ? 'bg-rf-ink text-white border-rf-ink' : 'bg-white text-rf-ink border-rf-line'
                }`}
              >
                3D Dollhouse &amp; Roof
              </button>
              <button
                type="button"
                onClick={() => setHouseView('walkthrough')}
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                  houseView === 'walkthrough' ? 'bg-rf-forest text-white border-rf-ink' : 'bg-white text-rf-ink border-rf-line'
                }`}
              >
                Walk House
              </button>
            </div>
          </div>

          {houseView === 'realistic' || houseView === 'walkthrough' ? (
            <div className="w-full h-[460px] rounded-[2px] border border-rf-line overflow-hidden">
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center font-mono text-xs text-rf-muted bg-[#FAF7F2]">
                    Loading 3D Whole House Dollhouse…
                  </div>
                }
              >
                <LazyRoomScene
                  dimensions={activeRoom?.dimensions ?? rooms[0]?.dimensions ?? { widthM: 4.8, lengthM: 3.9, heightM: 2.8 }}
                  openings={activeRoom?.openings ?? rooms[0]?.openings ?? []}
                  items={activeRoom?.editorItems ?? rooms[0]?.editorItems ?? []}
                  movement={selectedMovement}
                  wallColorOverride={state.wallColorOverride}
                  floorFinishOverride={state.floorFinishOverride}
                  mode={houseView}
                  onModeChange={(m) => setHouseView(m)}
                  housePlacements={activeIdea.placements}
                  activeRoomId={activeRoom?.id}
                  rooms={rooms}
                  onSelectRoom={(rmId) => {
                    selectActiveRoom(rmId);
                    onSelectRoom?.(rmId);
                  }}
                  onReshapeRoom={reshapeActiveRoom}
                  onQuickAddRoom={(rt, label) => addRoomZone({ roomType: rt, name: label })}
                  onSelectMovementId={(mvId) => selectMovement(mvId)}
                  onTriggerRedesign={async (prompt) => {
                    const prop = await requestRedesignProposal(prompt);
                    applyRedesignProposal(prop);
                  }}
                  onAutoArrange={reoptimizeEditor}
                />
              </Suspense>
            </div>
          ) : (
            <svg
            viewBox={`0 0 ${vbW} ${vbH}`}
            className="w-full h-auto rounded-[2px] border border-rf-line bg-[#FAF7F2]"
            data-testid="house-structure-svg"
          >
            <defs>
              <pattern
                id="house-meter-grid"
                width={pxPerM}
                height={pxPerM}
                patternUnits="userSpaceOnUse"
                x={offsetPxX}
                y={offsetPxY}
              >
                <path
                  d={`M ${pxPerM} 0 L 0 0 0 ${pxPerM}`}
                  fill="none"
                  stroke="#E5DFD2"
                  strokeWidth="0.7"
                />
              </pattern>
            </defs>

            <rect width={vbW} height={vbH} fill="#FAF7F2" />
            <rect width={vbW} height={vbH} fill="url(#house-meter-grid)" />

            {/* North & Daylight indicator */}
            <g transform="translate(26, 26)">
              <circle cx="0" cy="0" r="14" fill="#FFFFFF" stroke="#1E2422" strokeWidth="1.2" />
              <path d="M0,-10 L4,4 L0,1 L-4,4 Z" fill="#1E2422" />
              <text x="0" y="23" textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill="#5E6763">
                DAYLIGHT N
              </text>
            </g>

            <g transform={`translate(${offsetPxX.toFixed(1)}, ${offsetPxY.toFixed(1)})`}>
              {/* Exterior overall footprint slab shadow */}
              <rect
                x={-4}
                y={-4}
                width={activeIdea.totalWidthM * pxPerM + 8}
                height={activeIdea.totalLengthM * pxPerM + 8}
                fill="#EDE8DC"
                stroke="#1E2422"
                strokeWidth="3.2"
                rx="2"
              />

              {/* Central Hallway / Gallery Spine */}
              {activeIdea.hallway && (
                <g>
                  <rect
                    x={activeIdea.hallway.x * pxPerM}
                    y={activeIdea.hallway.y * pxPerM}
                    width={activeIdea.hallway.widthM * pxPerM}
                    height={activeIdea.hallway.lengthM * pxPerM}
                    fill="#F4F0E6"
                    stroke="#8A8273"
                    strokeWidth="1.2"
                    strokeDasharray="5 4"
                  />
                  <text
                    x={(activeIdea.hallway.x + activeIdea.hallway.widthM / 2) * pxPerM}
                    y={(activeIdea.hallway.y + activeIdea.hallway.lengthM / 2) * pxPerM + 3}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="monospace"
                    fill="#5E6763"
                  >
                    {activeIdea.hallway.label} ({activeIdea.hallway.lengthM}m Spine)
                  </text>
                </g>
              )}

              {/* Individual Room Cells */}
              {activeIdea.placements.map((p) => {
                const move = getMovementById(p.room.selectedMovementId);
                const rx = p.x * pxPerM;
                const ry = p.y * pxPerM;
                const rw = p.widthM * pxPerM;
                const rl = p.lengthM * pxPerM;
                const isSelected = activeRoom?.id === p.room.id;

                const doorX =
                  p.doorSide === 'bottom'
                    ? rx + rw * 0.45
                    : p.doorSide === 'top'
                    ? rx + rw * 0.45
                    : p.doorSide === 'left'
                    ? rx
                    : rx + rw;
                const doorY =
                  p.doorSide === 'bottom'
                    ? ry + rl
                    : p.doorSide === 'top'
                    ? ry
                    : ry + rl * 0.45;
                const doorSpan = Math.min(26, Math.max(14, pxPerM * 0.85));

                return (
                  <g
                    key={p.room.id}
                    onClick={() => {
                      selectActiveRoom(p.room.id);
                      onSelectRoom?.(p.room.id);
                    }}
                    style={{ cursor: 'pointer' }}
                    data-testid={`house-room-cell-${p.room.id}`}
                  >
                    {p.room.dimensions.polygon && p.room.dimensions.polygon.length >= 3 ? (
                      <polygon
                        points={p.room.dimensions.polygon
                          .map((pt) => `${(rx + pt.x * pxPerM).toFixed(1)},${(ry + pt.y * pxPerM).toFixed(1)}`)
                          .join(' ')}
                        fill={move.palette.floor}
                        fillOpacity={isSelected ? 0.96 : 0.78}
                        stroke={isSelected ? '#166534' : '#1E2422'}
                        strokeWidth={isSelected ? 3 : 2}
                      />
                    ) : (
                      <rect
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rl}
                        fill={move.palette.floor}
                        fillOpacity={isSelected ? 0.96 : 0.78}
                        stroke={isSelected ? '#166534' : '#1E2422'}
                        strokeWidth={isSelected ? 3 : 2}
                      />
                    )}

                    {/* Scaled furniture outlines inside the assembled house */}
                    {p.room.editorItems.map((it) =>
                      renderMiniFurnitureSvg(
                        it,
                        p.x,
                        p.y,
                        pxPerM,
                        move.palette.primary,
                        move.palette.ink
                      )
                    )}

                    {/* Door threshold & swing arc */}
                    <circle cx={doorX} cy={doorY} r="3.2" fill="#166534" />
                    <path
                      d={`M ${doorX} ${doorY} Q ${doorX + doorSpan * 0.7} ${
                        doorY + (p.doorSide === 'top' ? doorSpan * 0.7 : -doorSpan * 0.7)
                      } ${doorX + doorSpan} ${doorY}`}
                      fill="none"
                      stroke="#166534"
                      strokeWidth="1"
                      strokeDasharray="3 2"
                    />

                    {/* Label pill clipped neatly inside room cell */}
                    <rect
                      x={rx + 4}
                      y={ry + 4}
                      width={Math.max(36, Math.min(rw - 8, 158))}
                      height={26}
                      rx={3}
                      fill={isSelected ? '#1E2422' : '#FFFFFF'}
                      fillOpacity={0.94}
                      stroke="#1E2422"
                      strokeWidth="0.9"
                    />
                    <text
                      x={rx + 9}
                      y={ry + 15.5}
                      fontSize={rw < 105 ? '9' : '10.5'}
                      fontWeight="bold"
                      fontFamily="sans-serif"
                      fill={isSelected ? '#FFFFFF' : '#1E2422'}
                    >
                      {p.room.name.slice(0, rw < 105 ? 11 : 19)}
                    </text>
                    <text
                      x={rx + 9}
                      y={ry + 25.5}
                      fontSize="8.2"
                      fontFamily="monospace"
                      fill={isSelected ? '#D1FAE5' : '#5E6763'}
                    >
                      {p.widthM.toFixed(1)}×{p.lengthM.toFixed(1)}m{rw >= 115 ? ` · ${move.name.slice(0, 10)}` : ''}
                    </text>
                  </g>
                );
              })}

              {/* Exterior span ruler */}
              <g transform={`translate(0, ${(activeIdea.totalLengthM * pxPerM + 18).toFixed(1)})`}>
                <line
                  x1="0"
                  y1="0"
                  x2={activeIdea.totalWidthM * pxPerM}
                  y2="0"
                  stroke="#1E2422"
                  strokeWidth="1.2"
                />
                <text
                  x={(activeIdea.totalWidthM * pxPerM) / 2}
                  y="13"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontFamily="monospace"
                  fill="#1E2422"
                >
                  Total Residence Span: {activeIdea.totalWidthM.toFixed(1)}m ×{' '}
                  {activeIdea.totalLengthM.toFixed(1)}m ({activeIdea.grossHouseAreaSqm} m²)
                </text>
              </g>
            </g>
          </svg>
          )}
        </div>

        {/* Right Sidebar: Reshape Room & Progressive House Builder */}
        <div className="space-y-3">
          {activeRoom && (
            <div className="rounded-[3px] border border-rf-line bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-rf-muted">
                  Reshape {activeRoom.name}
                </span>
                <span className="font-mono text-[10px] text-rf-ink font-bold">
                  {activeRoom.dimensions.widthM.toFixed(1)}×{activeRoom.dimensions.lengthM.toFixed(1)}m
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {ROOM_SHAPE_PRESETS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => reshapeActiveRoom({ shapePreset: sp.id })}
                    className={`px-2 py-0.5 rounded-[3px] border font-mono text-[10px] font-semibold cursor-pointer ${
                      (activeRoom.dimensions.shapePreset ?? 'rectangle') === sp.id
                        ? 'bg-rf-ink text-white border-rf-ink'
                        : 'bg-rf-paper text-rf-ink border-rf-line'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                <label className="flex flex-col gap-0.5">
                  <span>Width ({activeRoom.dimensions.widthM.toFixed(1)}m)</span>
                  <input
                    type="range"
                    min={2.4}
                    max={10.5}
                    step={0.1}
                    value={activeRoom.dimensions.widthM}
                    onChange={(e) => reshapeActiveRoom({ widthM: Number(e.target.value) })}
                    className="accent-[#2D5A52]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Length ({activeRoom.dimensions.lengthM.toFixed(1)}m)</span>
                  <input
                    type="range"
                    min={2.4}
                    max={10.5}
                    step={0.1}
                    value={activeRoom.dimensions.lengthM}
                    onChange={(e) => reshapeActiveRoom({ lengthM: Number(e.target.value) })}
                    className="accent-[#2D5A52]"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="rounded-[3px] border border-rf-line bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-rf-muted">
                Progressive House Builder
              </span>
              <Pill variant="good">{rooms.length} Rooms</Pill>
            </div>
            <p className="text-xs text-rf-ink font-semibold">
              Next AI Suggested Room: {activeIdea.nextSuggestedRoom.label}
            </p>
            <p className="text-[11px] text-rf-muted leading-relaxed">
              {activeIdea.nextSuggestedRoom.reason}
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <Slab
                type="button"
                size="sm"
                variant="primary"
                data-testid="house-upload-next-room"
                onClick={() =>
                  navigate(`/app/new?mode=add-room&roomType=${activeIdea.nextSuggestedRoom.roomType}`)
                }
              >
                + Upload {activeIdea.nextSuggestedRoom.label} Image
              </Slab>
              <button
                type="button"
                data-testid="house-quick-add-next-room"
                onClick={() =>
                  addRoomZone({
                    name: activeIdea.nextSuggestedRoom.label,
                    roomType: activeIdea.nextSuggestedRoom.roomType,
                  })
                }
                className="w-full py-2 px-3 text-xs font-semibold rounded-[3px] border border-rf-line bg-rf-paper hover:border-rf-ink text-rf-ink transition-colors"
              >
                + Quick-Create {activeIdea.nextSuggestedRoom.label} Now
              </button>
            </div>
          </div>

          <div className="rounded-[3px] border border-rf-line bg-white p-3.5 space-y-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-rf-muted block">
              Rooms & Zone Circulation ({activeIdea.placements.length})
            </span>
            <div className="space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
              {activeIdea.placements.map((p, idx) => {
                const move = getMovementById(p.room.selectedMovementId);
                const isSel = activeRoom?.id === p.room.id;
                return (
                  <button
                    key={p.room.id}
                    type="button"
                    onClick={() => {
                      selectActiveRoom(p.room.id);
                      onSelectRoom?.(p.room.id);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-[2px] border text-xs transition-colors ${
                      isSel
                        ? 'border-rf-ink bg-rf-sun/15 font-semibold'
                        : 'border-rf-line/70 hover:border-rf-ink/50 bg-rf-paper/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-rf-ink">
                        {idx + 1}. {p.room.name}
                      </span>
                      <span className="text-[10px] font-mono text-rf-muted shrink-0">
                        {ROOM_TYPE_BADGE[p.room.roomType]}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-rf-muted mt-0.5">
                      {p.widthM.toFixed(1)}×{p.lengthM.toFixed(1)}m · {p.room.editorItems.length}{' '}
                      items · {move.name}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeIdea.connections.length > 0 && (
              <div className="pt-2 border-t border-rf-line space-y-1">
                <span className="font-mono text-[9.5px] uppercase tracking-wider text-rf-muted block">
                  Structural Doorways
                </span>
                {activeIdea.connections.map((c, idx) => (
                  <p key={idx} className="text-[10.5px] text-rf-ink/85">
                    • <span className="font-semibold">{c.from}</span> →{' '}
                    <span className="font-semibold">{c.to}</span>: {c.note}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
