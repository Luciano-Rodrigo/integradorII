export function validateReview(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Avaliação inválida.");
  const { receptorId, rating, comment, photos = [] } = data as Record<string, unknown>;
  if (typeof receptorId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(receptorId)) throw new Error("Receptor inválido.");
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Escolha uma nota de 1 a 5.");
  if (typeof comment !== "string" || !comment.trim() || comment.trim().length > 2000) throw new Error("Escreva um comentário de até 2.000 caracteres.");
  const images = validateReviewPhotos(photos);
  return { receptorId, rating, comment: comment.trim(), images };
}

export function validateReviewPhotos(photos: unknown) {
  if (!Array.isArray(photos) || photos.length > 3) throw new Error("Adicione no máximo 3 fotos.");
  const images = photos.map((photo: unknown) => {
    if (typeof photo !== "string" || photo.length > 2_800_000) throw new Error("Cada foto deve ter até 2 MB.");
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
    if (!match) throw new Error("Use fotos JPG, PNG ou WebP.");
    const bytes = Buffer.from(match[2], "base64");
    const valid = match[1] === "jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : match[1] === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if (!valid || bytes.length > 2 * 1024 * 1024) throw new Error("Arquivo de imagem inválido ou maior que 2 MB.");
    return { bytes, mimeType: `image/${match[1]}` };
  });
  return images;
}
