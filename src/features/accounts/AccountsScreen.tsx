import { Landmark } from 'lucide-react';
import { NotBuiltYet } from '@/components/common/NotBuiltYet';

export function AccountsScreen() {
  return (
    <NotBuiltYet icon={<Landmark />} what="Bank, cash and credit card accounts" phase="Phases 4 and 5" />
  );
}
