/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        nv: {
          bg: '#080808',
          secondary: '#101010',
          card: '#161616',
          elevated: '#1C1C1C',
          border: '#292929',
          text: '#F5F5F5',
          muted: '#A1A1AA',
          purple: '#8B5CF6',
          blue: '#3B82F6',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      backgroundImage: {
        'nv-grid':
          'linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
        'nv-accent': 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)',
      },
      boxShadow: {
        'nv-card': '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 12px 32px -12px rgba(0,0,0,0.7)',
        'nv-glow': '0 0 60px -15px rgba(139,92,246,0.28), 0 0 40px -20px rgba(59,130,246,0.22)',
      },
    },
  },
  plugins: [],
};
