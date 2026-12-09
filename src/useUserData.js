// useUserData.js — Hook centralizado para datos del usuario
// Conecta directamente con Firestore en tiempo real
// Úsalo en ProfilePage, BottomNav, HomePage, o cualquier componente que necesite datos del usuario

import React, { useState, useEffect, createContext, useContext } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { auth, db } from './firebase'

const UserContext = createContext(null)

/**
 * Checks whether a user record has any saved profile photo field.
 */
export function hasUserProfilePhoto(user) {
  if (!user) return false
  return Boolean(
    user.photoURL ||
    user.avatar ||
    user.profilePic ||
    user.profilePhoto ||
    user.avatarUrl ||
    user.fotoPerfil ||
    user?.verificacion?.docs?.selfie
  )
}

/**
 * Single source of truth for whether a user's profile is complete.
 */
export function isUserProfileComplete(user) {
  if (!user) return false
  const hasPhoto = hasUserProfilePhoto(user)
  const isPro = Boolean(
    user.type === 'pro' ||
    user.role === 'professional' ||
    user.role === 'pro' ||
    user.verificacion ||
    user.category ||
    user.especialidad
  )

  if (isPro) {
    const vf = user.verificacion || {}
    const vfDocs = vf.docs || {}
    const hasCedulaFront = Boolean(vfDocs.cedulaFrontal || user.cedulaFrontal)
    const hasCedulaBack  = Boolean(vfDocs.cedulaTrasera || user.cedulaTrasera)
    const hasSelfie      = Boolean(vfDocs.selfie || user.selfie)
    const hasConducta    = Boolean(vfDocs.buenaConducta || user.buenaConducta)
    const hasProfession  = Boolean(user.category || vf.especialidad || user.especialidad)
    const hasAllRequirements = hasCedulaFront && hasCedulaBack && hasSelfie && hasConducta && hasProfession && hasPhoto
    const isApproved = vf.estado === 'aprobada' || vf.estado === 'verificado' || user.approved === true
    return Boolean(hasAllRequirements && isApproved)
  }

  return Boolean(hasPhoto && (user.profileComplete || (user.name && user.phone)))
}

export function UserProvider({ children }) {
  const [userData,  setUserData]  = useState(null)
  const [loading,   setLoading]   = useState(true)
  const [authUser,  setAuthUser]  = useState(null)

  useEffect(() => {
    let unsubSnap = null

    // Escucha cambios de autenticación
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (unsubSnap) { unsubSnap(); unsubSnap = null }

      if (firebaseUser) {
        setAuthUser(firebaseUser)
        // Escucha cambios en Firestore en tiempo real
        unsubSnap = onSnapshot(
          doc(db, 'users', firebaseUser.uid),
          async (snap) => {
            if (snap.exists()) {
              const data = snap.data()
              setUserData({
                ...data,
                uid:   firebaseUser.uid,
                email: firebaseUser.email,
              })

              // Verificar si el plan (básico o pagado) ya venció según planExpirationDate
              if ((data.type === 'pro' || data.role === 'professional') && data.planStatus === 'active' && data.planExpirationDate) {
                try {
                  const expDate = new Date(data.planExpirationDate);
                  const now = new Date();
                  if (now >= expDate) {
                    // Expiró el plan. Cambiar a expirado en Firestore y apagar disponibilidad
                    const updatePayload = {
                      planStatus: 'expired',
                      contracts: 0,
                      available: false
                    };
                    // Si el plan era el básico de 3 meses gratis, al expirar lo convertimos a standard
                    if (data.plan === 'basico') {
                      updatePayload.plan = 'standard';
                    }
                    await updateDoc(doc(db, 'users', firebaseUser.uid), updatePayload);
                  }
                } catch (e) {
                  console.error("Error auto-expiring plan:", e);
                }
              }
            }
            setLoading(false)
          },
          (err) => {
            console.error('useUserData Context error:', err)
            setLoading(false)
          }
        )
      } else {
        setAuthUser(null)
        setUserData(null)
        setLoading(false)
      }
    })

    return () => {
      unsubAuth()
      if (unsubSnap) unsubSnap()
    }
  }, [])

  const getInitials = (name) => {
    if (!name) return '?'
    return String(name).trim().split(' ').map(n => String(n)[0] || '').join('').toUpperCase().slice(0, 2)
  }

  const getMemberSince = (lang = 'es') => {
    if (!userData?.createdAt) return '—'
    try {
      const date = userData.createdAt.toDate
        ? userData.createdAt.toDate()
        : new Date(userData.createdAt)
      return date.toLocaleDateString(lang === 'es' ? 'es-DO' : 'en-US', {
        month: 'short', year: 'numeric'
      })
    } catch { return '—' }
  }

  const userRole = (userData?.type === 'pro' || userData?.role === 'professional' || userData?.role === 'pro' || userData?.verificacion?.estado === 'aprobada' || userData?.verificacion?.estado === 'verificado') ? 'pro' : 'user'

  const hasPhoto = hasUserProfilePhoto(userData)
  const profileComplete = isUserProfileComplete(userData)

  const value = {
    userData,
    loading,
    authUser,
    userRole,
    hasPhoto,
    profileComplete,
    getInitials,
    getMemberSince,
  }

  return React.createElement(UserContext.Provider, { value }, children)
}

export function useUserData() {
  const context = useContext(UserContext)
  if (context === undefined || context === null) {
    throw new Error('useUserData must be used within a UserProvider')
  }
  return context
}