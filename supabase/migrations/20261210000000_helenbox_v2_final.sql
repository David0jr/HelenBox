-- =====================================================================
-- HELENBOX WMS v2 — SCHEMA FINAL DE PRODUÇÃO (SUPABASE / POSTGRESQL)
-- Arquitetura: Galpão -> Piso -> Rua | EANs N:M | Trava Atômica de Pedido
-- Pode ser executado diretamente no SQL Editor de um projeto novo no Supabase.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =====================================================================
-- 1. PERFIS DE EQUIPE (ligado ao Supabase Auth)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'OPERATOR' CHECK (role IN ('ADMIN', 'OPERATOR')),
  avatar_url TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  alert_low_stock BOOLEAN NOT NULL DEFAULT TRUE,
  alert_divergence BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'OPERATOR')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- =====================================================================
-- 2. ESTRUTURA FÍSICA: GALPÃO -> PISO / ANDAR -> RUA (SEM PRATELEIRAS)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.storage_floors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_code VARCHAR(20) NOT NULL REFERENCES public.warehouses(code) ON UPDATE CASCADE ON DELETE CASCADE,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (warehouse_code, code)
);

CREATE TABLE IF NOT EXISTS public.storage_aisles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_code VARCHAR(20) NOT NULL REFERENCES public.warehouses(code) ON UPDATE CASCADE ON DELETE CASCADE,
  floor_code VARCHAR(20) NOT NULL,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (warehouse_code, floor_code, code),
  FOREIGN KEY (warehouse_code, floor_code)
    REFERENCES public.storage_floors(warehouse_code, code)
    ON UPDATE CASCADE ON DELETE CASCADE
);

-- Seed inicial de Galpões, Pisos e Ruas padrão Helen Color
INSERT INTO public.warehouses (code, name, address) VALUES
  ('DEP1', 'Galpão 1 - Matriz (São Paulo)', 'Centro de Distribuição Principal'),
  ('DEP2', 'Galpão 2 - Filial (Expedição Shopee)', 'Unidade Expedição E-commerce'),
  ('DEP3', 'Loja (DEP3)', 'Área de Loja e Retirada')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.storage_floors (warehouse_code, code, name, description) VALUES
  ('DEP1', 'P1', 'Piso 1', 'Térreo — Giro Rápido'),
  ('DEP1', 'P2', 'Piso 2', 'Estoque & Coleções'),
  ('DEP1', 'P3', 'Piso 3', 'Caixas Master & Reserva'),
  ('DEP2', 'P1', 'Piso 1', 'Expedição Shopee'),
  ('DEP2', 'P2', 'Piso 2', 'Pulmão & Reserva'),
  ('DEP3', 'P1', 'Piso 1', 'Área de Loja')
ON CONFLICT (warehouse_code, code) DO NOTHING;

INSERT INTO public.storage_aisles (warehouse_code, floor_code, code, name, description) VALUES
  ('DEP1', 'P1', 'A', 'Rua A', 'Esmaltes & Cuidados'),
  ('DEP1', 'P1', 'B', 'Rua B', 'Esmaltes em Gel'),
  ('DEP1', 'P1', 'C', 'Rua C', 'Géis Construtores'),
  ('DEP1', 'P1', 'D', 'Rua D', 'Pincéis & Lixas'),
  ('DEP1', 'P1', 'E', 'Rua E', 'Preparadores'),
  ('DEP1', 'P2', 'A', 'Rua A', 'Cílios & Lash'),
  ('DEP1', 'P2', 'B', 'Rua B', 'Coleções Sazonais'),
  ('DEP1', 'P2', 'C', 'Rua C', 'Equipamentos'),
  ('DEP1', 'P3', 'A', 'Rua A', 'Caixas Master'),
  ('DEP1', 'P3', 'B', 'Rua B', 'Embalagens'),
  ('DEP2', 'P1', 'A', 'Rua A', 'Separação Rápida'),
  ('DEP2', 'P1', 'B', 'Rua B', 'Cabines & Motores'),
  ('DEP2', 'P2', 'A', 'Rua A', 'Estoque Reserva'),
  ('DEP3', 'P1', 'A', 'Rua A', 'Balcão & Vitrine')
ON CONFLICT (warehouse_code, floor_code, code) DO NOTHING;

