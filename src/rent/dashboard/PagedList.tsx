import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination, type UsePaginationOptions } from '../../hooks/usePagination'

/** Client-side list paging that matches admin-console PaginationBar usage. */
export function PagedList<T>({
  items,
  initialPageSize = 10,
  resetKey,
  pageSizeOptions,
  children,
}: {
  items: T[]
  initialPageSize?: number
  resetKey?: UsePaginationOptions['resetKey']
  pageSizeOptions?: UsePaginationOptions['pageSizeOptions']
  children: (pageItems: T[], pagination: ReturnType<typeof usePagination<T>>) => ReactNode
}) {
  const pagination = usePagination(items, { initialPageSize, resetKey, pageSizeOptions })
  return <>{children(pagination.pageItems, pagination)}</>
}

export function PagedListBar<T>({
  pagination,
}: {
  pagination: ReturnType<typeof usePagination<T>>
}) {
  return <PaginationBar pagination={pagination} hideWhenEmpty={false} />
}

function MatrixPagerToggle({
  open,
  onToggle,
}: {
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={open ? 'Collapse pagination and show all units' : 'Expand pagination'}
      title={open ? 'Show all units' : 'Show pagination'}
      onClick={onToggle}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: '50%',
        border: '1px solid var(--border)',
        background: 'var(--card)',
        color: 'var(--foreground)',
        cursor: 'pointer',
        flexShrink: 0,
        padding: 0,
      }}
    >
      <ChevronDown
        size={15}
        style={{
          transform: open ? 'rotate(180deg)' : 'none',
          transition: 'transform 160ms ease',
        }}
      />
    </button>
  )
}

/**
 * Matrix paging that stays collapsed by default so each property can show
 * every unit. The circular arrow expands the usual page size / pager.
 */
export function CollapsiblePagedList<T>({
  items,
  initialPageSize = 10,
  resetKey,
  header,
  children,
}: {
  items: T[]
  initialPageSize?: number
  resetKey?: UsePaginationOptions['resetKey']
  header?: ReactNode
  children: (visibleItems: T[]) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const toggle = <MatrixPagerToggle open={open} onToggle={() => setOpen((prev) => !prev)} />

  const heading = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: header ? 8 : 10 }}>
      <div style={{ flex: 1, minWidth: 0 }}>{header}</div>
      {toggle}
    </div>
  )

  if (!open) {
    return (
      <>
        {heading}
        {children(items)}
      </>
    )
  }

  return (
    <PagedList items={items} initialPageSize={initialPageSize} resetKey={resetKey}>
      {(pageItems, pagination) => (
        <>
          {heading}
          {children(pageItems)}
          <PagedListBar pagination={pagination} />
        </>
      )}
    </PagedList>
  )
}
