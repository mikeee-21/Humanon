/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        neuLight: "#f8fafc",
        neuDark: "#0b1120",
        neuTextLight: "#0f172a",
        neuTextDark: "#f8fafc",
        brandEmerald: "#047857",
      },
    },
  },
  plugins: [],
};
