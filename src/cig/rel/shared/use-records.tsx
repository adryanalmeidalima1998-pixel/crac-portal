// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
'use client'
import { useState, useEffect, useCallback } from 'react'
import { api } from '../shared/workspace'
export function useWorkspaceRecords(kind) {
  const [records, setRecords] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('')
  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const body = await api(`/api/cig/records/${kind}`)
      setRecords(body.records)
      return body.records
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [kind])
  useEffect(() => {
    reload()
  }, [reload])
  const save = async (record) => {
    const body = await api(`/api/cig/records/${kind}`, {
      method: record.id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    })
    setRecords((list) => [
      body.record,
      ...list.filter((r) => r.id !== body.record.id),
    ])
    return body.record
  }
  const remove = async (record) => {
    await api(
      `/api/cig/records/${kind}?id=${record.id}&revision=${record.revision}`,
      { method: 'DELETE' },
    )
    setRecords((list) => list.filter((r) => r.id !== record.id))
  }
  return { records, loading, error, reload, save, remove }
}
export function useUnsavedChanges(dirty) {
  useEffect(() => {
    if (!dirty) return
    const handler = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}
