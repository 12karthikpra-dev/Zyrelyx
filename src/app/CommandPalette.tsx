import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { useProject } from '../context/ProjectContext';
import { useStudioSession } from './StudioSessionContext';
import { Modal } from './components/Modal';

interface CommandAction {
  id: string;
  label: string;
  group: 'Navigate' | 'Project' | 'Design' | 'Lab';
  shortcut?: string;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const navigate = useNavigate();
  const { selectMovement, undo, redo, canUndo, canRedo } = useProject();
  const { commandOpen, setCommandOpen, projectId, setMovementModalOpen } = useStudioSession();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (commandOpen) setQuery('');
  }, [commandOpen]);

  const actions = useMemo<CommandAction[]>(() => {
    const labEnabled = import.meta.env.VITE_ENABLE_LAB === 'true';
    const list: CommandAction[] = [
      { id: 'nav-projects', label: 'Go to Projects Home', group: 'Navigate', run: () => navigate('/app') },
      { id: 'nav-new', label: 'Upload New Floor Plan', group: 'Navigate', run: () => navigate('/app/new') },
      { id: 'nav-review', label: 'Go to Review Floor Plan', group: 'Navigate', run: () => navigate(`/app/${projectId}/review`) },
      { id: 'nav-layouts', label: 'Go to Layout Options', group: 'Navigate', run: () => navigate(`/app/${projectId}/layouts`) },
      { id: 'nav-editor', label: 'Go to Room Editor', group: 'Navigate', run: () => navigate(`/app/${projectId}/editor`) },
      { id: 'nav-export', label: 'Go to Export Blueprint', group: 'Navigate', run: () => navigate(`/app/${projectId}/export`) },
      { id: 'nav-about', label: 'View About Page', group: 'Navigate', run: () => navigate('/about') },
      { id: 'nav-landing', label: 'View 3D Landing World', group: 'Navigate', run: () => navigate('/') },
      {
        id: 'proj-movement',
        label: 'Open Design Movement Picker (20 styles)',
        group: 'Design',
        run: () => setMovementModalOpen(true),
      },
    ];

    if (canUndo) {
      list.push({ id: 'ed-undo', label: 'Undo Last Furniture Edit', group: 'Project', shortcut: 'Ctrl+Z', run: undo });
    }
    if (canRedo) {
      list.push({ id: 'ed-redo', label: 'Redo Furniture Edit', group: 'Project', shortcut: 'Ctrl+Y', run: redo });
    }

    if (labEnabled) {
      list.push(
        { id: 'lab-home', label: 'Open Model Lab Overview', group: 'Lab', run: () => navigate('/lab') },
        { id: 'lab-drive', label: 'Lab: Drive & Datasets', group: 'Lab', run: () => navigate('/lab/drive') },
        { id: 'lab-train', label: 'Lab: Start Training Run', group: 'Lab', run: () => navigate('/lab/train') },
        { id: 'lab-weights', label: 'Lab: Weights Manager', group: 'Lab', run: () => navigate('/lab/weights') },
      );
    }

    for (const m of DESIGN_MOVEMENTS.slice(0, 6)) {
      list.push({
        id: `mov-${m.id}`,
        label: `Style: ${m.name} (${m.period})`,
        group: 'Design',
        run: () => selectMovement(m.id),
      });
    }

    return list;
  }, [canRedo, canUndo, navigate, projectId, redo, selectMovement, setMovementModalOpen, undo]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  return (
    <Modal
      open={commandOpen}
      onClose={() => setCommandOpen(false)}
      title="Command Palette"
      subtitle="Jump anywhere in RoomFit Studio"
      maxWidthClass="max-w-[520px]"
    >
      <div className="flex flex-col gap-3">
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type a screen, action, or movement…"
          aria-label="Filter commands"
          className="w-full rounded-[5px] border-[1.5px] border-rf-ink bg-rf-paper px-3 py-2 font-body text-[14px] text-app-line outline-none"
        />

        <ul className="flex flex-col gap-1 max-h-[300px] overflow-y-auto" role="listbox">
          {filtered.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  item.run();
                  setCommandOpen(false);
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[5px] border border-transparent hover:border-rf-ink hover:bg-rf-cream text-left cursor-pointer transition-colors"
              >
                <span className="font-body text-[13px] font-medium text-app-line">
                  {item.label}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[3px] bg-rf-cream text-app-muted border border-rf-sage">
                  {item.shortcut ?? item.group}
                </span>
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="py-6 text-center font-mono text-[12px] text-app-muted">
              No matching commands.
            </li>
          )}
        </ul>
      </div>
    </Modal>
  );
};
