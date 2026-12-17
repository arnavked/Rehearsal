import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // A lit rehearsal room: pale painted wall, paper script pages, ink,
        // and one tape-blue for actions. Each person also has their own
        // spike-tape colour (lib/personas.ts).
        stage: {
          wall: "#ECEEE9",
          page: "#FAFAF7",
          sheet: "#F1F2EC",
          border: "#CBD0C8",
          ink: "#1D2421",
          muted: "#5B665F",
          tape: "#1F4FD8",
          sage: "#5F7367",
          clay: "#B83A2B",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        text: ["var(--font-text)", "serif"],
      },
    },
  },
  plugins: [],
};
export default config;
