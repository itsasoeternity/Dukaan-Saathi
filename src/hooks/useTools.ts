import { useCallback, useEffect, useState } from 'react';
import { KEYS, newId, safeGet, safeSet } from '../lib/storage';
import { EMPTY_TOOLS, normalizeTools, type ToolsData } from '../lib/tools';

type ListKey = keyof ToolsData;
type Item<K extends ListKey> = ToolsData[K][number];

/** State of Saathi Tools (saved on the phone; synced with the rest of the shop's data). */
export function useTools() {
  const [tools, setTools] = useState<ToolsData>(() => normalizeTools(safeGet(KEYS.TOOLS, EMPTY_TOOLS)));
  useEffect(() => safeSet(KEYS.TOOLS, tools), [tools]);

  /** Add an item (id and created_at are filled in). Returns the saved item. */
  const add = useCallback(<K extends ListKey>(key: K, item: Omit<Item<K>, 'id' | 'created_at'>): Item<K> => {
    const full = { ...item, id: newId(String(key)), created_at: new Date().toISOString() } as Item<K>;
    setTools((t) => ({ ...t, [key]: [full, ...(t[key] as Item<K>[])] }));
    return full;
  }, []);

  const update = useCallback(<K extends ListKey>(key: K, id: string, patch: Partial<Item<K>> | ((x: Item<K>) => Item<K>)) => {
    setTools((t) => ({
      ...t,
      [key]: (t[key] as Item<K>[]).map((x) => ((x as { id: string }).id === id ? (typeof patch === 'function' ? patch(x) : { ...x, ...patch }) : x)),
    }));
  }, []);

  const remove = useCallback(<K extends ListKey>(key: K, id: string) => {
    setTools((t) => ({ ...t, [key]: (t[key] as Item<K>[]).filter((x) => (x as { id: string }).id !== id) }));
  }, []);

  const reset = useCallback(() => setTools({ ...EMPTY_TOOLS }), []);

  return { tools, add, update, remove, reset };
}

export type ToolsApi = ReturnType<typeof useTools>;
