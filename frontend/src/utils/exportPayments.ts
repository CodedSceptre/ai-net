import type { PaymentRow } from '../hooks/usePayments'

export type ExportFormat = 'csv' | 'json'

export interface ExportDateRange {
  /** Inclusive lower bound as a YYYY-MM-DD date string. */
  from?: string
  /** Inclusive upper bound as a YYYY-MM-DD date string (end of day). */
  to?: string
}

/** CSV columns required by the payment history export spec. */
const CSV_HEADERS = ['date', 'taskId', 'sender', 'recipient', 'amountXLM', 'status', 'txHash']

/**
 * filterPaymentsByDateRange — pure date-range slicing shared by the export UI
 * and its tests. Rows with unparsable dates are kept so malformed backend
 * records are never silently dropped from an export.
 */
export function filterPaymentsByDateRange(
  payments: PaymentRow[],
  range: ExportDateRange = {},
): PaymentRow[] {
  const fromTime = range.from ? new Date(range.from).getTime() : null
  const toTime = range.to ? new Date(`${range.to}T23:59:59.999`).getTime() : null
  if (fromTime === null && toTime === null) return payments

  return payments.filter((payment) => {
    const time = new Date(payment.date).getTime()
    if (Number.isNaN(time)) return true
    if (fromTime !== null && time < fromTime) return false
    if (toTime !== null && time > toTime) return false
    return true
  })
}

/** RFC 4180 cell escaping: wrap in quotes and double embedded quotes. */
function escapeCell(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`
}

function csvRowFor(payment: PaymentRow): string[] {
  return [
    payment.date,
    payment.taskId,
    payment.sender ?? '',
    payment.recipient ?? '',
    payment.amountXLM,
    payment.status,
    payment.txHash,
  ]
}

/**
 * exportPayments — pure function that converts payment rows to a downloadable Blob.
 *
 * CSV emits the accounting columns date, task ID, sender, recipient, amount
 * (XLM) and status (plus the transaction hash for audit lookups). JSON mirrors
 * the row schema served by `GET /api/payments`, so an export can be diffed
 * against the REST response byte-for-byte.
 *
 * @param payments - Array of payment rows to export (pre-filtered by date range)
 * @param format   - 'csv' or 'json'
 * @returns        Blob ready for download
 */
export function exportPayments(payments: PaymentRow[], format: ExportFormat): Blob {
  if (format === 'json') {
    const json = JSON.stringify(payments, null, 2)
    return new Blob([json], { type: 'application/json;charset=utf-8;' })
  }

  const rows = payments.map(csvRowFor)
  const csvContent = [CSV_HEADERS, ...rows]
    .map((row) => row.map((cell) => escapeCell(cell)).join(','))
    .join('\n')
  return new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
}

/**
 * triggerDownload — triggers a browser file download for a given Blob.
 * Caller is responsible for creating the Blob; this function only handles DOM interaction.
 */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/** Builds the required `payments-<YYYY-MM-DD>.<ext>` filename for an export. */
export function exportFilename(format: ExportFormat, now = new Date()): string {
  const ext = format === 'json' ? 'json' : 'csv'
  return `payments-${now.toISOString().slice(0, 10)}.${ext}`
}
