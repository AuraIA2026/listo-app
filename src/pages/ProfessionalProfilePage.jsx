import { useState, useEffect } from 'react'
import { collection, query, where, getDocs, doc, updateDoc, arrayUnion, arrayRemove, addDoc, serverTimestamp, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { CATEGORIES, ALL_SUBCATEGORIES } from '../categories'
import { useUserData } from '../useUserData'
import logoListo from '../assets/logo_listo.png'
import HistoriasViewerModal from '../components/HistoriasViewerModal'
import StoryAvatar from '../components/StoryAvatar'
import { useStories } from '../hooks/useStories'
import ExoticWorkPortfolio from '../components/ExoticWorkPortfolio'
import PhotoNoticeModal from '../components/PhotoNoticeModal'
import ProAvailabilityCountdown from '../components/ProAvailabilityCountdown'
import { subscribeActiveContract } from '../utils/activeContractGuard'
import { computeEstimatedFinishMs } from '../utils/workTimerUtils'
import './ProfessionalProfilePage.css'

const txt = {
  es: {
    reviews: 'Reseñas',
    photos: 'Trabajos Realizados',
    book: 'Contratar',
    chat: 'Enviar mensaje',
    available: 'Disponible ahora',
    busy: 'Profesional ocupado',
    writeReview: 'Escribe tu reseña',
    reviewPlaceholder: 'Describe tu experiencia con este profesional...',
    submitReview: 'Publicar reseña',
    reviewTitle: 'Calificar a',
    selectRating: 'Selecciona una calificación',
    reviewSent: '¡Reseña publicada!',
    reviewSentSub: 'Gracias por tu opinión',
    noPhotos: 'Este profesional aún no ha subido fotos',
    noReviews: 'Aún no hay reseñas',
    noReviewsSub: 'Sé el primero en calificar',
    addPhoto: 'Subir foto de trabajo',
    photoUploaded: '¡Foto subida!',
    jobs: 'trabajos',
    years: 'años exp.',
    viewAll: 'Ver todas',
    hide: 'Ocultar',
    service: 'Servicio',
    verifiedPro: 'Profesional verificado',
  },
  en: {
    reviews: 'Reviews',
    photos: 'Work Completed',
    book: 'Book service',
    chat: 'Send message',
    available: 'Available now',
    busy: 'Professional busy',
    writeReview: 'Write your review',
    reviewPlaceholder: 'Describe your experience with this professional...',
    submitReview: 'Post review',
    reviewTitle: 'Rate',
    selectRating: 'Select a rating',
    reviewSent: 'Review posted!',
    reviewSentSub: 'Thank you for your feedback',
    noPhotos: 'This professional has not uploaded photos yet',
    noReviews: 'No reviews yet',
    noReviewsSub: 'Be the first to rate',
    addPhoto: 'Upload work photo',
    photoUploaded: 'Photo uploaded!',
    jobs: 'jobs',
    years: 'yrs exp.',
    viewAll: 'View all',
    hide: 'Hide',
    service: 'Service',
    verifiedPro: 'Verified professional',
  }
}

const mockReviews = [
  { id: 1, user: 'María López', avatar: 'ML', color: '#F26000', rating: 5, comment: 'Excelente trabajo, muy profesional y puntual. Lo recomiendo al 100%.', date: '20 Feb 2026', service: 'Instalación eléctrica' },
  { id: 2, user: 'Pedro Sánchez', avatar: 'PS', color: '#C24D00', rating: 4, comment: 'Buen trabajo, llegó a tiempo y resolvió el problema rápido.', date: '15 Feb 2026', service: 'Reparación de circuito' },
  { id: 3, user: 'Ana Rodríguez', avatar: 'AR', color: '#FF8533', rating: 5, comment: '¡Increíble! Muy limpio y ordenado. Ya lo contraté dos veces.', date: '10 Feb 2026', service: 'Instalación eléctrica' },
  { id: 4, user: 'Luis García', avatar: 'LG', color: '#7A3000', rating: 3, comment: 'Buen trabajo pero llegó un poco tarde.', date: '5 Feb 2026', service: 'Reparación general' },
]

const compressImage = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = (e) => {
    const img = new Image()
    img.onload = () => {
      const MAX = 600
      let { width, height } = img
      if (width > height) { if (width > MAX) { height = Math.round(height * MAX / width); width = MAX } }
      else { if (height > MAX) { width = Math.round(width * MAX / height); height = MAX } }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.75))
    }
    img.onerror = reject; img.src = e.target.result
  }
  reader.onerror = reject; reader.readAsDataURL(file)
})


function Stars({ rating, interactive = false, onRate }) {
  const [hovered, setHovered] = useState(0)
  return (
    <div className="stars-row">
      {[1,2,3,4,5].map(n => (
        <span
          key={n}
          className={`star ${n <= (interactive ? (hovered || rating) : rating) ? 'lit' : ''} ${interactive ? 'interactive' : ''}`}
          onMouseEnter={() => interactive && setHovered(n)}
          onMouseLeave={() => interactive && setHovered(0)}
          onClick={() => interactive && onRate && onRate(n)}
        >★</span>
      ))}
    </div>
  )
}

function ReviewCard({ review }) {
  return (
    <div className="review-card">
      <div className="review-top">
        <div className="review-avatar" style={{ background: review.color }}>{review.avatar}</div>
        <div className="review-meta">
          <p className="review-user">{review.user}</p>
          <p className="review-service">{review.service}</p>
        </div>
        <div className="review-right">
          <Stars rating={review.rating} />
          <p className="review-date">{review.date}</p>
        </div>
      </div>
      <p className="review-comment">{review.comment}</p>
    </div>
  )
}

