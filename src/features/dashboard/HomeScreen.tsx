import { House } from 'lucide-react';
import { NotBuiltYet } from '@/components/common/NotBuiltYet';

export function HomeScreen() {
  return <NotBuiltYet icon={<House />} what="The dashboard and net worth" phase="Phase 8" />;
}
