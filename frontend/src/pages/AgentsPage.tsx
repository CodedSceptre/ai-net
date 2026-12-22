/**
 * AgentsPage
 *
 * Registry browsing page for /agents.
 *
 * Renders the agent registry fetched from `GET /api/agents`:
 *  - a card grid (AgentCard) for at-a-glance hiring decisions
 *  - a sortable, keyboard-navigable table (AgentTable) for dense review
 *  - a filter sidebar (AgentFilterBar) for capability / price / status filters
 *  - a detail modal (AgentDetailModal) opened by clicking a table row
 *
 * Filter and sort state lives in the URL query string (useAgentFilters), so
 * filtered views are shareable and survive navigation.
 *
 * Loading is represented by a dedicated page skeleton, and the registry is
 * kept fresh with a 30 s background poll that never flashes the skeleton.
 */

import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Users, Plus } from 'lucide-react'

import { useAgentRegistry } from '../hooks/useAgentRegistry'
import { useAgentFilters } from '../hooks/useAgentFilters'
import { AgentTable } from '../components/agents/AgentTable'
import { AgentFilterBar } from '../components/agents/AgentFilterBar'
import { AgentDetailModal } from '../components/agents/AgentDetailModal'
import { AgentCard } from '../components/agents/AgentCard'
import { EmptyState } from '../components/common/EmptyState'
import { AgentsEmptyIllustration } from '../components/common/illustrations'
import { SearchEmptyIllustration } from '../components/common/illustrations'
import { Skeleton, SkeletonCard } from '../components/common/Skeleton'
import type { AgentRecord } from '../types/api'
import {
  allCapabilities,
  filterAndSortAgents,
  priceDomain,
  type SortKey,
} from '../utils/agentRegistry'
import styles from './AgentsPage.module.css'
import cardStyles from './AgentsCardPage.module.css'

const TABLE_COLUMNS = 6
const SKELETON_ROWS = 5
const SKELETON_CARDS = 8

// ── Skeleton components ───────────────────────────────────────────────────────

/** Skeleton for a single agent card — mirrors the AgentCard layout. */
function AgentCardSkeleton() {
  return (
    <div
      className={cardStyles.cardSkeleton}
      aria-hidden="true"
      data-testid="agent-card-skeleton"
    >
      <div className={cardStyles.cardSkeletonHeader}>
        <Skeleton variant="circular" width={40} height={40} />
        <div className={cardStyles.cardSkeletonName}>
          <Skeleton width="60%" height="1rem" style={{ marginBottom: 6 }} />
          <Skeleton width="40%" height="0.7rem" />
        </div>
        <Skeleton variant="pill" width="5rem" height="1.6rem" />
      </div>
      <div className={cardStyles.cardSkeletonPills}>
        <Skeleton variant="pill" width="4.5rem" height="1.4rem" />
        <Skeleton variant="pill" width="3.5rem" height="1.4rem" />
        <Skeleton variant="pill" width="5rem" height="1.4rem" />
      </div>
      <div className={cardStyles.cardSkeletonMetrics}>
        <div className={cardStyles.cardSkeletonMetric}>
          <Skeleton width="2.5rem" height="0.7rem" />
          <Skeleton width="3.5rem" height="1rem" />
        </div>
        <div className={cardStyles.cardSkeletonMetric}>
          <Skeleton width="4.5rem" height="0.7rem" />
          <Skeleton width="5rem" height="1rem" />
        </div>
      </div>
      <Skeleton variant="pill" width="100%" height="2.625rem" />
    </div>
  )
}

