import { useEffect, useRef } from 'react';
import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';

type UseBackendFetchSyncOptions = {
  enabled?: boolean;
  intervalMs?: number;
};

export function useBackendFetchSync(
  onSync: () => void | Promise<void>,
  options: UseBackendFetchSyncOptions = {}
) {
  const { enabled = true, intervalMs = 5000 } = options;
  const lastFetchTimeRef = useRef<string | null>(null);
  const onSyncRef = useRef(onSync);

  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const poll = async () => {
      try {
        const res = await axios.get(`${API_URL}/api/protocols/fetch-status`, { timeout: 10000 });
        const newFetchTime = res.data.last_fetch || null;

        if (!lastFetchTimeRef.current) {
          lastFetchTimeRef.current = newFetchTime;
          return;
        }

        if (newFetchTime && newFetchTime !== lastFetchTimeRef.current && !cancelled) {
          await onSyncRef.current();
        }

        lastFetchTimeRef.current = newFetchTime;
      } catch {
        // Keep the current page stable if the backend is temporarily unreachable.
      }
    };

    poll();
    const interval = setInterval(poll, intervalMs);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [enabled, intervalMs]);
}
