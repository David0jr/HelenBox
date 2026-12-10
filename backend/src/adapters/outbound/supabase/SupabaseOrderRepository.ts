import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthActor,
  OrderDivergenceEntity,
  OrderEntity,
  OrderItemEntity,
  OrderStatus,
} from '../../../domain/entities/index.js';
import type {
  ClaimOrderResult,
  CreateOrderInput,
  IOrderRepository,
  ListOrdersFilter,
} from '../../../domain/ports/out/repositories.js';
import { ConflictError, DomainError, NotFoundError } from '../../../domain/errors/DomainError.js';

function mapOrderRow(row: Record<string, unknown>): OrderEntity {
  return {
    id: String(row.id),
    order_number: String(row.order_number),
    channel: row.channel as OrderEntity['channel'],
    customer_name: String(row.customer_name),
    customer_phone: (row.customer_phone as string) ?? null,
    seller_name: (row.seller_name as string) ?? null,
    status: row.status as OrderStatus,
    assigned_to_id: (row.assigned_to_id as string) ?? null,
    assigned_to_name: (row.assigned_to_name as string) ?? null,
    locked_at: (row.locked_at as string) ?? null,
    total_items: Number(row.total_items || 0),
    scanned_items: Number(row.scanned_items || 0),
    has_divergence: Boolean(row.has_divergence),
    external_source: (row.external_source as string) ?? null,
    raw_receipt_text: (row.raw_receipt_text as string) ?? null,
    notes: (row.notes as string) ?? null,
    created_at: String(row.created_at),
    items: ((row.order_items as OrderItemEntity[]) || []),
    divergences: ((row.order_divergences as OrderDivergenceEntity[]) || []),
  };
}

export class SupabaseOrderRepository implements IOrderRepository {
  constructor(private readonly db: SupabaseClient) {}

  async list(filter: ListOrdersFilter): Promise<OrderEntity[]> {
    let q = this.db
      .from('orders')
      .select('*, order_items(*), order_divergences(*)')
      .order('created_at', { ascending: true });

    if (filter.status) q = q.eq('status', filter.status);
    if (filter.channel) q = q.eq('channel', filter.channel);
    if (filter.operatorName === 'UNASSIGNED') {
      q = q.is('assigned_to_name', null);
    } else if (filter.operatorName && filter.operatorName !== 'ALL') {
      q = q.ilike('assigned_to_name', `%${filter.operatorName}%`);
    }
    if (filter.search?.trim()) {
      const s = filter.search.trim();
      q = q.or(`order_number.ilike.%${s}%,customer_name.ilike.%${s}%`);
    }

    const { data, error } = await q;
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return (data || []).map((r) => mapOrderRow(r as Record<string, unknown>));
  }

  async findById(id: string): Promise<OrderEntity | null> {
    const { data, error } = await this.db
      .from('orders')
      .select('*, order_items(*), order_divergences(*)')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return data ? mapOrderRow(data as Record<string, unknown>) : null;
  }

  async findActivePickingByUser(userId: string): Promise<OrderEntity | null> {
    const { data, error } = await this.db
      .from('orders')
      .select('*, order_items(*), order_divergences(*)')
      .eq('status', 'PICKING')
      .eq('assigned_to_id', userId)
      .limit(1)
      .maybeSingle();
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return data ? mapOrderRow(data as Record<string, unknown>) : null;
  }

  async create(input: CreateOrderInput): Promise<OrderEntity> {
    const totalItems = input.items.reduce((acc, it) => acc + it.quantity_ordered, 0);

    const { data: ord, error: ordErr } = await this.db
      .from('orders')
      .insert({
        order_number: input.order_number.trim(),
        channel: input.channel,
        customer_name: input.customer_name.trim(),
        customer_phone: input.customer_phone || null,
        seller_name: input.seller_name || null,
        status: 'PENDING',
        total_items: totalItems,
        scanned_items: 0,
        external_source: input.external_source || null,
        raw_receipt_text: input.raw_receipt_text || null,
        notes: input.notes || null,
      })
      .select()
      .single();

    if (ordErr || !ord) {
      if (ordErr?.code === '23505') {
        throw new ConflictError(`Pedido ${input.order_number} já existe na esteira.`);
      }
      throw new DomainError(ordErr?.message || 'Erro ao criar pedido.', 'DB_ERROR', 500);
    }

    const itemsPayload = input.items.map((it) => ({
      order_id: ord.id,
      product_id: it.product_id || null,
      variant_id: it.variant_id || null,
      variant_sku: it.variant_sku,
      product_name: it.product_name,
      collection_code: it.collection_code || null,
      color_code: it.color_code || null,
      uom_type: it.uom_type || 'UN',
      quantity_ordered: it.quantity_ordered,
      quantity_scanned: 0,
      status: 'PENDING',
      matched_in_catalog: it.matched_in_catalog ?? true,
    }));

    const { error: itemsErr } = await this.db.from('order_items').insert(itemsPayload);
    if (itemsErr) throw new DomainError(itemsErr.message, 'DB_ERROR', 500);

    const full = await this.findById(String(ord.id));
    if (!full) throw new DomainError('Pedido criado não localizado.', 'DB_ERROR', 500);
    return full;
  }

