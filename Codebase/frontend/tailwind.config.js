/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F8FAFC",
        surface: "#FFFFFF",
        panel: "#F1F5F9",
        border: "#E2E8F0",
        ink: {
          primary: "#0F172A",
          secondary: "#475569",
        },
        emerald: {
          brand: "#0F766E",
          verified: "#059669",
        },
        semantic: {
          warning: "#D97706",
          danger: "#DC2626",
        },
      },
    },
  },
  plugins: [],
};
