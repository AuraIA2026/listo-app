import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { db, auth } from '../firebase'
import { collection, query, where, onSnapshot, doc, updateDoc, deleteDoc, addDoc } from 'firebase/firestore'
import HistoriasViewerModal from './HistoriasViewerModal'
import SubirHistoriaModal from './SubirHistoriaModal'
import { getProPlanTheme } from '../planTheme'
import { getStoryExpirationMs, parseStoryTimeMs, deleteExpiredStoryFromDb } from '../hooks/useStories'
import { isUserProfileComplete } from '../useUserData'
import './Historias.css'

const HAND_TEXTS_DELIVERY = [
  '🍔 ¿Tienes hambre?',
  '👇 ¡Presiona aquí!',
  '🛵 Delivery Listo Patrón',
  '🛍️ Víveres & Súper'
];

const HAND_TEXTS_SERVICES = [
  '🛠️ ¿Buscas un técnico?',
  '👇 Volver a Listo Patrón',
  '⚡ Electricistas & Plomeros',
  '🤝 Servicios Profesionales'
];

export default function HistoriasCarrusel({ userData, isPro, onHirePro, navigate, isMandameView = false, hideRibbon = false }) {
  const [stories, setStories] = useState([])
  const [userPendingStory, setUserPendingStory] = useState(null)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [selectedStoryIndex, setSelectedStoryIndex] = useState(0)
  const [uploadModalOpen, setUploadModalOpen] = useState(false)
  const [has5StarContract, setHas5StarContract] = useState(false)
  const [showLockNotice, setShowLockNotice] = useState(false)
  const [showIncompleteProfileNotice, setShowIncompleteProfileNotice] = useState(false)

  let storedUser = {}
  try {
    storedUser = JSON.parse(localStorage.getItem('listoUserData') || '{}')
  } catch (e) {}

  const currentEmail = String(userData?.email || auth?.currentUser?.email || storedUser?.email || '').toLowerCase().trim()
  const currentRole = String(userData?.role || storedUser?.role || '').toLowerCase().trim()

  const isAdminUser = Boolean(
    currentEmail === 'listopatron.app@gmail.com' ||
    currentRole === 'admin' ||
    userData?.isAdmin === true ||
    storedUser?.isAdmin === true
  )

  // Estado para la animación del texto alternante de la mano indicadora
  const [handTextIndex, setHandTextIndex] = useState(0)
  const [showHandPointer, setShowHandPointer] = useState(true)

  const activeHandTexts = isMandameView ? HAND_TEXTS_SERVICES : HAND_TEXTS_DELIVERY;

  // Timer para alternar el texto animado de la mano cada 2.4 segundos
  useEffect(() => {
    const timer = setInterval(() => {
      setHandTextIndex(prev => (prev + 1) % activeHandTexts.length)
    }, 2400)
    return () => clearInterval(timer)
  }, [activeHandTexts.length])

  // Timer para ocultar la mano animada automáticamente a los 7 segundos de abrir la app
  useEffect(() => {
    const hideTimer = setTimeout(() => {
      setShowHandPointer(false)
    }, 7000)
    return () => clearTimeout(hideTimer)
  }, [])

  const trackRef = useRef(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(true)

  const isProUser = isPro || userData?.role === 'pro' || userData?.role === 'professional' || userData?.type === 'pro' || localStorage.getItem('forceListoPro') === 'true'

  // Verificación estricta de Perfil Completo (usa la regla unificada de useUserData)
  const isProfileComplete = isUserProfileComplete(userData)

  // Mapa en tiempo real de planes y fotos de usuarios en Firestore para garantizar que cada historia muestre su plan y foto real (o perfil sin foto)
  const [usersPlanMap, setUsersPlanMap] = useState({})
  const [usersPhotoMap, setUsersPhotoMap] = useState({})

  const isRealProfilePhoto = (url) => Boolean(
    url &&
    typeof url === 'string' &&
    url.trim() !== '' &&
    !url.includes('randomuser.me') &&
    !url.includes('pravatar.cc') &&
    !url.includes('ui-avatars.com')
  )

  const normKey = (str) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()

  useEffect(() => {
    const unsubscribeUsers = onSnapshot(collection(db, 'users'), (snap) => {
      const map = {}
      const photoMap = {}
      snap.forEach(uDoc => {
        const u = uDoc.data()
        const resolved = u.currentPlan || u.planId || u.plan || u.membership || u.proPlan || u.subscription || u.userPlan || u.planName || u.tipoPlan || u.tier
        const rawName = u.name || u.displayName || u.fullName || u.proName || u.nombre || u.proNombre || u.verificacion?.nombre || ''
        const nameClean = String(rawName).toLowerCase().trim()
        const nameNorm = normKey(rawName)

        if (resolved) {
          map[uDoc.id] = resolved
          if (u.uid) map[u.uid] = resolved
          if (u.id) map[u.id] = resolved
          if (nameClean) map[nameClean] = resolved
          if (nameNorm) map[nameNorm] = resolved
        }

        const rawPhoto = u.photoURL || u.avatarUrl || u.profilePhoto || u.img || u.logo || ''
        const realPhoto = isRealProfilePhoto(rawPhoto) ? rawPhoto.trim() : null
        if (realPhoto) {
          photoMap[uDoc.id] = realPhoto
          if (u.uid) photoMap[u.uid] = realPhoto
          if (u.id) photoMap[u.id] = realPhoto
          if (nameClean) photoMap[nameClean] = realPhoto
          if (nameNorm) photoMap[nameNorm] = realPhoto
        }
      })
      setUsersPlanMap(map)
      setUsersPhotoMap(photoMap)
    }, (err) => console.log('Notice reading users for plan map:', err))

    return () => unsubscribeUsers()
  }, [])

  // Regla de Bienvenida (Grace Period): Pro de planes Gold, Platinum o VIP registrados en los últimos 30 días pueden subir 1 historia gratis
  const userPlanRaw = String(userData?.plan || userData?.currentPlan || userData?.planId || userData?.planName || userData?.subscription || '').toLowerCase()
  const userCreatedAt = userData?.createdAt ? new Date(userData.createdAt).getTime() : 0
  const isWithin30Days = userCreatedAt > 0 ? (Date.now() - userCreatedAt <= 30 * 24 * 60 * 60 * 1000) : true
  const isGoldOrAbove = userPlanRaw.includes('gold') || userPlanRaw.includes('platinum') || userPlanRaw.includes('vip') || userPlanRaw.includes('élite')
  const isGracePeriodEligible = isProUser && isGoldOrAbove && isWithin30Days

  // Solo pueden publicar quienes completaron su perfil (o administradores)
  const canPublishStory = isProfileComplete || isAdminUser

  // Real-time verification if the professional has at least one 4-5 star completed contract
  useEffect(() => {
    const proId = userData?.uid || userData?.id
    if (!proId || !isProUser) return

    // Fast check via local user state
    if (
      Number(userData?.rating) >= 4.0 ||
      userData?.completed5StarCount > 0 ||
      userData?.has5StarContract === true ||
      localStorage.getItem('force5StarUnlock') === 'true'
    ) {
      setHas5StarContract(true)
    }

    const qOrders = query(collection(db, 'orders'), where('proId', '==', proId))
    const unsubscribeOrders = onSnapshot(qOrders, (snap) => {
      let found5Star = false
      snap.forEach(doc => {
        const data = doc.data()
        const score = Number(data.ratingScore || data.rating || data.calificacion || 0)
        if (data.rated && score >= 4) {
          found5Star = true
        }
      })

      if (
        found5Star ||
        Number(userData?.rating) >= 4.0 ||
        (userData?.completed5StarCount && userData?.completed5StarCount > 0) ||
        userData?.has5StarContract === true
      ) {
        setHas5StarContract(true)
      } else {
        setHas5StarContract(false)
      }
    }, (err) => {
      console.log('Error listening to 5-star orders:', err)
    })

    return () => unsubscribeOrders()
  }, [userData, isProUser])

  // Real-time listener for stories from Firestore + auto-borrado de imagen/documento al cumplir 24h
  useEffect(() => {
    const qStories = query(collection(db, 'historias'))
    const unsubscribe = onSnapshot(qStories, (snapshot) => {
      const fetched = []
      const now = Date.now()
      let pendingForMe = null
      const myUid = userData?.uid || userData?.id || auth?.currentUser?.uid || storedUser?.uid || storedUser?.id
      const myNameNorm = normKey(userData?.name || userData?.displayName || storedUser?.name || '')

      snapshot.forEach(docSnap => {
        const data = docSnap.data()
        const isExpiredOrDeleted = data.status === 'expired' || data.status === 'deleted'
        const isRejected = data.status === 'rejected' || data.moderated === 'rejected' || data.rejected === true
        // REGLA ESTRICTA: Toda historia es PENDIENTE hasta que el administrador la apruebe explícitamente en el Panel Admin
        const isPending = !isRejected && (data.status === 'pending' || data.approved !== true || data.status !== 'approved' || data.validada === false || data.moderated === false)
        const isApproved = !isPending && !isRejected && data.status === 'approved' && data.approved === true

        // Detectar si el usuario actual tiene una historia en revisión esperando aprobación del admin
        if (isPending && !isRejected) {
          const authorUid = data.proId || data.proUid || data.uid || data.userId
          const authorNameNorm = normKey(data.proName || data.fullName || data.name || '')
          if ((myUid && authorUid && authorUid === myUid) || (myNameNorm && authorNameNorm && myNameNorm === authorNameNorm)) {
            pendingForMe = { id: docSnap.id, ...data }
          }
        }
        
        // Calcular tiempo exacto de expiración (máximo 24 horas)
        const expiresTime = getStoryExpirationMs(data)

        // Si está marcada expirada/eliminada, o ya fue aprobada y pasaron sus 24 horas, borrar automáticamente
        if (isExpiredOrDeleted || (isApproved && (expiresTime <= 0 || expiresTime <= now))) {
          deleteExpiredStoryFromDb(docSnap.id)
          return
        }

        const storyObj = { id: docSnap.id, ...data }

        // Historia válida ÚNICAMENTE dentro de sus 24 horas y aprobada sin rechazo por el administrador
        if (isApproved && !isRejected && expiresTime > now) {
          fetched.push(storyObj)
        }
      })

      setUserPendingStory(pendingForMe)
      fetched.sort((a, b) => parseStoryTimeMs(b.createdAt) - parseStoryTimeMs(a.createdAt))
      setStories(fetched)
    }, (error) => {
      console.log('Error reading historias snapshot:', error)
    })

    // Revisión periódica cada 60s para borrar historias cuya imagen cumpla 24h mientras la app está abierta
    const cleanupInterval = setInterval(() => {
      const now = Date.now()
      setStories(prev => prev.filter(s => {
        const exp = getStoryExpirationMs(s)
        if (exp <= 0 || exp <= now) {
          deleteExpiredStoryFromDb(s.id)
          return false
        }
        return true
      }))
    }, 60000)

    return () => {
      unsubscribe()
      clearInterval(cleanupInterval)
    }
  }, [])

  const [seenStories, setSeenStories] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('listo_seen_stories') || '[]')
    } catch {
      return []
    }
  })

  const checkScroll = () => {
    if (trackRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = trackRef.current
      setCanScrollLeft(scrollLeft > 5)
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 5)
    }
  }

  const handleScroll = (direction) => {
    if (trackRef.current) {
      const scrollAmount = direction === 'left' ? -220 : 220
      trackRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' })
      setTimeout(checkScroll, 300)
    }
  }

  const handleOpenViewer = (index) => {
    const story = stories[index]
    if (story?.id) {
      setSeenStories((prev) => {
        if (!prev.includes(story.id)) {
          const updated = [...prev, story.id]
          localStorage.setItem('listo_seen_stories', JSON.stringify(updated))
          return updated
        }
        return prev
      })
    }
    setSelectedStoryIndex(index)
    setViewerOpen(true)
  }

  const handleAddStoryClick = () => {
    if (!isProfileComplete && !isAdminUser) {
      setShowIncompleteProfileNotice(true)
      return
    }
    if (userPendingStory) {
      const confirmAnother = window.confirm(
        '⏳ Tu historia está actualmente EN REVISIÓN por el Administrador.\n\nTan pronto el Administrador la autorice en el Panel de Control, estará activa y visible por 24 horas para todos los usuarios.\n\n¿Deseas subir otra historia adicional mientras tanto?'
      )
      if (!confirmAnother) return
    }
    setUploadModalOpen(true)
  }

  const handleRibbonClick = () => {
    if (typeof navigate === 'function') {
      navigate(isMandameView ? 'home' : 'mandame');
    } else {
      const el = document.getElementById('hp-categories-section');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="historias-carrusel-wrapper">
      {/* ── CINTA MAMEY LLAMATIVA CON DESTELLOS Y MANO ANIMADA CON TEXTO ── */}
      {!hideRibbon && (
        <div className="cinta-pedidos-listo-container">
          {/* Mano animada presionando la cinta con texto alternante (Solo dura 7s al abrir la app) */}
          {showHandPointer && (
            <div 
              className="animated-hand-pointer"
              onClick={handleRibbonClick}
              title={isMandameView ? "¡Haz clic para volver a Listo Patrón!" : "¡Haz clic para entrar a Pedidos Listo!"}
            >
              <div className="hand-badge animated-fade-text" key={handTextIndex}>
                {activeHandTexts[handTextIndex]}
              </div>
              <span className="hand-emoji">👇</span>
            </div>
          )}

          <div 
            className="cinta-pedidos-listo-wrapper"
            onClick={handleRibbonClick}
          >
            <div className="cinta-pedidos-listo" style={isMandameView ? { background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 40%, #1d4ed8 80%, #1e40af 100%)', boxShadow: '0 5px 16px rgba(37, 99, 235, 0.45), 0 0 10px rgba(255, 255, 255, 0.35) inset' } : {}}>
              {isMandameView ? (
                <span className="cinta-icon moto-speed-wrap">
                  <span className="moto-emoji">🤝</span>
                </span>
              ) : (
                <span className="cinta-icon moto-speed-wrap" title="¡Delivery a toda velocidad!">
                  <span className="moto-emoji">🛵</span>
                  <span className="moto-smoke-trail">💨</span>
                  <span className="moto-speed-lines">⚡</span>
                </span>
              )}
              <div className="cinta-text-container">
                <span className="cinta-text">{isMandameView ? 'LISTO PATRÓN' : 'PEDIDOS LISTO'}</span>
                <span className="cinta-subtext">{isMandameView ? 'SERVICIOS & TÉCNICOS' : 'DELIVERY LISTO PATRÓN'}</span>
              </div>
              <span className="cinta-icon">{isMandameView ? '🛠️' : '🛍️'}</span>
              <span className="sparkle-right">✨</span>
              <div className="cinta-shine"></div>
            </div>
          </div>
        </div>
      )}


      <div className="historias-track-container">
        {canScrollLeft && (
          <button
            className="historias-scroll-btn left"
            onClick={() => handleScroll('left')}
            aria-label="Anterior"
          >
            ‹
          </button>
        )}

        <div
          className="historias-track"
          ref={trackRef}
          onScroll={checkScroll}
        >
          {/* Add Story Button for both Clients and Professionals */}
          <div className="historia-item" onClick={handleAddStoryClick} title={userPendingStory ? "Tu historia está en revisión por el Administrador" : "Subir historia"}>
            <div
              className={`historia-ring add-story-ring ${!canPublishStory ? 'locked' : ''}`}
              style={userPendingStory ? {
                background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
                boxShadow: '0 0 12px rgba(245, 158, 11, 0.65)'
              } : {}}
            >
              <div className="historia-avatar-inner">
                {(() => {
                  const myPhoto = [userData?.photoURL, userData?.avatarUrl, userData?.profilePhoto].find(isRealProfilePhoto)
                  return myPhoto ? (
                    <img
                      src={myPhoto}
                      alt="Tu perfil"
                      className="historia-avatar"
                    />
                  ) : (
                    <div className="historia-avatar no-photo-placeholder" aria-label="Perfil sin foto">
                      <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: '68%', height: '68%', marginTop: '12%' }}>
                        <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v3h20v-3c0-3.33-6.67-5-10-5z" />
                      </svg>
                    </div>
                  )
                })()}
              </div>
              <div
                className="historia-add-plus"
                style={userPendingStory ? { background: '#F59E0B', color: '#FFF', fontSize: '11px' } : {}}
              >
                {userPendingStory ? '⏳' : canPublishStory ? '+' : '🔒'}
              </div>
            </div>
            <span className="historia-label pro-label" style={userPendingStory ? { color: '#D97706', fontWeight: 800 } : {}}>
              {userPendingStory ? 'En revisión' : 'Tu Historia'}
            </span>
          </div>

          {/* Unique Professionals Stories List with Custom Plan Color Themes */}
          {(() => {
            const uniquePros = []
            const seenKeys = new Set()

            stories.forEach((story, idx) => {
              const key = story.proId || story.proUid || story.proName || story.fullName || story.id
              if (!seenKeys.has(key)) {
                seenKeys.add(key)
                const allStoryIds = stories.filter(s => (s.proId || s.proUid || s.proName || s.fullName || s.id) === key).map(s => s.id)
                const proUidKey = story.proId || story.proUid
                const proNameClean = String(story.proName || story.fullName || '').toLowerCase().trim()
                const proNameNorm = normKey(story.proName || story.fullName || '')
                const words = proNameClean.split(' ').filter(Boolean)
                const twoWords = words.length >= 2 ? `${words[0]} ${words[1]}` : ''
                const firstWord = words.length >= 1 && words[0].length >= 3 ? words[0] : ''

                const livePlan = (proUidKey && usersPlanMap[proUidKey]) ||
                                 (proNameClean && usersPlanMap[proNameClean]) ||
                                 (proNameNorm && usersPlanMap[proNameNorm])

                const finalPlan = livePlan || story.proPlan || story.plan || story.currentPlan || story.planId || story.membership || story.subscription || story.userPlan || story.planName

                const currentUserNameNorm = normKey(userData?.name || userData?.displayName || '')
                const isCurrentUserStory = Boolean(
                  (proUidKey && (proUidKey === userData?.uid || proUidKey === userData?.id)) ||
                  (proNameNorm && currentUserNameNorm && proNameNorm === currentUserNameNorm)
                )
                const isListoBrand = proNameClean.includes('listo patron') || proNameNorm.includes('listo patron') || proNameClean.includes('listo patrón')

                const currentUserPhoto = isCurrentUserStory
                  ? [userData?.photoURL, userData?.avatarUrl, userData?.profilePhoto, localStorage.getItem('user_photo_url'), isListoBrand ? '/logo192.png' : null].find(isRealProfilePhoto)
                  : null

                const resolvedProAvatar =
                  (proUidKey && usersPhotoMap[proUidKey]) ||
                  currentUserPhoto ||
                  (proNameClean && usersPhotoMap[proNameClean]) ||
                  (proNameNorm && usersPhotoMap[proNameNorm]) ||
                  (isRealProfilePhoto(story.proAvatar) ? story.proAvatar : null) ||
                  (isListoBrand ? '/logo192.png' : null) ||
                  null

                // Detectar si el usuario o alguna de sus historias tiene una oferta activa
                const proStories = stories.filter(s => (s.proId || s.proUid || s.proName || s.fullName || s.id) === key)
                const offerStory = proStories.find(s => s.sticker || s.hasOffer || s.type === 'oferta_flash' || s.offerText)
                const rawSticker = offerStory?.sticker || story.sticker || story.offerSticker || ''
                const percentMatch = rawSticker.match(/\d+%/)?.[0]
                const offerBadgeText = percentMatch ? `${percentMatch} OFF` : '% OFF'
                const hasOffer = Boolean(offerStory || story.hasOffer || rawSticker || story.type === 'oferta_flash')

                uniquePros.push({
                  key,
                  firstIndex: idx,
                  proName: story.proName || story.fullName,
                  proAvatar: resolvedProAvatar,
                  proPlan: finalPlan,
                  proRating: story.proRating || story.rating || story.calificacion || 5.0,
                  allStoryIds,
                  hasOffer,
                  offerBadgeText,
                  rawSticker
                })
              }
            })

            return uniquePros.map((pro) => {
              const isAllSeen = pro.allStoryIds.every(id => seenStories.includes(id))
              const theme = getProPlanTheme(pro.proPlan, pro.proRating)

              return (
                <div
                  key={pro.key}
                  className="historia-item"
                  onClick={() => handleOpenViewer(pro.firstIndex)}
                >
                  <div
                    className={`historia-ring ${isAllSeen ? 'seen' : ''}`}
                    style={isAllSeen ? {
                      background: 'rgba(255, 255, 255, 0.15)',
                      border: `2px solid ${theme.color}`,
                      boxShadow: `0 2px 8px ${theme.color}44`
                    } : {
                      background: theme.ringGradient,
                      boxShadow: `0 4px 14px ${theme.color}55`
                    }}
                  >
                    <div className="historia-avatar-inner">
                      {pro.proAvatar ? (
                        <img
                          src={pro.proAvatar}
                          alt={pro.proName}
                          className="historia-avatar"
                        />
                      ) : (
                        <div className="historia-avatar no-photo-placeholder" aria-label="Perfil sin foto">
                          <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: '68%', height: '68%', marginTop: '12%' }}>
                            <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v3h20v-3c0-3.33-6.67-5-10-5z" />
                          </svg>
                        </div>
                      )}
                    </div>
                    {/* STICKER CIRCULAR ANIMADO % OFF CUANDO EL USUARIO TIENE OFERTA */}
                    {pro.hasOffer && (
                      <div 
                        className="historia-offer-badge-circle"
                        title={pro.rawSticker || '¡Este usuario tiene una oferta activa!'}
                      >
                        <span>{pro.offerBadgeText}</span>
                      </div>
                    )}
                    {/* El distintivo de plan (GOLD, PLATINUM, VIP, BÁSICO) SIEMPRE permanece visible */}
                    <span 
                      className="historia-plan-badge-tag" 
                      style={{ 
                        background: theme.badgeBg, 
                        color: theme.badgeColor,
                        opacity: isAllSeen ? 0.85 : 1
                      }}
                    >
                      {theme.tag}
                    </span>
                  </div>
                  <span className="historia-label" title={pro.proName}>
                    {pro.proName}
                  </span>
                </div>
              )
            })
          })()}
        </div>

        {canScrollRight && (
          <button
            className="historias-scroll-btn right"
            onClick={() => handleScroll('right')}
            aria-label="Siguiente"
          >
            ›
          </button>
        )}
      </div>

      {/* Fullscreen Story Viewer Modal */}
      <HistoriasViewerModal
        isOpen={viewerOpen}
        onClose={() => setViewerOpen(false)}
        stories={stories}
        initialIndex={selectedStoryIndex}
        userData={userData}
        onHirePro={onHirePro}
        navigate={navigate}
      />

      {/* Upload Story Modal for 5-Star Eligible Professionals */}
      <SubirHistoriaModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        userData={userData}
        onStoryUploaded={() => console.log('Historia subida')}
      />

      {/* Exotic Floating Lock Notice Modal for Professionals needing 4-5 stars */}
      {showLockNotice && createPortal(
        <div className="subir-historia-modal-overlay" onClick={() => setShowLockNotice(false)}>
          <div 
            className="subir-historia-modal-card" 
            onClick={e => e.stopPropagation()} 
            style={{ 
              textAlign: 'center', 
              padding: '28px 22px', 
              background: 'linear-gradient(145deg, #0F172A 0%, #1E1B4B 50%, #0F172A 100%)',
              border: '1.5px solid rgba(245, 158, 11, 0.4)',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 35px rgba(245, 158, 11, 0.25)',
              borderRadius: '24px',
              color: '#FFFFFF'
            }}
          >
            {/* Exotic Animated Trophy & Star Badge */}
            <div style={{ position: 'relative', display: 'inline-block', margin: '0 auto 12px' }}>
              <div style={{ fontSize: '54px', filter: 'drop-shadow(0 0 16px rgba(245, 158, 11, 0.6))' }}>
                🏆
              </div>
              <span style={{ position: 'absolute', bottom: '-4px', right: '-8px', fontSize: '20px' }}>⭐</span>
            </div>

            <div style={{ display: 'inline-block', background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.2), rgba(242, 96, 0, 0.2))', border: '1px solid rgba(245, 158, 11, 0.5)', padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: '900', color: '#FBBF24', letterSpacing: '0.5px', marginBottom: '10px' }}>
              👑 REQUISITO DE SOCIO VIP
            </div>

            <h3 style={{ margin: '0 0 10px 0', fontSize: '19px', fontWeight: '900', background: 'linear-gradient(135deg, #FFFFFF, #FDE68A)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              Desbloquea tus Historias de 24h
            </h3>

            <p style={{ fontSize: '13.5px', color: '#CBD5E1', lineHeight: 1.6, marginBottom: '22px' }}>
              Para garantizar la máxima calidad en <strong>Listo Patrón</strong>, la función de publicar Historias de Trabajo de 24h está reservada exclusivamente para profesionales que hayan obtenido una calificación de <strong style={{ color: '#FBBF24' }}>4 a 5 Estrellas ⭐⭐⭐⭐⭐ por contrato / trabajo finalizado</strong>.
              <br /><br />
              ¡Completa tu próximo contrato con responsabilidad, puntualidad y excelencia para recibir de 4 a 5 estrellas de tu cliente y desbloquear tus Historias!
            </p>

            <button
              onClick={() => setShowLockNotice(false)}
              style={{
                width: '100%',
                padding: '14px',
                borderRadius: '16px',
                border: 'none',
                background: 'linear-gradient(135deg, #F59E0B 0%, #F26000 100%)',
                color: '#ffffff',
                fontWeight: '900',
                fontSize: '14.5px',
                cursor: 'pointer',
                boxShadow: '0 6px 20px rgba(242, 96, 0, 0.5)',
                transition: 'all 0.2s ease'
              }}
            >
              ⭐ ¡Entendido, a dar un servicio de 5 Estrellas!
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Exotic Floating Lock Notice Modal for Incomplete Profile */}
      {showIncompleteProfileNotice && createPortal(
        <div className="subir-historia-modal-overlay" onClick={() => setShowIncompleteProfileNotice(false)}>
          <div 
            className="subir-historia-modal-card" 
            onClick={e => e.stopPropagation()} 
            style={{ 
              textAlign: 'center', 
              padding: '28px 22px', 
              background: 'linear-gradient(145deg, #0F172A 0%, #1E1B4B 50%, #0F172A 100%)',
              border: '1.5px solid rgba(239, 68, 68, 0.5)',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 35px rgba(239, 68, 68, 0.25)',
              borderRadius: '24px',
              color: '#FFFFFF'
            }}
          >
            <div style={{ position: 'relative', display: 'inline-block', margin: '0 auto 12px' }}>
              <div style={{ fontSize: '54px', filter: 'drop-shadow(0 0 16px rgba(239, 68, 68, 0.6))' }}>
                📝
              </div>
              <span style={{ position: 'absolute', bottom: '-4px', right: '-8px', fontSize: '20px' }}>🔒</span>
            </div>

            <div style={{ display: 'inline-block', background: 'rgba(239, 68, 68, 0.2)', border: '1px solid #EF4444', padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: '900', color: '#F87171', letterSpacing: '0.5px', marginBottom: '10px' }}>
              🔒 PERFIL INCOMPLETO
            </div>

            <h3 style={{ margin: '0 0 10px 0', fontSize: '19px', fontWeight: '900', color: '#FFFFFF' }}>
              ¡Completa tu Perfil para publicar Historias!
            </h3>

            <p style={{ fontSize: '13.5px', color: '#CBD5E1', lineHeight: 1.6, marginBottom: '22px' }}>
              Para garantizar la seguridad, autenticidad y confianza en la comunidad de <strong>Listo Patrón</strong>, <strong style={{ color: '#F87171' }}>{isProUser ? 'los profesionales deben completar y aprobar su Verificación Profesional' : 'debes tener tu Perfil Completo (Foto, Nombre y Teléfono)'}</strong> para poder publicar Historias de Trabajo de 24h.
            </p>

            <button
              onClick={() => {
                setShowIncompleteProfileNotice(false)
                if (navigate) navigate('profile', { screen: isProUser ? 'verification' : 'completar-perfil' })
              }}
              style={{
                width: '100%',
                padding: '14px',
                borderRadius: '16px',
                border: 'none',
                background: 'linear-gradient(135deg, #F26000 0%, #FF7A1A 100%)',
                color: '#ffffff',
                fontWeight: '900',
                fontSize: '14.5px',
                cursor: 'pointer',
                boxShadow: '0 6px 20px rgba(242, 96, 0, 0.5)',
                transition: 'all 0.2s ease'
              }}
            >
              👉 ¡Ir a Completar mi Perfil Ahora!
            </button>
          </div>
        </div>,
        document.body
      )}

    </div>
  )
}
