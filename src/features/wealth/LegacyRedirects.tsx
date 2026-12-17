import { Navigate, useSearchParams } from 'react-router';
import { wealthPath, type WealthTab } from '@/constants/navigation';

const FROM_KIND: Record<string, WealthTab> = { cash: 'cash', credit_card: 'cards', loan: 'loans' };

/** /accounts?kind=… (the old Accounts tab and links to it) now opens the matching Wealth tab. */
export function AccountsRedirect() {
  const [params] = useSearchParams();
  return <Navigate to={wealthPath(FROM_KIND[params.get('kind') ?? ''] ?? 'bank')} replace />;
}

/** /investments (the old Investments tab) now opens Wealth › Investments. */
export function InvestmentsRedirect() {
  return <Navigate to={wealthPath('investments')} replace />;
}
