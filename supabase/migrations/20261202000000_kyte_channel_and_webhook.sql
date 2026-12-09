-- Migration: Substitui canal WHATSAPP por KYTE e prepara recepção automática via Webhook (Flowseller / E-mail)

-- 1. Atualiza registros legados (se houver) e a constraint de canal na tabela orders
UPDATE orders SET channel = 'KYTE' WHERE channel = 'WHATSAPP';

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_channel_check;
ALTER TABLE orders
  ADD CONSTRAINT orders_channel_check CHECK (channel IN ('SHOPEE', 'KYTE', 'MANUAL'));

-- 2. Metadados de recibos do Kyte em orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(40),
  ADD COLUMN IF NOT EXISTS seller_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS external_source VARCHAR(40),
  ADD COLUMN IF NOT EXISTS raw_receipt_text TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 3. Metadados em order_items (permite importar itens mesmo antes de vincular SKU no catálogo)
ALTER TABLE order_items
  ALTER COLUMN variant_id DROP NOT NULL;

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS variant_sku VARCHAR(80),
  ADD COLUMN IF NOT EXISTS product_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS unit_price NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS line_total NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS matched_in_catalog BOOLEAN DEFAULT false;

-- 4. Log de eventos de Webhook do Kyte / Flowseller (auditoria e idempotência)
CREATE TABLE IF NOT EXISTS kyte_webhook_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source VARCHAR(40) NOT NULL DEFAULT 'FLOWSELLER',
  order_number VARCHAR(50),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('PROCESSED', 'DUPLICATE', 'IGNORED', 'ERROR')),
  raw_payload JSONB NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kyte_webhook_order_number ON kyte_webhook_events(order_number);
CREATE INDEX IF NOT EXISTS idx_orders_channel_status ON orders(channel, status);
