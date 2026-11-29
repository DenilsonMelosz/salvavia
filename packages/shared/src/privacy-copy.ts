/**
 * Textos oficiais de privacidade do SalvaVia (AGENTS.md, seção 6, regra 13).
 *
 * Nunca utilize as palavras "anônimo", "anonimato", "100% seguro" ou
 * "ninguém nunca saberá" em nenhum texto exibido na interface.
 */

export const PRIVACY_PROMISE_SHORT =
  "Ninguém vê quem publicou, nem a nossa equipe no dia a dia. Seu e-mail fica guardado separado do que você publica. Seguindo a LGPD e o Marco Civil da Internet, data, hora e IP de acesso ficam guardados por 6 meses, lacrados, e só saem com ordem judicial.";

export const PRIVACY_LOGIN_HINT =
  "Pedimos apenas o seu e-mail para enviar um código de 6 dígitos (sem senha). Ele é convertido em uma chave criptográfica e nunca aparece nos relatos ou na moderação.";

export const PRIVACY_GPS_HINT =
  "Sua localização é usada apenas nesta verificação de distância e descartada em seguida. Não guardamos histórico de deslocamento.";

export const PRIVACY_EMERGENCY_NOTICE =
  "O SalvaVia não é serviço de emergência. Em risco, ligue 190 (Polícia Militar), 192 (SAMU), 193 (Bombeiros) ou 199 (Defesa Civil).";

export const ROUTE_SAFETY_COPY = "com menos ocorrências reportadas";

export const FORBIDDEN_PRIVACY_TERMS = [
  /an[oô]nim[oa]s?/i,
  /anonimato/i,
  /100%\s*segur[oa]/i,
  /ningu[eé]m\s+nunca\s+saber[aá]/i,
] as const;

export function findForbiddenPrivacyTerm(text: string): string | null {
  for (const pattern of FORBIDDEN_PRIVACY_TERMS) {
    const match = text.match(pattern);
    if (match) {
      return match[0];
    }
  }
  return null;
}
