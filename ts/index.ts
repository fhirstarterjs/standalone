import { randomToken, s256 } from "./pkce.js"
import { discover } from "./discover.js"
import { saveTxn } from "./txn.js"
import { handleCallback } from "./callback.js"
import { buildHandoff } from "./token.js"
import {
   clearSession, getStatus as statusOf, onStatus as subscribe,
   readSession, readToken, setStatus
} from "./session.js"

const
   err = (code: StandaloneErrorCode, message: string) => Object.assign(new Error(message), { code }),

   buildScope = (options: StandaloneConnectOptions) => {
      const
         extra = typeof options.scopes === "string" ? options.scopes.split(/\s+/) : options.scopes ?? [],
         all = [
            "openid", "fhirUser", ...extra,
            ...options.patientContext ? ["launch/patient"] : [],
            ...options.encounterContext ? ["launch/encounter"] : [],
            ...options.offlineAccess ? ["offline_access"] : []
         ].filter(s => s && s !== "launch" && s !== "online_access")
      return [...new Set(all)].join(" ")
   },

   buildAuthorizeUrl = async (options: StandaloneConnectOptions, scope: string) => {
      const
         state = randomToken(),
         nonce = randomToken(),
         verifier = randomToken(),
         challenge = await s256(verifier),
         endpoints = await discover(options.iss, options.clientId),
         url = new URL(endpoints.authorize),
         reserved = new Set([
            "response_type", "client_id", "redirect_uri", "scope", "state", "nonce",
            "aud", "code_challenge", "code_challenge_method", "launch"
         ])
      url.searchParams.set("response_type", "code")
      url.searchParams.set("client_id", options.clientId)
      url.searchParams.set("redirect_uri", options.redirectUri)
      url.searchParams.set("scope", scope)
      url.searchParams.set("state", state)
      url.searchParams.set("nonce", nonce)
      url.searchParams.set("aud", options.iss)
      url.searchParams.set("code_challenge", challenge)
      url.searchParams.set("code_challenge_method", "S256")
      Object.entries(options.params ?? {}).forEach(([key, value]) =>
         !reserved.has(key) && url.searchParams.set(key, String(value)))
      saveTxn({
         state, verifier, nonce, iss: options.iss, clientId: options.clientId,
         redirectUri: options.redirectUri, scope, created: Date.now()
      })
      return url
   }

/** Start a standalone SMART sign-in by redirecting the top-level page to the
    provider's authorize endpoint. This navigates away: the returned promise
    only settles on validation failure before leaving. Completion is observed
    back on the dedicated callback route via `completeRedirect()`. */
export const connect = async (options: StandaloneConnectOptions): Promise<never> => {
   if (typeof window === "undefined") throw err("config_invalid", "browser required")
   for (const key of ["clientId", "iss", "redirectUri"] as const) {
      const value = options[key]
      if (typeof value !== "string" || !value) throw err("config_invalid", `options.${key} must be a non-empty string`)
   }
   options.onStatus && subscribe(options.onStatus)
   let url: URL
   try { url = await buildAuthorizeUrl(options, buildScope(options)) }
   catch (e) {
      setStatus("invalid")
      throw e
   }
   setStatus("redirecting")
   window.location.assign(url)
   return new Promise<never>(() => {})
}

/** Alias of `connect`; the conventional entry name across fhirStarter. */
export const fhirStarter = connect

/** Finish the redirect on the dedicated callback route. Ignores unrelated
    URLs (resolves null); rejects denials and tampered or expired callbacks
    with a `StandaloneError`. Call exactly once on the callback route. */
export const completeRedirect = async (): Promise<StandaloneHandoff | null> => {
   const result = await handleCallback()
   return result ? buildHandoff(result.session, result.token) : null
}

/** Live handoff for the current tab, restored from the sessionStorage
    snapshot when valid. Null when idle or expired. */
export const getHandoff = (): StandaloneHandoff | null => {
   const
      session = readSession(),
      token = readToken()
   return session && token ? buildHandoff(session, token) : null
}

/** Current session snapshot (token metadata only, never the token itself
    beyond this tab). Null when idle. */
export const getSession = (): StandaloneSession | null => readSession()

/** Current lifecycle status for this tab. */
export const getStatus = (): StandaloneStatus => statusOf()

/** Subscribe to lifecycle status transitions. */
export const onStatus = (listener: StandaloneStatusListener): StandaloneUnsubscribe => subscribe(listener)

/** Clear all state this package owns (storage snapshot, in-memory tokens,
    listeners). Never touches host cookies or other libraries' storage. */
export const disconnect = (): void => {
   clearSession()
   if (typeof window === "undefined") return
   try { sessionStorage.removeItem("fs-sa:txn") } catch {}
}

export default connect
