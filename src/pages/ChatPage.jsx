import { useState, useEffect, useRef } from 'react'
import {
  collection, query, where, orderBy, limitToLast, onSnapshot,
  addDoc, serverTimestamp, doc, setDoc, getDoc,
  updateDoc, deleteDoc, arrayUnion
} from 'firebase/firestore'
import { auth, db } from '../firebase'
import './ChatPage.css'
import ReportModal from '../components/ReportModal'
export { ReportModal }

import logoBlanco from '../assets/logo-blanco.png'
import { checkActiveContract, subscribeActiveContract } from '../utils/activeContractGuard'
import { validateChatMessage } from '../utils/chatGuard'
import { startInAppCall } from '../utils/callBus'
import { AudioMessageBubble, VoiceRecorderControl } from '../components/VoiceNoteControls'
import { VideoCameraIcon, PhoneCallIcon } from '../components/CallIcons'

const quickReplies = [
  '¿Cuándo puedes venir?',
  'Ya estoy en camino 👍',
  '¡Gracias!',
  'Confirmado 👍',
  'Necesito más información',
]

// ── Genera un ID de conversación determinista entre dos usuarios ──────────────
const getChatId = (uid1, uid2) =>
  uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`

const SUPPORT_EMAIL = 'listopatron.app@gmail.com'
const ADMIN_EMAILS = [SUPPORT_EMAIL, 'artemediosrd@gmail.com']

// ── Caché en memoria para apertura instantánea (0ms) de conversaciones, perfiles y mensajes ──
const userProfileMemCache = new Map()
const chatListMemCache = new Map() // uid -> list
const messagesMemCache = new Map() // chatId -> msgs[]

const getTsMs = (ts) => {
  if (!ts) return 0
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (ts.seconds) return ts.seconds * 1000
  const n = new Date(ts).getTime()
  return isNaN(n) ? 0 : n
}

// ── Avatar con iniciales ──────────────────────────────────────────────────────
function Avatar({ name = '?', photoURL = null, color = '#F26000', size = 44, online = false, isOfficial = false }) {
  const [err, setErr] = useState(false)
  if (isOfficial) {
    return (
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <div style={{
          width: size, height: size, borderRadius: '50%', background: 'linear-gradient(145deg, #F26000, #FF8C42)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: '2px solid #FFD700', boxShadow: '0 4px 10px rgba(242,96,0,0.4)', overflow: 'hidden'
        }}>
          <img src={logoBlanco} alt="Pedidos Listo" style={{ height: size * 0.5, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))' }} />
        </div>
        {online && <div style={{ position: 'absolute', bottom: 1, right: 1, width: size * 0.26, height: size * 0.26, borderRadius: '50%', background: '#10B981', border: '2px solid #fff' }} />}
      </div>
    )
  }
  const initials = name.substring(0, 2).toUpperCase()
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      {photoURL && !err ? (
        <img src={photoURL} alt={name} onError={() => setErr(true)}
          style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover' }} />
      ) : (
        <div style={{
          width: size, height: size, borderRadius: '50%', background: color,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#fff', fontWeight: 700, fontSize: size * 0.36,
        }}>{initials}</div>
      )}
      {online && (
        <div style={{
          position: 'absolute', bottom: 1, right: 1,
          width: size * 0.26, height: size * 0.26,
          borderRadius: '50%', background: '#10B981',
          border: '2px solid #fff',
        }} />
      )}
    </div>
  )
}

// ── Pantalla de carga (Burbujas) ──────────────────────────────────────────────
function LoadingDots() {
  return (
    <div style={{ display: 'flex', gap: 5, padding: '10px 14px', alignItems: 'center' }}>
      {[0, 1, 2].map(i => (
        <div key={i} style={{
          width: 7, height: 7, borderRadius: '50%', background: '#CBD5E1',
          animation: `typingBounce 1.2s ease-in-out ${i * 0.2}s infinite`,
        }} />
      ))}
    </div>
  )
}

function ChatSkeleton() {
  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="skeleton-bubble" style={{ alignSelf: 'flex-start', width: '60%', height: 48, borderRadius: '20px 20px 20px 4px' }} />
      <div className="skeleton-bubble" style={{ alignSelf: 'flex-start', width: '40%', height: 40, borderRadius: '20px 20px 20px 4px' }} />
      <div className="skeleton-bubble-me" style={{ alignSelf: 'flex-end', width: '70%', height: 60, borderRadius: '20px 20px 4px 20px' }} />
      <div className="skeleton-bubble" style={{ alignSelf: 'flex-start', width: '50%', height: 40, borderRadius: '20px 20px 20px 4px' }} />
      <div className="skeleton-bubble-me" style={{ alignSelf: 'flex-end', width: '50%', height: 40, borderRadius: '20px 20px 4px 20px' }} />
    </div>
  )
}

export default function ChatPage({ lang = 'es', navigate, professional, userData, userRole }) {
  const me = auth.currentUser
  const isMeAdmin = Boolean(
    userData?.role === 'admin' ||
    userData?.isAdmin === true ||
    userRole === 'admin' ||
    professional?.fromAdmin === true ||
    (me?.email && ADMIN_EMAILS.includes(String(me.email).toLowerCase().trim())) ||
    (userData?.email && ADMIN_EMAILS.includes(String(userData.email).toLowerCase().trim()))
  )

  const isOtherAdminOrSupport = (other, id) => Boolean(
    id === 'support' ||
    (other?.email && ADMIN_EMAILS.includes(String(other.email).toLowerCase().trim())) ||
    other?.role === 'admin' ||
    other?.isAdmin === true ||
    other?.isOfficial === true
  )

  const cachedInitialChats = me?.uid ? (chatListMemCache.get(me.uid) || []) : []
  const [chats, setChats] = useState(cachedInitialChats)
  const [searchTerm, setSearchTerm] = useState('')
  const [activeChatId, setActiveChatId] = useState(null)
  const [otherUser, setOtherUser] = useState(null)
  const [messages, setMessages] = useState([])

  const [inputText, setInputText] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [guardWarning, setGuardWarning] = useState(null)
  const [isRecordingAudio, setIsRecordingAudio] = useState(false)

  const [loadingChats, setLoadingChats] = useState(cachedInitialChats.length === 0)
  const [loadingMessages, setLoadingMessages] = useState(false)

  const [showQuick, setShowQuick] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [selectedMsgId, setSelectedMsgId] = useState(null)
  const [chatBlocked, setChatBlocked] = useState(false)
  const [blockedBy, setBlockedBy] = useState(null)
  const [requireHirePro, setRequireHirePro] = useState(null)
  const [requireHireReason, setRequireHireReason] = useState('no_contract') // 'no_contract' | 'pending' | 'finished'

  // Estado del contrato activo para la conversación abierta en vivo
  const [contractState, setContractState] = useState({
    hasActiveContract: false,
    activeOrder: null,
    hasPendingOrder: false,
    hadPreviousOrder: false,
    loading: true,
  })

  // Mapa de contratos activos para badges en la lista de conversaciones { [otherUid]: boolean }
  const [activeContractMap, setActiveContractMap] = useState({})

  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)
  const typingTimer = useRef(null)

  // ── Escuchar órdenes activas del usuario para marcar en vivo qué chats tienen contrato activo ──
  useEffect(() => {
    if (!me?.uid) return
    const qClient = query(collection(db, 'orders'), where('clientId', '==', me.uid))
    const qPro = query(collection(db, 'orders'), where('proId', '==', me.uid))
    let clientOrders = []
    let proOrders = []

    const isLive = (d) => {
      const s = String(d?.status || '').toLowerCase().trim()
      return ['accepted', 'confirmado', 'onway', 'arrived', 'trato', 'working', 'cooking', 'preparing', 'ready'].includes(s)
    }

    const orderMs = (d) => Math.max(
      getTsMs(d?.finishedAt),
      getTsMs(d?.cancelledAt),
      getTsMs(d?.updatedAt),
      getTsMs(d?.workingStartedAt),
      getTsMs(d?.acceptedAt),
      getTsMs(d?.createdAt)
    )

    const rebuild = () => {
      // Agrupar por contraparte y evaluar la orden MÁS RECIENTE (evita que órdenes viejas de prueba dejen activo un chat ya finalizado)
      const latestByOther = new Map()
      const ingest = (otherId, data) => {
        if (!otherId) return
        const ts = orderMs(data)
        const prev = latestByOther.get(otherId)
        if (!prev || ts >= prev.ts) {
          latestByOther.set(otherId, { ts, data })
        }
      }
      clientOrders.forEach(d => ingest(d.proId, d))
      proOrders.forEach(d => ingest(d.clientId, d))

      const merged = {}
      latestByOther.forEach(({ data }, otherId) => {
        merged[otherId] = isLive(data)
      })
      setActiveContractMap(merged)
    }

    const u1 = onSnapshot(qClient, (snap) => {
      clientOrders = snap.docs.map(docSnap => docSnap.data())
      rebuild()
    }, () => {})

    const u2 = onSnapshot(qPro, (snap) => {
      proOrders = snap.docs.map(docSnap => docSnap.data())
      rebuild()
    }, () => {})

    return () => { u1(); u2() }
  }, [me?.uid])

  // ── Cargar lista de conversaciones al instante (sin índice compuesto lento ni waterfall de getDoc) ──
  useEffect(() => {
    if (!me?.uid) {
      setLoadingChats(false)
      return
    }
    let cancelled = false

    const normalizeOfficial = (other, otherId, isAdminChat) => {
      if (!other) return { uid: otherId, name: 'Usuario', specialty: '' }
      const copy = { uid: otherId, ...other }
      if (
        (typeof copy.email === 'string' && ADMIN_EMAILS.includes(copy.email.toLowerCase().trim())) ||
        copy.role === 'admin' ||
        copy.isAdmin === true ||
        copy.isOfficial === true ||
        (isAdminChat === true && isOtherAdminOrSupport(copy, otherId))
      ) {
        copy.isOfficial = true
        copy.name = 'Listo Patrón Oficial ✅'
        copy.specialty = 'Centro de Ayuda y Administración'
      }
      return copy
    }

    // Consulta simple por 'members' (sin orderBy compuesto → nunca falla ni oculta chats)
    const q = query(
      collection(db, 'chats'),
      where('members', 'array-contains', me.uid)
    )

    const unsub = onSnapshot(q, (snap) => {
      if (cancelled) return
      const missingUserIds = new Set()
      const list = []

      for (const docSnap of snap.docs) {
        const d = docSnap.data()
        const members = Array.isArray(d.members) ? d.members : []
        const otherId = members.find(id => id !== me.uid)
        if (!otherId) continue

        let other = d.otherUserCache?.[otherId] || userProfileMemCache.get(otherId) || null
        if (!other) {
          missingUserIds.add(otherId)
          other = { uid: otherId, name: 'Usuario', specialty: '' }
        } else {
          userProfileMemCache.set(otherId, other)
        }

        list.push({
          chatId: docSnap.id,
          otherId,
          other: normalizeOfficial(other, otherId, d.isAdminChat === true),
          isAdminChat: d.isAdminChat === true,
          closedByWorkDone: d.closedByWorkDone === true && d.communicationActive === false,
          lastMsg: d.lastMsg || '',
          updatedAt: d.updatedAt || d.createdAt || null,
          unread: d.unreadCount?.[me.uid] || 0,
          blocked: d.blocked || false,
        })
      }

      // Ordenar en memoria por fecha más reciente (instantáneo)
      list.sort((a, b) => getTsMs(b.updatedAt) - getTsMs(a.updatedAt))

      // Mostrar la lista INMEDIATAMENTE sin bloquear por perfiles faltantes
      chatListMemCache.set(me.uid, list)
      setChats(list)
      setLoadingChats(false)

      // Hidratar en paralelo (background) solo los perfiles que no estaban en caché
      if (missingUserIds.size > 0) {
        Promise.all(
          Array.from(missingUserIds).map(async (uid) => {
            try {
              const uSnap = await getDoc(doc(db, 'users', uid))
              if (uSnap.exists()) {
                const profile = { uid, ...uSnap.data() }
                userProfileMemCache.set(uid, profile)
                return [uid, profile]
              }
            } catch (_) {}
            return null
          })
        ).then((results) => {
          if (cancelled) return
          const fetchedMap = new Map(results.filter(Boolean))
          if (fetchedMap.size === 0) return
          setChats((prev) => {
            const updated = prev.map((c) => {
              const prof = fetchedMap.get(c.otherId)
              if (!prof) return c
              return { ...c, other: normalizeOfficial(prof, c.otherId, c.isAdminChat) }
            })
            chatListMemCache.set(me.uid, updated)
            return updated
          })
        })
      }
    }, (err) => {
      console.error('Error cargando lista de chats:', err)
      setLoadingChats(false)
    })

    return () => {
      cancelled = true
      unsub()
    }
  }, [me?.uid]) // eslint-disable-line

  // ── Suscripción en vivo al contrato activo de la conversación abierta ─────
  const activeTargetIsOfficial = Boolean(otherUser && isOtherAdminOrSupport(otherUser, otherUser.uid))
  const isStrictAdminSupport = Boolean(professional?.fromAdmin === true || otherUser?.uid === 'support')

  useEffect(() => {
    if (!activeChatId || !otherUser?.uid || !me?.uid) return
    if (isStrictAdminSupport) {
      setContractState({
        hasActiveContract: true,
        activeOrder: null,
        hasPendingOrder: false,
        hadPreviousOrder: false,
        closedByWorkDone: false,
        loading: false,
      })
      return
    }
    setContractState(prev => ({ ...prev, loading: true }))
    const unsub = subscribeActiveContract(me.uid, otherUser.uid, (state) => {
      setContractState(state)
      if (!state.hasActiveContract) {
        setShowQuick(false)
        setIsRecordingAudio(false)
      }
    })
    return () => unsub()
  }, [activeChatId, otherUser?.uid, me?.uid, isStrictAdminSupport])

  // Solo omitir bloqueo de contrato en soporte oficial puro (sin pedidos entre ambos).
  // Si hubo un pedido real y el profesional presionó "¡Listo Patrón!", se bloquea SIEMPRE.
  const bypassContractLock = Boolean(
    isStrictAdminSupport ||
    ((isMeAdmin || activeTargetIsOfficial) && !contractState.loading && !contractState.hadPreviousOrder && !contractState.closedByWorkDone)
  )

  const canCommunicate = !chatBlocked && (bypassContractLock || Boolean(contractState.hasActiveContract))

  // ── Escuchar mensajes del chat activo (con caché instantánea y últimos 100 mensajes) ──
  useEffect(() => {
    if (!activeChatId) {
      setLoadingMessages(false)
      return
    }
    const cachedMsgs = messagesMemCache.get(activeChatId)
    if (cachedMsgs) {
      setMessages(cachedMsgs)
      setLoadingMessages(false)
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'auto' }), 30)
    } else {
      setLoadingMessages(true)
    }

    const q = query(
      collection(db, 'chats', activeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limitToLast(100)
    )
    const unsub = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      messagesMemCache.set(activeChatId, msgs)
      setMessages(msgs)
      setLoadingMessages(false)

      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60)

      if (me) {
        updateDoc(doc(db, 'chats', activeChatId), {
          [`unreadCount.${me.uid}`]: 0
        }).catch(() => {})
      }
    }, () => setLoadingMessages(false))
    return () => unsub()
  }, [activeChatId]) // eslint-disable-line

  // ── Escuchar typing y bloqueo del otro usuario ────────────────────────────
  useEffect(() => {
    if (!activeChatId || !otherUser) return
    const unsub = onSnapshot(doc(db, 'chats', activeChatId), (snap) => {
      const d = snap.data()
      setIsTyping(d?.typing?.[otherUser.uid] === true)
      setChatBlocked(d?.blocked === true)
      setBlockedBy(d?.blockedBy || null)
    })
    return () => unsub()
  }, [activeChatId, otherUser])

  // ── Abrir o crear conversación (requiere contrato activo aceptado) ────────
  const openOrCreateChat = async (otherId, otherData) => {
    if (!me) return

    const targetIsOfficial = isOtherAdminOrSupport(otherData, otherId)
    const isAdminSupportOpen = Boolean(otherData?.fromAdmin === true || otherId === 'support')

    if (!isAdminSupportOpen) {
      try {
        const contract = await checkActiveContract(me.uid, otherId)
        const shouldEnforce = (!isMeAdmin && !targetIsOfficial) || contract.hadPreviousOrder || contract.closedByWorkDone
        if (shouldEnforce && !contract.hasActiveContract) {
          setRequireHireReason(
            contract.hasPendingOrder
              ? 'pending'
              : (contract.closedByWorkDone || contract.hadPreviousOrder)
                ? 'finished'
                : 'no_contract'
          )
          setRequireHirePro({ uid: otherId, ...otherData })
          return
        }
      } catch (err) {
        console.error('Error verificando contrato activo:', err)
        if (!isMeAdmin && !targetIsOfficial) {
          setRequireHireReason('no_contract')
          setRequireHirePro({ uid: otherId, ...otherData })
          return
        }
      }
    }

    const chatId = getChatId(me.uid, otherId)
    const chatRef = doc(db, 'chats', chatId)

    let mappedOther = { uid: otherId, ...otherData }
    if (targetIsOfficial) {
      mappedOther.isOfficial = true
      mappedOther.name = 'Listo Patrón Oficial ✅'
      mappedOther.specialty = 'Centro de Ayuda y Administración'
    }

    // Abrir la UI inmediatamente sin esperar escrituras de caché
    setOtherUser(mappedOther)
    setActiveChatId(chatId)
    setGuardWarning(null)

    const myName = isMeAdmin ? 'Listo Patrón Oficial ✅' : (userData?.name || me.displayName || 'Usuario')
    const mySpecialty = isMeAdmin ? 'Administración Oficial' : (userData?.specialty || userData?.service || (userRole === 'pro' ? 'Profesional' : 'Cliente'))
    const myPhoto = userData?.photoURL || userData?.profilePic || null

    const otherName = targetIsOfficial ? 'Listo Patrón Oficial ✅' : (otherData?.name || 'Usuario')
    const otherSpecialty = targetIsOfficial ? 'Centro de Ayuda y Administración' : (otherData?.category || otherData?.service || otherData?.specialty || (otherData?.role === 'professional' ? 'Profesional' : 'Cliente'))
    const otherPhoto = otherData?.profilePic || otherData?.photoURL || null

    const initialCache = {
      [me.uid]: {
        uid: me.uid,
        name: myName,
        email: me.email || '',
        specialty: mySpecialty,
        photoURL: myPhoto,
        isOfficial: isMeAdmin,
      },
      [otherId]: {
        uid: otherId,
        name: otherName,
        email: otherData?.email || '',
        specialty: otherSpecialty,
        photoURL: otherPhoto,
        isOfficial: targetIsOfficial,
      }
    }

    // Sincronizar documento del chat en segundo plano
    getDoc(chatRef).then((snap) => {
      if (!snap.exists()) {
        setDoc(chatRef, {
          members: [me.uid, otherId],
          lastMsg: '',
          updatedAt: serverTimestamp(),
          unreadCount: { [me.uid]: 0, [otherId]: 0 },
          typing: { [me.uid]: false, [otherId]: false },
          otherUserCache: initialCache,
          isAdminChat: isMeAdmin,
          createdAt: serverTimestamp(),
        }).catch(() => {})
      } else {
        updateDoc(chatRef, {
          [`otherUserCache.${me.uid}`]: initialCache[me.uid],
          [`otherUserCache.${otherId}`]: initialCache[otherId],
          ...(isMeAdmin ? { isAdminChat: true } : {})
        }).catch(() => {})
      }
    }).catch(() => {})
  }

  // ── Abrir chat directo desde otro componente (professional prop) ──────────
  useEffect(() => {
    if (!professional || !me) return
    const otherId = professional.uid || professional.proId || professional.clientId || professional.id
    if (!otherId || otherId === me.uid) return
    openOrCreateChat(otherId, professional)
  }, [professional]) // eslint-disable-line

  // ── Enviar mensaje de texto (con filtro anti-teléfonos y contrato activo) ──
  const sendMessage = async (text) => {
    if (!canCommunicate || !text.trim() || !activeChatId || !me) return
    const trimmed = text.trim()

    if (!bypassContractLock) {
      const check = validateChatMessage(trimmed, lang)
      if (check.blocked) {
        setGuardWarning(check.reason)
        return
      }
    }

    setGuardWarning(null)
    setInputText('')
    setShowQuick(false)

    updateDoc(doc(db, 'chats', activeChatId), {
      [`typing.${me.uid}`]: false
    }).catch(() => {})

    await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
      type: 'text',
      text: trimmed,
      senderId: me.uid,
      senderName: isMeAdmin ? 'Listo Patrón Oficial ✅' : (userData?.name || 'Usuario'),
      isAdminMessage: isMeAdmin,
      createdAt: serverTimestamp(),
      status: 'sent',
    }).catch(() => {})

    const otherId = otherUser?.uid
    await updateDoc(doc(db, 'chats', activeChatId), {
      lastMsg: trimmed,
      updatedAt: serverTimestamp(),
      ...(otherId ? { [`unreadCount.${otherId}`]: (chats.find(c => c.chatId === activeChatId)?.unread || 0) + 1 } : {}),
      ...(isMeAdmin ? { lastMsgByAdmin: true } : {}),
    }).catch(() => {})
  }

  // ── Enviar nota de voz (Audio) ────────────────────────────────────────────
  const sendAudioMessage = async ({ audioUrl, duration, mimeType }) => {
    if (!canCommunicate || !activeChatId || !me || !audioUrl) return
    const label = lang === 'es' ? '🎤 Nota de voz' : '🎤 Voice note'
    const otherId = otherUser?.uid

    await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
      type: 'audio',
      text: label,
      audioUrl,
      audioDuration: duration || 1,
      audioMime: mimeType || 'audio/webm',
      senderId: me.uid,
      senderName: isMeAdmin ? 'Listo Patrón Oficial ✅' : (userData?.name || 'Usuario'),
      isAdminMessage: isMeAdmin,
      createdAt: serverTimestamp(),
      status: 'sent',
    }).catch(() => {})

    await updateDoc(doc(db, 'chats', activeChatId), {
      lastMsg: label,
      updatedAt: serverTimestamp(),
      ...(otherId ? { [`unreadCount.${otherId}`]: (chats.find(c => c.chatId === activeChatId)?.unread || 0) + 1 } : {}),
      ...(isMeAdmin ? { lastMsgByAdmin: true } : {}),
    }).catch(() => {})
  }

  // ── Iniciar llamada de voz o videollamada interna ─────────────────────────
  const handleStartCall = (callType) => {
    if (!canCommunicate || !otherUser?.uid) return
    startInAppCall({
      targetUid: otherUser.uid,
      targetName: otherUser.name || 'Usuario',
      targetPhoto: otherUser.photoURL || otherUser.profilePic || null,
      callType,
      orderId: contractState.activeOrder?.id || null,
      bypassContractCheck: bypassContractLock,
    })
  }

  const handleBlockUser = async () => {
    if (!me || !otherUser || !activeChatId) return
    await updateDoc(doc(db, 'chats', activeChatId), {
      blocked: true,
      blockedBy: me.uid
    }).catch(() => {})
    await updateDoc(doc(db, 'users', me.uid), {
      blockedUsers: arrayUnion(otherUser.uid)
    }).catch(() => {})
    setActiveChatId(null)
    setMessages([])
    setShowReport(false)
  }

  // ── Opciones de Mensaje (Borrar / Copiar) ─────────────────────────────────
  const handleDeleteMessage = async (msgId) => {
    if (!canCommunicate) return
    if (window.confirm(lang === 'es' ? '¿Quieres eliminar este mensaje para todos?' : 'Delete message for everyone?')) {
      await deleteDoc(doc(db, 'chats', activeChatId, 'messages', msgId)).catch(() => {})
      setSelectedMsgId(null)
    }
  }

  const handleCopyMessage = (text) => {
    navigator.clipboard.writeText(text)
    setSelectedMsgId(null)
  }

  // ── Indicador de typing ───────────────────────────────────────────────────
  const handleInputChange = (e) => {
    if (!canCommunicate) return
    setInputText(e.target.value)
    if (guardWarning) setGuardWarning(null)
    if (!activeChatId || !me) return
    updateDoc(doc(db, 'chats', activeChatId), { [`typing.${me.uid}`]: true }).catch(() => {})

    clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(() => {
      updateDoc(doc(db, 'chats', activeChatId), { [`typing.${me.uid}`]: false }).catch(() => {})
    }, 2000)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(inputText)
    }
  }

  const formatTime = (ts) => {
    if (!ts) return ''
    try {
      const d = ts.toDate ? ts.toDate() : new Date(ts)
      if (isNaN(d.getTime())) return ''
      return d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })
    } catch (_) { return '' }
  }

  const formatLastTime = (ts) => {
    if (!ts) return ''
    try {
      const d = ts.toDate ? ts.toDate() : new Date(ts)
      if (isNaN(d.getTime())) return ''
      const now = new Date()
      const diff = now - d
      if (diff < 60000) return 'Ahora'
      if (diff < 3600000) return `${Math.floor(diff / 60000)}m`
      if (diff < 86400000) return d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })
      if (diff < 604800000) return ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d.getDay()]
      return d.toLocaleDateString('es-DO', { day: '2-digit', month: '2-digit' })
    } catch (_) { return '' }
  }

  const totalUnread = chats.reduce((s, c) => s + (c.unread || 0), 0)

  // Modal de contratación requerida (reutilizable desde lista o navegación directa)
  const renderRequireHireModal = () => {
    if (!requireHirePro) return null
    const title = requireHireReason === 'pending'
      ? (lang === 'es' ? 'Pedido pendiente de aceptación' : 'Order Pending Acceptance')
      : requireHireReason === 'finished'
        ? (lang === 'es' ? 'Contrato finalizado' : 'Contract Finished')
        : (lang === 'es' ? 'Contratación requerida' : 'Booking Required')

    const desc = requireHireReason === 'pending'
      ? (lang === 'es'
        ? `Tu solicitud con ${requireHirePro.name || 'este profesional'} está pendiente. El chat, audios, llamadas y videollamadas se activarán automáticamente cuando el pedido sea aceptado.`
        : `Your order with ${requireHirePro.name || 'this professional'} is pending. Communication unlocks once accepted.`)
      : requireHireReason === 'finished'
        ? (lang === 'es'
          ? `El trabajo anterior con ${requireHirePro.name || 'este profesional'} ya finalizó. Para volver a hablar, enviar audios o llamar, realiza una nueva contratación.`
          : `The previous job with ${requireHirePro.name || 'this professional'} has ended. Create a new booking to communicate again.`)
        : (lang === 'es'
          ? `Para chatear, enviar audios o llamar a ${requireHirePro.name || 'este profesional'}, primero debes contratar sus servicios y esperar que acepte el pedido.`
          : `To chat, send audio, or call ${requireHirePro.name || 'this professional'}, you must first book their services.`)

    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ background: '#fff', borderRadius: 24, padding: '28px 24px', width: '100%', maxWidth: 360, textAlign: 'center', boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}>
          <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#FFF3EC', color: '#F26000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, margin: '0 auto 16px', boxShadow: '0 4px 12px rgba(242,96,0,0.15)' }}>
            {requireHireReason === 'pending' ? '⏳' : '🔒'}
          </div>
          <h3 style={{ margin: '0 0 8px', fontSize: 19, color: '#1A1A2E', fontWeight: 800 }}>{title}</h3>
          <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.5, margin: '0 0 20px' }}>{desc}</p>
          {requireHireReason !== 'pending' && userRole !== 'pro' && (
            <button
              onClick={() => {
                const targetPro = requireHirePro
                setRequireHirePro(null)
                if (navigate) navigate('booking', targetPro)
              }}
              style={{ width: '100%', padding: '14px', borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, #F26000, #C24D00)', color: '#fff', fontWeight: 'bold', fontSize: 15, cursor: 'pointer', boxShadow: '0 6px 18px rgba(242,96,0,0.3)', marginBottom: 10 }}
            >
              📅 {lang === 'es' ? 'Contratar a este profesional' : 'Book this professional'}
            </button>
          )}
          <button
            onClick={() => {
              setRequireHirePro(null)
              setActiveChatId(null)
            }}
            style={{ width: '100%', padding: '12px', borderRadius: 14, border: 'none', background: '#F1F5F9', color: '#64748B', fontWeight: 'bold', fontSize: 14, cursor: 'pointer' }}
          >
            {lang === 'es' ? 'Volver' : 'Go back'}
          </button>
        </div>
      </div>
    )
  }

  // ════════════════════════════════════════════════════════════════════════════
  // LISTA DE CONVERSACIONES
  // ════════════════════════════════════════════════════════════════════════════
  if (!activeChatId) {
    const filteredChats = chats
      .filter(convo => {
        if (convo.blocked === true) return false
        const otherId = convo.other?.uid
        if (userData?.blockedUsers?.includes(otherId)) return false
        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase()
          const n = (convo.other?.name || '').toLowerCase()
          const sp = (convo.other?.specialty || '').toLowerCase()
          if (!n.includes(term) && !sp.includes(term)) return false
        }
        return true
      })

    return (
      <div className="chat-page">
        <style>{`
          @keyframes fadeSlideUp {
            from { opacity:0; transform:translateY(12px); }
            to   { opacity:1; transform:translateY(0); }
          }
          .skeleton-bubble { background: #E2E8F0; animation: pulse 1.5s infinite; }
          .skeleton-bubble-me { background: #F1F5F9; animation: pulse 1.5s infinite; }
          @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }
        `}</style>

        <div className="chat-list-header">
          <button className="chat-back-btn" onClick={() => {
            if (isMeAdmin) navigate('admin')
            else navigate('home')
          }}>←</button>
          <div>
            <h1 className="chat-list-title">{lang === 'es' ? (isMeAdmin ? 'Mensajes (Admin)' : 'Mensajes') : 'Messages'}</h1>
            {totalUnread > 0 && <span className="chat-unread-total">{totalUnread}</span>}
          </div>
          <div style={{ width: 40 }} />
        </div>

        <div className="chat-search-bar">
          <span>🔍</span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={lang === 'es' ? 'Buscar conversación...' : 'Search...'}
          />
        </div>

        <div className="chat-list" style={{ paddingBottom: 80 }}>
          {loadingChats && (
            <div style={{ padding: 20 }}>
              {[1, 2, 3].map(i => (
                <div key={i} style={{ display: 'flex', gap: 14, marginBottom: 16 }}>
                  <div className="skeleton-bubble" style={{ width: 52, height: 52, borderRadius: 16 }} />
                  <div style={{ flex: 1 }}>
                    <div className="skeleton-bubble" style={{ width: '60%', height: 16, borderRadius: 8, marginBottom: 8 }} />
                    <div className="skeleton-bubble" style={{ width: '40%', height: 12, borderRadius: 6 }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loadingChats && filteredChats.length === 0 && (
            <div style={{ textAlign: 'center', padding: '60px 24px', opacity: 0.85 }}>
              <p style={{ fontSize: 64, margin: '0 0 16px' }}>💬</p>
              <p style={{ fontSize: 18, fontWeight: 800, color: 'var(--black)', margin: '0 0 8px' }}>
                {lang === 'es' ? 'Sin conversaciones aún' : 'No conversations yet'}
              </p>
              <p style={{ fontSize: 14, color: '#64748B', margin: 0, lineHeight: 1.5 }}>
                {lang === 'es'
                  ? 'Contrata un profesional para habilitar chat, notas de voz, llamadas y videollamadas durante el trabajo.'
                  : 'Book a professional to unlock chat, voice notes, calls, and video calls during the job.'}
              </p>
            </div>
          )}

          {filteredChats.map((convo, i) => {
            const otherId = convo.other?.uid
            const isOfficial = Boolean(convo.other?.isOfficial)
            const hasOrderEntry = Object.prototype.hasOwnProperty.call(activeContractMap, otherId)
            const isOrderClosed = convo.closedByWorkDone || (hasOrderEntry && activeContractMap[otherId] === false)
            const hasLiveContract = isOrderClosed
              ? false
              : (Boolean(activeContractMap[otherId]) || (!hasOrderEntry && (isMeAdmin || isOfficial)))

            return (
              <div
                key={convo.chatId}
                className="chat-list-item"
                style={{
                  animation: `fadeSlideUp .35s ease ${i * 0.05}s both`,
                  background: isOfficial ? 'rgba(255,215,0,0.05)' : '#fff',
                  border: isOfficial ? '1px solid rgba(242,96,0,0.2)' : '1px solid rgba(0,0,0,0.04)',
                  opacity: hasLiveContract ? 1 : 0.82,
                }}
                onClick={() => {
                  setOtherUser(convo.other)
                  setActiveChatId(convo.chatId)
                  setGuardWarning(null)
                }}
              >
                <div className="cli-avatar-wrap">
                  <Avatar
                    name={convo.other?.name || '?'}
                    photoURL={convo.other?.photoURL}
                    color={convo.other?.color || '#F26000'}
                    size={52}
                    online={hasLiveContract && (convo.other?.online || false)}
                    isOfficial={isOfficial}
                  />
                </div>
                <div className="cli-body">
                  <div className="cli-top">
                    <span className="cli-name" style={{ color: isOfficial ? '#F26000' : 'var(--text)', fontWeight: isOfficial ? 800 : 700 }}>
                      {convo.other?.name || 'Usuario'}
                    </span>
                    <span className="cli-time">{formatLastTime(convo.updatedAt)}</span>
                  </div>
                  <div className="cli-bottom">
                    <span className="cli-preview">{convo.lastMsg || '...'}</span>
                    {convo.unread > 0 && <span className="cli-badge">{convo.unread}</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                    <span className="cli-category">{convo.other?.specialty || convo.other?.proSpecialty || ''}</span>
                    {(hasOrderEntry || convo.closedByWorkDone || (!isOfficial && !isMeAdmin)) && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: hasLiveContract ? '#ECFDF5' : '#FEF2F2',
                          color: hasLiveContract ? '#059669' : '#DC2626',
                          border: hasLiveContract ? '1px solid #A7F3D0' : '1px solid #FECACA',
                        }}
                      >
                        {hasLiveContract
                          ? (lang === 'es' ? '● Contrato activo' : '● Active')
                          : (lang === 'es' ? '🔒 Finalizado' : '🔒 Closed')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {renderRequireHireModal()}
      </div>
    )
  }

  // ════════════════════════════════════════════════════════════════════════════
  // CHAT ACTIVO
  // ════════════════════════════════════════════════════════════════════════════
  return (
    <div className="chat-page chat-active">
      <style>{`
        @keyframes fadeSlideUp {
          from { opacity:0; transform:translateY(10px); }
          to   { opacity:1; transform:translateY(0); }
        }
      `}</style>

      {/* ── Header ── */}
      <div className="chat-header">
        <button className="chat-back-btn" onClick={() => {
          if (professional?.fromAdmin || isMeAdmin) {
            navigate('admin')
          } else {
            setActiveChatId(null)
            setMessages([])
            setGuardWarning(null)
          }
        }}>←</button>

        <div className="chat-header-info">
          <Avatar
            name={otherUser?.name || '?'}
            photoURL={otherUser?.photoURL}
            color={otherUser?.color || '#F26000'}
            size={40}
            online={canCommunicate && (otherUser?.online || false)}
            isOfficial={otherUser?.isOfficial}
          />
          <div style={{ marginLeft: 0, minWidth: 0 }}>
            <p className="chat-header-name" style={{ color: otherUser?.isOfficial ? '#F26000' : 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {otherUser?.name || 'Usuario'}
            </p>
            <p className="chat-header-status">
              {!canCommunicate && !contractState.loading ? (
                <span style={{ color: '#DC2626', fontWeight: 700 }}>
                  {contractState.hasPendingOrder
                    ? (lang === 'es' ? '⏳ Esperando aceptación' : '⏳ Pending acceptance')
                    : (lang === 'es' ? '🔒 Contrato finalizado' : '🔒 Contract closed')}
                </span>
              ) : isTyping ? (
                <span style={{ color: 'var(--mamey)', fontWeight: 700 }}>Escribiendo...</span>
              ) : (
                <span className="status-online">
                  {bypassContractLock
                    ? (lang === 'es' ? 'Canal Oficial' : 'Official Channel')
                    : (lang === 'es' ? '● Contrato activo' : '● Active contract')}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="chat-header-actions">
          {/* Llamada de voz y videollamada internas (SOLO activas con contrato en curso) */}
          {canCommunicate && (
            <>
              <button
                type="button"
                className="chat-action-btn call-btn"
                title={lang === 'es' ? 'Llamada de voz en la app' : 'In-app voice call'}
                onClick={() => handleStartCall('audio')}
              >
                <PhoneCallIcon size={19} color="#059669" />
              </button>
              <button
                type="button"
                className="chat-action-btn"
                style={{ background: 'linear-gradient(135deg, #FFF3EC, #FFE4D1)', color: '#F26000', border: '1px solid rgba(242,96,0,0.25)' }}
                title={lang === 'es' ? 'Videollamada en la app' : 'In-app video call'}
                onClick={() => handleStartCall('video')}
              >
                <VideoCameraIcon size={20} color="#F26000" />
              </button>
            </>
          )}

          {!isMeAdmin && (
            <button
              className="chat-action-btn"
              style={{ background: '#FEE2E2', color: '#EF4444' }}
              title="Reportar / Bloquear"
              onClick={() => setShowReport(true)}
            >
              ⚠️
            </button>
          )}

          {isMeAdmin && (
            <button
              className="chat-action-btn"
              title="Volver a Central de Mando"
              onClick={() => navigate('admin')}
              style={{ background: '#1A1A2E', color: '#FFD700', border: '1px solid rgba(255,215,0,0.6)', fontWeight: 700, fontSize: 11, padding: '6px 10px', width: 'auto', borderRadius: 20 }}
            >
              🛡️ Mando
            </button>
          )}
        </div>
      </div>

      {/* Franja de identificación oficial cuando chatea el Administrador */}
      {isMeAdmin && (
        <div style={{
          background: 'linear-gradient(135deg, #1A1A2E, #2A2A4A)',
          color: '#FFD700',
          padding: '8px 16px',
          fontSize: '12px',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,215,0,0.3)'
        }}>
          <span>🛡️ Modo Administrador · Chat Directo Oficial</span>
          <span style={{ fontSize: 11, background: 'rgba(255,215,0,0.2)', padding: '2px 8px', borderRadius: 8, color: '#FFD700' }}>
            {otherUser?.role === 'professional' || otherUser?.category ? 'Profesional' : 'Cliente'}
          </span>
        </div>
      )}

      {/* Franja de seguridad anti-teléfonos cuando el contrato está activo */}
      {!bypassContractLock && canCommunicate && (
        <div style={{
          background: '#FFFBEB',
          borderBottom: '1px solid #FDE68A',
          padding: '7px 14px',
          fontSize: 11.5,
          color: '#92400E',
          fontWeight: 700,
          textAlign: 'center',
          flexShrink: 0,
        }}>
          🛡️ {lang === 'es'
            ? 'Comunicación segura activa durante el trabajo. No se permite escribir números de teléfono.'
            : 'Secure in-app communication active during the job. Phone numbers are not allowed.'}
        </div>
      )}

      {/* ── Mensajes ── */}
      <div className="chat-messages" onClick={() => setSelectedMsgId(null)}>
        {loadingMessages ? (
          <ChatSkeleton />
        ) : (
          <>
            {messages.length === 0 && (
              <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                <p style={{ fontSize: 48, margin: '0 0 12px' }}>👋</p>
                <p style={{ fontSize: 16, color: '#64748B', margin: 0, fontWeight: 600 }}>
                  {lang === 'es'
                    ? `Comunicación segura con ${otherUser?.name || 'el profesional'}`
                    : `Secure communication with ${otherUser?.name || 'professional'}`}
                </p>
              </div>
            )}

            {messages.map((msg, i) => {
              const isMe = msg.senderId === me?.uid
              const isSelected = selectedMsgId === msg.id

              if (msg.type === 'call_log') {
                return (
                  <div key={msg.id} style={{ display: 'flex', justifyContent: 'center', margin: '4px 0' }}>
                    <div style={{
                      background: '#FFFFFF',
                      color: '#475569',
                      padding: '7px 14px',
                      borderRadius: 999,
                      fontSize: 12.5,
                      fontWeight: 700,
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                    }}>
                      {msg.text} · <span style={{ opacity: 0.65 }}>{formatTime(msg.createdAt)}</span>
                    </div>
                  </div>
                )
              }

              return (
                <div key={msg.id} style={{ display: 'flex', flexDirection: 'column' }}>
                  <div
                    className={`msg-bubble-wrap ${isMe ? 'me' : 'pro'}`}
                    style={{ animation: `fadeSlideUp .25s ease ${Math.min(i, 8) * 0.03}s both` }}
                  >
                    {!isMe && (
                      <Avatar
                        name={otherUser?.name || '?'}
                        photoURL={otherUser?.photoURL}
                        color={otherUser?.color || '#F26000'}
                        size={28}
                        isOfficial={otherUser?.isOfficial}
                      />
                    )}

                    <div
                      className={`msg-bubble ${isMe ? 'bubble-me' : 'bubble-pro'} ${isSelected ? 'bubble-selected' : ''}`}
                      onClick={(e) => { e.stopPropagation(); setSelectedMsgId(isSelected ? null : msg.id) }}
                      style={{
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                        transform: isSelected ? 'scale(0.98)' : 'scale(1)',
                        background: (!isMe && otherUser?.isOfficial) ? 'linear-gradient(135deg, #1A1A2E, #2A2A4A)' : undefined,
                        color: (!isMe && otherUser?.isOfficial) ? '#FFFFFF' : undefined,
                        border: (!isMe && otherUser?.isOfficial) ? '1px solid rgba(255,215,0,0.5)' : undefined,
                      }}
                    >
                      {msg.type === 'audio' && msg.audioUrl ? (
                        <AudioMessageBubble audioUrl={msg.audioUrl} duration={msg.audioDuration} isMe={isMe} lang={lang} />
                      ) : (
                        <p className="msg-text">{msg.text}</p>
                      )}
                      <div className="msg-meta">
                        <span className="msg-time">{formatTime(msg.createdAt)}</span>
                        {isMe && (
                          <span className="msg-status">
                            {msg.status === 'read' ? '✓✓' : msg.status === 'delivered' ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isSelected && msg.type !== 'audio' && (
                    <div className={`msg-actions-menu ${isMe ? 'actions-right' : 'actions-left'}`}>
                      <button onClick={(e) => { e.stopPropagation(); handleCopyMessage(msg.text) }}>📄 Copiar</button>
                      {isMe && canCommunicate && (
                        <button onClick={(e) => { e.stopPropagation(); handleDeleteMessage(msg.id) }} className="delete-text">🗑️ Borrar</button>
                      )}
                    </div>
                  )}
                  {isSelected && msg.type === 'audio' && isMe && canCommunicate && (
                    <div className="msg-actions-menu actions-right">
                      <button onClick={(e) => { e.stopPropagation(); handleDeleteMessage(msg.id) }} className="delete-text">🗑️ Borrar audio</button>
                    </div>
                  )}
                </div>
              )
            })}

            {isTyping && canCommunicate && (
              <div className="msg-bubble-wrap pro">
                <Avatar name={otherUser?.name || '?'} photoURL={otherUser?.photoURL} color={otherUser?.color || '#F26000'} size={28} />
                <div className="msg-bubble bubble-pro typing-bubble" style={{ marginLeft: 6 }}>
                  <LoadingDots />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} style={{ height: 1 }} />
          </>
        )}
      </div>

      {/* ── Respuestas rápidas ── */}
      {showQuick && canCommunicate && (
        <div className="quick-replies-wrap">
          {quickReplies.map((qr, i) => (
            <button key={i} className="quick-reply-chip" onClick={() => sendMessage(qr)}>{qr}</button>
          ))}
        </div>
      )}

      {/* ── Alerta de bloqueo de teléfono ── */}
      {guardWarning && (
        <div style={{
          margin: '0 14px 8px',
          padding: '10px 14px',
          borderRadius: 14,
          background: '#FEF2F2',
          border: '1.5px solid #FCA5A5',
          color: '#B91C1C',
          fontSize: 12.5,
          fontWeight: 700,
          lineHeight: 1.4,
          flexShrink: 0,
        }}>
          {guardWarning}
        </div>
      )}

      {/* ── Input o Panel Bloqueado (Contrato Finalizado / Pendiente / Usuario Bloqueado) ── */}
      {chatBlocked ? (
        <div style={{ padding: '16px 16px 94px', textAlign: 'center', background: '#FEE2E2', color: '#B91C1C', fontWeight: 'bold' }}>
          {blockedBy === me?.uid ? 'Has bloqueado a este usuario.' : 'Esta conversación está bloqueada.'}
        </div>
      ) : !canCommunicate ? (
        <div style={{
          padding: '16px 18px 94px',
          background: '#FFFFFF',
          borderTop: '1px solid #E2E8F0',
          textAlign: 'center',
          flexShrink: 0,
        }}>
          <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 900, color: '#991B1B' }}>
            {contractState.loading
              ? (lang === 'es' ? '⏳ Verificando estado del contrato...' : '⏳ Verifying contract...')
              : contractState.hasPendingOrder
                ? (lang === 'es' ? '⏳ Pedido pendiente de aceptación' : '⏳ Order pending acceptance')
                : (lang === 'es' ? '🔒 Trabajo finalizado (¡Listo Patrón!) · Deshabilitado' : '🔒 Job finished · Communication disabled')}
          </p>
          <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#64748B', lineHeight: 1.45 }}>
            {contractState.hasPendingOrder
              ? (lang === 'es'
                ? 'El chat, notas de voz, llamadas y videollamadas se activarán automáticamente cuando el pedido sea aceptado.'
                : 'Chat, voice notes, calls and video calls will unlock automatically once accepted.')
              : (lang === 'es'
                ? 'Las opciones de mensajes, audios, llamadas y videollamadas han sido deshabilitadas al finalizar el trabajo hasta un próximo contrato.'
                : 'Messages, audio notes, voice calls and video calls are disabled now that the job has finished, until a new contract.')}
          </p>
          {!contractState.loading && !contractState.hasPendingOrder && userRole !== 'pro' && otherUser && !otherUser.isOfficial && (
            <button
              type="button"
              onClick={() => navigate('booking', { ...otherUser, id: otherUser.uid })}
              style={{
                width: '100%',
                maxWidth: 320,
                padding: '12px 18px',
                borderRadius: 14,
                border: 'none',
                background: 'linear-gradient(135deg, #F26000, #EA580C)',
                color: '#fff',
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(242,96,0,0.3)',
              }}
            >
              📅 {lang === 'es' ? 'Contratar nuevamente' : 'Hire again'}
            </button>
          )}
        </div>
      ) : (
        <div className="chat-input-bar">
          {!isRecordingAudio && (
            <>
              <button
                className={`chat-emoji-btn ${showQuick ? 'active' : ''}`}
                onClick={() => setShowQuick(!showQuick)}
              >⚡</button>
              <div className="chat-input-wrap">
                <input
                  ref={inputRef}
                  type="text"
                  className="chat-input"
                  placeholder={lang === 'es' ? 'Mensaje (sin números de teléfono)...' : 'Message (no phone numbers)...'}
                  value={inputText}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  onFocus={() => setSelectedMsgId(null)}
                />
              </div>
            </>
          )}

          {inputText.trim() && !isRecordingAudio ? (
            <button
              className="chat-send-btn active"
              onClick={() => sendMessage(inputText)}
            >
              ➤
            </button>
          ) : (
            <VoiceRecorderControl
              chatId={activeChatId}
              uid={me?.uid}
              disabled={!canCommunicate}
              lang={lang}
              onRecordingStateChange={setIsRecordingAudio}
              onSendAudio={sendAudioMessage}
            />
          )}
        </div>
      )}

      {showReport && <ReportModal lang={lang} otherUser={otherUser} onClose={() => setShowReport(false)} onBlock={handleBlockUser} />}
      {renderRequireHireModal()}
    </div>
  )
}
