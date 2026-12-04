import React from 'react';
import { Link } from 'react-router-dom';

const PAGE_FORMATS = [
  {
    step: '01',
    title: 'Upload & Brief',
    path: '/upload',
    icon: 'upload_file',
    inputFormat: 'JPG, PNG, WEBP, PDF (≤ 25 MB) + up to 4 angle photos',
    outputFormat: 'Scaled room brief in m, ft, or cm + room type & requirements',
  },
  {
    step: '02',
    title: '2D / 3D Review',
    path: '/review',
    icon: 'architecture',
    inputFormat: 'AI geometry, openings, flooring, ceiling & obstacles check',
    outputFormat: '2D Blueprint Print, 3D Cutaway Print, Three.js 3D & Scan Overlays',
  },
  {
    step: '03',
    title: 'Design Style',
    path: '/styles',
    icon: 'palette',
    inputFormat: '24 historical, 20th-century & global interior movements',
    outputFormat: 'Wall treatment, floor finish, rug pattern & color palette profile',
  },
  {
    step: '04',
    title: 'AI Layouts',
    path: '/layouts',
    icon: 'grid_view',
    inputFormat: 'OR-Tools constraint solver + Movement / Light / Space weights',
    outputFormat: '4 AI-suggested isometric room images + 3D Style Blueprints & Compare',
  },
  {
    step: '05',
    title: '3D Room Editor',
    path: '/editor',
    icon: 'view_in_ar',
    inputFormat: 'Interactive Three.js WebGL 3D & 2D architectural plan',
    outputFormat: 'Add, swap, resize (cm), rotate (15° snap) & live score updates',
  },
  {
    step: '06',
    title: 'Export & Share',
    path: '/export',
    icon: 'ios_share',
    inputFormat: 'Final 3D Isometric or 2D Architectural Plan + furniture schedule',
    outputFormat: 'PNG Image (1520×1040), Print-Ready PDF & Shareable Link',
  },
];

export const PageFormatsSection: React.FC = () => {
  return (
    <section
      aria-label="Page formats and workflow outputs"
      className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-title text-title-lg text-white">Formats of the pages</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Supported inputs, visual print formats, and outputs across each step of RoomFit AI.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-light-surface-container border border-light-outline-variant font-mono text-mono-sm text-white">
          6-Step Pipeline
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">
        {PAGE_FORMATS.map((pf) => (
          <Link
            key={pf.path}
            to={pf.path}
            className="rounded-sm bg-light-surface-container-low border border-light-outline-variant p-3.5 hover:border-white transition-colors duration-state-change flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2">
                <span className="w-7 h-7 rounded-sm bg-light-primary text-white inline-flex items-center justify-center">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {pf.icon}
                  </span>
                </span>
                <span className="font-title text-title-md text-white">
                  {pf.step} · {pf.title}
                </span>
              </div>
              <span className="font-mono text-mono-sm text-light-outline">{pf.path}</span>
            </div>

            <div className="flex flex-col gap-1 text-body-sm">
              <p className="text-light-on-surface-variant">
                <span className="font-label text-white">Input:</span> {pf.inputFormat}
              </p>
              <p className="text-light-on-surface-variant">
                <span className="font-label text-white">Format / Output:</span> {pf.outputFormat}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};
