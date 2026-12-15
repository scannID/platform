import { useMemo, useState } from 'react'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import AddCategoryPopover from './AddCategoryPopover'

const NEW_CATEGORY = '__new__'

export default function CategoryField({
  id = 'item-category',
  categories,
  value,
  onChange,
  onAddCategory,
  error,
  disabled,
}: {
  id?: string
  categories: string[]
  value: string
  onChange: (value: string) => void
  onAddCategory?: (name: string) => Promise<string[] | void>
  error?: boolean
  disabled?: boolean
}) {
  const [showAddPopover, setShowAddPopover] = useState(false)
  /** Keep newly created names in the select even before parent business refresh lands. */
  const [localExtra, setLocalExtra] = useState<string[]>([])

  const options = useMemo(() => {
    const merged = [...categories, ...localExtra, value].filter(Boolean)
    return [...new Set(merged)]
  }, [categories, localExtra, value])

  async function saveCategory(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    if (onAddCategory) {
      const list = await onAddCategory(trimmed)
      if (Array.isArray(list) && list.length) {
        setLocalExtra((prev) => [...new Set([...prev, ...list, trimmed])])
      } else {
        setLocalExtra((prev) => [...new Set([...prev, trimmed])])
      }
    } else {
      setLocalExtra((prev) => [...new Set([...prev, trimmed])])
    }
    onChange(trimmed)
  }

  const fieldRow = (
    <div className="flex gap-2">
      <Select
        value={value && options.includes(value) ? value : undefined}
        onValueChange={(next) => {
          if (next === NEW_CATEGORY) {
            // Defer so the select can close before the popover opens.
            window.setTimeout(() => setShowAddPopover(true), 0)
            return
          }
          onChange(next)
        }}
        disabled={disabled}
      >
        <SelectTrigger id={id} className={`flex-1 ${error ? 'border-destructive' : ''}`} aria-invalid={error}>
          <SelectValue placeholder="Choose a category" />
        </SelectTrigger>
        <SelectContent className="z-[90]">
          {options.map((category) => (
            <SelectItem key={category} value={category}>
              {category}
            </SelectItem>
          ))}
          <SelectItem value={NEW_CATEGORY}>+ Add custom category…</SelectItem>
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        title="Add custom category"
        disabled={disabled}
        onClick={() => setShowAddPopover(true)}
      >
        +
      </Button>
    </div>
  )

  return (
    <AddCategoryPopover
      open={showAddPopover}
      onOpenChange={setShowAddPopover}
      onSave={saveCategory}
      anchor={
        <div className="grid gap-2">
          <Label htmlFor={id}>Category</Label>
          {fieldRow}
        </div>
      }
    />
  )
}
