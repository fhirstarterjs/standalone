import "../../scss/standalone.scss"

import { useCallback, useEffect, useRef, useState } from "react"
import {
   completeRedirect, connect, disconnect, getHandoff, getSession, getStatus, onStatus
} from "../../ts/index.js"

/** React hook for the redirect-only standalone flow: stateful status,
    session and handoff, with `signIn`/`signOut` actions. Completes the
    redirect automatically on mount (no-op on non-callback URLs). */
export const useStandalone = (options?: StandaloneConnectOptions) => {
   const
      [status, setStatus] = useState<StandaloneStatus>(getStatus()),
      [handoff, setHandoff] = useState<StandaloneHandoff | null>(() => getHandoff()),
      [session, setSession] = useState<StandaloneSession | null>(() => getSession()),
      [error, setError] = useState<StandaloneError | null>(null),
      opts = useRef(options),

      sync = useCallback(() => {
         setStatus(getStatus())
         setHandoff(getHandoff())
         setSession(getSession())
      }, []),

      signIn = useCallback((extra?: StandaloneConnectOptions) => {
         setError(null)
         connect({ ...opts.current, ...extra } as StandaloneConnectOptions).catch(setError)
      }, []),

      signOut = useCallback(() => {
         disconnect()
         setError(null)
         sync()
      }, [sync])

   opts.current = options

   useEffect(() => {
      let alive = true
      const off = onStatus(() => { alive && sync() })
      completeRedirect()
         .then(h => { alive && h && setHandoff(h) })
         .catch(e => { alive && setError(e) })
         .finally(() => { alive && sync() })
      return () => {
         alive = false
         off()
      }
   }, [])

   return { status, session, handoff, error, signIn, signOut }
}
