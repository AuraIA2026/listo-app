// ── Utilidades de Fecha y Hora en Tiempo Real para BookingPage ───────────────

export function formatLocalDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Convierte un horario tipo "8:00", "13:00", "8:00 AM", "1:30 PM" a minutos desde medianoche.
 * Devuelve null si el formato no es válido.
 */
export function parseTimeSlotToMinutes(slotStr) {
  if (!slotStr || typeof slotStr !== 'string') return null
  const clean = slotStr.trim().toUpperCase()
  const match = clean.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/)
  if (!match) return null

  let hours = parseInt(match[1], 10)
  const minutes = parseInt(match[2], 10)
  const meridiem = match[3] || null

  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) {
    return null
  }

  if (meridiem) {
    if (hours < 1 || hours > 12) return null
    if (meridiem === 'AM') {
      hours = hours === 12 ? 0 : hours
    } else {
      hours = hours === 12 ? 12 : hours + 12
    }
  } else if (hours < 0 || hours > 23) {
    return null
  }

  return hours * 60 + minutes
}

/**
 * Normaliza cualquier horario ("13:00" o "1:00 PM") para comparar turnos ocupados sin duplicados.
 */
export function normalizeSlotKey(slotStr) {
  const mins = parseTimeSlotToMinutes(slotStr)
  if (mins === null) return String(slotStr || '').trim().toUpperCase()
  const h = String(Math.floor(mins / 60)).padStart(2, '0')
  const m = String(mins % 60).padStart(2, '0')
  return `${h}:${m}`
}

/**
 * Genera los próximos 14 días empezando ESTRICTAMENTE desde HOY (nunca fechas pasadas).
 */
export function getDays(lang = 'es', nowInput = new Date()) {
  const dayNames = lang === 'es'
    ? ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  const monthNames = lang === 'es'
    ? ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  const now = nowInput instanceof Date ? nowInput : new Date(nowInput)
  const baseYear = now.getFullYear()
  const baseMonth = now.getMonth()
  const baseDate = now.getDate()
  const days = []

  for (let i = 0; i < 14; i++) {
    const d = new Date(baseYear, baseMonth, baseDate + i, 0, 0, 0, 0)
    days.push({
      date: d,
      dateKey: formatLocalDateKey(d),
      dayName: dayNames[d.getDay()],
      dayNum: d.getDate(),
      month: monthNames[d.getMonth()],
      year: d.getFullYear(),
      isToday: i === 0,
    })
  }

  return days
}

/**
 * Devuelve true si la fecha calendario indicada ya pasó respecto al día de hoy en tiempo real.
 */
export function isDateInPast(dayObjOrDate, nowInput = new Date()) {
  if (!dayObjOrDate) return true
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput)
  const target = dayObjOrDate instanceof Date ? dayObjOrDate : dayObjOrDate.date
  if (!(target instanceof Date) || Number.isNaN(target.getTime())) return true

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
  const targetMidnight = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0, 0)
  return targetMidnight.getTime() < todayMidnight.getTime()
}

/**
 * Devuelve true si la combinación de fecha + hora ya pasó (<= ahora en tiempo real).
 * Ejemplo: si hoy es Mar 22 Dic 10:30 AM, "8:00 AM" y "10:00 AM" de hoy devuelven true,
 * mientras "11:00 AM" de hoy y "8:00 AM" de mañana devuelven false.
 */
export function isTimeSlotPast(dayObj, slotStr, nowInput = new Date()) {
  if (!dayObj || !dayObj.date) return true
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput)

  if (isDateInPast(dayObj, now)) return true

  const mins = parseTimeSlotToMinutes(slotStr)
  if (mins === null) return true

  const slotDateTime = new Date(
    dayObj.date.getFullYear(),
    dayObj.date.getMonth(),
    dayObj.date.getDate(),
    Math.floor(mins / 60),
    mins % 60,
    0,
    0
  )

  return slotDateTime.getTime() <= now.getTime()
}

/**
 * Formatea la fecha y hora actual legible para mostrar el reloj en vivo en BookingPage.
 */
export function formatLiveClockLabel(nowInput = new Date(), lang = 'es') {
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput)
  const locale = lang === 'es' ? 'es-DO' : 'en-US'
  try {
    const datePart = now.toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    const timePart = now.toLocaleTimeString(locale, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    return `${datePart} · ${timePart}`
  } catch (_) {
    return now.toLocaleString()
  }
}
