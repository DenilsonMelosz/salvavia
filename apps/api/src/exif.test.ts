import { describe, expect, it } from "vitest";
import { detectImageMime, stripJpegMetadata } from "./exif.js";

describe("stripJpegMetadata", () => {
  it("remove segmento APP1 (EXIF) preservando SOI e SOS", () => {
    const exifPayload = new TextEncoder().encode("Exif\0\0GPS_LAT_SECRET");
    const app1Len = exifPayload.length + 2;
    const jpeg = new Uint8Array([
      0xff,
      0xd8, // SOI
      0xff,
      0xe1, // APP1
      (app1Len >> 8) & 0xff,
      app1Len & 0xff,
      ...exifPayload,
      0xff,
      0xda, // SOS
      0x00,
      0x04,
      0xaa,
      0xbb,
      0xff,
      0xd9, // EOI
    ]);

    expect(detectImageMime(jpeg)).toBe("image/jpeg");
    const cleaned = stripJpegMetadata(jpeg);
    const cleanedText = new TextDecoder().decode(cleaned);
    expect(cleanedText).not.toContain("GPS_LAT_SECRET");
    expect(cleaned[0]).toBe(0xff);
    expect(cleaned[1]).toBe(0xd8);
    expect(cleaned[2]).toBe(0xff);
    expect(cleaned[3]).toBe(0xda);
  });

  it("rejeita arquivo inválido que não é imagem", () => {
    const fake = new TextEncoder().encode("<script>alert(1)</script>");
    expect(detectImageMime(fake)).toBeNull();
  });
});
