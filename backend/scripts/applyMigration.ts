import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL não definida em backend/.env');
  }

  const migrationPath = path.resolve(
    process.cwd(),
    '../supabase/migrations/20261210000000_helenbox_v2_final.sql'
  );
  if (!fs.existsSync(migrationPath)) {
    throw new Error(`Arquivo de migration não encontrado: ${migrationPath}`);
  }

  const sql = fs.readFileSync(migrationPath, 'utf-8');
  console.log(`Conectando ao PostgreSQL e aplicando migration (${sql.length} bytes)...`);

  const client = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  await client.connect();
  try {
    await client.query(sql);
    const tables = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;`
    );
    console.log('Migration aplicada com sucesso! Tabelas em public:');
    console.log(tables.rows.map((r) => `  - ${r.tablename}`).join('\n'));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Falha ao aplicar migration:', err.message || err);
  if (err.code) console.error('PG_ERROR_CODE:', err.code);
  process.exit(1);
});
