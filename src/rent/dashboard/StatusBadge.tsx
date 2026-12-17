const STATUS_STYLES: Record<string, { bg: string; color: string; label: string; blinkClass?: string }> = {
  PAID: { bg: 'color-mix(in srgb, #059669 18%, transparent)', color: '#059669', label: 'Paid' },
  UNPAID: { bg: 'color-mix(in srgb, #ea580c 18%, transparent)', color: '#ea580c', label: 'Due', blinkClass: 'due-unit-blink' },
  PARTIAL: { bg: 'color-mix(in srgb, #d97706 18%, transparent)', color: '#d97706', label: 'Partial', blinkClass: 'partial-unit-blink' },
  OVERDUE: { bg: 'color-mix(in srgb, #dc2626 16%, transparent)', color: '#dc2626', label: 'Late', blinkClass: 'late-unit-blink' },
  WAIVED: { bg: 'color-mix(in srgb, var(--muted-foreground) 14%, transparent)', color: 'var(--muted-foreground)', label: 'Waived' },
}

export function StatusBadge({ status, isVacant }: { status: string; isVacant?: boolean }) {
  const s = STATUS_STYLES[status] ?? {
    bg: 'color-mix(in srgb, var(--muted-foreground) 14%, transparent)',
    color: 'var(--muted-foreground)',
    label: status,
  }

  const finalStyle = isVacant
    ? { bg: 'rgb(254, 226, 226)', color: 'rgb(239, 68, 68)', label: 'Vacant', blinkClass: undefined as string | undefined }
    : s

  return (
    <span
      className={finalStyle.blinkClass}
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 700,
        background: finalStyle.bg,
        color: finalStyle.color,
        border: isVacant
          ? '1px solid rgb(239, 68, 68)'
          : finalStyle.blinkClass === 'due-unit-blink'
            ? '1px solid #ea580c'
            : finalStyle.blinkClass === 'late-unit-blink'
              ? '1px solid #dc2626'
              : finalStyle.blinkClass === 'partial-unit-blink'
                ? '1px solid #d97706'
                : 'none',
      }}
    >
      {finalStyle.label}
    </span>
  )
}
