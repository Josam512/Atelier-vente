import type { Config } from 'tailwindcss'

/**
 * Deux surfaces, un seul systeme :
 *  - "canvas"  : le mode vente montre au client. Clair, papier, laiton.
 *  - "console" : l'administration. Clair, dense, neutre.
 *
 * La rampe `ink` va de la surface au texte : 950 est la page, 100 l'encre la
 * plus dense. Les composants n'ont donc pas eu a changer de classe quand la
 * surface est passee du sombre au clair — seules les valeurs ont bouge.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          // Surfaces, de la page au bloc le plus marque.
          950: '#FFFFFF',
          900: '#FBFAF8',
          850: '#F6F5F2',
          800: '#F1EFEB',
          700: '#E9E6E1',
          // Traits et separateurs.
          600: '#DCD8D1',
          500: '#8A8F98',
          // Textes, du plus discret au plus dense.
          400: '#6E747E',
          300: '#565C66',
          200: '#343942',
          100: '#22262D',
        },
        /** Encre principale : les titres et le corps de texte. */
        graphite: {
          DEFAULT: '#14161A',
          soft: '#2A2D33',
          dim: '#4A4E56',
        },
        /** Filets : plus lisibles qu'un blanc transparent sur fond clair. */
        line: {
          DEFAULT: '#E4E0D9',
          soft: '#EFECE6',
          strong: '#D3CEC5',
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
        lift: '0 1px 2px rgba(20,22,26,.05), 0 8px 24px -14px rgba(20,22,26,.18)',
        liftLg: '0 2px 6px rgba(20,22,26,.07), 0 24px 50px -26px rgba(20,22,26,.26)',
        glow: '0 0 0 1px rgba(185,143,76,.45), 0 16px 40px -22px rgba(185,143,76,.40)',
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
