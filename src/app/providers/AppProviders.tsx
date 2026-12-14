import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import type { AppStore } from '@/store/store';
import { SystemBarsSync } from './SystemBarsSync';

export function AppProviders({ store, children }: { store: AppStore; children: ReactNode }) {
  return (
    <Provider store={store}>
      <SystemBarsSync />
      {children}
    </Provider>
  );
}
