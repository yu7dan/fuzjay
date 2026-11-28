import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiError, ApiParams, ApiResult } from '@fuzjay/api/methods'
import type { RendererMethod } from '../../shared/bridge'
import { bridge } from './bridge'

export interface Query<T> {
  readonly data: T | undefined
  readonly error: ApiError | undefined
  readonly loading: boolean
  readonly refresh: () => void
}

/**
 * Call an API method and keep the answer fresh. `params === null` skips the call (e.g. no project
 * selected yet). `everyMs` polls; live push from the daemon replaces polling in a later milestone.
 */
export function useApi<M extends RendererMethod>(method: M, params: ApiParams<M> | null, everyMs = 0): Query<ApiResult<M>> {
  const [data, setData] = useState<ApiResult<M>>()
  const [error, setError] = useState<ApiError>()
  const [loading, setLoading] = useState(params !== null)
  const key = params === null ? null : JSON.stringify(params)
  const latest = useRef(0)

  const run = useCallback(() => {
    if (key === null) return
    const ticket = ++latest.current
    void bridge.call(method, JSON.parse(key) as ApiParams<M>).then((r) => {
      if (ticket !== latest.current) return
      setLoading(false)
      if (r.ok) {
        setData(r.value)
        setError(undefined)
      } else setError(r.error)
    })
  }, [method, key])

  useEffect(() => {
    run()
    if (everyMs <= 0) return
    const timer = setInterval(run, everyMs)
    return () => {
      clearInterval(timer)
    }
  }, [run, everyMs])

  return { data, error, loading, refresh: run }
}
