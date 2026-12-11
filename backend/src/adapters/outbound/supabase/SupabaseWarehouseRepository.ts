import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  StorageAisleEntity,
  StorageFloorEntity,
  WarehouseEntity,
} from '../../../domain/entities/index.js';
import type { IWarehouseRepository } from '../../../domain/ports/out/repositories.js';
import { ConflictError, DomainError, NotFoundError } from '../../../domain/errors/DomainError.js';

export class SupabaseWarehouseRepository implements IWarehouseRepository {
  constructor(private readonly db: SupabaseClient) {}

  async listWarehouses(): Promise<WarehouseEntity[]> {
    const { data, error } = await this.db
      .from('warehouses')
      .select('*')
      .order('code', { ascending: true });
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return (data || []) as WarehouseEntity[];
  }

  async listFloors(warehouseCode?: string): Promise<StorageFloorEntity[]> {
    let q = this.db.from('storage_floors').select('*').order('code', { ascending: true });
    if (warehouseCode) q = q.eq('warehouse_code', warehouseCode);
    const { data, error } = await q;
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return (data || []) as StorageFloorEntity[];
  }

  async listAisles(warehouseCode?: string, floorCode?: string): Promise<StorageAisleEntity[]> {
    let q = this.db.from('storage_aisles').select('*').order('code', { ascending: true });
    if (warehouseCode) q = q.eq('warehouse_code', warehouseCode);
    if (floorCode) q = q.eq('floor_code', floorCode);
    const { data, error } = await q;
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return (data || []) as StorageAisleEntity[];
  }

  async createWarehouse(input: Omit<WarehouseEntity, 'id' | 'created_at'>): Promise<WarehouseEntity> {
    const { data, error } = await this.db
      .from('warehouses')
      .insert(input)
      .select()
      .single();
    if (error) {
      if (error.code === '23505') throw new ConflictError(`Galpão ${input.code} já existe.`);
      throw new DomainError(error.message, 'DB_ERROR', 500);
    }
    return data as WarehouseEntity;
  }

  async updateWarehouse(
    id: string,
    input: Partial<Pick<WarehouseEntity, 'code' | 'name' | 'address' | 'active'>>
  ): Promise<WarehouseEntity> {
    const { data: existing } = await this.db
      .from('warehouses')
      .select('code')
      .eq('id', id)
      .maybeSingle();
    if (!existing) throw new NotFoundError('Galpão não encontrado.');

    const prevCode = String(existing.code);
    const { data, error } = await this.db
      .from('warehouses')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error || !data) {
      if (error?.code === '23505') throw new ConflictError(`Já existe um galpão com a sigla ${input.code}.`);
      throw new DomainError(error?.message || 'Erro ao atualizar galpão.', 'DB_ERROR', 500);
    }

    if (input.code && input.code !== prevCode) {
      await this.db
        .from('product_variants')
        .update({ warehouse_code: input.code })
        .eq('warehouse_code', prevCode);
    }

    return data as WarehouseEntity;
  }

  async deleteWarehouse(id: string): Promise<void> {
    const { error } = await this.db.from('warehouses').delete().eq('id', id);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
  }

  async createFloor(input: Omit<StorageFloorEntity, 'id'>): Promise<StorageFloorEntity> {
    const { data, error } = await this.db
      .from('storage_floors')
      .insert(input)
      .select()
      .single();
    if (error) {
      if (error.code === '23505') throw new ConflictError(`Andar ${input.code} já existe em ${input.warehouse_code}.`);
      throw new DomainError(error.message, 'DB_ERROR', 500);
    }
    return data as StorageFloorEntity;
  }

  async updateFloor(
    id: string,
    input: Partial<Pick<StorageFloorEntity, 'code' | 'name' | 'description'>>
  ): Promise<StorageFloorEntity> {
    const { data: existing, error: fetchErr } = await this.db
      .from('storage_floors')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (fetchErr || !existing) throw new NotFoundError('Andar não encontrado.');

    const prevCode = String(existing.code);
    const whCode = String(existing.warehouse_code);

    const { data, error } = await this.db
      .from('storage_floors')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error || !data) {
      if (error?.code === '23505') {
        throw new ConflictError(`Já existe um andar com o código ${input.code} em ${whCode}.`);
      }
      throw new DomainError(error?.message || 'Erro ao atualizar andar.', 'DB_ERROR', 500);
    }

    // Se a sigla/código do andar mudou, atualiza também product_variants para não perder o vínculo dos produtos
    if (input.code && input.code !== prevCode) {
      await this.db
        .from('product_variants')
        .update({ floor_code: input.code })
        .eq('warehouse_code', whCode)
        .eq('floor_code', prevCode);
    }

    return data as StorageFloorEntity;
  }

  async deleteFloor(id: string): Promise<void> {
    const { error } = await this.db.from('storage_floors').delete().eq('id', id);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
  }

  async createAisle(input: Omit<StorageAisleEntity, 'id'>): Promise<StorageAisleEntity> {
    const { data, error } = await this.db
      .from('storage_aisles')
      .insert(input)
      .select()
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new ConflictError(`Rua ${input.code} já existe em ${input.warehouse_code} · ${input.floor_code}.`);
      }
      throw new DomainError(error.message, 'DB_ERROR', 500);
    }
    return data as StorageAisleEntity;
  }

  async updateAisle(
    id: string,
    input: Partial<Pick<StorageAisleEntity, 'code' | 'name' | 'description'>>
  ): Promise<StorageAisleEntity> {
    const { data: existing } = await this.db
      .from('storage_aisles')
      .select('warehouse_code, floor_code, code')
      .eq('id', id)
      .maybeSingle();
    if (!existing) throw new NotFoundError('Rua não encontrada.');

    const prevCode = String(existing.code);
    const whCode = String(existing.warehouse_code);
    const flCode = String(existing.floor_code);

    const { data, error } = await this.db
      .from('storage_aisles')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error || !data) {
      if (error?.code === '23505') {
        throw new ConflictError(`Já existe a Rua ${input.code} neste andar.`);
      }
      throw new DomainError(error?.message || 'Erro ao atualizar rua.', 'DB_ERROR', 500);
    }

    if (input.code && input.code !== prevCode) {
      await this.db
        .from('product_variants')
        .update({ aisle_code: input.code })
        .eq('warehouse_code', whCode)
        .eq('floor_code', flCode)
        .eq('aisle_code', prevCode);
    }

    return data as StorageAisleEntity;
  }

  async deleteAisle(id: string): Promise<void> {
    const { error } = await this.db.from('storage_aisles').delete().eq('id', id);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
  }
}
