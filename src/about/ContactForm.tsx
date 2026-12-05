import React, { useState } from 'react';
import { PixelIcon } from './PixelIcons';

const ROOM_TYPES = ['LIVING ROOM', 'BEDROOM', 'STUDIO', 'OTHER'] as const;

function submitFeedback(payload: {
  name: string;
  email: string;
  roomType: string;
  message: string;
}) {
  // TODO: Replace with a real feedback endpoint when backend is added.
  if (payload.email && payload.message) {
    const subject = encodeURIComponent(`RoomFit Note (${payload.roomType})`);
    const body = encodeURIComponent(
      `Name: ${payload.name || 'Anonymous'}\nRoom type: ${payload.roomType}\n\n${payload.message}`
    );
    const a = document.createElement('a');
    a.href = `mailto:hello@roomfit.local?subject=${subject}&body=${body}`;
    a.click();
  }
}

export const ContactForm: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [roomType, setRoomType] = useState<string>('LIVING ROOM');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    submitFeedback({
      name: name.trim(),
      email: email.trim(),
      roomType,
      message: message.trim(),
    });
    setSubmitted(true);
  };

  return (
    <section id="connect" aria-labelledby="connect-heading" className="py-12 sm:py-20">
      <div className="flex flex-col lg:flex-row justify-between gap-12">
        {/* Left small caps label */}
        <div className="lg:w-1/3 space-y-1 font-sans text-[11px] uppercase tracking-[0.06em] text-rf-ink">
          <div id="connect-heading" className="font-semibold">
            SHARE A NOTE
          </div>
          <div className="opacity-75">TELL US ABOUT YOUR ROOM</div>
        </div>

        {/* Right form column (~42% width) */}
        <div className="w-full lg:w-[42%]">
          {submitted ? (
            <div className="py-8 space-y-3 text-rf-ink">
              <svg viewBox="0 0 40 36" className="w-10 h-9" fill="none" aria-hidden="true">
                <path
                  d="M20 32C20 32 5 22 5 12C5 7.5 8.5 4 13 4C16.2 4 18.8 5.8 20 8.5C21.2 5.8 23.8 4 27 4C31.5 4 35 7.5 35 12C35 22 20 32 20 32Z"
                  stroke="var(--rf-ink)"
                  strokeWidth="2.4"
                  fill="var(--rf-brick)"
                  strokeDasharray="110"
                  strokeDashoffset="0"
                >
                  <animate attributeName="stroke-dashoffset" from="110" to="0" dur="0.6s" fill="freeze" />
                </path>
              </svg>
              <div className="font-grotesk text-2xl font-light uppercase">Thank you</div>
              <p className="text-sm opacity-75">Your note has been prepared.</p>
              <button
                type="button"
                onClick={() => {
                  setMessage('');
                  setSubmitted(false);
                }}
                className="font-mono text-xs underline underline-offset-4"
              >
                Send another
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Underline-only fields with 250ms left->right focus bar */}
              {[
                { id: 'rf-name', label: 'NAME', type: 'text', val: name, set: setName, req: false },
                { id: 'rf-email', label: 'EMAIL', type: 'email', val: email, set: setEmail, req: false },
                {
                  id: 'rf-about',
                  label: 'WHAT ARE YOU FURNISHING?',
                  type: 'text',
                  val: message,
                  set: setMessage,
                  req: true,
                },
              ].map((f) => (
                <div key={f.id} className="group relative">
                  <label
                    htmlFor={f.id}
                    className="block font-sans text-[11px] uppercase tracking-[0.05em] text-rf-ink opacity-75 mb-1.5"
                  >
                    {f.label}
                  </label>
                  <input
                    id={f.id}
                    type={f.type}
                    required={f.req}
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    className="peer w-full bg-transparent border-0 border-b border-rf-ink px-0 py-2 text-sm text-rf-ink focus:ring-0 focus:border-rf-ink"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-full bg-rf-ink scale-x-0 origin-left transition-transform duration-250 peer-focus:scale-x-100"
                  />
                </div>
              ))}

              {/* Room Type Pills */}
              <div className="space-y-2.5">
                <div className="font-sans text-[11px] uppercase tracking-[0.05em] text-rf-ink opacity-75">
                  ROOM TYPE
                </div>
                <div className="flex flex-wrap gap-2">
                  {ROOM_TYPES.map((rt) => {
                    const active = roomType === rt;
                    return (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => setRoomType(rt)}
                        className={`px-3.5 py-1.5 rounded-full border border-rf-ink font-mono text-[11px] uppercase text-rf-ink transition-colors min-h-[36px] ${
                          active ? 'bg-rf-sun font-semibold' : 'bg-transparent hover:bg-rf-cream'
                        }`}
                      >
                        {rt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dark SEND pill */}
              <div>
                <button
                  type="submit"
                  className="group inline-flex items-center gap-2.5 px-6 py-2.5 rounded-full bg-rf-ink text-rf-cream font-mono text-[10px] uppercase tracking-[0.08em] min-h-[42px] transition-shadow hover:shadow-[inset_0_0_0_2px_var(--rf-sun)]"
                >
                  <span>SEND</span>
                  <span className="inline-block transition-transform duration-200 group-hover:translate-x-1">
                    <PixelIcon name="arrow" size={14} color="var(--rf-cream)" />
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
