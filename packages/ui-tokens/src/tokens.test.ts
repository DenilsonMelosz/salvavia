import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { salvaviaTailwindTheme } from "./tailwind-preset.js";

describe("@salvavia/ui-tokens", () => {
  it("define todas as variáveis CSS referenciadas no preset do Tailwind", () => {
    const css = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8");
    expect(css).toContain(":root");
    expect(css).toContain('[data-theme="dark"]');

    for (const value of Object.values(salvaviaTailwindTheme.colors)) {
      const match = value.match(/var\((--[a-z0-9-]+)\)/);
      expect(match, `Valor inválido de token: ${value}`).not.toBeNull();
      expect(css).toContain(`${match![1]}:`);
    }
  });
});
