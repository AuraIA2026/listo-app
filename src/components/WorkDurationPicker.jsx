import React, { useState } from 'react'
import {
  WORK_DURATION_PRESETS,
  formatWorkDurationLabel,
  formatEstimatedFinishClock,
} from '../utils/workTimerUtils'

/**
 * Selector rápido de tiempo estimado (minutos, horas o días) para terminar un trabajo.
 * Se muestra al profesional al momento de cerrar el trato ("Trato hecho").
 */
export default function WorkDurationPicker({ valueMinutes = 60, onChange, lang = 'es' }) {
  const isEs = lang === 'es'
  const [customOpen, setCustomOpen] = useState(false)
  const [customAmount, setCustomAmount] = useState('2')
  const [customUnit, setCustomUnit] = useState('days') // 'minutes' | 'hours' | 'days'

  const applyCustom = (rawVal, unit) => {
    const n = Number(rawVal)
    if (!Number.isFinite(n) || n <= 0) return
    let mins = Math.round(n)
    if (unit === 'hours') mins = Math.round(n * 60)
    else if (unit === 'days') mins = Math.round(n * 1440)
    const clamped = Math.max(10, Math.min(30 * 1440, mins))
    if (onChange) onChange(clamped)
  }

  const label = formatWorkDurationLabel(valueMinutes, lang)
  const finishClock = formatEstimatedFinishClock(Date.now(), valueMinutes, lang)

  return (
    <div style={{
      background: '#FFF7ED',
      border: '1.5px solid #FDBA74',
      borderRadius: 16,
      padding: '14px 12px',
      margin: '12px 0 16px',
      textAlign: 'left',
    }}>
      <p style={{
        margin: '0 0 4px',
        fontSize: 13,
        fontWeight: 900,
        color: '#9A3412',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
      }}>
        <span>⏱️</span>
        <span>{isEs ? 'Tiempo o días estimados para terminar' : 'Estimated time or days to finish'}</span>
      </p>
      <p style={{ margin: '0 0 10px', fontSize: 11.5, color: '#7C2D12', lineHeight: 1.35 }}>
        {isEs
          ? 'Se mostrará al cliente y en tu perfil como conteo regresivo hasta quedar disponible:'
          : 'This will show to the client and on your profile as a live availability countdown:'}
      </p>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: 6,
        marginBottom: 8,
      }}>
        {WORK_DURATION_PRESETS.map((p) => {
          const active = !customOpen && Number(valueMinutes) === p.minutes
          return (
            <button
              key={p.minutes}
              type="button"
              onClick={() => {
                setCustomOpen(false)
                if (onChange) onChange(p.minutes)
              }}
              style={{
                padding: '8px 4px',
                borderRadius: 10,
                border: active ? '1.5px solid #F26000' : '1.5px solid #FED7AA',
                background: active ? 'linear-gradient(135deg, #F26000, #EA580C)' : '#FFFFFF',
                color: active ? '#FFFFFF' : '#7C2D12',
                fontSize: 11.5,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: active ? '0 3px 10px rgba(242,96,0,0.28)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              {isEs ? p.es : p.en}
            </button>
          )
        })}
      </div>

      {/* Opción de tiempo o días personalizados */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <button
          type="button"
          onClick={() => {
            const next = !customOpen
            setCustomOpen(next)
            if (next) applyCustom(customAmount, customUnit)
          }}
          style={{
            background: customOpen ? '#1E293B' : '#FFFFFF',
            color: customOpen ? '#FFFFFF' : '#9A3412',
            border: '1px solid #FDBA74',
            borderRadius: 10,
            padding: '6px 10px',
            fontSize: 11.5,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          ✏️ {isEs ? 'Otro tiempo / días' : 'Custom time / days'}
        </button>

        {customOpen && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
            <input
              type="number"
              min="1"
              max={customUnit === 'days' ? 30 : customUnit === 'hours' ? 72 : 720}
              step={customUnit === 'minutes' ? '5' : '1'}
              value={customAmount}
              onChange={(e) => {
                setCustomAmount(e.target.value)
                applyCustom(e.target.value, customUnit)
              }}
              style={{
                width: 64,
                padding: '6px 8px',
                borderRadius: 10,
                border: '1.5px solid #F26000',
                fontSize: 13,
                fontWeight: 800,
                textAlign: 'center',
                color: '#1E293B',
                background: '#FFFFFF',
              }}
            />
            <select
              value={customUnit}
              onChange={(e) => {
                const nextUnit = e.target.value
                setCustomUnit(nextUnit)
                applyCustom(customAmount, nextUnit)
              }}
              style={{
                padding: '6px 8px',
                borderRadius: 10,
                border: '1.5px solid #FDBA74',
                fontSize: 12,
                fontWeight: 800,
                color: '#1E293B',
                background: '#FFFFFF',
              }}
            >
              <option value="minutes">{isEs ? 'min' : 'min'}</option>
              <option value="hours">{isEs ? 'horas' : 'hours'}</option>
              <option value="days">{isEs ? 'días' : 'days'}</option>
            </select>
          </div>
        )}
      </div>

      {/* Resumen en vivo de finalización */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #FED7AA',
        borderRadius: 12,
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#1E293B' }}>
          🎯 {isEs ? 'Estimado:' : 'Estimated:'} <strong style={{ color: '#F26000' }}>{label}</strong>
        </span>
        {finishClock && (
          <span style={{ fontSize: 11.5, fontWeight: 700, color: '#059669' }}>
            🏁 {isEs ? `Termina aprox. ${finishClock}` : `Est. finish ~${finishClock}`}
          </span>
        )}
      </div>
    </div>
  )
}
