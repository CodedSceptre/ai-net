/**
 * useSystemStatus
 *
 * Polls GET /api/status every 30 seconds and exposes live health data for
 * the four monitored services:
 *   - Backend API
 *   - Stellar RPC
 *   - Venice AI
 *   - WebSocket Server
 *
 * Falls back to optimistic mock state on network failure so the page always
 * renders something meaningful.
 *
 * Issue #1022
 */

import { useState, useEffect, useCallback } from 'react';

export type ComponentStatus = 'operational' | 'degraded' | 'outage';

export interface SystemComponent {
  id: string;
  name: string;
  status: ComponentStatus;
  latencyMs?: number;
  lastChecked: Date;
  history: HistoricalDay[];
}

export interface HistoricalDay {
  date: string;
  status: ComponentStatus;
}

export interface IncidentUpdate {
  timestamp: string;
  message: string;
}

export interface Incident {
  id: string;
  title: string;
  components: string[];
  startedAt: string;
  resolvedAt?: string;
  updates: IncidentUpdate[];
}

interface UseSystemStatusResult {
  components: SystemComponent[];
  incidents: Incident[];
  lastUpdated: Date | null;
  secondsUntilRefresh: number;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

// ── Constants ──────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 30_000;
const STATUS_ENDPOINT = '/api/status';

// ── API response shapes ────────────────────────────────────────────────────

interface ApiHistoricalDay {
  date: string;
  status: string;
}

interface ApiService {
  id: string;
  name: string;
  status: string;
  latencyMs?: number;
  history: ApiHistoricalDay[];
}

interface ApiIncidentUpdate {
  timestamp: string;
  message: string;
}

interface ApiIncident {
  id: string;
  title: string;
  components: string[];
  startedAt: string;
  resolvedAt?: string;
  updates: ApiIncidentUpdate[];
}

interface ApiStatusResponse {
  services: ApiService[];
  incidents: ApiIncident[];
  generatedAt: string;
}

// ── Fallback: four services shown as operational while real data loads ──────

const FALLBACK_SERVICE_DEFS = [
  { id: 'backend-api',  name: 'Backend API' },
  { id: 'stellar-rpc',  name: 'Stellar RPC' },
  { id: 'venice',       name: 'Venice AI' },
  { id: 'websocket',    name: 'WebSocket Server' },
] as const;

function buildFallbackHistory(): HistoricalDay[] {
  const now = new Date();
  return Array.from({ length: 90 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (89 - i));
    return { date: d.toISOString().slice(0, 10), status: 'operational' as ComponentStatus };
  });
}

function buildFallbackComponents(): SystemComponent[] {
  return FALLBACK_SERVICE_DEFS.map((def) => ({
    id: def.id,
    name: def.name,
    status: 'operational' as ComponentStatus,
    latencyMs: undefined,
    lastChecked: new Date(),
    history: buildFallbackHistory(),
  }));
}

// ── Mapping helpers ────────────────────────────────────────────────────────

function mapStatus(raw: string): ComponentStatus {
  if (raw === 'operational') return 'operational';
  if (raw === 'degraded') return 'degraded';
  return 'outage';
}

function mapApiServices(services: ApiService[]): SystemComponent[] {
  return services.map((svc) => ({
    id: svc.id,
    name: svc.name,
    status: mapStatus(svc.status),
    latencyMs: svc.latencyMs,
    lastChecked: new Date(),
    history: svc.history.map((d) => ({ date: d.date, status: mapStatus(d.status) })),
  }));
}

function mapApiIncidents(incidents: ApiIncident[]): Incident[] {
  return incidents.map((inc) => ({
    id: inc.id,
    title: inc.title,
    components: inc.components,
    startedAt: inc.startedAt,
    resolvedAt: inc.resolvedAt,
    updates: inc.updates,
  }));
}

// ── Hook ───────────────────────────────────────────────────────────────────

export function useSystemStatus(): UseSystemStatusResult {
  const [components, setComponents] = useState<SystemComponent[]>(() => buildFallbackComponents());
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState(POLL_INTERVAL_MS / 1000);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(STATUS_ENDPOINT);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json() as ApiStatusResponse;

      setComponents(mapApiServices(data.services));
      setIncidents(mapApiIncidents(data.incidents));
      setError(null);
    } catch {
      // Keep whatever components we have; surface a soft error notice.
      setError('Could not reach status endpoint — showing last known state.');
    } finally {
      setLastUpdated(new Date());
      setLoading(false);
      setSecondsUntilRefresh(POLL_INTERVAL_MS / 1000);
    }
  }, []);

  // Initial fetch + 30 s polling.
  useEffect(() => {
    void fetchStatus();

    const pollId = setInterval(() => {
      void fetchStatus();
    }, POLL_INTERVAL_MS);

    return () => clearInterval(pollId);
  }, [fetchStatus]);

  // Countdown ticker — counts down from 30 to 1, then resets.
  useEffect(() => {
    const tickId = setInterval(() => {
      setSecondsUntilRefresh((prev) => (prev <= 1 ? POLL_INTERVAL_MS / 1000 : prev - 1));
    }, 1000);

    return () => clearInterval(tickId);
  }, []);

  return {
    components,
    incidents,
    lastUpdated,
    secondsUntilRefresh,
    loading,
    error,
    refresh: fetchStatus,
  };
}
