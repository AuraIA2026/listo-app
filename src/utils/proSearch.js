import { CATEGORIES, ALL_SUBCATEGORIES, PROVINCES_LIST } from '../categories.js'

// Normaliza texto para búsqueda insensible a mayúsculas y tildes
export function normalizeSearchText(str) {
  if (!str) return ''
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Sinónimos comunes para que escribir cualquier oficio o necesidad encuentre a los profesionales correctos
const PROFESSION_SYNONYMS = {
  electricista: ['electricista', 'electricidad', 'electrico', 'electrician', 'luz', 'corriente', 'cortocircuito', 'breaker', 'panel electrico', 'cableado'],
  plomero: ['plomero', 'plomeria', 'plumber', 'tuberia', 'agua', 'fuga', 'llave', 'bano', 'inodoro', 'cisterna', 'bomba de agua', 'destape'],
  mecanico: ['mecanico', 'mecanica', 'mechanic', 'carro', 'auto', 'vehiculo', 'motor', 'asistencia vial', 'goma', 'bateria', 'frenos'],
  refrigeracion: ['refrigeracion', 'aire', 'aire acondicionado', 'ac', 'nevera', 'freezer', 'tecnico de aire', 'climatizacion'],
  albanil: ['albanil', 'albanileria', 'mason', 'construccion', 'pared', 'block', 'cemento', 'empanete', 'remodelacion'],
  pintor: ['pintor', 'pintura', 'painter', 'pintar', 'casa', 'paredes'],
  carpintero: ['carpintero', 'carpinteria', 'carpenter', 'madera', 'mueble', 'puerta', 'closet', 'gabinete', 'ebanista'],
  cerrajero: ['cerrajero', 'cerrajeria', 'locksmith', 'llave', 'cerradura', 'candado', 'puerta trancada'],
  herrero: ['herrero', 'herreria', 'soldador', 'welder', 'hierro', 'verja', 'porton', 'soldadura'],
  jardinero: ['jardinero', 'jardineria', 'gardener', 'jardin', 'grama', 'poda', 'patio', 'cesped'],
  inversores: ['inversor', 'inversores', 'solar', 'solares', 'paneles', 'baterias', 'energia'],
  camaras: ['camara', 'camaras', 'cctv', 'seguridad', 'alarma'],
  computadoras: ['computadora', 'computadoras', 'pc', 'laptop', 'tv', 'televisor', 'tecnico pc', 'informatica'],
  celulares: ['celular', 'celulares', 'telefono', 'iphone', 'samsung', 'pantalla', 'reparacion celular'],
  sheetrock: ['sheetrock', 'shirrok', 'drywall', 'plafones', 'techo', 'fascias'],
  pisos: ['piso', 'pisos', 'ceramica', 'porcelanato', 'losa'],
  tapicero: ['tapicero', 'tapiceria', 'muebles', 'sofa', 'sillon'],
  constructor: ['constructor', 'maestro constructor', 'obra', 'ingeniero'],
  limpieza_hogar: ['limpieza', 'limpiar', 'domestica', 'hogar', 'casa', 'aseo'],
  limpieza_oficina: ['limpieza', 'oficina', 'limpiar'],
  limpieza_muebles: ['limpieza', 'muebles', 'colchon', 'alfombra', 'lavado'],
  limpieza_auto: ['car wash', 'lavado', 'auto', 'carro', 'limpieza'],
  lavanderia: ['lavanderia', 'planchado', 'ropa', 'lavar'],
  plagas: ['plagas', 'fumigacion', 'fumigador', 'cucarachas', 'ratones', 'insectos'],
  ninera: ['ninera', 'nanny', 'bebe', 'ninos', 'cuidado de ninos'],
  ancianos: ['ancianos', 'mayores', 'adulto mayor', 'cuidador'],
  enfermera: ['enfermera', 'enfermero', 'enfermeria', 'inyeccion', 'suero', 'salud'],
  barbero: ['barbero', 'barberia', 'barba', 'recorte', 'pelo', 'corte de pelo'],
  peluquero: ['peluquero', 'peluqueria', 'estilista', 'salon', 'cabello', 'pelo', 'blower'],
  manicura: ['manicura', 'pedicura', 'unas', 'acrilicas', 'manicure'],
  maquillaje: ['maquillaje', 'maquillista', 'makeup'],
  masajista: ['masaje', 'masajes', 'masajista', 'spa', 'relajante'],
  mudanzas: ['mudanza', 'mudanzas', 'camion', 'transporte', 'acarreo', 'flete'],
  delivery: ['delivery', 'mensajero', 'envio', 'mandado'],
  grua: ['grua', 'remolque', 'tow truck'],
}

// Alias de provincias/ciudades de República Dominicana para matching preciso por ciudad
const CITY_ALIASES = {
  'santo domingo': ['santo domingo', 'distrito nacional', 'd n', 'dn', 'sd', 'sde', 'sdn', 'sdo', 'los alcarrizos', 'boca chica', 'pedro brand', 'san isidro', 'gazcue', 'naco', 'piantini', 'bella vista', 'ensanche', 'ozama', 'alma rosa', 'herrera', 'villa mella'],
  'santiago': ['santiago', 'santiago de los caballeros', 'tamboril', 'licey', 'villa gonzalez', 'puñal', 'punal', 'navarrete', 'cienfuegos', 'gurabo', 'los jardines', 'bella vista'],
  'la vega': ['la vega', 'jarabacoa', 'constanza', 'jima'],
  'san cristobal': ['san cristobal', 'haina', 'bajos de haina', 'nigua', 'cambita', 'villa altagracia', 'yaguate'],
  'bavaro': ['bavaro', 'punta cana', 'veron', 'higuey', 'la altagracia', 'friusa', 'cap cana'],
  'puerto plata': ['puerto plata', 'sosua', 'cabarete', 'montellano', 'imbert', 'luperon'],
  'san pedro': ['san pedro', 'san pedro de macoris', 'juan dolio', 'consuelo', 'ramon santana'],
  'la romana': ['la romana', 'casa de campo', 'villa hermosa', 'guaymate', 'bayahibe'],
  'espaillat': ['espaillat', 'moca', 'gaspar hernandez', 'cayetano germosen'],
  'peravia': ['peravia', 'bani', 'nizao', 'matanzas'],
  'duarte': ['duarte', 'san francisco', 'san francisco de macoris', 'sfm', 'pimentel', 'castillo', 'las guaranas'],
}

const FILLER_WORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'en', 'para', 'por', 'con', 'y', 'a', 'mi', 'necesito', 'busco', 'quiero'])

