const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"]

export const CONTRIBUTION_WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"]

export type ContributionCell = {
  iso: string
  count: number
} | null

export function formatDashboardDate(iso: string) {
  const [yearText, monthText, dayText] = iso.split("-")
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()]
  return `${year}/${month}/${day}(${weekday})`
}

// 0件は塗らない。1件から9件は1段ずつ、10件以上は一番濃い。
export function contributionLevel(count: number) {
  if (count <= 0) return 0
  if (count >= 10) return 10
  return count
}

export function contributionWeeks(year: number, counts: Record<string, number>) {
  const startOffset = (new Date(year, 0, 1).getDay() + 6) % 7
  const cursor = new Date(year, 0, 1 - startOffset)
  const endOffset = (new Date(year, 11, 31).getDay() + 6) % 7
  const last = new Date(year, 11, 31 + (6 - endOffset))
  const weeks: ContributionCell[][] = []

  while (cursor <= last) {
    const week: ContributionCell[] = []
    for (let index = 0; index < 7; index += 1) {
      const inYear = cursor.getFullYear() === year
      if (inYear) {
        const iso = isoDate(cursor)
        week.push({ iso, count: counts[iso] ?? 0 })
      } else {
        week.push(null)
      }
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  }
  return weeks
}

export function weekMonthLabel(week: ContributionCell[]) {
  const first = week.find((cell) => cell?.iso.endsWith("-01"))
  if (!first) return ""
  return `${Number(first.iso.slice(5, 7))}月`
}

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}