  async claimForPicking(orderId: string, actor: AuthActor): Promise<ClaimOrderResult> {
    const { data, error } = await this.db.rpc('claim_order_for_picking', {
      p_order_id: orderId,
      p_user_id: actor.id,
      p_user_name: actor.name,
    });
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.ok) {
      return {
        ok: false,
        errorCode: row?.error_code || 'CLAIM_FAILED',
        message: row?.message || 'Não foi possível travar o pedido.',
      };
    }

    const order = await this.findById(orderId);
    return {
      ok: true,
      message: row.message || 'Pedido travado para separação.',
      order: order || undefined,
    };
  }

  async cancelPicking(orderId: string): Promise<OrderEntity> {
    await this.db
      .from('order_items')
      .update({ quantity_scanned: 0, status: 'PENDING' })
      .eq('order_id', orderId);

    const { error } = await this.db
      .from('orders')
      .update({
        status: 'PENDING',
        assigned_to_id: null,
        assigned_to_name: null,
        locked_at: null,
        scanned_items: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const refreshed = await this.findById(orderId);
    if (!refreshed) throw new NotFoundError('Pedido não encontrado.');
    return refreshed;
  }

  async updateItemScanned(orderId: string, itemId: string, nextQuantityScanned: number): Promise<OrderEntity> {
    const order = await this.findById(orderId);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    const item = order.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundError('Item não encontrado.');

    const clamped = Math.max(0, Math.min(item.quantity_ordered, nextQuantityScanned));
    const itemStatus = clamped >= item.quantity_ordered ? 'CHECKED' : 'PENDING';

    const { error: itemErr } = await this.db
      .from('order_items')
      .update({ quantity_scanned: clamped, status: itemStatus })
      .eq('id', itemId);
    if (itemErr) throw new DomainError(itemErr.message, 'DB_ERROR', 500);

    const newTotalScanned = order.items.reduce(
      (acc, i) => acc + (i.id === itemId ? clamped : i.quantity_scanned),
      0
    );
    await this.db
      .from('orders')
      .update({ scanned_items: newTotalScanned, updated_at: new Date().toISOString() })
      .eq('id', orderId);

    const refreshed = await this.findById(orderId);
    if (!refreshed) throw new NotFoundError('Pedido não encontrado.');
    return refreshed;
  }

  async removeOrderItem(orderId: string, itemId: string): Promise<OrderEntity> {
    const { error } = await this.db.from('order_items').delete().eq('id', itemId).eq('order_id', orderId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const refreshed = await this.findById(orderId);
    if (!refreshed) throw new NotFoundError('Pedido não encontrado.');

    const totalItems = refreshed.items.reduce((acc, i) => acc + i.quantity_ordered, 0);
    const scannedItems = refreshed.items.reduce((acc, i) => acc + i.quantity_scanned, 0);

    await this.db
      .from('orders')
      .update({ total_items: totalItems, scanned_items: scannedItems, updated_at: new Date().toISOString() })
      .eq('id', orderId);

    return { ...refreshed, total_items: totalItems, scanned_items: scannedItems };
  }

  async registerDivergence(input: {
    orderId: string;
    scannedCode: string;
    divergenceType: OrderDivergenceEntity['divergence_type'];
    reason: string;
    actor: AuthActor;
  }): Promise<OrderDivergenceEntity> {
    const { data, error } = await this.db
      .from('order_divergences')
      .insert({
        order_id: input.orderId,
        scanned_code: input.scannedCode,
        divergence_type: input.divergenceType,
        reason: input.reason,
        operator_id: input.actor.id,
        operator_name: input.actor.name,
      })
      .select()
      .single();

    if (error || !data) throw new DomainError(error?.message || 'Erro ao registrar divergência.', 'DB_ERROR', 500);

    await this.db
      .from('orders')
      .update({ has_divergence: true, updated_at: new Date().toISOString() })
      .eq('id', input.orderId);

    return data as OrderDivergenceEntity;
  }

  async updateStatus(orderId: string, status: OrderStatus, actor?: AuthActor): Promise<OrderEntity> {
    const updates: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (status === 'PENDING') {
      updates.assigned_to_id = null;
      updates.assigned_to_name = null;
      updates.locked_at = null;
      updates.scanned_items = 0;
    } else if (actor) {
      updates.assigned_to_id = actor.id;
      updates.assigned_to_name = actor.name;
    }

    const { error } = await this.db.from('orders').update(updates).eq('id', orderId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const refreshed = await this.findById(orderId);
    if (!refreshed) throw new NotFoundError('Pedido não encontrado.');
    return refreshed;
  }
}
