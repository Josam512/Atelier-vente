import type { Config } from 'tailwindcss'

/**
 * Deux surfaces, un seul systeme :
 *  - "canvas"  : le mode vente montre au client. Sombre, cinematographique, laiton.
 *  - "console" : l'administration. Clair, dense, neutre.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#08090B',
          900: '#0B0C0E',
          850: '#111317',
          800: '#16191E',
          700: '#1E222A',
          600: '#282D37',
          500: '#39404D',
          400: '#5A6373',
          300: '#8C94A3',
          200: '#BFC5D0',
          100: '#E4E7EC',
        },
        ivory: {
          DEFAULT: '#F6F3EE',
          soft: '#EDE8E0',
          dim: '#D8D2C8',
        },
        brass: {
          400: '#E8C88A',
          500: '#D4AC6A',
          600: '#B98F4C',
          700: '#8E6B36',
        },
        jade: { 500: '#4FA88B', 600: '#3C8770' },
        rust: { 500: '#C4664B', 600: '#A34E37' },
        console: {
          bg: '#F4F5F7',
          card: '#FFFFFF',
          line: '#E2E5EA',
          text: '#151922',
          mute: '#68707F',
          accent: '#2C5CE6',
          accentSoft: '#EAF0FF',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'ui-serif', 'Georgia', 'serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.06em' }],
      },
      // Tailwind ne fournit pas ces paliers d'opacite par defaut, et l'interface
      // sombre a besoin de traits tres discrets.
      opacity: {
        3: '0.03',
        4: '0.04',
        5: '0.05',
        6: '0.06',
        7: '0.07',
        8: '0.08',
        12: '0.12',
        14: '0.14',
        16: '0.16',
        18: '0.18',
        22: '0.22',
        35: '0.35',
      },
      borderRadius: { xl2: '1.25rem', xl3: '1.75rem' },
      boxShadow: {
        lift: '0 1px 2px rgba(8,9,11,.06), 0 8px 24px -12px rgba(8,9,11,.24)',
        liftLg: '0 2px 4px rgba(8,9,11,.08), 0 24px 60px -24px rgba(8,9,11,.45)',
        glow: '0 0 0 1px rgba(212,172,106,.35), 0 18px 50px -20px rgba(212,172,106,.35)',
      },
      transitionTimingFunction: { swift: 'cubic-bezier(.22,.61,.36,1)' },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'none' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(.97)' }, to: { opacity: '1', transform: 'none' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-up': 'fade-up .45s cubic-bezier(.22,.61,.36,1) both',
        'fade-in': 'fade-in .3s ease both',
        'scale-in': 'scale-in .28s cubic-bezier(.22,.61,.36,1) both',
      },
    },
  },
  plugins: [],
} satisfies Config
