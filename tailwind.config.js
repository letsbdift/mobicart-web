/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#F7F7F7',
          100: '#E5E5E5',
          500: '#555555',
          700: '#333333',
          900: '#171717'
        },
        sb: {
          canvas: '#F7F7F7',
          surface: '#EFEFEF',
          surfaceAlt: '#EBEBEB',
          active: '#DFDFDF',
          border: '#DCDCDC',
          ink: '#171717',
          muted: '#646464',
          sageBg: '#CDE8CF',
          sageInk: '#234E29'
        }
      }
    }
  },
  plugins: []
};
