import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type ColumnAlign = 'text' | 'numeric'

export interface EvidenceColumn {
  key: string
  label: string
  align?: ColumnAlign
}

export interface EvidenceTableProps {
  /** What this shows, and where the numbers came from. Required, not optional. */
  caption: string
  columns: EvidenceColumn[]
  rows: Array<Record<string, ReactNode>>
  /** Evidence width by default. A table is not an aside. */
  width?: 'evidence' | 'reading'
  className?: string
}

const alignClass: Record<ColumnAlign, string> = {
  text: 'text-left',
  numeric: 'text-right tabular-nums font-mono',
}

/**
 * A semantic table where the alignment defect cannot be expressed.
 *
 * `align` is declared once per column and applied to the <th> and to every <td>
 * in that column from the same value, so a header cannot disagree with its own
 * numbers. That disagreement is the most-cited table defect in published
 * guidance on this, and there is no way to write it here.
 *
 * Also owned here, so no page restates any of it: full evidence width rather
 * than the prose measure, scope on every header, the first column as a row
 * header, tabular right-aligned numerals, baseline alignment so a wrapped label
 * does not push its row's numbers down, and overflow handled by scrolling rather
 * than by compressing columns until every header wraps to three lines.
 */
export function EvidenceTable({
  caption,
  columns,
  rows,
  width = 'evidence',
  className,
}: EvidenceTableProps) {
  const [rowHeader, ...dataColumns] = columns

  return (
    <figure className={cn('w-full', width === 'reading' && 'max-w-reading', className)}>
      <div className="w-full overflow-x-auto">
        <table className="w-full border-collapse text-body">
          <caption className="text-caption text-ink-muted mb-within text-left">
            {caption}
          </caption>
          <thead>
            <tr className="border-border-strong border-b">
              <th
                scope="col"
                className={cn(
                  'text-caption text-ink-muted pb-within pr-between align-baseline font-medium',
                  alignClass[rowHeader.align ?? 'text'],
                )}
              >
                {rowHeader.label}
              </th>
              {dataColumns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    'text-caption text-ink-muted pb-within pl-between align-baseline font-medium',
                    alignClass[column.align ?? 'text'],
                  )}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-border-subtle border-b last:border-b-0">
                <th
                  scope="row"
                  className={cn(
                    'text-ink-primary py-within pr-between align-baseline font-medium',
                    alignClass[rowHeader.align ?? 'text'],
                  )}
                >
                  {row[rowHeader.key]}
                </th>
                {dataColumns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'text-ink-body py-within pl-between align-baseline',
                      alignClass[column.align ?? 'text'],
                    )}
                  >
                    {row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}
