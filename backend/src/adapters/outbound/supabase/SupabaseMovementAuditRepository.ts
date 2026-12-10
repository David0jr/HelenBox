import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditLogEntity,
  PaginatedResult,
  StockMovementEntity,
} from '../../../domain/entities/index.js';
import type {
  IAuditRepository,
  IMovementRepository,
  ListAuditFilter,
  ListMovementsFilter,
} from '../../../domain/ports/out/repositories.js';
import { DomainError } from '../../../domain/errors/DomainError.js';

export class SupabaseMovementRepository implements IMovementRepository {
  constructor(private readonly db: SupabaseClient) {}

  async list(filter: ListMovementsFilter): Promise<PaginatedResult<StockMovementEntity>> {
    const from = (filter.page - 1) * filter.limit;
    const to = from + filter.limit - 1;

    let q = this.db
      .from('stock_movements')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (filter.movementType) q = q.eq('movement_type', filter.movementType);
    if (filter.startDate) q = q.gte('created_at', `${filter.startDate}T00:00:00Z`);
    if (filter.endDate) q = q.lte('created_at', `${filter.endDate}T23:59:59Z`);
    if (filter.search?.trim()) {
      const s = filter.search.trim();
      q = q.or(`product_name.ilike.%${s}%,variant_sku.ilike.%${s}%,user_name.ilike.%${s}%,order_number.ilike.%${s}%`);
    }

    const { data, count, error } = await q.range(from, to);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const total = count || 0;
    return {
      items: (data || []) as StockMovementEntity[],
      total,
      page: filter.page,
      limit: filter.limit,
      totalPages: Math.max(1, Math.ceil(total / filter.limit)),
    };
  }

  async create(input: Omit<StockMovementEntity, 'id' | 'created_at'>): Promise<StockMovementEntity> {
    const { data, error } = await this.db
      .from('stock_movements')
      .insert(input)
      .select()
      .single();
    if (error || !data) throw new DomainError(error?.message || 'Erro ao gravar movimentação.', 'DB_ERROR', 500);
    return data as StockMovementEntity;
  }

  async getTotals(filter: Pick<ListMovementsFilter, 'startDate' | 'endDate' | 'search'>) {
    let q = this.db.from('stock_movements').select('movement_type, quantity_units');
    if (filter.startDate) q = q.gte('created_at', `${filter.startDate}T00:00:00Z`);
    if (filter.endDate) q = q.lte('created_at', `${filter.endDate}T23:59:59Z`);
    if (filter.search?.trim()) {
      const s = filter.search.trim();
      q = q.or(`product_name.ilike.%${s}%,variant_sku.ilike.%${s}%,user_name.ilike.%${s}%,order_number.ilike.%${s}%`);
    }
    const { data, error } = await q;
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const rows = data || [];
    return {
      totalInUnits: rows
        .filter((r) => r.movement_type === 'IN_INVOICE')
        .reduce((acc, r) => acc + Number(r.quantity_units || 0), 0),
      totalOutUnits: rows
        .filter((r) => r.movement_type === 'OUT_ORDER')
        .reduce((acc, r) => acc + Number(r.quantity_units || 0), 0),
      totalTransfers: rows.filter((r) => r.movement_type === 'TRANSFER').length,
    };
  }
}

export class SupabaseAuditRepository implements IAuditRepository {
  constructor(private readonly db: SupabaseClient) {}

  async list(filter: ListAuditFilter): Promise<PaginatedResult<AuditLogEntity>> {
    const from = (filter.page - 1) * filter.limit;
    const to = from + filter.limit - 1;

    let q = this.db
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (filter.category && filter.category !== 'ALL') {
      if (filter.category === 'PICKING') q = q.in('action_type', ['SCAN_OUT', 'KYTE_IMPORT', 'CANCEL_PICKING']);
      if (filter.category === 'DIVERGENCE') q = q.eq('action_type', 'SCAN_DIVERGENCE');
      if (filter.category === 'STOCK') {
        q = q.in('action_type', [
          'RELOCATE',
          'CREATE_PRODUCT',
          'UPDATE_PRODUCT',
          'DELETE_PRODUCT',
          'LINK_BARCODE',
          'UNLINK_BARCODE',
          'WAREHOUSE_CHANGE',
          'INVOICE_IMPORT',
        ]);
      }
      if (filter.category === 'ACCESS') q = q.eq('action_type', 'LOGIN');
    }

    if (filter.startDate) q = q.gte('created_at', `${filter.startDate}T00:00:00Z`);
    if (filter.endDate) q = q.lte('created_at', `${filter.endDate}T23:59:59Z`);
    if (filter.search?.trim()) {
      const s = filter.search.trim();
      q = q.or(`user_name.ilike.%${s}%,details.ilike.%${s}%,target_id.ilike.%${s}%,location.ilike.%${s}%`);
    }

    const { data, count, error } = await q.range(from, to);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const total = count || 0;
    return {
      items: (data || []) as AuditLogEntity[],
      total,
      page: filter.page,
      limit: filter.limit,
      totalPages: Math.max(1, Math.ceil(total / filter.limit)),
    };
  }

  async create(input: Omit<AuditLogEntity, 'id' | 'created_at'>): Promise<AuditLogEntity> {
    const { data, error } = await this.db
      .from('audit_logs')
      .insert(input)
      .select()
      .single();
    if (error || !data) throw new DomainError(error?.message || 'Erro ao gravar auditoria.', 'DB_ERROR', 500);
    return data as AuditLogEntity;
  }
}
