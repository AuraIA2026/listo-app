// ── Utilidades para el Ciclo de Tiempo Trabajando, Días y Conteo Regresivo de Disponibilidad ──

export const WORK_DURATION_PRESETS = [
  { minutes: 30,   es: '30 min',  en: '30 min' },
  { minutes: 60,   es: '1 hora',  en: '1 hour' },
  { minutes: 120,  es: '2 horas', en: '2 hours' },
  { minutes: 240,  es: '4 horas', en: '4 hours' },
  { minutes: 480,  es: '8 horas', en: '8 hours' },
  { minutes: 1440, es: '1 día',   en: '1 day' },
  { minutes: 2880, es: '2 días',  en: '2 days' },
  { minutes: 4320, es: '3 días',  en: '3 days' },
]

export function formatWorkDurationLabel(totalMinutes, lang = 'es') {
  const mins = Math.max(5, Math.round(Number(totalMinutes) || 0))
  const d = Math.floor(mins / 1440)
  const remAfterDays = mins % 1440
  const h = Math.floor(remAfterDays / 60)
  const m = remAfterDays % 60

  if (d > 0) {
    const dayWord = lang === 'es' ? (d === 1 ? 'día' : 'días') : (d === 1 ? 'day' : 'days')
    if (h === 0 && m === 0) return `${d} ${dayWord}`
    if (m === 0) return `${d} ${dayWord} ${h}h`
    return `${d} ${dayWord} ${h}h ${m}m`
  }

  if (h === 0) {
    return `${m} min`
  }
  if (m === 0) {
    if (lang === 'es') return h === 1 ? '1 hora' : `${h} horas`
    return h === 1 ? '1 hour' : `${h} hours`
  }
  return `${h}h ${m}m`
}

export function formatElapsedClock(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`
}

export function resolveStartMs(startedAt, startedAtMs = null) {
  if (typeof startedAtMs === 'number' && Number.isFinite(startedAtMs) && startedAtMs > 0) {
    return startedAtMs
  }
  if (startedAt?.seconds) return startedAt.seconds * 1000
  if (typeof startedAt?.toMillis === 'function') return startedAt.toMillis()
  if (typeof startedAt === 'number' && Number.isFinite(startedAt) && startedAt > 0) return startedAt
  if (startedAt) {
    const parsed = new Date(startedAt).getTime()
    if (!Number.isNaN(parsed) && parsed > 0) return parsed
  }
  return Date.now()
}

export function computeEstimatedFinishMs(order) {
  if (!order) return null
  if (typeof order.estimatedFinishAtMs === 'number' && order.estimatedFinishAtMs > 0) {
    return order.estimatedFinishAtMs
  }
  const estMins = Number(order.estimatedWorkMinutes) || 0
  if (estMins <= 0) return null
  const startMs = resolveStartMs(
    order.workingStartedAt || order.updatedAt || order.createdAt,
    order.workingStartedAtMs
  )
  return startMs + estMins * 60000
}

export function formatEstimatedFinishClock(startMs, estimatedMinutes, lang = 'es') {
  const mins = Number(estimatedMinutes)
  if (!startMs || !mins || mins <= 0) return ''
  return formatTargetDateTime(startMs + mins * 60000, lang)
}

export function formatTargetDateTime(targetEndMs, lang = 'es') {
  if (!targetEndMs || !Number.isFinite(targetEndMs)) return ''
  try {
    const now = new Date()
    const endDate = new Date(targetEndMs)
    const sameDay =
      now.getFullYear() === endDate.getFullYear() &&
      now.getMonth() === endDate.getMonth() &&
      now.getDate() === endDate.getDate()
    const locale = lang === 'es' ? 'es-DO' : 'en-US'
    const timePart = endDate.toLocaleTimeString(locale, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    if (sameDay) {
      return lang === 'es' ? `Hoy · ${timePart}` : `Today · ${timePart}`
    }
    const datePart = endDate.toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    return `${datePart} · ${timePart}`
  } catch (_) {
    return ''
  }
}

export function getCountdownParts(targetEndMs, nowMs = Date.now()) {
  if (!targetEndMs || !Number.isFinite(targetEndMs)) {
    return { totalSec: 0, days: 0, hours: 0, minutes: 0, seconds: 0, finished: true }
  }
  const diffSec = Math.max(0, Math.floor((targetEndMs - nowMs) / 1000))
  const days = Math.floor(diffSec / 86400)
  const hours = Math.floor((diffSec % 86400) / 3600)
  const minutes = Math.floor((diffSec % 3600) / 60)
  const seconds = diffSec % 60
  return {
    totalSec: diffSec,
    days,
    hours,
    minutes,
    seconds,
    finished: diffSec <= 0,
  }
}

export function formatCountdownCompact(targetEndMs, nowMs = Date.now(), lang = 'es') {
  const { days, hours, minutes, seconds, finished } = getCountdownParts(targetEndMs, nowMs)
  if (finished) {
    return lang === 'es' ? 'Muy pronto' : 'Very soon'
  }
  const pad = (n) => String(n).padStart(2, '0')
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

export function formatRemainingWorkLabel(elapsedSeconds, estimatedMinutes, lang = 'es') {
  const estSec = Math.round((Number(estimatedMinutes) || 0) * 60)
  if (!estSec || estSec <= 0) return ''
  const diffSec = estSec - Math.max(0, Math.floor(elapsedSeconds || 0))
  if (diffSec <= 0) {
    const overMins = Math.max(1, Math.floor(Math.abs(diffSec) / 60))
    return lang === 'es'
      ? `Tiempo estimado cumplido (+${formatWorkDurationLabel(overMins, lang)})`
      : `Estimated time reached (+${formatWorkDurationLabel(overMins, lang)})`
  }
  const remMins = Math.max(1, Math.ceil(diffSec / 60))
  return lang === 'es'
    ? `Faltan aprox. ${formatWorkDurationLabel(remMins, lang)}`
    : `Approx. ${formatWorkDurationLabel(remMins, lang)} left`
}
