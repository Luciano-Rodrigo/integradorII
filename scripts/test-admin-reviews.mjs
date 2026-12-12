import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

let user = null;
let missing = false;
let queries = [];
const reviewId = "12345678-1234-1234-1234-123456789abc";
const photoId = "87654321-1234-1234-1234-123456789abc";
const client = {
  async query(sql, values) {
    queries.push({ sql, values });
    if (sql.startsWith("SELECT id FROM receptor_reviews")) return { rowCount: missing ? 0 : 1, rows: missing ? [] : [{ id: reviewId }] };
    if (sql.startsWith("SELECT id FROM review_photos")) return { rows: [{ id: photoId }] };
    return { rowCount: 1, rows: [] };
  },
  release() {},
};
function load(path, imports = {}) {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", source)((name) => {
    if (!(name in imports)) throw new Error(`Unexpected import ${name}`);
    return imports[name];
  }, exports);
  return exports;
}
const validation = load("../lib/review-validation.ts");
const imports = {
  "next/server": { NextResponse: { json: (body, options = {}) => Response.json(body, options) } },
  "@/lib/auth": { currentUser: async () => user },
  "@/lib/db": { pool: { connect: async () => client, query: (...args) => client.query(...args) } },
  "@/lib/review-validation": validation,
};
const { PATCH } = load("../app/api/admin/reviews/[id]/route.ts", imports);
const { GET } = load("../app/api/admin/reviews/route.ts", imports);
const patch = (data) => PATCH(new Request("http://localhost/api/admin/reviews/" + reviewId, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }), { params: Promise.resolve({ id: reviewId }) });
for (const role of [null, "user"]) {
  user = role ? { id: "normal-user", role } : null;
  queries = [];
  assert.equal((await GET(new Request("http://localhost/api/admin/reviews"))).status, 403);
  assert.equal((await patch({ createdAt: "2026-12-01T12:30:00.000Z", photos: [] })).status, 403);
  assert.equal(queries.length, 0, "Forbidden callers must never reach the database");
}
user = { id: "admin-user", role: "admin" };
for (const invalid of [{}, { createdAt: "invalid" }, { createdAt: "2026-02-30T12:00:00.000Z" }, { photos: [{ id: photoId }, { id: photoId }] }, { photos: [{ data: "data:image/jpeg;base64,aGVsbG8=" }] }, { photos: Array(4).fill({ id: photoId }) }]) {
  assert.equal((await patch(invalid)).status, 400);
}
queries = [];
assert.equal((await patch({ photos: [{ id: reviewId }] })).status, 400, "Photos from another review must be rejected");
assert.equal(queries.at(-1).sql, "ROLLBACK");
assert.ok(!queries.some(({ sql }) => sql.startsWith("DELETE")));
queries = [];
assert.equal((await patch({ createdAt: "2026-12-01T12:30:00.000Z", photos: [] })).status, 200);
assert.ok(queries.some(({ sql, values }) => sql.startsWith("DELETE") && values[0] === reviewId && values[1].length === 0));
assert.ok(queries.some(({ sql, values }) => sql.startsWith("UPDATE receptor_reviews") && values[0] === "2026-12-01T12:30:00.000Z"));
assert.equal(queries.at(-1).sql, "COMMIT");
queries = [];
const photo = "data:image/png;base64,iVBORw0KGgo=";
assert.equal((await patch({ photos: [{ id: photoId }, { data: photo }] })).status, 200);
assert.ok(queries.some(({ sql }) => sql.startsWith("UPDATE review_photos")));
assert.ok(queries.some(({ sql }) => sql.startsWith("INSERT INTO review_photos")));
assert.ok(!queries.some(({ sql }) => sql.startsWith("UPDATE receptor_reviews")), "A photo-only update must preserve the date");
missing = true;
assert.equal((await patch({ photos: [] })).status, 404);
console.log("Admin reviews: permission checks, date validation, photo ownership, replacement, removal and transactions passed.");
