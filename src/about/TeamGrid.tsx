import React, { useState } from 'react';
import { PixelAvatar } from './PixelAvatar';
import { TEAM, type TeamMember } from './team';

const MemberCard: React.FC<{ member: TeamMember }> = ({ member }) => {
  const [photoOk, setPhotoOk] = useState(Boolean(member.photo));

  return (
    <article className="group p-4 rounded-[8px] transition-all duration-200 hover:-translate-y-1.5 hover:bg-[color:var(--rf-about-card)]">
      {/* 3:4 portrait frame displaying team member photo */}
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[8px] bg-rf-cream border-[1.5px] border-rf-ink flex items-end justify-center p-4 mb-4">
        {photoOk && member.photo ? (
          <img
            src={member.photo}
            alt={`${member.name} portrait`}
            loading="lazy"
            onError={() => setPhotoOk(false)}
            className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <PixelAvatar
            skin={member.pixel.skin}
            hair={member.pixel.hair}
            top={member.pixel.top}
            className="w-3/5 h-3/5 transition-transform duration-250 group-hover:scale-105"
          />
        )}
      </div>

      <h3 className="font-grotesk font-medium uppercase text-[18px] text-rf-ink">
        {member.name}
      </h3>
      <div className="text-[13px] font-mono text-rf-ink opacity-70 mt-0.5">
        {member.role}
      </div>
    </article>
  );
};

export const TeamGrid: React.FC = () => {
  return (
    <section id="team" aria-labelledby="team-heading" className="py-10 sm:py-16 space-y-6">
      <div>
        <div className="font-sans text-[11px] uppercase tracking-[0.06em] text-rf-ink opacity-75">
          THE TEAM.
        </div>
        <h2
          id="team-heading"
          className="mt-2 font-grotesk font-light uppercase text-[clamp(30px,3.6vw,58px)] leading-[1.05] tracking-[-0.01em] text-rf-ink"
        >
          FOUR PEOPLE, ONE ROOM.
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {TEAM.map((m) => (
          <MemberCard key={m.id} member={m} />
        ))}
      </div>
    </section>
  );
};
