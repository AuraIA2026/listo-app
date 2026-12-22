import React, { useState, useEffect, useRef } from 'react'
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { storage } from '../firebase'

const MAX_AUDIO_SECONDS = 120
const MAX_INLINE_FALLBACK_BYTES = 450 * 1024 // 450 KB fallback seguro si Storage rules aún no están desplegadas

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined') return ''
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ]
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime
    } catch (_) {}
  }
  return ''
}

function extFromMime(mime) {
  if (!mime) return 'webm'
  if (mime.includes('mp4')) return 'm4a'
  if (mime.includes('ogg')) return 'ogg'
  return 'webm'
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export function formatAudioDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

/**
 * Burbuja reproductora de Nota de Voz (estilo WhatsApp)
 */
export function AudioMessageBubble({ audioUrl, duration = 0, isMe = false, lang = 'es' }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [totalDuration, setTotalDuration] = useState(Number(duration) || 0)
  const [speed, setSpeed] = useState(1)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    const el = audioRef.current
    if (!el) return

    const onLoaded = () => {
      if (isFinite(el.duration) && el.duration > 0) {
        setTotalDuration(el.duration)
      }
    }
    const onTime = () => setCurrentTime(el.currentTime || 0)
    const onEnded = () => {
      setPlaying(false)
      setCurrentTime(0)
    }
    const onErr = () => {
      setPlaying(false)
      setLoadError(true)
    }

    el.addEventListener('loadedmetadata', onLoaded)
    el.addEventListener('durationchange', onLoaded)
    el.addEventListener('timeupdate', onTime)
    el.addEventListener('ended', onEnded)
    el.addEventListener('error', onErr)

    return () => {
      el.removeEventListener('loadedmetadata', onLoaded)
      el.removeEventListener('durationchange', onLoaded)
      el.removeEventListener('timeupdate', onTime)
      el.removeEventListener('ended', onEnded)
      el.removeEventListener('error', onErr)
    }
  }, [audioUrl])

  const togglePlay = (e) => {
    e.stopPropagation()
    const el = audioRef.current
    if (!el || loadError) return
    if (playing) {
      el.pause()
      setPlaying(false)
    } else {
      el.playbackRate = speed
      el.play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false))
    }
  }

  const cycleSpeed = (e) => {
    e.stopPropagation()
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1
    setSpeed(next)
    if (audioRef.current) audioRef.current.playbackRate = next
  }

  const handleSeek = (e) => {
    e.stopPropagation()
    const el = audioRef.current
    if (!el || !totalDuration) return
    const rect = e.currentTarget.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    el.currentTime = pct * totalDuration
    setCurrentTime(el.currentTime)
  }

  const pct = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0
  const bars = [35, 65, 90, 50, 80, 45, 95, 60, 75, 40, 85, 55, 70, 45, 88, 62, 50, 72]

  if (loadError) {
    return (
      <div style={{ fontSize: 12, opacity: 0.85, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span>🎤</span>
        <span>{lang === 'es' ? 'Audio no disponible' : 'Audio unavailable'}</span>
      </div>
    )
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 210,
        maxWidth: 260,
        padding: '2px 0',
      }}
    >
      <audio ref={audioRef} src={audioUrl} preload="metadata" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
        style={{
          width: 38,
          height: 38,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 15,
          background: isMe ? 'rgba(255,255,255,0.24)' : '#FFF3EC',
          color: isMe ? '#fff' : '#F26000',
          boxShadow: isMe ? 'none' : '0 2px 6px rgba(242,96,0,0.18)',
        }}
      >
        {playing ? '⏸' : '▶'}
      </button>

      <div style={{ flex: 1, minWidth: 0 }}>
        {/* Barras de onda interactivas */}
        <div
          onClick={handleSeek}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2.5,
            height: 24,
            cursor: 'pointer',
          }}
        >
          {bars.map((h, idx) => {
            const barPct = ((idx + 1) / bars.length) * 100
            const filled = barPct <= pct
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  height: `${h}%`,
                  minHeight: 4,
                  borderRadius: 4,
                  transition: 'background 0.15s',
                  background: isMe
                    ? filled ? '#FFFFFF' : 'rgba(255,255,255,0.38)'
                    : filled ? '#F26000' : '#CBD5E1',
                }}
              />
            )
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 3,
            fontSize: 10.5,
            fontWeight: 700,
            color: isMe ? 'rgba(255,255,255,0.85)' : '#64748B',
          }}
        >
          <span>{playing ? formatAudioDuration(currentTime) : formatAudioDuration(totalDuration)}</span>
          <button
            type="button"
            onClick={cycleSpeed}
            style={{
              background: isMe ? 'rgba(255,255,255,0.2)' : '#F1F5F9',
              color: isMe ? '#fff' : '#334155',
              border: 'none',
              borderRadius: 8,
              padding: '1px 6px',
              fontSize: 10,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Grabador de Notas de Voz para usar en ChatPage y FloatingChat.
 * Renderiza el botón de micrófono o, mientras graba, la barra de grabación inline.
 */
export function VoiceRecorderControl({
  chatId,
  uid,
  disabled = false,
  lang = 'es',
  onSendAudio,
  onRecordingStateChange,
  compact = false,
}) {
  const [recording, setRecording] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [errorMsg, setErrorMsg] = useState(null)

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const cancelledRef = useRef(false)
  const secondsRef = useRef(0)

  const cleanupStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      cancelledRef.current = true
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop()
        }
      } catch (_) {}
      cleanupStream()
    }
  }, [])

  // Si el chat se bloquea (ej: trabajo finalizado mientras graba), cancelar inmediatamente
  useEffect(() => {
    if (disabled && recording) {
      cancelRecording()
    }
  }, [disabled]) // eslint-disable-line

  const startRecording = async () => {
    if (disabled || uploading || recording) return
    setErrorMsg(null)

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg(
        lang === 'es'
          ? 'Tu dispositivo o navegador no soporta grabación de audio.'
          : 'Your device or browser does not support audio recording.'
      )
      setTimeout(() => setErrorMsg(null), 4000)
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      cancelledRef.current = false
      secondsRef.current = 0
      setSeconds(0)

      const mimeType = pickSupportedAudioMime()
      const options = mimeType ? { mimeType, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 }
      let recorder
      try {
        recorder = new MediaRecorder(stream, options)
      } catch (_) {
        recorder = new MediaRecorder(stream)
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }

      recorder.onstop = async () => {
        const wasCancelled = cancelledRef.current
        const finalDuration = Math.max(1, secondsRef.current)
        const finalMime = recorder.mimeType || mimeType || 'audio/webm'
        cleanupStream()
        setRecording(false)
        if (onRecordingStateChange) onRecordingStateChange(false)

        if (wasCancelled || chunksRef.current.length === 0) {
          chunksRef.current = []
          return
        }

        const blob = new Blob(chunksRef.current, { type: finalMime })
        chunksRef.current = []
        if (blob.size < 200) return

        setUploading(true)
        try {
          let audioUrl = null
          try {
            const baseMime = (finalMime || 'audio/webm').split(';')[0].trim()
            const ext = extFromMime(baseMime)
            const fileName = `voice_${Date.now()}_${uid || 'u'}.${ext}`
            const storageRef = ref(storage, `chat_audios/${chatId}/${fileName}`)
            await uploadBytes(storageRef, blob, { contentType: baseMime })
            audioUrl = await getDownloadURL(storageRef)
          } catch (storageErr) {
            console.warn('Fallback inline para nota de voz:', storageErr?.message || storageErr)
            if (blob.size <= MAX_INLINE_FALLBACK_BYTES) {
              audioUrl = await blobToDataUrl(blob)
            } else {
              throw storageErr
            }
          }

          if (audioUrl && onSendAudio) {
            await onSendAudio({
              audioUrl,
              duration: finalDuration,
              mimeType: finalMime,
            })
          }
        } catch (err) {
          console.error('Error subiendo nota de voz:', err)
          setErrorMsg(
            lang === 'es'
              ? 'No se pudo enviar el audio. Intenta con una nota más corta.'
              : 'Could not send voice note. Try a shorter recording.'
          )
          setTimeout(() => setErrorMsg(null), 4000)
        } finally {
          setUploading(false)
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start(250)
      setRecording(true)
      if (onRecordingStateChange) onRecordingStateChange(true)

      timerRef.current = setInterval(() => {
        secondsRef.current += 1
        setSeconds(secondsRef.current)
        if (secondsRef.current >= MAX_AUDIO_SECONDS) {
          stopAndSend()
        }
      }, 1000)
    } catch (err) {
      console.error('Permiso de micrófono denegado o error:', err)
      cleanupStream()
      setErrorMsg(
        lang === 'es'
          ? 'Permite el acceso al micrófono para enviar notas de voz.'
          : 'Please allow microphone access to send voice notes.'
      )
      setTimeout(() => setErrorMsg(null), 4000)
    }
  }

  const stopAndSend = () => {
    cancelledRef.current = false
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
  }

  const cancelRecording = () => {
    cancelledRef.current = true
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    } else {
      cleanupStream()
      setRecording(false)
      if (onRecordingStateChange) onRecordingStateChange(false)
    }
  }

  if (uploading) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 14px',
          borderRadius: 24,
          background: '#FFF3EC',
          color: '#F26000',
          fontSize: 13,
          fontWeight: 700,
          flex: 1,
        }}
      >
        <span>⏳</span>
        <span>{lang === 'es' ? 'Enviando audio...' : 'Sending audio...'}</span>
      </div>
    )
  }

  if (recording) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flex: 1,
          background: '#FEF2F2',
          border: '1.5px solid #FCA5A5',
          borderRadius: 26,
          padding: compact ? '6px 10px' : '7px 12px',
        }}
      >
        <style>{`
          @keyframes recPulseDot {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.35; transform: scale(0.8); }
          }
        `}</style>
        <button
          type="button"
          onClick={cancelRecording}
          title={lang === 'es' ? 'Cancelar audio' : 'Cancel recording'}
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: 'none',
            background: '#FEE2E2',
            color: '#DC2626',
            fontSize: 15,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          🗑️
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: '#EF4444',
              animation: 'recPulseDot 1s ease-in-out infinite',
              flexShrink: 0,
            }}
          />
          <span style={{ fontWeight: 800, fontSize: 14, color: '#991B1B', fontVariantNumeric: 'tabular-nums' }}>
            {formatAudioDuration(seconds)}
          </span>
          <span style={{ fontSize: 12, color: '#B91C1C', fontWeight: 600 }}>
            {lang === 'es' ? 'Grabando audio...' : 'Recording...'}
          </span>
        </div>

        <button
          type="button"
          onClick={stopAndSend}
          title={lang === 'es' ? 'Enviar audio' : 'Send voice note'}
          style={{
            width: 38,
            height: 38,
            borderRadius: '50%',
            border: 'none',
            background: 'linear-gradient(135deg, #F26000, #EA580C)',
            color: '#fff',
            fontSize: 17,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(242,96,0,0.35)',
            flexShrink: 0,
          }}
        >
          ➤
        </button>
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      {errorMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: 100,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#1E293B',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: 14,
            fontSize: 12.5,
            fontWeight: 700,
            zIndex: 1000002,
            maxWidth: '90vw',
            textAlign: 'center',
            boxShadow: '0 10px 28px rgba(0,0,0,0.3)',
          }}
        >
          🎤 {errorMsg}
        </div>
      )}
      <button
        type="button"
        onClick={startRecording}
        disabled={disabled}
        title={lang === 'es' ? 'Enviar nota de voz' : 'Send voice note'}
        style={{
          width: compact ? 42 : 44,
          height: compact ? 42 : 44,
          borderRadius: '50%',
          border: 'none',
          background: disabled ? '#E2E8F0' : 'linear-gradient(135deg, #FF7A1A, #F26000)',
          color: '#fff',
          fontSize: 19,
          cursor: disabled ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: disabled ? 'none' : '0 4px 14px rgba(242,96,0,0.35)',
          flexShrink: 0,
          opacity: disabled ? 0.5 : 1,
          transition: 'transform 0.15s',
        }}
      >
        🎤
      </button>
    </div>
  )
}
