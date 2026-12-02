/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        // Seeker brand: one strong colour.
        brand: {
          50: '#fff1f2', 100: '#ffe0e3', 200: '#ffc6cc', 300: '#ff9ba6', 400: '#fb6475',
          500: '#ef3e55', 600: '#d81f3f', 700: '#b51533', 800: '#971531', 900: '#811630',
        },
        // Owner dashboard accent.
        owner: {
          50: '#effcf8', 100: '#d7f7ed', 200: '#b2eedc', 300: '#7fdfc6', 400: '#48c8ab',
          500: '#24ad92', 600: '#178b77', 700: '#156f61', 800: '#15594f', 900: '#144a42',
        },
        // Admin panel accent (used on a dark slate shell).
        admin: {
          50: '#eef2ff', 100: '#e0e7ff', 200: '#c7d2fe', 300: '#a5b4fc', 400: '#818cf8',
          500: '#6366f1', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81',
        },
      },
      fontSize: {
        display: ['2.75rem', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '800' }],
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.25rem' },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px rgb(0 0 0 / 0.06)',
        lift: '0 6px 24px rgb(0 0 0 / 0.12)',
      },
      maxWidth: { page: '80rem' },
    },
  },
  plugins: [],
};
