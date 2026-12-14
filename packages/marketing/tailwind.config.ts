import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Warm paper background — never pure white.
        paper: {
          DEFAULT: "#FBFBF9",
          50: "#FFFFFF",
          100: "#FAFAF8",
          200: "#F4F3EF",
        },
        // MemMesh brand — steel blue, used sparingly as an accent.
        brand: {
          DEFAULT: "#3E75BA",
          50: "#F0F5FB",
          100: "#DEEAF6",
          200: "#C2D6EE",
          300: "#97B6E0",
          400: "#6592CE",
          500: "#3E75BA",
          600: "#335F9C",
          700: "#2C4F80",
          800: "#284468",
          900: "#243B57",
        },
        ink: {
          DEFAULT: "#0B0A12",
          900: "#0B0A12",
          800: "#141320",
          700: "#1D1B2B",
          600: "#2A2840",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      letterSpacing: {
        tightest: "-0.03em",
      },
      maxWidth: {
        "6xl": "72rem",
      },
    },
  },
  plugins: [],
};

export default config;
