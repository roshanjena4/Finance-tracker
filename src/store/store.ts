import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { preferencesReducer, type PreferencesState } from './preferences-slice';

/**
 * Redux holds UI state only. Financial records are never kept here as the source of truth
 * (MASTER_REQUIREMENTS §26 rule 17); they live in the encrypted database from Phase 2.
 */
const rootReducer = combineReducers({ preferences: preferencesReducer });

export type RootState = ReturnType<typeof rootReducer>;

export function makeStore(preloaded?: { preferences?: PreferencesState }) {
  return configureStore({ reducer: rootReducer, ...(preloaded ? { preloadedState: preloaded } : {}) });
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
