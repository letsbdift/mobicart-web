/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#F2FBF6',
          100: '#D1FAE5',
          500: '#10B981',
          700: '#047857',
          900: '#134E35'
        }
      }
    }
  },
  plugins: []
};
