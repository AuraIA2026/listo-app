import { useState, useEffect, useRef, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import { collection, addDoc, serverTimestamp, doc, updateDoc, onSnapshot, orderBy, query, setDoc, getDoc, deleteDoc } from 'firebase/firestore'
import { db, auth } from '../firebase'
import { Capacitor } from '@capacitor/core'
import { registerPlugin } from '@capacitor/core'
const BackgroundGeolocation = registerPlugin('BackgroundGeolocation')
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './TrackingPage.css'
import vanImg from '../assets/van_topdown.png'
import motoListoImg from '../assets/moto_pedidos_listo_topdown.png'
import ReportModal from '../components/ReportModal'
import CallModal from '../components/CallModal'
import FloatingChat from '../components/FloatingChat'
import ImprevistoModal from '../components/ImprevistoModal'
import WorkDurationPicker from '../components/WorkDurationPicker'
import { getGoogleCalendarUrl, downloadIcsFile } from '../utils/calendarUtils'
import { isOrderActiveForCommunication, closeCommunicationForOrder } from '../utils/activeContractGuard'
import { startInAppCall } from '../utils/callBus'
import { VideoCameraIcon, PhoneCallIcon } from '../components/CallIcons'
import {
  formatElapsedClock,
  formatWorkDurationLabel,
  formatEstimatedFinishClock,
  formatRemainingWorkLabel,
  resolveStartMs,
} from '../utils/workTimerUtils'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  shadowUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  iconRetinaUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  iconSize: [0, 0], shadowSize: [0, 0],
})

const clientIcon = L.divIcon({
  className: '',
  html: `<div class="map-marker client-marker"><div class="marker-pulse" style="inset:-6px"></div><div class="marker-icon">🏠</div></div>`,
  iconSize: [40, 40], iconAnchor: [20, 20],
})
const createVanIcon = (imgSrc) => L.divIcon({
  className: 'leaflet-van-icon',
  html: `
    <div class="van-marker-container">
      <div class="van-marker-pulse"></div>
      <img src="${imgSrc}" alt="van" class="van-marker-img" />
    </div>
  `,
  iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -22],
})
const createWorkerIcon = () => L.divIcon({
  className: 'leaflet-worker-icon',
  html: `<div style="background:white;border-radius:50%;padding:4px;border:2px solid #F26000;box-shadow:0 4px 12px rgba(242,96,0,0.4);display:flex;align-items:center;justify-content:center;overflow:hidden;width:50px;height:50px;"><span style="font-size:28px;line-height:1;animation:workerFloat 2s ease-in-out infinite alternate;">👨‍🔧</span></div>`,
  iconSize: [60, 60], iconAnchor: [30, 30], popupAnchor: [0, -30],
})

/* ── Moto de delivery Pedidos Listo: 8 poses según el rumbo (color mamey) ── */
const MAMEY = '#FF6B00', MAMEY_DARK = '#C2410C'
const MOTO_SIDE_SVG = `
<svg viewBox="0 0 64 48" width="56" height="42" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="32" cy="45" rx="24" ry="2.5" fill="rgba(0,0,0,0.25)"/>
  <circle cx="14" cy="37" r="7" fill="#1F2937"/><circle cx="14" cy="37" r="3" fill="#9CA3AF"/>
  <circle cx="50" cy="37" r="7" fill="#1F2937"/><circle cx="50" cy="37" r="3" fill="#9CA3AF"/>
  <path d="M9 31 L21 26 L41 26 L49 20 L56 30 L47 34 L19 34 Z" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <line x1="49" y1="20" x2="52" y2="14" stroke="#334155" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="56" cy="27" r="2.2" fill="#FDE047"/>
  <rect x="3" y="11" width="19" height="15" rx="3" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <text x="12.5" y="22" font-size="9" font-weight="900" fill="#fff" text-anchor="middle" font-family="Arial">L</text>
  <path d="M28 27 L32 16 L40 16 L44 26 Z" fill="#334155"/>
  <line x1="40" y1="18" x2="50" y2="16" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
  <circle cx="36" cy="10" r="6.5" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <path d="M37 7.5 h5 a1.5 1.5 0 0 1 0 5 h-5 Z" fill="#1E293B"/>
</svg>`
const MOTO_FRONT_SVG = `
<svg viewBox="0 0 48 64" width="40" height="54" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="24" cy="61" rx="14" ry="2.5" fill="rgba(0,0,0,0.25)"/>
  <rect x="19" y="44" width="10" height="17" rx="5" fill="#1F2937"/>
  <path d="M12 30 Q24 24 36 30 L33 48 Q24 52 15 48 Z" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <circle cx="24" cy="39" r="4" fill="#FDE047" stroke="#CA8A04" stroke-width="1"/>
  <line x1="6" y1="28" x2="42" y2="28" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
  <circle cx="5" cy="24" r="2.5" fill="#94A3B8"/><circle cx="43" cy="24" r="2.5" fill="#94A3B8"/>
  <path d="M15 28 L17 16 L31 16 L33 28 Z" fill="#334155"/>
  <circle cx="24" cy="10" r="8" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <rect x="18" y="8" width="12" height="5" rx="2.5" fill="#1E293B"/>
</svg>`
const MOTO_BACK_SVG = `
<svg viewBox="0 0 48 64" width="40" height="54" xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="24" cy="61" rx="14" ry="2.5" fill="rgba(0,0,0,0.25)"/>
  <rect x="19" y="46" width="10" height="15" rx="5" fill="#1F2937"/>
  <path d="M14 40 L34 40 L31 50 L17 50 Z" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <rect x="19" y="43" width="10" height="3" rx="1.5" fill="#EF4444"/>
  <line x1="6" y1="27" x2="42" y2="27" stroke="#334155" stroke-width="3" stroke-linecap="round"/>
  <circle cx="24" cy="9" r="7.5" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.2"/>
  <rect x="9" y="16" width="30" height="25" rx="4" fill="${MAMEY}" stroke="${MAMEY_DARK}" stroke-width="1.4"/>
  <rect x="9" y="22" width="30" height="3" fill="${MAMEY_DARK}"/>
  <text x="24" y="36" font-size="8" font-weight="900" fill="#fff" text-anchor="middle" font-family="Arial">LISTO</text>
</svg>`

// 0=N 1=NE 2=E 3=SE 4=S 5=SO 6=O 7=NO  (N = se aleja hacia arriba del mapa → se ve de espalda)
const MOTO_POSES = [
  { svg: MOTO_BACK_SVG,  t: '' },
  { svg: MOTO_SIDE_SVG,  t: 'rotate(-28deg)' },
  { svg: MOTO_SIDE_SVG,  t: '' },
  { svg: MOTO_SIDE_SVG,  t: 'rotate(28deg)' },
  { svg: MOTO_FRONT_SVG, t: '' },
  { svg: MOTO_SIDE_SVG,  t: 'scaleX(-1) rotate(28deg)' },
  { svg: MOTO_SIDE_SVG,  t: 'scaleX(-1)' },
  { svg: MOTO_SIDE_SVG,  t: 'scaleX(-1) rotate(-28deg)' },
]
const bearingToSector = (b) => Math.round(((b % 360) + 360) % 360 / 45) % 8
const motoPoseHtml = (sector) => {
  const p = MOTO_POSES[sector] || MOTO_POSES[2]
  return `<div style="transform:${p.t};transition:transform .3s ease;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 4px rgba(0,0,0,.3))">${p.svg}</div>`
}

const createMotoIcon = (sector = 2) => L.divIcon({
  className: 'leaflet-moto-icon',
  html: `
    <div class="moto-marker-container" style="position:relative;width:60px;height:60px;display:flex;align-items:center;justify-content:center">
      <div class="moto-marker-pulse" style="background:rgba(255,107,0,0.25)"></div>
      <div class="moto-pose" data-sector="${sector}" style="position:relative;z-index:2">${motoPoseHtml(sector)}</div>
    </div>
  `,
  iconSize: [60, 60], iconAnchor: [30, 30], popupAnchor: [0, -30],
})

const CLIENT_POS    = [18.4745, -69.9310]
const PRO_START     = [18.4920, -69.9050]
const PRO_WAYPOINTS = [
  [18.4920, -69.9050],[18.4870, -69.9120],[18.4820, -69.9180],
  [18.4780, -69.9230],[18.4760, -69.9270],[18.4750, -69.9290],[18.4745, -69.9310],
]
const RETREAT_WAYPOINTS = [
  [18.4745, -69.9310],[18.4760, -69.9280],[18.4790, -69.9240],
  [18.4830, -69.9180],[18.4880, -69.9110],[18.4930, -69.9040],[18.5000, -69.8950],
]

