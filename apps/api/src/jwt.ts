import { JwtClaimsSchema, type JwtClaims } from "@salvavia/shared";

const decoder = new TextDecoder();
const encoder = new TextEncoder();

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Valida JWT ES256 usando exclusivamente a chave pública ECDSA P-256.
 * O Worker de conteúdo nunca possui a chave privada de assinatura.
 */
export async function verifyEs256Jwt(
  token: string,
  publicJwk: JsonWebKey,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<JwtClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];

  try {
    const header = JSON.parse(decoder.decode(base64UrlDecode(headerB64))) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== "ES256") return null;

    const key = await crypto.subtle.importKey(
      "jwk",
      publicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );

    const isValid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      base64UrlDecode(sigB64),
      encoder.encode(`${headerB64}.${payloadB64}`),
    );
    if (!isValid) return null;

    const rawClaims: unknown = JSON.parse(decoder.decode(base64UrlDecode(payloadB64)));
    const parsed = JwtClaimsSchema.safeParse(rawClaims);
    if (!parsed.success) return null;

    if (parsed.data.exp <= nowSeconds) return null;
    return parsed.data;
  } catch {
    return null;
  }
}
