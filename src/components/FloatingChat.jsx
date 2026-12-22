import React, { useState, useEffect, useRef } from 'react'
import {
  collection, query, onSnapshot, doc, updateDoc, deleteDoc,
  addDoc, serverTimestamp, orderBy, limitToLast, getDoc, setDoc
} from 'firebase/firestore'
import { auth, db } from '../firebase'
import ReportModal from './ReportModal'
import { playNotificationChime } from '../utils/notifications'
import { subscribeActiveContract } from '../utils/activeContractGuard'
import { validateChatMessage } from '../utils/chatGuard'
import { startInAppCall } from '../utils/callBus'
import { AudioMessageBubble, VoiceRecorderControl } from './VoiceNoteControls'
import { VideoCameraIcon, PhoneCallIcon } from './CallIcons'

const playChatMsgSound = () => {
  try {
    playNotificationChime('msg')
    const selectedSound = localStorage.getItem('listo_sound_notif') || 'notification_v3'
    const audio = new Audio(`/audio/${selectedSound}.mp3`)
    audio.volume = 0.5
    audio.loop = false
    audio.play().catch(() => {})
    setTimeout(() => { try { audio.pause(); audio.currentTime = 0 } catch (_) {} }, 1500)
  } catch (_) {}
}

const getChatId = (uid1, uid2) => (uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`)
const floatingMsgsCache = new Map()

export default function FloatingChat({
  otherUid,
  otherName,
  otherColor = '#F26000',
  otherPhoto = null,
  orderId = null,
  lang = 'es',
  onClose,
  zIndex = 1000000,
}) {
  const me = auth.currentUser
  const chatId = me && otherUid ? getChatId(me.uid, otherUid) : null
  const initials = (otherName || '?').substring(0, 2).toUpperCase()

  const [messages, setMessages] = useState(() => (chatId ? (floatingMsgsCache.get(chatId) || []) : []))
  const [inputText, setInputText] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [guardWarning, setGuardWarning] = useState(null)
  const [isRecordingAudio, setIsRecordingAudio] = useState(false)
  const [contractState, setContractState] = useState({
    hasActiveContract: false,
    activeOrder: null,
    hasPendingOrder: false,
    loading: true,
  })

  const messagesEndRef = useRef(null)
  const typingTimer = useRef(null)
  const seenMsgIds = useRef(new Set())
  const isFirstLoad = useRef(true)

  // Suscripción en tiempo real al contrato activo (se bloquea inmediatamente al presionar ¡Listo Patrón!)
  useEffect(() => {
    if (!me?.uid || !otherUid) return
    const unsub = subscribeActiveContract(me.uid, otherUid, (state) => {
      setContractState(state)
      if (!state.hasActiveContract) {
        setIsRecordingAudio(false)
      }
    })
    return () => unsub()
  }, [me?.uid, otherUid])

  const canCommunicate = Boolean(contractState.hasActiveContract)
  const activeOrderId = contractState.activeOrder?.id || orderId

  // Crear chat solo si existe contrato activo (guardando otherUserCache para carga instantánea en Mensajes)
  useEffect(() => {
    if (!chatId || !me || !otherUid || !canCommunicate) return
    const cacheObj = {
      [me.uid]: {
        uid: me.uid,
        name: me.displayName || 'Usuario',
        photoURL: me.photoURL || null,
      },
      [otherUid]: {
        uid: otherUid,
        name: otherName || 'Usuario',
        photoURL: otherPhoto || null,
      },
    }
    getDoc(doc(db, 'chats', chatId))
      .then((snap) => {
        if (!snap.exists()) {
          setDoc(doc(db, 'chats', chatId), {
            members: [me.uid, otherUid],
            lastMsg: '',
            updatedAt: serverTimestamp(),
            unreadCount: { [me.uid]: 0, [otherUid]: 0 },
            typing: { [me.uid]: false, [otherUid]: false },
            otherUserCache: cacheObj,
            createdAt: serverTimestamp(),
          }).catch(() => {})
        } else if (!snap.data()?.otherUserCache?.[otherUid]) {
          updateDoc(doc(db, 'chats', chatId), {
            [`otherUserCache.${otherUid}`]: cacheObj[otherUid],
          }).catch(() => {})
        }
      })
      .catch(() => {})
  }, [chatId, canCommunicate]) // eslint-disable-line

  // Escuchar mensajes (últimos 80 para velocidad instantánea)
  useEffect(() => {
    if (!chatId) return
    const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'), limitToLast(80))
    const unsub = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }))

      if (isFirstLoad.current) {
        msgs.forEach(m => seenMsgIds.current.add(m.id))
        isFirstLoad.current = false
      } else {
        msgs.forEach((m) => {
          if (!seenMsgIds.current.has(m.id)) {
            seenMsgIds.current.add(m.id)
            if (m.senderId !== me?.uid) {
              playChatMsgSound()
            }
          }
        })
      }

      floatingMsgsCache.set(chatId, msgs)
      setMessages(msgs)
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40)
      updateDoc(doc(db, 'chats', chatId), { [`unreadCount.${me?.uid}`]: 0 }).catch(() => {})
    })
    return () => unsub()
  }, [chatId]) // eslint-disable-line

  // Typing del otro
  useEffect(() => {
    if (!chatId || !otherUid) return
    const unsub = onSnapshot(doc(db, 'chats', chatId), (snap) => {
      setIsTyping(snap.data()?.typing?.[otherUid] === true)
    })
    return () => unsub()
  }, [chatId, otherUid])

  const sendMessage = async () => {
    if (!canCommunicate || !inputText.trim() || !chatId || !me) return
    const text = inputText.trim()

    // Bloqueo estricto de números de teléfono / enlaces externos
    const check = validateChatMessage(text, lang)
    if (check.blocked) {
      setGuardWarning(check.reason)
      return
    }

    setGuardWarning(null)
    setInputText('')
    updateDoc(doc(db, 'chats', chatId), { [`typing.${me.uid}`]: false }).catch(() => {})
    await addDoc(collection(db, 'chats', chatId, 'messages'), {
      type: 'text',
      text,
      senderId: me.uid,
      createdAt: serverTimestamp(),
      status: 'sent',
    }).catch(() => {})
    await updateDoc(doc(db, 'chats', chatId), {
      lastMsg: text,
      updatedAt: serverTimestamp(),
    }).catch(() => {})
  }

  const sendAudioMessage = async ({ audioUrl, duration, mimeType }) => {
    if (!canCommunicate || !chatId || !me || !audioUrl) return
    const label = lang === 'es' ? '🎤 Nota de voz' : '🎤 Voice note'
    await addDoc(collection(db, 'chats', chatId, 'messages'), {
      type: 'audio',
      text: label,
      audioUrl,
      audioDuration: duration || 1,
      audioMime: mimeType || 'audio/webm',
      senderId: me.uid,
      createdAt: serverTimestamp(),
      status: 'sent',
    }).catch(() => {})
    await updateDoc(doc(db, 'chats', chatId), {
      lastMsg: label,
      updatedAt: serverTimestamp(),
    }).catch(() => {})
  }

  const handleDeleteMessage = async (msgId) => {
    if (!canCommunicate) return
    if (window.confirm(lang === 'es' ? '¿Borrar este mensaje?' : 'Delete this message?')) {
      await deleteDoc(doc(db, 'chats', chatId, 'messages', msgId)).catch(() => {})
    }
  }

  const handleInput = (e) => {
    if (!canCommunicate) return
    setInputText(e.target.value)
    if (guardWarning) setGuardWarning(null)
    if (!chatId || !me) return
    updateDoc(doc(db, 'chats', chatId), { [`typing.${me.uid}`]: true }).catch(() => {})
    clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(() => {
      updateDoc(doc(db, 'chats', chatId), { [`typing.${me.uid}`]: false }).catch(() => {})
    }, 2000)
  }

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const triggerCall = (callType) => {
    if (!canCommunicate || !otherUid) return
    startInAppCall({
      targetUid: otherUid,
      targetName: otherName,
      targetPhoto: otherPhoto,
      callType,
      orderId: activeOrderId,
    })
  }

  const fmtTime = (ts) => {
    if (!ts) return ''
    try {
      const d = ts.toDate ? ts.toDate() : new Date(ts)
      if (isNaN(d.getTime())) return ''
      return d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })
    } catch (_) {
      return ''
    }
  }

  return (
    <>
      <style>{`
        @keyframes chatSlideUp { from{transform:translateY(100%);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes typingDot { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-5px)} }
      `}</style>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.2)', zIndex }} />
      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: '100%',
          maxWidth: 480,
          height: '64vh',
          background: '#fff',
          borderRadius: '24px 24px 0 0',
          boxShadow: '0 -8px 40px rgba(0,0,0,0.25)',
          zIndex: zIndex + 1,
          display: 'flex',
          flexDirection: 'column',
          animation: 'chatSlideUp .35s cubic-bezier(.32,1.2,.5,1)',
        }}
      >
        <div style={{ width: 40, height: 4, background: '#ddd', borderRadius: 2, margin: '10px auto 0', flexShrink: 0 }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid #f0f0f0', flexShrink: 0 }}>
          {otherPhoto ? (
            <img src={otherPhoto} alt={otherName} style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
          ) : (
            <div style={{ width: 40, height: 40, borderRadius: '50%', background: otherColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 15, flexShrink: 0 }}>{initials}</div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontWeight: 800, fontSize: 15, color: '#1A1A2E', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{otherName}</p>
            <p style={{ margin: 0, fontSize: 11.5, fontWeight: 700, color: !canCommunicate ? '#DC2626' : isTyping ? '#F26000' : '#10B981' }}>
              {contractState.loading
                ? (lang === 'es' ? 'Verificando contrato...' : 'Checking contract...')
                : !canCommunicate
                  ? (contractState.hasPendingOrder
                    ? (lang === 'es' ? '⏳ Esperando aceptación' : '⏳ Waiting acceptance')
                    : (lang === 'es' ? '🔒 Trabajo finalizado' : '🔒 Job finished'))
                  : isTyping
                    ? (lang === 'es' ? '✍️ Escribiendo...' : '✍️ Typing...')
                    : (lang === 'es' ? '● Contrato activo' : '● Active contract')}
            </p>
          </div>

          {canCommunicate && (
            <>
              <button
                type="button"
                onClick={() => triggerCall('audio')}
                title={lang === 'es' ? 'Llamada de voz en la app' : 'In-app voice call'}
                style={{ width: 38, height: 38, borderRadius: '50%', background: '#ECFDF5', border: '1px solid #A7F3D0', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
              >
                <PhoneCallIcon size={18} color="#059669" />
              </button>
              <button
                type="button"
                onClick={() => triggerCall('video')}
                title={lang === 'es' ? 'Videollamada en la app' : 'In-app video call'}
                style={{ width: 38, height: 38, borderRadius: '50%', background: 'linear-gradient(135deg, #FFF3EC, #FFE4D1)', border: '1px solid rgba(242,96,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
              >
                <VideoCameraIcon size={19} color="#F26000" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowReport(true)}
            style={{ width: 36, height: 36, borderRadius: '50%', background: '#FEE2E2', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, cursor: 'pointer', flexShrink: 0 }}
            title="Reportar / Bloquear"
          >
            ⚠️
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{ width: 36, height: 36, borderRadius: '50%', background: '#f5f5f5', border: 'none', fontSize: 15, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            ✕
          </button>
        </div>

        {/* Aviso anti-teléfonos */}
        {canCommunicate && (
          <div style={{ background: '#FFFBEB', borderBottom: '1px solid #FDE68A', padding: '6px 14px', fontSize: 11.5, color: '#92400E', fontWeight: 700, textAlign: 'center', flexShrink: 0 }}>
            🛡️ {lang === 'es'
              ? 'Usa el chat, audios, llamada o videollamada aquí. No se permiten números de teléfono.'
              : 'Use in-app chat, voice notes, calls & video. Phone numbers are not allowed.'}
          </div>
        )}

        {/* Mensajes */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {messages.length === 0 && (
            <div style={{ textAlign: 'center', margin: 'auto', color: '#999', fontSize: 13 }}>
              <p style={{ fontSize: 32, margin: '0 0 8px' }}>👋</p>
              <p style={{ margin: 0 }}>
                {lang === 'es' ? `Inicia la conversación con ${otherName}` : `Start the conversation`}
              </p>
            </div>
          )}
          {messages.map((msg) => {
            const isMe = msg.senderId === me?.uid
            if (msg.type === 'call_log') {
              return (
                <div key={msg.id} style={{ display: 'flex', justifyContent: 'center', margin: '4px 0' }}>
                  <div style={{ background: '#F1F5F9', color: '#475569', padding: '6px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700, border: '1px solid #E2E8F0' }}>
                    {msg.text} · <span style={{ opacity: 0.7 }}>{fmtTime(msg.createdAt)}</span>
                  </div>
                </div>
              )
            }
            return (
              <div key={msg.id} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start', gap: 8 }}>
                {!isMe && (
                  <div style={{ width: 26, height: 26, borderRadius: '50%', background: otherColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 10, flexShrink: 0, marginTop: 2 }}>{initials}</div>
                )}
                <div
                  style={{
                    maxWidth: '78%',
                    padding: '9px 13px',
                    borderRadius: isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                    background: isMe ? 'linear-gradient(135deg, #FF7A1A, #F26000)' : '#F5F5F5',
                    color: isMe ? '#fff' : '#1A1A2E',
                    fontSize: 14,
                    lineHeight: 1.4,
                  }}
                >
                  {msg.type === 'audio' && msg.audioUrl ? (
                    <AudioMessageBubble audioUrl={msg.audioUrl} duration={msg.audioDuration} isMe={isMe} lang={lang} />
                  ) : (
                    <p style={{ margin: 0 }}>{msg.text}</p>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 4 }}>
                    {isMe && canCommunicate && (
                      <span
                        onClick={() => handleDeleteMessage(msg.id)}
                        style={{ cursor: 'pointer', fontSize: 13, opacity: 0.9, marginRight: 4 }}
                        title={lang === 'es' ? 'Borrar mensaje' : 'Delete message'}
                      >
                        🗑️
                      </span>
                    )}
                    <span style={{ fontSize: 10, opacity: 0.75 }}>{fmtTime(msg.createdAt)} {isMe && '✓✓'}</span>
                  </div>
                </div>
              </div>
            )
          })}
          {isTyping && canCommunicate && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ width: 26, height: 26, borderRadius: '50%', background: otherColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 700 }}>{initials}</div>
              <div style={{ background: '#F5F5F5', borderRadius: '18px 18px 18px 4px', padding: '10px 14px', display: 'flex', gap: 4 }}>
                {[0, 1, 2].map(i => (
                  <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: '#999', animation: `typingDot 1.2s ease ${i * 0.2}s infinite` }} />
                ))}
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Alerta de bloqueo de número telefónico */}
        {guardWarning && (
          <div style={{ margin: '0 14px 8px', padding: '10px 12px', borderRadius: 12, background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: 12, fontWeight: 700, lineHeight: 1.4, flexShrink: 0 }}>
            {guardWarning}
          </div>
        )}

        {/* Input o Banner de Contrato Cerrado */}
        {!canCommunicate ? (
          <div style={{ padding: '14px 16px 24px', borderTop: '1px solid #f0f0f0', background: '#FEF2F2', textAlign: 'center', flexShrink: 0 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: '#991B1B', lineHeight: 1.45 }}>
              {contractState.loading
                ? (lang === 'es' ? '⏳ Verificando estado del contrato...' : '⏳ Checking contract status...')
                : contractState.hasPendingOrder
                  ? (lang === 'es'
                    ? '⏳ El chat, audios, llamadas y videollamadas se activarán cuando el pedido sea aceptado.'
                    : '⏳ Chat, audio, voice & video calls will unlock once the order is accepted.')
                  : (lang === 'es'
                    ? '🔒 Trabajo finalizado (¡Listo Patrón!). Los mensajes, audios, llamadas y videollamadas han sido deshabilitados hasta un próximo contrato.'
                    : '🔒 Job finished. Messages, audio, voice & video calls are disabled until a new contract.')}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px 22px', borderTop: '1px solid #f0f0f0', flexShrink: 0 }}>
            {!isRecordingAudio && (
              <input
                type="text"
                value={inputText}
                onChange={handleInput}
                onKeyDown={handleKey}
                placeholder={lang === 'es' ? 'Escribe un mensaje...' : 'Type a message...'}
                style={{ flex: 1, padding: '11px 16px', borderRadius: 24, border: '1.5px solid #e0e0e0', fontSize: 14, outline: 'none', background: '#FAFAFA', color: '#1A1A2E' }}
              />
            )}
            {inputText.trim() && !isRecordingAudio ? (
              <button
                type="button"
                onClick={sendMessage}
                style={{ width: 42, height: 42, borderRadius: '50%', border: 'none', background: '#F26000', color: '#fff', fontSize: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
              >
                ➤
              </button>
            ) : (
              <VoiceRecorderControl
                chatId={chatId}
                uid={me?.uid}
                disabled={!canCommunicate}
                lang={lang}
                compact
                onRecordingStateChange={setIsRecordingAudio}
                onSendAudio={sendAudioMessage}
              />
            )}
          </div>
        )}
      </div>
      {showReport && <ReportModal lang={lang} otherUser={{ uid: otherUid, name: otherName }} onClose={() => setShowReport(false)} />}
    </>
  )
}
