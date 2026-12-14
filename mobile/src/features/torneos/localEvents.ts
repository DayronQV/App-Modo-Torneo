type Listener = () => void;

const listeners = new Set<Listener>();
let version = 0;

/** Current local-data revision counter; increments after any SQLite write or invalidation. */
export function getLocalDataVersion(): number {
  return version;
}

/** Notifies mounted local readers so screens reload updated data from SQLite. */
export function notifyLocalDataChanged(): void {
  version += 1;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeLocalDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
