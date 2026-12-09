import { ensureDatabase, pool } from "@/lib/db";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  await ensureDatabase();
  const result = await pool.query("SELECT mime_type,image_data FROM review_photos WHERE id=$1", [id]);
  if (!result.rowCount) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(result.rows[0].image_data), { headers: { "Content-Type": result.rows[0].mime_type, "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=3600" } });
}
