import type { ReactNode } from 'react'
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
