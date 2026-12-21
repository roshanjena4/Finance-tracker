import type { LedgerDate } from '@/domain/accounting/types';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { EmiRepository } from '@/infrastructure/database/repositories/emi-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { AccountBalanceService } from './account-balance-service';
import { InvestmentService } from './investment-service';

/**
 * Net worth = total assets − total liabilities (MASTER_REQUIREMENTS §16). Assets come from the
 * ledger at book value; stocks and mutual funds with an entered price are then shown at market
 * value (product decision, 14 December 2026). Physical gold and silver and other assets stay at
 * what was paid. IPO blocked money is still in the bank balance and is counted once.
 */
export class NetWorthService {
  constructor(
    private readonly db: SqlDriver,
    private readonly files: FileStore,
  ) {}

  async netWorth(
    asOf?: LedgerDate,
  ): Promise<{ assets: number; liabilities: number; netWorth: number; unrealized: number }> {
    const ledger = await new AccountBalanceService(this.db).netWorth(asOf);
    // A past date uses the latest price entered on or before it (product decision, 14 December 2026).
    const investments = new InvestmentService(this.db, this.files);
    const unrealized =
      asOf === undefined
        ? (await investments.portfolio()).unrealized
        : (await investments.holdingsAsOf(asOf)).reduce((sum, h) => sum + h.unrealized, 0);
    const assets = ledger.assets + unrealized;
    // EMI still to pay is a liability tracked by the plans, not the ledger (§4i).
    const liabilities = ledger.liabilities + (await new EmiRepository(this.db).outstandingAsOf(asOf));
    return { assets, liabilities, netWorth: assets - liabilities, unrealized };
  }
}
