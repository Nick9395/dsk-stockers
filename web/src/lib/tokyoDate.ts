const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"]

export function todayInTokyo() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

export function formatDisplayDate(iso: string) {
  const [yearText, monthText, dayText] = iso.split("-")
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()]
  return `${year}/${month}/${day}(${weekday})`
}

export function eraName(year: number, monthIndex: number) {
  const first = new Date(year, monthIndex, 1)
  if (first >= new Date(2019, 4, 1)) return `令和${year - 2018}年`
  if (first >= new Date(1989, 0, 8)) return `平成${year - 1988}年`
  return null
}
