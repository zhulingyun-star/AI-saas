import { useLayoutEffect, useState, type SetStateAction } from 'react';
import { useWorkspace } from '../components/UI';

function readDraft<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

/** Unsaved edits for this tab. The record key includes the resource and, where needed, its revision. */
export function useSessionDraft<T>(
  resource: string,
): [T | null, (next: SetStateAction<T | null>) => void] {
  const { username } = useWorkspace();
  const key = `workbench-draft:${username}:${resource}`;
  const [entry, setEntry] = useState(() => ({ key, value: readDraft<T>(key) }));
  const value = entry.key === key ? entry.value : readDraft<T>(key);
  useLayoutEffect(() => {
    if (entry.key !== key) return;
    try {
      if (entry.value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(entry.value));
    } catch {
      // Editing is still available when storage is disabled.
    }
  }, [entry, key]);
  return [
    value,
    (next) => {
      if (next === null) {
        try {
          sessionStorage.removeItem(key);
        } catch {
          /* Storage is optional. */
        }
      }
      setEntry((current) => ({
        key,
        value:
          typeof next === 'function'
            ? (next as (previous: T | null) => T | null)(
                current.key === key ? current.value : readDraft<T>(key),
              )
            : next,
      }));
    },
  ];
}
