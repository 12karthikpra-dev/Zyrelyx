import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiClient } from '../api/client';
import { MovementSelector } from '../components/MovementSelector';
import { Slab } from '../components/Slab';
import { useProject } from '../context/ProjectContext';
import { useStudioSession } from './StudioSessionContext';
import { DashboardIcon } from './components/DashboardIcon';
import { Pill } from './components/Pill';
import { useTransition } from './motion/TransitionProvider';
import { useMotionMode } from './stage/MotionMode';

export const TopBar: React.FC<{ onOpenMobileMenu: () => void }> = ({ onOpenMobileMenu }) => {
  const location = useLocation();
  const { state, selectedMovement, canUndo, canRedo, undo, redo, renameProject } = useProject();
  const { saveStatus, setCommandOpen, movementModalOpen, setMovementModalOpen } = useStudioSession();
  const { motionMode, cycleMotionMode } = useMotionMode();
  const { go } = useTransition();

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(state.projectName);
  const [activeAiNames, setActiveAiNames] = useState<string[]>([]);

  useEffect(() => {
    setDraftName(state.projectName);
  }, [state.projectName]);

  useEffect(() => {
    let mounted = true;
    apiClient
      .getIntegrationsHealth()
      .then((res) => {
        if (!mounted || !res.integrations?.providers) return;
        const connected = res.integrations.providers
          .filter((p) => p.configured)
          .map((p) => (p.id === 'gemini' ? 'Gemini' : p.id === 'polyhaven' ? 'PolyHaven' : p.id === 'huggingface' ? 'HF' : p.id === 'tripo' ? 'Tripo' : p.id))
          .slice(0, 4);
        setActiveAiNames(connected);
      })
      .catch(() => null);
    return () => {
      mounted = false;
    };
  }, []);

  const inEditor = location.pathname.endsWith('/editor');
  const inProjectsHome = location.pathname === '/app';

  const commitName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== state.projectName) {
      renameProject(trimmed);
    } else {
      setDraftName(state.projectName);
    }
  };

  const saveLabel =
    saveStatus === 'saving'
      ? 'Saving…'
      : saveStatus === 'offline'
      ? 'Offline save'
      : saveStatus === 'error'
      ? 'Save issue'
      : 'Saved';

  const saveVariant =
    saveStatus === 'saving'
      ? 'info'
      : saveStatus === 'offline'
      ? 'warn'
      : saveStatus === 'error'
      ? 'bad'
      : 'good';

  const motionLabel =
    motionMode === 'full' ? 'Motion: Full' : motionMode === 'calm' ? 'Motion: Calm' : 'Motion: Off';

  const glassChipStyle: React.CSSProperties = {
    backgroundColor: 'color-mix(in srgb, var(--rf-cream) 58%, transparent)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    borderColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)',
  };

  return (
    <header className="h-[52px] shrink-0 flex items-center justify-between gap-2 px-1 sm:px-2 bg-transparent">
      {/* Left: Mobile Menu Pill + Ink Project Name directly on teal desk */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden px-3 h-9 rounded-[8px] border-[1.5px] font-mono text-[12px] font-semibold text-app-line cursor-pointer shrink-0"
          style={glassChipStyle}
        >
          Menu
        </button>

        {inProjectsHome ? (
          <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-app-line font-semibold">
            LAYR Studio
          </span>
        ) : editingName ? (
          <input
            type="text"
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraftName(state.projectName);
                setEditingName(false);
              }
            }}
            aria-label="Project name"
            className="font-display text-[17px] font-bold text-app-line bg-rf-white border-[1.5px] border-rf-ink rounded-[8px] px-2.5 py-0.5 max-w-[220px] outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingName(true)}
            title="Click to rename project"
            className="group flex items-center gap-1.5 text-left min-w-0 cursor-pointer rounded-[8px] px-2 py-1 hover:bg-rf-white/35 transition-colors"
          >
            <span className="font-display text-[17px] font-bold text-app-line truncate max-w-[160px] sm:max-w-[260px]">
              {state.projectName}
            </span>
            <DashboardIcon
              name="editor"
              size={13}
              className="opacity-45 group-hover:opacity-90 transition-opacity"
            />
          </button>
        )}
      </div>

      {/* Right: Editor Undo/Redo, Translucent Movement Chip, Motion Mode Chip, Save Pill, Command, + New */}
      <div className="flex items-center gap-2 shrink-0">
        {inEditor && (
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              disabled={!canUndo}
              onClick={undo}
              aria-label="Undo edit"
              title="Undo (Ctrl+Z)"
              className="w-8 h-8 rounded-[8px] border-[1.5px] flex items-center justify-center text-app-line cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
              style={glassChipStyle}
            >
              <DashboardIcon name="undo" size={15} />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={redo}
              aria-label="Redo edit"
              title="Redo (Ctrl+Y)"
              className="w-8 h-8 rounded-[8px] border-[1.5px] flex items-center justify-center text-app-line cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
              style={glassChipStyle}
            >
              <DashboardIcon name="redo" size={15} />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setMovementModalOpen(true)}
          title="Switch design movement"
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border-[1.5px] font-mono text-[11px] font-semibold text-app-line cursor-pointer transition-opacity hover:opacity-90"
          style={glassChipStyle}
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full border border-rf-ink shrink-0"
            style={{ backgroundColor: selectedMovement.palette.accent }}
          />
          <span className="max-w-[115px] truncate">{selectedMovement.name}</span>
        </button>

        <button
          type="button"
          onClick={cycleMotionMode}
          title="Cycle background & transition intensity (Full / Calm / Off)"
          className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border-[1.5px] font-mono text-[11px] font-semibold text-app-line cursor-pointer"
          style={glassChipStyle}
        >
          <DashboardIcon name="motion" size={13} />
          <span>{motionLabel}</span>
        </button>

        <Pill variant={saveVariant} dot className="hidden xl:inline-flex">
          {saveLabel}
        </Pill>

        {activeAiNames.length > 0 && (
          <button
            type="button"
            onClick={() => go('/lab', 'quick')}
            title="Live server-side connected AI & asset keys (stored securely on backend)"
            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-[8px] border-[1.5px] font-mono text-[10px] font-bold text-rf-forest cursor-pointer hover:opacity-90"
            style={glassChipStyle}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
            <span>AI: {activeAiNames.join(' · ')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          title="Command palette (Ctrl+K)"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border-[1.5px] font-mono text-[11px] font-semibold text-app-line cursor-pointer"
          style={glassChipStyle}
        >
          <DashboardIcon name="command" size={13} />
          <span>K</span>
        </button>

        {location.pathname !== '/app/new' && (
          <Slab variant="primary" size="sm" onClick={() => go('/app/new', 'forward')}>
            <DashboardIcon name="new" size={13} />
            <span>New</span>
          </Slab>
        )}
      </div>

      <MovementSelector
        mode="modal-only"
        openExternal={movementModalOpen}
        onCloseExternal={() => setMovementModalOpen(false)}
      />
    </header>
  );
};
