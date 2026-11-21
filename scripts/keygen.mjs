// Gera pares de chaves ECDSA P-256 (JWT) e ECDH P-256 (lacre do access_log)
// Execute localmente e salve as saídas apenas em .dev.vars ou `wrangler secret`.
import { webcrypto } from "node:crypto";

async function main() {
  const jwtPair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const jwtPrivate = await webcrypto.subtle.exportKey("jwk", jwtPair.privateKey);
  const jwtPublic = await webcrypto.subtle.exportKey("jwk", jwtPair.publicKey);

  const legalPair = await webcrypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const legalPublic = await webcrypto.subtle.exportKey("jwk", legalPair.publicKey);
  const legalPrivate = await webcrypto.subtle.exportKey("jwk", legalPair.privateKey);

  console.log("# --- apps/auth (.dev.vars ou wrangler secret) ---");
  console.log(`JWT_PRIVATE_JWK='${JSON.stringify(jwtPrivate)}'`);
  console.log(`LEGAL_LOG_PUBLIC_JWK='${JSON.stringify(legalPublic)}'`);
  console.log("\n# --- apps/api (.dev.vars ou wrangler secret) ---");
  console.log(`JWT_PUBLIC_JWK='${JSON.stringify(jwtPublic)}'`);
  console.log("\n# --- OFFLINE (papel jurídico — NUNCA colocar em Workers ou Git) ---");
  console.log(`LEGAL_LOG_PRIVATE_JWK='${JSON.stringify(legalPrivate)}'`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
