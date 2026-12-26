import { X } from 'lucide-react'
import { CANONICAL_CAPABILITIES } from '../../utils/agentRegistry'
import styles from './CapabilityTagFilter.module.css'

export interface CapabilityTagFilterProps {
  /** Currently active capability tags. */
  selectedCapabilities: string[]
  /** Extra capabilities discovered from loaded agents beyond the canonical taxonomy. */
  availableCapabilities?: string[]
  /** Total count of active filters across the page (enables Clear filters). */
  activeFilterCount?: number
  /** Toggle a single capability tag on or off. */
  onToggleCapability: (capability: string) => void
  /** Clear all active filters. */
  onClearFilters: () => void
}

export function CapabilityTagFilter({
  selectedCapabilities,
  availableCapabilities = [],
  activeFilterCount = selectedCapabilities.length,
  onToggleCapability,
  onClearFilters,
}: CapabilityTagFilterProps) {
  const tags = Array.from(
    new Set<string>([...CANONICAL_CAPABILITIES, ...availableCapabilities, ...selectedCapabilities])
  )

  const showClear = selectedCapabilities.length > 0 || activeFilterCount > 0

  return (
    <div
      className={styles.wrapper}
      data-testid="capability-tag-filter"
      role="region"
      aria-label="Filter agents by capability tags"
    >
      <div className={styles.tagList} role="group" aria-label="Capability tags">
        {tags.map((capability) => {
          const selected = selectedCapabilities.includes(capability)
          return (
            <button
              key={capability}
              type="button"
              className={`${styles.tag} ${selected ? styles.tagActive : ''}`}
              aria-pressed={selected}
              onClick={() => onToggleCapability(capability)}
              onKeyDown={(event) => {
                if (selected && (event.key === 'Delete' || event.key === 'Backspace')) {
                  event.preventDefault()
                  onToggleCapability(capability)
                }
              }}
              data-testid={`capability-tag-${capability}`}
            >
              <span>{capability}</span>
            </button>
          )
        })}
      </div>

      {showClear && (
        <button
          type="button"
          className={styles.clearBtn}
          onClick={onClearFilters}
          data-testid="clear-capability-filters-btn"
        >
          <X size={14} aria-hidden="true" />
          Clear filters
        </button>
      )}
    </div>
  )
}

export default CapabilityTagFilter
