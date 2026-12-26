// /** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,js}'],
    theme: {
      extend: {
        colors: {
          primary: "#FF6500", // Orange for highlights
          darkBlue: "#1E3E62", // Deep Blue for sections
          navy: "#0B192C", // Even darker blue
          black: "#000000", // Pure black for background
        },
        fontFamily: {
          rubikMono: ["Rubik Mono One", "sans-serif"],
        },
      },
    },
    plugins: [],
  };

  