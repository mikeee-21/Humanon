/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./App.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        neuLight: "#eef0f4",
        neuDark: "#121419",
        neuTextLight: "#0f1115",
        neuTextDark: "#f8fafc",
      },
    },
  },
  plugins: [],
};
