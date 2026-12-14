import { useState } from 'react';
import { RouterProvider } from 'react-router';
import type { AppStore } from '@/store/store';
import { AppProviders } from './providers/AppProviders';
import { createAppRouter } from './router';

export function App({ store }: { store: AppStore }) {
  const [router] = useState(createAppRouter);
  return (
    <AppProviders store={store}>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
