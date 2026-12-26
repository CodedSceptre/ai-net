import { useCallback, useEffect, useRef, useState } from 'react'
import { CreditCard, ChevronDown, Download, ExternalLink, FileJson, RefreshCw, Table } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { usePayments, type PaymentRow } from '../hooks/usePayments'
import { useToast } from '../hooks/useToast'
import { useBreadcrumbLabel } from '../components/layout/Breadcrumb'
import { Skeleton } from '../components/common/Skeleton'
import { EmptyState } from '../components/common/EmptyState'
import { PaymentsEmptyIllustration } from '../components/common/illustrations'
import { PaymentFeedback } from '../components/wallet/PaymentFeedback'
import {
  exportFilename,
  exportPayments,
  filterPaymentsByDateRange,
  triggerDownload,
  type ExportFormat,
} from '../utils/exportPayments'
import styles from './PaymentsPage.module.css'

const ITEMS_PER_PAGE = 20
const STELLAR_EXPLORER = 'https://stellar.expert/explorer/testnet'

function formatDate(ts: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts))
  } catch {
    return ts
  }
}

function truncate(s: string, front = 6, back = 4): string {
  if (!s) return '—'
  if (s.length <= front + back + 3) return s
  return `${s.slice(0, front)}...${s.slice(-back)}`
}

function statusClass(status: PaymentRow['status'], styles: Record<string, string>): string {
  switch (status) {
    case 'completed':
    case 'released':
      return styles.statusSuccess
    case 'locked':
      return styles.statusWarning
    case 'refunded':
      return styles.statusDanger
    default:
      return styles.statusDefault
  }
}

/**
 * PaymentsPage — /payments
 *
 * Displays the user's wallet transaction history fetched from Stellar Horizon
 * and the backend payments.db. Supports date-range + status filters, pagination,
 * and CSV/JSON export that always honours the filters currently applied on the
 * page.
 */
