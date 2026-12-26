/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        stadium: {
          bg: '#F4F7FA',
          card: '#FFFFFF',
          elevated: '#EEF2F6',
          border: '#DCE3EC',
        },
        pitch: {
          DEFAULT: '#059669',
          dark: '#047857',
        },
      },
      keyframes: {
        ballPop: {
          '0%': { transform: 'scale(0.86)', opacity: '0', backgroundColor: 'rgba(16, 185, 129, 0.16)' },
          '50%': { transform: 'scale(1.02)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1', backgroundColor: 'transparent' },
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(225, 29, 72, 0.35)' },
          '50%': { boxShadow: '0 0 0 8px rgba(225, 29, 72, 0)' },
        },
      },
      animation: {
        'ball-pop': 'ballPop 0.55s ease-out',
        'wicket-glow': 'pulseGlow 1.5s infinite',
      },
    },
  },
  plugins: [],
};
