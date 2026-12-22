// ── Guardián de Contratos Activos para Comunicación (Chat, Audio, Llamada, Videollamada) ──
// Regla de negocio:
// Cliente y profesional SOLO pueden comunicarse (escribir, enviar audios, llamar o hacer
// videollamada) cuando existe un pedido ACEPTADO y EN CURSO entre ambos.
// Mientras esté 'pending' (sin aceptar) o cuando pase a 'done' (Trabajo Finalizado) / 'cancelled',
// la comunicación se desactiva inmediatamente hasta que haya un nuevo contrato aceptado.

import { collection, query, where, getDocs, onSnapshot, doc } from 'firebase/firestore'
import { db } from '../firebase'

export const ACTIVE_SERVICE_STATUSES = [
  'accepted',
  'confirmado',
  'onway',
  'arrived',
  'trato',
  'working',
]

export const ACTIVE_DELIVERY_STATUSES = [
  'accepted',
  'confirmado',
  'cooking',
  'preparing',
  'ready',
  'onway',
  'en_camino',
  'dispatched',
]

export const CLOSED_ORDER_STATUSES = [
  'done',
  'completed',
  'completado',
  'delivered',
  'entregado',
  'cancelled',
  'canceled',
  'declined',
  'rejected',
]

export function isDeliveryOrderObj(order) {
  if (!order) return false
  return Boolean(
    order.type === 'delivery' ||
    order.type === 'pedidos_listo' ||
    order.fulfillmentType === 'pickup' ||
    order.source === 'pedidos_listo'
  )
}

/**
 * Determina si una orden específica habilita la comunicación activa entre cliente y profesional.
 */
export function isOrderActiveForCommunication(order) {
  if (!order) return false
  const status = String(order.status || '').toLowerCase().trim()
  if (!status || status === 'pending' || CLOSED_ORDER_STATUSES.includes(status)) {
    return false
  }
  if (isDeliveryOrderObj(order)) {
    return ACTIVE_DELIVERY_STATUSES.includes(status)
  }
  return ACTIVE_SERVICE_STATUSES.includes(status)
}

function getOrderTimestampMs(order) {
  if (!order) return 0
  if (order.updatedAt?.seconds) return order.updatedAt.seconds * 1000
  if (order.createdAt?.seconds) return order.createdAt.seconds * 1000
  if (typeof order.createdAt === 'number') return order.createdAt
  return 0
}

function summarizeOrders(ordersList) {
  const sorted = [...ordersList].sort((a, b) => getOrderTimestampMs(b) - getOrderTimestampMs(a))
  const activeOrder = sorted.find(isOrderActiveForCommunication) || null
  const latestOrder = sorted[0] || null
  const hasPendingOrder = !activeOrder && sorted.some(o => String(o.status || '').toLowerCase() === 'pending')
  const hadPreviousOrder = sorted.length > 0
  const lastStatus = latestOrder ? String(latestOrder.status || '').toLowerCase() : null

  return {
    hasActiveContract: Boolean(activeOrder),
    activeOrder,
    latestOrder,
    hasPendingOrder,
    hadPreviousOrder,
    lastStatus,
    loading: false,
  }
}

/**
 * Verificación puntual (una sola vez) de si dos usuarios tienen un contrato activo.
 */
export async function checkActiveContract(uid1, uid2) {
  if (!uid1 || !uid2 || uid1 === uid2) {
    return {
      hasActiveContract: false,
      activeOrder: null,
      latestOrder: null,
      hasPendingOrder: false,
      hadPreviousOrder: false,
      lastStatus: null,
      loading: false,
    }
  }

  const q1 = query(collection(db, 'orders'), where('clientId', '==', uid1), where('proId', '==', uid2))
  const q2 = query(collection(db, 'orders'), where('proId', '==', uid1), where('clientId', '==', uid2))
  const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)])

  const byId = new Map()
  snap1.forEach(d => byId.set(d.id, { id: d.id, ...d.data() }))
  snap2.forEach(d => byId.set(d.id, { id: d.id, ...d.data() }))

  return summarizeOrders(Array.from(byId.values()))
}

/**
 * Suscripción en tiempo real al estado del contrato entre dos usuarios.
 * En cuanto el profesional marca "Trabajo Finalizado" (status = 'done'), el callback
 * recibe inmediatamente { hasActiveContract: false }.
 */
export function subscribeActiveContract(uid1, uid2, callback) {
  if (!uid1 || !uid2 || uid1 === uid2) {
    callback({
      hasActiveContract: false,
      activeOrder: null,
      latestOrder: null,
      hasPendingOrder: false,
      hadPreviousOrder: false,
      lastStatus: null,
      loading: false,
    })
    return () => {}
  }

  let map1 = new Map()
  let map2 = new Map()
  let ready1 = false
  let ready2 = false

  const emit = () => {
    // Esperar a que AMBAS consultas (como cliente y como profesional) respondan antes de emitir
    if (!ready1 || !ready2) return
    const merged = new Map([...map1, ...map2])
    callback(summarizeOrders(Array.from(merged.values())))
  }

  const q1 = query(collection(db, 'orders'), where('clientId', '==', uid1), where('proId', '==', uid2))
  const q2 = query(collection(db, 'orders'), where('proId', '==', uid1), where('clientId', '==', uid2))

  const unsub1 = onSnapshot(
    q1,
    (snap) => {
      const next = new Map()
      snap.forEach(d => next.set(d.id, { id: d.id, ...d.data() }))
      map1 = next
      ready1 = true
      emit()
    },
    () => {
      ready1 = true
      emit()
    }
  )

  const unsub2 = onSnapshot(
    q2,
    (snap) => {
      const next = new Map()
      snap.forEach(d => next.set(d.id, { id: d.id, ...d.data() }))
      map2 = next
      ready2 = true
      emit()
    },
    () => {
      ready2 = true
      emit()
    }
  )

  return () => {
    unsub1()
    unsub2()
  }
}

/**
 * Suscripción directa a una orden específica por ID (ideal durante una llamada activa).
 * Solo dispara onClosed() cuando la orden realmente pasa a un estado cerrado (done / cancelled).
 */
export function subscribeOrderActive(orderId, callback) {
  if (!orderId) return () => {}
  return onSnapshot(
    doc(db, 'orders', orderId),
    (snap) => {
      if (!snap.exists()) return
      const data = { id: snap.id, ...snap.data() }
      callback({
        hasActiveContract: isOrderActiveForCommunication(data),
        activeOrder: data,
        loading: false,
      })
    },
    () => {}
  )
}
