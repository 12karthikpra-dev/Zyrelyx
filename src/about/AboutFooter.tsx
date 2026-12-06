import React from 'react';
import { Link } from 'react-router-dom';

export const AboutFooter: React.FC = () => {
  return (
    <footer className="pt-16 pb-10 border-t border-rf-ink/35 text-rf-ink">
      <div className="grid grid-cols-2 md:grid-cols-12 gap-8 text-[11px] font-sans">
        {/* Link column */}
        <div className="col-span-1 md:col-span-3 space-y-2 uppercase tracking-[0.04em]">
          <a href="#our-story" className="block hover:underline">Our story</a>
          <a href="#movements" className="block hover:underline">Movements</a>
          <a href="#build-log" className="block hover:underline">Build log</a>
        </div>

        {/* Social / project column */}
        <div className="col-span-1 md:col-span-3 space-y-2 uppercase tracking-[0.04em]">
          <a href="#team" className="block hover:underline">Team</a>
          <a href="#connect" className="block hover:underline">Contact</a>
          <Link to="/app" className="block hover:underline">Try the studio</Link>
        </div>

        {/* Friendly quote */}
        <div className="col-span-2 md:col-span-6 md:text-right space-y-2">
          <p className="text-[12px] opacity-85 max-w-sm md:ml-auto leading-relaxed">
            “A great room isn&apos;t filled—it&apos;s balanced.” Crafted to bring light, proportion, and seventeen eras of design to every floor plan.
          </p>
        </div>
      </div>

      {/* Large wordmark bottom-left (sans + Caveat script word) */}
      <div className="mt-14 flex flex-wrap items-baseline gap-3 select-none">
        <span className="font-grotesk font-light text-4xl sm:text-6xl tracking-tight text-rf-ink">
          LAYR
        </span>
        <span className="font-hand text-3xl sm:text-5xl text-rf-ink">
          Imagine It. Arrange It. Live It
        </span>
      </div>
    </footer>
  );
};
