import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { ensureDatabase, pool } from "@/lib/db";
import { validateReview } from "@/lib/review-validation";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const receptorId = params.get("receptorId");
  if (receptorId && !/^[0-9a-f-]{36}$/i.test(receptorId)) return NextResponse.json({ error: "Receptor inválido." }, { status: 400 });
  const page = Math.max(0, Math.min(10000, Number(params.get("page")) || 0));
  const limit = receptorId ? 10 : 3;
  try {
    await ensureDatabase();
    const result = await pool.query(
      `SELECT v.id, v.receptor_id, v.rating, v.comment, v.created_at, u.name AS author_name, r.organization_name AS receptor_name,
       ARRAY(SELECT '/api/review-photos/' || p.id::text FROM review_photos p WHERE p.review_id = v.id ORDER BY p.position) AS photos
       FROM receptor_reviews v JOIN users u ON u.id=v.user_id JOIN receptors r ON r.id=v.receptor_id
       ${receptorId ? "WHERE v.receptor_id=$1" : ""}
       ORDER BY v.created_at DESC, v.id DESC LIMIT ${limit} OFFSET ${receptorId ? Math.floor(page) * limit : 0}`,
      receptorId ? [receptorId] : [],
    );
    const stats = receptorId ? await pool.query("SELECT COUNT(*)::int AS total, ROUND(AVG(rating),1)::float AS average FROM receptor_reviews WHERE receptor_id=$1", [receptorId]) : null;
    return NextResponse.json({ reviews: result.rows, total: stats?.rows[0].total ?? result.rowCount, average: stats?.rows[0].average ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Não foi possível carregar os comentários." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Entre ou crie uma conta para avaliar." }, { status: 401 });
  let data;
  try { data = validateReview(await request.json()); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Avaliação inválida." }, { status: 400 }); }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const receptor = await client.query("SELECT id FROM receptors WHERE id=$1 FOR KEY SHARE", [data.receptorId]);
    if (!receptor.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({ error: "Receptor não encontrado." }, { status: 404 }); }
    const result = await client.query("INSERT INTO receptor_reviews (receptor_id,user_id,rating,comment) VALUES ($1,$2,$3,$4) RETURNING id", [data.receptorId, user.id, data.rating, data.comment]);
    for (const [position, photo] of data.images.entries()) {
      await client.query("INSERT INTO review_photos (review_id,position,mime_type,image_data) VALUES ($1,$2,$3,$4)", [result.rows[0].id, position, photo.mimeType, photo.bytes]);
    }
    await client.query("COMMIT");
    return NextResponse.json({ id: result.rows[0].id }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK"); console.error(error);
    return NextResponse.json({ error: "Não foi possível publicar sua avaliação." }, { status: 500 });
  } finally { client.release(); }
}
