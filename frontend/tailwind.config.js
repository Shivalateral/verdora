/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#f2f7f4',
          100: '#dfece4',
          200: '#c0d9ca',
          300: '#94bea6',
          400: '#649c7d',
          500: '#427f5f',
          600: '#30654a',
          700: '#26513c',
          800: '#1f4131',
          900: '#142a20',
          950: '#0b1912',
        },
        sage: {
          50: '#f5f8f5',
          100: '#e7efe7',
          200: '#cfe0cf',
          300: '#a9c7aa',
          400: '#7ca47e',
          500: '#58845b',
        },
        cream: {
          50: '#fdfcf9',
          100: '#f9f6ef',
          200: '#f2ecdc',
          300: '#e7dcc2',
        },
        citrus: {
          400: '#facc15',
          500: '#eab308',
          600: '#ca8a04',
        },
        charcoal: {
          700: '#333735',
          800: '#222524',
          900: '#161817',
          950: '#0d0e0e',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"DM Sans"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces"', '"Plus Jakarta Sans"', 'Georgia', 'serif'],
        body: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
