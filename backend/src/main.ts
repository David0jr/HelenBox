import 'dotenv/config';
import { createSupabaseAdminClient } from './adapters/outbound/supabase/supabaseClient.js';
import { SupabaseAuthVerifier } from './adapters/outbound/supabase/SupabaseAuthVerifier.js';
import { SupabaseWarehouseRepository } from './adapters/outbound/supabase/SupabaseWarehouseRepository.js';
import { SupabaseProductRepository } from './adapters/outbound/supabase/SupabaseProductRepository.js';
import { SupabaseBarcodeRepository } from './adapters/outbound/supabase/SupabaseBarcodeRepository.js';
import { SupabaseOrderRepository } from './adapters/outbound/supabase/SupabaseOrderRepository.js';
import {
  SupabaseAuditRepository,
  SupabaseMovementRepository,
} from './adapters/outbound/supabase/SupabaseMovementAuditRepository.js';
import { WarehouseUseCases } from './application/use-cases/WarehouseUseCases.js';
import { ProductUseCases } from './application/use-cases/ProductUseCases.js';
import { BarcodeUseCases } from './application/use-cases/BarcodeUseCases.js';
import { OrderUseCases } from './application/use-cases/OrderUseCases.js';
import { MovementAuditUseCases } from './application/use-cases/MovementAuditUseCases.js';
import { SyncMigrationUseCase } from './application/use-cases/SyncMigrationUseCase.js';
import { createHttpServer } from './adapters/inbound/http/createHttpServer.js';

async function bootstrap() {
  // 1. Outbound Adapters (Supabase PostgreSQL)
  const supabase = createSupabaseAdminClient();
  const authVerifier = new SupabaseAuthVerifier(supabase);
  const warehouseRepo = new SupabaseWarehouseRepository(supabase);
  const productRepo = new SupabaseProductRepository(supabase);
  const barcodeRepo = new SupabaseBarcodeRepository(supabase);
  const orderRepo = new SupabaseOrderRepository(supabase);
  const movementRepo = new SupabaseMovementRepository(supabase);
  const auditRepo = new SupabaseAuditRepository(supabase);

  // 2. Application Use Cases (Hexagonal Core)
  const warehouseUseCases = new WarehouseUseCases(warehouseRepo, auditRepo);
  const productUseCases = new ProductUseCases(productRepo, movementRepo, auditRepo);
  const barcodeUseCases = new BarcodeUseCases(barcodeRepo, productRepo, auditRepo);
  const orderUseCases = new OrderUseCases(orderRepo, productRepo, movementRepo, auditRepo);
  const movementAuditUseCases = new MovementAuditUseCases(movementRepo, auditRepo);
  const syncMigrationUseCase = new SyncMigrationUseCase(warehouseRepo, productRepo, barcodeRepo, auditRepo);

  // 3. Inbound Adapter (Fastify HTTP REST API)
  const app = await createHttpServer({
    authVerifier,
    warehouseUseCases,
    productUseCases,
    barcodeUseCases,
    orderUseCases,
    movementAuditUseCases,
    syncMigrationUseCase,
  });

  const port = Number(process.env.PORT || 3333);
  const host = process.env.HOST || '0.0.0.0';

  await app.listen({ port, host });
  app.log.info(`HelenBox Hexagonal API rodando em http://${host}:${port}`);
}

bootstrap().catch((err) => {
  console.error('Falha ao iniciar HelenBox Backend:', err);
  process.exit(1);
});
