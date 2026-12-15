import { type FormEvent, useState } from 'react'
import { Banknote, Info, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import CategoryField from '../components/CategoryField'
import { CatalogItemImageField } from '../components/CatalogItemImageField'
import { CatalogItemGalleryField } from '../components/CatalogItemGalleryField'
import { IngredientsEditor } from '../components/IngredientsEditor'
import { foodCategories, lodgingCategories } from '../lib/catalogCategories'
import { effectivePrice } from '../lib/catalogPricing'
import { currency } from '../lib/money'
import { isHotelBusiness } from '../lib/businessType'
import type { Business, CatalogItem, CatalogItemKind, CreateCatalogItemRequest } from '../api/types'
import { REQUIRED_FIELD_MESSAGE } from './constants'

export function catalogItemToFormState(item: CatalogItem | undefined, isLodging: boolean) {
  if (!item) {
    return {
      name: '',
      category: isLodging ? 'Rooms' : '',
      price: '',
      discountPercent: '',
      description: '',
      imageUrl: null as string | null,
      imageUrls: [] as string[],
      details: '',
      ingredients: [] as NonNullable<CatalogItem['ingredients']>,
      available: true,
      itemKind: (isLodging ? 'ROOM' : 'FOOD') as CatalogItemKind,
      capacity: '2',
      amenitiesText: '',
      unitsAvailable: '1',
    }
  }
  return {
    name: item.name ?? '',
    category: item.category ?? (isLodging ? 'Rooms' : ''),
    price: item.price != null ? String(item.price) : '',
    discountPercent: item.discountPercent && item.discountPercent > 0 ? String(item.discountPercent) : '',
    description: item.description ?? '',
    imageUrl: item.imageUrl ?? null,
    imageUrls: item.imageUrls?.length ? [...item.imageUrls] : item.imageUrl ? [item.imageUrl] : [],
    details: item.details ?? '',
    ingredients: item.ingredients ? [...item.ingredients] : [],
    available: item.available !== false,
    itemKind: (item.itemKind ?? (isLodging ? 'ROOM' : 'FOOD')) as CatalogItemKind,
    capacity: String(item.capacity ?? 2),
    amenitiesText: (item.amenities ?? []).join(', '),
    unitsAvailable: String(item.unitsAvailable ?? 1),
  }
}

export function AddItemForm({
  business,
  section = 'food',
  initialItem,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onAddCategory,
  onCancel,
}: {
  business: Business
  section?: 'food' | 'lodging'
  initialItem?: CatalogItem
  onCreateItem: (data: CreateCatalogItemRequest) => Promise<void> | void
  onUpdateItem?: (itemId: string, data: Partial<CatalogItem>) => Promise<void> | void
  onDeleteItem?: (itemId: string) => Promise<void> | void
  onAddCategory: (name: string) => Promise<string[] | void>
  onCancel?: () => void
}) {
  const isHotel = isHotelBusiness(business.type)
  const isEdit = Boolean(initialItem?.id)
  const isLodging = isHotel && (
    section === 'lodging'
    || initialItem?.itemKind === 'ROOM'
    || initialItem?.itemKind === 'SUITE'
  )
  const [item, setItem] = useState(() => catalogItemToFormState(initialItem, isLodging))
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const categories = isLodging
    ? lodgingCategories(business, item.category)
    : foodCategories(business)

  async function submitItem(event) {
    event.preventDefault()

    const name = item.name.trim()
    const category = item.category.trim()
    const price = Number(item.price)
    const discountPercent = Math.max(0, Math.min(100, Math.round(Number(item.discountPercent) || 0)))
    const capacity = Math.max(0, Math.round(Number(item.capacity) || 0))
    const unitsAvailable = Math.max(0, Math.round(Number(item.unitsAvailable) || 0))

    setSubmitted(true)

    if (!name || !category || !Number.isFinite(price) || price <= 0) return
    if (isLodging && (capacity < 1 || unitsAvailable < 1)) return

    setSaving(true)
    try {
      const amenities = item.amenitiesText
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
      const gallery = isLodging
        ? item.imageUrls
        : item.imageUrl
          ? [item.imageUrl]
          : []
      const payload = {
        name,
        category,
        price,
        description: item.description.trim() || (isLodging ? 'Comfortable stay.' : 'No description added yet.'),
        imageUrl: gallery[0] ?? item.imageUrl,
        imageUrls: gallery,
        details: item.details.trim(),
        ingredients: isLodging ? [] : item.ingredients,
        available: item.available,
        discountPercent,
        itemKind: isLodging ? item.itemKind : 'FOOD' as CatalogItemKind,
        capacity: isLodging ? capacity : 0,
        amenities: isLodging ? amenities : [],
        unitsAvailable: isLodging ? unitsAvailable : 0,
      }
      if (isEdit && initialItem?.id && onUpdateItem) {
        await onUpdateItem(initialItem.id, payload)
      } else {
        await onCreateItem(payload)
        setItem(catalogItemToFormState(undefined, isLodging))
        setSubmitted(false)
      }
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!initialItem?.id || !onDeleteItem) return
    setSaving(true)
    try {
      await onDeleteItem(initialItem.id)
    } finally {
      setSaving(false)
    }
  }

  const isItemNameMissing = submitted && !item.name.trim()
  const isCategoryMissing = submitted && !item.category.trim()
  const price = Number(item.price)
  const isPriceMissing = submitted && (!Number.isFinite(price) || price <= 0)
  const capacity = Number(item.capacity)
  const unitsAvailable = Number(item.unitsAvailable)
  const isCapacityMissing = isLodging && submitted && (!Number.isFinite(capacity) || capacity < 1)
  const isUnitsMissing = isLodging && submitted && (!Number.isFinite(unitsAvailable) || unitsAvailable < 1)
  const discountPercent = Math.max(0, Math.min(100, Math.round(Number(item.discountPercent) || 0)))
  const salePrice = Number.isFinite(price) && price > 0 ? effectivePrice(price, discountPercent) : null
  const formId = isEdit ? 'edit-item' : 'add-item'

  return (
    <form className="add-item-form" noValidate onSubmit={submitItem}>
      <aside className="add-item-media" aria-label={isLodging ? 'Room photos' : 'Item photo'}>
        {isLodging ? (
          <CatalogItemGalleryField
            imageUrls={item.imageUrls}
            name={item.name}
            disabled={saving}
            onChange={(imageUrls) => setItem({ ...item, imageUrls, imageUrl: imageUrls[0] ?? null })}
          />
        ) : (
          <CatalogItemImageField
            layout="side"
            imageUrl={item.imageUrl}
            category={item.category}
            name={item.name}
            disabled={saving}
            onChange={(imageUrl) => setItem({ ...item, imageUrl })}
          />
        )}
      </aside>

      <div className="add-item-fields">
        <section className="add-item-card" aria-labelledby={`${formId}-general-heading`}>
          <header className="add-item-card-head">
            <Info className="add-item-card-icon" aria-hidden="true" />
            <h3 id={`${formId}-general-heading`}>{isLodging ? 'Room / Suite' : 'General Information'}</h3>
          </header>

          {isLodging ? (
            <div className="grid gap-1.5">
              <Label htmlFor={`${formId}-kind`}>Type</Label>
              <Select
                value={item.itemKind}
                onValueChange={(value) =>
                  setItem({
                    ...item,
                    itemKind: value as CatalogItemKind,
                    category: value === 'SUITE' ? 'Suites' : 'Rooms',
                  })
                }
              >
                <SelectTrigger id={`${formId}-kind`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ROOM">Room</SelectItem>
                  <SelectItem value="SUITE">Suite</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="add-item-row">
            <div className="grid gap-1.5">
              <Label htmlFor={`${formId}-name`}>{isLodging ? 'Name' : 'Item name'}</Label>
              <Input
                id={`${formId}-name`}
                type="text"
                required
                aria-invalid={isItemNameMissing}
                className={isItemNameMissing ? 'border-destructive' : undefined}
                value={item.name}
                onChange={(event) => setItem({ ...item, name: event.target.value })}
                placeholder={isLodging ? 'Deluxe King Suite' : 'Big Burger Combo'}
              />
              {isItemNameMissing && <span className="text-xs text-destructive">{REQUIRED_FIELD_MESSAGE}</span>}
            </div>

            <div className="grid gap-1.5">
              <CategoryField
                id={`${formId}-category`}
                categories={categories}
                value={item.category}
                onChange={(category) => setItem({ ...item, category })}
                onAddCategory={onAddCategory}
                error={isCategoryMissing}
                disabled={saving}
              />
              {isCategoryMissing && <span className="text-xs text-destructive">{REQUIRED_FIELD_MESSAGE}</span>}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${formId}-description`}>Short description</Label>
            <Textarea
              id={`${formId}-description`}
              className=""
              rows={3}
              value={item.description}
              onChange={(event) => setItem({ ...item, description: event.target.value })}
              placeholder={isLodging ? 'City view, king bed, ensuite bathroom' : 'Shown on the card — e.g. Burger + fries + soda'}
            />
          </div>
        </section>

        <section className="add-item-card" aria-labelledby={`${formId}-pricing-heading`}>
          <header className="add-item-card-head">
            <Banknote className="add-item-card-icon" aria-hidden="true" />
            <h3 id={`${formId}-pricing-heading`}>{isLodging ? 'Nightly rate & stay details' : 'Pricing & Details'}</h3>
          </header>

          <div className="add-item-row">
            <div className="grid gap-1.5">
              <Label htmlFor={`${formId}-price`}>{isLodging ? 'Price per night (UGX)' : 'Price (UGX)'}</Label>
              <Input
                id={`${formId}-price`}
                required
                aria-invalid={isPriceMissing}
                className={isPriceMissing ? 'border-destructive' : undefined}
                min="1"
                type="number"
                value={item.price}
                onChange={(event) => setItem({ ...item, price: event.target.value })}
                placeholder={isLodging ? '250000' : '18000'}
              />
              {isPriceMissing && <span className="text-xs text-destructive">{REQUIRED_FIELD_MESSAGE}</span>}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${formId}-discount`}>Discount (%)</Label>
              <Input
                id={`${formId}-discount`}
                min="0"
                max="100"
                type="number"
                value={item.discountPercent}
                onChange={(event) => setItem({ ...item, discountPercent: event.target.value })}
                placeholder="Optional"
              />
              {discountPercent > 0 && salePrice != null ? (
                <p className="text-xs text-muted-foreground">
                  Now <strong className="text-foreground">{currency(salePrice)}</strong>
                  {' '}
                  <span className="line-through">{currency(price)}</span>
                  {isLodging ? ' / night' : ''}
                </p>
              ) : null}
            </div>
          </div>

          {isLodging ? (
            <>
              <div className="add-item-row">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${formId}-capacity`}>Max guests</Label>
                  <Input
                    id={`${formId}-capacity`}
                    type="number"
                    min="1"
                    aria-invalid={isCapacityMissing}
                    className={isCapacityMissing ? 'border-destructive' : undefined}
                    value={item.capacity}
                    onChange={(event) => setItem({ ...item, capacity: event.target.value })}
                  />
                  {isCapacityMissing && <span className="text-xs text-destructive">{REQUIRED_FIELD_MESSAGE}</span>}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${formId}-units`}>Units available</Label>
                  <Input
                    id={`${formId}-units`}
                    type="number"
                    min="1"
                    aria-invalid={isUnitsMissing}
                    className={isUnitsMissing ? 'border-destructive' : undefined}
                    value={item.unitsAvailable}
                    onChange={(event) => setItem({ ...item, unitsAvailable: event.target.value })}
                  />
                  {isUnitsMissing && <span className="text-xs text-destructive">{REQUIRED_FIELD_MESSAGE}</span>}
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${formId}-amenities`}>Amenities (comma-separated)</Label>
                <Input
                  id={`${formId}-amenities`}
                  value={item.amenitiesText}
                  onChange={(event) => setItem({ ...item, amenitiesText: event.target.value })}
                  placeholder="Wi‑Fi, AC, Mini bar, Balcony"
                />
              </div>
            </>
          ) : null}

          <div className="grid gap-1.5">
            <Label htmlFor={`${formId}-details`}>{isLodging ? 'Full details' : 'Combo details'}</Label>
            <Textarea
              id={`${formId}-details`}
              className=""
              rows={4}
              value={item.details}
              onChange={(event) => setItem({ ...item, details: event.target.value })}
              placeholder={isLodging ? 'Room size, bed type, view, house rules…' : 'Full details customers see when they expand the item…'}
            />
          </div>
        </section>

        <section className="add-item-card">
          {!isLodging ? (
            <IngredientsEditor
              value={item.ingredients}
              disabled={saving}
              onChange={(ingredients) => setItem({ ...item, ingredients })}
            />
          ) : null}

          <div className="flex items-center gap-2">
            <input
              id={`${formId}-available`}
              checked={item.available}
              type="checkbox"
              className="size-4 rounded border-border accent-primary"
              onChange={(event) => setItem({ ...item, available: event.target.checked })}
            />
            <Label htmlFor={`${formId}-available`} className="cursor-pointer font-normal">
              Available to customers
            </Label>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {onCancel ? (
              <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
                Cancel
              </Button>
            ) : null}
            <Button className="min-w-36" type="submit" disabled={saving}>
              {saving
                ? 'Saving…'
                : isEdit
                  ? 'Save changes'
                  : isLodging
                    ? 'Add room / suite'
                    : 'Add item'}
            </Button>
            {isEdit && onDeleteItem ? (
              <Button
                type="button"
                variant="destructive"
                size="icon"
                disabled={saving}
                title="Delete item"
                onClick={() => void handleDelete()}
              >
                <Trash2 className="size-4" />
              </Button>
            ) : null}
          </div>
        </section>
      </div>
    </form>
  )
}
