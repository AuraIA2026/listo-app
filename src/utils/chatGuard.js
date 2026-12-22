// ── Filtro Anti-Evación para el Chat (Bloqueo de Números de Teléfono y Contacto Externo) ──
// Impide compartir números de teléfono (directos, con espacios/guiones, escritos en letras,
// códigos 809/829/849 o enlaces externos tipo wa.me / WhatsApp / tel:) dentro del chat.

const NUMBER_WORDS = {
  // Español
  cero: '0',
  uno: '1', una: '1',
  dos: '2',
  tres: '3',
  cuatro: '4',
  cinco: '5',
  seis: '6',
  siete: '7',
  ocho: '8',
  nueve: '9',
  // Inglés
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
}

// Normaliza dígitos Unicode (full-width, superíndices, emojis keycap 0️⃣..9️⃣)
function normalizeUnicodeDigits(input) {
  let s = String(input || '')
  // Quitar variación selector / keycap combinador para que 8️⃣ sea "8"
  s = s.replace(/[\uFE0F\u20E3]/g, '')
  // Full-width digits ０-９ -> 0-9
  s = s.replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFF10 + 48))
  // Superíndices / subíndices numéricos
  const superMap = {
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
    '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
    '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  }
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/g, ch => superMap[ch] || ch)
  return s
}

// Quita formatos legítimos de dinero (ej: RD$ 1,500.00 / $2,500) y horas (ej: 3:30 pm)
// para evitar falsos positivos al contar dígitos totales.
// NO coincide con números de teléfono de 7+ dígitos seguidos ni con guiones/espacios.
function stripSafeNumbers(text) {
  return text
    .replace(/(?:^|[\s(])(?:RD\$|US\$|\$)\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?=$|[\s.,!?;:)])/gi, ' ')
    .replace(/\b\d{1,3}(?:,\d{3})+(?:\.\d{2})?\s*(?:pesos|rd\$|dolares|dólares|usd)\b/gi, ' ')
    .replace(/\b(?:[01]?\d|2[0-3]):[0-5]\d\s*(?:am|pm|a\.m\.|p\.m\.)?\b/gi, ' ')
}

/**
 * Evalúa si un mensaje contiene un número de teléfono o intento de contacto externo.
 * @param {string} rawText
 * @param {string} lang
 * @returns {{ blocked: boolean, reason: string | null }}
 */
export function validateChatMessage(rawText, lang = 'es') {
  const original = String(rawText || '').trim()
  if (!original) return { blocked: false, reason: null }

  const normalized = normalizeUnicodeDigits(original)
  const lower = normalized.toLowerCase()

  const defaultReason = lang === 'es'
    ? '🔒 Por tu seguridad y respaldo Listo Patrón, no está permitido escribir números de teléfono ni enlaces de contacto externo en el chat.'
    : '🔒 For your safety and Listo Patrón protection, sharing phone numbers or external contact links is not allowed in chat.'

  // 1. Enlaces directos externos (WhatsApp, Telegram, tel:)
  if (/(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|t\.me\/|tel:\s*\+?\d)/i.test(lower)) {
    return { blocked: true, reason: defaultReason }
  }

  // 2. Sustituir letras usadas para disfrazar ceros/unos pegadas a dígitos (ej: 8o9-555-1234, 8O9 555 1234)
  const deobfuscated = normalized.replace(/(?<=\d)[oO](?=\d)|(?<=\d)[oO](?=[\s\-._/]*\d)|(?<=\d[\s\-._/]*)[oO](?=\d)/g, '0')
  const strippedSafe = stripSafeNumbers(deobfuscated)

  // 3. Secuencia continua o separada por símbolos/espacios de 7 o más dígitos
  // Ejemplos: 8095551234, 809-555-1234, (829) 555 1234, +1 849.555.1234, 8 0 9 5 5 5 1 2 3 4
  const phoneSeqRegex = /(?:\+?\d[\s\-._/()•|,*xX]*){7,}/
  if (phoneSeqRegex.test(strippedSafe)) {
    const matches = strippedSafe.match(/(?:\+?\d[\s\-._/()•|,*xX]*){7,}/g) || []
    for (const m of matches) {
      const onlyDigits = m.replace(/\D/g, '')
      if (onlyDigits.length >= 7) {
        return { blocked: true, reason: defaultReason }
      }
    }
  }

  // 4. Códigos de área de República Dominicana (809, 829, 849) aunque estén partidos en el texto
  const allDigitsInMsg = strippedSafe.replace(/\D/g, '')
  if (/(?:809|829|849)/.test(allDigitsInMsg) && allDigitsInMsg.length >= 6) {
    return { blocked: true, reason: defaultReason }
  }

  // 5. Total de 8 o más dígitos sueltos en el mismo mensaje (después de quitar montos y horas)
  // Ej: "apunta el 809 luego 444 y termina en 5566"
  if (allDigitsInMsg.length >= 8) {
    return { blocked: true, reason: defaultReason }
  }

  // 6. Números escritos en palabras (o mezcla de palabras + dígitos)
  // Ej: "ocho cero nueve cinco cinco cinco uno dos tres cuatro"
  const tokens = strippedSafe
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

  let digitEquivalentRun = 0
  let maxRun = 0
  let totalWordDigits = 0
  let nonDigitGap = 0

  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      digitEquivalentRun += tok.length
      totalWordDigits += tok.length
      nonDigitGap = 0
      if (digitEquivalentRun > maxRun) maxRun = digitEquivalentRun
    } else if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, tok)) {
      digitEquivalentRun += 1
      totalWordDigits += 1
      nonDigitGap = 0
      if (digitEquivalentRun > maxRun) maxRun = digitEquivalentRun
    } else {
      // Permitir 1 palabra conectora corta ("y", "el", "guion", "con", "es") entre números
      if (digitEquivalentRun > 0 && nonDigitGap < 1 && tok.length <= 5) {
        nonDigitGap += 1
      } else {
        digitEquivalentRun = 0
        nonDigitGap = 0
      }
    }
  }

  if (maxRun >= 7 || totalWordDigits >= 8) {
    return { blocked: true, reason: defaultReason }
  }

  // 7. Palabras clave de evasión (WhatsApp / cel / teléfono / llama al) acompañadas de 4+ dígitos o código de área
  const contactKeyword = /\b(whatsapp|wasap|wasa|ws|wsp|guasa|telefono|teléfono|celular|cel|llamame|llámame|escribeme|escríbeme|numero|número)\b/i
  if (contactKeyword.test(lower) && (allDigitsInMsg.length >= 4 || totalWordDigits >= 4)) {
    return { blocked: true, reason: defaultReason }
  }

  return { blocked: false, reason: null }
}

/**
 * Helper simple booleano
 */
export function containsPhoneNumber(text) {
  return validateChatMessage(text).blocked
}
