import { describe, expect, it } from "vitest";
import {
  PRIVACY_EMERGENCY_NOTICE,
  PRIVACY_GPS_HINT,
  PRIVACY_LOGIN_HINT,
  PRIVACY_PROMISE_SHORT,
  ROUTE_SAFETY_COPY,
  findForbiddenPrivacyTerm,
} from "./privacy-copy.js";

describe("privacy-copy", () => {
  it("não contém termos proibidos nos textos oficiais de privacidade", () => {
    const texts = [
      PRIVACY_PROMISE_SHORT,
      PRIVACY_LOGIN_HINT,
      PRIVACY_GPS_HINT,
      PRIVACY_EMERGENCY_NOTICE,
      ROUTE_SAFETY_COPY,
    ];

    for (const text of texts) {
      expect(findForbiddenPrivacyTerm(text)).toBeNull();
    }
  });

  it("detecta termos proibidos como 'anônimo', 'anonimato' e '100% seguro'", () => {
    expect(findForbiddenPrivacyTerm("Seu relato é anônimo")).not.toBeNull();
    expect(findForbiddenPrivacyTerm("Garantimos anonimato total")).not.toBeNull();
    expect(findForbiddenPrivacyTerm("Sistema 100% seguro")).not.toBeNull();
    expect(findForbiddenPrivacyTerm("Ninguém nunca saberá quem foi")).not.toBeNull();
  });
});
