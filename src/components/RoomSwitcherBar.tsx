import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../app/components/Modal';
import { Pill } from '../app/components/Pill';
import { useProject } from '../context/ProjectContext';
import { getMovementById } from '../data/movements';
import type { RoomType } from '../types/roomfit';
import { HouseStructurePlanner } from './HouseStructurePlanner';
import { Slab } from './Slab';

interface RoomSwitcherBarProps {
  compact?: boolean;
  onRoomChange?: (roomId: string) => void;
}

const QUICK_ADD_TYPES: Array<{ roomType: RoomType; label: string }> = [
  { roomType: 'living', label: 'Living Room' },
  { roomType: 'bedroom', label: 'Bedroom' },
  { roomType: 'kitchen', label: 'Kitchen' },
  { roomType: 'dining', label: 'Dining Room' },
  { roomType: 'study', label: 'Study / Office' },
  { roomType: 'vanity-dressing', label: 'Vanity & Dressing' },
];

export const RoomSwitcherBar: React.FC<RoomSwitcherBarProps> = ({
  compact = false,
  onRoomChange,
}) => {
  const navigate = useNavigate();
  const {
    state,
    activeRoom,
    selectActiveRoom,
    addRoomZone,
    deleteRoomZone,
    splitActiveRoomIntoSubRooms,
  } = useProject();

  const [houseModalOpen, setHouseModalOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [newRoomType, setNewRoomType] = useState<RoomType>('bedroom');
  const [newRoomName, setNewRoomName] = useState('Guest Bedroom');

  const rooms = state.rooms && state.rooms.length > 0 ? state.rooms : [];

  const handleSelectRoom = (roomId: string) => {
    selectActiveRoom(roomId);
    onRoomChange?.(roomId);
  };

  return (
    <>
      <div
        className={`rounded-[3px] border border-rf-line bg-white ${
          compact ? 'px-3 py-2' : 'px-4 py-2.5'
        } shadow-[0_1px_0_rgba(30,36,34,0.04)]`}
        data-testid="room-switcher-bar"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Room Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-rf-muted mr-1">
              Separate Rooms ({rooms.length}):
            </span>
            {rooms.map((room, idx) => {
              const isSel = activeRoom?.id === room.id;
              const move = getMovementById(room.selectedMovementId);
              return (
                <div key={room.id} className="inline-flex items-center group">
                  <button
                    type="button"
                    onClick={() => handleSelectRoom(room.id)}
                    data-testid={`room-tab-${idx + 1}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[3px] border text-xs transition-all ${
                      isSel
                        ? 'bg-rf-ink text-white border-rf-ink font-semibold shadow-sm'
                        : 'bg-rf-paper/70 text-rf-ink border-rf-line hover:border-rf-ink/60'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-mono font-bold ${
                        isSel ? 'bg-rf-sun text-rf-ink' : 'bg-white text-rf-ink border border-rf-line'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="truncate max-w-[130px]">{room.name}</span>
                    <span
                      className={`text-[10px] font-mono ${
                        isSel ? 'text-white/75' : 'text-rf-muted'
                      }`}
                    >
                      {room.dimensions.widthM.toFixed(1)}×{room.dimensions.lengthM.toFixed(1)}m
                    </span>
                    <span
                      className="w-2 h-2 rounded-full border border-white/50 shrink-0"
                      style={{ backgroundColor: move.palette.accent }}
                      title={`Style: ${move.name}`}
                    />
                  </button>
                  {rooms.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteRoomZone(room.id)}
                      title={`Remove ${room.name}`}
                      className="ml-0.5 px-1 py-1 text-[10px] text-rf-muted hover:text-rf-danger rounded"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* House Builder & Progressive Upload Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {rooms.length === 1 && (
              <button
                type="button"
                data-testid="split-room-btn"
                onClick={() => splitActiveRoomIntoSubRooms(2)}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-[3px] border border-rf-line bg-rf-paper hover:border-rf-ink text-rf-ink transition-colors"
                title="If your floor plan has multiple rooms, separate them for individual precision editing"
              >
                Split Into 2 Rooms
              </button>
            )}

            <button
              type="button"
              data-testid="quick-add-room-toggle"
              onClick={() => setQuickAddOpen((v) => !v)}
              className="px-2.5 py-1.5 text-[11px] font-semibold rounded-[3px] border border-rf-line bg-white hover:border-rf-ink text-rf-ink transition-colors"
            >
              + Quick Room
            </button>

            <button
              type="button"
              data-testid="upload-next-room-btn"
              onClick={() => navigate('/app/new?mode=add-room')}
              className="px-2.5 py-1.5 text-[11px] font-semibold rounded-[3px] border border-rf-ink/40 bg-rf-accent-soft text-rf-ink hover:border-rf-ink transition-colors"
            >
              + Upload Room #{rooms.length + 1}
            </button>

            <Slab
              type="button"
              size="sm"
              variant="primary"
              data-testid="open-house-builder-btn"
              onClick={() => setHouseModalOpen(true)}
            >
              Build House ({rooms.length} {rooms.length === 1 ? 'Room' : 'Rooms'})
            </Slab>
          </div>
        </div>

        {/* Inline Quick-Add Room Bar */}
        {quickAddOpen && (
          <div className="mt-2.5 pt-2.5 border-t border-rf-line flex flex-wrap items-end gap-2">
            <div>
              <label className="block font-mono text-[10px] uppercase text-rf-muted mb-1">
                Room Type
              </label>
              <select
                value={newRoomType}
                onChange={(e) => {
                  const nextType = e.target.value as RoomType;
                  setNewRoomType(nextType);
                  const presetLabel =
                    QUICK_ADD_TYPES.find((t) => t.roomType === nextType)?.label ?? 'Room';
                  setNewRoomName(presetLabel);
                }}
                className="text-xs rounded-[3px] border-rf-line bg-white py-1.5 px-2"
              >
                {QUICK_ADD_TYPES.map((t) => (
                  <option key={t.roomType} value={t.roomType}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase text-rf-muted mb-1">
                Room Name
              </label>
              <input
                type="text"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                className="text-xs rounded-[3px] border-rf-line bg-white py-1.5 px-2.5 w-44"
                placeholder="e.g. Primary Bedroom"
              />
            </div>
            <Slab
              type="button"
              size="sm"
              onClick={() => {
                addRoomZone({ name: newRoomName, roomType: newRoomType });
                setQuickAddOpen(false);
              }}
            >
              Add to House
            </Slab>
            <button
              type="button"
              onClick={() => setQuickAddOpen(false)}
              className="text-xs text-rf-muted px-2 py-1.5 hover:text-rf-ink"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Interactive Whole-House Structure Modal */}
      <Modal
        open={houseModalOpen}
        onClose={() => setHouseModalOpen(false)}
        title="Whole-House Structure & Architectural Layouts"
        subtitle="AI connects every uploaded & edited room into a cohesive residence plan with hallway spines, wing zoning, and circulation links."
        maxWidthClass="max-w-[980px]"
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            <div className="flex items-center gap-2">
              <Pill variant="good">HF Dynamics Calibrated</Pill>
              <span className="text-xs text-rf-muted">
                Active: <strong>{activeRoom?.name ?? 'Room'}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Slab
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setHouseModalOpen(false);
                  navigate('/app/new?mode=add-room');
                }}
              >
                + Upload Next Room
              </Slab>
              <Slab type="button" size="sm" onClick={() => setHouseModalOpen(false)}>
                Edit Selected Room
              </Slab>
            </div>
          </div>
        }
      >
        <HouseStructurePlanner onSelectRoom={() => setHouseModalOpen(false)} />
      </Modal>
    </>
  );
};
