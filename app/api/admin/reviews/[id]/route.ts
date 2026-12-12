import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { validateReviewPhotos } from "@/lib/review-validation";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (user?.role !== "admin") return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
  const { id } = await params;
  if (!uuid.test(id)) return NextResponse.json({ error: "Comentário inválido." }, { status: 400 });
  let createdAt: string | undefined;
  let photos: Array<{ id: string } | { bytes: Buffer; mimeType: string }> | undefined;
  try {
    const data = await request.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Informe os dados da alteração.");
    if (data.createdAt !== undefined) {
      if (typeof data.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data.createdAt) || !Number.isFinite(Date.parse(data.createdAt)) || new Date(data.createdAt).toISOString() !== data.createdAt) throw new Error("Informe uma data e hora válidas.");
      createdAt = data.createdAt;
    }
    if (data.photos !== undefined) {
      if (!Array.isArray(data.photos) || data.photos.length > 3) throw new Error("Use no máximo 3 fotos.");
      const kept = new Set<string>();
      photos = data.photos.map((photo: unknown) => {
        if (!photo || typeof photo !== "object") throw new Error("Foto inválida.");
        const item = photo as { id?: unknown; data?: unknown };
        if (typeof item.id === "string" && uuid.test(item.id) && item.data === undefined && !kept.has(item.id)) { kept.add(item.id); return { id: item.id }; }
        if (typeof item.data === "string" && item.id === undefined) return validateReviewPhotos([item.data])[0];
        throw new Error("Foto inválida ou duplicada.");
      });
    }
    if (createdAt === undefined && photos === undefined) throw new Error("Informe uma data ou alteração nas fotos.");
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Dados inválidos." }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const review = await client.query("SELECT id FROM receptor_reviews WHERE id=$1 FOR UPDATE", [id]);
    if (!review.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({ error: "Comentário não encontrado." }, { status: 404 }); }
    if (photos !== undefined) {
      const existing = await client.query("SELECT id FROM review_photos WHERE review_id=$1", [id]);
      const owned = new Set(existing.rows.map((photo) => photo.id));
      const keepIds = photos.flatMap((photo) => "id" in photo ? [photo.id] : []);
      if (keepIds.some((photoId) => !owned.has(photoId))) { await client.query("ROLLBACK"); return NextResponse.json({ error: "Uma das fotos não pertence a este comentário. Recarregue os dados." }, { status: 400 }); }
      await client.query("DELETE FROM review_photos WHERE review_id=$1 AND NOT (id=ANY($2::uuid[]))", [id, keepIds]);
      for (const [position, photo] of photos.entries()) {
        if ("id" in photo) await client.query("UPDATE review_photos SET position=$1 WHERE id=$2 AND review_id=$3", [position, photo.id, id]);
        else await client.query("INSERT INTO review_photos (review_id,position,mime_type,image_data) VALUES ($1,$2,$3,$4)", [id, position, photo.mimeType, photo.bytes]);
      }
    }
    if (createdAt !== undefined) await client.query("UPDATE receptor_reviews SET created_at=$1 WHERE id=$2", [createdAt, id]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK"); console.error(error);
    return NextResponse.json({ error: "Não foi possível salvar as alterações." }, { status: 500 });
  } finally { client.release(); }
}
