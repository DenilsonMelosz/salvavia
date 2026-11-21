/**
 * Reprocessa imagem no navegador via Canvas (máx. 1280px) para remover
 * metadados EXIF/GPS antes mesmo do envio ao Worker (AGENTS.md, seção 6, regra 7).
 */
export async function sanitizeImageFileInBrowser(
  file: File,
  maxDimension = 1280,
): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Formato de imagem não suportado. Use JPEG, PNG ou WebP.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Não foi possível inicializar o canvas para limpar a imagem.");
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob) {
      throw new Error("Falha ao reprocessar a imagem.");
    }
    return blob;
  } finally {
    bitmap.close();
  }
}

export function isSafeHttpUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
