import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  collection, doc, setDoc, updateDoc, addDoc, onSnapshot,
  query, where, serverTimestamp, getDoc, getDocs, getDocsFromServer
} from 'firebase/firestore'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { auth, db } from '../firebase'
import { checkActiveContract, subscribeActiveContract, subscribeOrderActive } from '../utils/activeContractGuard'
import {
  VideoCameraIcon,
  VideoCameraOffIcon,
  PhoneCallIcon,
  PhoneHangupIcon,
  MicIcon,
  MicOffIcon,
  FlipCameraIcon,
} from './CallIcons'

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 10,
}

const getChatId = (uid1, uid2) => (uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`)

// Restricciones de cámara con encuadre natural (4:3 gran angular sin recorte/zoom forzado)
const getNaturalVideoConstraints = (facing = 'user') => ({
  facingMode: facing,
  width: { ideal: 960, max: 1280 },
  height: { ideal: 720, max: 960 },
  frameRate: { ideal: 24, max: 30 },
})

// Reinicia el zoom físico/digital de la cámara al mínimo (1x gran angular) si el dispositivo lo soporta
async function resetCameraZoomToWide(stream) {
  try {
    const track = stream?.getVideoTracks?.()[0]
    if (!track || typeof track.getCapabilities !== 'function') return
    const caps = track.getCapabilities()
    if (caps?.zoom && typeof caps.zoom.min === 'number') {
      await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] })
    }
  } catch (_) {}
}

function formatCallTimer(sec) {
  const s = Math.max(0, Math.floor(sec || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

// Contexto de audio compartido y desbloqueado en el primer toque (indispensable en iOS WKWebView)
let sharedAudioCtx = null
function getUnlockedAudioContext() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {})
    }
    return sharedAudioCtx
  } catch (_) {
    return null
  }
}

// Generador ligero de tono de llamada (Web Audio API) sin depender de archivos externos
function createRingtonePlayer() {
  let timer = null
  let stopped = false

  const playBurst = () => {
    if (stopped) return
    try {
      const ctx = getUnlockedAudioContext()
      if (!ctx) return

      const now = ctx.currentTime
      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const gain = ctx.createGain()

      osc1.type = 'sine'
      osc2.type = 'sine'
      osc1.frequency.setValueAtTime(440, now)
      osc2.frequency.setValueAtTime(480, now)

      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.06)
      gain.gain.setValueAtTime(0.14, now + 0.85)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0)

      osc1.connect(gain)
      osc2.connect(gain)
      gain.connect(ctx.destination)

      osc1.start(now)
      osc2.start(now)
      osc1.stop(now + 1.05)
      osc2.stop(now + 1.05)

      try { if (navigator.vibrate) navigator.vibrate([350, 200, 350]) } catch (_) {}
    } catch (_) {}
  }

  return {
    start() {
      stopped = false
      playBurst()
      timer = setInterval(playBurst, 2200)
    },
    stop() {
      stopped = true
      if (timer) { clearInterval(timer); timer = null }
      try { if (navigator.vibrate) navigator.vibrate(0) } catch (_) {}
    },
  }
}

export default function InAppCallManager({ authUser = null, userData, lang = 'es' }) {
  const me = authUser || auth.currentUser
  const myUid = me?.uid || userData?.uid || null
  const [callState, setCallState] = useState(null)
  // callState shape:
  // {
  //   callId, role: 'caller' | 'callee', callType: 'audio' | 'video',
  //   status: 'ringing' | 'connecting' | 'connected',
  //   remoteUid, remoteName, remotePhoto, orderId, bypassContractCheck
  // }
  const [elapsed, setElapsed] = useState(0)
  const [muted, setMuted] = useState(false)
  const [camOff, setCamOff] = useState(false)
  const [facingMode, setFacingMode] = useState('user')
  const [videoFitMode, setVideoFitMode] = useState('contain') // 'contain' = encuadre completo natural (sin zoom)
  const [toast, setToast] = useState(null)

  const pcRef = useRef(null)
  const localStreamRef = useRef(null)
  const remoteStreamRef = useRef(null)
  const localVideoRef = useRef(null)
  const remoteVideoRef = useRef(null)
  const remoteAudioRef = useRef(null)

  const unsubCallDocRef = useRef(null)
  const unsubCandidatesRef = useRef(null)
  const unsubContractRef = useRef(null)
  const ringTimeoutRef = useRef(null)
  const disconnectTimerRef = useRef(null)
  const callTimerRef = useRef(null)
  const ringtoneRef = useRef(null)
  const pendingIceRef = useRef([])
  const activeCallRef = useRef(null)
  const elapsedRef = useRef(0)
  const handledIncomingIdsRef = useRef(new Set())
  const cleanupCallRef = useRef(null)
  const watchContractRef = useRef(null)
  const langRef = useRef(lang)
  langRef.current = lang

  // Desbloquear Web Audio API en el primer toque del usuario (para que el timbre suene en iPhone/iOS)
  useEffect(() => {
    const unlock = () => {
      getUnlockedAudioContext()
    }
    window.addEventListener('touchstart', unlock, { passive: true, once: true })
    window.addEventListener('pointerdown', unlock, { passive: true, once: true })
    window.addEventListener('click', unlock, { passive: true, once: true })
    return () => {
      window.removeEventListener('touchstart', unlock)
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('click', unlock)
    }
  }, [])

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(prev => (prev === msg ? null : prev)), 4200)
  }, [])

  const stopRingtone = useCallback(() => {
    if (ringtoneRef.current) {
      ringtoneRef.current.stop()
      ringtoneRef.current = null
    }
  }, [])

  const attachMediaElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current
      }
      localVideoRef.current.play?.().catch(() => {})
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current
      }
      remoteVideoRef.current.play?.().catch(() => {})
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      if (remoteAudioRef.current.srcObject !== remoteStreamRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current
      }
      remoteAudioRef.current.play?.().catch(() => {})
    }
  }, [])

  useEffect(() => {
    attachMediaElements()
  }, [callState?.status, callState?.callType, camOff, attachMediaElements])

  const logCallInChat = useCallback(async (info, finalStatus, durationSec) => {
    if (!me || !info?.remoteUid || info.role !== 'caller') return
    try {
      const chatId = getChatId(me.uid, info.remoteUid)
      const chatRef = doc(db, 'chats', chatId)
      const chatSnap = await getDoc(chatRef)
      if (!chatSnap.exists()) return

      const isVideo = info.callType === 'video'
      const icon = isVideo ? '📹' : '📞'
      const label = isVideo
        ? (lang === 'es' ? 'Videollamada' : 'Video call')
        : (lang === 'es' ? 'Llamada de voz' : 'Voice call')

      let text = `${icon} ${label}`
      if (finalStatus === 'completed' && durationSec > 0) {
        text = `${icon} ${label} · ${formatCallTimer(durationSec)}`
      } else if (finalStatus === 'missed') {
        text = `${icon} ${lang === 'es' ? `${label} sin respuesta` : `Missed ${label.toLowerCase()}`}`
      } else if (finalStatus === 'rejected') {
        text = `${icon} ${lang === 'es' ? `${label} rechazada` : `Declined ${label.toLowerCase()}`}`
      }

      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        type: 'call_log',
        callType: info.callType,
        callStatus: finalStatus,
        durationSec: durationSec || 0,
        text,
        senderId: me.uid,
        senderName: userData?.name || me.displayName || 'Usuario',
        createdAt: serverTimestamp(),
        status: 'sent',
      }).catch(() => {})

      await updateDoc(chatRef, {
        lastMsg: text,
        updatedAt: serverTimestamp(),
      }).catch(() => {})
    } catch (_) {}
  }, [me, userData?.name, lang])

  const cleanupCall = useCallback((notice = null) => {
    stopRingtone()
    if (ringTimeoutRef.current) { clearTimeout(ringTimeoutRef.current); ringTimeoutRef.current = null }
    if (disconnectTimerRef.current) { clearTimeout(disconnectTimerRef.current); disconnectTimerRef.current = null }
    if (callTimerRef.current) { clearInterval(callTimerRef.current); callTimerRef.current = null }
    if (unsubCallDocRef.current) { unsubCallDocRef.current(); unsubCallDocRef.current = null }
    if (unsubCandidatesRef.current) { unsubCandidatesRef.current(); unsubCandidatesRef.current = null }
    if (unsubContractRef.current) { unsubContractRef.current(); unsubContractRef.current = null }

    if (pcRef.current) {
      try { pcRef.current.close() } catch (_) {}
      pcRef.current = null
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop())
      localStreamRef.current = null
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach(t => t.stop())
      remoteStreamRef.current = null
    }
    pendingIceRef.current = []
    activeCallRef.current = null
    elapsedRef.current = 0
    setElapsed(0)
    setMuted(false)
    setCamOff(false)
    setFacingMode('user')
    setVideoFitMode('contain')
    setCallState(null)
    if (notice) showToast(notice)
  }, [stopRingtone, showToast])

  const endActiveCall = useCallback(async (reason = 'ended', notice = null) => {
    const info = activeCallRef.current
    const dur = elapsedRef.current
    if (!info) {
      cleanupCall(notice)
      return
    }
    const callId = info.callId
    activeCallRef.current = null

    try {
      await updateDoc(doc(db, 'calls', callId), {
        status: reason === 'missed' ? 'missed' : reason === 'rejected' ? 'rejected' : 'ended',
        endReason: reason,
        endedAt: serverTimestamp(),
      })
    } catch (_) {}

    const logStatus = reason === 'missed'
      ? 'missed'
      : reason === 'rejected'
        ? 'rejected'
        : dur > 0 ? 'completed' : 'missed'
    logCallInChat(info, logStatus, dur)
    cleanupCall(notice)
  }, [cleanupCall, logCallInChat])

  // Suscripción en vivo al contrato activo durante una llamada:
  // En cuanto el profesional presione "¡Listo Patrón!" (status = 'done' o chat cerrado),
  // la llamada o videollamada se corta automáticamente en ambos dispositivos.
  const watchContractDuringCall = useCallback((remoteUid, orderId = null, bypass = false) => {
    if (bypass || !myUid || !remoteUid) return
    if (unsubContractRef.current) { unsubContractRef.current(); unsubContractRef.current = null }

    const handleStatus = (res) => {
      if (res.loading) return
      // En iOS con caché vacía inicial, no colgar una llamada por snapshot local sin confirmar del servidor
      // salvo que ya conste explícitamente que el trabajo fue finalizado (closedByWorkDone).
      if (res.fromCache && !res.closedByWorkDone) return
      if (!res.hasActiveContract && activeCallRef.current) {
        endActiveCall(
          'work_done',
          lang === 'es'
            ? '🔒 Trabajo finalizado (¡Listo Patrón!): la llamada se desactivó hasta un próximo contrato.'
            : '🔒 Job finished: call ended until a new contract is active.'
        )
      }
    }

    const unsubs = []
    if (orderId) {
      unsubs.push(subscribeOrderActive(orderId, handleStatus))
    }
    unsubs.push(subscribeActiveContract(myUid, remoteUid, handleStatus))

    unsubContractRef.current = () => {
      unsubs.forEach(fn => { try { fn() } catch (_) {} })
    }
  }, [myUid, endActiveCall, lang])
  watchContractRef.current = watchContractDuringCall

  const drainPendingIce = async (pc) => {
    const list = [...pendingIceRef.current]
    pendingIceRef.current = []
    for (const cand of list) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand))
      } catch (_) {}
    }
  }

  const startCallTimer = () => {
    if (callTimerRef.current) clearInterval(callTimerRef.current)
    elapsedRef.current = 0
    setElapsed(0)
    callTimerRef.current = setInterval(() => {
      elapsedRef.current += 1
      setElapsed(elapsedRef.current)
    }, 1000)
  }

  // ── INICIAR LLAMADA SALIENTE ─────────────────────────────────────────────
  const initiateOutgoingCall = useCallback(async ({
    targetUid,
    targetName,
    targetPhoto,
    callType = 'audio',
    orderId = null,
    bypassContractCheck = false,
  }) => {
    if (!me) return
    if (activeCallRef.current) {
      showToast(lang === 'es' ? 'Ya tienes una llamada en curso.' : 'You already have an active call.')
      return
    }
    if (targetUid === me.uid) return

    // 1. Verificar contrato activo obligatorio
    let resolvedOrderId = orderId
    if (!bypassContractCheck) {
      try {
        const contract = await checkActiveContract(me.uid, targetUid)
        if (!contract.hasActiveContract) {
          showToast(
            lang === 'es'
              ? '🔒 Solo puedes llamar o hacer videollamada mientras exista un pedido aceptado y en curso.'
              : '🔒 Calls and video calls are only available while an accepted order is active.'
          )
          return
        }
        resolvedOrderId = contract.activeOrder?.id || orderId
      } catch (err) {
        console.error('Error verificando contrato para llamada:', err)
        showToast(lang === 'es' ? 'No se pudo verificar el contrato activo.' : 'Could not verify active contract.')
        return
      }
    }

    // 2. Pedir permisos de micrófono (y cámara si es videollamada)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast(lang === 'es' ? 'Tu dispositivo no soporta llamadas en la app.' : 'In-app calling is not supported on this device.')
      return
    }

    let localStream
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video' ? getNaturalVideoConstraints('user') : false,
      })
      if (callType === 'video') {
        resetCameraZoomToWide(localStream)
      }
    } catch (err) {
      console.error('Error accediendo a micrófono/cámara:', err)
      showToast(
        callType === 'video'
          ? (lang === 'es' ? 'Permite el acceso a la cámara y micrófono para la videollamada.' : 'Allow camera & mic access for video call.')
          : (lang === 'es' ? 'Permite el acceso al micrófono para realizar la llamada.' : 'Allow microphone access to place the call.')
      )
      return
    }

    try {
      const pc = new RTCPeerConnection(ICE_SERVERS)
      const remoteStream = new MediaStream()

      localStreamRef.current = localStream
      remoteStreamRef.current = remoteStream
      pcRef.current = pc
      pendingIceRef.current = []

      localStream.getTracks().forEach(track => pc.addTrack(track, localStream))

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach(track => {
            if (!remoteStream.getTracks().some(t => t.id === track.id)) remoteStream.addTrack(track)
          })
        } else if (event.track) {
          if (!remoteStream.getTracks().some(t => t.id === event.track.id)) remoteStream.addTrack(event.track)
        }
        attachMediaElements()
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          if (disconnectTimerRef.current) { clearTimeout(disconnectTimerRef.current); disconnectTimerRef.current = null }
        } else if (pc.connectionState === 'failed') {
          if (activeCallRef.current) {
            endActiveCall('ended', lang === 'es' ? 'La llamada se desconectó por red.' : 'Call disconnected.')
          }
        } else if (pc.connectionState === 'disconnected') {
          if (disconnectTimerRef.current) clearTimeout(disconnectTimerRef.current)
          disconnectTimerRef.current = setTimeout(() => {
            if (pcRef.current && (pcRef.current.connectionState === 'disconnected' || pcRef.current.connectionState === 'failed') && activeCallRef.current) {
              endActiveCall('ended', lang === 'es' ? 'La llamada se desconectó.' : 'Call disconnected.')
            }
          }, 9000)
        }
      }

      const callRef = doc(collection(db, 'calls'))
      const callId = callRef.id
      handledIncomingIdsRef.current.add(callId)

      const info = {
        callId,
        role: 'caller',
        callType,
        status: 'ringing',
        remoteUid: targetUid,
        remoteName: targetName || 'Profesional',
        remotePhoto: targetPhoto || null,
        orderId: resolvedOrderId,
        bypassContractCheck,
      }
      activeCallRef.current = info
      setCallState(info)
      attachMediaElements()

      // Bufferizar ICE candidates hasta que exista el documento calls/{callId} en Firestore
      const callerCandidatesCol = collection(db, 'calls', callId, 'callerCandidates')
      let callDocCreated = false
      const localIceQueue = []
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          const json = event.candidate.toJSON()
          if (callDocCreated) {
            addDoc(callerCandidatesCol, json).catch(() => {})
          } else {
            localIceQueue.push(json)
          }
        }
      }

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      await setDoc(callRef, {
        callerId: me.uid,
        callerName: userData?.name || me.displayName || 'Usuario',
        callerPhoto: userData?.photoURL || userData?.profilePic || null,
        calleeId: targetUid,
        calleeName: targetName || 'Profesional',
        calleePhoto: targetPhoto || null,
        type: callType,
        orderId: resolvedOrderId || null,
        isAdminCall: Boolean(bypassContractCheck),
        status: 'ringing',
        offer: { type: offer.type, sdp: offer.sdp },
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      })

      callDocCreated = true
      while (localIceQueue.length > 0) {
        const cand = localIceQueue.shift()
        addDoc(callerCandidatesCol, cand).catch(() => {})
      }

      // Vigilar si el trabajo finaliza durante la llamada
      watchContractDuringCall(targetUid, resolvedOrderId, bypassContractCheck)

      // Tono de espera suave
      ringtoneRef.current = createRingtonePlayer()
      ringtoneRef.current.start()

      // Timeout de 45s si nadie contesta
      ringTimeoutRef.current = setTimeout(() => {
        if (activeCallRef.current?.callId === callId && activeCallRef.current?.status === 'ringing') {
          endActiveCall(
            'missed',
            lang === 'es' ? `${targetName || 'El usuario'} no contestó la llamada.` : 'No answer.'
          )
        }
      }, 45000)

      // Escuchar respuesta del destinatario
      let answerApplied = false
      unsubCallDocRef.current = onSnapshot(callRef, async (snap) => {
        const d = snap.data()
        if (!d || !activeCallRef.current || activeCallRef.current.callId !== callId) return

        if (d.answer && !answerApplied && pcRef.current) {
          answerApplied = true
          stopRingtone()
          if (ringTimeoutRef.current) { clearTimeout(ringTimeoutRef.current); ringTimeoutRef.current = null }
          try {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(d.answer))
            await drainPendingIce(pcRef.current)
            activeCallRef.current = { ...activeCallRef.current, status: 'connected' }
            setCallState(prev => (prev ? { ...prev, status: 'connected' } : prev))
            startCallTimer()
          } catch (err) {
            console.error('Error aplicando answer WebRTC:', err)
          }
        }

        if (d.status === 'rejected') {
          logCallInChat(activeCallRef.current, 'rejected', 0)
          cleanupCall(lang === 'es' ? 'Llamada rechazada.' : 'Call declined.')
        } else if (d.status === 'ended') {
          const msg = d.endReason === 'work_done'
            ? (lang === 'es' ? '🔒 Trabajo finalizado: llamada cerrada.' : '🔒 Job done: call closed.')
            : (lang === 'es' ? 'Llamada finalizada.' : 'Call ended.')
          logCallInChat(activeCallRef.current, elapsedRef.current > 0 ? 'completed' : 'missed', elapsedRef.current)
          cleanupCall(msg)
        }
      })

      // Escuchar ICE candidates del destinatario
      unsubCandidatesRef.current = onSnapshot(collection(db, 'calls', callId, 'calleeCandidates'), (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type === 'added' && pcRef.current) {
            const data = change.doc.data()
            if (pcRef.current.remoteDescription) {
              pcRef.current.addIceCandidate(new RTCIceCandidate(data)).catch(() => {})
            } else {
              pendingIceRef.current.push(data)
            }
          }
        })
      })
    } catch (err) {
      console.error('Error iniciando llamada WebRTC:', err)
      cleanupCall(lang === 'es' ? 'No se pudo iniciar la llamada.' : 'Could not start call.')
    }
  }, [me, userData, lang, attachMediaElements, watchContractDuringCall, stopRingtone, cleanupCall, endActiveCall, logCallInChat, showToast])

  // ── ACEPTAR LLAMADA ENTRANTE ─────────────────────────────────────────────
  const acceptIncomingCall = async () => {
    const info = activeCallRef.current
    if (!info || info.role !== 'callee') return
    stopRingtone()
    // Desbloquear reproducción de audio/video dentro del gesto táctil en iOS WKWebView
    getUnlockedAudioContext()
    remoteAudioRef.current?.play?.().catch(() => {})
    remoteVideoRef.current?.play?.().catch(() => {})

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      endActiveCall('rejected', lang === 'es' ? 'Tu dispositivo no soporta llamadas en la app.' : 'Not supported.')
      return
    }

    let localStream
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: info.callType === 'video' ? getNaturalVideoConstraints('user') : false,
      })
      if (info.callType === 'video') {
        resetCameraZoomToWide(localStream)
      }
    } catch (err) {
      console.error('Permiso denegado al aceptar llamada:', err)
      endActiveCall(
        'rejected',
        lang === 'es' ? 'Se requiere permiso de micrófono/cámara para contestar.' : 'Mic/camera permission required.'
      )
      return
    }

    try {
      const pc = new RTCPeerConnection(ICE_SERVERS)
      const remoteStream = new MediaStream()
      localStreamRef.current = localStream
      remoteStreamRef.current = remoteStream
      pcRef.current = pc
      pendingIceRef.current = []

      activeCallRef.current = { ...info, status: 'connecting' }
      setCallState(prev => (prev ? { ...prev, status: 'connecting' } : prev))
      attachMediaElements()

      const callRef = doc(db, 'calls', info.callId)
      const snap = await getDoc(callRef)
      const callData = snap.data()
      if (!callData || !callData.offer || callData.status !== 'ringing') {
        cleanupCall(lang === 'es' ? 'La llamada ya finalizó.' : 'Call already ended.')
        return
      }

      localStream.getTracks().forEach(track => pc.addTrack(track, localStream))
      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach(track => {
            if (!remoteStream.getTracks().some(t => t.id === track.id)) remoteStream.addTrack(track)
          })
        } else if (event.track) {
          if (!remoteStream.getTracks().some(t => t.id === event.track.id)) remoteStream.addTrack(event.track)
        }
        attachMediaElements()
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          if (disconnectTimerRef.current) { clearTimeout(disconnectTimerRef.current); disconnectTimerRef.current = null }
        } else if (pc.connectionState === 'failed') {
          if (activeCallRef.current) {
            endActiveCall('ended', lang === 'es' ? 'La llamada se desconectó por red.' : 'Call disconnected.')
          }
        } else if (pc.connectionState === 'disconnected') {
          if (disconnectTimerRef.current) clearTimeout(disconnectTimerRef.current)
          disconnectTimerRef.current = setTimeout(() => {
            if (pcRef.current && (pcRef.current.connectionState === 'disconnected' || pcRef.current.connectionState === 'failed') && activeCallRef.current) {
              endActiveCall('ended', lang === 'es' ? 'La llamada se desconectó.' : 'Call disconnected.')
            }
          }, 9000)
        }
      }

      const calleeCandidatesCol = collection(db, 'calls', info.callId, 'calleeCandidates')
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          addDoc(calleeCandidatesCol, event.candidate.toJSON()).catch(() => {})
        }
      }

      await pc.setRemoteDescription(new RTCSessionDescription(callData.offer))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)

      await updateDoc(callRef, {
        status: 'connected',
        answer: { type: answer.type, sdp: answer.sdp },
        answeredAt: serverTimestamp(),
      })

      unsubCandidatesRef.current = onSnapshot(collection(db, 'calls', info.callId, 'callerCandidates'), (candSnap) => {
        candSnap.docChanges().forEach((change) => {
          if (change.type === 'added' && pcRef.current) {
            pcRef.current.addIceCandidate(new RTCIceCandidate(change.doc.data())).catch(() => {})
          }
        })
      })

      activeCallRef.current = { ...activeCallRef.current, status: 'connected' }
      setCallState(prev => (prev ? { ...prev, status: 'connected' } : prev))
      attachMediaElements()
      startCallTimer()
    } catch (err) {
      console.error('Error aceptando llamada:', err)
      endActiveCall('ended', lang === 'es' ? 'Error al conectar la llamada.' : 'Error connecting call.')
    }
  }

  // ── CONTROLES DURANTE LA LLAMADA ─────────────────────────────────────────
  const toggleMute = () => {
    const stream = localStreamRef.current
    if (!stream) return
    const nextMuted = !muted
    stream.getAudioTracks().forEach(t => { t.enabled = !nextMuted })
    setMuted(nextMuted)
  }

  const toggleCamera = () => {
    const stream = localStreamRef.current
    if (!stream) return
    const nextOff = !camOff
    stream.getVideoTracks().forEach(t => { t.enabled = !nextOff })
    setCamOff(nextOff)
  }

  const flipCamera = async () => {
    if (!pcRef.current || !localStreamRef.current) return
    const nextMode = facingMode === 'user' ? 'environment' : 'user'
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: getNaturalVideoConstraints(nextMode),
        audio: false,
      })
      resetCameraZoomToWide(newStream)
      const newVideoTrack = newStream.getVideoTracks()[0]
      if (!newVideoTrack) return

      const sender = pcRef.current.getSenders().find(s => s.track && s.track.kind === 'video')
      if (sender) await sender.replaceTrack(newVideoTrack)

      localStreamRef.current.getVideoTracks().forEach(t => {
        t.stop()
        localStreamRef.current.removeTrack(t)
      })
      localStreamRef.current.addTrack(newVideoTrack)
      setFacingMode(nextMode)
      attachMediaElements()
    } catch (err) {
      console.warn('No se pudo cambiar de cámara:', err)
    }
  }

  // ── LISTENER DE EVENTO GLOBAL PARA LLAMADAS SALIENTES ────────────────────
  useEffect(() => {
    const onStartCall = (ev) => {
      if (ev?.detail) initiateOutgoingCall(ev.detail)
    }
    window.addEventListener('listo-start-call', onStartCall)
    return () => window.removeEventListener('listo-start-call', onStartCall)
  }, [initiateOutgoingCall])

  // ── LISTENER GLOBAL DE LLAMADAS ENTRANTES EN FIRESTORE ───────────────────
  // Montado de forma estable por myUid (sin reiniciarse al cambiar userData)
  // y con recuperación automática al volver de segundo plano en iOS/Android.
  useEffect(() => {
    if (!myUid) return

    const processIncomingCallDoc = (callId, d, { isInitialOrPoll = false } = {}) => {
      if (!callId || !d || d.status !== 'ringing') return
      if (handledIncomingIdsRef.current.has(callId)) return

      // Para llamadas que llegan EN VIVO después de la carga inicial (!isInitialOrPoll),
      // NUNCA descartarlas por diferencia de reloj entre Android y iPhone.
      // Solo filtrar llamadas viejas abandonadas en carga inicial o sondeo al reabrir la app.
      if (isInitialOrPoll) {
        const serverMs = typeof d.createdAt?.toMillis === 'function'
          ? d.createdAt.toMillis()
          : (d.createdAt?.seconds ? d.createdAt.seconds * 1000 : null)
        const refMs = serverMs || d.createdAtMs || null
        if (refMs) {
          const ageMs = Date.now() - refMs
          // Ignorar solo si es claramente vieja (> 2 minutos) y no un reloj desfasado en negativo
          if (ageMs > 120000) return
        }
      }

      handledIncomingIdsRef.current.add(callId)
      if (activeCallRef.current) {
        // Ocupado
        updateDoc(doc(db, 'calls', callId), { status: 'rejected', endReason: 'busy' }).catch(() => {})
        return
      }

      const isAdminCall = Boolean(d.isAdminCall)
      const incomingInfo = {
        callId,
        role: 'callee',
        callType: d.type === 'video' ? 'video' : 'audio',
        status: 'ringing',
        remoteUid: d.callerId,
        remoteName: d.callerName || 'Usuario',
        remotePhoto: d.callerPhoto || null,
        orderId: d.orderId || null,
        bypassContractCheck: isAdminCall,
      }
      activeCallRef.current = incomingInfo
      setCallState(incomingInfo)

      // Tono de llamada entrante
      ringtoneRef.current = createRingtonePlayer()
      ringtoneRef.current.start()

      // Vigilar que el contrato siga activo (usando orderId exacto si viene en la llamada)
      watchContractRef.current?.(d.callerId, d.orderId || null, isAdminCall)

      // Escuchar si el llamante cancela antes de contestar
      if (unsubCallDocRef.current) {
        try { unsubCallDocRef.current() } catch (_) {}
      }
      unsubCallDocRef.current = onSnapshot(doc(db, 'calls', callId), (cSnap) => {
        const cd = cSnap.data()
        if (!cd || !activeCallRef.current || activeCallRef.current.callId !== callId) return
        if (['ended', 'missed', 'rejected'].includes(cd.status)) {
          const curLang = langRef.current
          const msg = cd.endReason === 'work_done'
            ? (curLang === 'es' ? '🔒 Trabajo finalizado: llamada cerrada.' : '🔒 Job done: call closed.')
            : cd.status === 'missed'
              ? (curLang === 'es' ? 'Llamada perdida.' : 'Missed call.')
              : (curLang === 'es' ? 'Llamada finalizada.' : 'Call ended.')
          cleanupCallRef.current?.(msg)
        }
      })
    }

    const q = query(
      collection(db, 'calls'),
      where('calleeId', '==', myUid),
      where('status', '==', 'ringing')
    )

    let isInitialSnap = true
    const unsub = onSnapshot(q, (snap) => {
      const fromInit = isInitialSnap
      // Solo marcar inicial completado cuando llegue el primer snapshot real del servidor (o el primero si no viene de caché)
      if (!snap.metadata?.fromCache) {
        isInitialSnap = false
      }
      snap.docChanges().forEach((change) => {
        if (change.type !== 'added' && change.type !== 'modified') return
        processIncomingCallDoc(change.doc.id, change.doc.data(), { isInitialOrPoll: fromInit })
      })
    }, (err) => {
      console.warn('Listener de llamadas:', err?.message || err)
    })

    // Consulta directa al servidor para recuperar llamadas al volver de segundo plano en iOS
    // o cuando el usuario toca una notificación push de llamada entrante.
    const checkPendingCallsFromServer = async (preferredCallId = null) => {
      if (activeCallRef.current) return
      try {
        if (preferredCallId) {
          const cSnap = await getDoc(doc(db, 'calls', preferredCallId))
          if (cSnap.exists()) {
            processIncomingCallDoc(cSnap.id, cSnap.data(), { isInitialOrPoll: false })
            return
          }
        }
        const snap = await getDocsFromServer(q).catch(() => getDocs(q))
        snap.forEach((docSnap) => {
          processIncomingCallDoc(docSnap.id, docSnap.data(), { isInitialOrPoll: true })
        })
      } catch (_) {}
    }

    // Revisar al iniciar (evita perder una llamada si la app se acaba de abrir en iOS)
    checkPendingCallsFromServer()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkPendingCallsFromServer()
    }
    const onFocus = () => checkPendingCallsFromServer()
    const onCheckEvent = (ev) => checkPendingCallsFromServer(ev?.detail?.callId || null)

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onFocus)
    window.addEventListener('listo-check-incoming-calls', onCheckEvent)

    let capAppListener = null
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) checkPendingCallsFromServer()
      }).then((handle) => {
        capAppListener = handle
      }).catch(() => {})
    }

    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('listo-check-incoming-calls', onCheckEvent)
      if (capAppListener) {
        try { capAppListener.remove() } catch (_) {}
      }
    }
  }, [myUid])

  // Limpieza solo al desmontar realmente el componente
  cleanupCallRef.current = cleanupCall
  useEffect(() => {
    return () => {
      if (cleanupCallRef.current) cleanupCallRef.current(null)
    }
  }, [])

  if (!callState && !toast) return null

  const initials = (callState?.remoteName || '?').substring(0, 2).toUpperCase()
  const isVideo = callState?.callType === 'video'
  const isIncomingRinging = callState?.role === 'callee' && callState?.status === 'ringing'

  return (
    <>
      {/* Toast flotante de estado de llamada / bloqueo por contrato */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 'max(calc(env(safe-area-inset-top, 0px) + 16px), 16px)',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.96)',
            color: '#fff',
            padding: '12px 18px',
            borderRadius: 16,
            border: '1.5px solid rgba(242,96,0,0.6)',
            boxShadow: '0 14px 36px rgba(0,0,0,0.4)',
            fontSize: 13.5,
            fontWeight: 700,
            zIndex: 2000005,
            maxWidth: '92vw',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}

      {/* Pantalla completa de llamada / videollamada */}
      {callState && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000000,
            background: 'linear-gradient(160deg, #0F172A 0%, #1E1B4B 55%, #1A1A2E 100%)',
            color: '#fff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            overflow: 'hidden',
          }}
        >
          <style>{`
            @keyframes callPulseRing {
              0% { transform: scale(0.95); opacity: 0.7; }
              70% { transform: scale(1.45); opacity: 0; }
              100% { transform: scale(1.45); opacity: 0; }
            }
          `}</style>

          {/* Audio remoto siempre montado para asegurar reproducción de voz */}
          <audio ref={remoteAudioRef} autoPlay playsInline webkit-playsinline="true" style={{ display: 'none' }} />

          {/* Video remoto con encuadre natural sin zoom (contain por defecto, con opción de ajustar) */}
          {isVideo && (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              webkit-playsinline="true"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: videoFitMode,
                objectPosition: 'center center',
                background: '#020617',
                opacity: callState.status === 'connected' ? 1 : 0.25,
                transition: 'opacity 0.3s',
              }}
            />
          )}

          {/* Video local PiP en videollamada (encuadre natural sin recorte excesivo) */}
          {isVideo && !isIncomingRinging && !camOff && (
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              webkit-playsinline="true"
              muted
              style={{
                position: 'absolute',
                top: 'max(calc(env(safe-area-inset-top, 0px) + 74px), 74px)',
                right: 16,
                width: 112,
                height: 148,
                borderRadius: 18,
                objectFit: 'contain',
                background: '#0F172A',
                border: '2px solid rgba(255,255,255,0.65)',
                boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
                zIndex: 5,
                transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
              }}
            />
          )}

          {/* Cabecera */}
          <div
            style={{
              position: 'relative',
              zIndex: 4,
              padding: 'max(calc(env(safe-area-inset-top, 0px) + 18px), 24px) 20px 14px',
              background: isVideo ? 'linear-gradient(180deg, rgba(0,0,0,0.72), transparent)' : 'transparent',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'rgba(242,96,0,0.22)',
                border: '1px solid rgba(242,96,0,0.55)',
                padding: '5px 12px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 800,
                color: '#FFD4B0',
                marginBottom: 8,
              }}
            >
              <span>🔒</span>
              <span>
                {isVideo
                  ? (lang === 'es' ? 'Videollamada Segura · Listo Patrón' : 'Secure Video Call · Listo Patrón')
                  : (lang === 'es' ? 'Llamada Segura · Listo Patrón' : 'Secure Voice Call · Listo Patrón')}
              </span>
            </div>

            {isVideo && callState.status === 'connected' && (
              <div>
                <h2 style={{ margin: '4px 0 2px', fontSize: 20, fontWeight: 900 }}>{callState.remoteName}</h2>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, justifyContent: 'center', marginTop: 2 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#34D399', fontVariantNumeric: 'tabular-nums' }}>
                    ● {formatCallTimer(elapsed)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setVideoFitMode(m => (m === 'contain' ? 'cover' : 'contain'))}
                    style={{
                      background: 'rgba(15, 23, 42, 0.65)',
                      color: '#E2E8F0',
                      border: '1px solid rgba(255,255,255,0.28)',
                      borderRadius: 999,
                      padding: '3px 10px',
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {videoFitMode === 'contain'
                      ? (lang === 'es' ? '↔ Llenar' : '↔ Fill')
                      : (lang === 'es' ? '🖼️ Normal' : '🖼️ Normal')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Centro: Avatar y estado (en llamadas de voz o mientras suena/conecta) */}
          {(!isVideo || callState.status !== 'connected') && (
            <div
              style={{
                position: 'relative',
                zIndex: 4,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 1,
                padding: '0 24px',
                textAlign: 'center',
              }}
            >
              <div style={{ position: 'relative', width: 124, height: 124, marginBottom: 22 }}>
                {callState.status !== 'connected' && (
                  <>
                    <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '3px solid #F26000', animation: 'callPulseRing 1.8s ease-out infinite' }} />
                    <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '3px solid #FF8533', animation: 'callPulseRing 1.8s ease-out 0.6s infinite' }} />
                  </>
                )}
                {callState.remotePhoto ? (
                  <img
                    src={callState.remotePhoto}
                    alt={callState.remoteName}
                    style={{
                      width: 124,
                      height: 124,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '4px solid #F26000',
                      boxShadow: '0 14px 40px rgba(242,96,0,0.4)',
                      position: 'relative',
                      zIndex: 2,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 124,
                      height: 124,
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #F26000, #FF8533)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 42,
                      fontWeight: 900,
                      border: '4px solid rgba(255,255,255,0.85)',
                      boxShadow: '0 14px 40px rgba(242,96,0,0.4)',
                      position: 'relative',
                      zIndex: 2,
                    }}
                  >
                    {initials}
                  </div>
                )}
              </div>

              <h2 style={{ margin: '0 0 8px', fontSize: 26, fontWeight: 900 }}>{callState.remoteName}</h2>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: callState.status === 'connected' ? '#34D399' : '#CBD5E1' }}>
                {isIncomingRinging
                  ? (isVideo
                    ? (lang === 'es' ? '📹 Videollamada entrante...' : '📹 Incoming video call...')
                    : (lang === 'es' ? '📞 Llamada de voz entrante...' : '📞 Incoming voice call...'))
                  : callState.status === 'ringing'
                    ? (lang === 'es' ? 'Llamando...' : 'Calling...')
                    : callState.status === 'connecting'
                      ? (lang === 'es' ? 'Conectando...' : 'Connecting...')
                      : formatCallTimer(elapsed)}
              </p>
              <p style={{ margin: '12px 0 0', fontSize: 12, color: 'rgba(255,255,255,0.55)', maxWidth: 280 }}>
                {lang === 'es'
                  ? 'Llamada privada dentro de la app sin compartir números personales.'
                  : 'Private in-app call without sharing personal phone numbers.'}
              </p>
            </div>
          )}

          {/* Controles inferiores */}
          <div
            style={{
              position: 'relative',
              zIndex: 5,
              padding: '22px 24px max(calc(env(safe-area-inset-bottom, 0px) + 34px), 36px)',
              background: isVideo ? 'linear-gradient(0deg, rgba(0,0,0,0.82), transparent)' : 'rgba(15,23,42,0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 20,
            }}
          >
            {isIncomingRinging ? (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => endActiveCall('rejected')}
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: '50%',
                      border: 'none',
                      background: '#EF4444',
                      color: '#fff',
                      fontSize: 28,
                      cursor: 'pointer',
                      boxShadow: '0 10px 26px rgba(239,68,68,0.45)',
                    }}
                  >
                    ✕
                  </button>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: '#FCA5A5' }}>
                    {lang === 'es' ? 'Rechazar' : 'Decline'}
                  </span>
                </div>

                <div style={{ width: 32 }} />

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={acceptIncomingCall}
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'linear-gradient(135deg, #10B981, #059669)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      boxShadow: '0 10px 26px rgba(16,185,129,0.5)',
                    }}
                  >
                    {isVideo ? <VideoCameraIcon size={30} color="#FFFFFF" /> : <PhoneCallIcon size={28} color="#FFFFFF" />}
                  </button>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: '#6EE7B7' }}>
                    {lang === 'es' ? 'Contestar' : 'Answer'}
                  </span>
                </div>
              </>
            ) : (
              <>
                {/* Silenciar micrófono */}
                <button
                  type="button"
                  onClick={toggleMute}
                  title={muted ? 'Activar micrófono' : 'Silenciar'}
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: muted ? '#FFFFFF' : 'rgba(255,255,255,0.16)',
                    color: muted ? '#0F172A' : '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    backdropFilter: 'blur(8px)',
                  }}
                >
                  {muted ? <MicOffIcon size={23} color="#0F172A" /> : <MicIcon size={23} color="#FFFFFF" />}
                </button>

                {/* Controles extra para videollamada */}
                {isVideo && (
                  <>
                    <button
                      type="button"
                      onClick={toggleCamera}
                      title={camOff ? 'Encender cámara' : 'Apagar cámara'}
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,0.18)',
                        background: camOff ? '#FFFFFF' : 'rgba(255,255,255,0.16)',
                        color: camOff ? '#0F172A' : '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        backdropFilter: 'blur(8px)',
                      }}
                    >
                      {camOff ? <VideoCameraOffIcon size={24} color="#0F172A" /> : <VideoCameraIcon size={24} color="#FFFFFF" />}
                    </button>

                    <button
                      type="button"
                      onClick={flipCamera}
                      title={lang === 'es' ? 'Cambiar cámara' : 'Flip camera'}
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,0.18)',
                        background: 'rgba(255,255,255,0.16)',
                        color: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        backdropFilter: 'blur(8px)',
                      }}
                    >
                      <FlipCameraIcon size={22} color="#FFFFFF" />
                    </button>
                  </>
                )}

                {/* Colgar */}
                <button
                  type="button"
                  onClick={() => endActiveCall('ended')}
                  title={lang === 'es' ? 'Colgar' : 'Hang up'}
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'linear-gradient(135deg, #EF4444, #DC2626)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 10px 26px rgba(239,68,68,0.45)',
                  }}
                >
                  <PhoneHangupIcon size={28} color="#FFFFFF" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
