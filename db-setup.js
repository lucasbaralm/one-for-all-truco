import pg from 'pg';
import dotenv from 'dotenv';
// The project uses .env.local (the Next.js default), not .env, so it needs to be pointed at explicitly.
dotenv.config({ path: '.env.local' });
const { Client } = pg;

const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) {
  throw new Error('SUPABASE_DB_URL não está definida. Configure-a em .env.local.');
}

async function setup() {
  const client = new Client({
    connectionString,
  });

  try {
    await client.connect();
    console.log("Connected to the database");

    const query = `
      CREATE TABLE IF NOT EXISTS match_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        created_at timestamp with time zone DEFAULT timezone('utc'::text, now()),
        room_id text NOT NULL,
        winner_name text NOT NULL,
        players_summary jsonb NOT NULL
      );

      ALTER TABLE match_history ENABLE ROW LEVEL SECURITY;
      
      DO $$
      BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read access for match history') THEN
              CREATE POLICY "Public read access for match history" ON match_history FOR SELECT USING (true);
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public insert access for match history') THEN
              CREATE POLICY "Public insert access for match history" ON match_history FOR INSERT WITH CHECK (true);
          END IF;
      END
      $$;

      -- Keep-alive heartbeat (party/keepalive.ts): one row whose timestamp the Worker's daily cron bumps, so the free
      -- plan sees real database activity. RLS is on with no policies, so the anon key can't read or write the table;
      -- it can only call keepalive(), which runs as the function owner (SECURITY DEFINER) and does exactly one upsert.
      CREATE TABLE IF NOT EXISTS keepalive (
        id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        beat_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE keepalive ENABLE ROW LEVEL SECURITY;

      CREATE OR REPLACE FUNCTION public.keepalive() RETURNS timestamptz
      LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
        INSERT INTO keepalive (id, beat_at) VALUES (1, now())
        ON CONFLICT (id) DO UPDATE SET beat_at = excluded.beat_at
        RETURNING beat_at;
      $fn$;
      REVOKE ALL ON FUNCTION public.keepalive() FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION public.keepalive() TO anon;

      -- PostgREST only sees a new function after reloading its schema cache.
      NOTIFY pgrst, 'reload schema';
    `;

    await client.query(query);
    console.log("Table match_history, keepalive heartbeat and policies created successfully!");

  } catch (err) {
    console.error("Error setting up DB:", err);
  } finally {
    await client.end();
  }
}

setup();
