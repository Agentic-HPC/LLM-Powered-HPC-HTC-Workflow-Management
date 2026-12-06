/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#ecfeff",
          100: "#cffafe",
          200: "#a5f3fc",
          400: "#22d3ee",
          500: "#06b6d4",
          600: "#0891b2",
          700: "#0e7490",
        },
        accent: {
          500: "#6366f1",
          600: "#4f46e5",
        },
      },
      boxShadow: {
        glow: "0 0 24px -6px rgba(6, 182, 212, 0.35)",
      },
    },
  },
  plugins: [],
};
