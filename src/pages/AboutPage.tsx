import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DiagonalWipe } from '../components/DiagonalWipe';
import { usePrefersReducedMotion } from '../components/HandDrawn';
import { HouseLoader } from '../components/HouseLoader';
import { Slab } from '../components/Slab';
import { AboutFooter } from '../about/AboutFooter';
import { BeliefCards } from '../about/BeliefCards';
import { BlobBackground } from '../about/BlobBackground';
import { BuildLog } from '../about/BuildLog';
import { ContactForm } from '../about/ContactForm';
import { FeatureGrid } from '../about/FeatureGrid';
import { MovementList } from '../about/MovementList';
import { MovementWordmarks } from '../about/MovementWordmarks';
import { PixelFigure } from '../about/PixelFigure';
import { PixelIcon } from '../about/PixelIcons';
import { PullQuote } from '../about/PullQuote';
import { TeamGrid } from '../about/TeamGrid';
import { useLenisGsap } from '../about/useLenisGsap';

const AboutPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const reduced = usePrefersReducedMotion();
  const [velocity, setVelocity] = useState(0);
  const [navHidden, setNavHidden] = useState(embedded);
  const [inAboutSection, setInAboutSection] = useState(!embedded);
  const [anchorIdx, setAnchorIdx] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  // Page transition in: DiagonalWipe (600ms) + HouseLoader (min 400ms), skipped when embedded below Landing
  const [entryPhase, setEntryPhase] = useState<'loader' | 'wipe' | 'done'>(() =>
    reduced || embedded ? 'done' : 'loader'
  );

  useEffect(() => {
    if (entryPhase === 'done') return;
    if (entryPhase === 'loader') {
      const t = window.setTimeout(() => setEntryPhase('wipe'), 420);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setEntryPhase('done'), 600);
    return () => window.clearTimeout(t);
  }, [entryPhase]);

  useLenisGsap((s) => {
    setVelocity(s.velocity);
    if (embedded) {
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const pastHero = s.scrollY > vh * 0.72;
      setInAboutSection(pastHero);
      setNavHidden(!pastHero || (s.scrollY > vh + 120 && s.direction === 'down'));
    } else if (s.scrollY > 120) {
      setNavHidden(s.direction === 'down');
    } else {
      setNavHidden(false);
    }
  });

  const heroRef = useRef<HTMLElement | null>(null);
  const sectionRefs = useRef<Array<HTMLElement | null>>([]);

  // Hero entry animation + chapter anchors for PixelFigure
  useEffect(() => {
    if (reduced) return;
    let ctxRevert: (() => void) | null = null;

    (async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
      ]);
      gsap.registerPlugin(ScrollTrigger);

      const ctx = gsap.context(() => {
        if (heroRef.current) {
          const items = heroRef.current.querySelectorAll('.rf-hero-rise');
          gsap.fromTo(
            items,
            { y: 24, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.8,
              ease: 'power3.out',
              stagger: 0.08,
              scrollTrigger: { trigger: heroRef.current, start: 'top 80%', once: true },
            }
          );
        }

        sectionRefs.current.forEach((el, idx) => {
          if (!el) return;
          ScrollTrigger.create({
            trigger: el,
            start: 'top center',
            end: 'bottom center',
            onEnter: () => setAnchorIdx(idx),
            onEnterBack: () => setAnchorIdx(idx),
          });
        });
      });
      ctxRevert = () => ctx.revert();
    })();

    return () => ctxRevert?.();
  }, [reduced]);

  return (
    <div id="our-story" className="relative min-h-screen text-rf-ink overflow-x-hidden">
      {/* Entry DiagonalWipe + HouseLoader */}
      {entryPhase !== 'done' && (
        <>
          <DiagonalWipe
            active={entryPhase === 'loader'}
            direction="out"
            color="var(--rf-sea)"
            durationMs={600}
          />
          {entryPhase === 'loader' && (
            <div className="fixed inset-0 z-50 bg-rf-white flex items-center justify-center">
              <HouseLoader />
            </div>
          )}
        </>
      )}

      {/* S0 · Fixed top nav (hides on scroll-down, shows on scroll-up) */}
      <header
        className="fixed top-0 inset-x-0 z-40 px-[2.6vw] h-14 flex items-center justify-between transition-transform duration-300"
        style={{
          transform: navHidden ? 'translateY(-100%)' : 'translateY(0)',
          backgroundColor: 'color-mix(in srgb, var(--rf-about-bg) 82%, transparent)',
          backdropFilter: 'blur(10px)',
        }}
      >
        <Link to="/" className="font-hand text-2xl text-rf-ink hover:opacity-80">
          RoomFit
        </Link>

        <nav className="hidden md:flex items-center gap-6 font-sans text-[11px] uppercase tracking-[0.05em] text-rf-ink">
          <a href="#our-story" className="underline underline-offset-4 font-semibold">OUR STORY</a>
          <a href="#connect" className="hover:underline">CONNECT</a>
          <Link to="/app" className="opacity-75 hover:opacity-100 underline underline-offset-4">
            TRY THE STUDIO
          </Link>
        </nav>

        <div className="md:hidden">
          <Slab variant="secondary" size="sm" onClick={() => setMenuOpen(true)}>
            Menu
          </Slab>
        </div>
      </header>

      {/* Mobile full-screen cream overlay menu */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-rf-cream text-rf-ink flex flex-col justify-between p-6"
          role="dialog"
          aria-modal="true"
          aria-label="About navigation menu"
        >
          <div className="flex items-center justify-between">
            <span className="font-hand text-2xl">RoomFit</span>
            <Slab variant="secondary" size="sm" onClick={() => setMenuOpen(false)}>
              Close
            </Slab>
          </div>
          <nav className="flex flex-col gap-4 my-auto">
            {[
              { label: 'World', to: '/' },
              { label: 'Studio', to: '/app' },
              { label: 'Our story', href: '#our-story' },
              { label: 'Connect', href: '#connect' },
            ].map((item) =>
              item.to ? (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className="font-grotesk font-light uppercase text-[7vw] leading-none"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="font-grotesk font-light uppercase text-[7vw] leading-none"
                >
                  {item.label}
                </a>
              )
            )}
          </nav>
          <div className="font-mono text-xs opacity-75">Client-side room planning</div>
        </div>
      )}

      {/* Fixed Drifting Blobs + Grain */}
      {inAboutSection && <BlobBackground />}

      {/* Fixed Walking/Stretching Pixel Figure */}
      <PixelFigure velocity={velocity} anchorIndex={anchorIdx} visible={inAboutSection} />

      {/* Main Content Container */}
      <main className="relative z-10 px-[2.6vw] max-w-[1920px] mx-auto pt-20 space-y-[12vh] sm:space-y-[14vh]">
        {/* S1 · Movement wordmark grid (2x5) */}
        <div ref={(el) => { sectionRefs.current[0] = el; }}>
          <MovementWordmarks />
        </div>

        {/* S2 · Four-up feature grid */}
        <div ref={(el) => { sectionRefs.current[1] = el; }}>
          <FeatureGrid />
        </div>

        {/* S3 · Hero statement + right paragraph */}
        <section
          ref={(el) => {
            heroRef.current = el;
            sectionRefs.current[2] = el;
          }}
          aria-labelledby="hero-statement"
          className="flex flex-col lg:flex-row lg:items-start justify-between gap-8 pt-6"
        >
          <h1
            id="hero-statement"
            className="rf-hero-rise font-grotesk font-light uppercase text-[clamp(34px,3.8vw,64px)] leading-[1.05] tracking-[-0.01em] text-rf-ink max-w-3xl"
          >
            WE ARE FOUR PEOPLE
            <br />
            BUILDING ROOMFIT.
          </h1>
          <p className="rf-hero-rise font-sans text-[12px] sm:text-[13px] leading-relaxed text-rf-ink opacity-80 lg:w-1/4">
            We wanted a room planner that respects both design history and everyday movement. Everything runs locally in your browser, with simulated floor-plan detection and live ergonomic geometry.
          </p>
        </section>

        {/* S5 · Team 4-column grid */}
        <div ref={(el) => { sectionRefs.current[3] = el; }} className="space-y-10">
          <TeamGrid />
        </div>

        {/* S6 · Pull quote */}
        <div ref={(el) => { sectionRefs.current[4] = el; }}>
          <PullQuote />
        </div>

        {/* S7 · Statement + dotted-underline link + S8 · Movement list */}
        <div ref={(el) => { sectionRefs.current[5] = el; }} className="space-y-12">
          <section className="max-w-4xl">
            <h2 className="font-grotesk font-light uppercase text-[clamp(30px,3.6vw,58px)] leading-[1.06] tracking-[-0.01em] text-rf-ink">
              EVERY ROOM STARTS WITH A DIFFERENT CHALLENGE. EVERY LAYOUT NEEDS THE RIGHT APPROACH.{' '}
              <Link
                to="/app"
                className="group inline-flex items-center gap-2 border-b-2 border-dotted border-rf-ink hover:border-solid pb-0.5 transition-all"
              >
                <span>TRY THE STUDIO</span>
                <span className="inline-block transition-transform duration-200 group-hover:translate-x-[3px]">
                  <PixelIcon name="sparkles" size={18} />
                </span>
              </Link>
            </h2>
          </section>

          <MovementList />
        </div>

        {/* S9 · What we believe */}
        <BeliefCards />

        {/* S10 · Build log */}
        <BuildLog />

        {/* S11 · Closing statement */}
        <section id="privacy" className="max-w-4xl pt-4">
          <h2 className="font-grotesk font-light uppercase text-[clamp(30px,3.6vw,58px)] leading-[1.06] tracking-[-0.01em] text-rf-ink">
            BUT THIS ISN&apos;T ABOUT US. IT&apos;S ABOUT YOUR ROOM, YOUR SPACE, AND HOW YOU WANT TO LIVE IN IT.
          </h2>
        </section>

        {/* S12 · Contact form */}
        <ContactForm />

        {/* S13 · Footer */}
        <AboutFooter />
      </main>
    </div>
  );
};

export default AboutPage;
