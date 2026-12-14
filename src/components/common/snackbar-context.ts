import { createContext, useContext } from 'react';

export interface SnackbarMessage {
  text: string;
  action?: { label: string; onAction: () => void };
}

export const SnackbarContext = createContext<((message: SnackbarMessage) => void) | null>(null);

/** Shows a short confirmation ("Transaction saved") above the bottom bar. */
export function useSnackbar(): (message: SnackbarMessage) => void {
  const show = useContext(SnackbarContext);
  if (!show) throw new Error('useSnackbar must be used inside SnackbarProvider.');
  return show;
}
