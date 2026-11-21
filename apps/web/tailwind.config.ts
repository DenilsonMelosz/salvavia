import { salvaviaTailwindTheme } from "@salvavia/ui-tokens";
import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: ["attribute", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: { ...salvaviaTailwindTheme.colors },
      fontFamily: { ...salvaviaTailwindTheme.fontFamily },
    },
  },
  plugins: [],
} satisfies Config;
