import { describe, expect, it } from "vitest";
import {
  computeCredibilityLabel,
  computeInitialExpiresAt,
  computePublishAt,
  computeRenewedExpiresAt,
  computeVoteWeight,
  containsPersonTerm,
  containsSafetyTerm,
  haversineMeters,
  roundTimeTo5Minutes,
} from "./business-rules.js";
import { suggestReportSeverity } from "./report-forms.js";

describe("regras de negócio do SalvaVia", () => {
  it("arredonda horário público para múltiplos de 5 minutos", () => {
    const d = new Date("2026-11-28T13:14:52.123Z");
    expect(roundTimeTo5Minutes(d)).toBe("2026-11-28T13:10:00.000Z");
  });

  it("aplica atraso de publicação entre 1 e 4 minutos", () => {
    const base = new Date("2026-11-28T13:00:00.000Z");
    const minPub = computePublishAt(base, 0);
    const maxPub = computePublishAt(base, 0.9999);
    expect(minPub.getTime() - base.getTime()).toBe(60_000);
    expect(maxPub.getTime() - base.getTime()).toBe(240_000);
  });

  it("calcula peso do voto com base na confiança e bônus de 1.5x até 300m", () => {
    expect(computeVoteWeight(50, false)).toBe(1);
    expect(computeVoteWeight(50, true)).toBe(1.5);
    expect(computeVoteWeight(100, true)).toBe(2.25);
  });

  it("renova validade até no máximo o dobro do prazo original", () => {
    const created = new Date("2026-11-28T10:00:00.000Z");
    const initial = computeInitialExpiresAt(created, "transito"); // +45 min
    const renewed = computeRenewedExpiresAt(
      created,
      initial,
      "transito",
      new Date("2026-11-28T11:20:00.000Z"),
    );
    expect(renewed.getTime() - created.getTime()).toBe(90 * 60 * 1000);
  });

  it("calcula distância Haversine em metros", () => {
    const dist = haversineMeters(-12.9714, -38.5014, -12.9714, -38.5014);
    expect(dist).toBe(0);
    const distNear = haversineMeters(-12.9714, -38.5014, -12.9724, -38.5014);
    expect(distNear).toBeGreaterThan(100);
    expect(distNear).toBeLessThan(150);
  });

  it("detecta termos de segurança e descrição de pessoa ignorando acentos", () => {
    expect(containsSafetyTerm("Tem muito assalto nessa rua à noite?")).toBe(true);
    expect(containsSafetyTerm("A iluminação da rua melhorou?")).toBe(false);
    expect(containsPersonTerm("Rapaz de boné e camisa azul")).toBe(true);
    expect(containsPersonTerm("Bueiro entupido perto da padaria")).toBe(false);
  });

  it("calcula etiqueta de credibilidade das respostas", () => {
    expect(computeCredibilityLabel(2, 0)).toBe("Poucas avaliações");
    expect(computeCredibilityLabel(3, 1)).toBe("Bem avaliado");
    expect(computeCredibilityLabel(1, 3)).toBe("Contestado");
    expect(computeCredibilityLabel(3, 2)).toBe("Opiniões divididas");
  });

  it("sugere gravidade a partir do subtipo e detalhes selecionados", () => {
    expect(suggestReportSeverity("alagamento", "rua", { altura: ["Acima do joelho"] })).toBe("alta");
    expect(suggestReportSeverity("infraestrutura", "buraco", { tamanho: ["Pequeno"] })).toBe(
      "baixa",
    );
  });
});
