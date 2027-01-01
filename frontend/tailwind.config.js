/** @type {import('tailwindcss').Config} */
const warmBronzeScale = {
  50: "#FBF8F1",
  100: "#F4EDE0",
  200: "#E8DCC7",
  300: "#D8C5A5",
  400: "#C2A67C",
  500: "#8A6A42",
  600: "#6B5030",
  700: "#4F3A22",
  800: "#3A2B1A",
  900: "#261D13",
  950: "#17110B",
};

const warmStoneScale = {
  50: "#FAF6EE",
  100: "#F3ECE0",
  200: "#E5D9C5",
  300: "#D3C2A6",
  400: "#9E8E76",
  500: "#786955",
  600: "#5B4E3E",
  700: "#43392C",
  800: "#31291F",
  900: "#262018",
  950: "#17120D",
};

module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: {
          50: "#FDFBF7",
          100: "#FAF6EE",
          200: "#F2E9DA",
          300: "#E5D9C5",
          400: "#CBB492",
          600: "#7A5C38",
          800: "#3A2F22",
          950: "#262018",
        },
        brand: warmBronzeScale,
        accent: warmBronzeScale,
        cyan: warmBronzeScale,
        sky: warmBronzeScale,
        indigo: warmBronzeScale,
        blue: warmBronzeScale,
        slate: warmStoneScale,
      },
      boxShadow: {
        glow: "0 10px 28px -8px rgba(107, 80, 48, 0.28)",
      },
    },
  },
  plugins: [],
};
