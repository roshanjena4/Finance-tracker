/** What the Add pill creates on the Accounts tab, for each of its sections. */
export function accountsAddAction(section: 'bank' | 'cash' | 'credit_card' | 'loan'): {
  label: string;
  to: string;
} {
  switch (section) {
    case 'loan':
      return { label: 'Add loan', to: '/loans/new' };
    case 'credit_card':
      return { label: 'Add card', to: '/accounts/new?kind=credit_card' };
    case 'cash':
      return { label: 'Add cash', to: '/accounts/new?kind=cash' };
    case 'bank':
      return { label: 'Add account', to: '/accounts/new?kind=bank' };
  }
}
