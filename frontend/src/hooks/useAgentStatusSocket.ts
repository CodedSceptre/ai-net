/**
 * useAgentStatusSocket
 *
 * Subscribes to real-time agent status updates over WebSocket.
 *
 * Fix for #958: when the server closes the socket with code 4401 (auth expired)
 * the hook stops reconnecting and shows a toast prompting the user to
 * re-authenticate. All other disconnect reasons use exponential back-off
 * capped at 32 s.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useToast } from './useToast';

/** Close code sent by the server when the JWT has expired. */
const WS_CLOSE_AUTH_EXPIRED = 4401;

/** Cap for exponential back-off (ms). */
const MAX_BACKOFF_MS = 32_000;

const DEFAULT_BASE_URL = 'ws://localhost:3001';

export type AgentSocketStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'auth_expired'
  | 'error';

export interface AgentStatusEvent {
  agentId: string;
  status: 'active' | 'inactive' | 'error' | string;
  timestamp: string;
  [key: string]: unknown;
}

export interface UseAgentStatusSocketOptions {
  /** Connect only when true. Set false to pause the socket (e.g. while re-authing). */
  enabled?: boolean;
  /** Wallet public key sent as the first frame for server-side auth. */
  walletPublicKey?: string;
  baseUrl?: string;
  onMessage?: (event: AgentStatusEvent) => void;
  onAuthExpired?: () => void;
}

export interface UseAgentStatusSocketResult {
  status: AgentSocketStatus;
  isConnected: boolean;
  /** Call after the user re-authenticates to restart the socket. */
  reconnect: () => void;
  disconnect: () => void;
}

export function useAgentStatusSocket(
  options: UseAgentStatusSocketOptions = {},
): UseAgentStatusSocketResult {
  const {
    enabled = true,
    walletPublicKey,
    baseUrl = DEFAULT_BASE_URL,
    onMessage,
    onAuthExpired,
  } = options;

  const { showToast } = useToast();

  const [socketStatus, setSocketStatus] = useState<AgentSocketStatus>('disconnected');

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const manualCloseRef = useRef(false);
  const authExpiredRef = useRef(false);

  // Keep latest callbacks stable across reconnects without re-creating the socket.
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onAuthExpiredRef = useRef(onAuthExpired);
  onAuthExpiredRef.current = onAuthExpired;

  const clearTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const disconnect = useCallback(() => {
    clearTimer();
    manualCloseRef.current = true;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setSocketStatus('disconnected');
  }, [clearTimer]);

  const connect = useCallback(() => {
    // Neutralise any existing socket before opening a fresh one.
    if (wsRef.current) {
      const prev = wsRef.current;
      prev.onopen = null;
      prev.onmessage = null;
      prev.onerror = null;
      prev.onclose = null;
      prev.close();
      wsRef.current = null;
    }

    manualCloseRef.current = false;
    setSocketStatus('connecting');

    const ws = new WebSocket(`${baseUrl}/agents/status`);
    wsRef.current = ws;

    ws.onopen = () => {
      setSocketStatus('connected');
      attemptRef.current = 0;
      if (walletPublicKey) {
        ws.send(JSON.stringify({ walletPublicKey }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as AgentStatusEvent;
        onMessageRef.current?.(data);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onerror = () => {
      setSocketStatus('error');
    };

    ws.onclose = (event) => {
      wsRef.current = null;

      // ── Auth expiry: stop reconnecting, prompt re-auth ──────────────
      if (event.code === WS_CLOSE_AUTH_EXPIRED) {
        authExpiredRef.current = true;
        setSocketStatus('auth_expired');
        clearTimer();
        showToast(
          'Your session has expired. Please reconnect your wallet to resume live updates.',
          'warning',
        );
        onAuthExpiredRef.current?.();
        return;
      }

      setSocketStatus('disconnected');

      // Never reconnect after a manual close.
      if (manualCloseRef.current) return;

      // ── Exponential back-off for all other disconnect reasons ───────
      const delay = Math.min(1_000 * Math.pow(2, attemptRef.current), MAX_BACKOFF_MS);
      attemptRef.current += 1;
      clearTimer();
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        connect();
      }, delay);
    };
  // connect is intentionally not in its own deps to avoid circular reference;
  // the closure captures the latest values via refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, walletPublicKey, clearTimer, showToast]);

  /** Public reconnect: resets auth-expired flag and reconnects from scratch. */
  const reconnect = useCallback(() => {
    authExpiredRef.current = false;
    attemptRef.current = 0;
    clearTimer();
    connect();
  }, [connect, clearTimer]);

  useEffect(() => {
    if (!enabled) {
      disconnect();
      return;
    }
    connect();
    return () => {
      clearTimer();
      manualCloseRef.current = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  // Only re-run when enabled changes — connect/disconnect are stable callbacks.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return {
    status: socketStatus,
    isConnected: socketStatus === 'connected',
    reconnect,
    disconnect,
  };
}
