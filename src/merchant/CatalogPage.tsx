import { type ReactElement, useEffect, useMemo, useState } from 'react'
import { BedDouble, Pencil, Plus, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { PaginationBar } from '../components/PaginationBar'
import { BookedRoomsTab } from '../components/BookedRoomsTab'
import CategoryManager from '../components/CategoryManager'
import { useServerPagination } from '../hooks/useServerPagination'
import { foodCategories, lodgingCategories } from '../lib/catalogCategories'
import { getCategoryImage } from '../lib/categoryImages'
import { discountPercentOf, effectivePrice } from '../lib/catalogPricing'
import { currency } from '../lib/money'
import { isHotelBusiness } from '../lib/businessType'
import { scannyApi } from '../api/services'
import type { Business, CatalogItem, CreateCatalogItemRequest, Order } from '../api/types'
import { AddItemForm } from './AddItemForm'
import { Sparkline } from './Sparkline'

export function CatalogPage({
  business,
  onAddItem,
  onEditItem,
  onAddCategory,
  Sparkline,
  initialSection,
  hideSectionTabs,
}: {
  business: Business
  onAddItem: (section: 'food' | 'lodging') => void
  onEditItem: (item: CatalogItem) => void
  onAddCategory?: (name: string) => Promise<string[] | void>
  Sparkline: (props: { data: number[]; color?: string }) => ReactElement | null
  initialSection?: 'food' | 'lodging' | 'booked-rooms'
  /** When true, hide the Food / Rooms / Booked-rooms toggle buttons (sidebar handles it). */
  hideSectionTabs?: boolean
}) {
  const isHotel = isHotelBusiness(business.type)
  const [catalogSection, setCatalogSection] = useState<'food' | 'lodging' | 'booked-rooms'>(
    initialSection ?? 'food'
  )
  const categories = useMemo(() => {
    if (isHotel && catalogSection === 'lodging') {
      return lodgingCategories(business)
    }
    return foodCategories(business)
  }, [business, isHotel, catalogSection])

  const [search, setSearch] = useState('')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [pageItems, setPageItems] = useState<CatalogItem[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState<string | null>(null)

  const filterResetKey = `${search}|${filterCategory}|${filterStatus}|${catalogSection}`
  const pagination = useServerPagination({
    totalItems,
    initialPageSize: 10,
    resetKey: filterResetKey,
  })

  useEffect(() => {
    if (!business.id) return
    if (catalogSection === 'booked-rooms') return  // handled by BookedRoomsTab itself
    let cancelled = false
    async function loadPage() {
      setListLoading(true)
      setListError(null)
      try {
        const available =
          filterStatus === 'available' ? true : filterStatus === 'hidden' ? false : undefined
        const result = await scannyApi.catalog.listPaged(business.id, {
          page: pagination.page,
          size: pagination.pageSize,
          search: search.trim() || undefined,
          category: filterCategory === 'all' ? undefined : filterCategory,
          available,
          lodging: isHotel ? catalogSection === 'lodging' : undefined,
        })
        if (cancelled) return
        setPageItems(result.items)
        setTotalItems(result.pagination.totalItems)
      } catch (err) {
        if (cancelled) return
        setListError(err instanceof Error ? err.message : 'Failed to load catalog')
        setPageItems([])
        setTotalItems(0)
      } finally {
        if (!cancelled) setListLoading(false)
      }
    }
    void loadPage()
    return () => {
      cancelled = true
    }
  }, [
    business.id,
    pagination.page,
    pagination.pageSize,
    search,
    filterCategory,
    filterStatus,
    business.items.length,
    catalogSection,
    isHotel,
  ])

  function resetFilters() {
    setSearch('')
    setFilterCategory('all')
    setFilterStatus('all')
  }

  const isFiltered = search || filterCategory !== 'all' || filterStatus !== 'all'

  const sectionItems = (business.items ?? []).filter((item) => {
    const lodging = item.itemKind === 'ROOM' || item.itemKind === 'SUITE'
    if (isHotel && catalogSection === 'lodging') {
      // Sellable rooms only — booked/occupied live under Orders → Booked rooms.
      return lodging && (item.roomStatus == null || item.roomStatus === 'VACANT')
    }
    return !lodging
  })

  return (
    <section className="catalog-page">
      {isHotel && !hideSectionTabs ? (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={catalogSection === 'food' ? 'default' : 'outline'}
            onClick={() => { setCatalogSection('food'); resetFilters() }}
          >
            Food menu
          </Button>
          <Button
            type="button"
            size="sm"
            variant={catalogSection === 'lodging' ? 'default' : 'outline'}
            onClick={() => { setCatalogSection('lodging'); resetFilters() }}
          >
            Rooms &amp; suites
          </Button>
          <Button
            type="button"
            size="sm"
            variant={catalogSection === 'booked-rooms' ? 'default' : 'outline'}
            onClick={() => { setCatalogSection('booked-rooms'); resetFilters() }}
          >
            <BedDouble size={14} className="mr-1.5" />
            Booked rooms
          </Button>
        </div>
      ) : null}

      {/* Booked Rooms management view — hotel only */}
      {isHotel && catalogSection === 'booked-rooms' ? (
        <BookedRoomsTab businessId={business.id} />
      ) : (
        <>
      <section className="metric-grid" aria-label="Catalog summary">
        <div>
          <span>Total items</span>
          <strong>{sectionItems.length}</strong>
          <Sparkline data={Array.from({ length: 7 }, () => sectionItems.length)} color="#3b82f6" />
        </div>
        <div>
          <span>Available</span>
          <strong>{sectionItems.filter(i => i.available).length}</strong>
          <Sparkline data={Array.from({ length: 7 }, () => sectionItems.filter(i => i.available).length)} color="#10b981" />
        </div>
        <div>
          <span>Hidden</span>
          <strong>{sectionItems.filter(i => !i.available).length}</strong>
          <Sparkline data={Array.from({ length: 7 }, () => sectionItems.filter(i => !i.available).length)} color="#f59e0b" />
        </div>
        <div>
          <span>Categories</span>
          <strong>{categories.length}</strong>
          <Sparkline data={Array.from({ length: 7 }, () => categories.length)} color="#0ea5e9" />
        </div>
      </section>

      {onAddCategory && catalogSection !== 'booked-rooms' ? (
        <div className="mb-4">
          <CategoryManager
            categories={categories}
            onAddCategory={async (name) => {
              await onAddCategory(name)
            }}
          />
        </div>
      ) : null}

        {/* Catalog grid */}
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                placeholder={catalogSection === 'lodging' ? 'Search rooms…' : 'Search items…'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-8 text-sm"
                aria-label="Search catalog items"
              />
            </div>
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger className="h-8 w-[150px] text-sm" aria-label="Filter by category">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent className="">
                <SelectItem className="" value="all">All categories</SelectItem>
                {categories.map((cat) => <SelectItem className="" key={cat} value={cat}>{cat}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="h-8 w-[130px] text-sm" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent className="">
                <SelectItem className="" value="all">All statuses</SelectItem>
                <SelectItem className="" value="available">Available</SelectItem>
                <SelectItem className="" value="hidden">Hidden</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground ml-auto">
              {totalItems} of {sectionItems.length} items
            </span>
            {isFiltered && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="h-8 text-xs">
                Clear filters
              </Button>
            )}
            <Button size="sm" className="h-8" onClick={() => onAddItem(catalogSection === 'lodging' ? 'lodging' : 'food')}>
              <Plus className="size-3.5" />
              {catalogSection === 'lodging' ? 'Add room / suite' : 'Add item'}
            </Button>
          </div>

          <div className="p-4">
            {listLoading ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Loading catalog…</p>
            ) : listError ? (
              <p className="py-10 text-center text-sm text-destructive">{listError}</p>
            ) : pageItems.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No items match your search.{' '}
                <button type="button" className="text-primary underline" onClick={resetFilters}>Clear filters</button>
              </p>
            ) : (
              <div className="catalog-item-grid">
                {pageItems.map((entry) => {
                  const thumb = entry.imageUrl || entry.imageUrls?.[0] || getCategoryImage(entry.category)
                  const ingredientCount = entry.ingredients?.length ?? 0
                  const galleryCount = entry.imageUrls?.length ?? (entry.imageUrl ? 1 : 0)
                  const off = discountPercentOf(entry)
                  const sale = effectivePrice(entry)
                  const lodging = entry.itemKind === 'ROOM' || entry.itemKind === 'SUITE'
                  return (
                    <article key={entry.id} className="catalog-item-card">
                      <button type="button" className="catalog-item-card-media" onClick={() => onEditItem(entry)}>
                        <img src={thumb} alt="" />
                        {!entry.available ? <span className="catalog-item-card-ribbon">Hidden</span> : null}
                        {entry.available && off > 0 ? (
                          <span className="catalog-item-card-ribbon catalog-item-card-ribbon-offer">{off}% OFF</span>
                        ) : null}
                      </button>
                      <div className="catalog-item-card-body">
                        <div className="catalog-item-card-top">
                          <h3>{entry.name}</h3>
                          <Badge variant="secondary" className="shrink-0">
                            {lodging ? entry.itemKind : entry.category}
                          </Badge>
                        </div>
                        {entry.description ? <p className="catalog-item-card-desc">{entry.description}</p> : null}
                        <div className="catalog-item-card-meta">
                          {off > 0 ? (
                            <strong>
                              {currency(sale)}{lodging ? ' / night' : ''}{' '}
                              <span className="text-xs font-normal text-muted-foreground line-through">
                                {currency(entry.price)}
                              </span>
                            </strong>
                          ) : (
                            <strong>{currency(entry.price)}{lodging ? ' / night' : ''}</strong>
                          )}
                          {lodging ? (
                            <span className="text-xs text-muted-foreground">
                              {entry.capacity ?? 0} guests · {entry.unitsAvailable ?? 1} unit{(entry.unitsAvailable ?? 1) === 1 ? '' : 's'} · {galleryCount} photo{galleryCount === 1 ? '' : 's'}
                            </span>
                          ) : ingredientCount > 0 ? (
                            <span className="text-xs text-muted-foreground">{ingredientCount} ingredients</span>
                          ) : null}
                        </div>
                        <div className="catalog-item-card-actions">
                          <Badge
                            variant="secondary"
                            className={entry.available
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-muted text-muted-foreground'}
                          >
                            {lodging
                              ? (entry.roomStatus && entry.roomStatus !== 'VACANT'
                                  ? entry.roomStatus.replace(/_/g, ' ')
                                  : 'Vacant')
                              : entry.available ? 'Available' : 'Hidden'}
                          </Badge>
                          <Button variant="outline" size="sm" className="h-7 text-xs ml-auto" onClick={() => onEditItem(entry)}>
                            <Pencil className="size-3" />
                            Edit
                          </Button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>

          <PaginationBar pagination={pagination} hideWhenEmpty={false} />
        </div>
        </>
      )}
      </section>
    )
}