export function getProCategoryInfo(catString) {
  const clean = normalizeSearchText(catString)
  if (!clean) return { mappedId: 'all', subCat: null, mainCat: null, labelEs: '', labelEn: '' }

  // 1. Coincidencia exacta por id, labelEs o labelEn en subcategorías
  let subCat = ALL_SUBCATEGORIES.find(s =>
    normalizeSearchText(s.id) === clean ||
    normalizeSearchText(s.labelEs) === clean ||
    normalizeSearchText(s.labelEn) === clean
  )

  // 2. Coincidencia parcial o por sinónimos
  if (!subCat) {
    subCat = ALL_SUBCATEGORIES.find(s => {
      const idN = normalizeSearchText(s.id)
      const esN = normalizeSearchText(s.labelEs)
      const enN = normalizeSearchText(s.labelEn)
      if (clean.includes(idN) || idN.includes(clean) || esN.includes(clean) || clean.includes(esN) || enN.includes(clean)) {
        return true
      }
      const syns = PROFESSION_SYNONYMS[s.id] || []
      return syns.some(syn => clean.includes(syn) || syn.includes(clean))
    })
  }

  if (subCat) {
    const mainCat = CATEGORIES.find(c => c.id === subCat.parentId) || CATEGORIES.find(c => c.subcategories.some(x => x.id === subCat.id)) || null
    return {
      mappedId: subCat.id,
      subCat,
      mainCat,
      labelEs: subCat.labelEs,
      labelEn: subCat.labelEn,
    }
  }

  const mainCat = CATEGORIES.find(c =>
    normalizeSearchText(c.id) === clean ||
    normalizeSearchText(c.labelEs) === clean ||
    normalizeSearchText(c.labelEn) === clean ||
    normalizeSearchText(c.labelEs).includes(clean)
  )
  if (mainCat) {
    return {
      mappedId: mainCat.id,
      subCat: null,
      mainCat,
      labelEs: mainCat.labelEs,
      labelEn: mainCat.labelEn,
    }
  }

  return { mappedId: clean, subCat: null, mainCat: null, labelEs: catString || '', labelEn: catString || '' }
}

/**
 * Comprueba si un profesional coincide con lo escrito en el buscador
 * (profesión, subcategoría, sinónimos, nombre, ciudad, sector o descripción).
 */
export function matchesProSearch(pro, rawQuery) {
  const normQuery = normalizeSearchText(rawQuery)
  if (!normQuery) return true

  const tokens = normQuery.split(' ').filter(w => w.length > 0 && !FILLER_WORDS.has(w))
  if (tokens.length === 0) return true

  const catInfo = getProCategoryInfo(pro.category || pro.especialidad || pro.specialty || '')
  const syns = catInfo.subCat ? (PROFESSION_SYNONYMS[catInfo.subCat.id] || []) : []

  const corpus = normalizeSearchText([
    pro.name,
    pro.category,
    pro.especialidad,
    pro.specialty,
    pro.profession,
    catInfo.mappedId,
    catInfo.labelEs,
    catInfo.labelEn,
    catInfo.mainCat?.id,
    catInfo.mainCat?.labelEs,
    catInfo.mainCat?.labelEn,
    ...syns,
    pro.location,
    pro.city,
    pro.ciudad,
    pro.municipio,
    pro.provincia,
    pro.sector,
    pro.verificacion?.especialidad,
    pro.verificacion?.municipio,
    pro.verificacion?.provincia,
    pro.verificacion?.sector,
    pro.bio,
    pro.description,
    Array.isArray(pro.services) ? pro.services.join(' ') : pro.services,
  ].filter(Boolean).join(' '))

  return tokens.every(tok => {
    if (corpus.includes(tok)) return true
    // Soporte para plurales simples en español (ej. "electricistas" -> "electricista", "plomeros" -> "plomero")
    if (tok.length >= 5 && tok.endsWith('es') && corpus.includes(tok.slice(0, -2))) return true
    if (tok.length >= 4 && tok.endsWith('s') && corpus.includes(tok.slice(0, -1))) return true
    return false
  })
}

