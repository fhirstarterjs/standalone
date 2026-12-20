const
   KEY = "fs-sa:session",
   listeners = new Set<StandaloneStatusListener>()

let
   status: StandaloneStatus = "idle",
   session: StandaloneSession | null = null,
   token: string | null = null,
   hydrated = false

const
   notify = () => listeners.forEach(fn => { try { fn(status) } catch {} }),

   persist = () => {
      if (typeof window === "undefined" || !session) return
      try { sessionStorage.setItem(KEY, JSON.stringify({ ...session, token })) } catch {}
   },

   remove = () => {
      if (typeof window === "undefined") return
      try { sessionStorage.removeItem(KEY) } catch {}
   },

   wipe = () => {
      session = null
      token = null
      remove()
   },

   hydrate = () => {
      if (hydrated || session || typeof window === "undefined") return
      hydrated = true
      try {
         const raw = sessionStorage.getItem(KEY)
         if (!raw) return
         const { token: stored, ...snapshot } = JSON.parse(raw) as StandaloneSession & { token: string | null }
         if (snapshot.expiresAt <= Date.now()) return remove()
         session = snapshot
         token = stored ?? null
         status = snapshot.status
      } catch { remove() }
   },

   expireIfStale = () => {
      hydrate()
      session && session.expiresAt <= Date.now() && wipe()
   }

/** Sets the current status and notifies every listener, isolating listener errors. */
export const setStatus = (next: StandaloneStatus) => {
   status = next
   notify()
}

/** Returns the current status after lazy hydration from sessionStorage. */
export const getStatus = () => (hydrate(), status)

/** Subscribes a status listener; returns an unsubscribe function. */
export const onStatus = (listener: StandaloneStatusListener): StandaloneUnsubscribe => (
   listeners.add(listener), () => { listeners.delete(listener) }
)

/** Stores the session and access token, persists a snapshot and notifies listeners. */
export const storeSession = (next: StandaloneSession, accessToken: string) => {
   session = next
   token = accessToken
   status = next.status
   persist()
   notify()
}

/** Returns a fresh copy of the current session, or null when absent or expired. */
export const readSession = () => (expireIfStale(), session ? { ...session } : null)

/** Returns the in-memory access token, or null when absent or expired. */
export const readToken = () => (expireIfStale(), token)

/** Clears all session state and storage, resets status to idle and notifies listeners. */
export const clearSession = () => {
   wipe()
   setStatus("idle")
}
