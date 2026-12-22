import { useState, useEffect, useRef, useMemo } from 'react'
import { collection, query, where, or, getDocs, doc, getDoc, addDoc, serverTimestamp, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { CATEGORIES, FILTERS, ALL_SUBCATEGORIES, PROVINCES_LIST } from '../categories'
import { detectGpsLocation } from '../utils/gpsLocation'
import {
  getProCategoryInfo,
  matchesProSearch,
  getUserCityInfo,
  proMatchesCity,
  computeProAvailability,
  getProStatusBadgeText,
} from '../utils/proSearch'
import LocalesCarrusel from '../locales/LocalesCarrusel'  // ✅ importado
import VIPSection, { isProVip, getProTier } from '../components/VIPSection'
import HistoriasCarrusel from '../components/HistoriasCarrusel'
import HistoriasViewerModal from '../components/HistoriasViewerModal'
import StoryAvatar from '../components/StoryAvatar'
import { useStories } from '../hooks/useStories'
import { getProPlanTheme } from '../planTheme'
import ProPlanAlertWidget from '../components/ProPlanAlertWidget'
import PlanSelectionModal from '../components/PlanSelectionModal'
import EstimadorPreciosModal from '../components/EstimadorPreciosModal'
import SolicitudExpressModal from '../components/SolicitudExpressModal'
import PedidosListoHub from '../components/PedidosListoHub'
import CalculadoraMaterialesModal from '../components/CalculadoraMaterialesModal'
import QuickPhotoModal from '../components/QuickPhotoModal'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import recomendarIcon from '../assets/icons/recomendar.png'
import opinionesIcon from '../assets/icons/opiniones.png'
import compartirIcon from '../assets/icons/compartir.png'
import logoListo from '../assets/logo-mamey.png'
import ProfessionMameyIcon from '../components/ProfessionMameyIcon'
import { CompactBusyCountdown } from '../components/ProAvailabilityCountdown'
import { computeEstimatedFinishMs } from '../utils/workTimerUtils'
import './SearchPage.css'

const SearchCategoryMameyIcon = ({ id, active }) => {
  const strokeColor = active ? '#FFFFFF' : '#F26000'
  const fillAccent  = active ? 'rgba(255,255,255,0.28)' : 'rgba(242,96,0,0.16)'
  const badgeBg     = active ? 'rgba(255,255,255,0.22)' : 'linear-gradient(135deg, #FFF3EC 0%, #FFE4D1 100%)'
  const badgeBorder = active ? '1.5px solid rgba(255,255,255,0.45)' : '1.5px solid rgba(242,96,0,0.28)'

  const renderGlyph = () => {
    switch (id) {
      case 'all':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z" fill={strokeColor} stroke={strokeColor} strokeWidth="1.5" strokeLinejoin="round" />
            <circle cx="19" cy="5" r="1.5" fill={strokeColor} />
            <circle cx="5" cy="19" r="1.2" fill={strokeColor} />
          </svg>
        )
      case 'mantenimiento':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" fill={fillAccent} />
          </svg>
        )
      case 'limpieza':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" fill={fillAccent} />
            <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" fill={strokeColor} />
            <path d="M5 17l.6 1.4L7 19l-1.4.6L5 21l-.6-1.4L3 19l1.4-.6L5 17z" />
          </svg>
        )
      case 'cuidado':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" fill={fillAccent} />
          </svg>
        )
      case 'belleza':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="6" r="3" fill={fillAccent} />
            <circle cx="6" cy="18" r="3" fill={fillAccent} />
            <line x1="20" y1="4" x2="8.12" y2="15.88" />
            <line x1="14.47" y1="14.48" x2="20" y2="20" />
            <line x1="8.12" y1="8.12" x2="12" y2="12" />
          </svg>
        )
      case 'mascotas':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="4" r="2" fill={fillAccent} />
            <circle cx="18" cy="8" r="2" fill={fillAccent} />
            <circle cx="20" cy="16" r="2" fill={fillAccent} />
            <path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" fill={fillAccent} />
          </svg>
        )
      case 'transporte':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" fill={fillAccent} />
            <path d="M15 18H9" />
            <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
            <circle cx="17" cy="18" r="2" fill={strokeColor} />
            <circle cx="7" cy="18" r="2" fill={strokeColor} />
          </svg>
        )
      case 'eventos':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill={fillAccent} />
          </svg>
        )
      case 'personalizado':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" fill={fillAccent} />
            <circle cx="12" cy="12" r="5" />
            <circle cx="12" cy="12" r="1.5" fill={strokeColor} />
          </svg>
        )
      default:
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" fill={fillAccent} />
          </svg>
        )
    }
  }

  return (
    <span
      className="cat-mamey-icon-badge"
      style={{
        width: '30px',
        height: '30px',
        borderRadius: '10px',
        background: badgeBg,
        border: badgeBorder,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxShadow: active
          ? 'inset 0 1px 2px rgba(255,255,255,0.35), 0 2px 6px rgba(0,0,0,0.12)'
          : '0 2px 6px rgba(242, 96, 0, 0.14)',
        transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
      }}
    >
      {renderGlyph()}
    </span>
  )
}

const customProIcon = new L.Icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/3203/3203071.png',
  iconSize: [36, 36],
  iconAnchor: [18, 36],
})

const txt = {
  es: {
    title:       'Buscar servicios',
    search:      '¿Qué necesitas?',
    available:   'Disponible',
    busy:        'Ocupado',
    book:        'Contratar',
    profile:     'Ver perfil',
    reviews:     'reseñas',
    exp:         'experiencia',
    filterAvail: 'Solo disponibles',
    results:     'profesionales encontrados',
    empty:       'No se encontraron profesionales',
    topRated:    'Mejor valorados',
    nearest:     'Cerca de ti',
    allCats:     'Todos',
  },
  en: {
    title:       'Search services',
    search:      'What do you need?',
    available:   'Available',
    busy:        'Busy',
    book:        'Book',
    profile:     'View profile',
    reviews:     'reviews',
    exp:         'experience',
    filterAvail: 'Available only',
    results:     'professionals found',
    empty:       'No professionals found',
    topRated:    'Top rated',
    nearest:     'Near you',
    allCats:     'All',
  }
}

const avatarColors = ['#F26000','#C24D00','#FF8533','#7A3000','#FFB380']

const proMessages = {
  es: [
    'Solo los profesionales con 4 o 5 estrellas aparecen en el carrusel de destacados. Cumple cada contrato con excelencia y mejora tu visibilidad.',
    'Cumple cada contrato con excelencia. Las buenas reseñas generan confianza y te traen más clientes.',
    'Tu esfuerzo se convierte en oportunidades. Un cliente satisfecho deja mejores reseñas y más contratos.',
    'Más calidad = más contratos. Destácate, recibe 5 estrellas y aumenta tus ingresos.',
  ],
  en: [
    'Only professionals with 4 or 5 stars appear in the featured carousel. Complete every job with excellence.',
    'Complete every contract with excellence. Good reviews build trust and bring you more clients.',
    'Your effort turns into opportunities. A satisfied client leaves better reviews and more contracts.',
    'More quality = more contracts. Stand out, get 5 stars and increase your income.',
  ]
}

const clientMessages = {
  es: [
    '¡Tu opinión manda! Califica con estrellas a los profesionales para ayudar a otros a elegir siempre lo mejor.',
    '¿Buscas al mejor? Revisa las reseñas y calificaciones antes de contratar. ¡Tu satisfacción es lo primero!',
    'Contratar un profesional nunca fue tan fácil. ¡Encuentra el que necesitas y agenda en segundos!',
  ],
  en: [
    'Your voice matters! Rate professionals with stars to help everyone choose the best.',
    'Looking for the best? Check reviews and ratings before hiring. Your satisfaction comes first!',
    'Hiring a professional has never been easier. Find who you need and book in seconds!',
  ],
}