function PhotoGrid({ photos, lang, isOwnProfile, onUploadPhoto, onDeletePhoto, hasPendingWork, proName = '', proCategory = '', onHireClick, onRequestPhotoNotice }) {
  const T = txt[lang]
  const [lightbox, setLightbox] = useState(null)

  const handleFileChange = (e) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    onUploadPhoto(files)
    e.target.value = ''
  }

  return (
    <div className="photo-section">
      <input id="pro-work-upload" type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={handleFileChange} />

      {hasPendingWork && (
        <div style={{ background: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: '12px', padding: '12px 16px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '20px' }}>⏳</span>
          <div>
            <p style={{ margin: 0, fontWeight: '700', fontSize: '13px', color: '#92400E' }}>
              {lang === 'es' ? 'Fotos de trabajos en revisión por el Administrador' : 'Work photos under Admin review'}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#B45309' }}>
              {lang === 'es' ? 'Tus fotos enviadas se publicarán en tu portafolio en cuanto sean autorizadas por Central de Mando.' : 'Your submitted photos will be published to your portfolio as soon as authorized.'}
            </p>
          </div>
        </div>
      )}
      
      {photos.length === 0 && !isOwnProfile && (
         <div style={{ textAlign: 'center', padding: '40px 20px' }}>
            <span style={{ fontSize: 40, display: 'block', marginBottom: 12 }}>📸</span>
            <p style={{ fontWeight: 'bold', margin: 0, color: '#333' }}>{T.noPhotos}</p>
         </div>
      )}

      {/* Álbum Exótico de Trabajos Realizados */}
      <ExoticWorkPortfolio 
        lang={lang}
        photos={photos}
        proName={proName}
        proCategory={proCategory}
        onHireClick={onHireClick}
        isOwnProfile={isOwnProfile}
        onUploadPhoto={onUploadPhoto}
      />

      <div className="photos-grid-title-wrap">
        <h2 className="photos-grid-title">{T.photos}</h2>
      </div>

      <div className="photos-grid">
        {isOwnProfile && (
          <button className="photo-upload-btn-new" onClick={() => document.getElementById('pro-work-upload').click()}>
            <span className="upload-icon">➕</span>
            <span className="upload-text">Subir Trabajo</span>
          </button>
        )}
        {photos.map((photo, index) => {
          const photoUrl = typeof photo === 'string' ? photo : photo.url
          const caption = typeof photo === 'string' ? 'Trabajo realizado' : (photo.caption || 'Trabajo realizado')
          const photoId = typeof photo === 'string' ? `img-${index}` : (photo.id || index)
          const isPortfolioPhoto = typeof photoId === 'string' && photoId.startsWith('port-')
          const isMockPhoto = typeof photoId === 'string' && photoId.startsWith('mock-')

          return (
            <div key={photoId} className="photo-thumb-wrapper">
              <button className="photo-thumb" onClick={() => setLightbox({ url: photoUrl, caption })}>
                <img src={photoUrl} alt={caption} loading="lazy" decoding="async" />
                <div className="photo-overlay"><span>{caption}</span></div>
              </button>
              {isOwnProfile && !isMockPhoto && (
                <button className="delete-photo-btn" onClick={(e) => { e.stopPropagation(); onDeletePhoto(photoUrl, isPortfolioPhoto) }} title="Eliminar foto">
                  ✕
                </button>
              )}
            </div>
          )
        })}
      </div>

      {lightbox && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <div className="lightbox-content" onClick={e => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setLightbox(null)}>✕</button>
            <img src={lightbox.url} alt={lightbox.caption} />
            <p className="lightbox-caption">{lightbox.caption}</p>
          </div>
        </div>
      )}
    </div>
  )
}

function WriteReview({ lang, proName, onSubmit }) {
  const T = txt[lang]
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [service, setService] = useState('')
  const [sent, setSent] = useState(false)

  const handleSubmit = () => {
    if (!rating || !comment.trim()) return
    setSent(true)
    onSubmit({ rating, comment, service })
  }

  if (sent) return (
    <div className="review-sent">
      <span>🎉</span>
      <p>{T.reviewSent}</p>
      <span className="review-sent-sub">{T.reviewSentSub}</span>
    </div>
  )

  return (
    <div className="write-review">
      <p className="write-review-title">{T.reviewTitle} {proName}</p>
      <Stars rating={rating} interactive onRate={setRating} />
      {rating === 0 && <p className="rating-hint">{T.selectRating}</p>}
      <input
        className="review-service-input"
        placeholder={T.service}
        value={service}
        onChange={e => setService(e.target.value)}
      />
      <textarea
        className="review-textarea"
        placeholder={T.reviewPlaceholder}
        value={comment}
        onChange={e => setComment(e.target.value)}
        rows={3}
      />
      <button
        className={`review-submit-btn ${rating && comment.trim() ? 'active' : ''}`}
        disabled={!rating || !comment.trim()}
        onClick={handleSubmit}
      >
        {T.submitReview}
      </button>
    </div>
  )
}

const getPlanTemplate = (planId) => {
  const p = (planId || '').toLowerCase()
  if (p.includes('vip') || p.includes('elite') || p.includes('ilimitado')) {
    return '/templates/VIP.png'
  } else if (p.includes('platinum') || p.includes('platino')) {
    return '/templates/PLATINUM.png'
  } else if (p.includes('gold')) {
    return '/templates/GOLD.png'
  }
  return '/templates/ESTANDAR.png'
}

const formatFirstNameAndInitial = (fullName) => {
  if (!fullName) return ''
  const parts = fullName.trim().split(/\s+/)
  if (parts.length === 0) return ''
  const firstName = parts[0]
  const formattedFirst = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase()
  if (parts.length === 1) return formattedFirst
  const lastInitial = parts[parts.length - 1][0] || ''
  return `${formattedFirst} ${lastInitial.toLowerCase()}.`
}

const formatProfession = (category) => {
  if (!category || String(category).toLowerCase() === 'unknown' || String(category).toLowerCase() === 'desconocido') return ''
  return category.charAt(0).toUpperCase() + category.slice(1).toLowerCase()
}

const getProMemberSinceText = (proObj, lang = 'es') => {
  if (proObj?.createdAt) {
    try {
      const date = proObj.createdAt.toDate ? proObj.createdAt.toDate() : new Date(proObj.createdAt)
      return date.toLocaleDateString(lang === 'es' ? 'es-DO' : 'en-US', { month: 'short', year: 'numeric' })
    } catch (e) {
      console.error(e)
    }
  }
  if (proObj?.verificacion?.fechaAprobacion) {
    try {
      const date = new Date(proObj.verificacion.fechaAprobacion)
      return date.toLocaleDateString(lang === 'es' ? 'es-DO' : 'en-US', { month: 'short', year: 'numeric' })
    } catch (e) {
      console.error(e)
    }
  }
  return lang === 'es' ? 'Reciente' : 'Recent'
}

