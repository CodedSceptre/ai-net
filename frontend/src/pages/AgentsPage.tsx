/**
 * AgentsPage
 *
 * Displays all registered agents from the backend registry with multi-select
 * capability tag filtering persisted in the URL (?capabilities=research,risk),
 * infinite-scroll pagination driven by useInfiniteAgents, card/table views,
 * and auto-refresh every 30 seconds.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ArrowDownUp, Check, ChevronDown, Filter, LayoutGrid, List, Plus, Users, X } from 'lucide-react'

import ModalFocusTrap from '../components/common/ModalFocusTrap'
import { useInfiniteAgents } from '../hooks/useInfiniteAgents'
import { deregisterAgent } from '../services/api'
import { useToast } from '../hooks/useToast'
import { useAgentFilters } from '../hooks/useAgentFilters'
import { AgentCardSkeleton as AgentCardSkeletonCompact } from '../components/agents/AgentCardSkeleton'
import { AgentTable } from '../components/agents/AgentTable'
import { AgentFilterBar } from '../components/agents/AgentFilterBar'
import { CapabilityTagFilter } from '../components/agents/CapabilityTagFilter'
import { AgentDetailModal } from '../components/agents/AgentDetailModal'
import { AgentCard } from '../components/agents/AgentCard'
import { EmptyState } from '../components/common/EmptyState'
import { AgentsEmptyIllustration, SearchEmptyIllustration } from '../components/common/illustrations'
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
const SKELETON_CARDS = 6
const AUTO_REFRESH_MS = 30_000

type ViewMode = 'card' | 'table'
type MobileSheet = 'filters' | 'sort' | 'compare' | null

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

export function AgentsPageSkeleton() {
  const { t } = useTranslation()

  return (
    <div
      data-testid="agents-page-skeleton"
      aria-busy="true"
      aria-label={t('a11y.loadingAgentRegistry', { defaultValue: 'Loading agent registry' })}
    >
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

      <div className={cardStyles.cardGrid} aria-hidden="true">
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <AgentCardSkeleton key={i} />
        ))}
      </div>

      <div className={styles.tableSkeleton} style={{ display: 'none' }}>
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

function AgentsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  // Filter state synced with URL query params (?capabilities=research,risk, etc.)
  const {
    filters,
    activeFilterCount,
    updateFilters,
    toggleCapability,
    clearFilters,
  } = useAgentFilters()

  const {
    agents,
    isLoading: loading,
    isError,
    hasMore,
    sentinelRef,
    retry,
    refresh,
  } = useInfiniteAgents({
    capabilities: filters.capabilities,
    status: filters.status,
    searchQuery: filters.searchQuery,
  })

  const error = isError ? 'Failed to load agents' : null

  const { showToast } = useToast()
  const [selected, setSelected] = useState<AgentRecord | null>(null)

  // Destructive action: the shared ConfirmDialog inside AgentDetailModal
  // gates this callback — it only runs after the user explicitly confirms.
  const handleDeregister = useCallback(
    async (agentId: string) => {
      try {
        await deregisterAgent(agentId)
        showToast(
          t('agent.deregisterToast.success', { defaultValue: 'Agent deregistered from the network' }),
          'success',
        )
        refresh()
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to deregister agent'
        showToast(t('agent.deregisterToast.error', { defaultValue: message }), 'error')
      }
    },
    [refresh, showToast, t],
  )

  // Quiet 30-second background poll so new agents appear without flashing the skeleton.
  useEffect(() => {
    const timer = setInterval(() => {
      refresh()
    }, AUTO_REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh])

  const capabilities = useMemo(() => allCapabilities(agents), [agents])
  const domain = useMemo(() => priceDomain(agents), [agents])

  const getSuggestions = useCallback(
    (query: string) => {
      const q = query.trim()
      if (!q) return []

      const suggestions = []

      for (const agent of agents) {
        const match = fuzzyMatch(q, agent.name)
        if (match) {
          suggestions.push({
            id: `agent-${agent.id}`,
            label: agent.name,
            type: 'agent' as const,
            score: match.score + 10,
            indices: match.indices,
            agent,
            value: agent.name,
          })
        }
      }

      for (const cap of capabilities) {
        const match = fuzzyMatch(q, cap)
        if (match) {
          suggestions.push({
            id: `cap-${cap}`,
            label: cap,
            type: 'capability' as const,
            score: match.score,
            indices: match.indices,
            value: cap,
          })
        }
      }

      const knownTypes = ['research', 'risk', 'coding', 'design', 'report']
      for (const agentType of knownTypes) {
        const match = fuzzyMatch(q, agentType)
        if (match) {
          suggestions.push({
            id: `type-${agentType}`,
            label: `${agentType.charAt(0).toUpperCase() + agentType.slice(1)} Agent`,
            type: 'type' as const,
            score: match.score - 2,
            indices: match.indices,
            value: agentType,
          })
        }
      }

      suggestions.sort((a, b) => b.score - a.score)
      return suggestions.slice(0, 10)
    },
    [agents, capabilities]
  )

  const handleSort = useCallback(
    (key: SortKey) => {
      if (filters.sortKey !== key) {
        updateFilters({ sortKey: key, sortDir: key === 'price' ? 'asc' : 'desc' })
      } else {
        updateFilters({ sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc' })
      }
    },
    [filters, updateFilters]
  )

  const visibleAgents = useMemo(
    () => filterAndSortAgents(agents, filters),
    [agents, filters]
  )

  const handleHire = useCallback(
    (agent: AgentRecord) => {
      navigate(`/tasks/new?agent=${encodeURIComponent(agent.id)}`)
    },
    [navigate]
  )

  const toggleCompare = useCallback((agent: AgentRecord) => {
    setCompareAgents((current) => {
      if (current.some((item) => item.id === agent.id)) {
        return current.filter((item) => item.id !== agent.id)
      }
      return current.length < 2 ? [...current, agent] : [...current.slice(1), agent]
    })
  }, [])

  const handleCardTouchStart = (event: TouchEvent<HTMLDivElement>, agentId: string) => {
    const target = event.target
    if (target instanceof Element && target.closest('button, a, input, select')) {
      touchStart.current = null
      return
    }
    touchStart.current = { agentId, x: event.changedTouches[0].clientX }
  }

  const handleCardTouchEnd = (event: TouchEvent<HTMLDivElement>, agent: AgentRecord) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start || start.agentId !== agent.id || !window.matchMedia('(max-width: 767px)').matches) {
      return
    }
    if (start.x - event.changedTouches[0].clientX > 64) toggleCompare(agent)
  }

  const chooseSort = (sortKey: SortKey | null, sortDir: 'asc' | 'desc') => {
    updateFilters({ sortKey, sortDir })
    setMobileSheet(null)
  }

  const desktopSortValue =
    filters.sortKey === 'price'
      ? `price-${filters.sortDir}`
      : filters.sortKey === 'reputation'
        ? 'reputation'
        : 'recommended'

  useEffect(() => {
    if (!mobileSheet) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileSheet(null)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [mobileSheet])

  const sortLabel =
    filters.sortKey === 'price'
      ? filters.sortDir === 'asc'
        ? 'Price: low to high'
        : 'Price: high to low'
      : filters.sortKey === 'reputation'
        ? 'Reputation'
        : 'Recommended'

  const sheetTitle =
    mobileSheet === 'filters'
      ? 'Agent filters'
      : mobileSheet === 'sort'
        ? 'Sort agents'
        : 'Compare agents'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>
            {t('nav.agentRegistry', { defaultValue: 'Agent Registry' })}
          </h1>
          <p className={styles.subtitle}>
            {loading && agents.length === 0
              ? t('page.agents.loading', { defaultValue: 'Loading agents…' })
              : `${visibleAgents.length} of ${agents.length} agent${
                  agents.length === 1 ? '' : 's'
                }`}
          </p>
        </div>

        <div className={cardStyles.viewToggle} role="group" aria-label="View mode">
          <button
            type="button"
            className={`${cardStyles.viewToggleBtn} ${viewMode === 'card' ? cardStyles.viewToggleBtnActive : ''}`}
            onClick={() => setViewMode('card')}
            aria-pressed={viewMode === 'card'}
            aria-label="Card view"
            title="Card view"
          >
            <LayoutGrid size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${cardStyles.viewToggleBtn} ${viewMode === 'table' ? cardStyles.viewToggleBtnActive : ''}`}
            onClick={() => setViewMode('table')}
            aria-pressed={viewMode === 'table'}
            aria-label="Table view"
            title="Table view"
          >
            <List size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && !loading && agents.length === 0 ? (
        <div className={styles.errorBox} id="registry-error" role="alert">
          <p>{t('page.agents.error', { error, defaultValue: `Failed to load agents: ${error}` })}</p>
          <button type="button" className={styles.retryButton} onClick={retry}>
            {t('common.retry', { defaultValue: 'Retry' })}
          </button>
        </div>
      ) : loading && agents.length === 0 ? (
        <AgentsPageSkeleton />
      ) : (
        <div className="fade-in">
          <div className={styles.searchSection}>
            <SearchWithTypeahead
              value={filters.searchQuery ?? ''}
              onChange={(q) => updateFilters({ searchQuery: q })}
              onSelectSuggestion={(s) => {
                if (s.type === 'agent' && s.agent) {
                  setSelected(s.agent)
                } else if (s.type === 'capability') {
                  if (!filters.capabilities.includes(s.value)) {
                    toggleCapability(s.value)
                  }
                } else if (s.type === 'type') {
                  updateFilters({ searchQuery: s.value })
                }
              }}
              getSuggestions={getSuggestions}
            />
          </div>

          <div className={styles.marketplaceLayout} data-filters-open={tabletFiltersOpen}>
            <aside
              className={`${styles.filterSidebar} ${tabletFiltersOpen ? styles.filterSidebarOpen : ''}`}
              aria-label="Agent filters"
            >
              <AgentFilterBar
                filters={filters}
                availableCapabilities={capabilities}
                priceDomain={domain}
                hideCapabilities
                onChange={updateFilters}
                onReset={clearFilters}
                onRefresh={refresh}
              />
            </aside>

            <section className={styles.marketplaceResults} aria-label="Agent results">
              {/* Multi-select capability tag filter bar above the agent grid */}
              <CapabilityTagFilter
                selectedCapabilities={filters.capabilities}
                availableCapabilities={capabilities}
                activeFilterCount={activeFilterCount}
                onToggleCapability={toggleCapability}
                onClearFilters={clearFilters}
              />

              <div className={styles.resultsToolbar}>
                <button
                  type="button"
                  className={styles.tabletFilterButton}
                  onClick={() => setTabletFiltersOpen((open) => !open)}
                  aria-expanded={tabletFiltersOpen}
                >
                  <Filter size={17} aria-hidden="true" />
                  Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </button>
                <button
                  type="button"
                  className={styles.mobileSortButton}
                  onClick={() => {
                    setSheetExpanded(false)
                    setMobileSheet('sort')
                  }}
                  aria-haspopup="dialog"
                >
                  <ArrowDownUp size={17} aria-hidden="true" />
                  {sortLabel}
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                <label className={styles.desktopSortControl}>
                  <span>Sort</span>
                  <select
                    value={desktopSortValue}
                    aria-label="Sort agents"
                    onChange={(event) => {
                      const value = event.target.value
                      if (value === 'price-asc') chooseSort('price', 'asc')
                      else if (value === 'price-desc') chooseSort('price', 'desc')
                      else if (value === 'reputation') chooseSort('reputation', 'desc')
                      else chooseSort(null, 'desc')
                    }}
                  >
                    <option value="recommended">Recommended</option>
                    <option value="price-asc">Price: low to high</option>
                    <option value="price-desc">Price: high to low</option>
                    <option value="reputation">Reputation</option>
                  </select>
                </label>
              </div>

              {viewMode === 'card' && (
                <>
                  {visibleAgents.length === 0 ? (
                    <EmptyState
                      illustration={
                        agents.length === 0 ? (
                          <AgentsEmptyIllustration />
                        ) : (
                          <SearchEmptyIllustration />
                        )
                      }
                      icon={<Users size={40} aria-hidden="true" />}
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
                              label: t('landing.hero.startTask', {
                                defaultValue: 'Submit a Task',
                              }),
                              to: '/tasks/new',
                              icon: <Plus size={16} aria-hidden="true" />,
                            }
                          : {
                              label: t('page.agents.resetFilters', {
                                defaultValue: 'Clear filters',
                              }),
                              onClick: clearFilters,
                            }
                      }
                      data-testid="agents-empty"
                    />
                  ) : (
                    <>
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
                            onClick={(event) => {
                              const target = event.target
                              if (target instanceof Element && target.closest('button, a')) return
                              setSelected(agent)
                            }}
                            onTouchStart={(event) => handleCardTouchStart(event, agent.id)}
                            onTouchEnd={(event) => handleCardTouchEnd(event, agent)}
                            onTouchCancel={() => {
                              touchStart.current = null
                            }}
                          >
                            <AgentRegistryCard
                              agent={agent}
                              onHire={handleHire}
                              onCompare={toggleCompare}
                              isSelectedForComparison={compareAgents.some(
                                (item) => item.id === agent.id
                              )}
                            />
                          </div>
                        ))}
                      </div>

                      {hasMore && (
                        <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
                      )}

                      {loading && agents.length > 0 && (
                        <div
                          className={cardStyles.cardGrid}
                          aria-label="Loading more agents"
                          aria-busy="true"
                        >
                          <AgentCardSkeletonCompact compact />
                          <AgentCardSkeletonCompact compact />
                          <AgentCardSkeletonCompact compact />
                        </div>
                      )}

                      {!hasMore && agents.length > 0 && (
                        <p
                          style={{
                            textAlign: 'center',
                            color: 'var(--text-secondary)',
                            padding: '24px 0',
                            fontSize: '0.875rem',
                          }}
                        >
                          You&#39;ve seen all agents
                        </p>
                      )}

                      {isError && agents.length > 0 && (
                        <div style={{ textAlign: 'center', padding: '16px' }} role="alert">
                          <p style={{ color: 'var(--status-danger)', marginBottom: 8 }}>
                            Failed to load more agents.
                          </p>
                          <button type="button" onClick={retry}>
                            Retry
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {viewMode === 'table' && (
                <AgentTable
                  agents={visibleAgents}
                  loading={false}
                  sortKey={filters.sortKey}
                  sortDir={filters.sortDir}
                  onSort={handleSort}
                  onRowClick={setSelected}
                />
              )}
            </section>
          </div>
        </div>
      )}

      <button
        type="button"
        className={styles.floatingFilterButton}
        onClick={() => {
          setSheetExpanded(false)
          setMobileSheet('filters')
        }}
        aria-haspopup="dialog"
        aria-label={`Open filters${activeFilterCount > 0 ? `, ${activeFilterCount} active` : ''}`}
      >
        <Filter size={19} aria-hidden="true" />
        Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
      </button>

      {compareAgents.length > 0 && (
        <div className={styles.compareTray} role="status" aria-live="polite">
          <span>{compareAgents.length} of 2 selected for comparison</span>
          <button
            type="button"
            onClick={() => setCompareAgents([])}
            aria-label="Clear comparison selection"
          >
            <X size={16} aria-hidden="true" />
          </button>
          {compareAgents.length === 2 && (
            <button
              type="button"
              className={styles.compareAction}
              onClick={() => {
                setSheetExpanded(false)
                setMobileSheet('compare')
              }}
              aria-haspopup="dialog"
            >
              Compare
            </button>
          )}
        </div>
      )}

      {mobileSheet && (
        <>
          <button
            type="button"
            data-modal-backdrop
            className={styles.sheetBackdrop}
            aria-label="Close panel"
            onClick={() => setMobileSheet(null)}
          />
          <ModalFocusTrap>
            <section
              className={`${styles.mobileSheet} ${sheetExpanded ? styles.mobileSheetExpanded : ''}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="agent-sheet-title"
            >
              <button
                type="button"
                className={styles.sheetHandle}
                onClick={() => setSheetExpanded((expanded) => !expanded)}
                aria-label={
                  sheetExpanded ? 'Snap sheet to half height' : 'Expand sheet to 90 percent height'
                }
                aria-expanded={sheetExpanded}
              >
                <span />
              </button>
              <div className={styles.sheetHeader}>
                <h2 id="agent-sheet-title">{sheetTitle}</h2>
                <button
                  type="button"
                  className={styles.sheetClose}
                  onClick={() => setMobileSheet(null)}
                  aria-label="Close panel"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>

              {mobileSheet === 'filters' && (
                <div className={styles.sheetContent}>
                  <AgentFilterBar
                    variant="sheet"
                    filters={filters}
                    availableCapabilities={capabilities}
                    priceDomain={domain}
                    onChange={updateFilters}
                    onReset={clearFilters}
                    onRefresh={refresh}
                  />
                </div>
              )}

              {mobileSheet === 'sort' && (
                <div className={styles.sheetContent} role="radiogroup" aria-label="Sort agents">
                  {(
                    [
                      { key: null, direction: 'desc', label: 'Recommended' },
                      { key: 'price', direction: 'asc', label: 'Price: low to high' },
                      { key: 'price', direction: 'desc', label: 'Price: high to low' },
                      { key: 'reputation', direction: 'desc', label: 'Reputation' },
                    ] as const
                  ).map((option) => {
                    const checked =
                      filters.sortKey === option.key &&
                      (!option.key || filters.sortDir === option.direction)
                    return (
                      <button
                        key={option.label}
                        type="button"
                        className={styles.sortOption}
                        role="radio"
                        aria-checked={checked}
                        onClick={() => chooseSort(option.key, option.direction)}
                      >
                        <span>{option.label}</span>
                        {checked && <Check size={18} aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
              )}

              {mobileSheet === 'compare' && compareAgents.length === 2 && (
                <div
                  className={`${styles.sheetContent} ${styles.compareContent}`}
                  role="table"
                  aria-label="Agent comparison"
                >
                  <div role="row" className={styles.compareRow}>
                    <span role="columnheader">Agent</span>
                    {compareAgents.map((agent) => (
                      <strong role="columnheader" key={agent.id}>
                        {agent.name}
                      </strong>
                    ))}
                  </div>
                  <div role="row" className={styles.compareRow}>
                    <span role="rowheader">Price</span>
                    {compareAgents.map((agent) => (
                      <span role="cell" key={agent.id}>
                        {agent.price.toFixed(2)} XLM
                      </span>
                    ))}
                  </div>
                  <div role="row" className={styles.compareRow}>
                    <span role="rowheader">Reputation</span>
                    {compareAgents.map((agent) => (
                      <span role="cell" key={agent.id}>
                        {agent.reputation.toFixed(1)} / 5
                      </span>
                    ))}
                  </div>
                  <div role="row" className={styles.compareRow}>
                    <span role="rowheader">Capabilities</span>
                    {compareAgents.map((agent) => (
                      <span role="cell" key={agent.id}>
                        {agent.capabilities.join(', ') || 'None'}
                      </span>
                    ))}
                  </div>
                  <div role="row" className={styles.compareRow}>
                    <span role="rowheader">Status</span>
                    {compareAgents.map((agent) => (
                      <span role="cell" key={agent.id}>
                        {agent.status}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </ModalFocusTrap>
        </>
      )}

      <AgentDetailModal
        agent={selected}
        onClose={() => setSelected(null)}
        onDeregister={handleDeregister}
      />
    </div>
  )
}

export default AgentsPage
