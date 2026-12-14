import { House } from 'lucide-react';
import { NotBuiltYet } from '@/components/common/NotBuiltYet';
import { AddFab } from '@/components/layout/AddFab';

export function HomeScreen() {
  return (
    <div className="pb-20">
      <NotBuiltYet icon={<House />} what="The dashboard and net worth" phase="Phase 8" />
      <AddFab />
    </div>
  );
}