export default function ProfessionalProfilePage({ lang = 'es', navigate, professional }) {
  const T = txt[lang]
  const { userData } = useUserData()

  const pro = professional || {
    name: 'Carlos Méndez', categoryEs: 'Mecánico', categoryEn: 'Mechanic',
    icon: '🔧', rating: 4.9, reviews: 128, price: 'RD$800/hr',
    location: 'Santo Domingo', avatar: 'CM', available: true, id: 1
  }

  const isOwnProfile = userData && (userData.uid === pro.id || userData.uid === pro.uid)
  const displayPro = isOwnProfile ? userData : pro

  const [activeTab, setActiveTab] = useState(pro.autoWriteReview ? 'reviews' : 'photos')
  const [reviews, setReviews] = useState([])
  const [proPhotos, setProPhotos] = useState([])
  const [loadingReviews, setLoadingReviews] = useState(true)
  const [showWriteReview, setShowWriteReview] = useState(pro.autoWriteReview || false)
  const [showPhotoOptions, setShowPhotoOptions] = useState(false)
  const [pendingRequests, setPendingRequests] = useState([])
  const [proStories, setProStories] = useState([])
  const [showStoryViewer, setShowStoryViewer] = useState(false)
  const [hasHiredPro, setHasHiredPro] = useState(false)
  const [showGuaranteeModal, setShowGuaranteeModal] = useState(false)
  const [showPhotoNotice, setShowPhotoNotice] = useState(false)
  const [photoNoticeTarget, setPhotoNoticeTarget] = useState(null)
  const [liveBusyInfo, setLiveBusyInfo] = useState({
    isBusy: false,
    busyUntilMs: null,
    workLabel: '',
  })
  const [liveProDoc, setLiveProDoc] = useState(null)

  // Escuchar en tiempo real el perfil del profesional + sus órdenes activas para mostrar
  // "🔴 Profesional ocupado" y el temporizador regresivo "Este profesional estará disponible en:"
  useEffect(() => {
    const proUid = displayPro.uid || displayPro.id
    if (!proUid || typeof proUid !== 'string') {
      setLiveBusyInfo({ isBusy: false, busyUntilMs: null, workLabel: '' })
      return
    }

    let userSnapData = null
    let activeOrderData = null

    const recompute = () => {
      if (activeOrderData) {
        const endMs = computeEstimatedFinishMs(activeOrderData)
        setLiveBusyInfo({
          isBusy: true,
          busyUntilMs: endMs || (userSnapData?.isBusyWorking ? userSnapData.busyUntilMs : null) || null,
          workLabel: activeOrderData.estimatedWorkLabel || userSnapData?.busyWorkLabel || '',
        })
        return
      }
      if (userSnapData?.isBusyWorking && userSnapData?.busyUntilMs) {
        setLiveBusyInfo({
          isBusy: true,
          busyUntilMs: userSnapData.busyUntilMs,
          workLabel: userSnapData.busyWorkLabel || '',
        })
        return
      }
      setLiveBusyInfo({ isBusy: false, busyUntilMs: null, workLabel: '' })
    }

    const unsubUser = onSnapshot(doc(db, 'users', proUid), (snap) => {
      if (snap.exists()) {
        userSnapData = snap.data()
        setLiveProDoc(userSnapData)
      } else {
        userSnapData = null
      }
      recompute()
    }, () => {})

    const qOrders = query(
      collection(db, 'orders'),
      where('proId', '==', proUid)
    )
    const ACTIVE_STATUSES = ['working', 'accepted', 'confirmado', 'onway', 'arrived', 'trato']
    const unsubOrders = onSnapshot(qOrders, (snap) => {
      const candidates = []
      snap.forEach((docSnap) => {
        const d = docSnap.data()
        if (d.type === 'delivery' || d.fulfillmentType === 'pickup' || d.source === 'pedidos_listo') return
        const st = String(d.status || '').toLowerCase().trim()
        if (ACTIVE_STATUSES.includes(st)) {
          candidates.push({ id: docSnap.id, ...d })
        }
      })
      // Priorizar órdenes en estado 'working' con tiempo estimado, y luego las más recientes
      candidates.sort((a, b) => {
        const aWork = a.status === 'working' ? 1 : 0
        const bWork = b.status === 'working' ? 1 : 0
        if (bWork !== aWork) return bWork - aWork
        const aEnd = computeEstimatedFinishMs(a) || 0
        const bEnd = computeEstimatedFinishMs(b) || 0
        if (bEnd !== aEnd) return bEnd - aEnd
        return (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0)
      })
      activeOrderData = candidates[0] || null
      recompute()
    }, () => {})

    return () => {
      unsubUser()
      unsubOrders()
    }
  }, [displayPro.uid, displayPro.id])

  const effectiveAvailable = liveProDoc && typeof liveProDoc.available === 'boolean'
    ? liveProDoc.available
    : Boolean(displayPro.available)
  const isProBusyNow = Boolean(liveBusyInfo.isBusy)

  const handleRequestPhotoNotice = (target) => {
    setPhotoNoticeTarget(target)
    setShowPhotoNotice(true)
  }

  const handlePhotoNoticeContinue = () => {
    setShowPhotoNotice(false)
    if (photoNoticeTarget === 'work') {
      document.getElementById('pro-work-upload')?.click()
    } else if (photoNoticeTarget === 'cover') {
      document.getElementById('pro-cover-upload')?.click()
    } else if (photoNoticeTarget === 'avatar') {
      document.getElementById('pro-avatar-upload')?.click()
    } else if (photoNoticeTarget === 'avatar-cam') {
      document.getElementById('pro-avatar-camera')?.click()
    }
  }

  const { getProStoryData } = useStories()
  const fetchedStoryData = getProStoryData(displayPro)
  const proStoryData = (proStories && proStories.length > 0)
    ? { stories: proStories, firstIndex: 0, isAllSeen: false, count: proStories.length }
    : fetchedStoryData

  const handleBookClick = () => {
    if (navigate) navigate('booking', displayPro)
  }

  useEffect(() => {
    const proUid = displayPro.uid || displayPro.id
    if (!proUid) return

    const qStories = query(collection(db, 'historias'), where('proId', '==', proUid))
    const unsub = onSnapshot(qStories, (snapshot) => {
      const now = Date.now()
      const list = []
      snapshot.forEach(docSnap => {
        const data = docSnap.data()
        const isRejected = data.status === 'rejected' || data.moderated === 'rejected' || data.rejected === true
        const isPending = !isRejected && (data.status === 'pending' || data.approved !== true || data.status !== 'approved' || data.validada === false || data.moderated === false)
        const isApproved = !isPending && !isRejected && data.status === 'approved' && data.approved === true
        
        let expiresTime = 0
        if (data.expiresAt) {
          expiresTime = new Date(data.expiresAt).getTime()
        } else if (data.createdAt) {
          expiresTime = new Date(data.createdAt).getTime() + (24 * 60 * 60 * 1000)
        }

        if (isApproved && !isRejected && expiresTime > now) {
          list.push({ id: docSnap.id, ...data })
        }
      })
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      setProStories(list)
    }, err => console.log('Error fetching pro stories:', err))

    return () => unsub()
  }, [displayPro.uid, displayPro.id])

  useEffect(() => {
    if (!isOwnProfile || !userData?.uid) return
    const q = query(
      collection(db, 'profile_edit_requests'),
      where('userId', '==', userData.uid),
      where('status', '==', 'pending')
    )
    const unsub = onSnapshot(q, (snap) => {
      setPendingRequests(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    }, (err) => console.error(err))

    return () => unsub()
  }, [isOwnProfile, userData?.uid])

  const hasPendingPhoto = pendingRequests.some(r => r.type === 'photo')
  const hasPendingCover = pendingRequests.some(r => r.type === 'cover')
  const hasPendingWork  = pendingRequests.some(r => r.type === 'work_photo')
  const avatarColors = ['#F26000','#C24D00','#FF8533','#7A3000','#FFB380']
  const proColor = avatarColors[displayPro.id % avatarColors.length] || '#F26000'

  // Solo mostrar el botón de chat si existe un contrato ACTIVO aceptado con este profesional
  useEffect(() => {
    const proUid = displayPro.uid || displayPro.id
    if (!userData?.uid || !proUid || isOwnProfile) {
      setHasHiredPro(false)
      return
    }
    const unsub = subscribeActiveContract(userData.uid, proUid, (state) => {
      setHasHiredPro(Boolean(state.hasActiveContract))
    })
    return () => unsub()
  }, [userData?.uid, displayPro.uid, displayPro.id, isOwnProfile])

  useEffect(() => {
    const fetchData = async () => {
      try {
        const q = query(
          collection(db, 'orders'),
          where('proId', '==', displayPro.id || displayPro.uid)
        )
        const snapshot = await getDocs(q)
        const fetchedReviews = []
        const fetchedEvidences = []
        let photoIdCounter = 1
        snapshot.forEach(doc => {
          const d = doc.data()
          if (d.rated === true || typeof d.ratingScore === 'number') {
            fetchedReviews.push({
              id: doc.id,
              user: d.reviewerName || d.clientName || 'Cliente',
              avatar: (d.reviewerName || d.clientName || 'C').substring(0,2).toUpperCase(),
              color: avatarColors[Math.floor(Math.random() * avatarColors.length)],
              rating: d.ratingScore || 5,
              comment: d.ratingComment || '',
              date: d.dateToken || 'Reciente',
              service: d.proSpecialty || d.specialty || 'Servicio General',
              createdAt: d.createdAt?.seconds || 0
            })
          }
          if (d.evidences && Array.isArray(d.evidences) && d.evidences.length > 0) {
            d.evidences.forEach(url => {
              fetchedEvidences.push({
                id: photoIdCounter++,
                url: url,
                caption: d.evidenceText || d.specialty || d.proSpecialty || 'Evidencia de trabajo completado',
                createdAt: d.createdAt?.seconds || 0
              })
            })
          }
        })
        
        fetchedEvidences.sort((a,b) => b.createdAt - a.createdAt)
        setProPhotos(fetchedEvidences)

        if (fetchedReviews.length === 0) {
          setReviews([])
        } else {
          fetchedReviews.sort((a,b) => b.createdAt - a.createdAt)
          setReviews(fetchedReviews)
        }
      } catch (e) {
        console.error('Error fetching data:', e)
        setReviews([])
      } finally {
        setLoadingReviews(false)
      }
    }
    fetchData()
  }, [displayPro.id, displayPro.uid])

  const avgRating = reviews.length > 0 
    ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) 
    : (displayPro.rating && Number(displayPro.rating) > 0 ? Number(displayPro.rating).toFixed(1) : '0.0')

  const ratingDist = [5,4,3,2,1].map(n => ({
    n,
    count: reviews.filter(r => r.rating === n).length,
    pct: reviews.length > 0 ? Math.round((reviews.filter(r => r.rating === n).length / reviews.length) * 100) : 0
  }))

  const handleNewReview = ({ rating, comment, service }) => {
    setReviews(prev => [{
      id: prev.length + 1,
      user: 'Tú',
      avatar: 'TU',
      color: '#F26000',
      rating,
      comment,
      date: 'Hoy',
      service: service || 'Servicio general'
    }, ...prev])
    setShowWriteReview(false)
  }

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const base64 = await compressImage(file)
      
      // Enviar solicitud de cambio de portada al administrador
      const docRef = await addDoc(collection(db, 'profile_edit_requests'), {
        userId: userData.uid,
        userName: userData.name || displayPro.name,
        requestedChanges: { coverURL: base64 },
        status: 'pending',
        createdAt: serverTimestamp(),
        type: 'cover'
      })

      // Registrar notificación para el administrador
      await addDoc(collection(db, 'notificaciones'), {
        userId: 'admin',
        fromUserId: userData.uid,
        editRequestId: docRef.id,
        userEmail: userData.email || '',
        userName: userData.name || displayPro.name || 'Profesional',
        requestedChanges: { coverURL: base64 },
        type: 'new_edit_request_cover',
        title: '🖼️ SOLICITUD DE CAMBIO DE PORTADA',
        text: `El profesional ${userData.name || displayPro.name || 'Un profesional'} ha solicitado actualizar su foto de portada.`,
        read: false,
        createdAt: serverTimestamp(),
        date: new Date().toISOString()
      })

      alert(lang === 'es' 
        ? "Tu solicitud de cambio de foto de portada ha sido enviada al administrador para su aprobación. Se actualizará una vez sea aprobada por Central de Mando."
        : "Your cover photo change request has been sent to the administrator for approval. It will update once approved by Central de Mando."
      )
    } catch (err) {
      console.error("Error uploading cover request:", err)
      alert(lang === 'es' ? "Error al enviar la solicitud de cambio de portada." : "Error sending cover change request.")
    }
  }

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const base64 = await compressImage(file)
      
      // Enviar solicitud de cambio de foto al administrador
      const docRef = await addDoc(collection(db, 'profile_edit_requests'), {
        userId: userData.uid,
        userName: userData.name || displayPro.name,
        requestedChanges: { photoURL: base64 },
        status: 'pending',
        createdAt: serverTimestamp(),
        type: 'photo'
      })

      // Registrar notificación para el administrador
      await addDoc(collection(db, 'notificaciones'), {
        userId: 'admin',
        fromUserId: userData.uid,
        editRequestId: docRef.id,
        userEmail: userData.email || '',
        userName: userData.name || displayPro.name || 'Profesional',
        requestedChanges: { photoURL: base64 },
        type: 'new_edit_request_photo',
        title: '🖼️ SOLICITUD DE CAMBIO DE FOTO',
        text: `El profesional ${userData.name || displayPro.name || 'Un profesional'} ha solicitado actualizar su foto de perfil.`,
        read: false,
        createdAt: serverTimestamp(),
        date: new Date().toISOString()
      })

      alert(lang === 'es' 
        ? "Tu solicitud de cambio de foto de perfil ha sido enviada al administrador para su aprobación. Se actualizará una vez sea aprobada por Central de Mando."
        : "Your profile photo change request has been sent to the administrator for approval. It will update once approved by Central de Mando."
      )
    } catch (err) {
      console.error("Error uploading avatar request:", err)
      alert(lang === 'es' ? "Error al enviar la solicitud de cambio de foto." : "Error sending photo change request.")
    }
  }

  const handleDeleteAvatar = async () => {
    if (!window.confirm(lang === 'es' ? "¿Seguro que deseas eliminar tu foto de perfil?" : "Are you sure you want to delete your profile photo?")) return;
    try {
      await updateDoc(doc(db, 'users', userData.uid), {
        photoURL: null
      });
      setShowPhotoOptions(false);
      alert(lang === 'es' ? "Foto de perfil eliminada correctamente." : "Profile photo deleted successfully.");
    } catch (err) {
      console.error("Error al eliminar foto de perfil:", err);
      alert(lang === 'es' ? "Error al eliminar la foto." : "Error deleting photo.");
    }
  };

  const handleDeleteCover = async () => {
    if (!window.confirm(lang === 'es' ? "¿Seguro que deseas eliminar tu foto de portada?" : "Are you sure you want to delete your cover photo?")) return;
    try {
      await updateDoc(doc(db, 'users', userData.uid), {
        coverURL: null,
        coverPhoto: null
      });
      setShowPhotoOptions(false);
      alert(lang === 'es' ? "Foto de portada eliminada correctamente." : "Cover photo deleted successfully.");
    } catch (err) {
      console.error("Error al eliminar foto de portada:", err);
      alert(lang === 'es' ? "Error al eliminar la portada." : "Error deleting cover photo.");
    }
  };

  const handleSetCoverPosition = async (pos) => {
    try {
      if (userData?.uid) {
        await updateDoc(doc(db, 'users', userData.uid), { coverPos: pos });
      }
    } catch (err) {
      console.error("Error al cambiar posición de portada:", err);
    }
  };

  const handleSetAvatarPosition = async (pos) => {
    try {
      if (userData?.uid) {
        await updateDoc(doc(db, 'users', userData.uid), { avatarPos: pos });
      }
    } catch (err) {
      console.error("Error al cambiar posición de avatar:", err);
    }
  };

  const handleWorkUpload = async (files) => {
    try {
      const uploadPromises = Array.from(files).map(file => compressImage(file))
      const base64Images = await Promise.all(uploadPromises)
      
      const currentPhotos = displayPro.photos || []
      const updatedPhotos = [...currentPhotos, ...base64Images]

      // Enviar solicitud de nuevo trabajo al administrador
      const docRef = await addDoc(collection(db, 'profile_edit_requests'), {
        userId: userData.uid,
        userName: userData.name || displayPro.name,
        requestedChanges: { photos: updatedPhotos },
        status: 'pending',
        createdAt: serverTimestamp(),
        type: 'work_photo'
      })

      // Registrar notificación para el administrador
      await addDoc(collection(db, 'notificaciones'), {
        userId: 'admin',
        fromUserId: userData.uid,
        editRequestId: docRef.id,
        userEmail: userData.email || '',
        userName: userData.name || displayPro.name || 'Profesional',
        requestedChanges: { photos: updatedPhotos },
        type: 'new_edit_request_work',
        title: '📷 SOLICITUD DE NUEVO TRABAJO',
        text: `El profesional ${userData.name || displayPro.name || 'Un profesional'} ha solicitado subir fotos de trabajos realizados a su portafolio.`,
        read: false,
        createdAt: serverTimestamp(),
        date: new Date().toISOString()
      })

      alert(lang === 'es' 
        ? "Tu solicitud para subir fotos de trabajos realizados ha sido enviada al administrador para su aprobación. Se publicará una vez sea aprobada por Central de Mando."
        : "Your request to upload completed work photos has been sent to the administrator for approval. It will publish once approved by Central de Mando."
      )
    } catch (err) {
      console.error("Error uploading work request:", err)
      alert(lang === 'es' ? "Error al enviar la solicitud de trabajo." : "Error sending work upload request.")
    }
  }

  const handleDeleteWorkPhoto = async (photoUrl, isPortfolio) => {
    try {
      if (isPortfolio) {
        await updateDoc(doc(db, 'users', userData.uid), {
          photos: arrayRemove(photoUrl)
        })
      } else {
        // Buscar el pedido que tenga esta evidencia y eliminarla
        const q = query(collection(db, 'orders'), where('proId', '==', userData.uid))
        const snap = await getDocs(q)
        let targetOrderDocId = null
        snap.forEach(docSnap => {
          const ev = docSnap.data().evidences || []
          if (ev.includes(photoUrl)) {
            targetOrderDocId = docSnap.id
          }
        })
        if (targetOrderDocId) {
          await updateDoc(doc(db, 'orders', targetOrderDocId), {
            evidences: arrayRemove(photoUrl)
          })
          setProPhotos(prev => prev.filter(p => p.url !== photoUrl))
        }
      }
    } catch (err) {
      console.error("Error deleting photo:", err)
    }
  }

  // Combine manual photos and evidences
  const portfolioPhotos = displayPro.photos || []
  const allPhotos = [
    ...portfolioPhotos.map((url, i) => ({ id: `port-${i}`, url, caption: 'Portafolio' })),
    ...proPhotos.filter(ph => !portfolioPhotos.includes(ph.url))
  ]

  const finalPhotos = allPhotos

  const getPlanDetails = (planId) => {
    const p = (planId || '').toLowerCase()
    if (p.includes('vip') || p.includes('elite') || p.includes('ilimitado')) {
      return { label: 'PLAN VIP', medal: '👑', grad: 'linear-gradient(135deg, #F97316, #EF4444)' }
    } else if (p.includes('platinum') || p.includes('platino')) {
      return { label: 'PLAN PLATINUM', medal: '💎', grad: 'linear-gradient(135deg, #B0BEC5, #78909C)' }
    } else if (p.includes('gold')) {
      return { label: 'PLAN GOLD', medal: '⭐', grad: 'linear-gradient(135deg, #FDE047, #EAB308)' }
    }
    return { label: 'PLAN BÁSICO', medal: '🛠️', grad: 'linear-gradient(135deg, #94A3B8, #64748B)' }
  }

  const planInfo = getPlanDetails(displayPro.currentPlan || displayPro.planId || displayPro.plan)

  return (
    <div className="pro-profile-page">
      {/* Ocultos inputs de archivos */}
      <input id="pro-cover-upload" type="file" accept="image/*" style={{ display: 'none' }} onChange={handleCoverUpload} />
      <input id="pro-avatar-upload" type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarUpload} />
      <input id="pro-avatar-camera" type="file" accept="image/*" capture="user" style={{ display: 'none' }} onChange={handleAvatarUpload} />

      {/* Header naranja superior de 25.png */}
      <div className="pro-header-bar">
        <button className="pro-back-btn-new" onClick={() => navigate('search')}>←</button>
        <span className="pro-header-title">PERFIL PROFESIONAL</span>
        <div className="pro-bell-wrap">
          <span className="pro-bell-icon">🔔</span>
          <span className="pro-bell-badge">1</span>
        </div>
      </div>

      {/* Portada Cover */}
      <div className="pro-cover">
        <div 
          className="pro-cover-bg"
          style={{
            backgroundPosition: displayPro.coverPos || 'center center',
            backgroundImage: (displayPro.coverURL || displayPro.coverPhoto)
              ? `url(${displayPro.coverURL || displayPro.coverPhoto})`
              : (displayPro.photoURL || displayPro.profilePhoto || displayPro.img || displayPro.verificacion?.docs?.selfie)
                ? `url(${displayPro.photoURL || displayPro.profilePhoto || displayPro.img || displayPro.verificacion?.docs?.selfie})`
                : 'url("https://images.unsplash.com/photo-1504328345606-18bbc8c9d7d1?w=800&q=80")'
          }}
        />
        <div className="pro-cover-overlay" />
        <div className="pro-logo-overlay">
          <img src={logoListo} alt="Pedidos Listo Logo" className="pro-logo-img" />
        </div>

        {/* Card de Plan Superpuesto */}
        <div className="pro-plan-card-overlay" style={{
          backgroundImage: `url(${getPlanTemplate(displayPro.currentPlan || displayPro.planId || displayPro.plan)})`
        }}>
          <div className="pro-card-overlay-text">
            <span className="pro-card-overlay-name">{formatFirstNameAndInitial(displayPro.name)}</span>
            <span className="pro-card-overlay-profession">{formatProfession(displayPro.category || displayPro.especialidad || displayPro.verificacion?.especialidad || displayPro.categoryEs || displayPro.specEs)}</span>
          </div>
        </div>

        {isOwnProfile && (
          <div style={{ position: 'absolute', top: '12px', right: '12px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', zIndex: 10 }}>
            <button className="edit-cover-btn-facebook" onClick={() => setShowPhotoOptions(true)} title="Editar Foto de Portada">
              📷 {lang === 'es' ? 'Editar Portada' : 'Edit Cover'}
            </button>
            {hasPendingCover && (
              <span style={{ background: 'rgba(245, 158, 11, 0.95)', color: '#fff', fontSize: '10px', fontWeight: '800', padding: '3px 8px', borderRadius: '12px', backdropFilter: 'blur(4px)', boxShadow: '0 2px 6px rgba(0,0,0,0.3)' }}>
                ⏳ {lang === 'es' ? 'Portada en revisión' : 'Cover pending'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Info del profesional */}
      <div className="pro-info-section">
        <div 
          className="pro-avatar-wrap" 
          onClick={proStoryData?.stories?.length > 0 ? () => setShowStoryViewer(true) : (isOwnProfile ? () => setShowPhotoOptions(true) : undefined)} 
          style={{ 
            cursor: (proStoryData?.stories?.length > 0 || isOwnProfile) ? 'pointer' : 'default', 
            position: 'relative'
          }}
        >
          <StoryAvatar
            pro={displayPro}
            src={displayPro.photoURL || displayPro.profilePhoto || displayPro.img || displayPro.verificacion?.docs?.selfie}
            alt={displayPro.name}
            size={96}
            storyData={proStoryData}
            onOpenStory={() => setShowStoryViewer(true)}
            fallbackAvatar={displayPro.avatar || pro.avatar || (displayPro.name ? displayPro.name.substring(0,2).toUpperCase() : 'P')}
          />

          {hasPendingPhoto && (
            <span style={{ position: 'absolute', bottom: '-10px', left: '50%', transform: 'translateX(-50%)', background: '#F59E0B', color: '#fff', fontSize: '9px', fontWeight: '800', padding: '2px 7px', borderRadius: '10px', whiteSpace: 'nowrap', zIndex: 12, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}>
              ⏳ {lang === 'es' ? 'En revisión' : 'Pending'}
            </span>
          )}

          {isOwnProfile ? (
            <button className="edit-avatar-btn" onClick={(e) => { e.stopPropagation(); setShowPhotoOptions(true); }} title="Cambiar Foto de Perfil" style={{ zIndex: 15 }}>
              ✏️
            </button>
          ) : hasHiredPro ? (
            <button className="pro-chat-floating-btn" onClick={(e) => { e.stopPropagation(); navigate('chat', displayPro); }} title="Enviar mensaje" style={{ zIndex: 15 }}>
              💬
            </button>
          ) : null}
        </div>

        <div className="pro-info-main">
          <p className="pro-location">📍 {displayPro.location}</p>
          <div className="pro-badges">
            <span className={`pro-status-badge ${isProBusyNow ? 'busy' : (effectiveAvailable ? 'avail' : 'busy')}`}>
              {isProBusyNow
                ? `🔴 ${T.busy}`
                : effectiveAvailable
                  ? `🟢 ${T.available}`
                  : (lang === 'es' ? '⚫ No disponible' : '⚫ Unavailable')}
            </span>
            <span className="pro-verified-badge">✓ {T.verifiedPro}</span>
            <span className="pro-verified-badge" style={{ background: '#ECFDF5', color: '#059669', borderColor: '#A7F3D0' }}>🪪 {lang === 'es' ? 'Cédula Validada' : 'ID Verified'}</span>
            <span className="pro-verified-badge" onClick={() => setShowGuaranteeModal(true)} style={{ background: '#FFF3EC', color: '#F26000', borderColor: '#FFD4B0', cursor: 'pointer' }}>🛡️ {lang === 'es' ? 'Respaldo 24h' : '24h Support'}</span>
          </div>
        </div>
      </div>

      {/* Temporizador regresivo en vivo cuando el profesional está ocupado */}
      {isProBusyNow && (
        <ProAvailabilityCountdown
          targetEndMs={liveBusyInfo.busyUntilMs}
          workLabel={liveBusyInfo.workLabel}
          lang={lang}
        />
      )}

      {/* Banner interactivo de Garantía de Satisfacción 24h */}
      <div 
        onClick={() => setShowGuaranteeModal(true)}
        style={{
          margin: '12px 16px 0',
          background: 'linear-gradient(135deg, #1E293B, #0F172A)',
          borderRadius: '16px',
          padding: '14px 18px',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          boxShadow: '0 6px 18px rgba(15, 23, 42, 0.25)',
          border: '1px solid rgba(255,255,255,0.1)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '26px' }}>🛡️</span>
          <div>
            <p style={{ margin: 0, fontWeight: '900', fontSize: '13px', color: '#F26000', letterSpacing: '0.3px' }}>
              {lang === 'es' ? 'RESPALDO Y MEDIACIÓN LISTO PATRÓN (24 HORAS)' : 'LISTO PATRÓN 24H SUPPORT & MEDIATION'}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#94A3B8' }}>
              {lang === 'es' ? 'Soporte y mediación directa si surge cualquier detalle.' : 'Direct support and mediation for any service details.'}
            </p>
          </div>
        </div>
        <span style={{ fontSize: '12px', fontWeight: '800', background: 'rgba(242,96,0,0.2)', color: '#FF7A1A', padding: '6px 12px', borderRadius: '100px', whiteSpace: 'nowrap', border: '1px solid rgba(242,96,0,0.4)' }}>
          {lang === 'es' ? 'Ver Cobertura →' : 'Details →'}
        </span>
      </div>

      {/* Stats */}
      <div className="pro-stats-row">
        <div className="pro-stat">
          <span className="pro-stat-num">★ {avgRating}</span>
          <span className="pro-stat-label">{lang === 'es' ? 'Calificación' : 'Rating'}</span>
        </div>
        <div className="pro-stat-divider" />
        <div className="pro-stat">
          <span className="pro-stat-num">{reviews.length}</span>
          <span className="pro-stat-label">{T.reviews}</span>
        </div>
        <div className="pro-stat-divider" />
        <div className="pro-stat">
          <span className="pro-stat-num">{displayPro.price || pro.price || 'A convenir'}</span>
          <span className="pro-stat-label">Tarifa</span>
        </div>
        <div className="pro-stat-divider" />
        <div className="pro-stat">
          <span className="pro-stat-num">{getProMemberSinceText(displayPro, lang)}</span>
          <span className="pro-stat-label">{lang === 'es' ? 'Miembro desde' : 'Member since'}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="pro-tabs">
        <button className={`pro-tab ${activeTab === 'photos' ? 'active' : ''}`} onClick={() => setActiveTab('photos')}>
          📷 {T.photos}
        </button>
        <button className={`pro-tab ${activeTab === 'reviews' ? 'active' : ''}`} onClick={() => setActiveTab('reviews')}>
          ⭐ {T.reviews} ({reviews.length})
        </button>
      </div>

      <div className="pro-tab-content">
        {/* FOTOS Y EVIDENCIAS */}
        {activeTab === 'photos' && (
          <PhotoGrid 
            photos={finalPhotos} 
            lang={lang} 
            isOwnProfile={isOwnProfile}
            onUploadPhoto={handleWorkUpload}
            onDeletePhoto={handleDeleteWorkPhoto}
            hasPendingWork={hasPendingWork}
            proName={displayPro.name}
            proCategory={displayPro.category || displayPro.especialidad || displayPro.categoryEs || ''}
            onHireClick={handleBookClick}
          />
        )}

        {/* RESEÑAS */}
        {activeTab === 'reviews' && (
          <div className="reviews-section">
            {/* Rating summary */}
            <div className="rating-summary">
              <div className="rating-big">
                <span className="rating-num">{avgRating}</span>
                <Stars rating={Math.round(avgRating)} />
                <span className="rating-count">{reviews.length} {T.reviews}</span>
              </div>
              <div className="rating-bars">
                {ratingDist.map(({ n, count, pct }) => (
                  <div key={n} className="rating-bar-row">
                    <span className="rbar-label">{n}★</span>
                    <div className="rbar-track">
                      <div className="rbar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="rbar-count">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Botón escribir reseña */}
            {!isOwnProfile && (
              <button className="write-review-toggle" onClick={() => setShowWriteReview(v => !v)}>
                ✏️ {T.writeReview}
              </button>
            )}

            {showWriteReview && !isOwnProfile && (
              <WriteReview lang={lang} proName={displayPro.name} onSubmit={handleNewReview} />
            )}

            {/* Lista de reseñas */}
            <div className="reviews-list">
              {loadingReviews && <p style={{textAlign: 'center', color: '#666', padding: '20px'}}>{lang === 'es' ? 'Cargando reseñas...' : 'Loading reviews...'}</p>}
              {!loadingReviews && reviews.length === 0 && (
                 <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                    <span style={{ fontSize: 40 }}>⭐</span>
                    <p style={{ fontWeight: 'bold', margin: '12px 0 4px' }}>{T.noReviews}</p>
                    <p style={{ color: '#666', fontSize: 14 }}>{T.noReviewsSub}</p>
                 </div>
              )}
              {!loadingReviews && reviews.map(review => (
                <ReviewCard key={review.id} review={review} />
              ))}
            </div>
          </div>
        )}
      </div>
      <div style={{ height: 110 }} />

      {/* Sticky Bottom Actions */}
      {!isOwnProfile && (
        <div className="pro-actions-sticky slide-up-anim">
          {(() => {
            let planClass = 'btn-plan-estandar';
            if (planInfo.label.includes('VIP')) {
              planClass = 'btn-plan-vip';
            } else if (planInfo.label.includes('PLATINUM')) {
              planClass = 'btn-plan-platinum';
            } else if (planInfo.label.includes('GOLD')) {
              planClass = 'btn-plan-gold';
            }
            
            let icon = planInfo.medal;

            const planStr = (displayPro.currentPlan || displayPro.planId || displayPro.plan || '').toLowerCase()
            const isUnlimited = planStr.includes('vip') || planStr.includes('platinum') || planStr.includes('platino') || planStr.includes('elite') || planStr.includes('ilimitado')
            
            if (!isUnlimited && typeof displayPro.contracts !== 'undefined' && displayPro.contracts <= 0) {
              return (
                <button className="book-btn-premium" style={{ background: '#E0E0E0', color: '#888', boxShadow: 'none', cursor: 'not-allowed' }} disabled>
                  🚫 {lang === 'es' ? 'Sin turnos disponibles' : 'No available slots'}
                </button>
              )
            }
            return (
              <button className={`book-btn-premium ${planClass}`} onClick={() => navigate('booking', displayPro)}>
                <span className="btn-star-anim btn-star-anim-1">✦</span>
                <span className="btn-star-anim btn-star-anim-2">★</span>
                {icon} {T.book}
              </button>
            )
          })()}
        </div>
      )}
      {showPhotoOptions && (
        <div className="modal-overlay" onClick={() => setShowPhotoOptions(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 440, padding: 24, borderRadius: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <span style={{ fontSize: 32, display: 'block', marginBottom: 4 }}>📸</span>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#0F172A' }}>
                {lang === 'es' ? 'Gestión de Fotos & Posicionamiento' : 'Photo Management & Alignment'}
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748B' }}>
                {lang === 'es' ? 'Personaliza, cambia, centra o elimina tus fotos del perfil' : 'Customize, change, center or remove your profile photos'}
              </p>
            </div>

            {/* SECCIÓN FOTO DE PERFIL */}
            <div style={{ background: '#F8FAFC', borderRadius: 16, padding: 14, marginBottom: 14, border: '1px solid #E2E8F0', textAlign: 'left' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 800, color: '#1E293B', display: 'flex', alignItems: 'center', gap: 6 }}>
                👤 {lang === 'es' ? 'Foto de Perfil (Avatar)' : 'Profile Photo'}
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                <button className="modal-btn" style={{ background: 'linear-gradient(135deg,#F26000,#C24E00)', color: '#fff', padding: '10px 8px', fontSize: 12, fontWeight: 700, borderRadius: 10, border: 'none', cursor: 'pointer' }}
                  onClick={() => { setShowPhotoOptions(false); document.getElementById('pro-avatar-upload').click(); }}>
                  📷 Galería
                </button>
                <button className="modal-btn" style={{ background: 'linear-gradient(135deg,#3B82F6,#2563EB)', color: '#fff', padding: '10px 8px', fontSize: 12, fontWeight: 700, borderRadius: 10, border: 'none', cursor: 'pointer' }}
                  onClick={() => { setShowPhotoOptions(false); document.getElementById('pro-avatar-camera').click(); }}>
                  🤳 Cámara
                </button>
              </div>

              {/* Alineación / Centrar Foto Perfil */}
              <div style={{ marginTop: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#64748B', display: 'block', marginBottom: 6 }}>
                  🎯 {lang === 'es' ? 'Centrar / Posicionar Perfil:' : 'Align Profile Position:'}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button 
                    type="button"
                    style={{ flex: 1, padding: '6px 4px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: (displayPro.avatarPos === 'top center') ? '2px solid #F26000' : '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' }}
                    onClick={() => handleSetAvatarPosition('top center')}
                  >
                    ⬆️ Arriba
                  </button>
                  <button 
                    type="button"
                    style={{ flex: 1, padding: '6px 4px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: (displayPro.avatarPos === 'center center' || !displayPro.avatarPos) ? '2px solid #F26000' : '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' }}
                    onClick={() => handleSetAvatarPosition('center center')}
                  >
                    🎯 Centro
                  </button>
                  <button 
                    type="button"
                    style={{ flex: 1, padding: '6px 4px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: (displayPro.avatarPos === 'bottom center') ? '2px solid #F26000' : '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' }}
                    onClick={() => handleSetAvatarPosition('bottom center')}
                  >
                    ⬇️ Abajo
                  </button>
                </div>
              </div>

              {(displayPro.photoURL || displayPro.profilePhoto) && (
                <button className="modal-btn" style={{ width: '100%', background: '#FEE2E2', color: '#DC2626', padding: '8px', fontSize: 12, fontWeight: 700, borderRadius: 10, border: 'none', cursor: 'pointer', marginTop: 10 }}
                  onClick={handleDeleteAvatar}>
                  🗑️ {lang === 'es' ? 'Eliminar Foto de Perfil' : 'Delete Profile Photo'}
                </button>
              )}
            </div>

            {/* SECCIÓN FOTO DE PORTADA */}
            <div style={{ background: '#F8FAFC', borderRadius: 16, padding: 14, marginBottom: 14, border: '1px solid #E2E8F0', textAlign: 'left' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 800, color: '#1E293B', display: 'flex', alignItems: 'center', gap: 6 }}>
                🖼️ {lang === 'es' ? 'Foto de Portada' : 'Cover Photo'}
              </h4>
              <button className="modal-btn" style={{ width: '100%', background: 'linear-gradient(135deg,#10B981,#059669)', color: '#fff', padding: '10px', fontSize: 12, fontWeight: 700, borderRadius: 10, border: 'none', cursor: 'pointer', marginBottom: 10 }}
                onClick={() => { setShowPhotoOptions(false); document.getElementById('pro-cover-upload').click(); }}>
                🖼️ {lang === 'es' ? 'Cambiar Foto de Portada' : 'Change Cover Photo'}
              </button>

              {/* Alineación / Centrar Foto Portada */}
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#64748B', display: 'block', marginBottom: 6 }}>
                  🎯 {lang === 'es' ? 'Centrar / Posicionar Portada:' : 'Align Cover Position:'}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button 
                    type="button"
                    style={{ flex: 1, padding: '6px 4px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: (displayPro.coverPos === 'top center') ? '2px solid #10B981' : '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' }}
                    onClick={() => handleSetCoverPosition('top center')}
                  >
                    ⬆️ Arriba
                  </button>
                  <button 
                    type="button"
                    style={{ flex: 1, padding: '6px 4px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: (displayPro.coverPos === 'center center' || !displayPro.coverPos) ? '2px solid #10B981' : '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' }}
                    onClick={() => handleSetCoverPosition('center center')}
                  >
                    🎯 Centro
                  </button>
                  <button 
                    type="button"
                    style={{ flex: 1, padding: '6px 4px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: (displayPro.coverPos === 'bottom center') ? '2px solid #10B981' : '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' }}
                    onClick={() => handleSetCoverPosition('bottom center')}
                  >
                    ⬇️ Abajo
                  </button>
                </div>
              </div>

              {(displayPro.coverURL || displayPro.coverPhoto) && (
                <button className="modal-btn" style={{ width: '100%', background: '#FEE2E2', color: '#DC2626', padding: '8px', fontSize: 12, fontWeight: 700, borderRadius: 10, border: 'none', cursor: 'pointer', marginTop: 10 }}
                  onClick={handleDeleteCover}>
                  🗑️ {lang === 'es' ? 'Eliminar Foto de Portada' : 'Delete Cover Photo'}
                </button>
              )}
            </div>

            <button className="modal-btn ghost" style={{ width: '100%', padding: '12px', background: '#E2E8F0', color: '#334155', fontWeight: 800, borderRadius: 12, border: 'none', cursor: 'pointer' }} onClick={() => setShowPhotoOptions(false)}>
              {lang === 'es' ? 'Listo / Cerrar' : 'Done / Close'}
            </button>
          </div>
        </div>
      )}

      {/* Visor de historias del profesional */}
      <HistoriasViewerModal
        isOpen={showStoryViewer}
        onClose={() => setShowStoryViewer(false)}
        stories={proStories.map(s => ({
          proPlan: displayPro.currentPlan || displayPro.planId || displayPro.plan || displayPro.membership || displayPro.subscription || displayPro.proPlan || s.proPlan,
          proRating: displayPro.rating || s.proRating,
          proCategory: displayPro.category || displayPro.especialidad || displayPro.categoryEs || s.proCategory,
          ...s
        }))}
        userData={userData}
        navigate={navigate}
      />

      {/* Modal de Cobertura de Garantía 24h */}
      {/* Modal de Asistencia y Mediación Listo Patrón 24h */}
      {showGuaranteeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={() => setShowGuaranteeModal(false)}>
          <div style={{ background: '#fff', borderRadius: 24, padding: '28px 24px', width: '100%', maxWidth: 420, textAlign: 'left', boxShadow: '0 20px 40px rgba(0,0,0,0.25)', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#FFF3EC', color: '#F26000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, marginBottom: 16 }}>🛡️</div>
            <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#1A1A2E', fontWeight: 800 }}>
              {lang === 'es' ? 'Respaldo y Mediación Listo Patrón' : 'Listo Patrón Support & Mediation'}
            </h3>
            <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.5, margin: '0 0 16px' }}>
              {lang === 'es' 
                ? 'Facilitamos una contratación transparente. Los servicios reservados a través de Listo Patrón cuentan con soporte de mediación directa durante las primeras 24 horas.' 
                : 'We facilitate transparent bookings with direct support mediation during the first 24 hours.'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 14, border: '1px solid #E2E8F0', display: 'flex', gap: 10 }}>
                <span style={{ fontSize: 18 }}>✅</span>
                <div>
                  <h4 style={{ margin: 0, fontSize: 13, color: '#1E293B', fontWeight: 700 }}>{lang === 'es' ? 'Identidad Auditada' : 'Audited Identity'}</h4>
                  <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#64748B' }}>{lang === 'es' ? 'Cédula oficial del profesional auditada y registrada por Central de Mando.' : 'Official ID audited by Central Command.'}</p>
                </div>
              </div>
              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 14, border: '1px solid #E2E8F0', display: 'flex', gap: 10 }}>
                <span style={{ fontSize: 18 }}>🛠️</span>
                <div>
                  <h4 style={{ margin: 0, fontSize: 13, color: '#1E293B', fontWeight: 700 }}>{lang === 'es' ? 'Revisión por el Profesional' : 'Pro Revision Agreement'}</h4>
                  <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#64748B' }}>{lang === 'es' ? 'El profesional independiente se compromete a solucionar cualquier detalle de mano de obra sin cargo extra en 24h.' : 'Independent pro agrees to correct labor issues without extra charge.'}</p>
                </div>
              </div>
              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 14, border: '1px solid #E2E8F0', display: 'flex', gap: 10 }}>
                <span style={{ fontSize: 18 }}>📞</span>
                <div>
                  <h4 style={{ margin: 0, fontSize: 13, color: '#1E293B', fontWeight: 700 }}>{lang === 'es' ? 'Soporte y Mediación Directa' : 'Direct Support & Mediation'}</h4>
                  <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#64748B' }}>{lang === 'es' ? 'Nuestro equipo asiste vía WhatsApp para canalizar reclamos y facilitar soluciones.' : 'Our team assists via WhatsApp to route claims & solutions.'}</p>
                </div>
              </div>
            </div>

            <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', padding: '10px 12px', borderRadius: 12, marginBottom: 20 }}>
              <p style={{ margin: 0, fontSize: '11px', color: '#B45309', lineHeight: 1.4, fontStyle: 'italic' }}>
                ⚖️ <strong>{lang === 'es' ? 'Términos de la Plataforma:' : 'Platform Terms:'}</strong> {lang === 'es' ? 'Listo Patrón es una plataforma tecnológica de conexión e intermediación entre usuarios y profesionales independientes. La ejecución física del servicio y cualquier garantía técnica o de materiales es responsabilidad exclusiva del profesional contratado.' : 'Listo Patrón is a technological platform connecting clients and independent pros. Physical execution & damages are the sole responsibility of the hired professional.'}
              </p>
            </div>

            <button 
              onClick={() => setShowGuaranteeModal(false)}
              style={{ width: '100%', padding: '14px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, #F26000, #C24D00)', color: '#fff', fontWeight: 'bold', fontSize: 14, cursor: 'pointer', boxShadow: '0 4px 14px rgba(242,96,0,0.3)' }}
            >
              Entendido 👍
            </button>
          </div>
        </div>
      )}

      {showStoryViewer && proStoryData?.stories?.length > 0 && (
        <HistoriasViewerModal
          isOpen={showStoryViewer}
          onClose={() => setShowStoryViewer(false)}
          stories={proStoryData.stories}
          initialIndex={0}
          userData={userData}
          onHirePro={() => handleBookClick()}
          navigate={navigate}
        />
      )}

      <PhotoNoticeModal
        isOpen={showPhotoNotice}
        onClose={() => setShowPhotoNotice(false)}
        onContinue={handlePhotoNoticeContinue}
        lang={lang}
      />
    </div>
  )
}