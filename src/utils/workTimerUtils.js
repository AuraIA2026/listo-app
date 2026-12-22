// ── Utilidades para el Ciclo de Tiempo Trabajando y Tiempo Estimado de Finalización ──

export const WORK_DURATION_PRESETS = [
  { minutes: 30,  es: '30 min',  en: '30 min' },
  { minutes: 60,  es: '1 hora',  en: '1 hour' },
  { minutes: 90,  es: '1h 30m',  en: '1h 30m' },
  { minutes: 120, es: '2 horas', en: '2 hours' },
  { minutes: 180, es: '3 horas', en: '3 hours' },
  { minutes: 240, es: '4 horas', en: '4 hours' },
  { minutes: 360, es: '6 horas', en: '6 hours' },
  { minutes: 480, es: '8 horas', en: '8 hours' },
]

export function formatWorkDurationLabel(totalMinutes, lang = 'es') {
  const mins = Math.max(5, Math.round(Number(totalMinutes) || 0))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h === 0) {
    return `${m} min`
  }
  if (m === 0) {
    if (lang === 'es') return h === 1 ? '1 hora' : `${h} horas`
    return h === 1 ? '1 hour' : `${h} hours`
  }
  if (lang === 'es') return `${h}h ${m}m`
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

export function formatEstimatedFinishClock(startMs, estimatedMinutes, lang = 'es') {
  const mins = Number(estimatedMinutes)
  if (!startMs || !mins || mins <= 0) return ''
  try {
    const endDate = new Date(startMs + mins * 60000)
    return endDate.toLocaleTimeString(lang === 'es' ? 'es-DO' : 'en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  } catch (_) {
    return ''
  }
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
