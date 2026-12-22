/**
 * ReputationSparkline
 *
 * Dependency-free 30-day reputation sparkline rendered as inline SVG for agent
 * cards (issue #950).
 *
 * Rules:
 *  - Input is the `historyPoints` series produced by `useAgentReputation`
 *    (daily buckets from GET /api/agents/:id/reputation/history).
 *  - Stroke colour is green when the trend is upward and red when it is
 *    downward, comparing the first and last available scores.
 *  - Fewer than seven data points renders a "Not enough data" placeholder
 *    instead of a misleading chart.
 *  - Hovering a point shows the exact score and its date via a native SVG
 *    <title> tooltip, which is also what assistive technology announces.
 */

import { useMemo } from 'react'
import type { ReputationPoint } from '../../hooks/useAgentReputation'
import styles from './ReputationSparkline.module.css'

/** Minimum number of scored days required to draw the sparkline. */
export const MIN_SPARKLINE_POINTS = 7

export interface ReputationSparklineProps {
  /** Daily score series from useAgentReputation().historyPoints. */
  points?: ReputationPoint[]
  /** Accessible label identifying the agent the series belongs to. */
  agentName?: string
  /** Rendered width of the SVG viewBox (default 120). */
  width?: number
  /** Rendered height of the SVG viewBox (default 32). */
  height?: number
  className?: string
}

interface TrendSummary {
  direction: 'up' | 'down' | 'flat'
  first: number
  last: number
}

function summariseTrend(scored: number[]): TrendSummary {
  const first = scored[0]
  const last = scored[scored.length - 1]
  return {
    first,
    last,
    direction: last > first ? 'up' : last < first ? 'down' : 'flat',
  }
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function ReputationSparkline({
  points = [],
  agentName = 'Agent',
  width = 120,
  height = 32,
  className,
}: ReputationSparklineProps) {
  const scored = useMemo(
    () => points.filter((point): point is ReputationPoint & { score: number } => point.score != null),
    [points],
  )

  const trend = useMemo(
    () => summariseTrend(scored.map((point) => point.score)),
    [scored],
  )

  const path = useMemo(() => {
    if (scored.length < MIN_SPARKLINE_POINTS) return ''
    const scores = scored.map((point) => point.score)
    const min = Math.min(...scores)
    const max = Math.max(...scores)
    const span = max - min || 1
    const stepX = width / (scored.length - 1)
    const pad = 2

    return scored
      .map((point, index) => {
        const x = index * stepX
        const ratio = (point.score - min) / span
        const y = height - pad - ratio * (height - pad * 2)
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
  }, [scored, width, height])

  if (scored.length < MIN_SPARKLINE_POINTS) {
    return (
      <p
        className={`${styles.placeholder} ${className ?? ''}`.trim()}
        data-testid="reputation-sparkline-placeholder"
      >
        Not enough data
      </p>
    )
  }

  const trendClass =
    trend.direction === 'up'
      ? styles.trendUp
      : trend.direction === 'down'
        ? styles.trendDown
        : styles.trendFlat

  const ariaSummary = `${agentName} reputation moved from ${trend.first.toFixed(
    1,
  )} to ${trend.last.toFixed(1)} over the last ${scored.length} days`

  return (
    <svg
      className={`${styles.sparkline} ${trendClass} ${className ?? ''}`.trim()}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaSummary}
      data-testid="reputation-sparkline"
    >
      <title>{ariaSummary}</title>
      <path d={path} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      {scored.map((point, index) => {
        const scores = scored.map((entry) => entry.score)
        const min = Math.min(...scores)
        const max = Math.max(...scores)
        const span = max - min || 1
        const stepX = width / (scored.length - 1)
        const pad = 2
        const x = index * stepX
        const y = height - pad - ((point.score - min) / span) * (height - pad * 2)
        return (
          <circle
            key={point.date}
            cx={x}
            cy={y}
            r={index === scored.length - 1 ? 2.5 : 1.5}
            fill="currentColor"
            className={styles.point}
          >
            <title>{`${point.score.toFixed(1)} on ${formatDate(point.date)}`}</title>
          </circle>
        )
      })}
    </svg>
  )
}

export default ReputationSparkline
