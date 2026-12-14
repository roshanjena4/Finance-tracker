import { Compass } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';

export function NotFoundScreen() {
  return (
    <EmptyState
      icon={<Compass />}
      title="This screen does not exist"
      action={
        <Link to="/" className="font-medium text-accent-text underline-offset-4 hover:underline">
          Go to Home
        </Link>
      }
    />
  );
}
