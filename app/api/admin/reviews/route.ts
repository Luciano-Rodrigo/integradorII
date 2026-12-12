import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { pool } from "@/lib/db";

export async function GET(request: Request) {
  const user = await currentUser();
  if (user?.role !== "admin") return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const page = Math.floor(Math.max(0, Math.min(10000, Number(params.get("page")) || 0)));
  const search = `%${(params.get("q") ?? "").trim().slice(0, 200)}%`;
  try {
    const result = await pool.query(
      `SELECT v.id, v.rating, v.comment, v.created_at, u.name AS author_name, r.organization_name AS receptor_name,
       COALESCE((SELECT json_agg(json_build_object('id',p.id,'url','/api/review-photos/' || p.id::text) ORDER BY p.position) FROM review_photos p WHERE p.review_id=v.id), '[]'::json) AS photos
       FROM receptor_reviews v JOIN users u ON u.id=v.user_id JOIN receptors r ON r.id=v.receptor_id
       WHERE r.organization_name ILIKE $1 OR u.name ILIKE $1 OR v.comment ILIKE $1
       ORDER BY v.created_at DESC, v.id DESC LIMIT 11 OFFSET $2`, [search, page * 10],
    );
    return NextResponse.json({ reviews: result.rows.slice(0, 10), hasMore: result.rows.length > 10 }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Não foi possível carregar os comentários." }, { status: 500 });
  }
}
