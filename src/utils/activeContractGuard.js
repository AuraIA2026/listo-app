// ── Guardián de Contratos Activos para Comunicación (Chat, Audio, Llamada, Videollamada) ──
// Regla de negocio:
// Cliente y profesional SOLO pueden comunicarse (escribir, enviar audios, llamar o hacer
// videollamada) cuando existe un pedido ACEPTADO y EN CURSO entre ambos.
// Mientras esté 'pending' (sin aceptar) o cuando pase a 'done' (Trabajo Finalizado) / 'cancelled',
// la comunicación se desactiva inmediatamente hasta que haya un nuevo contrato aceptado.

import {
  collection,
  query,
  where,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  doc,
  serverTimestamp,
} from 'firebase/firestore'
import { auth, db } from '../firebase'

export const getDeterministicChatId = (uid1, uid2) =>
  uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`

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

function toMs(val) {
  if (!val) return 0
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  if (typeof val?.toMillis === 'function') return val.toMillis()
  if (val?.seconds) return val.seconds * 1000
  if (typeof val === 'string') {
    const parsed = Date.parse(val)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  return 0
}

function getOrderTimestampMs(order) {
  if (!order) return 0
  return Math.max(
    toMs(order.finishedAt),
    toMs(order.cancelledAt),
    toMs(order.updatedAt),
    toMs(order.workingStartedAt),
    toMs(order.acceptedAt),
    toMs(order.invoiceDate),
    toMs(order.createdAt)
  )
}

function summarizeOrders(ordersList, chatData = null) {
  const sorted = [...ordersList].sort((a, b) => getOrderTimestampMs(b) - getOrderTimestampMs(a))
  const latestOrder = sorted[0] || null
  const latestStatus = latestOrder ? String(latestOrder.status || '').toLowerCase().trim() : null
  const latestIsClosed = Boolean(latestOrder && CLOSED_ORDER_STATUSES.includes(latestStatus))

  // Si el profesional presionó "¡Listo Patrón!", el documento del chat queda cerrado explícitamente
  const chatExplicitlyClosed = Boolean(
    chatData &&
    chatData.closedByWorkDone === true &&
    chatData.communicationActive === false
  )
  const chatClosedMs = Math.max(toMs(chatData?.closedAtMs), toMs(chatData?.closedAt))

  // Buscar orden activa, pero si la orden MÁS RECIENTE ya fue cerrada (done/cancelled) o el chat fue
  // cerrado por "¡Listo Patrón!" después de la última orden aceptada, desactivar comunicación al instante.
  let activeOrder = sorted.find(isOrderActiveForCommunication) || null

  if (latestIsClosed) {
    activeOrder = null
  } else if (chatExplicitlyClosed) {
    const activeAcceptedMs = activeOrder
      ? Math.max(toMs(activeOrder.acceptedAt), toMs(activeOrder.createdAt))
      : 0
    if (!activeOrder || chatClosedMs === 0 || activeAcceptedMs <= chatClosedMs) {
      activeOrder = null
    }
  }

  const closedByWorkDone = Boolean(
    !activeOrder && (chatExplicitlyClosed || latestStatus === 'done')
  )
  const hasPendingOrder = !activeOrder && !closedByWorkDone && sorted.some(
    o => String(o.status || '').toLowerCase().trim() === 'pending'
  )
  const hadPreviousOrder = sorted.length > 0 || chatExplicitlyClosed

  return {
    hasActiveContract: Boolean(activeOrder),
    activeOrder,
    latestOrder,
    hasPendingOrder,
    hadPreviousOrder,
    lastStatus: latestStatus,
    closedByWorkDone,
    loading: false,
  }
}

/**
 * Cierra de inmediato la comunicación (chat, audios, llamadas y videollamadas)
 * en cuanto el profesional presiona "¡Listo Patrón!" o finaliza/cancela un trabajo.
 */
export async function closeCommunicationForOrder(order) {
  try {
    const myUid = auth.currentUser?.uid || null
    const clientId = order?.clientId || (order?.proId === myUid ? order?.otherUid : myUid) || null
    const proId = order?.proId || (order?.clientId === myUid ? order?.otherUid : myUid) || null
    if (!clientId || !proId || clientId === proId) return

    const chatId = getDeterministicChatId(clientId, proId)
    const nowMs = Date.now()

    await setDoc(
      doc(db, 'chats', chatId),
      {
        members: [clientId, proId],
        communicationActive: false,
        closedByWorkDone: true,
        closedOrderId: order?.id || null,
        closedAt: serverTimestamp(),
        closedAtMs: nowMs,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {})

    // Finalizar cualquier llamada o videollamada en curso/timbrando entre ambos
    const otherUid = myUid === clientId ? proId : clientId
    if (myUid && otherUid) {
      const qOut = query(collection(db, 'calls'), where('callerId', '==', myUid), where('calleeId', '==', otherUid))
      const qIn = query(collection(db, 'calls'), where('calleeId', '==', myUid), where('callerId', '==', otherUid))
      const [sOut, sIn] = await Promise.all([
        getDocs(qOut).catch(() => null),
        getDocs(qIn).catch(() => null),
      ])
      const endPromises = []
      const handleSnap = (snap) => {
        if (!snap) return
        snap.forEach((d) => {
          const st = String(d.data()?.status || '').toLowerCase()
          if (st === 'ringing' || st === 'connected') {
            endPromises.push(
              updateDoc(d.ref, {
                status: 'ended',
                endReason: 'work_done',
                endedAt: serverTimestamp(),
              }).catch(() => {})
            )
          }
        })
      }
      handleSnap(sOut)
      handleSnap(sIn)
      if (endPromises.length > 0) await Promise.all(endPromises)
    }
  } catch (err) {
    console.warn('No se pudo cerrar el canal de comunicación:', err?.message || err)
  }
}

/**
 * Reabre la comunicación cuando el profesional acepta un NUEVO contrato.
 */
export async function reopenCommunicationForOrder({ orderId = null, clientId = null, proId = null } = {}) {
  try {
    if (!clientId || !proId || clientId === proId) return
    const chatId = getDeterministicChatId(clientId, proId)
    await setDoc(
      doc(db, 'chats', chatId),
      {
        members: [clientId, proId],
        communicationActive: true,
        closedByWorkDone: false,
        activeOrderId: orderId || null,
        reopenedAt: serverTimestamp(),
        reopenedAtMs: Date.now(),
      },
      { merge: true }
    ).catch(() => {})
  } catch (_) {}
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
      closedByWorkDone: false,
      loading: false,
    }
  }

  const chatId = getDeterministicChatId(uid1, uid2)
  const q1 = query(collection(db, 'orders'), where('clientId', '==', uid1), where('proId', '==', uid2))
  const q2 = query(collection(db, 'orders'), where('proId', '==', uid1), where('clientId', '==', uid2))
  const [snap1, snap2, chatSnap] = await Promise.all([
    getDocs(q1),
    getDocs(q2),
    getDoc(doc(db, 'chats', chatId)).catch(() => null),
  ])

  const byId = new Map()
  snap1.forEach(d => byId.set(d.id, { id: d.id, ...d.data() }))
  snap2.forEach(d => byId.set(d.id, { id: d.id, ...d.data() }))
  const chatData = chatSnap && chatSnap.exists() ? chatSnap.data() : null

  return summarizeOrders(Array.from(byId.values()), chatData)
}

/**
 * Suscripción en tiempo real al estado del contrato entre dos usuarios.
 * En cuanto el profesional presiona "¡Listo Patrón!" (status = 'done' / chat cerrado),
 * el callback recibe inmediatamente { hasActiveContract: false, closedByWorkDone: true }.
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
      closedByWorkDone: false,
      loading: false,
    })
    return () => {}
  }

  const chatId = getDeterministicChatId(uid1, uid2)
  let map1 = new Map()
  let map2 = new Map()
  let chatData = null
  let ready1 = false
  let ready2 = false
  let chatReady = false
  let fromCache1 = true
  let fromCache2 = true
  let chatFromCache = true

  const emit = () => {
    // Esperar a que las consultas iniciales respondan antes de emitir
    if (!ready1 || !ready2 || !chatReady) return
    const merged = new Map([...map1, ...map2])
    const summary = summarizeOrders(Array.from(merged.values()), chatData)
    callback({
      ...summary,
      fromCache: Boolean(fromCache1 && fromCache2 && chatFromCache),
    })
  }

  const q1 = query(collection(db, 'orders'), where('clientId', '==', uid1), where('proId', '==', uid2))
  const q2 = query(collection(db, 'orders'), where('proId', '==', uid1), where('clientId', '==', uid2))

  const unsub1 = onSnapshot(
    q1,
    (snap) => {
      const next = new Map()
      snap.forEach(d => next.set(d.id, { id: d.id, ...d.data() }))
      map1 = next
      fromCache1 = Boolean(snap.metadata?.fromCache)
      ready1 = true
      emit()
    },
    () => {
      fromCache1 = false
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
      fromCache2 = Boolean(snap.metadata?.fromCache)
      ready2 = true
      emit()
    },
    () => {
      fromCache2 = false
      ready2 = true
      emit()
    }
  )

  const unsubChat = onSnapshot(
    doc(db, 'chats', chatId),
    (snap) => {
      chatData = snap.exists() ? snap.data() : null
      chatFromCache = Boolean(snap.metadata?.fromCache)
      chatReady = true
      emit()
    },
    () => {
      // Si el chat aún no existe y Firestore rules rechaza lectura de doc inexistente
      chatData = null
      chatFromCache = false
      chatReady = true
      emit()
    }
  )

  return () => {
    unsub1()
    unsub2()
    unsubChat()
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
      const status = String(data.status || '').toLowerCase().trim()
      callback({
        hasActiveContract: isOrderActiveForCommunication(data),
        closedByWorkDone: CLOSED_ORDER_STATUSES.includes(status),
        fromCache: Boolean(snap.metadata?.fromCache),
        activeOrder: data,
        loading: false,
      })
    },
    () => {}
  )
}
