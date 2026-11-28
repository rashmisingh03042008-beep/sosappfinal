/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        paper: {
          DEFAULT: '#FAF8F5',
          subtle: '#F3EFEA',
          border: '#E2DBD1',
        },
        ink: {
          DEFAULT: '#14161A',
          muted: '#525866',
        },
        night: {
          DEFAULT: '#0D0F12',
          surface: '#16191F',
          elevated: '#1E222A',
          border: '#2A2F3A',
        },
        signal: {
          DEFAULT: '#C92A2A',
          hover: '#A61E1E',
          soft: '#FDECEC',
        },
        safe: {
          DEFAULT: '#1B6B46',
          soft: '#E7F5EE',
        },
      },
    },
  },
  plugins: [],
};
