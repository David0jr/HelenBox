import type { AuthActor, OrderDivergenceEntity, OrderEntity, OrderStatus } from '../../domain/entities/index.js';
import type {
  CreateOrderInput,
  IAuditRepository,
  IMovementRepository,
  IOrderRepository,
  IProductRepository,
  ListOrdersFilter,
} from '../../domain/ports/out/repositories.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../domain/errors/DomainError.js';

export class OrderUseCases {
  constructor(
    private readonly orderRepo: IOrderRepository,
    private readonly productRepo: IProductRepository,
    private readonly movementRepo: IMovementRepository,
    private readonly auditRepo: IAuditRepository
  ) {}

  async listOrders(filter: ListOrdersFilter) {
    return this.orderRepo.list(filter);
  }

  async getOrderById(id: string): Promise<OrderEntity> {
    const order = await this.orderRepo.findById(id);
    if (!order) throw new NotFoundError('Pedido não encontrado.');
    return order;
  }

  async getMyActiveOrder(actor: AuthActor): Promise<OrderEntity | null> {
    return this.orderRepo.findActivePickingByUser(actor.id);
  }

  async createOrder(actor: AuthActor, input: CreateOrderInput): Promise<OrderEntity> {
    if (!input.order_number.trim() || !input.customer_name.trim() || input.items.length === 0) {
      throw new ValidationError('Número do pedido, cliente e ao menos 1 item são obrigatórios.');
    }
    const created = await this.orderRepo.create(input);

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: input.channel === 'KYTE' ? 'KYTE_IMPORT' : 'CREATE_ORDER',
      location: 'Esteira de Pedidos',
      target_id: created.order_number,
      details: `Adicionou pedido ${created.order_number} (${created.customer_name}, ${created.total_items} itens)`,
    });

    return created;
  }

  /**
   * Trava atômica de 1 pedido por vez (executa RPC transacional no PostgreSQL).
   */
  async claimOrder(actor: AuthActor, orderId: string): Promise<OrderEntity> {
    const res = await this.orderRepo.claimForPicking(orderId, actor);
    if (!res.ok || !res.order) {
      throw new ConflictError(res.message, res.errorCode || 'ORDER_CLAIM_CONFLICT');
    }

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'SCAN_OUT',
      location: 'Bipagem',
      target_id: res.order.order_number,
      details: `Iniciou separação do pedido ${res.order.order_number} (${res.order.channel})`,
    });

    return res.order;
  }

  async cancelPicking(actor: AuthActor, orderId: string): Promise<OrderEntity> {
    const order = await this.getOrderById(orderId);
    if (actor.role !== 'ADMIN' && order.assigned_to_id && order.assigned_to_id !== actor.id) {
      throw new ForbiddenError('Apenas o operador responsável ou um administrador pode cancelar a separação.');
    }
    const updated = await this.orderRepo.cancelPicking(orderId, actor);

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'CANCEL_PICKING',
      location: 'Bipagem',
      target_id: updated.order_number,
      details: `Cancelou a separação e devolveu ${updated.order_number} para Pendentes`,
    });

    return updated;
  }

  async scanOrderItem(
    actor: AuthActor,
    input: { orderId: string; itemId: string; incrementBy: number; scannedCode: string }
  ): Promise<OrderEntity> {
    const order = await this.getOrderById(input.orderId);
    if (order.status !== 'PICKING') {
      throw new ConflictError('O pedido precisa estar em separação para bipar itens.');
    }
    if (actor.role !== 'ADMIN' && order.assigned_to_id && order.assigned_to_id !== actor.id) {
      throw new ForbiddenError(`Pedido travado por ${order.assigned_to_name || 'outro operador'}.`);
    }

    const item = order.items.find((i) => i.id === input.itemId);
    if (!item) throw new NotFoundError('Item não pertence a este pedido.');

    const nextQty = item.quantity_scanned + Math.max(1, input.incrementBy);
    if (nextQty > item.quantity_ordered) {
      throw new ConflictError(
        `Quantidade excede o pedido (${item.quantity_scanned}/${item.quantity_ordered}).`,
        'QUANTITY_EXCEEDED'
      );
    }

    return this.orderRepo.updateItemScanned(order.id, item.id, nextQty);
  }

  async decrementOrderItem(actor: AuthActor, orderId: string, itemId: string): Promise<OrderEntity> {
    const order = await this.getOrderById(orderId);
    if (actor.role !== 'ADMIN' && order.assigned_to_id && order.assigned_to_id !== actor.id) {
      throw new ForbiddenError('Sem permissão para alterar este pedido.');
    }
    const item = order.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundError('Item não encontrado.');

    const nextQty = Math.max(0, item.quantity_scanned - 1);
    return this.orderRepo.updateItemScanned(order.id, item.id, nextQty);
  }

  async removeOrderItem(actor: AuthActor, orderId: string, itemId: string): Promise<OrderEntity> {
    const order = await this.getOrderById(orderId);
    if (actor.role !== 'ADMIN' && order.assigned_to_id && order.assigned_to_id !== actor.id) {
      throw new ForbiddenError('Sem permissão para alterar este pedido.');
    }
    return this.orderRepo.removeOrderItem(order.id, itemId);
  }

  async registerDivergence(
    actor: AuthActor,
    input: {
      orderId: string;
      scannedCode: string;
      divergenceType: OrderDivergenceEntity['divergence_type'];
      reason: string;
    }
  ): Promise<OrderDivergenceEntity> {
    const order = await this.getOrderById(input.orderId);
    const created = await this.orderRepo.registerDivergence({
      orderId: order.id,
      scannedCode: input.scannedCode.trim(),
      divergenceType: input.divergenceType,
      reason: input.reason.trim(),
      actor,
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'SCAN_DIVERGENCE',
      location: 'Bipagem',
      target_id: order.order_number,
      details: `Divergência (${input.scannedCode}) no pedido ${order.order_number}: ${input.reason}`,
    });

    return created;
  }

  /**
   * Finaliza a conferência do pedido, dá baixa real no estoque de cada item conferido
   * e registra as saídas em stock_movements.
   */
  async finalizeOrder(actor: AuthActor, orderId: string): Promise<OrderEntity> {
    const order = await this.getOrderById(orderId);
    if (order.status !== 'PICKING') {
      throw new ConflictError('Apenas pedidos em separação podem ser finalizados.');
    }
    if (actor.role !== 'ADMIN' && order.assigned_to_id && order.assigned_to_id !== actor.id) {
      throw new ForbiddenError('Este pedido está travado por outro operador.');
    }

    const updated = await this.orderRepo.updateStatus(order.id, 'CHECKED', actor);

    // Baixa no estoque + registro imutável de movimentação para cada item conferido
    for (const item of updated.items) {
      if (item.quantity_scanned <= 0) continue;
      let fromAddress = 'DEP1 · P1 · Rua A';
      if (item.variant_id) {
        try {
          const updatedVar = await this.productRepo.adjustVariantStock(item.variant_id, -item.quantity_scanned);
          fromAddress = `${updatedVar.warehouse_code} · ${updatedVar.floor_code} · Rua ${updatedVar.aisle_code}`;
        } catch {
          // Item sem variação vinculada no catálogo ainda — apenas registra a movimentação
        }
      }

      await this.movementRepo.create({
        product_id: item.product_id || null,
        variant_id: item.variant_id || null,
        variant_sku: item.variant_sku,
        product_name: item.product_name,
        movement_type: 'OUT_ORDER',
        quantity_units: item.quantity_scanned,
        uom_detected: item.uom_type || 'UN',
        from_address: fromAddress,
        order_id: updated.id,
        order_number: updated.order_number,
        channel: updated.channel,
        user_id: actor.id,
        user_name: actor.name,
      });
    }

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'SCAN_OUT',
      location: 'Expedição',
      target_id: updated.order_number,
      details: `Concluiu conferência do pedido ${updated.order_number} (${updated.scanned_items}/${updated.total_items} itens)`,
    });

    return updated;
  }

  async changeStatus(actor: AuthActor, orderId: string, status: OrderStatus): Promise<OrderEntity> {
    if (status === 'PICKING') {
      return this.claimOrder(actor, orderId);
    }
    const updated = await this.orderRepo.updateStatus(orderId, status, actor);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'ORDER_STATUS',
      location: 'Esteira de Pedidos',
      target_id: updated.order_number,
      details: `Alterou status de ${updated.order_number} para ${status}`,
    });
    return updated;
  }
}
