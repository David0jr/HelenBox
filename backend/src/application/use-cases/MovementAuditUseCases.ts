import type {
  IAuditRepository,
  IMovementRepository,
  ListAuditFilter,
  ListMovementsFilter,
} from '../../domain/ports/out/repositories.js';

export class MovementAuditUseCases {
  constructor(
    private readonly movementRepo: IMovementRepository,
    private readonly auditRepo: IAuditRepository
  ) {}

  async listMovements(filter: ListMovementsFilter) {
    const safeFilter: ListMovementsFilter = {
      ...filter,
      page: Math.max(1, filter.page || 1),
      limit: Math.min(100, Math.max(1, filter.limit || 10)),
    };
    const [pageData, totals] = await Promise.all([
      this.movementRepo.list(safeFilter),
      this.movementRepo.getTotals({
        search: safeFilter.search,
        startDate: safeFilter.startDate,
        endDate: safeFilter.endDate,
      }),
    ]);
    return { ...pageData, totals };
  }

  async listAuditLogs(filter: ListAuditFilter) {
    return this.auditRepo.list({
      ...filter,
      page: Math.max(1, filter.page || 1),
      limit: Math.min(100, Math.max(1, filter.limit || 10)),
    });
  }
}