function PaymentsPage() {
  const { publicKey, connected } = useWallet()
  const { showToast } = useToast()

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const exportMenuRef = useRef<HTMLDivElement>(null)

  const { rows, loading, error, refresh } = usePayments(publicKey, {
    dateFrom,
    dateTo,
    status: statusFilter,
  })
  useBreadcrumbLabel('Payment History')

  const totalPages = Math.max(1, Math.ceil(rows.length / ITEMS_PER_PAGE))
  const pagedRows = rows.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE)

  const clearFilters = useCallback(() => {
    setDateFrom('')
    setDateTo('')
    setStatusFilter('all')
    setPage(1)
  }, [])

  const hasActiveFilters = dateFrom || dateTo || statusFilter !== 'all'

  // Close the export dropdown on outside click.
  useEffect(() => {
    if (!exportMenuOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [exportMenuOpen])

  // Close the export dropdown on Escape.
  useEffect(() => {
    if (!exportMenuOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportMenuOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [exportMenuOpen])

  /**
   * Exports the rows visible under the current page filters. `rows` is already
   * sliced by the date-range and status filters, and the shared range filter
   * re-applies the same inclusive bounds so the export and the table can never
   * disagree.
   */
  const handleExport = useCallback(
    (format: ExportFormat) => {
      const exportRows = filterPaymentsByDateRange(rows, { from: dateFrom, to: dateTo })
      if (exportRows.length === 0) {
        showToast('No payments match the current filters to export.', 'warning')
        setExportMenuOpen(false)
        return
      }
      const blob = exportPayments(exportRows, format)
      triggerDownload(blob, exportFilename(format))
      showToast(
        `Exported ${exportRows.length} payment${exportRows.length !== 1 ? 's' : ''} as ${format.toUpperCase()}`,
        'success',
      )
      setExportMenuOpen(false)
    },
    [rows, dateFrom, dateTo, showToast],
  )

  if (!connected) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>
            <CreditCard size={24} aria-hidden="true" />
            Payment History
          </h1>
        </div>
        <EmptyState
          illustration={<PaymentsEmptyIllustration />}
          title="Wallet not connected"
          description="Connect your Stellar wallet to view your payment history."
          primaryAction={{ label: 'Connect Wallet', to: '/wallet' }}
          variant="card"
          data-testid="payments-wallet-empty"
        />
      </div>
    )
  }

  return (
    <div className={styles.page}>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className={styles.header}>
        <h1 className={styles.title}>
          <CreditCard size={24} aria-hidden="true" />
          Payment History
        </h1>
        <div className={styles.actions}>
          <button
            className={styles.refreshButton}
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh payment history"
          >
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </button>
          <div className={styles.exportWrapper} ref={exportMenuRef}>
            <button
              className={styles.exportButton}
              onClick={() => setExportMenuOpen((open) => !open)}
              disabled={rows.length === 0}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              aria-label="Export payment history"
              data-testid="payments-export-trigger"
            >
              <Download size={15} aria-hidden="true" />
              Export
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`${styles.exportChevron} ${exportMenuOpen ? styles.exportChevronOpen : ''}`}
              />
            </button>
            {exportMenuOpen && (
              <div className={styles.exportMenu} role="menu" aria-label="Export format" data-testid="payments-export-menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.exportMenuItem}
                  onClick={() => handleExport('csv')}
                  data-testid="payments-export-csv"
                >
                  <Table size={15} aria-hidden="true" />
                  CSV
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.exportMenuItem}
                  onClick={() => handleExport('json')}
                  data-testid="payments-export-json"
                >
                  <FileJson size={15} aria-hidden="true" />
                  JSON
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <PaymentFeedback />

      {/* ── Filters ────────────────────────────────────────────────────── */}
      <div className={styles.filters} role="search" aria-label="Filter payments">
        <div className={styles.filterGroup}>
          <label htmlFor="pay-date-from" className={styles.filterLabel}>From</label>
          <input
            id="pay-date-from"
            type="date"
            className={styles.filterInput}
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(1) }}
            aria-label="Filter from date"
          />
        </div>
        <div className={styles.filterGroup}>
          <label htmlFor="pay-date-to" className={styles.filterLabel}>To</label>
          <input
            id="pay-date-to"
            type="date"
            className={styles.filterInput}
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(1) }}
            aria-label="Filter to date"
          />
        </div>
        <div className={styles.filterGroup}>
          <label htmlFor="pay-status" className={styles.filterLabel}>Status</label>
          <select
            id="pay-status"
            className={styles.filterSelect}
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}
            aria-label="Filter by payment status"
          >
            <option value="all">All</option>
            <option value="completed">Completed</option>
            <option value="locked">Locked</option>
            <option value="released">Released</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>
        {hasActiveFilters && (
          <button className={styles.clearFilters} onClick={clearFilters} aria-label="Clear all filters">
            Clear filters
          </button>
        )}
      </div>

      {/* ── Error ──────────────────────────────────────────────────────── */}
      {error && (
        <div className={styles.errorBanner} role="alert">
          Error loading payments: {error}
        </div>
      )}

      {/* ── Table ──────────────────────────────────────────────────────── */}
      <div className={styles.tableWrapper}>
        <table className={styles.table} aria-label="Payment history">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Task ID</th>
              <th scope="col">Agents Paid</th>
              <th scope="col">Amount (XLM)</th>
              <th scope="col">Status</th>
              <th scope="col">TX Hash</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} aria-hidden="true">
                  {Array.from({ length: 6 }).map((_, j) => (
                    <td key={j}><Skeleton height="1rem" width="80%" /></td>
                  ))}
                </tr>
              ))
            ) : pagedRows.length === 0 ? (
              <tr>
                <td colSpan={6} className={styles.emptyCell}>
                  <EmptyState
                    illustration={<PaymentsEmptyIllustration />}
                    title="No payment history yet"
                    description={
                      hasActiveFilters
                        ? 'No payments match the current filters. Try adjusting or clearing them.'
                        : 'Payments will appear here once you complete a task and agents are compensated on-chain.'
                    }
                    primaryAction={
                      hasActiveFilters
                        ? { label: 'Clear Filters', onClick: clearFilters }
                        : { label: 'Submit a Task', to: '/tasks/new' }
                    }
                    data-testid="payments-history-empty"
                  />
                </td>
              </tr>
            ) : (
              pagedRows.map((row, i) => (
                <tr key={`${row.txHash}-${i}`} className={styles.tableRow}>
                  <td className={styles.dateCell}>{formatDate(row.date)}</td>
                  <td className={styles.taskCell} title={row.taskId}>
                    {truncate(row.taskId, 8, 4)}
                  </td>
                  <td className={styles.agentCell} title={row.recipient ?? row.agentsPaid}>
                    {truncate(row.recipient ?? row.agentsPaid)}
                  </td>
                  <td className={`${styles.amountCell} ${row.direction === 'in' ? styles.amountIn : styles.amountOut}`}>
                    {row.direction === 'in' ? '+' : '−'}{row.amountXLM}
                  </td>
                  <td>
                    <span className={`${styles.statusBadge} ${statusClass(row.status, styles)}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className={styles.txCell}>
                    {row.txHash ? (
                      <a
                        href={`${STELLAR_EXPLORER}/tx/${row.txHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.txLink}
                        aria-label={`View transaction ${truncate(row.txHash)} on Stellar Explorer`}
                      >
                        {truncate(row.txHash)}
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    ) : (
                      <span className={styles.noTx}>—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ── Pagination ─────────────────────────────────────────────────── */}
      {!loading && rows.length > ITEMS_PER_PAGE && (
        <nav className={styles.pagination} aria-label="Pagination">
          <button
            className={styles.pageButton}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            aria-label="Previous page"
          >
            Previous
          </button>
          <span className={styles.pageInfo} aria-live="polite">
            Page {page} of {totalPages}
          </span>
          <button
            className={styles.pageButton}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            aria-label="Next page"
          >
            Next
          </button>
        </nav>
      )}
    </div>
  )
}

export default PaymentsPage
