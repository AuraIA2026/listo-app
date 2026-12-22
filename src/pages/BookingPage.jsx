import { useState, useEffect, useMemo } from 'react'
import { collection, addDoc, serverTimestamp, getDoc, doc, increment, updateDoc, query, where, onSnapshot, getDocs } from 'firebase/firestore'
import { auth, db } from '../firebase'
import './BookingPage.css'

import { bookingTxt } from './bookingTexts'
import { avatarColors, timeSlots } from './bookingData'
import {
  getDays,
  isDateInPast,
  isTimeSlotPast,
  normalizeSlotKey,
  formatLiveClockLabel,
} from './bookingUtils'

import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'

const customIcon = new L.Icon({
  iconUrl: 'https://cdn-icons-png.flaticon.com/512/3203/3203071.png',
  iconSize: [38, 38],
  iconAnchor: [19, 38],
})

function MapSelector({ onLocationSelect }) {
  useMapEvents({ click(e) { onLocationSelect(e.latlng) } })
  return null
}

function MapCenterUpdater({ center }) {
  const map = useMap()
  useEffect(() => { if (center) map.setView(center, map.getZoom()) }, [center, map])
  return null
}

export default function BookingPage({ lang = 'es', navigate, professional, userData }) {
  const T = bookingTxt[lang]

  // Reloj en tiempo real (se actualiza cada 15s para bloquear automáticamente horas y fechas que acaban de pasar)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(timer)
  }, [])

  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`
  const days = useMemo(() => getDays(lang, now), [lang, todayKey]) // eslint-disable-line

  const pro = professional || {
    id: 'unknown',
    name: 'Carlos Méndez',
    category: 'mechanic',
    avatar: 'CM',
    rating: 4.9,
    location: 'Santo Domingo',
  }

  const [step, setStep] = useState(1)
  const [selectedDayKey, setSelectedDayKey] = useState(null)
  const [selectedTime, setSelectedTime] = useState(null)
  const [scheduleWarning, setScheduleWarning] = useState('')
  const [address, setAddress] = useState('')

  const selectedDayObj = useMemo(
    () => days.find(d => d.dateKey === selectedDayKey) || null,
    [days, selectedDayKey]
  )
  const [addressCoords, setAddressCoords] = useState(null)
  const [isEmergency, setIsEmergency] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [mapCenter, setMapCenter] = useState(null)
  const [mapLoading, setMapLoading] = useState(false)

  // ── DIRECCIONES GUARDADAS (CASA, OFICINA, CASA DE MAMÁ) ──
  const [savedAddresses, setSavedAddresses] = useState(() => {
    try {
      const stored = localStorage.getItem('listo_saved_addresses')
      if (stored) return JSON.parse(stored)
    } catch (e) { }
    return [
      { label: 'Casa', icon: '🏠', address: 'Santiago, D.N. (República Dominicana)' },
      { label: 'Oficina', icon: '🏢', address: 'Av. 27 de Febrero, Santo Domingo' },
      { label: 'Casa de Mamá', icon: '👵', address: 'La Vega Centro, República Dominicana' }
    ]
  })

  // Real-time slots
  const [realBusySlots, setRealBusySlots] = useState([])

  // Radar Booking state
  const [confirmedOrder, setConfirmedOrder] = useState(null)

  // Capturar GPS real del cliente automáticamente al entrar a BookingPage para que el mapa de seguimiento siempre tenga su ubicación real
  useEffect(() => {
    if (addressCoords || !navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        setAddressCoords(prev => prev || { lat: latitude, lng: longitude })
        setMapCenter(prev => prev || [latitude, longitude])
      },
      () => {
        // Fallback de baja precisión si falla en interiores
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const { latitude, longitude } = position.coords
            setAddressCoords(prev => prev || { lat: latitude, lng: longitude })
            setMapCenter(prev => prev || [latitude, longitude])
          },
          () => {},
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
        )
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    )
  }, []) // eslint-disable-line

  useEffect(() => {
    if (showMap && !addressCoords && navigator.geolocation) {
      setMapLoading(true)
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords
          setAddressCoords({ lat: latitude, lng: longitude })
          setMapCenter([latitude, longitude])
          setMapLoading(false)
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`)
            const data = await res.json()
            if (data?.display_name) setAddress(data.display_name)
          } catch (err) { console.error('Error reverse geocoding', err) }
        },
        () => { setMapCenter([18.7357, -70.1627]); setMapLoading(false) },
        { enableHighAccuracy: true, timeout: 12000 }
      )
    } else if (showMap && !mapCenter) {
      setMapCenter(addressCoords ? [addressCoords.lat, addressCoords.lng] : [18.7357, -70.1627])
    }
  }, [showMap]) // eslint-disable-line

  const handleMapSelect = async (latlng) => {
    setAddressCoords(latlng)
    setMapCenter([latlng.lat, latlng.lng])
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latlng.lat}&lon=${latlng.lng}`)
      const data = await res.json()
      if (data?.display_name) setAddress(data.display_name)
    } catch (err) { console.error('Error manual map reverse geocoding', err) }
  }

  // Si el reloj avanza en tiempo real y el día o la hora seleccionada ya pasó, deseleccionar automáticamente
  useEffect(() => {
    if (isEmergency) return
    if (selectedDayKey && !selectedDayObj) {
      setSelectedDayKey(null)
      setSelectedTime(null)
      setScheduleWarning(
        lang === 'es'
          ? '⏰ La fecha seleccionada ya pasó. Elige una fecha actual o futura.'
          : '⏰ The selected date has passed. Please pick a current or future date.'
      )
      return
    }
    if (selectedDayObj && selectedTime && isTimeSlotPast(selectedDayObj, selectedTime, now)) {
      setSelectedTime(null)
      setScheduleWarning(
        lang === 'es'
          ? `⏰ La hora ${selectedTime} ya pasó. Elige una hora posterior a la hora actual.`
          : `⏰ ${selectedTime} has already passed. Please choose a later time.`
      )
    }
  }, [now, selectedDayKey, selectedDayObj, selectedTime, isEmergency, lang])

  // ── Listener para Bloqueo de Horarios Dinámicos ──
  useEffect(() => {
    if (!selectedDayObj || pro.id === 'unknown' || pro.id === 'desconocido') {
      setRealBusySlots([])
      return
    }
    const currentDayToken = `${selectedDayObj.dayName} ${selectedDayObj.dayNum}`
    const currentDateKey = selectedDayObj.dateKey
    const q = query(collection(db, 'orders'), where('proId', '==', pro.id))

    // Obtenemos los turnos en vivo.
    const unsubscribe = onSnapshot(q, (snap) => {
      const busyTimes = []
      snap.forEach(docSnap => {
        const d = docSnap.data()
        const sameDay = d.dateKey ? d.dateKey === currentDateKey : d.dateToken === currentDayToken
        // Solo bloqueamos turnos del mismo día que estén pendientes o aceptados/en curso
        if (sameDay && ['pending', 'accepted', 'onway', 'working'].includes(d.status)) {
          if (d.timeToken && d.timeToken !== 'Lo antes posible (ASAP)' && d.timeToken !== 'ASAP') {
            busyTimes.push(normalizeSlotKey(d.timeToken))
          }
        }
      })
      setRealBusySlots(busyTimes)
      // Si el turno que eligió mágicamente se ocupa antes de avanzar, lo quitamos
      if (selectedTime && busyTimes.includes(normalizeSlotKey(selectedTime))) {
        setSelectedTime(null)
      }
    })
    return () => unsubscribe()
  }, [selectedDayObj?.dateKey, pro.id]) // eslint-disable-line

  const [notes, setNotes] = useState('')
  const [problemPhotos, setProblemPhotos] = useState([])
  const handleAddProblemPhoto = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const maxDim = 720
        let w = img.width, h = img.height
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim }
          else { w = Math.round((w * maxDim) / h); h = maxDim }
        }
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, w, h)
        const compressed = canvas.toDataURL('image/jpeg', 0.65)
        setProblemPhotos(prev => prev.length < 2 ? [...prev, compressed] : prev)
      }
      img.src = ev.target?.result
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }
  const [urgency, setUrgency] = useState(0)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const selectedSlotIsValid = Boolean(
    selectedDayObj &&
    selectedTime &&
    !isDateInPast(selectedDayObj, now) &&
    !isTimeSlotPast(selectedDayObj, selectedTime, now) &&
    !realBusySlots.includes(normalizeSlotKey(selectedTime))
  )
  const canNext1 = selectedSlotIsValid || isEmergency
  const canNext2 = address.trim().length > 0 || addressCoords !== null

  const handleConfirmOrder = async () => {
    // Re-validación estricta en tiempo real justo antes de confirmar
    if (!isEmergency) {
      const liveNow = new Date()
      setNow(liveNow)
      if (!selectedDayObj || !selectedTime || isDateInPast(selectedDayObj, liveNow) || isTimeSlotPast(selectedDayObj, selectedTime, liveNow)) {
        const msg = lang === 'es'
          ? '⏰ Esa fecha u hora ya pasó. Selecciona un horario actual o futuro.'
          : '⏰ That date or time has already passed. Please select a future slot.'
        setScheduleWarning(msg)
        setErrorMsg(msg)
        setSelectedTime(null)
        setStep(1)
        return
      }
    }

    setLoading(true); setErrorMsg('')
    try {
      let proSnap = null;
      if (pro.id !== 'unknown' && pro.id !== 'desconocido') {
        const proRef = doc(db, 'users', pro.id)
        proSnap = await getDoc(proRef)
      }

      const clientUid = auth.currentUser ? auth.currentUser.uid : ('guest_' + Math.floor(100000 + Math.random() * 900000));
      const clientEmail = auth.currentUser ? auth.currentUser.email : 'cliente@pedidoslisto.com';
      const clientDisplayName = userData?.name || (auth.currentUser ? (auth.currentUser.displayName || auth.currentUser.email.split('@')[0]) : 'Cliente Listo');

      // Asegurar coordenadas GPS reales antes de guardar la orden (nunca dejar null si el GPS está disponible)
      let finalCoords = addressCoords ? { lat: addressCoords.lat, lng: addressCoords.lng } : null
      if (!finalCoords && typeof navigator !== 'undefined' && navigator.geolocation) {
        finalCoords = await new Promise((resolve) => {
          let done = false
          const finish = (val) => { if (!done) { done = true; resolve(val) } }
          const guardTimer = setTimeout(() => finish(null), 4500)
          navigator.geolocation.getCurrentPosition(
            (pos) => { clearTimeout(guardTimer); finish({ lat: pos.coords.latitude, lng: pos.coords.longitude }) },
            () => {
              navigator.geolocation.getCurrentPosition(
                (pos) => { clearTimeout(guardTimer); finish({ lat: pos.coords.latitude, lng: pos.coords.longitude }) },
                () => { clearTimeout(guardTimer); finish(null) },
                { enableHighAccuracy: false, timeout: 3000, maximumAge: 120000 }
              )
            },
            { enableHighAccuracy: true, timeout: 3500, maximumAge: 60000 }
          )
        })
      }

      const orderData = {
        clientId: clientUid,
        clientEmail: clientEmail,
        clientName: clientDisplayName,
        clientPhotoURL: userData?.photoURL || auth.currentUser?.photoURL || null,
        clientPhone: userData?.phone || '',
        proId: pro.id || 'desconocido',
        proName: pro.name || pro.nameEs || '',
        proSpecialty: pro.category || pro.specEs || '',
        proAvatar: pro.avatar || '',
        proPhotoURL: pro.photoURL || pro.img || null,
        proPhone: pro.phone || '',
        dateToken: isEmergency ? (lang === 'es' ? 'Hoy mismo' : 'Today') : `${selectedDayObj?.dayName} ${selectedDayObj?.dayNum}`,
        dateKey: isEmergency ? days[0]?.dateKey : (selectedDayObj?.dateKey || null),
        timeToken: isEmergency ? (lang === 'es' ? 'Lo antes posible (ASAP)' : 'ASAP') : selectedTime,
        clientAddress: address,
        address: address,
        coords: finalCoords,
        serviceDesc: notes,
        notes: notes,
        problemPhotos: problemPhotos.length > 0 ? problemPhotos : [],
        urgencyToken: urgency,
        price: pro.price || '',
        status: 'pending',
        rated: false,
        createdAt: serverTimestamp(),
      }

      const newOrderInfo = await addDoc(collection(db, 'orders'), orderData)

      await addDoc(collection(db, 'notificaciones'), {
        userId: pro.id || 'desconocido',
        orderId: newOrderInfo.id,
        type: 'new_order',
        title: lang === 'es' ? '¡Nuevo Pedido!' : 'New Request!',
        text: lang === 'es'
          ? `${orderData.clientName} ha solicitado tus servicios para el ${orderData.dateToken} a las ${orderData.timeToken}.`
          : `${orderData.clientName} requested your service for ${orderData.dateToken} at ${orderData.timeToken}.`,
        read: false,
        icon: '🚨',
        createdAt: serverTimestamp(),
      })

      if (proSnap && proSnap.exists()) {
        const proData = proSnap.data()
        const plan = (proData.currentPlan || proData.planId || proData.plan || '').toLowerCase()
        const isUnlimited = plan.includes('vip') || plan.includes('platinum') || plan.includes('platino') || plan.includes('elite') || plan.includes('ilimitado')

        const proRef = doc(db, 'users', pro.id)
        if (isUnlimited) {
          await updateDoc(proRef, {
            contractsUsed: increment(1)
          })
        } else {
          const newContracts = (proData.contracts || 0) - 1
          if (newContracts <= 0) {
            await updateDoc(proRef, {
              contracts: 0,
              available: false,
              contractsUsed: increment(1)
            })
          } else {
            await updateDoc(proRef, {
              contracts: increment(-1),
              contractsUsed: increment(1)
            })
          }
          if (newContracts === 1 || newContracts === 0) {
            // A. Notificación In-app en Firestore
            try {
              await addDoc(collection(db, 'notificaciones'), {
                userId: pro.id,
                type: 'account_status',
                title: '📋 Administra tu suscripción',
                text: newContracts === 1
                  ? '🔴 Solo te queda un contrato disponible. Recuerda que puedes administrar tu suscripción desde la versión web.'
                  : '🔴 No tienes contratos disponibles. Administra tu plan desde la versión web para continuar recibiendo clientes.',
                read: false,
                icon: '📋',
                createdAt: serverTimestamp()
              })
            } catch (errNotif) {
              console.error("Error creating low contracts notifications: ", errNotif)
            }

            // B. Enviar correo via Firebase Extension 'mail'
            try {
              await addDoc(collection(db, 'mail'), {
                to: proData.email || '',
                message: {
                  subject: '⚠️ Administra tu plan en Listo Patrón',
                  text: newContracts === 1
                    ? `Hola ${proData.name || 'Socio'},\n\nTe queda solo 1 contrato disponible en tu plan.\n\nPara administrar tu plan y seguir recibiendo clientes, ingresa a nuestra plataforma web:\nhttps://www.listopatron.com.do\n\nResumen de planes disponibles en la web:\n- Plan GOLD: 8 contratos al mes (RD$1,000/mes)\n- Plan PLATINUM: 12 contratos al mes (RD$1,500/mes)\n- Plan VIP: Contratos ilimitados (RD$2,500/mes)\n\nAtentamente,\nEl equipo de Listo Patrón`
                    : `Hola ${proData.name || 'Socio'},\n\nTe has quedado sin contratos disponibles en tu plan.\n\nPara administrar tu plan y seguir recibiendo clientes, ingresa a nuestra plataforma web:\nhttps://www.listopatron.com.do\n\nResumen de planes disponibles en la web:\n- Plan GOLD: 8 contratos al mes (RD$1,000/mes)\n- Plan PLATINUM: 12 contratos al mes (RD$1,500/mes)\n- Plan VIP: Contratos ilimitados (RD$2,500/mes)\n\nAtentamente,\nEl equipo de Listo Patrón`,
                  html: newContracts === 1
                    ? `<p>Hola <strong>${proData.name || 'Socio'}</strong>,</p><p>Te queda solo 1 contrato disponible en tu plan.</p><p>Para administrar tu plan y seguir recibiendo clientes, ingresa a nuestra plataforma web:</p><p><a href="https://www.listopatron.com.do">https://www.listopatron.com.do</a></p><p><strong>Resumen de planes disponibles en la web:</strong></p><ul><li>Plan GOLD: 8 contratos al mes (RD$1,000/mes)</li><li>Plan PLATINUM: 12 contratos al mes (RD$1,500/mes)</li><li>Plan VIP: Contratos ilimitados (RD$2,500/mes)</li></ul><p>Atentamente,<br/>El equipo de Listo Patrón</p>`
                    : `<p>Hola <strong>${proData.name || 'Socio'}</strong>,</p><p>Te has quedado sin contratos disponibles en tu plan.</p><p>Para administrar tu plan y seguir recibiendo clientes, ingresa a nuestra plataforma web:</p><p><a href="https://www.listopatron.com.do">https://www.listopatron.com.do</a></p><p><strong>Resumen de planes disponibles en la web:</strong></p><ul><li>Plan GOLD: 8 contratos al mes (RD$1,000/mes)</li><li>Plan PLATINUM: 12 contratos al mes (RD$1,500/mes)</li><li>Plan VIP: Contratos ilimitados (RD$2,500/mes)</li></ul><p>Atentamente,<br/>El equipo de Listo Patrón</p>`
                }
              })
            } catch (errMail) {
              console.error("Error creating low contracts mail triggers: ", errMail)
            }
          }
        }
      }

      // ── Activar Radar en Tiempo Real ──
      setConfirmedOrder({ ...orderData, id: newOrderInfo.id })
    } catch (error) {
      console.error('Error creando orden: ', error)
      setErrorMsg('Error al guardar la orden. Intente de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  // ── Listener del Radar ──
  useEffect(() => {
    if (!confirmedOrder) return
    const unsub = onSnapshot(doc(db, 'orders', confirmedOrder.id), (docSnap) => {
      if (docSnap.exists()) {
        const d = docSnap.data()
        if (d.status === 'accepted' || d.status === 'onway') {
          // El profesional aceptó de su lado, cerramos radar y saltamos a tracking.
          setTimeout(() => {
            if (navigate) navigate('tracking', { ...confirmedOrder, status: d.status })
          }, 800)
        } else if (d.status === 'cancelled') {
          setErrorMsg(lang === 'es' ? 'El profesional declinó el pedido por el momento.' : 'Professional declined the order.')
          setConfirmedOrder(null)
        }
      }
    })
    return () => unsub()
  }, [confirmedOrder, navigate, lang])

  // ── Pantalla de Radar de Búsqueda ─────────────────────────────────────────
  if (confirmedOrder) {
    return (
      <div className="booking-page radar-mode">
        <div className="radar-container fade-up">
          <h2 className="radar-title">{lang === 'es' ? 'Localizando profesional...' : 'Locating professional...'}</h2>
          <p className="radar-sub">{lang === 'es' ? 'Esperando confirmación en tiempo real' : 'Waiting real-time confirmation'}</p>

          <div className="radar-animation-box">
            <div className="radar-ring r1"></div>
            <div className="radar-ring r2"></div>
            <div className="radar-ring r3"></div>
            <div className="radar-center-avatar" style={{ background: avatarColors[0] }}>
              {pro.avatar}
            </div>

            <div className="floating-info-card">
              <span className="live-pill">● LIVE</span>
              <h4>{pro.name}</h4>
              <p>{isEmergency ? (lang === 'es' ? '🚨 Prioridad alta' : '🚨 High priority') : `${confirmedOrder.timeToken}`}</p>
            </div>
          </div>

          <div className="eta-box glass-eta">
            <span className="eta-label">⏳ {lang === 'es' ? 'NOTIFICANDO A LOS PROFESIONALES...' : 'NOTIFYING PROFESSIONALS...'}</span>
            <p className="eta-subtext">{lang === 'es' ? 'Tu solicitud está en marcha en tiempo real.' : 'Your request is active in real time.'}</p>
          </div>

          <button
            className="btn-confirm-radar"
            style={{
              width: '100%',
              padding: '14px 20px',
              borderRadius: '16px',
              border: 'none',
              background: 'linear-gradient(135deg, #FF6000 0%, #FF8533 100%)',
              color: '#FFF',
              fontWeight: 900,
              fontSize: '15px',
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(255, 96, 0, 0.4)',
              marginBottom: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
            onClick={() => {
              if (navigate) navigate('tracking', confirmedOrder);
            }}
          >
            🛵 {lang === 'es' ? 'Ver Seguimiento en Vivo del Pedido ➔' : 'View Live Order Tracking ➔'}
          </button>

          <button className="btn-cancel-radar" onClick={() => {
            updateDoc(doc(db, 'orders', confirmedOrder.id), { status: 'cancelled' }).catch(() => { })
            setConfirmedOrder(null)
            setStep(1)
          }}>
            ✕ {lang === 'es' ? 'Cancelar búsqueda' : 'Cancel search'}
          </button>
        </div>
      </div>
    )
  }

  // ── Layout principal ──────────────────────────────────────────────────────
  return (
    <div className="booking-page">
      <div className="booking-container fade-up">

        <div className="booking-header">
          <button className="back-btn" onClick={() => navigate && navigate('services')}>←</button>
          <div className="booking-pro-pill">
            <div className="bp-avatar" style={{ background: avatarColors[0] }}>{pro.avatar}</div>
            <span className="bp-name">{pro.name}</span>
          </div>
        </div>

        <div className="steps-bar">
          {T.steps.map((s, i) => (
            <div key={i} className={`step-item ${step > i + 1 ? 'done' : ''} ${step === i + 1 ? 'active' : ''}`}>
              <div className="step-circle">{step > i + 1 ? '✓' : i + 1}</div>
              <span className="step-label">{s}</span>
              {i < T.steps.length - 1 && <div className="step-line" />}
            </div>
          ))}
        </div>

        {/* ── Paso 1: Fecha y hora ── */}
        {step === 1 && (
          <div className="step-content fade-up">
            <h2 className="step-title">{T.step1}</h2>

            <div style={{ textAlign: 'center', marginBottom: '28px' }}>
              <button className="emergency-clean-btn pulse-glow" onClick={() => {
                setIsEmergency(true)
                setSelectedDayKey(null)
                setSelectedTime(null)
                setScheduleWarning('')
                setUrgency(2)
                setStep(2) // Salto directo sin forzar día
              }}>
                <span className="emergency-hint">
                  {lang === 'es' ? '¿Lo necesitas ahora mismo? 👇' : 'Do you need it right now? 👇'}
                </span>
                <span className="emergency-text">
                  {lang === 'es' ? 'SOLICITAR AHORA' : 'REQUEST NOW'}
                </span>
              </button>
            </div>

            <div className="or-divider">{lang === 'es' ? 'O agenda un horario' : 'Or schedule a time'}</div>

            <div className="booking-live-clock">
              <span>🕒</span>
              <span>
                {lang === 'es' ? 'Hora actual:' : 'Current time:'} <strong>{formatLiveClockLabel(now, lang)}</strong>
              </span>
            </div>

            {scheduleWarning && (
              <div className="booking-schedule-warning" role="alert">
                {scheduleWarning}
              </div>
            )}

            <div className="date-scroll">
              {days.map((d) => {
                const dayHasSlots = timeSlots.some(t => !isTimeSlotPast(d, t, now))
                const isSelected = selectedDayKey === d.dateKey && !isEmergency
                return (
                  <button
                    key={d.dateKey}
                    type="button"
                    disabled={!dayHasSlots}
                    className={`day-card ${isSelected ? 'selected' : ''} ${d.isToday ? 'today' : ''} ${!dayHasSlots ? 'day-past' : ''}`}
                    onClick={() => {
                      if (!dayHasSlots) return
                      setSelectedDayKey(d.dateKey)
                      setIsEmergency(false)
                      setScheduleWarning('')
                      // Si la hora que tenía elegida ya pasó en el nuevo día, limpiarla al instante
                      if (selectedTime && isTimeSlotPast(d, selectedTime, now)) {
                        setSelectedTime(null)
                      }
                    }}
                  >
                    <span className="day-name">{d.isToday ? (lang === 'es' ? 'HOY' : 'TODAY') : d.dayName}</span>
                    <span className="day-num">{d.dayNum}</span>
                    <span className="day-month">{d.month}</span>
                    {!dayHasSlots && (
                      <span className="day-closed-tag">{lang === 'es' ? 'Cerrado' : 'Ended'}</span>
                    )}
                    {d.isToday && dayHasSlots && <span className="today-dot" />}
                  </button>
                )
              })}
            </div>
            {selectedDayObj && !isEmergency && (() => {
              const availableCount = timeSlots.filter(
                t => !isTimeSlotPast(selectedDayObj, t, now) && !realBusySlots.includes(normalizeSlotKey(t))
              ).length
              return (
                <div className="time-grid fade-up">
                  <p className="time-label">
                    {T.selectTime} <span className="live-status">● En vivo</span>
                  </p>
                  {availableCount === 0 && (
                    <div className="booking-schedule-warning">
                      {lang === 'es'
                        ? '⏰ No quedan horarios disponibles para este día. Selecciona otro día o usa "SOLICITAR AHORA".'
                        : '⏰ No time slots remain for this day. Pick another day or use "REQUEST NOW".'}
                    </div>
                  )}
                  <div className="time-slots">
                    {timeSlots.map(t => {
                      const isPast = isTimeSlotPast(selectedDayObj, t, now)
                      const isBusy = !isPast && realBusySlots.includes(normalizeSlotKey(t))
                      const isDisabled = isPast || isBusy
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={isDisabled}
                          className={`time-slot ${selectedTime === t && !isEmergency && !isDisabled ? 'selected' : ''} ${isPast ? 'past' : ''} ${isBusy ? 'busy' : ''}`}
                          onClick={() => {
                            if (isDisabled) return
                            // Doble verificación en tiempo real al hacer clic
                            const freshNow = new Date()
                            if (isTimeSlotPast(selectedDayObj, t, freshNow)) {
                              setNow(freshNow)
                              setScheduleWarning(
                                lang === 'es'
                                  ? `⏰ La hora ${t} ya pasó. Elige una hora posterior.`
                                  : `⏰ ${t} has already passed. Choose a later time.`
                              )
                              return
                            }
                            setScheduleWarning('')
                            setSelectedTime(t)
                            setIsEmergency(false)
                          }}
                        >
                          {t}
                          {isPast && <span className="past-tag">{lang === 'es' ? 'Ya pasó' : 'Passed'}</span>}
                          {isBusy && <span className="busy-tag">{lang === 'es' ? 'Ocupado' : 'Busy'}</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
            <div className="step-nav">
              <button
                className="btn-next"
                disabled={!canNext1}
                onClick={() => {
                  if (!isEmergency) {
                    const freshNow = new Date()
                    if (!selectedDayObj || !selectedTime || isDateInPast(selectedDayObj, freshNow) || isTimeSlotPast(selectedDayObj, selectedTime, freshNow)) {
                      setNow(freshNow)
                      setSelectedTime(null)
                      setScheduleWarning(
                        lang === 'es'
                          ? '⏰ Esa fecha u hora ya pasó. Selecciona un horario posterior a la hora actual.'
                          : '⏰ That date or time has already passed. Please select a later slot.'
                      )
                      return
                    }
                  }
                  setStep(2)
                }}
              >
                {T.next} →
              </button>
            </div>
          </div>
        )}

        {/* ── Paso 2: Detalles ── */}
        {step === 2 && (
          <div className="step-content fade-up">
            <h2 className="step-title">{T.step2}</h2>
            <div className="detail-field">
              <label>📍 {T.address}</label>

              {/* ── CHIPS DE DIRECCIONES GUARDADAS (CASA, OFICINA, CASA DE MAMÁ) ── */}
              <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '8px', marginBottom: '8px', scrollbarWidth: 'none' }}>
                {savedAddresses.map((loc, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setAddress(loc.address)
                      if (loc.coords) {
                        setAddressCoords(loc.coords)
                        setMapCenter([loc.coords.lat, loc.coords.lng])
                      }
                    }}
                    style={{
                      whiteSpace: 'nowrap',
                      padding: '7px 13px',
                      borderRadius: '16px',
                      fontSize: '12px',
                      fontWeight: '800',
                      border: address === loc.address ? '1.5px solid #F26000' : '1.5px solid #E2E8F0',
                      background: address === loc.address ? '#FEF3EC' : '#FFFFFF',
                      color: address === loc.address ? '#F26000' : '#334155',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                      flexShrink: 0,
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>{loc.icon || '📍'}</span>
                    <span>{loc.label}</span>
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <input type="text" placeholder={T.addressPlaceholder} value={address} onChange={e => setAddress(e.target.value)} style={{ flex: 1 }} />
                <button className="btn-map-toggle" onClick={() => setShowMap(!showMap)} title="Marcar ubicación en el mapa">🗺️ Mapa</button>
              </div>

              {address.trim().length > 3 && !savedAddresses.some(sa => sa.address.toLowerCase() === address.toLowerCase()) && (
                <button
                  type="button"
                  onClick={() => {
                    const newLabel = prompt(lang === 'es' ? 'Nombre para esta dirección (Ej. Casa, Trabajo, Playa):' : 'Label for this address (e.g. Home, Work):', 'Mi Ubicación')
                    if (newLabel && newLabel.trim()) {
                      const newLoc = { label: newLabel.trim(), icon: '📍', address: address, coords: addressCoords }
                      const updated = [...savedAddresses, newLoc]
                      setSavedAddresses(updated)
                      try { localStorage.setItem('listo_saved_addresses', JSON.stringify(updated)) } catch (e) { }
                    }
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#F26000',
                    fontSize: '11.5px',
                    fontWeight: '800',
                    cursor: 'pointer',
                    padding: '0 0 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <span>➕</span>
                  <span>{lang === 'es' ? 'Guardar esta dirección para la próxima' : 'Save this address for next time'}</span>
                </button>
              )}
              {showMap && (
                <div className="map-picker-container fade-up">
                  {mapLoading ? (
                    <div style={{ padding: '40px 0', textAlign: 'center', color: '#F26000', fontWeight: 'bold' }}>📍 Buscando ubicación por GPS...</div>
                  ) : mapCenter ? (
                    <>
                      <p className="map-picker-hint">📌 Tu ubicación exacta.</p>
                      <MapContainer center={mapCenter} zoom={16} style={{ height: '220px', width: '100%', borderRadius: '16px', zIndex: 0, boxShadow: '0 8px 24px rgba(0,0,0,0.1)' }}>
                        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                        <MapCenterUpdater center={mapCenter} />
                        <MapSelector onLocationSelect={handleMapSelect} />
                        {addressCoords && <Marker position={addressCoords} icon={customIcon} />}
                      </MapContainer>
                      {addressCoords && <p className="map-picker-selected" style={{ color: '#059669', background: '#ECFDF5', padding: '8px', borderRadius: '8px', marginTop: '10px' }}>✅ GPS Fijado</p>}
                    </>
                  ) : null}
                </div>
              )}
            </div>
            <div className="detail-field">
              <label>⚡ {T.urgency}</label>
              <div className="urgency-group">
                {T.urgencyOpts.map((opt, i) => (
                  <button key={i} className={`urgency-btn ${urgency === i ? 'selected' : ''}`} onClick={() => setUrgency(i)}>
                    {[['🕐', '⚡', '🚨'][i]]} {opt}
                  </button>
                ))}
              </div>
            </div>
            <div className="detail-field">
              <label>📝 {T.notes}</label>
              <textarea placeholder={T.notesPlaceholder} value={notes} onChange={e => setNotes(e.target.value)} rows={3} />
              <div style={{ marginTop: 10, background: '#FFF7ED', border: '1.5px dashed #FDBA74', borderRadius: 12, padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 900, color: '#9A3412' }}>📷 Foto del problema (opcional)</span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: '#C2410C' }}>{problemPhotos.length}/2 fotos</span>
                </div>
                <p style={{ margin: '0 0 8px', fontSize: 11, color: '#7C2D12', lineHeight: 1.3 }}>
                  Sube una foto de la avería o trabajo (ej: tubería, breker, aire) para que el profesional lleve las herramientas exactas.
                </p>
                {problemPhotos.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    {problemPhotos.map((src, idx) => (
                      <div key={idx} style={{ position: 'relative', width: 72, height: 72, borderRadius: 10, overflow: 'hidden', border: '2px solid #F26000' }}>
                        <img src={src} alt={`Foto ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <button type="button" onClick={() => setProblemPhotos(prev => prev.filter((_, i) => i !== idx))} style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: '50%', background: 'rgba(220,38,38,0.9)', color: '#fff', border: 'none', fontSize: 10, fontWeight: 900, cursor: 'pointer' }}>✕</button>
                      </div>
                    ))}
                  </div>
                )}
                {problemPhotos.length < 2 && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#FFFFFF', color: '#EA580C', border: '1.5px solid #FB923C', borderRadius: 10, padding: '7px 12px', fontSize: 12, fontWeight: 900, cursor: 'pointer' }}>
                    📸 Adjuntar foto del problema
                    <input type="file" accept="image/*" onChange={handleAddProblemPhoto} style={{ display: 'none' }} />
                  </label>
                )}
              </div>
            </div>
            <div className="step-nav">
              <button className="btn-back" onClick={() => setStep(1)}>{T.back}</button>
              <button className="btn-next" disabled={!canNext2} onClick={() => setStep(3)}>{T.next} →</button>
            </div>
          </div>
        )}

        {/* ── Paso 3: Confirmar ── */}
        {step === 3 && (
          <div className="step-content fade-up">
            <h2 className="step-title">{T.step3}</h2>
            <div className="summary-card glass-summary">
              <h3 className="summary-title">{T.summary}</h3>
              <div className="summary-row"><span className="summary-label">{T.professional}</span><span className="summary-value">{pro.name}</span></div>
              <div className="summary-row"><span className="summary-label">{T.date}</span><span className="summary-value" style={isEmergency ? { color: '#EF4444', fontWeight: 800 } : {}}>{isEmergency ? (lang === 'es' ? '🚨 Hoy mismo' : '🚨 Today') : `${selectedDayObj?.dayName || ''} ${selectedDayObj?.dayNum || ''} ${selectedDayObj?.month || ''}`.trim()}</span></div>
              <div className="summary-row"><span className="summary-label">{T.time}</span><span className="summary-value" style={isEmergency ? { color: '#EF4444', fontWeight: 800 } : {}}>{isEmergency ? (lang === 'es' ? '🔥 Lo antes posible' : '🔥 ASAP') : selectedTime}</span></div>
              <div className="summary-row"><span className="summary-label">📍</span><span className="summary-value">{address}</span></div>
              {notes && <div className="summary-row"><span className="summary-label">📝</span><span className="summary-value notes-val">{notes}</span></div>}
              {problemPhotos.length > 0 && <div className="summary-row"><span className="summary-label">📷 Fotos</span><span className="summary-value" style={{ color: '#EA580C', fontWeight: 800 }}>{problemPhotos.length} adjunta(s)</span></div>}
              <div className="summary-divider" />
              <div className="summary-price-row">
                <span className="summary-price-label">Precio del Servicio</span>
                <span className="summary-price" style={{ fontSize: '15px', color: '#10B981' }}>A acordar</span>
              </div>
              <p className="price-note" style={{ fontSize: '12px', color: '#64748B', marginTop: '8px' }}>
                💡 En Listo Patrón no cobramos tarifas fijas. Discute el precio directo con el profesional.
              </p>
            </div>

            {/* ── TRUST BADGES E-COMMERCE ── */}
            <div className="booking-trust-badges fade-up" style={{ animationDelay: '0.1s' }}>
              <div className="trust-badge">
                <span className="trust-icon" style={{ background: '#FFF3EC', color: '#F26000' }}>🔒</span>
                <div>
                  <h4>{lang === 'es' ? 'Reserva Segura' : 'Secure Booking'}</h4>
                  <p>{lang === 'es' ? 'Paga al terminar.' : 'Pay when done.'}</p>
                </div>
              </div>
              <div className="trust-badge">
                <span className="trust-icon" style={{ background: '#ECFDF5', color: '#10B981' }}>🛡️</span>
                <div>
                  <h4>{lang === 'es' ? 'Respaldo y Mediación' : 'Support & Mediation'}</h4>
                  <p>{lang === 'es' ? 'Soporte 24/7 en tu servicio.' : '24/7 Service Support.'}</p>
                </div>
              </div>
            </div>

            <div className="step-nav">
              {errorMsg && <div style={{ width: '100%', padding: '12px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#EF4444', borderRadius: '12px', marginBottom: '16px', textAlign: 'center', fontWeight: 'bold' }}>{errorMsg}</div>}
              <button className="btn-back" disabled={loading} onClick={() => setStep(2)}>{T.back}</button>
              <button className="btn-confirm radar-btn" disabled={loading} onClick={handleConfirmOrder}>
                {loading ? 'Conectando...' : `✓ ${lang === 'es' ? 'Confirmar e Iniciar Radar' : 'Confirm & Start Radar'}`}
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}