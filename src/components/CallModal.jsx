import React from 'react'
import { startInAppCall } from '../utils/callBus'
import { VideoCameraIcon, PhoneCallIcon } from './CallIcons'

// Modal de comunicación interna dentro de la app (NO expone números ni WhatsApp externo)
export default function CallModal({
  name,
  targetUid,
  targetPhoto = null,
  orderId = null,
  canCall = true,
  lang = 'es',
  onClose,
  zIndex = 1000000,
}) {
  const handleCall = (callType) => {
    if (!canCall || !targetUid) return
    onClose()
    startInAppCall({
      targetUid,
      targetName: name || 'Usuario',
      targetPhoto,
      callType,
      orderId,
    })
  }

  return (
    <>
      <style>{`@keyframes callModalIn{from{transform:translateX(-50%) translateY(30px);opacity:0}to{transform:translateX(-50%) translateY(0);opacity:1}}`}</style>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex }} />
      <div
        style={{
          position: 'fixed',
          bottom: 40,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'calc(100% - 48px)',
          maxWidth: 360,
          background: '#fff',
          borderRadius: 24,
          padding: '28px 24px 20px',
          zIndex: zIndex + 1,
          boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
          animation: 'callModalIn .3s cubic-bezier(.32,1.2,.5,1)',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #F26000, #FF8533)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontWeight: 800,
            fontSize: 24,
            margin: '0 auto 12px',
            boxShadow: '0 4px 16px rgba(242,96,0,0.3)',
            overflow: 'hidden',
          }}
        >
          {targetPhoto ? (
            <img src={targetPhoto} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            (name || '?').substring(0, 2).toUpperCase()
          )}
        </div>
        <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 900, color: '#1A1A2E' }}>{name}</h3>
        <p style={{ margin: '0 0 20px', fontSize: 12.5, color: '#64748B' }}>
          {lang === 'es'
            ? '🔒 Comunicación privada dentro de Listo Patrón'
            : '🔒 Private in-app communication'}
        </p>

        {canCall && targetUid ? (
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <button
              type="button"
              onClick={() => handleCall('audio')}
              style={{
                flex: 1,
                padding: '14px 8px',
                borderRadius: 16,
                border: 'none',
                background: 'linear-gradient(135deg, #10B981, #059669)',
                color: '#fff',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                fontWeight: 800,
                fontSize: 13,
                cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(16,185,129,0.3)',
              }}
            >
              <PhoneCallIcon size={26} color="#FFFFFF" />
              {lang === 'es' ? 'Llamada de voz' : 'Voice call'}
            </button>
            <button
              type="button"
              onClick={() => handleCall('video')}
              style={{
                flex: 1,
                padding: '14px 8px',
                borderRadius: 16,
                border: 'none',
                background: 'linear-gradient(135deg, #F26000, #EA580C)',
                color: '#fff',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                fontWeight: 800,
                fontSize: 13,
                cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(242,96,0,0.3)',
              }}
            >
              <VideoCameraIcon size={28} color="#FFFFFF" />
              {lang === 'es' ? 'Videollamada' : 'Video call'}
            </button>
          </div>
        ) : (
          <div style={{ padding: 14, background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 14, marginBottom: 16 }}>
            <p style={{ margin: 0, fontSize: 13, color: '#B91C1C', fontWeight: 700, lineHeight: 1.4 }}>
              {lang === 'es'
                ? '🔒 Las llamadas solo están disponibles mientras exista un contrato activo aceptado.'
                : '🔒 Calls are only available while an accepted contract is active.'}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          style={{
            width: '100%',
            padding: 14,
            borderRadius: 14,
            background: '#F5F5F5',
            border: 'none',
            color: '#666',
            fontWeight: 700,
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          {lang === 'es' ? 'Cancelar' : 'Cancel'}
        </button>
      </div>
    </>
  )
}
