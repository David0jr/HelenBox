import 'dotenv/config';
import { Client } from 'pg';

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida em backend/.env');

  const pg = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
  });

  await pg.connect();
  try {
    await pg.query(
      'UPDATE public.product_variants SET stock_units = 0, boxes_count = 0, is_mixed_box = false, box_numbers = NULL;'
    );
    const stats = await pg.query(`
      SELECT
        (SELECT COUNT(*)::int FROM public.products) AS products,
        (SELECT COUNT(*)::int FROM public.product_variants) AS variants,
        (SELECT COUNT(*)::int FROM public.product_barcodes) AS barcodes,
        (SELECT COALESCE(SUM(stock_units), 0)::int FROM public.product_variants) AS total_units,
        (SELECT COALESCE(SUM(boxes_count), 0)::int FROM public.product_variants) AS total_boxes,
        (SELECT COUNT(*)::int FROM public.orders) AS orders,
        (SELECT COUNT(*)::int FROM public.stock_movements) AS movements
    `);
    console.log('✓ ESTOQUE ZERADO COM SUCESSO (produtos e EANs preservados):', JSON.stringify(stats.rows[0]));
  } finally {
    await pg.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
