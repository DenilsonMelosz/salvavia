import { describe, expect, it } from "vitest";
import { sealAccessLogIpPort, signEs256Jwt, timingSafeEqualHex } from "./crypto.js";

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function unsealOffline(privateJwk: JsonWebKey, sealedJson: string): Promise<string> {
  const payload = JSON.parse(sealedJson) as {
    v: number;
    epk: JsonWebKey;
    salt: string;
    iv: string;
    ct: string;
  };
  const recipientPrivate = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const ephemeralPublic = await crypto.subtle.importKey(
    "jwk",
    payload.epk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: ephemeralPublic } as unknown as SubtleCryptoDeriveKeyAlgorithm,
    recipientPrivate,
    256,
  );
  const hkdfKey = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: base64UrlDecode(payload.salt),
      info: new TextEncoder().encode("salvavia-access-log-v2"),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlDecode(payload.iv) },
    aesKey,
    base64UrlDecode(payload.ct),
  );
  return new TextDecoder().decode(plaintext);
}

describe("criptografia de identidade e lacre legal", () => {
  it("lacra IP:porta com chave pública ECDH P-256 + HKDF-SHA-256 + AES-GCM e só decifra com a chave privada offline", async () => {
    const pair = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    )) as CryptoKeyPair;
    const pubJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
    const privJwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;

    const sealed = await sealAccessLogIpPort(pubJwk, "177.12.34.56:49152");
    expect(sealed).not.toContain("177.12.34.56");

    const opened = await unsealOffline(privJwk, sealed);
    expect(opened).toBe("177.12.34.56:49152");

    // Outra chave privada não consegue abrir
    const otherPair = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    )) as CryptoKeyPair;
    const wrongPriv = (await crypto.subtle.exportKey("jwk", otherPair.privateKey)) as JsonWebKey;
    await expect(unsealOffline(wrongPriv, sealed)).rejects.toThrow();
  });

  it("assina JWT ES256 e compara hashes em tempo constante", async () => {
    const pair = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const privJwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
    const jwt = await signEs256Jwt(privJwk, {
      sub: "author_1",
      role: "user",
      iat: 1000,
      exp: 1900,
    });
    expect(jwt.split(".")).toHaveLength(3);
    expect(timingSafeEqualHex("abcd", "abcd")).toBe(true);
    expect(timingSafeEqualHex("abcd", "abce")).toBe(false);
  });
});
