import { apiClient, getAgents } from './api';
import type { AgentRecord } from '../types/api';

export interface AgentsPage {
  agents: AgentRecord[];
  total: number;
  page: number;
  hasMore: boolean;
}

export interface FetchAgentsFilters {
  capabilities?: string[];
  status?: string;
  searchQuery?: string;
}

export function buildAgentsQueryString(
  page: number,
  pageSize: number,
  filters?: FetchAgentsFilters
): string {
  const parts: string[] = [`page=${page}`, `pageSize=${pageSize}`];

  if (filters?.capabilities && filters.capabilities.length > 0) {
    parts.push(`capabilities=${filters.capabilities.map(encodeURIComponent).join(',')}`);
  }
  if (filters?.status && filters.status !== 'all') {
    parts.push(`status=${encodeURIComponent(filters.status)}`);
  }
  if (filters?.searchQuery && filters.searchQuery.trim() !== '') {
    parts.push(`q=${encodeURIComponent(filters.searchQuery.trim())}`);
  }

  return parts.join('&');
}

export async function fetchAgentsPage(
  page: number,
  pageSize: number,
  filters?: FetchAgentsFilters
): Promise<AgentsPage> {
  const query = buildAgentsQueryString(page, pageSize, filters);

  const data =
    typeof apiClient?.get === 'function'
      ? await apiClient.get<
          AgentRecord[] | { data: { items: AgentRecord[]; pagination: { hasNextPage: boolean } } }
        >(`/api/agents?${query}`)
      : await getAgents();

  // Handle both response shapes: flat array or cursor-paginated envelope
  if (Array.isArray(data)) {
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const sliced = data.slice(start, end);
    return {
      agents: sliced,
      total: data.length,
      page,
      hasMore: end < data.length,
    };
  }

  // Cursor-paginated envelope shape
  const envelope = data as {
    data: { items: AgentRecord[]; pagination: { hasNextPage: boolean } };
  };
  return {
    agents: envelope.data.items,
    total: envelope.data.items.length,
    page,
    hasMore: envelope.data.pagination.hasNextPage,
  };
}
