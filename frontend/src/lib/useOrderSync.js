import { useEffect, useRef, useState } from 'react';
import { getAccessToken } from '@/lib/api';

function buildWebSocketUrl(token) {
  const apiBase = import.meta.env.VITE_API_BASE_URL || '';
  if (apiBase.startsWith('http://') || apiBase.startsWith('https://')) {
    const wsBase = apiBase.replace(/^http/, 'ws').replace(/\/$/, '');
    return `${wsBase}/ws/orders?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/v1/ws/orders?token=${encodeURIComponent(token)}`;
}

/**
 * Real-time order synchronization hook (WebSocket + auto-reconnect + polling fallback signal).
 * Never exposes another user's orders: the backend authenticates the portal-scoped JWT and
 * strictly routes events by role/ownership.
 */
export function useOrderSync({ enabled = true, onEvent } = {}) {
  const [status, setStatus] = useState('connecting'); // 'live' | 'connecting' | 'polling'
  const [lastEventAt, setLastEventAt] = useState(null);
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled) {
      setStatus('polling');
      return undefined;
    }

    let ws = null;
    let reconnectTimer = null;
    let heartbeatTimer = null;
    let attempts = 0;
    let closedByUnmount = false;

    const connect = () => {
      if (closedByUnmount) return;
      const token = getAccessToken();
      if (!token) {
        setStatus('polling');
        return;
      }

      try {
        setStatus(attempts === 0 ? 'connecting' : 'polling');
        ws = new WebSocket(buildWebSocketUrl(token));
      } catch {
        setStatus('polling');
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (closedByUnmount) return;
        attempts = 0;
        setStatus('live');
        heartbeatTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 25000);
      };

      ws.onmessage = (msg) => {
        if (closedByUnmount) return;
        try {
          const data = JSON.parse(msg.data);
          if (data?.event === 'pong' || data?.event === 'connected') {
            setStatus('live');
            return;
          }
          setLastEventAt(data?.timestamp || new Date().toISOString());
          if (onEventRef.current) {
            onEventRef.current(data);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (closedByUnmount) return;
        setStatus('polling');
      };

      ws.onclose = () => {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (closedByUnmount) return;
        setStatus('polling');
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (closedByUnmount) return;
      attempts += 1;
      const delay = Math.min(15000, 1000 * Math.pow(2, Math.min(attempts - 1, 4)));
      reconnectTimer = setTimeout(connect, delay);
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore close errors
        }
      }
    };
  }, [enabled]);

  return {
    syncStatus: status,
    isLive: status === 'live',
    lastEventAt,
  };
}