const getChatId = (uid1, uid2) => uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`

const playChatMsgSound = () => {
  try {
    const selectedSound = localStorage.getItem('listo_sound_notif') || 'notification_v3';
    const audio = new Audio(`/audio/${selectedSound}.mp3`)
    audio.volume = 0.5; audio.loop = false
    audio.play().catch(() => {})
    setTimeout(() => { try { audio.pause(); audio.currentTime = 0 } catch(e) {} }, 1500)
  } catch(e) {}
}

function lerp(a, b, t) { return a + (b - a) * t }

function getDistanceInMeters(coord1, coord2) {
  if (!coord1 || !coord2) return Infinity
  const [lat1, lon1] = coord1
  const [lat2, lon2] = coord2
  const R = 6371e3 // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

function SmoothMarker({ targetPos, icon, children, visible = true, isVan = false, faceTarget = null }) {
  const markerRef = useRef(null), currentPos = useRef(targetPos)
  const animFrameRef = useRef(null), startTimeRef = useRef(null), fromPos = useRef(targetPos)
  const rotationRef = useRef(null)

  const getBearing = (lat1, lng1, lat2, lng2) => {
    const y = Math.sin((lng2 - lng1)*Math.PI/180) * Math.cos(lat2*Math.PI/180)
    const x = Math.cos(lat1*Math.PI/180) * Math.sin(lat2*Math.PI/180) -
              Math.sin(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.cos((lng2 - lng1)*Math.PI/180)
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
  }

  // Aplica la orientación: moto → cambia de pose (8 vistas); van → rota la imagen
  const applyHeading = () => {
    if (!markerRef.current || rotationRef.current == null) return
    const el = markerRef.current.getElement()
    if (!el) return
    const pose = el.querySelector('.moto-pose')
    if (pose) {
      const sector = bearingToSector(rotationRef.current)
      if (pose.dataset.sector !== String(sector)) {
        pose.dataset.sector = String(sector)
        pose.innerHTML = motoPoseHtml(sector)
      }
      return
    }
    const img = el.querySelector('.moto-marker-img, .van-marker-img')
    if (img) img.style.transform = `rotate(${rotationRef.current}deg)`
  }

  useEffect(() => {
    fromPos.current = [...currentPos.current]; startTimeRef.current = null
    const moved = getDistanceInMeters(fromPos.current, targetPos) > 2
    if (moved) {
      // Rumbo real del movimiento
      rotationRef.current = getBearing(fromPos.current[0], fromPos.current[1], targetPos[0], targetPos[1])
    } else if (faceTarget && getDistanceInMeters(targetPos, faceTarget) > 2) {
      // Sin movimiento: mirar hacia el destino del pedido
      rotationRef.current = getBearing(targetPos[0], targetPos[1], faceTarget[0], faceTarget[1])
    }
    applyHeading()
    
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    const animate = (ts) => {
      if (!startTimeRef.current) startTimeRef.current = ts
      const t = Math.min((ts - startTimeRef.current) / 2500, 1)
      const e = t < 0.5 ? 2*t*t : -1+(4-2*t)*t
      const lat = lerp(fromPos.current[0], targetPos[0], e)
      const lng = lerp(fromPos.current[1], targetPos[1], e)
      currentPos.current = [lat, lng]
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng])
        applyHeading()
      }
      if (t < 1) animFrameRef.current = requestAnimationFrame(animate)
    }
    animFrameRef.current = requestAnimationFrame(animate)
    return () => { if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current) }
  }, [targetPos[0], targetPos[1], faceTarget?.[0], faceTarget?.[1]]) // eslint-disable-line

  useEffect(() => {
    if (rotationRef.current == null && faceTarget) {
      rotationRef.current = getBearing(targetPos[0], targetPos[1], faceTarget[0], faceTarget[1])
    }
    const id = setTimeout(applyHeading, 50) // esperar a que Leaflet cree el elemento
    return () => clearTimeout(id)
  }, [icon]) // eslint-disable-line
  
  if (!visible) return null
  // eslint-disable-next-line react-hooks/refs
  return <Marker ref={markerRef} position={currentPos.current} icon={icon}>{children}</Marker>
}

/* ── Componentes de estado ─────────────────────────────────────────────────── */
function WorkingAnimation({ lang, startedAt, startedAtMs, estimatedWorkMinutes, estimatedWorkLabel }) {
  const marqueeText = lang === 'es' ? 'TRABAJANDO • ' : 'WORKING • '
  const repeatedMarquee = Array(8).fill(marqueeText).join('')
  const [elapsedSec, setElapsedSec] = useState(0)

  const baseMs = useMemo(
    () => resolveStartMs(startedAt, startedAtMs),
    [startedAt?.seconds, startedAtMs] // eslint-disable-line
  )

  useEffect(() => {
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [baseMs])

  const timeStr = formatElapsedClock(elapsedSec)
  const estMins = Number(estimatedWorkMinutes) || 0
  const estLabel = estimatedWorkLabel || (estMins > 0 ? formatWorkDurationLabel(estMins, lang) : '')
  const finishClock = estMins > 0 ? formatEstimatedFinishClock(baseMs, estMins, lang) : ''
  const remainingLabel = estMins > 0 ? formatRemainingWorkLabel(elapsedSec, estMins, lang) : ''

  // Ciclo visual circular: si hay tiempo estimado, muestra progreso real; si no, ciclo continuo de 60s
  const radius = 56
  const circumference = 2 * Math.PI * radius
  const progressRatio = estMins > 0
    ? Math.min(1, elapsedSec / (estMins * 60))
    : ((elapsedSec % 60) / 60)
  const strokeOffset = circumference * (1 - Math.max(0.04, progressRatio))
  const isOverEstimate = estMins > 0 && elapsedSec >= estMins * 60
  const ringColor = isOverEstimate ? '#FBBF24' : '#34D399'

  return (
    <>
      <style>{`
        @keyframes workingPulse {
          0% { transform: scale(0.96); opacity: 0.85; text-shadow: 0 0 4px rgba(255,255,255,0.4); }
          100% { transform: scale(1.04); opacity: 1; text-shadow: 0 0 16px rgba(255,255,255,0.8), 0 0 24px rgba(255,255,255,0.4); }
        }
        @keyframes marqueeScroll {
          0% { transform: translate3d(0, 0, 0); }
          100% { transform: translate3d(-50%, 0, 0); }
        }
        @keyframes liveDotBlink {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.35; transform: scale(0.75); }
        }
        .working-marquee-track {
          position: absolute;
          top: 30%;
          left: 0;
          width: 200%;
          display: flex;
          overflow: hidden;
          white-space: nowrap;
          pointer-events: none;
          z-index: 1;
          opacity: 0.10;
        }
        .working-marquee-content {
          display: flex;
          flex-shrink: 0;
          font-size: 48px;
          font-weight: 900;
          color: #fff;
          letter-spacing: 4px;
          animation: marqueeScroll 15s linear infinite;
        }
      `}</style>
      <div className="working-anim-wrap" style={{ padding: '22px 16px', gap: 10 }}>
        <div className="working-marquee-track">
          <div className="working-marquee-content">{repeatedMarquee}{repeatedMarquee}</div>
        </div>

        <div style={{
          color: '#fff',
          fontWeight: 900,
          fontSize: '18px',
          letterSpacing: '1.5px',
          textTransform: 'uppercase',
          animation: 'workingPulse 1.5s ease-in-out infinite alternate',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          🔧 {lang === 'es' ? 'TRABAJANDO EN CURSO' : 'WORK IN PROGRESS'}
        </div>

        {/* Ciclo de tiempo circular en tiempo real */}
        <div style={{ position: 'relative', width: 144, height: 144, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2, margin: '4px 0' }}>
          <svg width="144" height="144" viewBox="0 0 144 144" style={{ transform: 'rotate(-90deg)' }}>
            <circle
              cx="72" cy="72" r={radius}
              fill="rgba(15, 23, 42, 0.38)"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="9"
            />
            <circle
              cx="72" cy="72" r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              style={{ transition: 'stroke-dashoffset 0.8s linear, stroke 0.3s ease' }}
            />
          </svg>
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            textAlign: 'center',
          }}>
            <span style={{ fontSize: 18, lineHeight: 1, marginBottom: 3 }}>👨‍🔧</span>
            <span style={{
              fontFamily: 'monospace',
              fontVariantNumeric: 'tabular-nums',
              fontSize: 20,
              fontWeight: 900,
              letterSpacing: 1,
              lineHeight: 1.1,
            }}>
              {timeStr}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
              <span style={{
                width: 6, height: 6, borderRadius: '50%',
                background: ringColor,
                animation: 'liveDotBlink 1s ease-in-out infinite',
              }} />
              <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 1, opacity: 0.9 }}>
                {lang === 'es' ? 'TIEMPO ACTIVO' : 'ACTIVE TIME'}
              </span>
            </div>
          </div>
        </div>

        {/* Tiempo estimado del trabajo acordado con el cliente */}
        {estLabel && (
          <div style={{
            zIndex: 2,
            background: 'rgba(15, 23, 42, 0.45)',
            border: '1px solid rgba(255,255,255,0.25)',
            borderRadius: 14,
            padding: '9px 14px',
            width: '100%',
            maxWidth: 320,
            color: '#FFFFFF',
            textAlign: 'center',
            backdropFilter: 'blur(6px)',
          }}>
            <div style={{ fontSize: 12.5, fontWeight: 800 }}>
              ⏱️ {lang === 'es' ? 'Tiempo estimado:' : 'Estimated time:'}{' '}
              <span style={{ color: '#FDE047' }}>{estLabel}</span>
              {finishClock ? ` · 🏁 ~${finishClock}` : ''}
            </div>
            {remainingLabel && (
              <div style={{ fontSize: 11.5, fontWeight: 700, color: isOverEstimate ? '#FDE047' : '#A7F3D0', marginTop: 3 }}>
                {remainingLabel}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
function VanRetreatAnimation({ lang }) {
  return (
    <div className="van-retreat-wrap">
      <div className="van-retreat-scene"><div className="retreat-dust"><span className="dust d1">·</span><span className="dust d2">·</span><span className="dust d3">·</span></div></div>
      <p className="retreat-label">{lang==='es'?'El profesional se está retirando...':'Professional is leaving...'}</p>
    </div>
  )
}

/* ── TratoScreen — SOLO para el PRO ─────────────────────────────────────────
   El cliente ya no ve botones aquí, solo el pro confirma el trato y define
   el tiempo estimado en que terminará el trabajo.
───────────────────────────────────────────────────────────────────────────── */
function TratoScreenPro({ lang, proName, onAccept, onDecline }) {
  const [estimatedMins, setEstimatedMins] = useState(60)
  return (
    <div className="trato-screen fade-up">
      <div className="trato-icon">🤝</div>
      <h3 className="trato-title">{lang==='es'?'¿Cerramos el trato?':'Close the deal?'}</h3>
      <p className="trato-sub">
        {lang==='es'
          ? 'Acuerda el servicio e indica al cliente el tiempo estimado de finalización'
          : 'Confirm the agreement and give the client an estimated completion time'}
      </p>
      <WorkDurationPicker
        valueMinutes={estimatedMins}
        onChange={setEstimatedMins}
        lang={lang}
      />
      <div className="trato-buttons">
        <button
          className="trato-btn accept"
          onClick={() => onAccept(estimatedMins, formatWorkDurationLabel(estimatedMins, lang))}
        >
          ✅ {lang==='es'?'Trato hecho':'Deal made'}
        </button>
        <button className="trato-btn decline" onClick={onDecline}>❌ {lang==='es'?'Declinado':'Declined'}</button>
      </div>
    </div>
  )
}

function TratoScreenUser({ lang, proName }) {
  const safeName = proName && proName !== 'undefined' ? proName : (lang==='es'?'El profesional':'The professional')
  return (
    <div className="trato-screen fade-up">
      <div className="trato-icon">⏳</div>
      <h3 className="trato-title" style={{ fontSize:18 }}>
        {lang==='es'?'Esperando confirmación del profesional':'Waiting for professional confirmation'}
      </h3>
      <p className="trato-sub">
        {lang==='es'
          ? `${safeName} está acordando los detalles del trabajo contigo`
          : `${safeName} is agreeing on the job details with you`}
      </p>
    </div>
  )
}

/* ── Efecto de Resize limpio (sin setInterval que hace parpadear/desaparecer el mapa) ── */
function MapResizer({ expandedMap }) {
  const map = useMap()

  useEffect(() => {
    const container = map.getContainer()
    const doInvalidate = () => {
      try { map.invalidateSize({ animate: false }) } catch (_) {}
    }

    const t1 = setTimeout(doInvalidate, 150)
    const t2 = setTimeout(doInvalidate, 500)

    let ro = null
    if (typeof ResizeObserver !== 'undefined' && container) {
      ro = new ResizeObserver(() => {
        doInvalidate()
      })
      ro.observe(container)
    }

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      if (ro) ro.disconnect()
    }
  }, [map])

  useEffect(() => {
    const t = setTimeout(() => {
      try { map.invalidateSize({ animate: false }) } catch (_) {}
    }, 360)
    return () => clearTimeout(t)
  }, [map, expandedMap])

  return null
}

/* ── Efecto de Cámara Inteligente sin colisiones ni saltos ─────────────── */
function MapBoundsFitter({ pos1, pos2 }) {
  const map = useMap()
  const lastFitRef = useRef({ pos1: null, pos2: null, fitted: false })
  const userDraggedRef = useRef(false)

  useEffect(() => {
    const onDragStart = () => { userDraggedRef.current = true }
    map.on('dragstart', onDragStart)
    return () => { map.off('dragstart', onDragStart) }
  }, [map])

  useEffect(() => {
    if (!pos1 && !pos2) return
    try {
      const prev = lastFitRef.current
      const p1Moved = Boolean(pos1) !== Boolean(prev.pos1) || (pos1 && prev.pos1 && getDistanceInMeters(prev.pos1, pos1) > 20)
      const p2Moved = Boolean(pos2) !== Boolean(prev.pos2) || (pos2 && prev.pos2 && getDistanceInMeters(prev.pos2, pos2) > 20)

      if (prev.fitted && userDraggedRef.current) return
      if (prev.fitted && !p1Moved && !p2Moved) return

      lastFitRef.current = { pos1, pos2, fitted: true }

      const activeA = pos1 || pos2
      const activeB = pos1 && pos2 ? pos2 : null

      if (!activeB) {
        map.setView(activeA, 17, { animate: prev.fitted })
        return
      }

      const dist = getDistanceInMeters(activeA, activeB)
      if (dist < 120) {
        const center = [(activeA[0] + activeB[0]) / 2, (activeA[1] + activeB[1]) / 2]
        map.setView(center, 17, { animate: prev.fitted })
        return
      }

      const bounds = L.latLngBounds([activeA, activeB])
      map.fitBounds(bounds, {
        paddingTopLeft: [48, 56],
        paddingBottomRight: [48, 56],
        maxZoom: 17,
        animate: prev.fitted,
      })
    } catch (_) {}
  }, [map, pos1?.[0], pos1?.[1], pos2?.[0], pos2?.[1]])

  return null
}

/* ── Controles Flotantes para Navegar el Mapa (Zoom & Recentrado) ─────── */
function MapControls({ clientLoc, proPos }) {
  const map = useMap()

  const handleZoomIn = (e) => {
    e.stopPropagation()
    map.zoomIn()
  }

  const handleZoomOut = (e) => {
    e.stopPropagation()
    map.zoomOut()
  }

  const handleCenterRider = (e) => {
    e.stopPropagation()
    if (proPos) {
      map.flyTo(proPos, 17.2, { duration: 0.8 })
    }
  }

  const handleCenterClient = (e) => {
    e.stopPropagation()
    if (clientLoc) {
      map.flyTo(clientLoc, 17.2, { duration: 0.8 })
    }
  }

  const handleFitRoute = (e) => {
    e.stopPropagation()
    if (clientLoc && proPos) {
      const bounds = L.latLngBounds([clientLoc, proPos])
      map.fitBounds(bounds, {
        paddingTopLeft: [40, 40],
        paddingBottomRight: [40, 60],
        maxZoom: 17.5,
        animate: true,
        duration: 0.8
      })
      setTimeout(() => {
        if (map.getZoom() < 15.8) map.setZoom(16.2)
      }, 300)
    }
  }

  return (
    <>
      <div className="custom-map-controls">
        <div className="map-ctrl-group">
          <button type="button" className="map-ctrl-btn" onClick={handleZoomIn} title="Acercar mapa">+</button>
          <button type="button" className="map-ctrl-btn" onClick={handleZoomOut} title="Alejar mapa">−</button>
        </div>
      </div>
      <div className="map-quick-actions">
        {proPos && (
          <button type="button" className="map-quick-pill" onClick={handleCenterRider} title="Ver repartidor">
            🛵 <span>Repartidor</span>
          </button>
        )}
        {clientLoc && (
          <button type="button" className="map-quick-pill" onClick={handleCenterClient} title="Ver mi ubicación">
            🏠 <span>Mi Entrega</span>
          </button>
        )}
        {proPos && clientLoc && (
          <button type="button" className="map-quick-pill" onClick={handleFitRoute} title="Ver ruta completa">
            🛣️ <span>Ruta</span>
          </button>
        )}
      </div>
    </>
  )
}

/* ── Página principal ──────────────────────────────────────────────────────── */
export default function TrackingPage({ lang = 'es', navigate, professional, userRole }) {
  const isDelivery = professional?.type === 'delivery' || 
                     professional?.type === 'pedidos_listo' || 
                     Boolean(professional?.items && professional?.items.length > 0) || 
                     Boolean(professional?.storeName || professional?.commerceName || professional?.storeId)
  const pinOTP = professional?.pinOTP || professional?.otp || '4821'
  // 🛍️ El cliente pasa a buscar al local: no hay repartidor ni moto
  const isPickup = isDelivery && (professional?.fulfillmentType === 'pickup' || professional?.orderType === 'pickup' || professional?.driverType === 'pickup')
  const deliveryAddress = professional?.deliveryAddress || professional?.address || 'Dirección de entrega'
  const deliveryNotes = professional?.deliveryNotes || professional?.notes || ''
  const items = professional?.items || []
  const orderTotal = professional?.total ? `RD$ ${Number(professional.total).toLocaleString()}` : (professional?.price || 'RD$ 0')
  const paymentMethod = professional?.paymentMethod || 'efectivo'
  const tipAmount = professional?.tipAmount || 0

  const fallbackMapCenter = [18.95, -70.16] // Centro de RD solo para vista inicial mientras llega el primer GPS real
  const hasInitClientCoords = Boolean(professional?.coords?.lat && professional?.coords?.lng)
  const hasInitProCoords = Boolean(professional?.proCoords?.lat && professional?.proCoords?.lng)
  const initClientPos = hasInitClientCoords ? [professional.coords.lat, professional.coords.lng] : null
  const initProPos = hasInitProCoords ? [professional.proCoords.lat, professional.proCoords.lng] : null

  const [clientLoc,      setClientLoc]      = useState(initClientPos)
  const [proPos,         setProPos]         = useState(initProPos)
  const [mapCenter,      setMapCenter]      = useState(initClientPos || initProPos || fallbackMapCenter)
  const [orderClientId,  setOrderClientId]  = useState(professional?.clientId || null)
  const [orderProId,     setOrderProId]     = useState(professional?.proId || null)
  const [gpsError,       setGpsError]       = useState(null)
  const [gpsRetryTick,   setGpsRetryTick]   = useState(0)

  // Determinar el rol EXACTO en ESTA orden según el UID autenticado.
  // Si el usuario es quien contrató (clientId === meUid), SIEMPRE se trata como cliente
  // (nunca ve "¡Llegué a la ubicación!", "+10m" ni botones de profesional aunque su cuenta sea pro).
  const meUid = auth.currentUser?.uid || null
  const isOrderClient = Boolean(
    (meUid && orderClientId && meUid === orderClientId) ||
    (!orderClientId && !orderProId && userRole !== 'pro')
  )
  const isOrderPro = Boolean(
    !isOrderClient && (
      (meUid && orderProId && meUid === orderProId) ||
      (!orderProId && !orderClientId && userRole === 'pro')
    )
  )
  const hasRealClientLoc = Boolean(clientLoc && clientLoc[0] && clientLoc[1])

  const targetName = isOrderPro
    ? (professional?.clientName || professional?.pro || professional?.clientEmail || 'Cliente')
    : (professional?.proName || professional?.storeName || professional?.pro || professional?.name || 'Profesional')
  const targetAvT = isOrderPro
    ? (professional?.clientName?.substring(0, 2).toUpperCase() || professional?.avatar || '👤')
    : (professional?.proAvatar || professional?.avatar || (targetName ? targetName.substring(0, 2).toUpperCase() : '👤'))
  const targetCat = professional?.specialty || professional?.proSpecialty || professional?.category || 'Servicio'

  const pro = {
    name:     targetName,
    avatar:   targetAvT,
    color:    professional?.color    || '#F26000',
    category: isDelivery 
      ? (professional?.storeName ? `🛵 Delivery Pedidos Listo (${professional.storeName})` : '🛵 Repartidor Pedidos Listo') 
      : targetCat,
    rating:   professional?.rating   || 5.0,
    photoURL: isOrderPro ? (professional?.clientPhotoURL || null) : (professional?.proPhotoURL || professional?.photoURL || null),
    uid:      isOrderPro ? (orderClientId || professional?.otherUid) : (orderProId || professional?.otherUid || professional?.uid),
  }

  const initOrderStatus = professional?.status || 'pending'
  const [eta,            setEta]            = useState(professional?.estimatedTime || 15)
  const [status,         setStatus]         = useState(initOrderStatus === 'arrived' || initOrderStatus === 'trato' ? 'arrived' : 'on_way')
  const [workStatus,     setWorkStatus]     = useState(
    initOrderStatus === 'working' ? 'working'
      : initOrderStatus === 'done' ? 'done'
      : initOrderStatus === 'cancelled' ? 'declined_done'
      : (initOrderStatus === 'arrived' || initOrderStatus === 'trato') ? 'awaiting_deal'
      : 'tracking'
  )
  const [vanVisible,     setVanVisible]     = useState(true)
  const [showChat,       setShowChat]       = useState(false)
  const [showArrivingAlert, setShowArrivingAlert] = useState(false)
  const [alertDismissed, setAlertDismissed] = useState(false)
  const [paymentStatus, setPaymentStatus] = useState(professional?.paymentStatus || null)
  // Estado real del pedido controlado por el comercio (Comandera): pending → cooking → ready → completed
  const [orderStatus, setOrderStatus] = useState(professional?.status || 'pending')
  const [workingStartedAt, setWorkingStartedAt] = useState(professional?.workingStartedAt || null)
  const [workingStartedAtMs, setWorkingStartedAtMs] = useState(professional?.workingStartedAtMs || null)
  const [estimatedWorkMinutes, setEstimatedWorkMinutes] = useState(professional?.estimatedWorkMinutes || null)
  const [estimatedWorkLabel, setEstimatedWorkLabel] = useState(professional?.estimatedWorkLabel || null)
  const [showImprevistoModal, setShowImprevistoModal] = useState(false)
  const [showWorkDoneModal, setShowWorkDoneModal]     = useState(false)
  const [finishingWork, setFinishingWork]             = useState(false)
  const [expandedMap, setExpandedMap]                 = useState(false)

  // Sincronizar coordenadas en cuanto estén disponibles en props
  useEffect(() => {
    if (professional?.clientId) setOrderClientId(professional.clientId)
    if (professional?.proId) setOrderProId(professional.proId)
    if (professional?.coords?.lat && professional?.coords?.lng) {
      setClientLoc([professional.coords.lat, professional.coords.lng])
      setMapCenter([professional.coords.lat, professional.coords.lng])
    }
    if (professional?.proCoords?.lat && professional?.proCoords?.lng) {
      setProPos([professional.proCoords.lat, professional.proCoords.lng])
    }
  }, [professional?.clientId, professional?.proId, professional?.coords?.lat, professional?.coords?.lng, professional?.proCoords?.lat, professional?.proCoords?.lng])

  // Audio llegada y notificación
  const arrivingAudioRef    = useRef(null)
  const arrivingSoundPlayed = useRef(false)
  const arrivingTimerRef    = useRef(null)
  const notificationSent    = useRef(false)

  const playArrivingSound = () => {
    if (arrivingSoundPlayed.current) return
    arrivingSoundPlayed.current = true
    try {
      const selectedSound = localStorage.getItem('listo_sound_notif') || 'notification_v3';
      const audio = new Audio(`/audio/${selectedSound}.mp3`)
      audio.volume = 0.7; audio.loop = true
      audio.play().catch(() => {})
      arrivingAudioRef.current = audio
      arrivingTimerRef.current = setTimeout(() => stopArrivingSound(), 30000)
    } catch (e) {}
  }
  const stopArrivingSound = () => {
    if (arrivingTimerRef.current) { clearTimeout(arrivingTimerRef.current); arrivingTimerRef.current = null }
    if (arrivingAudioRef.current) { arrivingAudioRef.current.pause(); arrivingAudioRef.current.currentTime = 0; arrivingAudioRef.current = null }
  }
  useEffect(() => { return () => stopArrivingSound() }, [])

  const vanIcon    = useMemo(() => createVanIcon(vanImg), [])
  const workerIcon = useMemo(() => createWorkerIcon(), [])
  const motoIcon   = useMemo(() => createMotoIcon(), [])
  const intervalRef = useRef(null)

  // Sincronizar con el documento de la orden en Firestore
  useEffect(() => {
    if (!professional?.id) return
    const unsub = onSnapshot(doc(db, 'orders', professional.id), (docSnap) => {
      if (docSnap.exists()) {
        const d = docSnap.data()
        if (d.status) setOrderStatus(d.status)
        if (d.status === 'working') setWorkStatus('working')
        if (d.status === 'done') { setWorkStatus('done'); setShowChat(false) }
        if (d.status === 'cancelled') { setWorkStatus('declined_done'); setShowChat(false) }
        if (d.status === 'arrived' || d.status === 'trato') { setStatus('arrived'); setWorkStatus('awaiting_deal'); stopArrivingSound() }
        if (d.estimatedTime !== undefined) setEta(d.estimatedTime)
        if (d.paymentStatus !== undefined) setPaymentStatus(d.paymentStatus)
        if (d.workingStartedAt !== undefined) setWorkingStartedAt(d.workingStartedAt)
        if (d.workingStartedAtMs !== undefined) setWorkingStartedAtMs(d.workingStartedAtMs)
        if (d.estimatedWorkMinutes !== undefined) setEstimatedWorkMinutes(d.estimatedWorkMinutes)
        if (d.estimatedWorkLabel !== undefined) setEstimatedWorkLabel(d.estimatedWorkLabel)
        
        if (d.clientId) setOrderClientId(d.clientId)
        if (d.proId) setOrderProId(d.proId)

        // Sincronizar coordenadas REALES en tiempo real tanto del cliente como del profesional
        if (d.coords?.lat && d.coords?.lng) {
          setClientLoc([d.coords.lat, d.coords.lng])
        }
        if (d.proCoords?.lat && d.proCoords?.lng) {
          setProPos([d.proCoords.lat, d.proCoords.lng])
        }
      }
    })
    return () => unsub()
  }, [professional?.id])

  // GPS Real del Cliente (basado en UID exacto de la orden, no solo en userRole):
  // Envía su ubicación GPS real a Firestore en tiempo real.
  useEffect(() => {
    if (!isOrderClient || !professional?.id) return
    if (['done', 'cancelled', 'declined_done'].includes(workStatus)) return
    if (!navigator.geolocation) {
      setGpsError(lang === 'es' ? 'Tu navegador no soporta GPS.' : 'Browser does not support GPS.')
      return
    }

    setGpsError(null)
    let lastSaved = 0
    const pushClientCoords = (lat, lng) => {
      setGpsError(null)
      setClientLoc([lat, lng])
      const now = Date.now()
      if (now - lastSaved >= 3000) {
        lastSaved = now
        updateDoc(doc(db, 'orders', professional.id), {
          coords: { lat, lng, updatedAt: now }
        }).catch(() => {})
      }
    }

    const onGeoErr = (err) => {
      if (err?.code === 1) {
        setGpsError(lang === 'es' ? 'Permiso de GPS bloqueado. Actívalo para ubicarte en vivo.' : 'GPS permission denied.')
      }
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => pushClientCoords(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        if (err?.code === 1) { onGeoErr(err); return }
        navigator.geolocation.getCurrentPosition(
          (pos) => pushClientCoords(pos.coords.latitude, pos.coords.longitude),
          onGeoErr,
          { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 }
        )
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    )

    const watcherId = navigator.geolocation.watchPosition(
      (pos) => pushClientCoords(pos.coords.latitude, pos.coords.longitude),
      onGeoErr,
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 3000 }
    )

    return () => {
      try { navigator.geolocation.clearWatch(watcherId) } catch (_) {}
    }
  }, [isOrderClient, professional?.id, workStatus, gpsRetryTick, lang])

  // Alerta y notificación cuando el profesional está a menos de 30 metros del cliente
  useEffect(() => {
    if (!isPickup && isOrderClient && workStatus === 'tracking' && status !== 'arrived' && proPos && hasRealClientLoc) {
      const distance = getDistanceInMeters(clientLoc, proPos)
      if (distance > 0 && distance <= 30) {
        if (!alertDismissed) {
          setShowArrivingAlert(true)
          playArrivingSound()
          
          // Guardar notificación en la base de datos (solo una vez)
          if (!notificationSent.current && professional?.id) {
            notificationSent.current = true
            addDoc(collection(db, 'notificaciones'), {
              userId: auth.currentUser?.uid || 'unknown',
              orderId: professional.id,
              type: 'pro_arriving',
              title: lang === 'es' ? '🚐 ¡Tu profesional está muy cerca!' : '🚐 Your professional is very close!',
              text: lang === 'es' 
                ? `${pro.name} está a menos de 30 metros de tu ubicación.` 
                : `${pro.name} is less than 30 meters away from your location.`,
              read: false,
              icon: '🚐',
              createdAt: serverTimestamp(),
            }).catch(() => {})
          }
        }
      } else {
        setShowArrivingAlert(false)
        setAlertDismissed(false) // Reiniciar cuando el profesional se aleje
      }
    } else {
      setShowArrivingAlert(false)
    }
  }, [clientLoc, proPos, hasRealClientLoc, isOrderClient, workStatus, status, alertDismissed, professional, lang, pro.name])

  // GPS Tracking Real para el Profesional (basado en UID exacto de la orden)
  useEffect(() => {
    if (!isOrderPro || !professional?.id) return
    if (['done', 'cancelled', 'declined_done', 'retreating'].includes(workStatus)) return

    setGpsError(null)
    let watcherId = null
    let lastSent = 0

    const pushProCoords = (latitude, longitude) => {
      setGpsError(null)
      setProPos([latitude, longitude])
      const now = Date.now()
      if (now - lastSent >= 2500) {
        lastSent = now
        updateDoc(doc(db, 'orders', professional.id), {
          proCoords: { lat: latitude, lng: longitude, updatedAt: now }
        }).catch(() => {})
      }
    }

    const onGeoErr = (err) => {
      if (err?.code === 1) {
        setGpsError(lang === 'es' ? 'Permiso de GPS bloqueado. Actívalo para compartir tu ruta.' : 'GPS permission denied.')
      }
    }

    const startTracking = async () => {
      if (Capacitor.isNativePlatform()) {
        try {
          watcherId = await BackgroundGeolocation.addWatcher(
            {
              backgroundMessage: "Tracking activo en camino al cliente.",
              backgroundTitle: "Pedidos Listo - En camino",
              requestPermissions: true,
              stale: false,
              distanceFilter: 5
            },
            (location, error) => {
              if (error) return console.error('BgGeo Error:', error)
              if (!location) return
              pushProCoords(location.latitude, location.longitude)
            }
          )
        } catch (e) {
          console.error("No se pudo iniciar background geolocation", e)
        }
      } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => pushProCoords(pos.coords.latitude, pos.coords.longitude),
          (err) => {
            if (err?.code === 1) { onGeoErr(err); return }
            navigator.geolocation.getCurrentPosition(
              (pos) => pushProCoords(pos.coords.latitude, pos.coords.longitude),
              onGeoErr,
              { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 }
            )
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
        )

        watcherId = navigator.geolocation.watchPosition(
          (pos) => pushProCoords(pos.coords.latitude, pos.coords.longitude),
          onGeoErr,
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 3000 }
        )
      } else {
        setGpsError(lang === 'es' ? 'Tu navegador no soporta GPS.' : 'Browser does not support GPS.')
      }
    }

    startTracking()

    return () => {
      if (watcherId !== null) {
        if (Capacitor.isNativePlatform()) {
          BackgroundGeolocation.removeWatcher({ id: watcherId }).catch(() => {})
        } else if (navigator.geolocation) {
          navigator.geolocation.clearWatch(watcherId)
        }
      }
    }
  }, [isOrderPro, professional?.id, workStatus, gpsRetryTick, lang])

  useEffect(() => {
    if (workStatus !== 'retreating') return
    
    // Generar ruta de retirada dinámica basada en la ubicación del cliente
    // Para no teletransportarse a Santo Domingo si están en otra ciudad
    const baseLoc = clientLoc || proPos || [18.95, -70.16]
    const dynamicRetreatWaypoints = [
      baseLoc,
      [baseLoc[0] + 0.0015, baseLoc[1] + 0.003],
      [baseLoc[0] + 0.0045, baseLoc[1] + 0.007],
      [baseLoc[0] + 0.0085, baseLoc[1] + 0.012],
      [baseLoc[0] + 0.0135, baseLoc[1] + 0.019],
      [baseLoc[0] + 0.0200, baseLoc[1] + 0.028],
    ]

    let idx = 0
    const interval = setInterval(() => {
      idx += 1
      if (idx >= dynamicRetreatWaypoints.length) { clearInterval(interval); setVanVisible(false); setWorkStatus('declined_done'); return }
      setProPos(dynamicRetreatWaypoints[idx])
    }, 1500)
    return () => clearInterval(interval)
  }, [workStatus, clientLoc])

  // ── PRO confirma trato → notifica al cliente ──────────────────────────────
  const [tratoConfirming, setTratoConfirming] = useState(false)

  const handleAccept = async (estMinutes = 60, estLabel = null) => {
    stopArrivingSound()
    const startedNowMs = Date.now()
    const cleanMins = Math.max(10, Math.round(Number(estMinutes) || 60))
    const finalLabel = estLabel || formatWorkDurationLabel(cleanMins, lang)
    const estimatedFinishAtMs = startedNowMs + cleanMins * 60000

    setTratoConfirming(true) // inicia animación
    setWorkingStartedAtMs(startedNowMs)
    setEstimatedWorkMinutes(cleanMins)
    setEstimatedWorkLabel(finalLabel)
    setWorkStatus('working')  // cambia estado — pro y cliente ven ciclo de tiempo trabajando

    try {
      if (professional?.id) {
        await updateDoc(doc(db, 'orders', professional.id), {
          status: 'working',
          workingStartedAt: serverTimestamp(),
          workingStartedAtMs: startedNowMs,
          estimatedWorkMinutes: cleanMins,
          estimatedWorkLabel: finalLabel,
          estimatedFinishAtMs,
          updatedAt: serverTimestamp(),
        })
      }
      // Publicar estado ocupado con temporizador regresivo en el perfil del profesional
      const myProUid = auth.currentUser?.uid || orderProId || professional?.proId
      if (myProUid) {
        updateDoc(doc(db, 'users', myProUid), {
          isBusyWorking: true,
          busyUntilMs: estimatedFinishAtMs,
          busyOrderId: professional?.id || null,
          busyWorkLabel: finalLabel,
        }).catch(() => {})
      }
      const proDisplayName = professional?.proName || auth.currentUser?.displayName || 'El profesional'
      if (professional?.clientId) {
        await addDoc(collection(db, 'notificaciones'), {
          userId:    professional.clientId,
          orderId:   professional?.id || 'unknown',
          type:      'trato_confirmed',
          title:     lang === 'es' ? '🤝 ¡Trato Confirmado!' : '🤝 Deal Confirmed!',
          text:      lang === 'es'
            ? `${proDisplayName} confirmó el trato y ya está trabajando. Tiempo estimado de finalización: ${finalLabel}.`
            : `${proDisplayName} confirmed the deal and started working. Estimated completion time: ${finalLabel}.`,
          read:      false,
          icon:      '🔧',
          createdAt: serverTimestamp(),
        })
      }
    } catch(e) { console.error(e) }

    // Esperar animación y navegar a pedidos
    setTimeout(() => navigate('orders'), 1200)
  }


  const handleFinishWorkFromTracking = async () => {
    if (!professional?.id || finishingWork) return
    setFinishingWork(true)
    try {
      const invoiceNo = `LP-${professional.id.substring(0, 8).toUpperCase()}`
      const nowStr = new Date().toISOString()

      await updateDoc(doc(db, 'orders', professional.id), {
        status: 'done',
        invoiceNo,
        invoiceDate: nowStr,
        facturaGenerada: true,
        finishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })

      await closeCommunicationForOrder({
        ...professional,
        id: professional.id,
        clientId: orderClientId || professional?.clientId || null,
        proId: orderProId || professional?.proId || auth.currentUser?.uid || null,
      })

      // Liberar estado "Profesional ocupado" y quitar temporizador regresivo del perfil
      const myProUid = auth.currentUser?.uid || orderProId || professional?.proId
      if (myProUid) {
        updateDoc(doc(db, 'users', myProUid), {
          isBusyWorking: false,
          busyUntilMs: null,
          busyOrderId: null,
          busyWorkLabel: null,
        }).catch(() => {})
      }

      const targetClient = orderClientId || professional?.clientId
      if (targetClient) {
        const proDisplayName = professional?.proName || auth.currentUser?.displayName || 'El profesional'
        await addDoc(collection(db, 'notificaciones'), {
          userId:    targetClient,
          orderId:   professional.id,
          type:      'job_done',
          title:     lang === 'es' ? '🎉 ¡Listo Patrón! Factura de Servicio' : '🎉 Done Boss! Service Invoice',
          text:      lang === 'es'
            ? `${proDisplayName} ha terminado el trabajo. Tu factura oficial Nº ${invoiceNo} ha sido generada por un monto de ${professional?.price || 'RD$0'}. ¡Toca aquí para ver tu factura y coordinar el pago!`
            : `${proDisplayName} finished the job. Your official invoice Nº ${invoiceNo} has been generated.`,
          read:      false,
          icon:      '🧾',
          invoiceNo,
          createdAt: serverTimestamp(),
        }).catch(() => {})
      }

      setShowChat(false)
      setOrderStatus('done')
      setWorkStatus('done')
      setShowWorkDoneModal(false)
    } catch (e) {
      console.error('Error finalizando trabajo desde TrackingPage:', e)
    } finally {
      setFinishingWork(false)
    }
  }

  const handleDecline = () => {
    stopArrivingSound()
    if (professional?.id) {
      updateDoc(doc(db, 'orders', professional.id), { status: 'cancelled' }).catch(() => {})
    }
    setWorkStatus('retreating')
    setProPos(RETREAT_WAYPOINTS[0])
  }

  const canCommunicate = Boolean(
    pro.uid &&
    !['done', 'declined_done', 'retreating'].includes(workStatus) &&
    isOrderActiveForCommunication({ ...professional, status: orderStatus })
  )

  const statusInfo = {
    on_way:   { label: isOrderPro ? (lang==='es'?'En ruta':'En route') : (lang==='es'?'En camino':'On the way'),   color:'#F26000', icon:'🚐' },
    arriving: { label: lang==='es'?'¡Llegando!':'Arriving!',   color:'#FF8533', icon:'⚡' },
    arrived:  { label: lang==='es'?'¡Llegó!':'Arrived!',       color:'#3DBA74', icon:'✅' },
  }
  const current        = statusInfo[status] || statusInfo['on_way']
  const getStatusIcon  = () => ({ working:'🔧', awaiting_deal:'🤝', retreating:'🚐', declined_done:'❌', done:'🎉' }[workStatus] || current.icon)
  const getStatusColor = () => ({ working:'#0EA5E9', awaiting_deal:'#059669', retreating:'#EF4444', declined_done:'#EF4444', done:'#10B981' }[workStatus] || current.color)
  const getStatusLabel = () => ({
    working:       lang==='es'?'🔧 Trabajando':'🔧 Working',
    awaiting_deal: lang==='es'?'🤝 Cerrando trato...':'🤝 Closing deal...',
    retreating:    lang==='es'?'🚐 Retirándose...':'🚐 Leaving...',
    declined_done: lang==='es'?'❌ Trato declinado':'❌ Deal declined',
    done:          lang==='es'?'🎉 ¡Trabajo completado!':'🎉 Work completed!',
  }[workStatus] || current.label)

  const getStatusDesc = () => {
    const n = pro.name && pro.name !== 'undefined' ? pro.name : (lang==='es'?'El profesional':'The professional')
    return ({
      working:       isOrderPro ? (lang==='es'?'Trabajando en el área':'Working on site') : (lang==='es'?'Realizando la labor acordada en tu ubicación':'Performing the agreed service'),
      awaiting_deal: isOrderPro
        ? (lang==='es'?'Confirma el trato para comenzar a trabajar':'Confirm the deal to start working')
        : (lang==='es'?`${n} está acordando los detalles del trabajo`:`${n} is closing the deal`),
      retreating:    isOrderPro ? (lang==='es'?'Te retiras del lugar':'Leaving the location') : (lang==='es'?'El profesional está saliendo de tu ubicación':'Professional is leaving your location'),
      declined_done: isOrderPro ? (lang==='es'?'Trato declinado. Van retirándose.':'Deal declined. Van retreating.') : (lang==='es'?'El trato fue declinado. La van se retiró.':'Deal was declined. The van left.'),
      done:          lang==='es'?'¡El servicio fue completado exitosamente!':'Service completed successfully!',
    }[workStatus] || (
      status==='arrived'  ? (isOrderPro ? (lang==='es'?'Llegaste a la ubicación del cliente':'You arrived at the client location') : (lang==='es'?`${n} ha llegado a tu ubicación`:`${n} has arrived`)) :
      status==='arriving' ? (isOrderPro ? (lang==='es'?'Tú estás llegando al destino':'You are arriving at the destination') : (lang==='es'?'¡Tu profesional está a la vuelta!':'Just around the corner!')) :
      (isOrderPro ? (lang==='es'?`Te diriges hacia la ubicación de ${n}`:`Heading to ${n}'s location`) : (lang==='es'?`${n} está en camino`:`${n} is on the way`))
    ))
  }

  const flowSteps = isDelivery ? [
    { key:'confirmed', labelEs:'Confirmado', labelEn:'Confirmed' },
    { key:'preparing', labelEs:'En preparación', labelEn:'Preparing' },
    { key:'onway',     labelEs: isPickup ? 'Listo para retirar 🛍️' : 'En camino 🛵', labelEn: isPickup ? 'Ready for pickup 🛍️' : 'On the way 🛵' },
    { key:'done',      labelEs: isPickup ? 'Retirado 🎉' : 'Entregado 🎉', labelEn: isPickup ? 'Picked up 🎉' : 'Delivered 🎉' },
  ] : [
    { key:'confirmed', labelEs:'Confirmado', labelEn:'Confirmed' },
    { key:'onway',     labelEs:'En camino',  labelEn:'On the way' },
    { key:'arrived',   labelEs:'Llegó',      labelEn:'Arrived' },
    { key:'trato',     labelEs:'Acuerdo',    labelEn:'Agreement' },
    { key:'working',   labelEs:'Trabajando', labelEn:'Working' },
    { key:'done',      labelEs:'Listo',      labelEn:'Done' },
  ]
  // Paso del delivery según lo que marca el comercio (no avanza solo)
  const deliveryStep = (() => {
    const s = (orderStatus || '').toLowerCase()
    if (['completed', 'done', 'delivered', 'entregado'].includes(s)) return 3
    if (['ready', 'on_way', 'onway', 'picked_up', 'en_camino', 'dispatched'].includes(s)) return 2
    if (['cooking', 'preparing', 'accepted', 'en_preparacion'].includes(s)) return 1
    return 0
  })()
  const riderOnTheWay = !isDelivery || (deliveryStep === 2 && !isPickup)

  const currentFlowIdx = () => {
    if (isDelivery) return deliveryStep
    return workStatus==='done'?5:workStatus==='working'?4:workStatus==='awaiting_deal'?3:status==='arrived'?2:1
  }

  return (
    <div className={`tracking-page ${expandedMap ? 'map-maximized' : ''}`}>
      <div className="tracking-header">
        <button className="tracking-back" onClick={() => navigate('orders')}>←</button>
        <div>
          <h2 className="tracking-title">{lang==='es'?'Seguimiento en vivo':'Live tracking'}</h2>
          <p className="tracking-sub">{lang==='es'?'Actualizado en tiempo real':'Updated in real time'}</p>
        </div>
        <div className="tracking-live-badge"><span className="live-dot" />LIVE</div>
      </div>

      <div className="tracking-map-wrap">
        {showArrivingAlert && (
          <div className="arriving-alert-box">
            <span className="arriving-alert-bell">🔔</span>
            <div style={{ flex: 1 }}>
              <p className="arriving-alert-title">
                <span className="arriving-alert-dot" />
                {lang === 'es' ? '¡REPARTIDOR CERCA!' : 'RIDER NEARBY!'}
              </p>
              <p className="arriving-alert-desc">
                {lang === 'es' ? 'El repartidor está a menos de 30 metros de tu ubicación.' : 'The rider is less than 30 meters away.'}
              </p>
            </div>
            <button 
              className="arriving-alert-close"
              onClick={() => { setAlertDismissed(true); stopArrivingSound(); }}
            >
              ✕
            </button>
          </div>
        )}
        <MapContainer center={mapCenter} zoom={17} className="tracking-map" zoomControl={false} attributionControl={false}>
          <MapResizer expandedMap={expandedMap} />
          <MapBoundsFitter pos1={clientLoc} pos2={riderOnTheWay ? proPos : null} />
          <MapControls clientLoc={clientLoc} proPos={riderOnTheWay ? proPos : null} />
          <TileLayer 
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
            keepBuffer={4}
            updateWhenIdle={false}
            attribution='&copy; OpenStreetMap'
          />
          {hasRealClientLoc && (
            <Marker position={clientLoc} icon={clientIcon}>
              <Popup>{lang==='es'?'Tu ubicación de entrega':'Your delivery location'}</Popup>
            </Marker>
          )}
          {vanVisible && riderOnTheWay && proPos && (
            <SmoothMarker 
              targetPos={proPos} 
              icon={isDelivery ? motoIcon : (workStatus==='working'?workerIcon:vanIcon)} 
              visible={vanVisible} 
              isVan={!isDelivery && workStatus!=='working'} 
              faceTarget={workStatus==='retreating' ? null : (hasRealClientLoc ? clientLoc : null)}
            >
              <Popup>{pro.name}</Popup>
            </SmoothMarker>
          )}
          {workStatus === 'tracking' && riderOnTheWay && proPos && hasRealClientLoc && (
            <>
              {/* Resplandor suave de la ruta para destacar avenidas */}
              <Polyline 
                positions={[proPos, clientLoc]} 
                color="#F26000" 
                weight={8} 
                opacity={0.3} 
                lineCap="round"
              />
              {/* Línea vibrante de navegación */}
              <Polyline 
                positions={[proPos, clientLoc]} 
                color="#F26000" 
                weight={5} 
                opacity={0.95} 
                dashArray="8, 10" 
                lineCap="round"
              />
            </>
          )}
        </MapContainer>
        {/* Indicador en vivo de distancia real o botón para activar GPS si falta permiso */}
        {!isPickup && (
          <div style={{
            position: 'absolute',
            bottom: 12,
            left: 12,
            right: 12,
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            pointerEvents: 'none',
          }}>
            <div style={{
              background: gpsError ? 'rgba(185, 28, 28, 0.94)' : 'rgba(15, 23, 42, 0.9)',
              color: '#FFFFFF',
              padding: '7px 13px',
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 800,
              boxShadow: '0 4px 12px rgba(0,0,0,0.28)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              pointerEvents: 'auto',
            }}>
              {gpsError ? (
                <>
                  <span>⚠️</span>
                  <span>{gpsError}</span>
                  <button
                    type="button"
                    onClick={() => setGpsRetryTick(t => t + 1)}
                    style={{ background: '#fff', color: '#B91C1C', border: 'none', borderRadius: 999, padding: '2px 8px', fontSize: 11, fontWeight: 900, cursor: 'pointer' }}
                  >
                    {lang === 'es' ? 'Reintentar' : 'Retry'}
                  </button>
                </>
              ) : proPos && hasRealClientLoc ? (() => {
                const dMeters = Math.round(getDistanceInMeters(clientLoc, proPos))
                const distLabel = dMeters < 1000 ? `${dMeters} m` : `${(dMeters / 1000).toFixed(2)} km`
                return <><span>📡</span><span>{lang === 'es' ? `GPS en vivo · Distancia: ${distLabel}` : `Live GPS · Distance: ${distLabel}`}</span></>
              })() : !hasRealClientLoc ? (
                <><span>📡</span><span>{lang === 'es' ? 'Esperando GPS real del cliente...' : 'Waiting for client live GPS...'}</span></>
              ) : (
                <><span>📡</span><span>{lang === 'es' ? 'Esperando GPS real del profesional...' : 'Waiting for pro live GPS...'}</span></>
              )}
            </div>
          </div>
        )}
        {/* ETA solo se muestra en la tarjeta de estado (no duplicado sobre el mapa) */}
      </div>

      <div className="tracking-card">
        <button 
          type="button" 
          className="map-expand-bar"
          onClick={() => setExpandedMap(!expandedMap)}
          title={expandedMap ? 'Mostrar detalles' : 'Ampliar mapa'}
        >
          <span className="map-expand-pill">
            {expandedMap ? '📋 Ver detalles del pedido' : '🗺️ Ver más mapa'}
          </span>
        </button>
        {workStatus !== 'working' && (
          <div className="tracking-status-bar"
            style={{ background:getStatusColor()+'15', borderColor:getStatusColor()+'30' }}>
            <span className="status-icon">{isPickup ? '🛍️' : isDelivery ? '🛵' : getStatusIcon()}</span>
            <div style={{ flex:1 }}>
              <p className="status-label" style={{ color:getStatusColor() }}>{isPickup
                ? ['⏳ Esperando que el comercio acepte', '👨‍🍳 Tu pedido se está preparando', '🛍️ ¡Listo para retirar!', '🎉 ¡Pedido Retirado!'][deliveryStep]
                : isDelivery ? (lang==='es'
                ? ['⏳ Esperando que el comercio acepte', '👨‍🍳 Tu pedido se está preparando', '🛵 Repartidor en Camino', '🎉 ¡Pedido Entregado!'][deliveryStep]
                : ['⏳ Waiting for the store', '👨‍🍳 Preparing your order', '🛵 Rider on the way', '🎉 Delivered!'][deliveryStep]) : getStatusLabel()}</p>
              <p className="status-desc">{isPickup
                ? [`${professional?.storeName || 'El comercio'} recibió tu pedido`, `Te avisaremos cuando esté listo en el mostrador`, `Pasa por ${professional?.storeName || 'el local'} y da tu PIN en caja`, 'Gracias por pedir con Pedidos Listo'][deliveryStep]
                : isDelivery ? (lang==='es'
                ? [`${professional?.storeName || 'El comercio'} recibió tu pedido y lo confirmará en breve`, `${professional?.storeName || 'El comercio'} está preparando tu pedido`, `Tu pedido va en camino con ${pro.name}`, 'Gracias por pedir con Pedidos Listo'][deliveryStep]
                : ['The store will confirm shortly', 'The store is preparing your order', `On the way with ${pro.name}`, 'Thanks for ordering'][deliveryStep]) : getStatusDesc()}</p>
            </div>
            {workStatus==='tracking' && status!=='arrived' && riderOnTheWay && (
              <div className="eta-countdown"><span className="eta-number">{eta}</span><span className="eta-unit">min</span></div>
            )}
          </div>
        )}

        {/* ── PEDIDOS YA: PIN DE SEGURIDAD ── */}
        {isDelivery && (
          <div style={{
            background: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 100%)',
            color: '#FFFFFF',
            borderRadius: '18px',
            padding: '14px 18px',
            margin: '14px 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 8px 24px rgba(30, 27, 75, 0.25)',
            border: '1.5px solid rgba(255, 255, 255, 0.12)'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '900', letterSpacing: '1px', textTransform: 'uppercase', color: '#A5B4FC' }}>
                <span>🔒 PIN DE SEGURIDAD</span>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#E0E7FF' }}>
                {isPickup ? 'Dile este PIN en caja al retirar tu pedido' : 'Dile este PIN al repartidor al recibir tu pedido'}
              </p>
            </div>
            <div style={{
              background: '#FFFFFF',
              color: '#1E1B4B',
              padding: '6px 16px',
              borderRadius: '12px',
              fontSize: '22px',
              fontWeight: '900',
              letterSpacing: '3px',
              fontFamily: 'monospace',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
            }}>
              {pinOTP}
            </div>
          </div>
        )}

        {/* ── DETALLE DE PRODUCTOS & DIRECCIÓN ── */}
        {isDelivery && (
          <div style={{
            background: '#F8FAFC',
            borderRadius: '16px',
            padding: '14px 16px',
            marginBottom: '14px',
            border: '1.5px solid #E2E8F0'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: '900', color: '#64748B', textTransform: 'uppercase' }}>
                {isPickup ? '🛍️ Retiro en el Local' : '📍 Entrega en Domicilio'}
              </span>
              <span style={{ fontSize: '11px', fontWeight: '800', background: '#ECFDF5', color: '#059669', padding: '3px 8px', borderRadius: '10px' }}>
                {paymentMethod === 'efectivo' ? '💵 Efectivo' : paymentMethod === 'tarjeta' ? '💳 Tarjeta' : '🏦 Transferencia'}
              </span>
            </div>

            <p style={{ margin: '0 0 3px', fontSize: '13px', fontWeight: '800', color: '#1E293B' }}>
              {deliveryAddress}
            </p>
            {deliveryNotes && (
              <p style={{ margin: '0 0 8px', fontSize: '12px', color: '#64748B' }}>
                📝 {deliveryNotes}
              </p>
            )}

            {items.length > 0 && (
              <div style={{ borderTop: '1px dashed #CBD5E1', paddingTop: '8px', marginTop: '8px' }}>
                {items.map((it, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#334155', marginBottom: '3px' }}>
                    <span>{it.qty || 1}x {it.name}</span>
                    <span style={{ fontWeight: '700' }}>RD$ {((it.price || 0) * (it.qty || 1)).toLocaleString()}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: '900', color: 'var(--mamey)', marginTop: '8px', borderTop: '1px solid #E2E8F0', paddingTop: '6px' }}>
                  <span>Total Pedido:</span>
                  <span>{orderTotal}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Trato: SOLO el profesional contratado ve botones; quien contrata solo ve espera ── */}
        {(workStatus==='awaiting_deal' || tratoConfirming) && isOrderPro && (
          <div style={{ transition:'all 1.1s cubic-bezier(.4,0,.2,1)', transform:tratoConfirming?'scale(0.05) translateY(200px)':'scale(1) translateY(0)', opacity:tratoConfirming?0:1, transformOrigin:'center bottom' }}><TratoScreenPro lang={lang} proName={pro.name} onAccept={handleAccept} onDecline={handleDecline} /></div>
        )}
        {workStatus==='awaiting_deal' && !isOrderPro && (
          <TratoScreenUser lang={lang} proName={pro.name} />
        )}

        {workStatus==='working' && (
          <WorkingAnimation
            lang={lang}
            startedAt={workingStartedAt}
            startedAtMs={workingStartedAtMs}
            estimatedWorkMinutes={estimatedWorkMinutes}
            estimatedWorkLabel={estimatedWorkLabel}
          />
        )}
        {workStatus==='retreating' && <VanRetreatAnimation lang={lang} />}

        {workStatus==='declined_done' && (
          <div className="declined-screen fade-up">
            <div className="declined-icon">❌</div>
            <p className="declined-title">{lang==='es'?'Trato declinado':'Deal declined'}</p>
            <p className="declined-sub">{lang==='es'?'La van de Listo se ha retirado de tu ubicación.':'The Listo van has left your location.'}</p>
            <button className="declined-btn" onClick={() => navigate('search')}>{lang==='es'?'Buscar otro profesional':'Find another professional'}</button>
          </div>
        )}

        {!['declined_done'].includes(workStatus) && (
          <>
            <div className="tracking-pro-info">
              <div className="tracking-pro-left">
                <div className="tracking-avatar" style={{ background:pro.color }}>{pro.avatar}</div>
                <div>
                  <p className="tracking-pro-name">{pro.name}</p>
                  <p className="tracking-pro-cat">{isOrderPro ? (lang==='es'?'Cliente':'Client') : pro.category}</p>
                  {!isOrderPro && <div className="tracking-pro-rating">★ {pro.rating}<span className="tracking-verified">✓ {lang==='es'?'Verificado':'Verified'}</span></div>}
                </div>
              </div>
              <div className="tracking-pro-actions" style={{ display: 'flex', gap: '6px' }}>
                <button 
                  className="track-action-btn" 
                  onClick={() => {
                    const url = getGoogleCalendarUrl({
                      title: `Servicio con ${pro.name} (${pro.category})`,
                      description: `Cita de servicio reservada en Listo Patrón con ${pro.name}.`,
                      location: 'República Dominicana'
                    })
                    window.open(url, '_blank')
                  }}
                  title="Guardar en Google Calendar"
                  style={{ background: '#EFF6FF', color: '#2563EB', border: '1px solid #BFDBFE' }}
                >
                  📅
                </button>
                <button 
                  className="track-action-btn" 
                  onClick={() => setShowImprevistoModal(true)}
                  title="Asistencia & Garantía 24/7"
                  style={{ background: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA', fontWeight: 'bold' }}
                >
                  🛡️
                </button>
                {canCommunicate && (
                  <>
                    <button
                      className="track-action-btn call"
                      title={lang === 'es' ? 'Llamada de voz en la app' : 'In-app voice call'}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      onClick={() => startInAppCall({
                        targetUid: pro.uid,
                        targetName: pro.name,
                        targetPhoto: pro.photoURL,
                        callType: 'audio',
                        orderId: professional?.id || null,
                      })}
                    ><PhoneCallIcon size={18} color="#059669" /></button>
                    <button
                      className="track-action-btn"
                      title={lang === 'es' ? 'Videollamada en la app' : 'In-app video call'}
                      style={{ background: 'linear-gradient(135deg, #EFF6FF, #DBEAFE)', color: '#1D4ED8', border: '1px solid #93C5FD', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      onClick={() => startInAppCall({
                        targetUid: pro.uid,
                        targetName: pro.name,
                        targetPhoto: pro.photoURL,
                        callType: 'video',
                        orderId: professional?.id || null,
                      })}
                    ><VideoCameraIcon size={19} color="#1D4ED8" /></button>
                    <button
                      className="track-action-btn chat"
                      title={lang === 'es' ? 'Chat y notas de voz' : 'Chat & voice notes'}
                      onClick={() => setShowChat(true)}
                    >💬</button>
                  </>
                )}
              </div>
            </div>

            {/* Banner de Garantía & Asistencia 24/7 */}
            <div 
              style={{
                display: 'flex',
                alignItems: 'center',
                justify: 'space-between',
                background: 'linear-gradient(135deg, #FEF2F2 0%, #FFF1F2 100%)',
                border: '1.5px solid #FECACA',
                borderRadius: '16px',
                padding: '12px 14px',
                margin: '14px 0 10px',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '24px' }}>🛡️</span>
                <div>
                  <p style={{ margin: 0, fontSize: '13px', fontWeight: 900, color: '#991B1B' }}>
                    {lang === 'es' ? 'Soporte & Mediación 24/7' : '24/7 Support & Mediation'}
                  </p>
                  <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#7F1D1D' }}>
                    {lang === 'es' ? 'Asistencia en vivo ante cualquier imprevisto' : 'Live assistance for any situation'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowImprevistoModal(true)}
                style={{
                  background: '#DC2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '8px 12px',
                  fontSize: '12px',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 4px 10px rgba(220, 38, 38, 0.3)',
                  whiteSpace: 'nowrap'
                }}
              >
                🚨 {lang === 'es' ? 'Reportar' : 'Report'}
              </button>
            </div>

            <div className="tracking-steps">
              {flowSteps.map((step, i) => (
                <div key={step.key} className={`track-step ${currentFlowIdx()>=i?'done':''}`}>
                  <div className="track-step-dot" />
                  {i<flowSteps.length-1 && <div className="track-step-line" />}
                  <span className="track-step-label">{lang==='es'?step.labelEs:step.labelEn}</span>
                </div>
              ))}
            </div>

            {/* ── Acciones de tracking EXCLUSIVAS para el Profesional contratado (NUNCA para el cliente) ── */}
            {workStatus==='tracking' && isOrderPro && !isDelivery && status !== 'arrived' && (
              <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
                <button onClick={async () => {
                   let nextEta = eta + 10;
                   if (nextEta > 90) nextEta = 10;
                   setEta(nextEta);
                   try { await updateDoc(doc(db, 'orders', professional.id), { estimatedTime: nextEta }) } catch {}
                }} style={{ padding:'14px 10px', borderRadius:14, border:'2px solid #F26000', background:'transparent', color:'#F26000', fontWeight:800, fontSize:14, cursor:'pointer', transition:'all 0.2s', minWidth: 90 }}>⏱️ {lang==='es'?'+10m':'+10m'}</button>
                
                <button onClick={async () => {
                   try { await updateDoc(doc(db, 'orders', professional.id), { status: 'arrived' }) } catch {}
                   setStatus('arrived'); setWorkStatus('awaiting_deal'); stopArrivingSound()
                }} style={{ flex:1, padding:14, borderRadius:14, border:'none', background:'#F26000', color:'#fff', fontWeight:900, fontSize:15, boxShadow:'0 8px 30px rgba(242,96,0,0.4)', cursor:'pointer', animation: 'timerPulse 2s infinite' }}>✅ {lang==='es'?'¡Llegué a la ubicación!':'I arrived!'}</button>
              </div>
            )}

            {/* ── Trabajando: botón ¡Listo Patrón! siempre disponible para el Pro aunque haya tiempo estimado ── */}
            {workStatus==='working' && isOrderPro && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowWorkDoneModal(true)}
                  style={{
                    width: '100%',
                    padding: '16px 18px',
                    borderRadius: 16,
                    border: 'none',
                    background: 'linear-gradient(135deg, #F26000 0%, #EA580C 100%)',
                    color: '#FFFFFF',
                    fontWeight: 900,
                    fontSize: 16.5,
                    cursor: 'pointer',
                    boxShadow: '0 8px 24px rgba(242, 96, 0, 0.42)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    letterSpacing: 0.3,
                  }}
                >
                  <span>✅</span>
                  <span>{lang === 'es' ? '¡Listo Patrón! · Trabajo finalizado' : 'Done Boss! · Job finished'}</span>
                </button>
                <p style={{ margin: 0, fontSize: 11.5, color: '#64748B', textAlign: 'center', fontWeight: 600 }}>
                  {lang === 'es'
                    ? 'Presiona este botón en cualquier momento al terminar el servicio.'
                    : 'Press this button anytime once you finish the service.'}
                </p>
              </div>
            )}
            {workStatus==='working' && !isOrderPro && (
              <div className="tracking-info-box" style={{ background:'#F0FDF4', padding:16, borderRadius:12, textAlign:'center', border:'1px dashed #34D399' }}>
                <p style={{ margin:0, fontSize:14, color:'#065F46', fontWeight:700 }}>
                  {lang==='es'?'🔧 El profesional está trabajando. Te notificaremos cuando termine.':'🔧 Professional is working. We will notify you when done.'}
                </p>
              </div>
            )}

            {workStatus==='done' && !isOrderPro && (
              <div className="tracking-done-actions">
                {['approved', 'pending_cash', 'paid', 'verifying'].includes(paymentStatus) ? (
                  <button className="tracking-flow-btn pay-btn" style={{ background: '#94A3B8', cursor: 'not-allowed' }} disabled>
                    💳 {lang==='es'?'Trabajo Pago':'Work Paid'}
                  </button>
                ) : (
                  <button className="tracking-flow-btn pay-btn" onClick={() => navigate('payment', professional)}>
                    💳 {lang==='es'?'Pagar ahora':'Pay now'}
                  </button>
                )}
              </div>
            )}

            {workStatus==='done' && isOrderPro && (
              <div className="tracking-done-actions">
                <div className="tracking-info-box" style={{ background:'#ECFDF5', padding:16, borderRadius:12, textAlign:'center', border:'1px dashed #34D399', color:'#065F46' }}>
                  <p style={{ margin:0, fontSize:15, fontWeight:'bold' }}>{lang==='es'?'🎉 ¡Trabajo Completado!':'🎉 Work Completed!'}</p>
                  <p style={{ margin:'4px 0 0', fontSize:13 }}>{lang==='es'?'Esperando que el cliente realice el pago.':'Waiting for client to process payment.'}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {showChat && canCommunicate && (
        <FloatingChat
          otherUid={pro.uid}
          otherName={pro.name}
          otherColor={pro.color}
          otherPhoto={pro.photoURL}
          orderId={professional?.id || null}
          lang={lang}
          onClose={() => setShowChat(false)}
          zIndex={5000}
        />
      )}

      {showWorkDoneModal && isOrderPro && (
        <div
          onClick={() => !finishingWork && setShowWorkDoneModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.68)',
            zIndex: 1000000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: 24,
              padding: '28px 22px 22px',
              width: '100%',
              maxWidth: 380,
              textAlign: 'center',
              boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={() => !finishingWork && setShowWorkDoneModal(false)}
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: 'none',
                background: '#F1F5F9',
                color: '#475569',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
            <div style={{ fontSize: 54, marginBottom: 10 }}>🔧</div>
            <h3 style={{ fontSize: 20, fontWeight: 900, color: '#1A1A2E', margin: '0 0 6px' }}>
              {lang === 'es' ? '¿Terminaste el trabajo?' : 'Did you finish the job?'}
            </h3>
            <p style={{ fontSize: 13.5, color: '#475569', margin: '0 0 6px', fontWeight: 700 }}>{pro.name}</p>
            <p style={{ fontSize: 12, color: '#64748B', margin: '0 0 22px', lineHeight: 1.45 }}>
              {lang === 'es'
                ? 'Al confirmar se cerrará el contrato, se enviará la factura al cliente y se deshabilitarán los mensajes, audios y llamadas.'
                : 'Confirming will close the contract, send the invoice to the client, and disable messages, audio and calls.'}
            </p>
            <button
              type="button"
              disabled={finishingWork}
              onClick={handleFinishWorkFromTracking}
              style={{
                width: '100%',
                padding: 16,
                borderRadius: 14,
                background: 'linear-gradient(135deg, #F26000, #EA580C)',
                color: '#FFFFFF',
                border: 'none',
                fontWeight: 900,
                fontSize: 17,
                cursor: finishingWork ? 'wait' : 'pointer',
                boxShadow: '0 6px 20px rgba(242,96,0,0.38)',
                marginBottom: 10,
              }}
            >
              {finishingWork ? '...' : `✅ ${lang === 'es' ? '¡Listo Patrón!' : 'Done Boss!'}`}
            </button>
            <button
              type="button"
              disabled={finishingWork}
              onClick={() => setShowWorkDoneModal(false)}
              style={{
                width: '100%',
                padding: 13,
                borderRadius: 14,
                background: '#F1F5F9',
                border: 'none',
                color: '#475569',
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {lang === 'es' ? 'Seguir trabajando' : 'Keep working'}
            </button>
          </div>
        </div>
      )}

      {showImprevistoModal && (
        <ImprevistoModal 
          lang={lang} 
          onClose={() => setShowImprevistoModal(false)} 
          orderInfo={professional} 
          proName={pro.name} 
        />
      )}
    </div>
  )
}