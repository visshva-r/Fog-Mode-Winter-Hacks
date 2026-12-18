/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "system-ui", "sans-serif"] },
      colors: {
        fog: {
          bg: "#0f1419",
          card: "#1a222c",
          border: "#2a3544",
          accent: "#3b82f6",
          safe: "#22c55e",
          watch: "#eab308",
          risk: "#f97316",
          missed: "#ef4444",
        },
      },
    },
  },
  plugins: [],
};