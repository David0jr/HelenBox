# HelenBox WMS — Backend API (Arquitetura Hexagonal)

Projeto independente do frontend (`frontend/`) e do banco de dados (`supabase/`), estruturado em **Arquitetura Hexagonal (Ports & Adapters)** com **Node.js + TypeScript + Fastify + Zod + Supabase PostgreSQL**.

## Estrutura de Pastas

```text
backend/
├── src/
│   ├── domain/                      # Núcleo puro (sem Fastify, sem Supabase)
│   │   ├── entities/                # Entidades de domínio (Product, Barcode N:M, Order, Warehouse...)
│   │   ├── errors/                  # DomainError, NotFoundError, ConflictError, ForbiddenError...
│   │   └── ports/out/               # Interfaces de repositórios e autenticação
│   ├── application/
│   │   └── use-cases/               # Casos de uso (regras de negócio isoladas e enxutas)
│   ├── adapters/
│   │   ├── inbound/http/            # Fastify REST API, middleware JWT, validação Zod, CORS
│   │   └── outbound/supabase/       # Implementação concreta falando com PostgreSQL/Supabase
│   └── main.ts                      # Composition Root (injeção de dependências)
├── scripts/
│   └── seedKyteCatalog.ts           # Carrega os 2.459 produtos reais (5.348 variações) no Supabase
├── Dockerfile                       # Pronto para Render / Railway / Fly.io / VPS
└── .env.example
```

## Como subir em 3 passos

1. No **Supabase**, execute o SQL [20261210000000_helenbox_v2_final.sql](../supabase/migrations/20261210000000_helenbox_v2_final.sql) no **SQL Editor**.
2. Copie `.env.example` para `.env`, preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e rode o seed inicial uma única vez:
   ```bash
   npm install
   npm run seed:kyte
   ```
3. Inicie a API:
   ```bash
   npm run dev        # desenvolvimento
   npm run build && npm start   # produção
   ```

## Principais Endpoints

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/health` | Healthcheck do servidor |
| `GET` | `/api/dashboard/summary` | KPIs reais (produtos, variações, caixas) |
| `GET/POST` | `/api/warehouses/structure`, `/floors`, `/aisles` | Galpões, Pisos e Ruas (sem prateleiras) |
| `GET/POST/PATCH/DELETE` | `/api/products`, `/api/products/relocate` | Catálogo paginado (10/pág) e realocação |
| `GET/POST/DELETE` | `/api/barcodes/resolve/:code`, `/api/barcodes/link` | Resolução e vínculo `N ↔ M` de EANs |
| `GET/POST/PATCH` | `/api/orders`, `/:id/claim`, `/:id/scan`, `/:id/finalize` | Esteira, trava atômica (1 pedido/vez) e bipagem |
| `GET` | `/api/movements`, `/api/audit-logs` | Movimentações e auditoria com filtro de data |
| `POST` | `/api/sync/local-migration` | Migração 1-clique do cache do celular para o banco |