-- =====================================================================
-- 3. CATÁLOGO DE PRODUTOS, VARIAÇÕES E CÓDIGOS DE BARRAS N:M
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_kyte_id VARCHAR(100) UNIQUE,
  sku_helenbox VARCHAR(80) UNIQUE NOT NULL,
  supplier_code VARCHAR(80) NOT NULL,
  name_pt VARCHAR(255) NOT NULL,
  name_cn VARCHAR(255),
  brand VARCHAR(100) NOT NULL DEFAULT 'Helen Color',
  category VARCHAR(120) NOT NULL,
  has_expiry BOOLEAN NOT NULL DEFAULT FALSE,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_sku VARCHAR(100) UNIQUE NOT NULL,
  aroma_flavor VARCHAR(160),
  color_tone VARCHAR(80),
  collection_code VARCHAR(40),
  color_code VARCHAR(40),
  color_name VARCHAR(120),
  hex_color VARCHAR(16),
  volume VARCHAR(30) NOT NULL DEFAULT 'Peça',
  unit_label VARCHAR(30) NOT NULL DEFAULT 'Peça',
  packaging_info VARCHAR(255),
  stock_units INTEGER NOT NULL DEFAULT 0 CHECK (stock_units >= 0),
  boxes_count INTEGER NOT NULL DEFAULT 0 CHECK (boxes_count >= 0),
  units_per_box INTEGER NOT NULL DEFAULT 12 CHECK (units_per_box > 0),
  is_mixed_box BOOLEAN NOT NULL DEFAULT FALSE,
  box_numbers VARCHAR(120),
  warehouse_code VARCHAR(20) NOT NULL DEFAULT 'DEP1',
  floor_code VARCHAR(20) NOT NULL DEFAULT 'P1',
  aisle_code VARCHAR(20) NOT NULL DEFAULT 'A',
  image_url TEXT,
  expiration_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tabela N:M de Códigos de Barras:
-- - Permite 1 EAN -> N produtos diferentes (ex: 6911832124625 -> CGJ-3644 e CGJ-4002PK)
-- - Permite 1 produto -> N EANs diferentes (lotes novos/antigos, frasco e caixinha)
-- - variant_id NULL significa que o EAN vale para todas as cores da coleção (ex: RZJY-17)
CREATE TABLE IF NOT EXISTS public.product_barcodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode VARCHAR(80) NOT NULL,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  kind VARCHAR(10) NOT NULL DEFAULT 'UNIT' CHECK (kind IN ('UNIT', 'BOX')),
  multiplier INTEGER NOT NULL DEFAULT 1 CHECK (multiplier > 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (barcode, product_id, variant_id, kind)
);

-- =====================================================================
-- 4. PEDIDOS, ITENS, TRAVA DE OPERADOR E DIVERGÊNCIAS
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(80) UNIQUE NOT NULL,
  channel VARCHAR(20) NOT NULL CHECK (channel IN ('SHOPEE', 'KYTE', 'MANUAL')),
  customer_name VARCHAR(160) NOT NULL,
  customer_phone VARCHAR(40),
  seller_name VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PICKING', 'CHECKED', 'DISPATCHED')),
  assigned_to_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_to_name VARCHAR(120),
  locked_at TIMESTAMPTZ,
  total_items INTEGER NOT NULL DEFAULT 0,
  scanned_items INTEGER NOT NULL DEFAULT 0,
  has_divergence BOOLEAN NOT NULL DEFAULT FALSE,
  external_source VARCHAR(40),
  raw_receipt_text TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  variant_sku VARCHAR(100) NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  collection_code VARCHAR(40),
  color_code VARCHAR(40),
  uom_type VARCHAR(10) NOT NULL DEFAULT 'UN',
  quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
  quantity_scanned INTEGER NOT NULL DEFAULT 0 CHECK (quantity_scanned >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CHECKED')),
  matched_in_catalog BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.order_divergences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  scanned_code VARCHAR(80) NOT NULL,
  divergence_type VARCHAR(30) NOT NULL CHECK (divergence_type IN ('NOT_IN_ORDER', 'QUANTITY_EXCEEDED', 'WRONG_COLOR', 'OTHER')),
  reason TEXT NOT NULL,
  operator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  operator_name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.kyte_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source VARCHAR(40) NOT NULL DEFAULT 'FLOWSELLER',
  order_number VARCHAR(80),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('PROCESSED', 'DUPLICATE', 'IGNORED', 'ERROR')),
  raw_payload JSONB NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- 5. MOVIMENTAÇÕES DE ESTOQUE, INVOICES E AUDITORIA
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  variant_sku VARCHAR(100),
  product_name VARCHAR(255) NOT NULL,
  movement_type VARCHAR(20) NOT NULL CHECK (movement_type IN ('IN_INVOICE', 'OUT_ORDER', 'TRANSFER', 'ADJUST')),
  quantity_units INTEGER NOT NULL,
  uom_detected VARCHAR(10) NOT NULL DEFAULT 'UN',
  barcode_scanned VARCHAR(80),
  from_address VARCHAR(80),
  to_address VARCHAR(80),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number VARCHAR(80),
  channel VARCHAR(30),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name VARCHAR(120) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name VARCHAR(120) NOT NULL,
  action_type VARCHAR(40) NOT NULL,
  location VARCHAR(120),
  target_id VARCHAR(120),
  query_term VARCHAR(255),
  details TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supplier_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(80) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSED', 'RECONCILED')),
  total_items INTEGER NOT NULL DEFAULT 0,
  total_pieces INTEGER NOT NULL DEFAULT 0,
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.supplier_invoices(id) ON DELETE CASCADE,
  supplier_code VARCHAR(80) NOT NULL,
  raw_name_cn VARCHAR(255),
  translated_name_pt VARCHAR(255) NOT NULL,
  quantity_pcs INTEGER NOT NULL DEFAULT 0,
  master_boxes INTEGER NOT NULL DEFAULT 0,
  matched_variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  physical_checked_qty INTEGER NOT NULL DEFAULT 0,
  stock_fed BOOLEAN NOT NULL DEFAULT FALSE
);

