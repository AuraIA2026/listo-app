import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { signOut } from 'firebase/auth'
import { doc, getDoc, onSnapshot, getDocs, collection, query, where, updateDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from './firebase'
import { useUserData, hasUserProfilePhoto } from './useUserData'
import QuickPhotoModal from './components/QuickPhotoModal'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'

import HomePage from './pages/HomePage'
import ServicesPage from './pages/ServicesPage'
import SearchPage from './pages/SearchPage'
import OrdersPage from './pages/OrdersPage'
import ProfilePage from './pages/ProfilePage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ChatPage from './pages/ChatPage'
import BookingPage from './pages/BookingPage'
import TrackingPage from './pages/TrackingPage'
import PaymentPage from './pages/PaymentPage'
import ProfessionalProfilePage from './pages/ProfessionalProfilePage'
const ClientProfilePage = lazy(() => import('./pages/ClientProfilePage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const WorkDonePage = lazy(() => import('./pages/WorkDonePage'))
import Navbar from './components/Navbar'
import BottomNav from './components/BottomNav'
import SplashScreen from './components/SplashScreen'
// import TutorialTour           from './components/TutorialTour'
// import ProTutorialSystem        from './components/ProTutorialSystem'
import { ExoticOrderNotification, OrderDetailsModal } from './pages/OrdersPage'
const LocalesPage = lazy(() => import('./locales/LocalesPage'))
const LocalDetalle = lazy(() => import('./locales/LocalDetalle'))
const CrearLocal = lazy(() => import('./locales/CrearLocal'))   // ✅ AGREGADO
const EditarLocal = lazy(() => import('./locales/EditarLocal'))
const MandamePage = lazy(() => import('./pages/MandamePage'))
const NotificacionPage = lazy(() => import('./pages/Notificacionpage'))
const PoliciesPage = lazy(() => import('./pages/PoliciesPage'))
const LandingPage = lazy(() => import('./pages/LandingPage'))
const ShopPage = lazy(() => import('./pages/ShopPage'))
import PwaInstallBanner from './components/PwaInstallBanner'
import NotificationPermissionBanner from './components/NotificationPermissionBanner'
import InAppCallManager from './components/InAppCallManager'
import { reopenCommunicationForOrder, closeCommunicationForOrder } from './utils/activeContractGuard'
import { sendBrowserNotification, playNotificationChime } from './utils/notifications'
import logoBlanco from './assets/logo-blanco.png'
import './App.css'

const TOUR_KEY = 'listo_tour_done'
const PAGES_WITH_BOTTOM_NAV = ['home', 'services', 'search', 'orders', 'profile', 'workdone', 'locales', 'chat', 'mandame']
const PAGES_WITH_TOP_NAV = ['login', 'register']

/* ── Modal Mensaje Bono/Regalo ───────────────────────────────────────────── */
function BonusMessageModal({ bonus, userId, onClose }) {
  const [closing, setClosing] = useState(false);

  const handleClose = async () => {
    setClosing(true);
    if (userId) {
      try {
        await updateDoc(doc(db, 'users', userId), { bonusMessage: null });
      } catch (e) {
        console.error('Error limpiando bonus', e);
      }
    }
    setTimeout(onClose, 300);
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 99999,
      background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
      opacity: closing ? 0 : 1, transition: 'opacity 0.3s'
    }}>
      <div style={{
        width: '100%', maxWidth: '360px', borderRadius: '24px', padding: '32px 24px',
        background: 'linear-gradient(135deg, #1A1A2E, #2A2A4A)', border: '2px solid #F26000',
        boxShadow: '0 20px 40px rgba(0,0,0,0.5)', textAlign: 'center',
        transform: closing ? 'scale(0.9)' : 'scale(1)', transition: 'transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
      }}>
        <span style={{ fontSize: '64px', display: 'block', marginBottom: '16px' }}>🎁</span>
        <h2 style={{ color: '#FFF', margin: '0 0 12px', fontSize: '24px', fontWeight: '900' }}>¡Tienes un Regalo!</h2>
        <p style={{ color: '#E2E8F0', fontSize: '15px', lineHeight: '1.5', margin: '0 0 24px' }}>
          {bonus?.message || 'Has recibido un bono especial de la administración.'}
        </p>
        <div style={{ background: 'rgba(242,96,0,0.15)', border: '1px dashed #F26000', borderRadius: '16px', padding: '16px', marginBottom: '24px' }}>
          <p style={{ margin: 0, color: '#FFF', fontSize: '18px', fontWeight: 'bold' }}>
            +{bonus?.amount || 0} Contratos 📄
          </p>
        </div>
        <button
          onClick={handleClose}
          style={{
            width: '100%', padding: '16px', borderRadius: '14px', border: 'none',
            background: 'linear-gradient(135deg, #F26000, #FF8C42)', color: '#fff',
            fontSize: '16px', fontWeight: '800', cursor: 'pointer',
            boxShadow: '0 8px 16px rgba(242,96,0,0.3)'
          }}
        >
          ¡Aceptar Regalo!
        </button>
      </div>
    </div>
  );
}

/* ── Banner mensaje / notificación estilo WhatsApp con Logo Oficial ───────── */
function ChatMessageBanner({ sender, senderPhoto, title, text, actionLabel, accentColor = '#F26000', isDelivery = false, onClose, onClick }) {
  useEffect(() => {
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]) } catch (e) { }
    const t = setTimeout(onClose, 6500)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line

  const initial = sender ? sender.substring(0, 2).toUpperCase() : 'LP'

  return (
    <>
      <style>{`
        @keyframes bannerSlideDown {
          from { transform: translateX(-50%) translateY(-120%) scale(0.95); opacity: 0; }
          to   { transform: translateX(-50%) translateY(0)     scale(1);    opacity: 1; }
        }
      `}</style>
      <div onClick={onClick} style={{
        position: 'fixed', top: 'max(calc(env(safe-area-inset-top, 0px) + 14px), 14px)', left: '50%',
        transform: 'translateX(-50%)',
        width: 'calc(100% - 28px)', maxWidth: 440,
        background: 'rgba(20, 20, 35, 0.96)',
        backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        color: '#fff',
        borderRadius: 20, padding: '12px 15px',
        display: 'flex', flexDirection: 'column', gap: 9,
        border: `1.5px solid ${accentColor}88`,
        boxShadow: '0 14px 38px rgba(0,0,0,0.42), 0 0 20px rgba(242,96,0,0.2)',
        zIndex: 999999, cursor: 'pointer',
        animation: 'bannerSlideDown .42s cubic-bezier(.32,1.25,.5,1)',
      }}>
        {/* Cabecera estilo WhatsApp con el logo de la app */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <img src="/logo-mamey.png" alt={isDelivery ? 'Pedidos Listo' : 'Listo Patrón'} style={{ width: 19, height: 19, borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.45)' }} />
            <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.6px', color: '#FF8533', textTransform: 'uppercase' }}>
              {isDelivery ? 'PEDIDOS LISTO' : 'LISTO PATRÓN'}
            </span>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', fontWeight: 600 }}>• ahora</span>
          </div>
          <button onClick={e => { e.stopPropagation(); onClose() }} style={{
            background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff',
            borderRadius: '50%', width: 25, height: 25, cursor: 'pointer', fontSize: 12,
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>✕</button>
        </div>

        {/* Cuerpo: Avatar + Insignia del Logo de la App + Mensaje */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ position: 'relative', width: 48, height: 48, flexShrink: 0 }}>
            {senderPhoto ? (
              <img src={senderPhoto} alt={sender} style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', border: `2px solid ${accentColor}` }} />
            ) : (
              <div style={{
                width: 48, height: 48, borderRadius: '50%',
                background: `linear-gradient(135deg, ${accentColor}, #FF8533)`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 16, fontWeight: 900, color: '#fff', border: '2px solid rgba(255,255,255,0.8)',
              }}>{initial}</div>
            )}
            {/* Mini logo de la app en la esquina inferior derecha estilo WhatsApp */}
            <img
              src="/logo-mamey.png"
              alt="App Logo"
              style={{
                position: 'absolute', bottom: -2, right: -2,
                width: 20, height: 20, borderRadius: '50%',
                border: '2px solid #141423', objectFit: 'cover',
                boxShadow: '0 2px 5px rgba(0,0,0,0.45)'
              }}
            />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: '0 0 2px', fontSize: 14.5, fontWeight: 900, color: '#FFFFFF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {title || `💬 ${sender}`}
            </p>
            <p style={{ margin: 0, fontSize: 13, color: '#E2E8F0', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {text}
            </p>
          </div>

          <div style={{
            background: accentColor, color: '#fff',
            padding: '7px 12px', borderRadius: 12,
            fontSize: 11.5, fontWeight: 900, flexShrink: 0,
            boxShadow: `0 4px 12px ${accentColor}55`
          }}>
            {actionLabel || 'Responder →'}
          </div>
        </div>
      </div>
    </>
  )
}

function OfflineBanner({ lang }) {
  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, background: '#EF4444', color: '#fff',
      textAlign: 'center', padding: '10px', fontSize: '13px', fontWeight: 'bold', zIndex: 100000,
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
      boxShadow: '0 4px 12px rgba(239, 68, 68, 0.4)'
    }}>
      <span>⚠️</span>
      {lang === 'es' ? 'Sin conexión a internet. Verificando red...' : 'No internet connection. Checking network...'}
    </div>
  )
}

function UpdateBlocker({ lang }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: '#fff', zIndex: 1000000,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 30, textAlign: 'center'
    }}>
      <div style={{ fontSize: 60, marginBottom: 20 }}>🔄</div>
      <h2 style={{ color: '#1A1A2E', marginBottom: 10, fontSize: 24, fontWeight: 900 }}>{lang === 'es' ? 'Actualización Requerida' : 'Update Required'}</h2>
      <p style={{ color: '#666', marginBottom: 30, fontSize: 15, lineHeight: 1.5 }}>
        {lang === 'es'
          ? 'Hemos lanzado una nueva versión obligatoria de la aplicación para mejorar tu experiencia y seguridad. Por favor, actualiza.'
          : 'We have released a new mandatory update. Please update from the store.'}
      </p>
      <button onClick={() => window.open('https://play.google.com/store/apps/details?id=com.listopatron.app', '_blank')} style={{
        background: 'linear-gradient(135deg, #F26000, #FF8C42)', color: '#fff', border: 'none',
        padding: '16px 32px', borderRadius: 16, fontSize: '16px', fontWeight: 'bold', cursor: 'pointer',
        boxShadow: '0 8px 24px rgba(242, 96, 0, 0.3)'
      }}>
        {lang === 'es' ? 'Actualizar ahora' : 'Update now'}
      </button>
    </div>
  )
}

