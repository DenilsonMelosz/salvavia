import { findForbiddenPrivacyTerm } from "@salvavia/shared";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function walkTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walkTsxFiles(full));
    } else if (full.endsWith(".tsx") || full.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("apps/web privacidade e tokens", () => {
  const srcDir = resolve(process.cwd(), "src");
  const files = walkTsxFiles(srcDir).filter((f) => !f.endsWith(".test.ts"));

  it("não contém termos proibidos de anonimato nos textos de interface", () => {
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      const hit = findForbiddenPrivacyTerm(content);
      expect(hit, `Termo proibido "${hit}" encontrado em ${file}`).toBeNull();
    }
  });

  it("não usa valores hexadecimais soltos nos componentes React", () => {
    const hexPattern = /#[0-9a-fA-F]{3,8}\b/;
    for (const file of files.filter((f) => f.endsWith(".tsx"))) {
      const content = readFileSync(file, "utf8");
      expect(hexPattern.test(content), `Hex solto encontrado em ${file}`).toBe(false);
    }
  });

  it("não contém padrões inseguros (XSS, storage de token ou requisições a terceiros)", () => {
    const forbiddenSecurityPatterns = [
      /dangerouslySetInnerHTML/,
      /\.innerHTML\s*=/,
      /\beval\s*\(/,
      /\bnew\s+Function\s*\(/,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /https?:\/\/(?!localhost)/i,
    ];

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      for (const pattern of forbiddenSecurityPatterns) {
        expect(
          pattern.test(content),
          `Padrão inseguro ${pattern} encontrado em ${file}`,
        ).toBe(false);
      }
    }
  });

  it("não usa modificadores de opacidade (/90, /95) em cores semânticas hex", () => {
    const brokenOpacity = /(?:bg|text|border)-(?:ink|ink-2|ink-3|accent|accent-bg|accent-ink|bg|card|border|text|muted|ok|ok-bg|warn|warn-bg|danger|danger-bg)\/\d+/;
    for (const file of files.filter((f) => f.endsWith(".tsx"))) {
      const content = readFileSync(file, "utf8");
      expect(
        brokenOpacity.test(content),
        `Modificador de opacidade incompatível com var() hex encontrado em ${file}`,
      ).toBe(false);
    }
  });
});