-- =====================================================================
-- 6. FUNÇÃO ATÔMICA: TRAVA DE 1 PEDIDO POR VEZ ENTRE CELULARES
-- =====================================================================
CREATE OR REPLACE FUNCTION public.claim_order_for_picking(
  p_order_id UUID,
  p_user_id UUID,
  p_user_name TEXT
)
RETURNS TABLE (
  ok BOOLEAN,
  error_code TEXT,
  message TEXT,
  claimed_order_id UUID
) AS $$
DECLARE
  v_active_order_number VARCHAR(80);
  v_target public.orders%ROWTYPE;
BEGIN
  -- 1. Verifica se o operador já possui outro pedido ativo em separação
  SELECT order_number INTO v_active_order_number
  FROM public.orders
  WHERE status = 'PICKING'
    AND assigned_to_id = p_user_id
    AND id <> p_order_id
  LIMIT 1;

  IF v_active_order_number IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, 'ALREADY_HAS_ACTIVE_ORDER',
      'Você já está separando o pedido ' || v_active_order_number || '. Finalize ou cancele antes de iniciar outro.',
      NULL::UUID;
    RETURN;
  END IF;

  -- 2. Trava a linha do pedido alvo (evita 2 celulares pegarem o mesmo pedido)
  SELECT * INTO v_target
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'ORDER_NOT_FOUND', 'Pedido não encontrado.', NULL::UUID;
    RETURN;
  END IF;

  IF v_target.status = 'PICKING' AND v_target.assigned_to_id IS NOT NULL AND v_target.assigned_to_id <> p_user_id THEN
    RETURN QUERY SELECT FALSE, 'ORDER_LOCKED_BY_OTHER',
      'Pedido já está em separação por ' || COALESCE(v_target.assigned_to_name, 'outro operador') || '.',
      NULL::UUID;
    RETURN;
  END IF;

  IF v_target.status NOT IN ('PENDING', 'PICKING') THEN
    RETURN QUERY SELECT FALSE, 'INVALID_STATUS',
      'Este pedido já foi finalizado ou expedido.',
      NULL::UUID;
    RETURN;
  END IF;

  UPDATE public.orders
  SET status = 'PICKING',
      assigned_to_id = p_user_id,
      assigned_to_name = p_user_name,
      locked_at = COALESCE(locked_at, now()),
      updated_at = now()
  WHERE id = p_order_id;

  RETURN QUERY SELECT TRUE, NULL::TEXT, 'Pedido travado para separação.', p_order_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================================
-- 7. ÍNDICES DE ALTA PERFORMANCE
-- =====================================================================
CREATE INDEX IF NOT EXISTS idx_products_supplier_code ON public.products (LOWER(supplier_code));
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_variants_product ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_variants_location ON public.product_variants (warehouse_code, floor_code, aisle_code);
CREATE INDEX IF NOT EXISTS idx_barcodes_code ON public.product_barcodes (LOWER(barcode));
CREATE INDEX IF NOT EXISTS idx_barcodes_product ON public.product_barcodes (product_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders (status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_orders_assigned ON public.orders (assigned_to_id) WHERE status = 'PICKING';
CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_movements_created ON public.stock_movements (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_movements_type ON public.stock_movements (movement_type);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON public.audit_logs (action_type);

-- =====================================================================
-- 8. ROW LEVEL SECURITY (RLS) + STORAGE BUCKET PARA AVATARES
-- =====================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_aisles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_barcodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_divergences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;

-- Nota: O backend usa SUPABASE_SERVICE_ROLE_KEY (server-to-server seguro) e aplica RBAC
-- nos casos de uso; usuários autenticados têm leitura controlada caso usem Realtime.
DROP POLICY IF EXISTS "profiles_self_read" ON public.profiles;
CREATE POLICY "profiles_self_read" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;
