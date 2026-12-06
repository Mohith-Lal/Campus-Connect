function indiaDayKey(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function createVisitorRateLimiter({
  perMinute = 5,
  perIpPerDay = 40,
  globalPerDay = 500,
  now = () => new Date(),
} = {}) {
  const minuteCounts = new Map()
  const dailyIpCounts = new Map()
  let currentDay = ''
  let globalCount = 0

  return {
    consume(ip) {
      const date = now()
      const day = indiaDayKey(date)
      if (day !== currentDay) {
        currentDay = day
        globalCount = 0
        dailyIpCounts.clear()
      }
      const timestamp = date.getTime()
      for (const [key, minute] of minuteCounts) {
        if (timestamp - minute.startedAt >= 60_000) minuteCounts.delete(key)
      }
      const dailyCount = dailyIpCounts.get(ip) || 0
      if (dailyCount >= perIpPerDay || globalCount >= globalPerDay) {
        return { allowed: false, count: globalCount }
      }
      const currentMinute = minuteCounts.get(ip)
      if (currentMinute?.count >= perMinute) return { allowed: false, count: globalCount }
      if (!currentMinute) minuteCounts.set(ip, { startedAt: timestamp, count: 0 })
      minuteCounts.get(ip).count += 1
      dailyIpCounts.set(ip, dailyCount + 1)
      globalCount += 1
      return { allowed: true, count: globalCount }
    },
    reset() {
      minuteCounts.clear()
      dailyIpCounts.clear()
      currentDay = ''
      globalCount = 0
    },
  }
}

const visitorRateLimiter = createVisitorRateLimiter()

export default visitorRateLimiter