// ── Banner de Creación VIP ──────────────────────────────────────
function VipShopEntryBanner({ navigate, userRole, userData }) {
  const [isOpen, setIsOpen] = useState(false)
  
  const planName = String(userData?.currentPlan || userData?.planId || userData?.plan || '').toLowerCase()
  const isVipPro = userRole === 'pro' && planName.includes('vip')

  return (
    <div className="vip-entry-banner" style={{ margin: '0 16px 16px', background: 'linear-gradient(135deg, #1a1a2e, #16213e)', borderRadius: 14, overflow: 'hidden', color: '#fff', boxShadow: '0 8px 20px rgba(0,0,0,0.15)' }}>
      <div onClick={() => setIsOpen(!isOpen)} style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 28, filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))' }}>🏬</span>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: '#FFD700', textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}>
              {isVipPro ? 'Configura tu Local VIP' : 'Explora los Locales VIP'}
            </h3>
            <p style={{ margin: 0, fontSize: 12, color: '#ccc', fontWeight: 600 }}>
              {isVipPro ? 'Destaca entre la competencia' : 'Visita locales comerciales exclusivos'}
            </p>
          </div>
        </div>
        <span style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: '0.3s', fontSize: 14, color: '#FFD700' }}>▼</span>
      </div>
      
      {isOpen && (
        <div style={{ padding: '0 16px 16px', animation: 'vip-slide-in 0.3s' }}>
          <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: 12, marginBottom: 12 }}>
            <ul style={{ margin: '0 0 10px', paddingLeft: 20, fontSize: 13, lineHeight: 1.6, color: '#ddd' }}>
              <li>Menú de servicios detallado</li>
              <li>Fotos reales de trabajos realizados</li>
              <li>Atrae mucha más clientela segura</li>
            </ul>
            {isVipPro ? (
              <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: '#FFD700', textAlign: 'center', background: 'rgba(255,215,0,0.1)', padding: '6px', borderRadius: '6px' }}>Tu Suscripción VIP está Activa</p>
            ) : (
              <p style={{ margin: 0, fontSize: 12, color: '#ccc', textAlign: 'center', fontStyle: 'italic' }}>
                Exclusivo para profesionales con Plan VIP
              </p>
            )}
          </div>
          <button 
            style={{ width: '100%', padding: 14, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, #FFD700, #FFA500)', color: '#1a1a2e', fontSize: 15, fontWeight: 900, cursor: 'pointer', boxShadow: '0 4px 15px rgba(255,165,0,0.4)' }}
            onClick={() => {
              if (isVipPro) {
                const q = query(collection(db, 'locales'), where('proId', '==', userData.uid))
                getDocs(q).then(snap => {
                  if (!snap.empty) {
                    navigate('editarLocal', { id: snap.docs[0].id, ...snap.docs[0].data() })
                  } else {
                    navigate('crearLocal')
                  }
                }).catch(err => {
                  console.error("Error fetching local:", err)
                  navigate('crearLocal')
                })
              } else {
                navigate('locales')
              }
            }}
          >
            {isVipPro ? '🚀 Configurar mi Local VIP Ahora' : '🛍️ Entrar al Directorio de Locales VIP'}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Banner animado ──────────────────────────────────────────────
function PromoBanner({ lang, userRole }) {
  const messages = userRole === 'pro' ? proMessages[lang] : clientMessages[lang]
  const [current, setCurrent] = useState(0)
  const [animKey, setAnimKey] = useState(0)

  useEffect(() => {
    if (messages.length <= 1) return
    const interval = setInterval(() => {
      setCurrent(prev => (prev + 1) % messages.length)
      setAnimKey(prev => prev + 1)
    }, 5200)
    return () => clearInterval(interval)
  }, [messages.length])

  return (
    <>
      <style>{`
        @keyframes listo-starPop {
          0%,100% { transform: scale(1) rotate(0deg); }
          50%      { transform: scale(1.4) rotate(20deg); }
        }
        @keyframes listo-starFloat {
          0%,100% { transform: translateY(0px); }
          50%      { transform: translateY(-4px); }
        }
        @keyframes listo-shimmer {
          0%,100% { opacity: 0.5; }
          50%      { opacity: 1; }
        }
        @keyframes listo-fadeSlide {
          0%   { opacity: 0; transform: translateY(10px); }
          12%  { opacity: 1; transform: translateY(0); }
          85%  { opacity: 1; transform: translateY(0); }
          100% { opacity: 0; transform: translateY(-10px); }
        }
        .listo-promo-banner {
          background: linear-gradient(135deg, #FF6B00, #FF8C00);
          margin: 0 16px 16px;
          border-radius: 14px;
          padding: 14px 16px;
          position: relative;
          display: flex;
          align-items: flex-start;
          gap: 12px;
          box-shadow: 0 4px 16px rgba(255,107,0,0.25);
          overflow: hidden;
        }
        .listo-promo-spark {
          position: absolute; font-size: 10px; color: #fff;
          opacity: 0.3; animation: listo-shimmer 2s ease-in-out infinite;
          pointer-events: none;
        }
        .listo-promo-star {
          font-size: 28px; flex-shrink: 0; margin-top: 4px;
          animation: listo-starPop 2s ease-in-out infinite, listo-starFloat 3s ease-in-out infinite;
          filter: drop-shadow(0 0 6px rgba(255,220,0,0.8));
        }
        .listo-promo-body { flex: 1; min-height: 58px; position: relative; }
        .listo-promo-msg  { animation: listo-fadeSlide 5s ease-in-out forwards; }
        .listo-mini-stars { display: flex; gap: 2px; margin-bottom: 4px; }
        .listo-mini-star  { font-size: 11px; animation: listo-shimmer 1.5s ease-in-out infinite; }
        .listo-promo-text {
          margin: 0; font-size: 13px; font-weight: 500; color: #fff;
          line-height: 1.5; text-shadow: 0 1px 3px rgba(0,0,0,0.2);
        }
      `}</style>
      <div className="listo-promo-banner">
        <span className="listo-promo-spark" style={{ top:'8px',  left:'35%', animationDelay:'0.3s' }}>★</span>
        <span className="listo-promo-spark" style={{ top:'55%', left:'60%', animationDelay:'0.9s' }}>★</span>
        <span className="listo-promo-spark" style={{ top:'15%', left:'80%', animationDelay:'0.5s' }}>★</span>
        <span className="listo-promo-spark" style={{ top:'70%', left:'25%', animationDelay:'1.2s' }}>★</span>
        <span className="listo-promo-spark" style={{ top:'65%', left:'75%', animationDelay:'0.1s' }}>★</span>
        <span className="listo-promo-star">⭐</span>
        <div className="listo-promo-body">
          <div key={animKey} className="listo-promo-msg">
            <div className="listo-mini-stars">
              {[0,1,2,3,4].map(i => (
                <span key={i} className="listo-mini-star" style={{ animationDelay:`${i*0.2}s` }}>⭐</span>
              ))}
            </div>
            <p className="listo-promo-text">{messages[current]}</p>
          </div>
        </div>
      </div>
    </>
  )
}

// ── Profesional del Mes ─────────────────────────────────────────
function ProDelMes({ lang, navigate, userRole }) {
  const [proDelMes,      setProDelMes]      = useState(null)
  const [totalEstrellas, setTotalEstrellas] = useState(0)
  const [resenas,        setResenas]        = useState([])
  const [resenaIdx,      setResenaIdx]      = useState(0)
  const [loading,        setLoading]        = useState(true)
  const resenaTimer = useRef(null)

  const [mes] = useState(() => {
    const now = new Date()
    // El "Profesional del Mes" corresponde al mes anterior al actual
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return new Intl.DateTimeFormat(lang === 'es' ? 'es-DO' : 'en-US', { month: 'long', year: 'numeric' }).format(prevMonthDate)
  })

  useEffect(() => {
    const calcularProDelMes = async () => {
      try {
        const now = new Date()
        
        // Rango de fechas del mes anterior completo
        const inicioMesAnterior = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const finMesAnterior = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)

        const inicioTs = Math.floor(inicioMesAnterior.getTime() / 1000)
        const finTs = Math.floor(finMesAnterior.getTime() / 1000)

        const q = query(collection(db, 'orders'), where('rated', '==', true))
        const snapshot = await getDocs(q)

        const conteo = {}

        snapshot.forEach(docSnap => {
          const d = docSnap.data()
          const createdTs = d.createdAt?.seconds || 0
          
          // Filtrar estrictamente solo las reseñas dejadas el mes anterior
          if (createdTs < inicioTs || createdTs > finTs) return

          const proId = d.proId || d.professionalId
          if (!proId) return

          if (!conteo[proId]) {
            conteo[proId] = {
              id:           proId,
              nombre:       d.proName || d.professionalName || 'Profesional',
              foto:         d.proPhoto || d.professionalPhoto || d.proPhotoURL || null,
              especialidad: d.proSpecialty || d.specialty || 'Servicios',
              estrellas:    0,
              contratos:    0,
              resenas:      [],
            }
          }
          conteo[proId].estrellas += (d.ratingScore || 5)
          conteo[proId].contratos += 1

          if (d.ratingComment?.trim()) {
            conteo[proId].resenas.push({
              clientName:  d.clientName  || d.reviewerName || 'Cliente',
              clientPhoto: d.clientPhoto || d.reviewerPhoto || null,
              comment:     d.ratingComment,
              score:       d.ratingScore || 5,
            })
          }
        })

        const lista = Object.values(conteo)

        if (lista.length === 0) {
          // Si NADIE en toda la plataforma recibió reseñas el mes pasado,
          // no mostramos el cuadro de Profesional del Mes (es un lujo real).
          setProDelMes(null)
          return
        } else {
          lista.sort((a, b) => b.estrellas - a.estrellas)
          const ganador = lista[0]

          try {
            const userSnap = await getDoc(doc(db, 'users', ganador.id))
            if (userSnap.exists()) {
              const userData = userSnap.data()
              ganador.foto =
                userData.photoURL     ||
                userData.photo        ||
                userData.profilePhoto ||
                userData.avatar       ||
                ganador.foto          ||
                null
            }
          } catch (e) {}

          ganador.avatar = ganador.nombre.substring(0, 2).toUpperCase()
          setProDelMes(ganador)
          setTotalEstrellas(ganador.estrellas)
          setResenas(ganador.resenas.slice(0, 5))
        }
      } catch (e) {
        console.error('Error calculando pro del mes:', e)
      } finally {
        setLoading(false)
      }
    }
    calcularProDelMes()
  }, [])

  useEffect(() => {
    if (resenas.length <= 2) return
    resenaTimer.current = setInterval(() => {
      setResenaIdx(i => (i + 1) % resenas.length)
    }, 3500)
    return () => clearInterval(resenaTimer.current)
  }, [resenas])

  if (loading || !proDelMes) return null

  const avatarBg = avatarColors[
    Array.from(proDelMes.id || 'pro').reduce((acc, c) => acc + c.charCodeAt(0), 0) % avatarColors.length
  ]
  const clientAvatarBg = (name) =>
    avatarColors[Array.from(name || 'c').reduce((acc, c) => acc + c.charCodeAt(0), 0) % avatarColors.length]

  const visibles = resenas.length === 0 ? [] :
    [resenas[resenaIdx % resenas.length], resenas[(resenaIdx + 1) % resenas.length]].filter(Boolean)

  return (
    <>
      <style>{`
        @keyframes pdm-shine {
          0%   { left: -80%; }
          100% { left: 130%; }
        }
        @keyframes pdm-crown {
          0%,100% { transform: translateY(0) rotate(-5deg) scale(1); }
          50%      { transform: translateY(-6px) rotate(6deg) scale(1.18); }
        }
        @keyframes pdm-glow {
          0%,100% { box-shadow: 0 6px 28px rgba(255,180,0,0.4), 0 2px 8px rgba(0,0,0,0.1); }
          50%      { box-shadow: 0 10px 40px rgba(255,180,0,0.7), 0 2px 8px rgba(0,0,0,0.1); }
        }
        @keyframes pdm-badge-pop {
          0%  { transform: scale(0.7); opacity: 0; }
          70% { transform: scale(1.1); }
          100%{ transform: scale(1);   opacity: 1; }
        }
        @keyframes pdm-star-spin {
          0%,100% { transform: rotate(0deg) scale(1); }
          50%     { transform: rotate(22deg) scale(1.3); }
        }
        @keyframes pdm-resena-in {
          0%   { opacity: 0; transform: translateX(10px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        .pdm-wrapper { margin: 0 16px 20px; border-radius: 20px; overflow: hidden; animation: pdm-glow 2.5s ease-in-out infinite; }
        .pdm-header { background: linear-gradient(135deg, #0f0c29, #1c1c50, #24243e); padding: 11px 16px; display: flex; align-items: center; gap: 8px; position: relative; }
        .pdm-header::after { content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background: linear-gradient(90deg, transparent, #FFD700, #FFA500, #FFD700, transparent); }
        .pdm-crown { font-size: 24px; animation: pdm-crown 2s ease-in-out infinite; filter: drop-shadow(0 0 12px rgba(255,215,0,1)); }
        .pdm-header-text { flex: 1; }
        .pdm-label { font-size: 10px; font-weight: 800; color: #FFD700; text-transform: uppercase; letter-spacing: 0.12em; margin: 0; }
        .pdm-mes { font-size: 14px; font-weight: 800; color: #fff; margin: 0; text-transform: capitalize; }
        .pdm-trophy { font-size: 22px; filter: drop-shadow(0 0 8px rgba(255,215,0,0.9)); }
        .pdm-body { background: linear-gradient(160deg, #fffbf0, #fff8e1); padding: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; position: relative; overflow: hidden; }
        .pdm-shine { position: absolute; top: 0; left: -80%; width: 50%; height: 100%; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.65), transparent); transform: skewX(-15deg); animation: pdm-shine 3.5s ease-in-out infinite; pointer-events: none; }
        .pdm-divider { position: absolute; top: 14px; bottom: 14px; left: 50%; width: 1px; background: linear-gradient(to bottom, transparent, #FFD70055, #FFA50055, transparent); }
        .pdm-left { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 5px; }
        .pdm-photo-wrap { position: relative; margin-bottom: 2px; }
        .pdm-photo { width: 78px; height: 78px; border-radius: 50%; object-fit: cover; border: 3px solid #FFD700; box-shadow: 0 0 0 4px rgba(255,215,0,0.2), 0 4px 16px rgba(255,150,0,0.25); }
        .pdm-avatar { width: 78px; height: 78px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 26px; font-weight: 800; color: #fff; border: 3px solid #FFD700; box-shadow: 0 0 0 4px rgba(255,215,0,0.2), 0 4px 16px rgba(255,150,0,0.25); }
        .pdm-badge { position: absolute; bottom: -2px; right: -2px; background: linear-gradient(135deg, #FFD700, #FFA500); border-radius: 50%; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; font-size: 13px; border: 2px solid #fff; animation: pdm-badge-pop 0.5s ease-out forwards, pdm-star-spin 3s ease-in-out 0.5s infinite; }
        .pdm-nombre {
          font-size: 14px;
          font-weight: 800;
          color: #1a1a2e;
          margin: 0;
          white-space: normal;
          word-break: break-word;
        }
        .pdm-spec { font-size: 11px; color: #999; margin: 0; }
        .pdm-stars-row { display: flex; align-items: center; gap: 4px; justify-content: center; }
        .pdm-stars { color: #FFD700; font-size: 12px; letter-spacing: 1px; }
        .pdm-star-count { font-size: 11px; font-weight: 800; color: #F26000; background: rgba(242,96,0,0.1); padding: 1px 7px; border-radius: 20px; }
        .pdm-contratos { font-size: 11px; color: #999; margin: 0; }
        .pdm-btn { background: linear-gradient(135deg, #F26000, #C94E00); color: #fff; border: none; border-radius: 22px; padding: 7px 12px; font-size: 12px; font-weight: 800; cursor: pointer; width: 100%; box-shadow: 0 3px 10px rgba(242,96,0,0.3); transition: transform 0.1s; margin-top: 2px; }
        .pdm-btn:active { transform: scale(0.96); }
        .pdm-right { display: flex; flex-direction: column; gap: 6px; overflow: hidden; }
        .pdm-resenas-title { font-size: 11px; font-weight: 800; color: #1a1a2e; text-transform: uppercase; letter-spacing: 0.06em; margin: 0; }
        .pdm-resena-card { background: #fff; border-radius: 10px; padding: 8px 9px; border-left: 3px solid #FFD700; box-shadow: 0 2px 8px rgba(0,0,0,0.05); animation: pdm-resena-in 0.35s ease-out forwards; display: flex; gap: 7px; align-items: flex-start; }
        .pdm-client-photo { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; flex-shrink: 0; border: 2px solid #FFD700; }
        .pdm-client-avatar { width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; color: #fff; flex-shrink: 0; border: 2px solid #FFD700; }
        .pdm-resena-content { flex: 1; min-width: 0; }
        .pdm-client-name {
          font-size: 11px;
          font-weight: 800;
          color: #1a1a2e;
          margin: 0 0 1px;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: normal;
          word-break: break-word;
        }
        .pdm-resena-stars { color: #FFD700; font-size: 9px; letter-spacing: 0.5px; }
        .pdm-resena-text { font-size: 10px; color: #666; margin: 2px 0 0; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .pdm-resena-empty { font-size: 11px; color: #bbb; text-align: center; padding: 16px 4px; }
        .pdm-dots { display: flex; gap: 4px; justify-content: center; margin-top: 2px; }
        .pdm-dot { width: 5px; height: 5px; border-radius: 50%; background: #ddd; border: none; padding: 0; cursor: pointer; transition: background 0.2s, transform 0.2s; }
        .pdm-dot.active { background: #FFD700; transform: scale(1.3); }
      `}</style>

      <div className="pdm-wrapper">
        <div className="pdm-header">
          <span className="pdm-crown">👑</span>
          <div className="pdm-header-text">
            <p className="pdm-label">{lang === 'es' ? 'Profesional del Mes' : 'Professional of the Month'}</p>
            <p className="pdm-mes">{mes}</p>
          </div>
          <span className="pdm-trophy">🏆</span>
        </div>

        <div className="pdm-body">
          <div className="pdm-shine" />
          <div className="pdm-divider" />

          <div className="pdm-left">
            <div className="pdm-photo-wrap">
              {proDelMes.foto
                ? <img src={proDelMes.foto} alt={proDelMes.nombre} className="pdm-photo" />
                : <div className="pdm-avatar" style={{ background: avatarBg }}>{proDelMes.avatar}</div>
              }
              <span className="pdm-badge">⭐</span>
            </div>
            <p className="pdm-nombre">{proDelMes.nombre}</p>
            <p className="pdm-spec">
              {(() => {
                const specStr = (proDelMes.especialidad || '').toLowerCase();
                const subCat = ALL_SUBCATEGORIES.find(s => s.id === specStr || s.labelEs?.toLowerCase() === specStr);
                const mainCat = CATEGORIES.find(c => c.id === specStr || c.labelEs?.toLowerCase() === specStr);
                const imgUrl = subCat?.image || mainCat?.image;
                if (imgUrl) return <img src={imgUrl} alt="" style={{ width: '16px', height: '16px', objectFit: 'contain', verticalAlign: 'middle', marginRight: '4px' }} />;
                return subCat?.icon || mainCat?.icon || '🔧 ';
              })()}
              {proDelMes.especialidad}
            </p>
            <div className="pdm-stars-row">
              <span className="pdm-stars">★★★★★</span>
              <span className="pdm-star-count">{totalEstrellas}⭐</span>
            </div>
            <p className="pdm-contratos">
              ✅ {proDelMes.contratos} {lang === 'es' ? 'contratos' : 'contracts'}
            </p>
            <button className="pdm-btn" onClick={() => navigate('booking', proDelMes)}>
              {lang === 'es' ? '🤝 Contratar' : '🤝 Hire'}
            </button>
          </div>

          <div className="pdm-right">
            <p className="pdm-resenas-title">
              {lang === 'es' ? '💬 Lo que dicen' : '💬 Reviews'}
            </p>

            {resenas.length === 0 ? (
              <div className="pdm-resena-empty">
                {lang === 'es' ? 'Sin reseñas aún este mes' : 'No reviews yet this month'}
              </div>
            ) : (
              <>
                {visibles.map((r, i) => (
                  <div key={`${resenaIdx}-${i}`} className="pdm-resena-card">
                    {r.clientPhoto
                      ? <img src={r.clientPhoto} alt={r.clientName} className="pdm-client-photo" />
                      : <div className="pdm-client-avatar" style={{ background: clientAvatarBg(r.clientName) }}>
                          {(r.clientName || 'C').charAt(0).toUpperCase()}
                        </div>
                    }
                    <div className="pdm-resena-content">
                      <p className="pdm-client-name">{r.clientName}</p>
                      <div className="pdm-resena-stars">
                        {'★'.repeat(Math.max(0, Math.min(5, Math.floor(r.score || 0))))}{'☆'.repeat(Math.max(0, Math.min(5, 5 - Math.floor(r.score || 0))))}
                      </div>
                      <p className="pdm-resena-text">"{r.comment}"</p>
                    </div>
                  </div>
                ))}

                {resenas.length > 2 && (
                  <div className="pdm-dots">
                    {resenas.map((_, i) => (
                      <button
                        key={i}
                        className={`pdm-dot${i === resenaIdx % resenas.length ? ' active' : ''}`}
                        onClick={() => {
                          clearInterval(resenaTimer.current)
                          setResenaIdx(i)
                        }}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default function SearchPage({ lang = 'es', navigate, initialCategory = 'all', initialProvince = 'all', userRole = 'client', userData }) {
  const [activeCategory,    setActiveCategory]    = useState(initialCategory || 'all')
  const [activeSubcategory, setActiveSubcategory] = useState('all')
  const [openCategory,      setOpenCategory]      = useState(null)
  const [activeProvince,    setActiveProvince]    = useState(initialProvince || 'all')
  const [isLocatingGps,     setIsLocatingGps]     = useState(false)

  const handleDetectGps = async () => {
    setIsLocatingGps(true)
    try {
      const location = await detectGpsLocation()
      setActiveProvince(location.provinceId)
      setToastMessage(lang === 'es' 
        ? `📍 GPS Detectado: ${location.provinceLabel}. Mostrando profesionales cercanos.` 
        : `📍 GPS Detected: ${location.provinceLabel}. Showing nearby professionals.`
      )
      setShowToast(true)
      setTimeout(() => setShowToast(false), 4000)
    } catch (err) {
      alert(`⚠️ ${err.message || 'No se pudo obtener la ubicación por GPS.'}`)
    } finally {
      setIsLocatingGps(false)
    }
  }
  const [showPlanModal,     setShowPlanModal]     = useState(false)
  const [showEstimadorModal, setShowEstimadorModal] = useState(false)
  const [showSolicitudExpress, setShowSolicitudExpress] = useState(false)
  const [showCalcModal,     setShowCalcModal]     = useState(false)
  const [showPhotoBanner,   setShowPhotoBanner]   = useState(true)
  const [showQuickPhotoModal, setShowQuickPhotoModal] = useState(false)
  const [viewMode,           setViewMode]          = useState('list') // 'list' | 'map'

  const openWebPlanPage = (planId = null) => {
    const uid = encodeURIComponent(userData?.uid || userData?.id || '');
    const name = encodeURIComponent(userData?.name || userData?.verificacion?.nombre || '');
    const email = encodeURIComponent(userData?.email || userData?.verificacion?.correo || '');
    const phone = encodeURIComponent(userData?.phone || userData?.verificacion?.telefono || '');
    const cedula = encodeURIComponent(userData?.cedula || userData?.verificacion?.cedula || '');
    const category = encodeURIComponent(userData?.category || userData?.especialidad || '');
    const planParam = planId ? `&plan=${encodeURIComponent(planId)}` : '';

    const webUrl = `https://www.listopatron.com.do/?comprar-plan=true&uid=${uid}&name=${name}&email=${email}&phone=${phone}&cedula=${cedula}&category=${category}${planParam}`;
    try {
      if (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
        window.open(webUrl, '_system');
        return;
      }
    } catch (err) {}
    window.open(webUrl, '_blank');
  };
  
  // Hook para historias de 24h activas en tiempo real
  const { stories: allStories, getProStoryData } = useStories()
  const [storyViewerOpen, setStoryViewerOpen] = useState(false)
  const [activeStoryIndex, setActiveStoryIndex] = useState(0)

  const handleOpenStoryViewer = (index) => {
    setActiveStoryIndex(index)
    setStoryViewerOpen(true)
  }
  
  useEffect(() => {
    if (initialCategory) {
      setActiveCategory(initialCategory)
    }
    if (initialProvince) {
      setActiveProvince(initialProvince)
    }
  }, [initialCategory, initialProvince])
  const [search,            setSearch]            = useState('')
  const [quickFilter,       setQuickFilter]       = useState('all')
  const [sortBy,            setSortBy]            = useState('all')
  const [rawProfessionals,  setRawProfessionals]  = useState([])
  const [busyProIds,        setBusyProIds]        = useState(() => new Set())
  const [busyProUntilMap,   setBusyProUntilMap]   = useState({})
  const [loading,           setLoading]           = useState(true)
  const [foodProducts,      setFoodProducts]      = useState([])
  const [foodStores,        setFoodStores]        = useState([])

  useEffect(() => {
    let unsubProd = () => {}
    let unsubLoc = () => {}
    let unsubCom = () => {}
    let locDocs = []
    let comDocs = []

    const rebuildStores = () => {
      const map = new Map()
      const normKey = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '').trim()
      ;[...locDocs, ...comDocs].forEach(st => {
        const k = normKey(st.name)
        if (!k || k.includes('fiera')) return
        if (!map.has(k)) map.set(k, st)
      })
      setFoodStores([...map.values()])
    }

    try {
      unsubProd = onSnapshot(collection(db, 'productos'), (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        setFoodProducts(list)
      }, (err) => console.warn('SearchPage productos listener:', err))
    } catch(e){}

    try {
      unsubLoc = onSnapshot(collection(db, 'locales'), (snap) => {
        locDocs = snap.docs.map(d => {
          const data = d.data()
          return {
            id: d.id,
            ...data,
            name: data.nombre || data.businessName || data.name || 'Comercio',
            image: data.image || data.portada || data.portadaURL || data.logoURL || data.logo || 'assets/burger_3d.png',
            city: data.ciudad || data.city || 'Santiago'
          }
        }).filter(s => s.activo !== false && !s.eliminado)
        rebuildStores()
      }, (err) => console.warn('SearchPage locales listener:', err))
    } catch(e){}

    try {
      unsubCom = onSnapshot(collection(db, 'comercios'), (snap) => {
        comDocs = snap.docs.map(d => {
          const data = d.data()
          return {
            id: d.id,
            ...data,
            name: data.nombreLocal || data.nombre || data.businessName || 'Comercio',
            image: data.portada || data.portadaURL || data.logo || data.logoURL || 'assets/burger_3d.png',
            city: data.ciudad || data.city || 'Santiago'
          }
        }).filter(s => s.activo !== false && !s.eliminado)
        rebuildStores()
      }, (err) => console.warn('SearchPage comercios listener:', err))
    } catch(e){}

    return () => {
      unsubProd()
      unsubLoc()
      unsubCom()
    }
  }, [])

  const [likedPros, setLikedPros] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('listo_liked_pros') || '{}')
    } catch {
      return {}
    }
  })
  const [sharingPro, setSharingPro] = useState(null)
  const [showCopyAlert, setShowCopyAlert] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [showToast, setShowToast] = useState(false)

  const handleShare = async (pro, e) => {
    e.stopPropagation()
    const shareText = lang === 'es'
      ? `¡Te recomiendo a ${pro.name} (${pro.category}) en Listo!`
      : `I recommend ${pro.name} (${pro.category}) on Listo!`
    const shareUrl = `${window.location.origin}/proProfile/${pro.id}`
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Listo App',
          text: `${shareText}\n`,
          url: shareUrl
        })
      } catch (err) {
        console.log('Share failed or cancelled:', err)
      }
    } else {
      const fullText = `${shareText} Contrátalo aquí: ${shareUrl}`
      if (navigator.clipboard) {
        navigator.clipboard.writeText(fullText)
          .then(() => {
            setToastMessage(lang === 'es' ? '¡Enlace de perfil copiado!' : 'Profile link copied!')
            setShowToast(true)
            setTimeout(() => setShowToast(false), 3000)
          })
          .catch(err => {
            console.error('Could not copy text: ', err)
          })
      } else {
        const textArea = document.createElement("textarea")
        textArea.value = fullText
        document.body.appendChild(textArea)
        textArea.select()
        try {
          document.execCommand('copy')
          setToastMessage(lang === 'es' ? '¡Enlace de perfil copiado!' : 'Profile link copied!')
          setShowToast(true)
          setTimeout(() => setShowToast(false), 3000)
        } catch (err) {
          console.error('Fallback copy failed: ', err)
        }
        document.body.removeChild(textArea)
      }
    }
  }

  const toggleLike = (proId, e) => {
    e.stopPropagation()
    setLikedPros(prev => {
      const isNowLiked = !prev[proId]
      const next = { ...prev, [proId]: isNowLiked }
      localStorage.setItem('listo_liked_pros', JSON.stringify(next))

      if (isNowLiked) {
        try {
          const proObj = (prosToDisplay || []).find(p => (p.id || p.uid) === proId) || {}
          const cName = userData?.name || userData?.displayName || 'Un cliente'
          const pName = proObj.nameEs || proObj.name || proObj.nameEn || 'un profesional'
          const sEs   = proObj.specEs || proObj.category || 'Servicio'
          const cty   = userData?.ciudad || userData?.municipio || proObj.location || 'Santo Domingo'

          addDoc(collection(db, 'likes'), {
            clientName: cName,
            proId: proId,
            proName: pName,
            specEs: sEs,
            city: cty,
            createdAt: serverTimestamp()
          }).catch(err => console.log('Error adding like doc:', err))
        } catch (err) {
          console.log('Error logging like:', err)
        }
      }

      return next
    })
  }

  const getLikeCount = (pro) => {
    const proId = pro.id || pro.uid || ''
    const seed = Array.from(proId).reduce((acc, char) => acc + char.charCodeAt(0), 0)
    const baseLikes = ((seed % 40) + 12) + (pro.reviews || 0) * 8
    return likedPros[proId] ? baseLikes + 1 : baseLikes
  }

  const T = txt[lang]

  const searchPlaceholders = lang === 'es' 
    ? ['¿Buscas a un plomero?', '¿Necesitas un electricista?', 'O quizás un mecánico...', 'Encuentra soluciones aquí'] 
    : ['Looking for a plumber?', 'Need an electrician?', 'Maybe a mechanic...', 'Find solutions here'];
  const [phIdx, setPhIdx] = useState(0);
  const [prevPhIdx, setPrevPhIdx] = useState(null);

  useEffect(() => {
    const t = setInterval(() => {
      setPhIdx(curr => {
        setPrevPhIdx(curr);
        return (curr + 1) % searchPlaceholders.length;
      });
    }, 3500);
    return () => clearInterval(t);
  }, [lang, searchPlaceholders.length]);

  // ── Escuchar órdenes activas en vivo para marcar automáticamente a los profesionales OCUPADOS ──
  useEffect(() => {
    const qBusy = query(
      collection(db, 'orders'),
      where('status', 'in', ['accepted', 'confirmado', 'onway', 'arrived', 'trato', 'working'])
    )
    const unsubBusy = onSnapshot(qBusy, (snap) => {
      const busy = new Set()
      const untilMap = {}
      snap.forEach((docSnap) => {
        const d = docSnap.data()
        if (d.type === 'delivery' || d.fulfillmentType === 'pickup' || d.source === 'pedidos_listo') return
        if (d.proId) {
          busy.add(d.proId)
          const endMs = computeEstimatedFinishMs(d)
          if (endMs && (!untilMap[d.proId] || endMs > untilMap[d.proId])) {
            untilMap[d.proId] = endMs
          }
        }
      })
      setBusyProIds(busy)
      setBusyProUntilMap(untilMap)
    }, () => {})
    return () => unsubBusy()
  }, [])

  // ── Escuchar TODOS los profesionales en tiempo real (activos, ocupados y no activos) ──
  useEffect(() => {
    setLoading(true)
    const q = query(
      collection(db, 'users'),
      or(
        where('type', '==', 'pro'),
        where('role', '==', 'professional'),
        where('role', '==', 'pro'),
        where('verificacion.estado', '==', 'aprobada'),
        where('verificacion.estado', '==', 'verificado')
      )
    )

    const unsub = onSnapshot(q, (querySnapshot) => {
      const prosList = []
      const seen = new Set()
      querySnapshot.forEach((docSnap) => {
        if (seen.has(docSnap.id)) return
        seen.add(docSnap.id)
        const data = docSnap.data()
        if (!data) return
        if (data.role === 'admin' || data.isAdmin === true) return

        const rawCategory = data.category || data.especialidad || data.verificacion?.especialidad || data.specialty || ''
        if (!rawCategory) return

        const reviewsCount = Number(data.reviews || data.reviewsCount || data.reviewCount || data.numReviews || 0)
        const realRating = reviewsCount > 0 ? Number(data.rating || 0) : 0.0

        const locationCandidates = [
          data.verificacion?.municipio || data.municipio || data.ciudad || data.city,
          data.verificacion?.provincia || data.provincia,
          data.sector || data.verificacion?.sector,
          data.location,
        ].filter(Boolean)
        const cleanLocs = locationCandidates.filter(str => {
          const s = String(str).trim().toLowerCase()
          return s && s !== 'rd' && s !== 'rep. dominicana' && s !== 'república dominicana' && s !== 'rep dominicana'
        })
        const finalLocation = cleanLocs.length > 0
          ? Array.from(new Set(cleanLocs.map(s => String(s).trim()))).slice(0, 2).join(', ')
          : 'República Dominicana'

        prosList.push({
          id:           docSnap.id,
          uid:          docSnap.id,
          name:         data.name || data.verificacion?.nombre || 'Sin nombre',
          category:     rawCategory,
          especialidad: data.especialidad || data.verificacion?.especialidad || rawCategory,
          rating:       realRating,
          reviews:      reviewsCount,
          location:     finalLocation,
          city:         data.city || data.ciudad || data.municipio || data.verificacion?.municipio || '',
          ciudad:       data.ciudad || data.city || data.municipio || data.verificacion?.municipio || '',
          municipio:    data.municipio || data.verificacion?.municipio || '',
          provincia:    data.provincia || data.verificacion?.provincia || '',
          sector:       data.sector || data.verificacion?.sector || '',
          verificacion: data.verificacion || null,
          experience:   data.experience || data.verificacion?.experiencia || '1 año',
          avatar:       (data.name || 'P').substring(0, 2).toUpperCase(),
          rawAvailable: data.available,
          busy:         data.busy === true || data.isBusyWorking === true,
          isBusyWorking: data.isBusyWorking === true,
          busyUntilMs:  typeof data.busyUntilMs === 'number' ? data.busyUntilMs : null,
          busyWorkLabel: data.busyWorkLabel || '',
          status:       data.status || null,
          planStatus:   data.planStatus || null,
          contracts:    Number(data.contracts || 0),
          contractsUsed: Number(data.contractsUsed || 0),
          photoURL:     data.photoURL || data.avatar || data.profilePic || data.verificacion?.docs?.selfie || null,
          bio:          data.bio || data.description || '',
          services:     data.services || null,
          coords:       data.coords || null,
          currentPlan:  data.currentPlan || data.planId || data.plan || 'basico',
          isVerified:   Boolean(data.verificacion?.estado === 'aprobada' || data.verificacion?.estado === 'verificado' || data.approved === true),
        })
      })
      setRawProfessionals(prosList)
      setLoading(false)
    }, (err) => {
      console.error('Error fetching pros: ', err)
      setLoading(false)
    })

    return () => unsub()
  }, [])

  // Combinar profesionales con estado en vivo (Activo / Ocupado / No activo)
  const professionals = useMemo(() => {
    return rawProfessionals.map((p) => {
      const { availabilityStatus, available } = computeProAvailability(
        {
          available: p.rawAvailable,
          busy: p.busy,
          status: p.status,
          currentPlan: p.currentPlan,
          planStatus: p.planStatus,
          contracts: p.contracts,
        },
        p.id,
        busyProIds
      )
      return {
        ...p,
        available,
        availabilityStatus, // 'available' | 'busy' | 'inactive'
        busyUntilMs: busyProUntilMap[p.id] || (p.isBusyWorking ? p.busyUntilMs : null) || null,
      }
    })
  }, [rawProfessionals, busyProIds, busyProUntilMap])

  const userCity = useMemo(() => getUserCityInfo(userData, activeProvince), [userData, activeProvince])
  const hasSearchQuery = search.trim().length > 0

  const handleCategoryClick = (catId) => {
    if (catId === 'all') {
      setActiveCategory('all'); setActiveSubcategory('all'); setOpenCategory(null); return
    }
    if (openCategory === catId) { setOpenCategory(null) }
    else { setOpenCategory(catId); setActiveCategory(catId); setActiveSubcategory('all') }
  }

  const handleSubcategoryClick = (subId) => { setActiveSubcategory(subId); setOpenCategory(null) }

  const getMappedProCatId = (catString) => getProCategoryInfo(catString).mappedId

  const currentCat = CATEGORIES.find(c => c.id === activeCategory)

  const statusOrder = { available: 0, busy: 1, inactive: 2 }

  const filtered = professionals
    .filter(p => {
      if (userData?.blockedUsers?.includes(p.id)) return false

      // Si el usuario escribe en el buscador (ej: "electricista"), buscar en TODAS las profesiones/categorías
      const matchSearch = matchesProSearch(p, search)
      if (!matchSearch) return false

      if (!hasSearchQuery) {
        const mappedCat = getMappedProCatId(p.category)
        const isSubInMain = currentCat && currentCat.subcategories.some(s => s.id === mappedCat)
        const matchSub = activeSubcategory === 'all' || mappedCat === activeSubcategory
        const matchCat = activeCategory === 'all' || mappedCat === activeCategory || isSubInMain
        if (!matchCat || !matchSub) return false
      }

      const matchProvince = activeProvince === 'all' || proMatchesCity(p, activeProvince)
      if (!matchProvince) return false

      let matchPill = true
      if (quickFilter === 'available') matchPill = p.available === true
      if (quickFilter === 'topRated' || quickFilter === 'stars45') matchPill = Number(p.rating || 0) >= 4.5
      if (quickFilter === 'premium') matchPill = (p.currentPlan || '').toLowerCase().includes('vip') || (p.currentPlan || '').toLowerCase().includes('platinum') || (p.currentPlan || '').toLowerCase().includes('elite')

      return matchPill
    })
    .sort((a, b) => {
      // 1. Priorizar siempre los de la ciudad del usuario primero
      if (userCity.key) {
        const cityA = proMatchesCity(a, userCity.key) ? 1 : 0
        const cityB = proMatchesCity(b, userCity.key) ? 1 : 0
        if (cityA !== cityB) return cityB - cityA
      }

      // 2. Activos primero, luego Ocupados, luego No activos
      const stA = statusOrder[a.availabilityStatus] ?? 2
      const stB = statusOrder[b.availabilityStatus] ?? 2
      if (stA !== stB) return stA - stB

      // 3. Orden secundario elegido
      if (quickFilter === 'mostHired' || sortBy === 'mostHired') {
        const jobsA = (a.contractsUsed || 0) + (a.reviews || 0)
        const jobsB = (b.contractsUsed || 0) + (b.reviews || 0)
        return jobsB - jobsA
      }
      if (quickFilter === 'stars45' || quickFilter === 'topRated' || sortBy === 'topRated') {
        return (b.rating || 0) - (a.rating || 0)
      }
      if (quickFilter === 'nearest' || sortBy === 'nearest') {
        return a.location.localeCompare(b.location)
      }
      return (b.rating || 0) - (a.rating || 0)
    })

  const activeProsList = filtered.filter(p => p.availabilityStatus === 'available')
  const unavailableProsList = filtered.filter(p => p.availabilityStatus !== 'available')

  const vipProsList = professionals
    .filter(p => isProVip(p) && Number(p.reviews || 0) > 0 && Number(p.rating || 0) >= 4.9)
    .map(p => ({
      ...p,
      nameEs: p.name,
      nameEn: p.name,
      specEs: p.category,
      specEn: p.category,
      img: p.photoURL || p.img
    }))

  const normStr = (str) => {
    if (!str) return ''
    return str
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "")
      .trim()
  }

  const cleanSearch = normStr(search)

  const matchedFoodProducts = cleanSearch ? foodProducts.filter(p => {
    const n = normStr(p.name || p.nombre)
    const d = normStr(p.description || p.descripcion)
    const c = normStr(p.category || p.categoria)
    const s = normStr(p.storeName || p.tienda)
    return n.includes(cleanSearch) || d.includes(cleanSearch) || c.includes(cleanSearch) || s.includes(cleanSearch) ||
      (cleanSearch.includes('chicharon') && (n.includes('chicharron') || d.includes('chicharron'))) ||
      (cleanSearch.includes('chicharron') && (n.includes('chicharon') || d.includes('chicharon'))) ||
      (cleanSearch.includes('yaroa') && n.includes('yaroa')) ||
      (cleanSearch.includes('pollo') && n.includes('pollo')) ||
      (cleanSearch.includes('pizza') && n.includes('pizza'))
  }) : []

  const matchedFoodStores = cleanSearch ? foodStores.filter(st => {
    const n = normStr(st.name || st.nombre)
    const c = normStr(st.categoria || st.category)
    const city = normStr(st.city || st.ciudad)
    return n.includes(cleanSearch) || c.includes(cleanSearch) || city.includes(cleanSearch)
  }) : []

  return (
    <div className="services-page">

      <div className="search-header">
        <h1 className="search-title">{T.title}</h1>
        <div className="search-bar" style={{ position: 'relative' }}>
          <span className="search-icon">🔍</span>
          {search.length === 0 && (
            <div className="search-placeholder-container">
              {prevPhIdx !== null && prevPhIdx !== phIdx && (
                <span className="search-placeholder-text slide-out" key={`out-${prevPhIdx}`}>
                  {searchPlaceholders[prevPhIdx]}
                </span>
              )}
              <span className="search-placeholder-text slide-in" key={`in-${phIdx}`}>
                {searchPlaceholders[phIdx]}
              </span>
            </div>
          )}
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} style={{ zIndex: 2 }} />
          {search && <button className="search-clear" onClick={() => setSearch('')} style={{ zIndex: 3 }}>✕</button>}
        </div>
      </div>

      {/* ── SECCIÓN DE RESULTADOS DE PLATILLOS & RESTAURANTES EN PEDIDOS LISTO ── */}
      {search.trim().length > 0 && (matchedFoodProducts.length > 0 || matchedFoodStores.length > 0) && (
        <div style={{ margin: '12px 16px 16px', background: 'linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%)', borderRadius: '20px', padding: '16px', border: '2px solid #FF6B00', boxShadow: '0 8px 24px rgba(255,107,0,0.14)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 24 }}>🍔</span>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: '#C2410C' }}>
                  Pedidos Listo • Comida & Restaurantes
                </h3>
                <p style={{ margin: 0, fontSize: 11, color: '#9A3412', fontWeight: 700 }}>
                  Encontramos opciones para "{search}"
                </p>
              </div>
            </div>
            <button 
              onClick={() => navigate('mandame')}
              style={{ background: '#FF6B00', color: '#FFF', border: 'none', padding: '7px 14px', borderRadius: 12, fontWeight: 900, fontSize: 11.5, cursor: 'pointer', boxShadow: '0 4px 10px rgba(255,107,0,0.25)' }}
            >
              Pedir Ahora →
            </button>
          </div>

          {matchedFoodProducts.length > 0 && (
            <div style={{ marginBottom: matchedFoodStores.length > 0 ? 12 : 0 }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: '#EA580C', textTransform: 'uppercase', marginBottom: 8 }}>
                🍲 Platillos ({matchedFoodProducts.length}):
              </div>
              <div style={{ display: 'flex', gap: 10, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 4 }}>
                {matchedFoodProducts.map(fp => (
                  <div 
                    key={fp.id} 
                    onClick={() => navigate('mandame')}
                    style={{ minWidth: 140, maxWidth: 140, background: '#FFFFFF', borderRadius: 14, padding: 8, border: '1.5px solid #FED7AA', cursor: 'pointer', flexShrink: 0, boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}
                  >
                    <img src={fp.image || fp.images?.[0] || 'assets/burger_3d.png'} alt={fp.name || fp.nombre} style={{ width: '100%', height: 75, objectFit: 'cover', borderRadius: 10, marginBottom: 6 }} />
                    <div style={{ fontWeight: 800, fontSize: 12, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fp.name || fp.nombre}</div>
                    <div style={{ fontWeight: 900, color: '#EA580C', fontSize: 13, marginTop: 2 }}>RD$ {fp.price || fp.precio}</div>
                    {(fp.storeName || fp.tienda) && <div style={{ fontSize: 10, color: '#64748B', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>🏪 {fp.storeName || fp.tienda}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {matchedFoodStores.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, color: '#EA580C', textTransform: 'uppercase', marginBottom: 8 }}>
                🏪 Restaurantes & Comercios ({matchedFoodStores.length}):
              </div>
              <div style={{ display: 'flex', gap: 10, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 4 }}>
                {matchedFoodStores.map(fs => (
                  <div 
                    key={fs.id} 
                    onClick={() => {
                      try { localStorage.setItem('pedidos_listo_active_store_id', fs.id); } catch(e){}
                      navigate('mandame');
                    }}
                    style={{ minWidth: 160, maxWidth: 160, background: '#FFFFFF', borderRadius: 14, padding: 8, border: '1.5px solid #FED7AA', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}
                  >
                    <img src={fs.image || fs.portadaURL || fs.logoURL || 'assets/burger_3d.png'} alt={fs.name} style={{ width: 42, height: 42, borderRadius: 10, objectFit: 'cover' }} />
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontWeight: 900, fontSize: 12, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fs.name}</div>
                      <div style={{ fontSize: 10, color: '#64748B' }}>📍 {fs.city || 'Santiago'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}


      

      {/* ── BANNER PARA SUBIR FOTO DE PERFIL SI EL USUARIO NO TIENE ── */}
      {userData && (!userData.photoURL && !userData.profilePhoto && !userData.avatarUrl) && showPhotoBanner && (
        <div style={{
          margin: '0 16px 14px',
          padding: '12px 16px',
          background: 'linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%)',
          borderRadius: '16px',
          border: '1.5px solid #FED7AA',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          boxShadow: '0 4px 12px rgba(242, 96, 0, 0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 24 }}>📸</span>
            <div>
              <p style={{ margin: 0, fontWeight: 800, fontSize: 13, color: '#9A3412' }}>
                {lang === 'es' ? `¡Sube tu foto de perfil, ${userData?.name ? userData.name.split(' ')[0] : 'patrón'}!` : `Upload your profile photo, ${userData?.name ? userData.name.split(' ')[0] : 'patrón'}!`}
              </p>
              <p style={{ margin: '2px 0 0', fontSize: 11, color: '#C2410C' }}>
                {lang === 'es' ? 'Los perfiles con foto reciben respuestas 3x más rápido y mayor confianza.' : 'Profiles with photo get 3x faster responses and higher trust.'}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button
              onClick={() => setShowQuickPhotoModal(true)}
              style={{
                background: 'linear-gradient(135deg, #F26000 0%, #EA580C 100%)',
                color: '#fff',
                border: 'none',
                padding: '7px 12px',
                borderRadius: '10px',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(242, 96, 0, 0.3)'
              }}
            >
              {lang === 'es' ? 'Subir Foto' : 'Upload'}
            </button>
            <button
              onClick={() => setShowPhotoBanner(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#9A3412',
                fontSize: 16,
                fontWeight: 'bold',
                cursor: 'pointer',
                padding: '4px'
              }}
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── CARRUSEL DE HISTORIAS, VIP Y BANNERS (se ocultan al escribir en el buscador para ver resultados de inmediato) ── */}
      {!hasSearchQuery && (
        <>
          <HistoriasCarrusel
            hideRibbon={true} 
            userData={userData} 
            isPro={userRole === 'pro'} 
            onHirePro={(proId) => { 
              const proObj = (professionals || []).find(p => p.id === proId) || { id: proId }; 
              navigate('proProfile', proObj); 
            }} 
            navigate={navigate}
          />

          <VIPSection 
            realVipPros={vipProsList} 
            lang={lang} 
            navigate={navigate} 
            sectionTitle={lang === 'es' ? '👑 NUESTROS VIP' : '👑 OUR VIPs'}
            sectionSub={lang === 'es' ? 'Profesionales preparados para cumplir todas tus necesidades' : 'Professionals ready to fulfill all your needs'}
            showSeeAll={false}
            strictVipOnly={true}
            getProStoryData={getProStoryData}
            onOpenStory={handleOpenStoryViewer}
            userData={userData}
            hideVideo={true}
          />

          <PromoBanner lang={lang} userRole={userRole} />
          <ProDelMes lang={lang} navigate={navigate} userRole={userRole} />

          {/* ── ALERTA INTELIGENTE DE PLAN Y CONTRATOS PARA PROFESIONALES ── */}
          <ProPlanAlertWidget userData={userData} onOpenPlanModal={() => openWebPlanPage()} />
        </>
      )}

      <div className="pill-filters" style={{ display: 'flex', gap: '8px', overflowX: 'auto', alignItems: 'center' }}>
        <button className={`pill-btn ${quickFilter === 'all' ? 'active' : ''}`} onClick={() => setQuickFilter('all')}>
          🌐 {lang === 'es' ? 'Todos' : 'All'}
        </button>
        <button className={`pill-btn ${quickFilter === 'stars45' ? 'active' : ''}`} onClick={() => setQuickFilter('stars45')}>
          🌟 {lang === 'es' ? '4.5+ Estrellas' : '4.5+ Stars'}
        </button>
        <button className={`pill-btn ${quickFilter === 'mostHired' ? 'active' : ''}`} onClick={() => setQuickFilter('mostHired')}>
          🔥 {lang === 'es' ? 'Más contratados' : 'Most hired'}
        </button>
        <button className={`pill-btn ${quickFilter === 'nearest' ? 'active' : ''}`} onClick={() => setQuickFilter('nearest')}>
          📍 {lang === 'es' ? 'Más cercanos' : 'Nearest'}
        </button>
        <button className={`pill-btn ${quickFilter === 'available' ? 'active' : ''}`} onClick={() => setQuickFilter('available')}>
          ⚡ {lang === 'es' ? 'Disponibles' : 'Available'}
        </button>
        <button className={`pill-btn ${quickFilter === 'premium' ? 'active' : ''}`} onClick={() => setQuickFilter('premium')}>
          💎 {lang === 'es' ? 'Premium' : 'Premium'}
        </button>
        <button className="pill-btn" onClick={() => setShowEstimadorModal(true)} style={{ background: '#ECFDF5', color: '#059669', borderColor: '#A7F3D0', fontWeight: '800' }}>
          📊 {lang === 'es' ? 'Precios RD$' : 'RD$ Prices'}
        </button>
        <button className="pill-btn" onClick={() => setShowCalcModal(true)} style={{ background: '#F0FDF4', color: '#059669', borderColor: '#BBF7D0', fontWeight: '900' }}>
          🧰 {lang === 'es' ? 'Calculadora RD$' : 'Calculator RD$'}
        </button>
        <button className="pill-btn" onClick={() => setShowSolicitudExpress(true)} style={{ background: 'linear-gradient(135deg, #FFF7ED, #FFEDD5)', color: '#C2410C', borderColor: '#FDBA74', fontWeight: '900' }}>
          ⚡ {lang === 'es' ? 'Cotización Flash' : 'Flash Quote'}
        </button>
        <button className="pill-btn" onClick={() => setViewMode(v => v === 'list' ? 'map' : 'list')} style={{ background: viewMode==='map' ? '#F26000' : '#1E293B', color: '#fff', border: 'none', fontWeight: '800' }}>
          {viewMode === 'list' ? '🗺️ Mapa GPS' : '📋 Lista'}
        </button>
      </div>

      {/* ── FILTRO POR PROVINCIA Y SECTOR (UBICACIÓN EXACTA CON GPS 1-CLIC) ── */}
      <div className="province-filters-scroll" style={{ display: 'flex', gap: '8px', overflowX: 'auto', padding: '0 16px 14px', scrollbarWidth: 'none', alignItems: 'center' }}>
        <button
          onClick={handleDetectGps}
          disabled={isLocatingGps}
          style={{
            whiteSpace: 'nowrap',
            padding: '7px 16px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: '900',
            border: '1.5px solid #F26000',
            background: isLocatingGps ? '#FEF3EC' : 'linear-gradient(135deg, #FF7A1A, #F26000)',
            color: isLocatingGps ? '#F26000' : '#FFFFFF',
            boxShadow: '0 4px 12px rgba(242, 96, 0, 0.35)',
            cursor: isLocatingGps ? 'wait' : 'pointer',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.2s ease'
          }}
          title={lang === 'es' ? 'Detectar mi provincia y zona automáticamente por GPS' : 'Detect GPS location'}
        >
          <span style={{ fontSize: '14px', animation: isLocatingGps ? 'spin 1s linear infinite' : 'none' }}>
            {isLocatingGps ? '🔄' : '🎯'}
          </span>
          {isLocatingGps 
            ? (lang === 'es' ? 'Detectando GPS...' : 'Detecting GPS...') 
            : (lang === 'es' ? 'Mi Ubicación GPS' : 'My GPS Location')}
        </button>

        {PROVINCES_LIST.map(prov => (
          <button 
            key={prov.id} 
            className={`pill-btn ${activeProvince === prov.id ? 'active' : ''}`}
            onClick={() => setActiveProvince(prov.id)}
            style={{
              whiteSpace: 'nowrap',
              padding: '7px 14px',
              borderRadius: '20px',
              fontSize: '12px',
              fontWeight: '800',
              border: activeProvince === prov.id ? 'none' : '1.5px solid #E2E8F0',
              background: activeProvince === prov.id ? '#1E293B' : '#FFFFFF',
              color: activeProvince === prov.id ? '#FFFFFF' : '#475569',
              boxShadow: activeProvince === prov.id ? '0 4px 12px rgba(30, 41, 59, 0.25)' : 'none',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              flexShrink: 0
            }}
          >
            {lang === 'es' ? prov.labelEs : prov.labelEn}
          </button>
        ))}
      </div>

      <div className="categories-wrapper">
        <div className="categories-scroll">
          <button className={`cat-pill ${activeCategory === 'all' ? 'active' : ''}`} onClick={() => handleCategoryClick('all')}>
            <SearchCategoryMameyIcon id="all" active={activeCategory === 'all'} />
            <span>{T.allCats}</span>
          </button>
          {CATEGORIES.map(cat => {
            const isCatActive = activeCategory === cat.id
            return (
              <button key={cat.id} className={`cat-pill ${isCatActive ? 'active' : ''}`} onClick={() => handleCategoryClick(cat.id)}>
                <SearchCategoryMameyIcon id={cat.id} active={isCatActive} />
                <span>{lang === 'es' ? cat.labelEs : cat.labelEn}</span>
              </button>
            )
          })}
        </div>
        {currentCat && currentCat.subcategories && currentCat.subcategories.length > 0 && (
          <div className="subcategories-scroll">
            <button className={`sub-pill ${activeSubcategory === 'all' ? 'active' : ''}`} onClick={() => handleSubcategoryClick('all')}>
              <span style={{ color: '#F26000', fontWeight: '900' }}>✦</span> Todas en {lang === 'es' ? currentCat.labelEs : currentCat.labelEn}
            </button>
            {currentCat.subcategories.map(sub => {
              const isSubActive = activeSubcategory === sub.id
              return (
                <button key={sub.id} className={`sub-pill ${isSubActive ? 'active' : ''}`} onClick={() => handleSubcategoryClick(sub.id)}>
                  <ProfessionMameyIcon id={sub.id} parentId={currentCat.id} active={isSubActive} size={28} />
                  <span>{lang === 'es' ? sub.labelEs : sub.labelEn}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="results-bar" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        {!loading && (
          <>
            <span className="results-count">
              {hasSearchQuery
                ? (lang === 'es'
                  ? `🔍 "${search.trim()}": ${filtered.length} ${T.results}`
                  : `🔍 "${search.trim()}": ${filtered.length} ${T.results}`)
                : `${filtered.length} ${T.results}`}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 9px', borderRadius: 999, background: '#ECFDF5', color: '#059669', border: '1px solid #A7F3D0' }}>
                🟢 {activeProsList.length} {lang === 'es' ? 'Activos' : 'Active'}
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 9px', borderRadius: 999, background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA' }}>
                🔴 {unavailableProsList.length} {lang === 'es' ? 'Ocupados / No activos' : 'Busy / Inactive'}
              </span>
              {userCity.key && activeProvince === 'all' && (
                <button
                  type="button"
                  onClick={() => setActiveProvince(userCity.key)}
                  style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 10px', borderRadius: 999, background: '#FFF3EC', color: '#F26000', border: '1px solid #FDBA74', cursor: 'pointer' }}
                >
                  📍 {lang === 'es' ? `Solo ${userCity.label}` : `Only ${userCity.label}`}
                </button>
              )}
              {activeProvince !== 'all' && (
                <button
                  type="button"
                  onClick={() => setActiveProvince('all')}
                  style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 10px', borderRadius: 999, background: '#1E293B', color: '#FFFFFF', border: 'none', cursor: 'pointer' }}
                >
                  ✕ {userCity.label} ({lang === 'es' ? 'Ver todas' : 'Show all'})
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {viewMode === 'map' ? (
        <div style={{ margin: '0 16px 20px', height: '450px', borderRadius: '20px', overflow: 'hidden', boxShadow: '0 8px 30px rgba(0,0,0,0.15)', border: '2px solid #F26000' }}>
          <MapContainer center={[18.7357, -70.1627]} zoom={9} style={{ height: '100%', width: '100%' }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {filtered.map(pro => {
              const lat = pro.coords?.lat || 18.4861 + (Math.random() * 0.1 - 0.05)
              const lng = pro.coords?.lng || -69.9312 + (Math.random() * 0.1 - 0.05)
              return (
                <Marker key={pro.id} position={[lat, lng]} icon={customProIcon}>
                  <Popup>
                    <div style={{ textAlign: 'center', padding: '6px' }}>
                      <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: '800', color: '#1A1A2E' }}>{pro.name}</h4>
                      <p style={{ margin: '0 0 6px', fontSize: '12px', color: '#F26000', fontWeight: '700' }}>{pro.category}</p>
                      <p style={{ margin: '0 0 8px', fontSize: '11px', color: '#64748B' }}>📍 {pro.location}</p>
                      <button 
                        onClick={() => navigate('proProfile', pro)}
                        style={{ background: '#F26000', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '12px', fontSize: '11px', fontWeight: '800', cursor: 'pointer' }}
                      >
                        Ver Perfil →
                      </button>
                    </div>
                  </Popup>
                </Marker>
              )
            })}
          </MapContainer>
        </div>
      ) : loading ? (
        <div className="professionals-grid">
          {[1,2,3,4,5,6,7,8].map(n => (
            <div key={n} className="skeleton-card pro-card-skel">
              <div className="sk-photo" />
              <div className="sk-body-vertical">
                <div className="sk-line w-80" />
                <div className="sk-line w-50" />
                <div className="sk-line w-60 mt-2" />
                <div className="sk-line w-100 mt-auto" style={{ height: '36px', borderRadius: '12px' }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="professionals-grid">
          {filtered.map((pro, i) => {
          const prevPro = i > 0 ? filtered[i - 1] : null
          const showActiveHeader = pro.availabilityStatus === 'available' && i === 0 && (hasSearchQuery || unavailableProsList.length > 0)
          const showUnavailableHeader = pro.availabilityStatus !== 'available' && (!prevPro || prevPro.availabilityStatus === 'available')
          const inUserCity = Boolean(userCity.key && proMatchesCity(pro, userCity.key))
          const mappedCat = getMappedProCatId(pro.category)
          const allSubs   = CATEGORIES.flatMap(c => c.subcategories)
          const subCat    = allSubs.find(s => s.id === mappedCat)
          const mainCat   = CATEGORIES.find(c => c.id === mappedCat || c.subcategories.some(s => s.id === mappedCat))
          const isTopRated = Number(pro.rating || 0) >= 4.8;
          
          const proTier = getProTier(pro);
          const isVip = proTier === 'vip';
          const isPlatinum = proTier === 'platinum';
          const isGold = proTier === 'gold';

          const sectionHeaderEl = showActiveHeader ? (
            <div key={`hdr-active-${pro.id}`} style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 12, background: '#ECFDF5', border: '1px solid #A7F3D0', marginTop: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 900, color: '#065F46' }}>
                🟢 {lang === 'es' ? 'Activos y disponibles ahora' : 'Active & available now'} ({activeProsList.length})
              </span>
              {userCity.label && (
                <span style={{ fontSize: 11, fontWeight: 800, color: '#047857' }}>📍 {userCity.label}</span>
              )}
            </div>
          ) : showUnavailableHeader ? (
            <div key={`hdr-unavail-${pro.id}`} style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 12, background: '#FEF2F2', border: '1px solid #FECACA', marginTop: i > 0 ? 12 : 4 }}>
              <span style={{ fontSize: 13, fontWeight: 900, color: '#991B1B' }}>
                🔴 {lang === 'es' ? 'Ocupados o no activos' : 'Busy or inactive'} ({unavailableProsList.length})
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#B91C1C' }}>
                {lang === 'es' ? 'Mostrando todos en la lista' : 'Showing all in list'}
              </span>
            </div>
          ) : null

          // ── FOTOS GRANDES RESERVADAS EXCLUSIVAMENTE PARA PROFESIONALES VIP ──
          if (isVip) {
            const sData = getProStoryData(pro)
            const hasStory = Boolean(sData && sData.stories && sData.stories.length > 0)

            return (
              <div key={pro.id} style={{ display: 'contents' }}>
              {sectionHeaderEl}
              <div className="pro-card-premium" style={{ animationDelay:`${i * 0.06}s`, opacity: pro.available ? 1 : 0.88 }} onClick={() => navigate('proProfile', pro)}>
                <div className="premium-photo-wrap" style={{ position: 'relative' }}>
                  <div className="listo-brand-watermark" style={{ top: '12px', right: '12px' }}>
                    <img src={logoListo} alt="Pedidos Listo" className="listo-brand-watermark-img" />
                  </div>
                  <div className="premium-badges-top">
                    <span className="premium-amz-badge" style={{background: 'linear-gradient(135deg, #FF6B00, #FF3D00)'}}>✨ Exclusivo VIP</span>
                    <span className="premium-amz-badge badge-urgent" style={{background: '#E11D48'}}>⚡ Responde al instante</span>
                  </div>
                  
                  <img 
                    src={pro.photoURL || pro.img} 
                    alt={pro.name} 
                    className="premium-photo" 
                  />

                  {hasStory && (() => {
                    const planTheme = getProPlanTheme(pro.currentPlan || pro.planName || pro.plan || pro.planId, pro.rating);
                    return (
                      <>
                        <div 
                          style={{
                            position: 'absolute',
                            inset: 0,
                            background: `radial-gradient(circle at center, ${planTheme.color}22 0%, rgba(15, 23, 42, 0.25) 70%, rgba(0,0,0,0.5) 100%)`,
                            zIndex: 4,
                            pointerEvents: 'none'
                          }}
                        />
                        <div 
                          style={{
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)',
                            zIndex: 12,
                            filter: `drop-shadow(0 4px 14px ${planTheme.color}55)`
                          }}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleOpenStoryViewer(sData.firstIndex)
                          }}
                        >
                          <StoryAvatar 
                            pro={pro}
                            src={pro.photoURL || pro.img}
                            alt={pro.name}
                            size={110}
                            storyData={sData}
                            onOpenStory={handleOpenStoryViewer}
                            fallbackAvatar={pro.avatar || (pro.name || 'P').charAt(0)}
                          />
                        </div>
                      </>
                    );
                  })()}

                  {pro.rating && pro.rating > 0 && pro.reviews > 0 && (
                    <div style={{ position: 'absolute', bottom: '16px', right: '16px', background: 'rgba(26, 26, 46, 0.85)', backdropFilter: 'blur(4px)', borderRadius: '8px', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '4px', border: '1.5px solid #FFD700', boxShadow: '0 4px 10px rgba(0,0,0,0.15)', zIndex: 10 }}>
                      <span style={{ fontSize: '11px', color: '#FFD700', fontWeight: 'bold' }}>⭐</span>
                      <span style={{ fontSize: '11px', color: 'white', fontWeight: '900' }}>{Number(pro.rating).toFixed(1)}</span>
                    </div>
                  )}
                  <span className={`status-badge ${pro.available ? 'avail' : 'busy'}`} style={{ bottom: '16px', fontSize: '12px', padding: '6px 14px' }}>
                    {getProStatusBadgeText(pro.availabilityStatus, lang)}
                  </span>
                </div>
                <div className="card-interaction-row" onClick={(e) => e.stopPropagation()}>
                  <button className={`interaction-btn ${likedPros[pro.id] ? 'active' : ''}`} onClick={(e) => toggleLike(pro.id, e)}>
                    <img src={recomendarIcon} alt="Recomendar" className="interaction-icon" />
                    <span className="interaction-label">{lang === 'es' ? 'Recomendar' : 'Recommend'} {getLikeCount(pro) > 0 && `(${getLikeCount(pro)})`}</span>
                  </button>
                  <button className="interaction-btn" onClick={(e) => { e.stopPropagation(); navigate('proProfile', { ...pro, autoWriteReview: true }); }}>
                    <img src={opinionesIcon} alt="Opiniones" className="interaction-icon" />
                    <span className="interaction-label">{lang === 'es' ? 'Opiniones' : 'Reviews'}</span>
                  </button>
                  <button className="interaction-btn" onClick={(e) => handleShare(pro, e)}>
                    <img src={compartirIcon} alt="Compartir" className="interaction-icon" />
                    <span className="interaction-label">{lang === 'es' ? 'Compartir' : 'Share'}</span>
                  </button>
                </div>
                
                <div className="premium-title-row">
                  <div>
                    <h3 className="premium-name">
                      {pro.name}
                      {pro.isVerified && (
                        <span style={{ marginLeft: '6px', fontSize: '11px', background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', padding: '2px 8px', borderRadius: '999px', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '3px', verticalAlign: 'middle' }}>
                          🛡️ {lang === 'es' ? 'Verificado' : 'Verified'}
                        </span>
                      )}
                    </h3>
                    <p className="premium-cat">
                      {(subCat?.image || mainCat?.image) ? <img src={subCat?.image || mainCat?.image} style={{ width: '16px', height: '16px', objectFit: 'contain', verticalAlign: 'middle', marginRight: '4px' }} alt="" /> : (subCat?.icon || mainCat?.icon || '🔧')} 
                      {lang === 'es' ? (subCat?.labelEs || mainCat?.labelEs || pro.category) : (subCat?.labelEn || mainCat?.labelEn || pro.category)}
                      <span style={{marginLeft: '6px', fontSize: '10px', textTransform: 'uppercase', background: 'linear-gradient(135deg, #FF6B00, #FF3D00)', color: '#fff', padding: '2px 8px', borderRadius: '6px', fontWeight: '900', boxShadow: '0 2px 8px rgba(255,107,0,0.4)', textShadow: '0 1px 2px rgba(0,0,0,0.3)'}}>✨ VIP</span>
                    </p>
                    {pro.availabilityStatus === 'busy' && pro.busyUntilMs && (
                      <CompactBusyCountdown targetEndMs={pro.busyUntilMs} lang={lang} />
                    )}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <p className="pro-location" style={{ margin: 0, fontSize: '13px' }}>📍 {pro.location}</p>
                    <p style={{ margin: '6px 0 0', color: '#B12704', fontWeight: '900', fontSize: '15px' }}>{lang === 'es' ? 'Precios a convenir' : 'Fixed prices'}</p>
                  </div>
                </div>

                <div className="premium-rating-row">
                  {(() => {
                    const validStars = Math.max(0, Math.min(5, Math.round(pro.rating || 0)));
                    return <span className="premium-stars">{'★'.repeat(validStars)}{'☆'.repeat(5 - validStars)}</span>;
                  })()}
                  <span className="premium-rating-text">{Number(pro.rating || 0).toFixed(1)} ({pro.reviews || 0} {lang==='es'?'valoraciones':'ratings'})</span>
                </div>

                <div className="premium-stats">
                  <p>🔥 {pro.contracts || 0} <span>{lang==='es'?'contratados el mes pasado':'hired last month'}</span></p>
                </div>

                {pro.reviews > 0 && (
                  <div className="premium-review-box">
                    <span className="premium-quote-icon">💬</span>
                    <p className="premium-review-text">
                      <strong>¡Excelente trabajo!</strong> "El mejor {lang==='es' ? (subCat?.labelEs || mainCat?.labelEs || pro.category) : 'profesional'} que he contratado."
                    </p>
                  </div>
                )}

                <div className="premium-actions">
                  <button className="premium-btn-profile" onClick={(e) => { e.stopPropagation(); navigate('proProfile', pro); }}>
                    👤 {T.profile}
                  </button>
                  <button className="premium-btn-book" onClick={(e) => { e.stopPropagation(); navigate('booking', pro); }} style={{ background: 'linear-gradient(135deg, #FF6B00, #FF3D00)', boxShadow: '0 4px 15px rgba(255, 107, 0, 0.4)' }}>
                    ✨ {lang === 'es' ? 'Contratar' : 'Hire'}
                  </button>
                </div>
              </div>
              </div>
            )
          }

          // ── PROFESIONALES NO VIP (PLATINUM, GOLD, ESTÁNDAR) ──
          const sDataStd = getProStoryData(pro)
          const hasStoryStd = Boolean(sDataStd && sDataStd.stories && sDataStd.stories.length > 0)

          let cardTierClass = 'standard-card';
          let badgeMarkup = null;
          let btnBookClass = 'btn-book standard-plan';
          let btnBookIcon = '🔹';

          if (isPlatinum) {
            cardTierClass = 'platinum-card';
            badgeMarkup = <span className="pro-tier-badge badge-platinum">💎 PLATINUM</span>;
            btnBookClass = 'btn-book platinum-plan';
            btnBookIcon = '💎';
          } else if (isGold) {
            cardTierClass = 'gold-card';
            badgeMarkup = <span className="pro-tier-badge badge-gold">⭐ GOLD</span>;
            btnBookClass = 'btn-book gold-plan';
            btnBookIcon = '⭐';
          } else {
            cardTierClass = 'standard-card';
            badgeMarkup = <span className="pro-tier-badge badge-standard">🔹 ESTÁNDAR</span>;
            btnBookClass = 'btn-book standard-plan';
            btnBookIcon = '🔹';
          }

          return (
            <div key={pro.id} style={{ display: 'contents' }}>
            {sectionHeaderEl}
            <div className={`pro-card ${cardTierClass} ${isTopRated ? 'top-rated' : ''}`} style={{ animationDelay:`${i * 0.06}s`, opacity: pro.available ? 1 : 0.88 }}>
              <div className="card-photo" style={{ position: 'relative' }}>
                <div className="listo-brand-watermark">
                  <img src={logoListo} alt="Pedidos Listo" className="listo-brand-watermark-img" />
                </div>
                <img 
                  src={pro.photoURL || pro.img} 
                  alt={pro.name} 
                  className="pro-photo" 
                />

                {hasStoryStd && (() => {
                  const planTheme = getProPlanTheme(pro.currentPlan || pro.planName || pro.plan || pro.planId, pro.rating);
                  return (
                    <>
                      <div 
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: `radial-gradient(circle at center, ${planTheme.color}22 0%, rgba(15, 23, 42, 0.25) 70%, rgba(0,0,0,0.5) 100%)`,
                          zIndex: 4,
                          pointerEvents: 'none'
                        }}
                      />
                      <div 
                        style={{
                          position: 'absolute',
                          top: '50%',
                          left: '50%',
                          transform: 'translate(-50%, -50%)',
                          zIndex: 10,
                          filter: `drop-shadow(0 4px 14px ${planTheme.color}55)`
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleOpenStoryViewer(sDataStd.firstIndex)
                        }}
                      >
                        <StoryAvatar 
                          pro={pro}
                          src={pro.photoURL || pro.img}
                          alt={pro.name}
                          size={76}
                          storyData={sDataStd}
                          onOpenStory={handleOpenStoryViewer}
                          fallbackAvatar={pro.avatar || (pro.name || 'P').charAt(0)}
                        />
                      </div>
                    </>
                  );
                })()}

                {pro.rating && pro.rating > 0 && pro.reviews > 0 && (
                  <div style={{ position: 'absolute', top: '6px', right: '6px', background: 'rgba(26, 26, 46, 0.85)', backdropFilter: 'blur(4px)', borderRadius: '8px', padding: '3px 6px', display: 'flex', alignItems: 'center', gap: '4px', border: '1.5px solid #FFD700', boxShadow: '0 4px 10px rgba(0,0,0,0.15)', zIndex: 10 }}>
                    <span style={{ fontSize: '10px', color: '#FFD700', fontWeight: 'bold' }}>⭐</span>
                    <span style={{ fontSize: '10px', color: 'white', fontWeight: '900' }}>{Number(pro.rating).toFixed(1)}</span>
                  </div>
                )}

                {/* CONTENEDOR INFERIOR: PLAN ENCIMA DEL BOTÓN DISPONIBLE */}
                <div className="card-photo-overlay-bottom">
                  {badgeMarkup}
                  <span className={`status-badge ${pro.available ? 'avail' : 'busy'}`}>
                    {getProStatusBadgeText(pro.availabilityStatus, lang)}
                  </span>
                </div>
              </div>
              <div className="card-interaction-row" onClick={(e) => e.stopPropagation()}>
                <button className={`interaction-btn ${likedPros[pro.id] ? 'active' : ''}`} onClick={(e) => toggleLike(pro.id, e)}>
                  <img src={recomendarIcon} alt="Recomendar" className="interaction-icon" />
                  <span className="interaction-label">{lang === 'es' ? 'Recomendar' : 'Recommend'} {getLikeCount(pro) > 0 && `(${getLikeCount(pro)})`}</span>
                </button>
                <button className="interaction-btn" onClick={(e) => { e.stopPropagation(); navigate('proProfile', { ...pro, autoWriteReview: true }); }}>
                  <img src={opinionesIcon} alt="Opiniones" className="interaction-icon" />
                  <span className="interaction-label">{lang === 'es' ? 'Opiniones' : 'Reviews'}</span>
                </button>
                <button className="interaction-btn" onClick={(e) => handleShare(pro, e)}>
                  <img src={compartirIcon} alt="Compartir" className="interaction-icon" />
                  <span className="interaction-label">{lang === 'es' ? 'Compartir' : 'Share'}</span>
                </button>
              </div>
              <div className="card-body">
                <h3 className="pro-name">
                  {pro.name}
                  {pro.isVerified && (
                    <span style={{ marginLeft: '6px', fontSize: '11px', background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', padding: '2px 8px', borderRadius: '999px', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '3px', verticalAlign: 'middle' }}>
                      🛡️ {lang === 'es' ? 'Verificado' : 'Verified'}
                    </span>
                  )}
                </h3>
                {pro.availabilityStatus === 'busy' && pro.busyUntilMs && (
                  <CompactBusyCountdown targetEndMs={pro.busyUntilMs} lang={lang} />
                )}
                <p className="pro-cat">
                  {(subCat?.image || mainCat?.image) ? <img src={subCat?.image || mainCat?.image} style={{ width: '16px', height: '16px', objectFit: 'contain', verticalAlign: 'middle', marginRight: '4px' }} alt="" /> : (subCat?.icon || mainCat?.icon || '🔧')}{' '}
                  {lang === 'es' ? (subCat?.labelEs || mainCat?.labelEs || pro.category) : (subCat?.labelEn || mainCat?.labelEn || pro.category)}
                </p>
                <p className="pro-location">
                  📍 {pro.location}
                  {inUserCity && (
                    <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 800, background: '#FFF3EC', color: '#F26000', padding: '1px 6px', borderRadius: 999, border: '1px solid #FDBA74' }}>
                      {lang === 'es' ? 'Tu ciudad' : 'Your city'}
                    </span>
                  )}
                </p>
                <div className="pro-meta">
                  <span className="pro-rating">★ {Number(pro.rating || 0).toFixed(1)} <em>({pro.reviews || 0} {T.reviews})</em></span>
                  <span className="pro-exp">⏱ {pro.experience || 'Nuevo'}</span>
                </div>
              </div>
              <div className="card-footer">
                <span className="pro-exp-badge" style={{ color:'#666', fontSize:'13px', fontWeight:'600', padding:'4px 8px', background:'#eee', borderRadius:'6px' }}>
                  🤝 Precio a convenir
                </span>
                <div className="card-actions">
                  <button type="button" className="btn-profile" onClick={(e) => { e.stopPropagation(); navigate('proProfile', pro) }}>👤 {T.profile}</button>
                  <button type="button" className={btnBookClass} onClick={(e) => { e.stopPropagation(); navigate('booking', pro) }}>
                    <span style={{ marginRight: '4px' }}>{btnBookIcon}</span>
                    {T.book}
                  </button>
                </div>
              </div>
            </div>
            </div>
          )
        })}
      </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="empty-state"><span>🔍</span><p>{T.empty}</p></div>
      )}

      {showToast && (
        <div className="toast-notification">
          <span>📋</span> {toastMessage}
        </div>
      )}

      <div style={{ height: 80 }} />

      {/* Modal de Renovación de Plan para Profesional */}
      <PlanSelectionModal 
        isOpen={showPlanModal} 
        onClose={() => setShowPlanModal(false)} 
        proInfo={userData} 
      />

      {/* Modal de Estimador de Precios en RD$ */}
      <EstimadorPreciosModal 
        isOpen={showEstimadorModal} 
        onClose={() => setShowEstimadorModal(false)} 
        lang={lang}
        onSelectCategory={(cat) => setSearch(cat)}
      />

      {/* Modal de Solicitud Cotización Flash 3 Pasos */}
      {showSolicitudExpress && (
        <SolicitudExpressModal 
          lang={lang} 
          onClose={() => setShowSolicitudExpress(false)} 
          userProfile={userData} 
        />
      )}

      {/* Modal de Calculadora de Materiales en RD$ */}
      {showCalcModal && (
        <CalculadoraMaterialesModal
          lang={lang}
          onClose={() => setShowCalcModal(false)}
          navigate={navigate}
        />
      )}

      {/* Modal Visor de Historias en pantalla completa para profesional seleccionado */}
      <HistoriasViewerModal
        isOpen={storyViewerOpen}
        onClose={() => setStoryViewerOpen(false)}
        stories={allStories}
        initialIndex={activeStoryIndex}
        userData={userData}
        onHirePro={(proId) => {
          const proObj = (professionals || []).find(p => p.id === proId) || { id: proId };
          navigate('proProfile', proObj);
        }}
        navigate={navigate}
      />

      {/* Modal Rápido para subir foto de perfil */}
      <QuickPhotoModal
        isOpen={showQuickPhotoModal}
        onClose={() => setShowQuickPhotoModal(false)}
        user={userData}
        lang={lang}
      />
    </div>
  )
}