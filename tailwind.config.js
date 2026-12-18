import forms from '@tailwindcss/forms';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'src/**/*.{js,ts,jsx,tsx}'),
  ],
  theme: {
    extend: {
      colors: {
        rf: {
          sea: 'var(--rf-sea)',
          'sea-light': 'var(--rf-sea-light)',
          'sea-deep': 'var(--rf-sea-deep)',
          cream: 'var(--rf-cream)',
          sage: 'var(--rf-sage)',
          forest: 'var(--rf-forest)',
          leaf: 'var(--rf-leaf)',
          sun: 'var(--rf-sun)',
          'sun-edge': 'var(--rf-sun-edge)',
          brick: 'var(--rf-brick)',
          orange: 'var(--rf-orange)',
          ink: 'var(--rf-ink)',
          white: 'var(--rf-white)',
          paper: 'var(--rf-paper)',
          'paper-grid': 'var(--rf-paper-grid)',
          bg: 'var(--rf-bg)',
          'bg-alt': 'var(--rf-bg-alt)',
          surface: 'var(--rf-surface)',
          grid: 'var(--rf-paper-grid)',
          muted: 'var(--rf-ink-muted)',
          line: 'var(--rf-line)',
          accent: 'var(--rf-accent)',
          'accent-soft': 'var(--rf-accent-soft)',
          'accent-ink': 'var(--rf-accent-ink)',
          ok: 'var(--rf-ok)',
          warn: 'var(--rf-warn)',
          danger: 'var(--rf-danger)',
          daylight: 'var(--rf-daylight)',
        },
        app: {
          bg: 'var(--rf-app-bg)',
          canvas: 'var(--rf-app-canvas)',
          grid: 'var(--rf-app-grid)',
          panel: 'var(--rf-app-panel)',
          sheet: 'var(--rf-app-sheet)',
          rail: 'var(--rf-app-rail)',
          'rail-ink': 'var(--rf-app-rail-ink)',
          line: 'var(--rf-app-line)',
          muted: 'var(--rf-app-muted)',
          hover: 'var(--rf-app-hover)',
          ok: 'var(--rf-ok)',
          warn: 'var(--rf-warn)',
          bad: 'var(--rf-bad)',
          info: 'var(--rf-info)',
        },
        lab: {
          bg: 'var(--rf-lab-bg)',
          panel: 'var(--rf-lab-panel)',
          line: 'var(--rf-lab-line)',
          text: 'var(--rf-lab-text)',
          muted: 'var(--rf-lab-muted)',
        },
      },
      borderRadius: {
        'rf-sm': 'var(--rf-radius-sm)',
        'rf-md': 'var(--rf-radius-md)',
        'rf-lg': 'var(--rf-radius-lg)',
      },
      fontFamily: {
        sans: ['var(--rf-font-body)'],
        mono: ['var(--rf-font-mono)'],
        display: ['var(--rf-font-display)'],
        grotesk: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        slab: ['var(--rf-font-slab)'],
        hand: ['"Caveat"', 'cursive'],
      },
      transitionTimingFunction: {
        'rf-out': 'cubic-bezier(.2,.8,.2,1)',
        'rf-in-out': 'cubic-bezier(.65,0,.35,1)',
      },
    },
  },
  plugins: [forms],
};
