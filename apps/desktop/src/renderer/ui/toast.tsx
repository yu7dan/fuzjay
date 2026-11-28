import { useEffect, useState } from 'react'

const EVENT = 'fuzjay:toast'

const toast = (message: string): void => {
  dispatchEvent(new CustomEvent(EVENT, { detail: message }))
}

/** Show a short message at the bottom of the window. The returned function is stable. */
export function useToast(): (message: string) => void {
  return toast
}

export function ToastHost(): React.JSX.Element | null {
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const show = (e: Event): void => {
      setMessage((e as CustomEvent<string>).detail)
      clearTimeout(timer)
      timer = setTimeout(() => { setMessage(null) }, 2600)
    }
    addEventListener(EVENT, show)
    return () => {
      removeEventListener(EVENT, show)
      clearTimeout(timer)
    }
  }, [])
  return message === null ? null : <div className="toast">{message}</div>
}
