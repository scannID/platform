/** Per-business seen announcement ids (device-local badge state). */

const STORAGE_KEY = 'scanny-announcements-seen'

type SeenMap = Record<string, string[]>

function readMap(): SeenMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as SeenMap
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeMap(map: SeenMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore quota / private mode
  }
}

function readSeenIds(businessId: string): Set<string> {
  const list = readMap()[businessId]
  return new Set(Array.isArray(list) ? list : [])
}

/** Unopened announcements for this business on this device (badge count). */
export function getUnreadAnnouncementCount(
  businessId: string,
  announcements: { id: string }[],
): number {
  const seen = readSeenIds(businessId)
  return announcements.filter((a) => !seen.has(a.id)).length
}

/**
 * Mark announcements as opened so the badge collapses.
 * Returns the remaining unread count for the given list (normally 0).
 */
export function markAnnouncementsSeen(
  businessId: string,
  announcements: { id: string }[],
): number {
  const map = readMap()
  const seen = readSeenIds(businessId)
  const currentIds = announcements.map((a) => a.id)
  for (const id of currentIds) seen.add(id)
  // Drop ids for announcements that are no longer active.
  const current = new Set(currentIds)
  for (const id of [...seen]) {
    if (!current.has(id)) seen.delete(id)
  }
  map[businessId] = [...seen]
  writeMap(map)
  return getUnreadAnnouncementCount(businessId, announcements)
}
