import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createMatchStore } from '../api/matchStore.js';

export function useMatch(matchId) {
  const store = useMemo(() => createMatchStore(matchId), [matchId]);
  const state = useSyncExternalStore(store.subscribe, store.getState);
  useEffect(() => {
    store.start();
    return store.stop;
  }, [store]);
  return { state, store };
}
