import { Pool } from "pg";
import bcrypt from "bcryptjs";

const globalForDb = globalThis as unknown as { pool?: Pool; schemaReady?: Promise<void> };

export const pool =
  globalForDb.pool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
  });

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS receptor_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_name TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    materials TEXT[] NOT NULL DEFAULT '{}',
    offers_pickup BOOLEAN NOT NULL DEFAULT FALSE,
    pickup_conditions TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS receptor_requests_status_idx ON receptor_requests(status);
  CREATE TABLE IF NOT EXISTS receptors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_name TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    materials TEXT[] NOT NULL DEFAULT '{}',
    offers_pickup BOOLEAN NOT NULL DEFAULT FALSE,
    pickup_conditions TEXT,
    opening_hours TEXT NOT NULL DEFAULT 'Horário não informado',
    website TEXT,
    photo_url TEXT,
    photo_urls TEXT[] NOT NULL DEFAULT '{}',
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS receptors_location_idx ON receptors(latitude, longitude);
  ALTER TABLE receptors ADD COLUMN IF NOT EXISTS photo_url TEXT;
  ALTER TABLE receptors ADD COLUMN IF NOT EXISTS photo_urls TEXT[] NOT NULL DEFAULT '{}';
  UPDATE receptors SET photo_urls = ARRAY[photo_url] WHERE photo_url IS NOT NULL AND cardinality(photo_urls) = 0;
  CREATE TABLE IF NOT EXISTS receptor_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receptor_id UUID NOT NULL REFERENCES receptors(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL CHECK (length(btrim(comment)) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS receptor_reviews_recent_idx ON receptor_reviews(created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS receptor_reviews_place_idx ON receptor_reviews(receptor_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS review_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id UUID NOT NULL REFERENCES receptor_reviews(id) ON DELETE CASCADE,
    position SMALLINT NOT NULL,
    mime_type TEXT NOT NULL,
    image_data BYTEA NOT NULL
  );
  CREATE INDEX IF NOT EXISTS review_photos_review_idx ON review_photos(review_id);
  CREATE TABLE IF NOT EXISTS app_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

export async function ensureDatabase() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está configurada.");
  if (!globalForDb.schemaReady) {
    globalForDb.schemaReady = pool.query(schema).then(async () => {
      // Requested reset: execute only once per database, never on future deploys.
      const reset = await pool.query(
        "INSERT INTO app_migrations (name) VALUES ('reset_registered_receptors_20261111') ON CONFLICT DO NOTHING RETURNING name",
      );
      if (reset.rowCount) await pool.query("DELETE FROM receptors");
      const hasAdmin = await pool.query("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1");
      const initialEmail = process.env.ADMIN_INITIAL_EMAIL?.trim().toLowerCase();
      const initialPassword = process.env.ADMIN_INITIAL_PASSWORD;
      if (!hasAdmin.rowCount && initialEmail && initialPassword && initialPassword.length >= 12) {
        const passwordHash = await bcrypt.hash(initialPassword, 12);
        await pool.query(
          "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin') ON CONFLICT (email) DO NOTHING",
          ["Administrador", initialEmail, passwordHash],
        );
      }
    }).catch((error) => {
      globalForDb.schemaReady = undefined;
      throw error;
    });
  }
  return globalForDb.schemaReady;
}
