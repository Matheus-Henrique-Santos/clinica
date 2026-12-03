/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#0070C0',
        success: '#00B050',
        warning: '#FFB900',
        danger: '#FF5050',
      },
    },
  },
  plugins: [],
}
