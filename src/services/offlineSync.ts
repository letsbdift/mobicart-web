export interface QueuedMutation {
  id: string;
  label: string;
  collection: string;
  payload: Record<string, unknown>;
  createdAt: number;
  retries: number;
}

const QUEUE_KEY = 'mobicart_offline_tx_queue_v1';

export function readOfflineQueue(): QueuedMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function writeOfflineQueue(items: QueuedMutation[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota error
  }
}

export function enqueueOfflineMutation(item: Omit<QueuedMutation, 'id' | 'createdAt' | 'retries'>): QueuedMutation[] {
  const current = readOfflineQueue();
  const next: QueuedMutation[] = [
    ...current,
    {
      ...item,
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      retries: 0
    }
  ];
  writeOfflineQueue(next);
  return next;
}
