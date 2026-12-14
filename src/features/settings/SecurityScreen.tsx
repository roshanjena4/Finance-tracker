import { ChevronRight, KeyRound, Lock } from 'lucide-react';
import { Link } from 'react-router';
import { useSecurity } from '@/app/security/security-context';
import { AUTO_LOCK_AFTER_MS } from '@/domain/security/auto-lock';

const rowClass =
  '-mx-2 grid min-h-[var(--row-2)] w-[calc(100%+1rem)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 text-left transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';

export function SecurityScreen() {
  const { lock } = useSecurity();
  return (
    <div className="grid gap-6">
      <ul className="divide-y divide-rule">
        <li>
          <Link to="/settings/security/change-pin" className={rowClass}>
            <span className="grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
              <KeyRound className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">Change PIN</span>
              <span className="block text-sm text-muted">Your current PIN is needed</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        </li>
        <li>
          <button
            type="button"
            className={rowClass}
            onClick={() => {
              void lock();
            }}
          >
            <span className="grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
              <Lock className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">Lock now</span>
              <span className="block text-sm text-muted">Also available from the lock button at the top</span>
            </span>
            <span />
          </button>
        </li>
      </ul>
      <dl className="grid gap-3 text-sm">
        <div>
          <dt className="font-medium text-ink-2">Automatic lock</dt>
          <dd className="text-muted">
            When you close the app, and after {String(AUTO_LOCK_AFTER_MS / 1000)} seconds in the background.
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-2">Wrong PIN</dt>
          <dd className="text-muted">
            After 5 wrong attempts you wait before trying again. Your data is never deleted.
          </dd>
        </div>
        <div>
          <dt className="font-medium text-ink-2">Encryption</dt>
          <dd className="text-muted">Your data and attachments are encrypted on this phone with AES-256.</dd>
        </div>
      </dl>
    </div>
  );
}
