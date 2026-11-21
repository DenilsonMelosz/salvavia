/**
 * Valida magic bytes e remove segmentos de metadados (EXIF/APP1, APP2..APP15, COM)
 * de imagens JPEG em < 0,5 ms de CPU, respeitando o limite de 10 ms dos Workers.
 */

export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

export function detectImageMime(bytes: Uint8Array): SupportedImageMime | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (detectImageMime(bytes) !== "image/jpeg") {
    throw new Error("Arquivo não é um JPEG válido.");
  }

  const chunks: Uint8Array[] = [bytes.slice(0, 2)]; // SOI (FF D8)
  let offset = 2;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      chunks.push(bytes.slice(offset));
      break;
    }

    const marker = bytes[offset + 1]!;
    // SOS (Start of Scan - FF DA) ou EOI (FF D9): copia o restante intacto
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.slice(offset));
      break;
    }

    // Marcadores sem payload (RSTn, TEM)
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.slice(offset, offset + 2));
      offset += 2;
      continue;
    }

    if (offset + 3 >= bytes.length) break;
    const segLen = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    const segEnd = offset + 2 + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      break;
    }

    // Remove APP1 (EXIF/XMP), APP2..APP15 (ICC/IPTC/outros) e COM (0xFE)
    const isMetadataMarker = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadataMarker) {
      chunks.push(bytes.slice(offset, segEnd));
    }

    offset = segEnd;
  }

  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
