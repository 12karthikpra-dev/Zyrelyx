import React from 'react';

export const PullQuote: React.FC = () => {
  return (
    <section aria-label="Team quote" className="py-14 sm:py-20">
      <div className="lg:pl-[39%] max-w-5xl">
        <blockquote className="font-grotesk font-normal text-[clamp(22px,2.5vw,38px)] leading-[1.15] text-rf-ink">
          “A room feels calm when proportion, daylight, and movement work together. We built RoomFit so anyone can test twenty eras of interior design on their own plan.”
        </blockquote>
      </div>
    </section>
  );
};
