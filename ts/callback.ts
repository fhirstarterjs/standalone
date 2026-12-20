import { claimTxn, peekTxnState } from "./txn.js"
import { exchangeCode } from "./token.js"
import { discover } from "./discover.js"
import { storeSession, setStatus } from "./session.js"

/** Completes the standalone redirect: validates the callback, exchanges the code and stores the session. */
export const handleCallback = async (): Promise<{ session: StandaloneSession, token: string } | null> => {
   if (typeof window === "undefined") return null
   const
      params = new URLSearchParams(window.location.search),
      code = params.get("code"),
      state = params.get("state"),
      error = params.get("error"),
      description = params.get("error_description")
   if (state === null && code === null && error === null) return null
   if (state !== null && peekTxnState() !== state) return null
   setStatus("returning")
   const txn = claimTxn(state ?? "")
   if (!txn) {
      cleanUrl()
      throw err("callback_invalid", "sign-in attempt expired")
   }
   if (error !== null) {
      cleanUrl()
      setStatus("denied")
      throw err("authorize_denied", description || error, {
         error, ...(description !== null && { error_description: description })
      })
   }
   if (code === null) {
      cleanUrl()
      setStatus("invalid")
      throw err("callback_mismatch", "missing authorization code")
   }
   try {
      const
         endpoints = await discover(txn.iss, txn.clientId),
         { session, token } = await exchangeCode(endpoints.token, {
            code, redirectUri: txn.redirectUri, clientId: txn.clientId, verifier: txn.verifier, iss: txn.iss
         })
      cleanUrl()
      storeSession(session, token)
      return { session, token }
   } catch (e) {
      cleanUrl()
      setStatus("invalid")
      throw e
   }
}

const
   OWNED = ["code", "state", "error", "error_description", "session_state", "iss"],

   cleanUrl = () => {
      const params = new URLSearchParams(window.location.search)
      OWNED.forEach(name => params.delete(name))
      const query = params.toString()
      history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`)
   },

   err = (code: StandaloneErrorCode, message: string, extra?: Record<string, string>): StandaloneError =>
      Object.assign(new Error(message), { code, ...extra })