/** Full-page skeleton that mirrors the filter sidebar + card grid layout. */
export function AgentsPageSkeleton() {
  const { t } = useTranslation()

  return (
    <div
      data-testid="agents-page-skeleton"
      aria-busy="true"
      aria-label={t('a11y.loadingAgentRegistry', { defaultValue: 'Loading agent registry' })}
    >
      {/* Filter sidebar skeleton */}
      <div className={styles.filterSkeleton}>
        <div className={styles.filterGroupSkeleton}>
          <Skeleton width="6rem" height="0.75rem" />
          <div className={styles.chipRow}>
            <Skeleton variant="pill" width="5rem" height="1.5rem" />
            <Skeleton variant="pill" width="5rem" height="1.5rem" />
            <Skeleton variant="pill" width="5rem" height="1.5rem" />
          </div>
        </div>
        <div className={styles.filterGroupSkeleton}>
          <Skeleton width="8rem" height="0.75rem" />
          <Skeleton width="10rem" height="0.4rem" />
        </div>
      </div>

      {/* Card grid skeleton */}
      <div className={cardStyles.cardGrid} aria-hidden="true">
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <AgentCardSkeleton key={i} />
        ))}
      </div>

      {/* Table skeleton (rendered for the table view) */}
      <div className={styles.tableSkeleton}>
        <div className={styles.tableHeaderRow} aria-hidden="true">
          {Array.from({ length: TABLE_COLUMNS }, (_, i) => (
            <Skeleton key={i} height="1rem" />
          ))}
        </div>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <SkeletonCard key={i}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${TABLE_COLUMNS}, 1fr)`,
                gap: '1rem',
              }}
            >
              {Array.from({ length: TABLE_COLUMNS }, (_, j) => (
                <Skeleton key={j} height="1rem" />
              ))}
            </div>
          </SkeletonCard>
        ))}
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

function AgentsPage() {
  const { t } = useTranslation()
  const { agents, loading, error, refetch } = useAgentRegistry()
  const { filters, updateFilters, clearFilters } = useAgentFilters()
  const [selected, setSelected] = useState<AgentRecord | null>(null)

  const capabilities = useMemo(() => allCapabilities(agents), [agents])
  const domain = useMemo(() => priceDomain(agents), [agents])

  const visibleAgents = useMemo(
    () => filterAndSortAgents(agents, filters),
    [agents, filters],
  )

  const handleSort = useCallback(
    (key: SortKey) => {
      if (filters.sortKey !== key) {
        updateFilters({ sortKey: key, sortDir: key === 'price' ? 'asc' : 'desc' })
      } else {
        updateFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })
      }
    },
    [filters, updateFilters],
  )

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>
            {t('nav.agentRegistry', { defaultValue: 'Agent Registry' })}
          </h1>
          <p className={styles.subtitle}>
            {loading
              ? t('page.agents.loading', { defaultValue: 'Loading agents…' })
              : `${visibleAgents.length} of ${agents.length} agent${
                  agents.length === 1 ? '' : 's'
                }`}
          </p>
        </div>
      </header>

      {/* ── Error state ───────────────────────────────────────────────────── */}
      {error && !loading ? (
        <div className={styles.errorBox} id="registry-error" role="alert">
          <p>
            {t('page.agents.error', {
              error,
              defaultValue: `Failed to load agents: ${error}`,
            })}
          </p>
          <button type="button" className={styles.retryButton} onClick={refetch}>
            {t('common.retry', { defaultValue: 'Retry' })}
          </button>
        </div>
      ) : loading && agents.length === 0 ? (
        /* ── Initial loading skeleton ─────────────────────────────────────── */
        <AgentsPageSkeleton />
      ) : (
        <div className={styles.contentLayout}>
          {/* Filter sidebar */}
          <aside aria-label="Agent filters">
            <AgentFilterBar
              filters={filters}
              availableCapabilities={capabilities}
              priceDomain={domain}
              onChange={updateFilters}
              onReset={clearFilters}
              onRefresh={refetch}
            />
          </aside>

          <div className={styles.resultsColumn}>
            {visibleAgents.length === 0 ? (
              <EmptyState
                illustration={
                  agents.length === 0 ? (
                    <AgentsEmptyIllustration />
                  ) : (
                    <SearchEmptyIllustration />
                  )
                }
                icon={<Users size={40} />}
                title={t('agent.table.emptyTitle', { defaultValue: 'No agents found' })}
                description={
                  agents.length === 0
                    ? t('agent.table.emptySubtext', {
                        defaultValue:
                          'No agents are registered yet. Be the first to register your agent.',
                      })
                    : t('page.agents.noMatchingAgents', {
                        defaultValue:
                          'No agents match the current filters. Try adjusting or resetting them.',
                      })
                }
                primaryAction={
                  agents.length === 0
                    ? {
                        label: t('landing.hero.startTask', { defaultValue: 'Submit a Task' }),
                        to: '/tasks/new',
                        icon: <Plus size={16} />,
                      }
                    : {
                        label: t('page.agents.resetFilters', {
                          defaultValue: 'Reset Filters',
                        }),
                        onClick: clearFilters,
                      }
                }
                data-testid="agents-empty"
              />
            ) : (
              <>
                {/* ── Card grid ─────────────────────────────────────────── */}
                <div
                  className={cardStyles.cardGrid}
                  role="list"
                  aria-label={t('nav.agentRegistry', { defaultValue: 'Agent Registry' })}
                >
                  {visibleAgents.map((agent) => (
                    <div
                      key={agent.id}
                      role="listitem"
                      data-testid={`agent-row-${agent.id}`}
                    >
                      <AgentCard agent={agent} />
                    </div>
                  ))}
                </div>

                {/* ── Table view ─────────────────────────────────────────── */}
                <AgentTable
                  agents={visibleAgents}
                  loading={false}
                  sortKey={filters.sortKey}
                  sortDir={filters.sortDir}
                  onSort={handleSort}
                  onRowClick={setSelected}
                />
              </>
            )}
          </div>
        </div>
      )}

      <AgentDetailModal agent={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

export default AgentsPage