/**
 * Obtiene la ciudad/provincia del usuario (o la provincia seleccionada en filtros)
 */
export function getUserCityInfo(userData, activeProvince = 'all') {
  if (activeProvince && activeProvince !== 'all') {
    const provObj = PROVINCES_LIST.find(p => normalizeSearchText(p.id) === normalizeSearchText(activeProvince))
    return {
      key: normalizeSearchText(activeProvince),
      label: provObj ? provObj.labelEs.replace(/^📍\s*/, '') : activeProvince,
      isFiltered: true,
    }
  }

  const rawCity =
    userData?.municipio ||
    userData?.ciudad ||
    userData?.city ||
    userData?.provincia ||
    userData?.verificacion?.municipio ||
    userData?.verificacion?.provincia ||
    userData?.location ||
    ''

  const norm = normalizeSearchText(rawCity)
  if (!norm || norm === 'rd' || norm === 'republica dominicana' || norm === 'rep dominicana') {
    return { key: '', label: '', isFiltered: false }
  }

  // Mapear a clave de provincia si coincide con un alias
  for (const [provKey, aliases] of Object.entries(CITY_ALIASES)) {
    if (aliases.some(a => norm.includes(a) || a.includes(norm))) {
      const provObj = PROVINCES_LIST.find(p => normalizeSearchText(p.id) === provKey)
      return {
        key: provKey,
        label: rawCity || (provObj ? provObj.labelEs.replace(/^📍\s*/, '') : provKey),
        isFiltered: false,
      }
    }
  }

  return { key: norm, label: rawCity, isFiltered: false }
}

/**
 * Determina si un profesional pertenece a una ciudad/provincia dada
 */
export function proMatchesCity(pro, cityKey) {
  const normKey = normalizeSearchText(cityKey)
  if (!normKey || normKey === 'all') return true

  const locCorpus = normalizeSearchText([
    pro.location,
    pro.city,
    pro.ciudad,
    pro.municipio,
    pro.provincia,
    pro.sector,
    pro.verificacion?.municipio,
    pro.verificacion?.provincia,
    pro.verificacion?.sector,
  ].filter(Boolean).join(' '))

  if (!locCorpus) return false
  if (locCorpus.includes(normKey)) return true

  const aliases = CITY_ALIASES[normKey]
  if (aliases) {
    return aliases.some(a => locCorpus.includes(a))
  }

  // También revisar si normKey cae dentro de algún grupo de alias
  for (const [, group] of Object.entries(CITY_ALIASES)) {
    if (group.some(a => normKey.includes(a))) {
      if (group.some(a => locCorpus.includes(a))) return true
    }
  }

  return false
}

/**
 * Clasifica el estado real del profesional:
 * - 'available': Activo y disponible ahora
 * - 'busy': Ocupado (tiene un trabajo activo en curso o marcado ocupado)
 * - 'inactive': No activo (desconectado / modo ausente / sin plan o contratos activos)
 */
export function computeProAvailability(data, proId, busyProIds = new Set()) {
  const isBusyOnJob = Boolean(busyProIds?.has(proId) || data.busy === true || data.status === 'busy')
  const planStr = String(data.currentPlan || data.planId || data.plan || '').toLowerCase()
  const isUnlimited = planStr.includes('vip') || planStr.includes('platinum') || planStr.includes('platino') || planStr.includes('elite') || planStr.includes('ilimitado')
  const hasPlanOrContracts = isUnlimited || data.planStatus === 'active' || Number(data.contracts || 0) > 0
  const switchOnline = data.available !== false

  if (isBusyOnJob) {
    return { availabilityStatus: 'busy', available: false }
  }
  if (!switchOnline || !hasPlanOrContracts) {
    return { availabilityStatus: 'inactive', available: false }
  }
  return { availabilityStatus: 'available', available: true }
}

export function getProStatusBadgeText(availabilityStatus, lang = 'es') {
  if (availabilityStatus === 'available') {
    return lang === 'es' ? '🟢 Activo' : '🟢 Available'
  }
  if (availabilityStatus === 'busy') {
    return lang === 'es' ? '🔴 Ocupado' : '🔴 Busy'
  }
  return lang === 'es' ? '⚫ No activo' : '⚫ Inactive'
}
