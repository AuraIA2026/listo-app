// Bus ligero de eventos para iniciar llamadas de voz o videollamadas internas desde cualquier pantalla
export function startInAppCall({
  targetUid,
  targetName = 'Usuario',
  targetPhoto = null,
  callType = 'audio', // 'audio' | 'video'
  orderId = null,
  bypassContractCheck = false,
}) {
  if (!targetUid) return
  window.dispatchEvent(
    new CustomEvent('listo-start-call', {
      detail: {
        targetUid,
        targetName,
        targetPhoto,
        callType: callType === 'video' ? 'video' : 'audio',
        orderId,
        bypassContractCheck: Boolean(bypassContractCheck),
      },
    })
  )
}
