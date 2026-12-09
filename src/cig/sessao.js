'use client'
import { useEffect, useState } from 'react'

/** Substitui o useSession do sistema original: só o nome e se o perfil grava. */
let cache = null
export function useSession() {
  const [data, setData] = useState(cache)
  useEffect(() => {
    if (cache) return
    fetch('/api/cig/eu').then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return
      cache = { user: { name: d.nome, role: d.editar ? 'admin' : 'comissao' } }
      setData(cache)
    }).catch(() => {})
  }, [])
  return { data, status: data ? 'authenticated' : 'loading' }
}
