import { useLoad } from '@/app/data/use-load';

/** Accounts, categories and payment methods for pickers and filters. */
export function useReferenceData() {
  return useLoad(
    async (s) => ({
      accounts: await s.accounts.list(),
      categories: await s.categories.tree(),
      methods: await s.methods.list(),
    }),
    [],
  );
}
