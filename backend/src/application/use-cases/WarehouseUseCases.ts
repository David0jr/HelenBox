import type { AuthActor, StorageAisleEntity, StorageFloorEntity, WarehouseEntity } from '../../domain/entities/index.js';
import type { IAuditRepository, IWarehouseRepository } from '../../domain/ports/out/repositories.js';
import { ForbiddenError, ValidationError } from '../../domain/errors/DomainError.js';

export class WarehouseUseCases {
  constructor(
    private readonly warehouseRepo: IWarehouseRepository,
    private readonly auditRepo: IAuditRepository
  ) {}

  async getFullStructure() {
    const [warehouses, floors, aisles] = await Promise.all([
      this.warehouseRepo.listWarehouses(),
      this.warehouseRepo.listFloors(),
      this.warehouseRepo.listAisles(),
    ]);
    return { warehouses, floors, aisles };
  }

  async createWarehouse(
    actor: AuthActor,
    input: { code: string; name: string; address?: string }
  ): Promise<WarehouseEntity> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem criar galpões.');
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    if (!code || !name) throw new ValidationError('Código e nome do galpão são obrigatórios.');

    const created = await this.warehouseRepo.createWarehouse({
      code,
      name,
      address: input.address?.trim() || '',
      active: true,
    });

    // Cria automaticamente o Piso 1 (P1) e Rua A ao cadastrar um novo galpão
    await this.warehouseRepo.createFloor({
      warehouse_code: code,
      code: 'P1',
      name: 'Piso 1',
      description: 'Térreo',
    });
    await this.warehouseRepo.createAisle({
      warehouse_code: code,
      floor_code: 'P1',
      code: 'A',
      name: 'Rua A',
      description: 'Geral',
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      location: code,
      target_id: created.id,
      details: `Cadastrou galpão ${name} (${code})`,
    });

    return created;
  }

  async updateWarehouse(
    actor: AuthActor,
    warehouseId: string,
    input: { code?: string; name?: string; address?: string }
  ): Promise<WarehouseEntity> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem editar galpões.');
    const updated = await this.warehouseRepo.updateWarehouse(warehouseId, {
      ...(input.code !== undefined ? { code: input.code.trim().toUpperCase() } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.address !== undefined ? { address: input.address.trim() } : {}),
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      location: updated.code,
      target_id: updated.id,
      details: `Atualizou galpão ${updated.name} (${updated.code})`,
    });
    return updated;
  }

  async deleteWarehouse(actor: AuthActor, warehouseId: string): Promise<void> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem excluir galpões.');
    await this.warehouseRepo.deleteWarehouse(warehouseId);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      target_id: warehouseId,
      details: 'Excluiu galpão do mapa',
    });
  }

  async createFloor(
    actor: AuthActor,
    input: { warehouse_code: string; code: string; name: string; description?: string }
  ): Promise<StorageFloorEntity> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem gerenciar pisos.');
    const floor = await this.warehouseRepo.createFloor({
      warehouse_code: input.warehouse_code.trim().toUpperCase(),
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      description: input.description?.trim() || null,
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      location: `${floor.warehouse_code} · ${floor.code}`,
      target_id: floor.id,
      details: `Adicionou ${floor.name} (${floor.code}) em ${floor.warehouse_code}`,
    });
    return floor;
  }

  async updateFloor(
    actor: AuthActor,
    floorId: string,
    input: { code?: string; name?: string; description?: string | null }
  ): Promise<StorageFloorEntity> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem editar andares.');
    const updated = await this.warehouseRepo.updateFloor(floorId, {
      ...(input.code !== undefined ? { code: input.code.trim().toUpperCase() } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      location: `${updated.warehouse_code} · ${updated.code}`,
      target_id: updated.id,
      details: `Renomeou andar para ${updated.name} (${updated.code}) em ${updated.warehouse_code}`,
    });
    return updated;
  }

  async deleteFloor(actor: AuthActor, floorId: string): Promise<void> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem excluir andares.');
    await this.warehouseRepo.deleteFloor(floorId);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      target_id: floorId,
      details: 'Excluiu andar do galpão',
    });
  }

  async createAisle(
    actor: AuthActor,
    input: { warehouse_code: string; floor_code: string; code: string; name?: string; description?: string }
  ): Promise<StorageAisleEntity> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem cadastrar ruas.');
    const code = input.code.trim().toUpperCase();
    const aisle = await this.warehouseRepo.createAisle({
      warehouse_code: input.warehouse_code.trim().toUpperCase(),
      floor_code: input.floor_code.trim().toUpperCase(),
      code,
      name: input.name?.trim() || `Rua ${code}`,
      description: input.description?.trim() || null,
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      location: `${aisle.warehouse_code} · ${aisle.floor_code} · ${aisle.name}`,
      target_id: aisle.id,
      details: `Cadastrou ${aisle.name} em ${aisle.warehouse_code} · ${aisle.floor_code}`,
    });
    return aisle;
  }

  async updateAisle(
    actor: AuthActor,
    aisleId: string,
    input: { code?: string; name?: string; description?: string | null }
  ): Promise<StorageAisleEntity> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem editar ruas.');
    const updated = await this.warehouseRepo.updateAisle(aisleId, {
      ...(input.code !== undefined ? { code: input.code.trim().toUpperCase() } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      location: `${updated.warehouse_code} · ${updated.floor_code} · ${updated.name}`,
      target_id: updated.id,
      details: `Atualizou rua ${updated.name} (${updated.code}) em ${updated.warehouse_code} · ${updated.floor_code}`,
    });
    return updated;
  }

  async deleteAisle(actor: AuthActor, aisleId: string): Promise<void> {
    if (actor.role !== 'ADMIN') throw new ForbiddenError('Apenas administradores podem excluir ruas.');
    await this.warehouseRepo.deleteAisle(aisleId);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'WAREHOUSE_CHANGE',
      target_id: aisleId,
      details: 'Excluiu rua do galpão',
    });
  }
}