function SystemAlertModal({ alert, onClose, lang, onNavigateProfile }) {
  if (!alert) return null;
  const [isExpanded, setIsExpanded] = useState(false);

  const isPhotoRejection = (alert.title && (alert.title.includes('Tu foto no fue aprobada') || alert.title.includes('Historia'))) ||
    (alert.text && (alert.text.includes('foto') || alert.text.includes('Historias') || alert.text.includes('aprobada')));

  const handleButtonClick = () => {
    if (!isExpanded) {
      setIsExpanded(true);
    } else {
      onClose();
      if (isPhotoRejection && onNavigateProfile) {
        onNavigateProfile();
      }
    }
  };

  const textLength = alert.text ? alert.text.length : 0;
  const fontSize = textLength > 65 ? '12px' : textLength > 40 ? '13.5px' : '15px';

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100000,
      background: 'rgba(0,0,0,0.82)', backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
      animation: 'fadeIn 0.3s'
    }}>
      <style>{`
        @keyframes sysAlertCirclePop {
          0% { transform: scale(0.6) rotate(-8deg); opacity: 0; }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
        @keyframes sysAlertExpand {
          0% { transform: scale(0.85); opacity: 0.5; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes bellRingBounce {
          0%, 100% { transform: scale(1) rotate(0deg); }
          15% { transform: scale(1.15) rotate(12deg); }
          30% { transform: scale(1.15) rotate(-12deg); }
          45% { transform: scale(1.1) rotate(8deg); }
          60% { transform: scale(1) rotate(0deg); }
        }
      `}</style>

      {!isExpanded ? (
        /* ── VISTA 1: CÍRCULO STICKER INICIAL ── */
        <div style={{
          width: '340px',
          height: '340px',
          maxWidth: '90vw',
          maxHeight: '90vw',
          aspectRatio: '1 / 1',
          background: 'linear-gradient(145deg, #FF7818 0%, #F25A00 55%, #D44800 100%)',
          border: '6px solid #FFFFFF',
          boxShadow: '0 20px 48px rgba(0,0,0,0.45), 0 0 30px rgba(242,90,0,0.5), inset 0 2px 6px rgba(255,255,255,0.4)',
          borderRadius: '50%',
          padding: '20px 18px 18px 18px',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          textAlign: 'center',
          boxSizing: 'border-box',
          animation: 'sysAlertCirclePop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1)'
        }}>

          {/* Esquina Doblada de Sticker */}
          <div style={{
            position: 'absolute', top: '-2px', right: '25px',
            width: '0', height: '0', borderStyle: 'solid',
            borderWidth: '0 38px 38px 0',
            borderColor: 'transparent #FFFFFF transparent transparent',
            filter: 'drop-shadow(-3px 3px 4px rgba(0,0,0,0.25))',
            zIndex: 4, pointerEvents: 'none'
          }} />

          {/* Brillo Glossy Diagonal */}
          <div style={{
            position: 'absolute', top: '-40%', left: '-40%',
            width: '180%', height: '180%',
            background: 'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 35%, transparent 60%)',
            borderRadius: '50%', pointerEvents: 'none'
          }} />

          {/* Título Superior */}
          <div style={{ zIndex: 2, marginTop: '4px' }}>
            <h2 style={{
              margin: 0, fontSize: '18px', fontWeight: '900', color: '#FFFFFF',
              textShadow: '0 2px 5px rgba(0,0,0,0.4), 0 0 2px rgba(0,0,0,0.6)',
              letterSpacing: '-0.3px', lineHeight: 1.12
            }}>
              {alert.title || 'Bienvenido a Pedidos Listo'}
            </h2>
          </div>

          {/* Logo Oficial de la App */}
          <div style={{
            width: '58px', height: '58px', minHeight: '58px',
            background: '#FFFFFF',
            border: '2.5px solid #FFFFFF', borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 6px 18px rgba(0,0,0,0.28)',
            zIndex: 2, margin: '2px 0', overflow: 'hidden',
            animation: 'bellRingBounce 2.5s infinite ease-in-out'
          }}>
            <img src="/logo-mamey.png" alt="Pedidos Listo" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
          </div>

          {/* Mensaje Corto */}
          <div style={{
            zIndex: 2, padding: '0 28px', flex: 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            maxWidth: '260px', maxHeight: '85px', overflow: 'hidden'
          }}>
            <p style={{
              margin: 0, fontSize: fontSize, color: '#3D1B00',
              lineHeight: 1.28, fontWeight: '900',
              textShadow: '0 1px 0px rgba(255,255,255,0.4)',
              WebkitLineClamp: 4, WebkitBoxOrient: 'vertical',
              display: '-webkit-box', overflow: 'hidden'
            }}>
              {alert.text}
            </p>
          </div>

          {/* Botón */}
          <div style={{ width: '100%', zIndex: 2, marginBottom: '4px' }}>
            <button
              onClick={handleButtonClick}
              style={{
                width: '82%', padding: '9px 16px', borderRadius: '24px',
                background: '#FFFFFF', color: '#3D1B00', fontSize: '14px',
                fontWeight: '900', border: '2.5px solid #FFDBB8', cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(0,0,0,0.25)',
                transition: 'all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)'
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.04)'}
              onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
              onMouseDown={e => e.currentTarget.style.transform = 'scale(0.95)'}
            >
              {lang === 'es' ? '¡Entendido, gracias!' : 'Got it!'}
            </button>
          </div>

        </div>
      ) : (
        /* ── VISTA 2: TARJETA CAPSULAR VERTICAL EXPANDIDA (FOTO EXACTA) ── */
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: '92%',
          maxWidth: '350px',
          animation: 'sysAlertExpand 0.4s cubic-bezier(0.16, 1, 0.3, 1)'
        }}>
          {/* Tarjeta Naranja Cápsula Ovalada */}
          <div style={{
            width: '100%',
            background: 'linear-gradient(165deg, #FF6F00 0%, #F15A00 50%, #D84400 100%)',
            border: '5px solid #FFFFFF',
            boxShadow: '0 25px 60px rgba(0,0,0,0.5), inset 0 2px 6px rgba(255,255,255,0.4)',
            borderRadius: '75px',
            padding: '32px 22px 28px',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            boxSizing: 'border-box',
            maxHeight: '78vh',
            overflowY: 'auto'
          }}>
            {/* Logo Oficial de la App Centro Top */}
            <div style={{
              width: '62px', height: '62px', minHeight: '62px',
              background: '#FFFFFF',
              border: '3px solid #FFFFFF', borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 6px 18px rgba(0,0,0,0.28)',
              marginBottom: '18px', overflow: 'hidden'
            }}>
              <img src="/logo-mamey.png" alt="Pedidos Listo" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
            </div>

            {/* Título Oficial */}
            <h2 style={{
              margin: '0 0 18px', fontSize: '23px', fontWeight: '900', color: '#FFFFFF',
              textShadow: '0 2px 6px rgba(0,0,0,0.4)', lineHeight: 1.2, textAlign: 'center'
            }}>
              {alert.title || 'Bienvenido a Pedidos Listo'}
            </h2>

            {/* Párrafos Completos con Formato Exacto */}
            <div style={{
              color: '#1A0400', fontSize: '15px', lineHeight: 1.48, fontWeight: '900',
              textShadow: '0 1px 0px rgba(255,255,255,0.35)',
              whiteSpace: 'pre-line', textAlign: 'center'
            }}>
              {alert.text}
            </div>
          </div>

          {/* Botón Blanco Independiente Debajo de la Cápsula */}
          <button
            onClick={handleButtonClick}
            style={{
              width: '100%', marginTop: '18px', padding: '14px 20px', borderRadius: '32px',
              background: '#FFFFFF', color: '#000000', fontSize: '17px',
              fontWeight: '900', border: 'none', cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
              transition: 'all 0.18s ease'
            }}
            onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.03)'}
            onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            onMouseDown={e => e.currentTarget.style.transform = 'scale(0.96)'}
          >
            ¡Entendido, gracias!
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const isNative = Capacitor.isNativePlatform()
  const { userData, loading: authLoading, authUser, userRole, profileComplete } = useUserData()
  const authReady = !authLoading

  const [showSplash, setShowSplash] = useState(isNative)
  const [currentPage, setCurrentPage] = useState(() => {
    if (typeof window !== 'undefined') {
      const search = window.location.search || '';
      const hash = window.location.hash || '';
      if (search.includes('pago=') || search.includes('orden=')) return 'orders';
      if (search.includes('page=shop') || hash.includes('shop')) return 'shop';
      if (search.includes('comprar-plan') || hash.includes('comprar-plan') || hash.includes('planes')) return 'landing';
      if (search.includes('page=login') || hash.includes('login')) return 'login';
      if (search.includes('page=mandame') || search.includes('pedidos') || hash.includes('mandame')) return 'mandame';
    }
    return 'register';
  });
  const [lang, setLang] = useState('es')
  const [selectedPro, setSelectedPro] = useState(null)
  const [selectedLocal, setSelectedLocal] = useState(null)
  const [showTour, setShowTour] = useState(false)
  const [profileInitScreen, setProfileInitScreen] = useState(null)
  const [alertOrder, setAlertOrder] = useState(null)
  const [detailsModalOrder, setDetailsModalOrder] = useState(null)
  const [notifiedOrderIds, setNotifiedOrderIds] = useState(new Set())
  const [jobDoneAlert, setJobDoneAlert] = useState(null)
  const [chatBanner, setChatBanner] = useState(null)
  const [systemAlert, setSystemAlert] = useState(null)
  const [isOffline, setIsOffline] = useState(!navigator.onLine)
  const [updateRequired, setUpdateRequired] = useState(false)

  const systemNotifIdsRef = useRef(new Set())

  const alertAudioRef = useRef(null)
  const isPlayingRef = useRef(false)
  const alertActiveRef = useRef(false)
  const listenerReadyRef = useRef(false)
  const jobDoneNotifIdsRef = useRef(new Set())
  const notifiedMsgIds = useRef(new Set())
  const banneredChatIds = useRef(new Set())
  const chatListenerReady = useRef(false)
  const currentPageRef = useRef('home')
  const senderCacheRef = useRef(new Map())

  useEffect(() => { currentPageRef.current = currentPage }, [currentPage])

  // ─── OFFLINE & UPDATE CHECK ───────────────────────────────────────────────
  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline) }
  }, [])

  useEffect(() => {
    const checkVersion = async () => {
      let currentVersion = '1.0.25'; // Fallback por defecto si es web

      if (Capacitor.isNativePlatform()) {
        try {
          const { App } = await import('@capacitor/app');
          const info = await App.getInfo();
          currentVersion = info.version; // Lee dinámicamente la versión nativa del .gradle
          console.log("Versión nativa detectada:", currentVersion);
        } catch (e) {
          console.error("Error al leer la versión nativa:", e);
        }
      }

      getDoc(doc(db, 'settings', 'appConfig')).then(snap => {
        if (snap.exists()) {
          const minV = String(snap.data().minVersion || '');
          const parseVer = (v) => v.split('.').map(n => parseInt(n, 10) || 0);
          const minParts = parseVer(minV);
          const curParts = parseVer(String(currentVersion || '0.0.0'));
          const len = Math.max(minParts.length, curParts.length);
          let isOutdated = false;
          for (let i = 0; i < len; i++) {
            const a = minParts[i] || 0;
            const b = curParts[i] || 0;
            if (a > b) { isOutdated = true; break; }
            if (a < b) break;
          }
          if (minV && isOutdated) {
            setUpdateRequired(true);
          }
        }
      }).catch(() => { });
    };

    checkVersion();
  }, []);

  // ─── AUDIO ───────────────────────────────────────────────────────────────
  // Sonido de NUEVO CONTRATO (exclusivo para alertas de contrato al profesional)
  const startAlertSound = () => {
    if (isPlayingRef.current) return
    try {
      const selectedSound = localStorage.getItem('listo_sound_order') || 'notification_v3'
      if (selectedSound === 'silencio' || selectedSound === 'none' || selectedSound === 'off') return
      if (selectedSound.startsWith('synth_')) {
        playNotificationChime('order')
        isPlayingRef.current = true
        return
      }
      const audioUrl = selectedSound === 'intro_app2'
        ? 'https://listopatron.vercel.app/audio/intro_app2.mp3'
        : `/audio/${selectedSound}.mp3`
      const audio = new Audio(audioUrl)
      audio.volume = 0.78; audio.loop = true
      audio.play().catch(() => { playNotificationChime('order') })
      alertAudioRef.current = audio; isPlayingRef.current = true
    } catch (e) { }
  }
  const stopAlertSound = () => {
    try {
      if (alertAudioRef.current) {
        alertAudioRef.current.pause(); alertAudioRef.current.currentTime = 0; alertAudioRef.current = null
      }
    } catch (e) { }
    isPlayingRef.current = false; alertActiveRef.current = false
  }
  // Trabajo finalizado: un solo tono limpio de finalización (sin voz de nuevo contrato)
  const playJobDoneSound = () => {
    try {
      playNotificationChime('done')
    } catch (e) { }
  }
  // Mensajes de chat: SOLO el primer tono limpio (sin el audio de "Tienes un nuevo contrato")
  const playMsgSound = () => {
    try {
      playNotificationChime('msg')
    } catch (e) { }
  }

  // ─── AUTH REDIRECTION & CAPACITOR NATIVE EFFECTS ──────────────────────────
  useEffect(() => {
    if (authLoading) return

    if (authUser) {
      if (userData) {
        localStorage.setItem('listoUserData', JSON.stringify(userData))
      }
      setCurrentPage(prev => {
        if (prev === 'landing' || prev === 'login' || prev === 'register') return 'home'
        return prev
      })
    } else {
      setCurrentPage(prev => {
        if (['register', 'login', 'policies', 'mandame', 'shop'].includes(prev)) return prev
        return 'register'
      })
    }
  }, [authUser, authLoading, userData])

  useEffect(() => {
    const uid = userData?.uid
    if (uid && Capacitor.isNativePlatform()) {
      const platform = Capacitor.getPlatform()

      // Crear canal de alta importancia solo en Android
      if (platform === 'android') {
        PushNotifications.createChannel({
          id: 'listo_notifications',
          name: 'Notificaciones Listo',
          description: 'Canal para notificaciones de servicios y chat',
          importance: 5, // IMPORTANCE_HIGH (banner flotante y sonido)
          visibility: 1, // VISIBILITY_PUBLIC
          sound: 'default',
          vibration: true
        }).catch(err => {
          console.error("Error al crear canal de notificaciones:", err)
        })
      }

      PushNotifications.removeAllListeners().then(() => {
        PushNotifications.addListener('registration', token => {
          if (!token?.value) return
          if (platform === 'ios') {
            // En iOS @capacitor/push-notifications entrega el token APNs hexadecimal;
            // guardarlo en apnsToken sin sobrescribir un fcmToken válido de Android/FCM.
            updateDoc(doc(db, 'users', uid), {
              apnsToken: token.value,
              pushPlatform: 'ios',
            }).catch(() => { })
          } else {
            updateDoc(doc(db, 'users', uid), {
              fcmToken: token.value,
              pushPlatform: platform,
            }).catch(() => { })
          }
        })
        PushNotifications.addListener('pushNotificationReceived', notification => {
          console.log("Notificación push recibida en primer plano:", notification)
          const pType = notification?.data?.type || ''
          if (pType === 'incoming_voice_call' || pType === 'incoming_video_call') {
            window.dispatchEvent(new CustomEvent('listo-check-incoming-calls', { detail: { callId: notification?.data?.callId || null } }))
            return
          }
          playMsgSound()
          const isDelivPush = /pedido|restaurante|comida|delivery|mándame|mandame/i.test(`${notification.title || ''} ${notification.body || ''}`)
          setChatBanner({
            sender: isDelivPush ? 'Pedidos Listo' : 'Listo Patrón',
            senderPhoto: '/logo-mamey.png',
            title: notification.title || (isDelivPush ? '🔔 Pedidos Listo' : '🔔 Listo Patrón'),
            text: notification.body || 'Tienes una nueva actualización.',
            actionLabel: 'Ver →',
            isDelivery: isDelivPush,
          })
        })
        PushNotifications.addListener('pushNotificationActionPerformed', notification => {
          console.log("Notificación push pulsada:", notification)
          const pData = notification?.notification?.data || {}
          if (pData.type === 'incoming_voice_call' || pData.type === 'incoming_video_call') {
            window.dispatchEvent(new CustomEvent('listo-check-incoming-calls', { detail: { callId: pData.callId || null } }))
            return
          }
          const isDeliv = /pedido|restaurante|comida|delivery|mándame|mandame/i.test(`${notification.notification?.title || ''} ${notification.notification?.body || ''}`)
          setCurrentPage(isDeliv ? 'mandame' : 'orders')
        })

        PushNotifications.requestPermissions().then(result => {
          if (result.receive === 'granted') PushNotifications.register()
        }).catch(() => {})
      })
    }
  }, [userData?.uid])

  // ─── LISTENER MENSAJES NUEVOS ─────────────────────────────────────────────
  useEffect(() => {
    if (!authReady || !userData) return
    const q = query(collection(db, 'chats'), where('members', 'array-contains', userData.uid))
    const unsubMap = new Map()
    const unsubChats = onSnapshot(q, (chatsSnap) => {
      chatsSnap.forEach(chatDoc => {
        const chatId = chatDoc.id
        if (unsubMap.has(chatId)) return
        const msgQ = query(collection(db, 'chats', chatId, 'messages'), where('senderId', '!=', userData.uid))
        let isFirstLoad = true
        const unsubMsg = onSnapshot(msgQ, async (msgsSnap) => {
          if (isFirstLoad) {
            msgsSnap.forEach(d => notifiedMsgIds.current.add(d.id))
            isFirstLoad = false
            return
          }
          let hasNew = false; let lastMsg = null
          msgsSnap.forEach(msgDoc => {
            if (notifiedMsgIds.current.has(msgDoc.id)) return
            notifiedMsgIds.current.add(msgDoc.id)
            hasNew = true; lastMsg = msgDoc.data()
          })
          if (!hasNew || !lastMsg) return
          const page = currentPageRef.current
          if (page === 'orders' || page === 'chat') { playMsgSound(); return }
          if (banneredChatIds.current.has(chatId)) { playMsgSound(); return }
          let senderName = userRole === 'pro' ? 'Cliente' : 'Profesional'
          let senderPhoto = null
          try {
            const cachedSender = senderCacheRef.current.get(lastMsg.senderId)
            if (cachedSender) {
              senderName = cachedSender.name
              senderPhoto = cachedSender.photo
            } else {
              const uSnap = await getDoc(doc(db, 'users', lastMsg.senderId))
              if (uSnap.exists()) {
                const uData = uSnap.data()
                const isOfficialAdmin = Boolean(
                  uData.email === 'listopatron.app@gmail.com' ||
                  uData.email === 'artemediosrd@gmail.com' ||
                  uData.role === 'admin' ||
                  uData.isAdmin ||
                  lastMsg.isAdminMessage
                )
                senderName = isOfficialAdmin ? 'Listo Patrón Oficial ✅' : (uData.name || senderName)
                senderPhoto = isOfficialAdmin ? '/logo-mamey.png' : (uData.photoURL || null)
                senderCacheRef.current.set(lastMsg.senderId, { name: senderName, photo: senderPhoto })
              } else if (lastMsg.isAdminMessage) {
                senderName = 'Listo Patrón Oficial ✅'
                senderPhoto = '/logo-mamey.png'
              }
            }
          } catch (e) { }
          banneredChatIds.current.add(chatId)
          playMsgSound()
          setChatBanner({ sender: senderName, senderPhoto, text: lastMsg.text || '📎 Mensaje adjunto', chatId })
          sendBrowserNotification(`💬 ${senderName}`, {
            body: lastMsg.text || 'Tienes un nuevo mensaje en Listo Patrón',
            icon: senderPhoto || '/logo-mamey.png',
            badge: '/logo-mamey.png',
            url: '/orders',
            silentAudio: true,
          })
        })
        unsubMap.set(chatId, unsubMsg)
      })
    })
    return () => { unsubChats(); unsubMap.forEach(fn => fn()); unsubMap.clear() }
  }, [authReady, userData]) // eslint-disable-line

  useEffect(() => {
    if (currentPage === 'orders') banneredChatIds.current.clear()
  }, [currentPage])

  // ─── LISTENER job_done ────────────────────────────────────────────────────
  useEffect(() => {
    if (!authReady || !userData || userRole !== 'user') return
    const q = query(collection(db, 'notificaciones'), where('userId', '==', userData.uid), where('type', '==', 'job_done'))
    let initialized = false
    const existingIds = new Set()
    const unsub = onSnapshot(q, (snapshot) => {
      if (!initialized) {
        snapshot.forEach(d => existingIds.add(d.id))
        jobDoneNotifIdsRef.current = existingIds
        initialized = true; return
      }
      snapshot.forEach(docSnap => {
        if (jobDoneNotifIdsRef.current.has(docSnap.id)) return
        jobDoneNotifIdsRef.current.add(docSnap.id)
        const d = docSnap.data()
        updateDoc(doc(db, 'notificaciones', docSnap.id), { read: true }).catch(() => { })
        playJobDoneSound()
        setJobDoneAlert({ notifId: docSnap.id, orderId: d.orderId || null, title: d.title, text: d.text })
        sendBrowserNotification(d.title || '🎉 ¡Trabajo Terminado!', {
          body: d.text || 'El profesional ha completado el servicio.',
          url: '/orders',
          silentAudio: true,
        })
      })
    })
    return () => unsub()
  }, [authReady, userData, userRole])

  // ─── LISTENER SYSTEM NOTIFS ─────────────────────────────────────────────
  useEffect(() => {
    if (!authReady || !userData) return
    const targetIds = userData.email === 'listopatron.app@gmail.com' ? [userData.uid, 'admin'] : [userData.uid]
    const q = query(collection(db, 'notificaciones'), where('userId', 'in', targetIds), where('type', '==', 'system'), where('read', '==', false))

    const unsub = onSnapshot(q, (snapshot) => {
      const unreads = []
      snapshot.forEach(docSnap => {
        unreads.push({ id: docSnap.id, ...docSnap.data() })
      })

      const newUnreads = unreads.filter(u => !systemNotifIdsRef.current.has(u.id));

      if (newUnreads.length > 0) {
        newUnreads.sort((a, b) => new Date(a.date) - new Date(b.date));
        const toShow = newUnreads[0];
        systemNotifIdsRef.current.add(toShow.id);

        playNotificationChime('system')
        setSystemAlert({ id: toShow.id, title: toShow.title, text: toShow.text });
        sendBrowserNotification(toShow.title || '🔔 Notificación de Listo Patrón', {
          body: toShow.text || 'Tienes una nueva notificación.',
          soundType: 'system',
          url: '/notificaciones',
          silentAudio: true,
        })
      }
    })
    return () => unsub()
  }, [authReady, userData])

  // ─── LISTENER NOTIFICACIONES DE COCINA Y COMIDA ──────────────────────────
  useEffect(() => {
    if (!authReady || !userData) return
    const q = query(
      collection(db, 'notificaciones'),
      where('userId', '==', userData.uid),
      where('type', 'in', ['order_cooking', 'order_ready', 'order_delay', 'kitchen_order', 'new_order']),
      where('read', '==', false)
    )
    const notifiedIds = new Set()
    const unsub = onSnapshot(q, (snapshot) => {
      snapshot.forEach(docSnap => {
        if (notifiedIds.has(docSnap.id)) return
        notifiedIds.add(docSnap.id)
        const d = docSnap.data()
        updateDoc(doc(db, 'notificaciones', docSnap.id), { read: true }).catch(() => { })

        const isCooking = d.type === 'order_cooking'
        const isReady = d.type === 'order_ready'
        const isKitchen = d.type === 'kitchen_order'
        const isNewOrder = d.type === 'new_order'

        if (isKitchen || isNewOrder) {
          playNotificationChime('order')
        } else {
          playMsgSound()
        }

        try { if (navigator.vibrate) navigator.vibrate([250, 100, 250]) } catch (e) { }

        setAlertOrder({
          id: d.orderId || docSnap.id,
          isUserAlert: true,
          type: 'delivery',
          status: isCooking ? 'cooking' : (isReady ? 'ready' : (isKitchen ? 'pending' : 'cooking')),
          storeName: d.storeName || 'Pedidos Listo',
          customTitle: d.title,
          customText: d.text,
          prepMinutes: d.prepMinutes || null,
          pinOTP: d.pinOTP || null,
          fulfillmentType: d.fulfillmentType || 'delivery'
        })

        sendBrowserNotification(d.title || (isCooking ? '👨‍🍳 ¡Tu pedido se está preparando!' : (isKitchen ? '🚨 ¡Nuevo pedido en tu local!' : '🟢 ¡Tu pedido está listo!')), {
          body: d.text || 'Tienes una nueva actualización de tu pedido.',
          soundType: (isKitchen || isNewOrder) ? 'order' : 'msg',
          url: isKitchen ? '/locales' : '/orders'
        })
      })
    })
    return () => unsub()
  }, [authReady, userData])

  // ─── LISTENER ÓRDENES ────────────────────────────────────────────────────
  useEffect(() => {
    if (!authReady || !userData) return
    let unsubscribeOrders = () => { }
    let unsubscribeClientOrders = () => { }

    const setupListener = async () => {
      // 1. SI ES PROFESIONAL: Escuchar solicitudes de servicios técnicos (excluyendo comida/delivery)
      if (userRole === 'pro') {
        const q = query(
          collection(db, 'orders'),
          where('proId', '==', userData.uid),
          where('status', '==', 'pending')
        )
        const existingSnap = await getDocs(q)
        const existingIds = new Set()
        existingSnap.forEach(d => {
          const dat = d.data()
          if (dat.type === 'delivery' || dat.fulfillmentType === 'pickup' || dat.source === 'pedidos_listo') return
          existingIds.add(d.id)
        })
        setNotifiedOrderIds(existingIds)
        listenerReadyRef.current = true
        unsubscribeOrders = onSnapshot(q, (snapshot) => {
          if (!listenerReadyRef.current || alertActiveRef.current) return
          const newPendings = []
          snapshot.forEach(docSnap => {
            if (existingIds.has(docSnap.id)) return
            const d = docSnap.data()
            if (d.type === 'delivery' || d.fulfillmentType === 'pickup' || d.source === 'pedidos_listo') return
            newPendings.push({ id: docSnap.id, pro: d.clientName || d.clientEmail || 'Cliente', specialty: d.proSpecialty || 'Servicio', avatar: d.clientName ? d.clientName.substring(0, 2).toUpperCase() : '👤', photoURL: d.clientPhotoURL || null, date: `${d.dateToken} - ${d.timeToken}`, price: d.price || 'RD$0', status: d.status || 'pending', icon: '🔧', clientAddress: d.clientAddress || d.address || '', ...d })
          })
          if (newPendings.length > 0) {
            newPendings.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
            const newest = newPendings[0]
            setNotifiedOrderIds(prev => {
              if (!prev.has(newest.id)) {
                alertActiveRef.current = true; startAlertSound(); setAlertOrder(newest)
                sendBrowserNotification('🚨 NUEVA SOLICITUD DE TRABAJO', {
                  body: `${newest.pro} te ha solicitado para ${newest.specialty}.`,
                  url: '/orders',
                  soundType: 'order',
                  silentAudio: true,
                })
                const nextSet = new Set(prev); nextSet.add(newest.id); return nextSet
              }
              return prev
            })
          }
        })
      }

      // 2. COMO CLIENTE (Cualquier usuario logueado con pedidos de comida o servicios):
      // Escucha cambios de estado en vivo: aceptado, en preparación (cooking), listo (ready), o en camino (onway)
      const qClient = query(
        collection(db, 'orders'),
        where('clientId', '==', userData.uid),
        where('status', 'in', ['accepted', 'cooking', 'ready', 'onway'])
      )
      const existingClientSnap = await getDocs(qClient)
      const existingClientKeys = new Set()
      existingClientSnap.forEach(d => {
        const dat = d.data()
        existingClientKeys.add(d.id + '_' + (dat.status || 'accepted'))
      })

      unsubscribeClientOrders = onSnapshot(qClient, (snapshot) => {
        const changedOrders = []
        snapshot.forEach(docSnap => {
          const d = docSnap.data()
          const key = docSnap.id + '_' + (d.status || 'accepted')
          if (existingClientKeys.has(key)) return
          existingClientKeys.add(key)
          changedOrders.push({
            id: docSnap.id,
            pro: d.proName || d.storeName || 'Restaurante / Profesional',
            specialty: d.proSpecialty || (d.type === 'delivery' ? 'Pedidos Listo' : 'Servicio'),
            avatar: d.proAvatar || (d.type === 'delivery' ? '🍔' : 'P'),
            photoURL: d.proPhotoURL || null,
            date: `${d.dateToken || 'Hoy'} - ${d.timeToken || 'En curso'}`,
            price: d.price || (d.total ? `RD$ ${d.total}` : 'RD$0'),
            status: d.status,
            ...d
          })
        })

        if (changedOrders.length > 0) {
          changedOrders.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
          const newest = changedOrders[0]
          const isDelivery = newest.type === 'delivery' || newest.fulfillmentType === 'pickup' || newest.source === 'pedidos_listo'
          const store = newest.storeName || 'Pedidos Listo'

          playMsgSound()
          try { if (navigator.vibrate) navigator.vibrate([250, 100, 250]) } catch (e) { }

          setAlertOrder({ ...newest, isUserAlert: true })

          let notifTitle = '✅ ¡Pedido Aceptado!'
          let notifBody = `${newest.pro} ha aceptado tu solicitud de ${newest.specialty}.`

          if (isDelivery) {
            if (newest.status === 'cooking') {
              notifTitle = `👨‍🍳 ¡Tu pedido se está preparando! • ${store}`
              notifBody = newest.prepMinutes
                ? `El local comenzó a preparar tu comida en cocina. (Listo en ~${newest.prepMinutes} min).`
                : `Tu comida ya está en cocina siendo preparada.`
            } else if (newest.status === 'ready') {
              notifTitle = newest.fulfillmentType === 'pickup'
                ? `🛍️ ¡Listo para retirar en mostrador! • ${store}`
                : `🟢 ¡Tu pedido está listo! • ${store}`
              notifBody = newest.fulfillmentType === 'pickup'
                ? `Pasa a retirar por el local. Tu PIN es ${newest.pinOTP || '••••'}.`
                : `Tu pedido está listo y el repartidor sale hacia tu dirección.`
            } else if (newest.status === 'onway') {
              notifTitle = `🛵 ¡Repartidor en camino! • ${store}`
              notifBody = `Tu pedido de comida va en camino a tu ubicación.`
            }
          }

          sendBrowserNotification(notifTitle, {
            body: notifBody,
            url: isDelivery ? '/mandame' : '/orders'
          })
        }
      })
    }

    listenerReadyRef.current = false
    setupListener()
    return () => {
      listenerReadyRef.current = false
      unsubscribeOrders()
      unsubscribeClientOrders()
    }
  }, [authReady, userData, userRole])

  // ─── NAVIGATE ─────────────────────────────────────────────────────────────
  const navigate = (page, data) => {
    if (!authUser && !['register', 'login', 'policies'].includes(page)) {
      setCurrentPage('register')
      return
    }
    if (page === 'localDetalle' && data) setSelectedLocal(data)
    if (data?.professional) setSelectedPro(data.professional)
    if (data && !data.user && !data.professional && page !== 'profile' && page !== 'localDetalle') setSelectedPro(data)
    if (page === 'profile' && data?.screen) setProfileInitScreen(data.screen)
    else if (page === 'profile') setProfileInitScreen(null)
    setCurrentPage(page)
    try { window.scrollTo({ top: 0, behavior: 'auto' }) } catch (_) {}
  }

  const handleLogout = async () => {
    try { localStorage.removeItem('listo_saved_password') } catch (_) {}
    await signOut(auth)
    stopAlertSound()
    setCurrentPage('login')
  }


  if (showSplash) {
    return <SplashScreen onFinish={() => { setShowSplash(false); setCurrentPage(authUser ? 'home' : 'register') }} lang={lang} />
  }

  if (!authReady) return null

  const effectivePage = (!authUser && !['register', 'login', 'policies'].includes(currentPage))
    ? 'register'
    : currentPage
  const needsProfilePhoto = Boolean(
    authUser &&
    authReady &&
    userData &&
    !hasUserProfilePhoto(userData) &&
    !['register', 'login', 'policies'].includes(effectivePage)
  )
  const showBottom = PAGES_WITH_BOTTOM_NAV.includes(effectivePage) && Boolean(authUser)
  const showTop = PAGES_WITH_TOP_NAV.includes(effectivePage)
  const commonProps = { lang, navigate }
  const userProps = { ...commonProps, userData, userRole }
  const isAdminUser = Boolean(
    userData?.email === 'listopatron.app@gmail.com' ||
    authUser?.email === 'listopatron.app@gmail.com' ||
    userData?.role === 'admin' ||
    userRole === 'admin' ||
    userData?.isAdmin === true
  )

  if (updateRequired) return <UpdateBlocker lang={lang} />

  return (
    <div className="app">
      {isOffline && <OfflineBanner lang={lang} />}
      <NotificationPermissionBanner lang={lang} />

      {showTop && <Navbar navigate={navigate} currentPage={effectivePage} lang={lang} setLang={setLang} />}

      <Suspense fallback={<div style={{ padding: '48px 20px', textAlign: 'center', color: '#F26000', fontWeight: 900, fontSize: 15 }}>⚡ Cargando...</div>}>
        {effectivePage === 'landing' && <LandingPage  {...commonProps} />}
        {effectivePage === 'home' && <HomePage     {...userProps} />}
        {effectivePage === 'shop' && <ShopPage onNavigate={navigate} navigate={navigate} />}
        {effectivePage === 'services' && <ServicesPage {...userProps} />}
        {effectivePage === 'search' && <SearchPage   {...userProps} initialCategory={selectedPro?.catToSelect || 'all'} initialProvince={selectedPro?.provinceToSelect || 'all'} />}
        {effectivePage === 'orders' && <OrdersPage   {...userProps} />}
        {effectivePage === 'login' && <LoginPage    {...commonProps} />}
        {effectivePage === 'register' && <RegisterPage {...commonProps} />}
        {effectivePage === 'workdone' && <WorkDonePage {...commonProps} userRole={userRole} userData={userData} professional={selectedPro} />}
        {effectivePage === 'admin' && <AdminPage    {...userProps} />}
        {effectivePage === 'locales' && <LocalesPage  {...userProps} />}
        {effectivePage === 'localDetalle' && <LocalDetalle {...userProps} local={selectedLocal} />}
        {effectivePage === 'crearLocal' && <CrearLocal   {...userProps} />}  {/* ✅ AGREGADO */}
        {effectivePage === 'editarLocal' && <EditarLocal  {...userProps} local={selectedLocal} />}
        {effectivePage === 'mandame' && <MandamePage {...userProps} />}
        {effectivePage === 'notificaciones' && <NotificacionPage {...userProps} />}
        {effectivePage === 'policies' && <PoliciesPage {...commonProps} />}

        {effectivePage === 'booking' && <BookingPage             {...userProps} professional={selectedPro} />}
        {effectivePage === 'chat' && <ChatPage                {...commonProps} professional={selectedPro} userData={userData} userRole={userRole} />}
        {effectivePage === 'tracking' && <TrackingPage            {...userProps} professional={selectedPro} />}
        {effectivePage === 'payment' && <PaymentPage             {...commonProps} professional={selectedPro} />}
        {effectivePage === 'proProfile' && <ProfessionalProfilePage {...commonProps} professional={selectedPro} />}
        {effectivePage === 'clientProfile' && <ClientProfilePage       {...commonProps} userData={userData} onEditProfile={() => navigate('profile')} />}

        {effectivePage === 'profile' && (
          <ProfilePage lang={lang} setLang={setLang} navigate={navigate} onLogout={handleLogout} initialScreen={profileInitScreen} />
        )}
      </Suspense>

      {showBottom && <BottomNav currentPage={effectivePage} navigate={navigate} lang={lang} userData={userData} />}

      <PwaInstallBanner />

      <QuickPhotoModal
        isOpen={needsProfilePhoto}
        required={true}
        user={userData}
        lang={lang}
        onLogout={handleLogout}
        onClose={() => {}}
      />

      {userData?.bonusMessage && (
        <BonusMessageModal bonus={userData.bonusMessage} userId={userData.uid} onClose={() => { }} />
      )}

      {chatBanner && (
        <ChatMessageBanner
          sender={chatBanner.sender}
          senderPhoto={chatBanner.senderPhoto}
          title={chatBanner.title}
          text={chatBanner.text}
          actionLabel={chatBanner.actionLabel}
          accentColor={chatBanner.accentColor}
          isDelivery={Boolean(chatBanner.isDelivery)}
          onClose={() => setChatBanner(null)}
          onClick={() => { setChatBanner(null); navigate(chatBanner.isDelivery ? 'mandame' : 'orders') }}
        />
      )}

      {alertOrder && !alertOrder.isUserAlert && (
        <ExoticOrderNotification
          order={alertOrder} lang={lang}
          onClick={() => { stopAlertSound(); setDetailsModalOrder(alertOrder); setAlertOrder(null) }}
          onClose={() => { stopAlertSound(); setAlertOrder(null) }}
        />
      )}

      {alertOrder && alertOrder.isUserAlert && (() => {
        const isDelivery = alertOrder.type === 'delivery' || alertOrder.fulfillmentType === 'pickup' || alertOrder.source === 'pedidos_listo'
        const isCooking = alertOrder.status === 'cooking'
        const isReady = alertOrder.status === 'ready'
        const isPickup = alertOrder.fulfillmentType === 'pickup'
        const store = alertOrder.storeName || 'Pedidos Listo'

        let title = alertOrder.customTitle || `✅ ¡Pedido Aceptado! • ${alertOrder.pro || 'Profesional'}`
        let text = alertOrder.customText || `¡Va en camino para tu servicio de ${alertOrder.specialty || 'Listo Patrón'}! Toca para rastrear en tiempo real.`
        let actionLabel = 'Rastrear →'
        let accentColor = '#10B981'

        if (isDelivery) {
          if (isCooking) {
            title = alertOrder.customTitle || `👨‍🍳 ¡Tu pedido se está preparando! • ${store}`
            text = alertOrder.customText || (alertOrder.prepMinutes
              ? `El restaurante comenzó a preparar tu comida en cocina. (Listo en ~${alertOrder.prepMinutes} min). ¡Toca para ver!`
              : `Tu pedido está en cocina preparándose con todo el sabor. ¡Toca para ver!`)
            actionLabel = 'Ver pedido 👨‍🍳'
            accentColor = '#F26000'
          } else if (isReady) {
            title = alertOrder.customTitle || (isPickup ? `🛍️ ¡Listo para retirar! • ${store}` : `🟢 ¡Tu pedido está listo! • ${store}`)
            text = alertOrder.customText || (isPickup
              ? `Tu comida está empacada en mostrador. PIN de retiro: ${alertOrder.pinOTP || '••••'}. ¡Toca para ver!`
              : `Tu comida está lista y el repartidor va hacia tu dirección. ¡Toca para rastrear!`)
            actionLabel = isPickup ? 'Ver PIN 🛍️' : 'Rastrear 🛵'
            accentColor = '#10B981'
          } else if (alertOrder.status === 'onway') {
            title = `🛵 ¡Pedido en camino! • ${store}`
            text = `Tu pedido va en camino a tu ubicación. ¡Toca para rastrear en tiempo real!`
            actionLabel = 'Rastrear 🛵'
            accentColor = '#F26000'
          } else {
            title = `👨‍🍳 ¡Pedido Aceptado! • ${store}`
            text = `El restaurante aceptó tu pedido y lo preparará en breve. ¡Toca para ver!`
            actionLabel = 'Ver pedido 🍔'
            accentColor = '#F26000'
          }
        }

        return (
          <ChatMessageBanner
            sender={isDelivery ? store : (alertOrder.pro || 'Profesional')}
            senderPhoto={isDelivery ? '/logo-mamey.png' : (alertOrder.photoURL || null)}
            title={title}
            text={text}
            actionLabel={actionLabel}
            accentColor={accentColor}
            isDelivery={isDelivery}
            onClose={() => setAlertOrder(null)}
            onClick={() => {
              if (isDelivery) {
                navigate('mandame')
                setTimeout(() => {
                  window.dispatchEvent(new CustomEvent('mandame-switch-tab', { detail: 'pedidos' }))
                }, 120)
              } else {
                navigate('tracking', alertOrder)
              }
              setAlertOrder(null)
            }}
          />
        )
      })()}

      {jobDoneAlert && (
        <ChatMessageBanner
          sender="Listo Patrón"
          senderPhoto="/logo-mamey.png"
          title={lang === 'es' ? '🎉 ¡Trabajo Terminado!' : '🎉 Work Done!'}
          text={jobDoneAlert.text || (lang === 'es' ? 'El profesional completó el servicio. ¡Procede al pago!' : 'Service completed. Proceed to payment!')}
          actionLabel={lang === 'es' ? 'Ir al pago →' : 'Pay now →'}
          accentColor="#8B5CF6"
          onClose={() => setJobDoneAlert(null)}
          onClick={() => { setJobDoneAlert(null); navigate('orders') }}
        />
      )}

      {detailsModalOrder && (
        <OrderDetailsModal
          order={detailsModalOrder} lang={lang}
          onClose={() => setDetailsModalOrder(null)}
          onAccept={(id, eta) => {
            stopAlertSound()
            const orderSnapshot = detailsModalOrder
            const finalEta = eta || 15
            const acceptedOrder = {
              ...(orderSnapshot || { id }),
              id,
              status: 'accepted',
              estimatedTime: finalEta,
            }

            // Abrir TrackingPage al instante (sin bloquear 2.5s esperando GPS)
            setDetailsModalOrder(null)
            navigate('tracking', acceptedOrder)

            // Actualizar estado en Firestore y reabrir comunicación de inmediato
            updateDoc(doc(db, 'orders', id), {
              status: 'accepted',
              acceptedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              estimatedTime: finalEta,
            }).catch(() => {})

            reopenCommunicationForOrder({
              orderId: id,
              clientId: orderSnapshot?.clientId || null,
              proId: orderSnapshot?.proId || auth.currentUser?.uid || null,
            })

            // Enviar GPS inicial en segundo plano si el dispositivo responde rápido
            if (typeof navigator !== 'undefined' && navigator.geolocation) {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  updateDoc(doc(db, 'orders', id), {
                    proCoords: { lat: pos.coords.latitude, lng: pos.coords.longitude, updatedAt: Date.now() },
                  }).catch(() => {})
                },
                () => {},
                { enableHighAccuracy: true, timeout: 4000, maximumAge: 30000 }
              )
            }
          }}
          onDecline={(id) => {
            stopAlertSound()
            updateDoc(doc(db, 'orders', id), { status: 'cancelled', cancelledAt: serverTimestamp(), updatedAt: serverTimestamp() }).catch(() => {})
            closeCommunicationForOrder(detailsModalOrder)
            setDetailsModalOrder(null)
          }}
        />
      )}

      {systemAlert && (
        <SystemAlertModal
          alert={systemAlert}
          lang={lang}
          onNavigateProfile={() => navigate('profile')}
          onClose={() => {
            const currentId = systemAlert.id;
            setSystemAlert(null);
            updateDoc(doc(db, 'notificaciones', currentId), { read: true }).catch(() => { });
          }}
        />
      )}


      {authUser && <InAppCallManager authUser={authUser} userData={userData} lang={lang} />}

    </div>
  )
}
