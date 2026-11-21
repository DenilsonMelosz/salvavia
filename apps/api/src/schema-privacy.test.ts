import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const CONTENT_MIGRATIONS_DIR = resolve(process.cwd(), "../../db/content");
const FORBIDDEN_COLUMNS = /\b(email|e_mail|account_id|ip|ip_address|phone|telefone|cpf)\b/i;

describe("Privacidade do banco de conteúdo (db/content)", () => {
  it("nenhuma tabela do Postgres contém colunas com e-mail, account_id, IP ou telefone", () => {
    const files = readdirSync(CONTENT_MIGRATIONS_DIR).filter((f) => f.endsWith(".sql"));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const sql = readFileSync(resolve(CONTENT_MIGRATIONS_DIR, file), "utf8");
      const tableBlocks = [...sql.matchAll(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+(\w+)\s*\(([\s\S]*?)\);/gi)];

      for (const [, tableName, body] of tableBlocks) {
        const lines = body!.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("--") || /^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)/i.test(trimmed)) {
            continue;
          }
          const colName = trimmed.split(/\s+/)[0] ?? "";
          expect(
            FORBIDDEN_COLUMNS.test(colName),
            `Tabela "${tableName}" em ${file} possui coluna proibida "${colName}"`,
          ).toBe(false);
        }

        expect(
          sql.includes(`ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY`),
          `Tabela "${tableName}" em ${file} precisa ativar RLS`,
        ).toBe(true);
      }
    }
  });
});
