import React, { useState, useEffect } from 'react'
import {
  getCountdownParts,
  formatTargetDateTime,
  formatCountdownCompact,
} from '../utils/workTimerUtils'

/**
 * Temporizador regresivo en tiempo real que aparece en el Perfil del Profesional
 * cuando está ocupado en un contrato activo:
 *   "🔴 Profesional ocupado"
 *   "Este profesional estará disponible en: [DD : HH : MM : SS]"
 */
export default function ProAvailabilityCountdown({ targetEndMs = null, workLabel = '', lang = 'es' }) {
  const isEs = lang === 'es'
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const hasTarget = typeof targetEndMs === 'number' && Number.isFinite(targetEndMs) && targetEndMs > 0
  const parts = hasTarget ? getCountdownParts(targetEndMs, nowMs) : null
  const finishText = hasTarget ? formatTargetDateTime(targetEndMs, lang) : ''
  const pad = (n) => String(n).padStart(2, '0')

  const tileStyle = {
    background: 'rgba(15, 23, 42, 0.55)',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: 12,
    padding: '8px 6px',
    minWidth: 58,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  }

  return (
    <div style={{
      margin: '12px 16px 0',
      borderRadius: 18,
      padding: '15px 16px',
      background: 'linear-gradient(135deg, #7F1D1D 0%, #B91C1C 55%, #DC2626 100%)',
      color: '#FFFFFF',
      boxShadow: '0 10px 26px rgba(185, 28, 28, 0.32)',
      border: '1.5px solid rgba(254, 202, 202, 0.35)',
    }}>
      <style>{`
        @keyframes proBusyBlink {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(0.8); }
        }
      `}</style>

      {/* Cabecera: Profesional ocupado */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <span style={{
            width: 9, height: 9, borderRadius: '50%',
            background: '#FEF08A',
            boxShadow: '0 0 10px #FEF08A',
            animation: 'proBusyBlink 1.1s ease-in-out infinite',
          }} />
          <span style={{ fontSize: 13, fontWeight: 900, letterSpacing: 0.5, textTransform: 'uppercase' }}>
            🔴 {isEs ? 'Profesional ocupado' : 'Professional busy'}
          </span>
        </div>
        {workLabel && (
          <span style={{
            fontSize: 10.5,
            fontWeight: 800,
            background: 'rgba(255,255,255,0.18)',
            border: '1px solid rgba(255,255,255,0.28)',
            padding: '3px 9px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
          }}>
            🛠️ {workLabel}
          </span>
        )}
      </div>

      {/* Etiqueta principal pedida */}
      <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 700, color: '#FEE2E2' }}>
        ⏱️ {isEs ? 'Este profesional estará disponible en:' : 'This professional will be available in:'}
      </p>

      {/* Conteo regresivo en vivo */}
      {hasTarget && parts && !parts.finished ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'center' }}>
            {parts.days > 0 && (
              <div style={tileStyle}>
                <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums', color: '#FEF08A', lineHeight: 1.1 }}>
                  {pad(parts.days)}
                </span>
                <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.8, opacity: 0.85, marginTop: 3 }}>
                  {isEs ? (parts.days === 1 ? 'DÍA' : 'DÍAS') : (parts.days === 1 ? 'DAY' : 'DAYS')}
                </span>
              </div>
            )}
            <div style={tileStyle}>
              <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums', color: '#FFFFFF', lineHeight: 1.1 }}>
                {pad(parts.hours)}
              </span>
              <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.8, opacity: 0.85, marginTop: 3 }}>
                {isEs ? 'HORAS' : 'HRS'}
              </span>
            </div>
            <div style={tileStyle}>
              <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums', color: '#FFFFFF', lineHeight: 1.1 }}>
                {pad(parts.minutes)}
              </span>
              <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.8, opacity: 0.85, marginTop: 3 }}>
                MIN
              </span>
            </div>
            <div style={tileStyle}>
              <span style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', fontVariantNumeric: 'tabular-nums', color: '#FEF08A', lineHeight: 1.1 }}>
                {pad(parts.seconds)}
              </span>
              <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.8, opacity: 0.85, marginTop: 3 }}>
                SEG
              </span>
            </div>
          </div>

          {finishText && (
            <p style={{ margin: '10px 0 0', fontSize: 11.5, fontWeight: 700, color: '#FECACA', textAlign: 'center' }}>
              🏁 {isEs ? `Disponible aprox.: ${finishText}` : `Available approx.: ${finishText}`}
            </p>
          )}
        </>
      ) : (
        <div style={{
          background: 'rgba(15, 23, 42, 0.45)',
          border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: 12,
          padding: '10px 12px',
          fontSize: 12.5,
          fontWeight: 800,
          color: '#FEF08A',
          textAlign: 'center',
        }}>
          ⏳ {hasTarget
            ? (isEs ? 'Por finalizar su trabajo actual en cualquier momento' : 'Finishing current job shortly')
            : (isEs ? 'En servicio activo actualmente · Próximamente disponible' : 'Currently on an active job · Available soon')}
        </div>
      )}
    </div>
  )
}

/**
 * Chip compacto de conteo regresivo para tarjetas de búsqueda.
 */
export function CompactBusyCountdown({ targetEndMs, lang = 'es' }) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!targetEndMs) return
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [targetEndMs])

  if (!targetEndMs) return null
  const label = formatCountdownCompact(targetEndMs, nowMs, lang)

  return (
    <div style={{
      marginTop: 6,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 5,
      background: '#FEF2F2',
      color: '#B91C1C',
      border: '1px solid #FECACA',
      borderRadius: 10,
      padding: '4px 9px',
      fontSize: 11,
      fontWeight: 800,
      fontVariantNumeric: 'tabular-nums',
    }}>
      <span>⏱️</span>
      <span>{lang === 'es' ? `Disponible en: ${label}` : `Available in: ${label}`}</span>
    </div>
  )
}
