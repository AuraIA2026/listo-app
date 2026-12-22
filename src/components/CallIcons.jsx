import React from 'react'

// Iconos vectoriales limpios y profesionales estilo WhatsApp / FaceTime para llamadas y videollamadas

export function VideoCameraIcon({ size = 20, color = 'currentColor', strokeWidth = 2.1 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <rect x="2.5" y="6" width="13.5" height="12" rx="3" fill={color} fillOpacity="0.16" />
      <path d="M16 10.2l4.3-2.6A1.1 1.1 0 0 1 22 8.55v6.9a1.1 1.1 0 0 1-1.7.95L16 13.8" fill={color} fillOpacity="0.16" />
    </svg>
  )
}

export function VideoCameraOffIcon({ size = 22, color = 'currentColor', strokeWidth = 2.1 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M10.5 6H13a3 3 0 0 1 3 3v1.2l4.3-2.6A1.1 1.1 0 0 1 22 8.55v6.9a1.1 1.1 0 0 1-1.7.95L16 13.8" />
      <path d="M14.5 18H5.5a3 3 0 0 1-3-3V9a3 3 0 0 1 2.2-2.9" />
      <line x1="2.5" y1="2.5" x2="21.5" y2="21.5" />
    </svg>
  )
}

export function PhoneCallIcon({ size = 19, color = 'currentColor', strokeWidth = 2.1 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path
        d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.37 1.9.72 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.35 1.85.59 2.81.72A2 2 0 0 1 22 16.92z"
        fill={color}
        fillOpacity="0.16"
      />
    </svg>
  )
}

export function PhoneHangupIcon({ size = 24, color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M12 9c-2.6 0-5 .7-7.1 1.9-.6.3-.9 1-.9 1.7v2.1c0 .9.8 1.5 1.7 1.3l2.6-.6c.7-.2 1.2-.8 1.2-1.5v-1.2c1.6-.4 3.4-.4 5 0v1.2c0 .7.5 1.3 1.2 1.5l2.6.6c.9.2 1.7-.4 1.7-1.3v-2.1c0-.7-.3-1.4-.9-1.7C17 9.7 14.6 9 12 9z" />
    </svg>
  )
}

export function MicIcon({ size = 22, color = 'currentColor', strokeWidth = 2.1 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <rect x="9" y="2.5" width="6" height="11" rx="3" fill={color} fillOpacity="0.16" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" y1="18" x2="12" y2="21.5" />
      <line x1="8.5" y1="21.5" x2="15.5" y2="21.5" />
    </svg>
  )
}

export function MicOffIcon({ size = 22, color = 'currentColor', strokeWidth = 2.1 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <line x1="2.5" y1="2.5" x2="21.5" y2="21.5" />
      <path d="M9 9v1.5a3 3 0 0 0 5.12 2.12" />
      <path d="M15 9.34V5.5a3 3 0 0 0-5.94-.6" />
      <path d="M17 16.95A7 7 0 0 1 5 11v-1" />
      <path d="M19 10v1a6.9 6.9 0 0 1-.48 2.55" />
      <line x1="12" y1="18" x2="12" y2="21.5" />
      <line x1="8.5" y1="21.5" x2="15.5" y2="21.5" />
    </svg>
  )
}

export function FlipCameraIcon({ size = 22, color = 'currentColor', strokeWidth = 2.1 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M17 2.5l2.5 2.5L17 7.5" />
      <path d="M4.5 11V9a4 4 0 0 1 4-4h11" />
      <path d="M7 21.5L4.5 19 7 16.5" />
      <path d="M19.5 13v2a4 4 0 0 1-4 4h-11" />
    </svg>
  )
}
