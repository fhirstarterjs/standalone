/** Ambient declaration for side-effect SCSS imports in components. */
declare module "*.scss"

/** Allow importing single-file components as typed Vue modules. */
declare module "*.vue" {
   const component: import("vue").DefineComponent<Record<string, unknown>, unknown, unknown>
   export default component
}


/** Standalone-launch lifecycle status, derived from storage and the URL on
    each page load. `idle` means no sign-in has started in this tab. */
type StandaloneStatus =
   | "idle"
   | "redirecting"
   | "returning"
   | "authorized"
   | "authenticated"
   | "denied"
   | "invalid"
   | "expired"

/** Stable, log-safe error codes surfaced by every failure path. */
type StandaloneErrorCode =
   | "config_invalid"
   | "discovery_failed"
   | "authorize_denied"
   | "callback_invalid"
   | "callback_mismatch"
   | "exchange_failed"
   | "identity_invalid"
   | "session_expired"
   | "refresh_failed"
   | "not_connected"

/** Structured error carrying a stable code; `cause` holds provider detail
    that must never be logged verbatim (may contain identifiers). */
interface StandaloneError extends Error {
   code: StandaloneErrorCode
   error?: string
   error_description?: string
}

/** Options for the browser public-client redirect flow. The bare `launch`
    scope/parameter (EHR-only) and `online_access` are never sent; context,
    data and offline_access scopes are explicit opt-ins. */
interface StandaloneConnectOptions {
   /** Registered public client_id for this browser app. */
   clientId: string
   /** FHIR base URL of the provider (also used as the `aud` parameter). */
   iss: string
   /** Exact registered redirect URI for the dedicated callback route. */
   redirectUri: string
   /** Extra scopes beyond the `openid fhirUser` defaults; space-delimited
       string or array. `launch` and `online_access` are stripped. */
   scopes?: string | string[]
   /** Request patient context selection (`launch/patient`). */
   patientContext?: boolean
   /** Request encounter context selection (`launch/encounter`). */
   encounterContext?: boolean
   /** Request a refresh token (`offline_access`) where the provider allows it. */
   offlineAccess?: boolean
   /** Extra authorization request parameters; reserved OAuth/SMART keys are ignored. */
   params?: Record<string, unknown>
   /** Status callback, subscribed for this connection. */
   onStatus?: StandaloneStatusListener
}

/** Minimal session snapshot persisted to sessionStorage so a reload does not
    end the session. Refresh tokens are memory-only and never serialized. */
interface StandaloneSession {
   status: StandaloneStatus
   iss: string
   clientId: string
   tokenType: string
   scope: string
   expiresAt: number
   patient?: string
   encounter?: string
   fhirUser?: string
   idIss?: string
   idSub?: string
}

/** Flat authorized result for any FHIR library. Getters are live and
    expiry-aware; spread-compatible with common client state shapes. */
interface StandaloneHandoff {
   serverUrl: string
   clientId: string
   accessToken: string
   tokenType: string
   scope: string
   expiresAt: number
   patient?: string
   encounter?: string
   fhirUser?: string
   /** True while the access token is unexpired. */
   active: boolean
}

/** Listener receiving lifecycle status transitions. */
type StandaloneStatusListener = (status: StandaloneStatus) => void

/** Unsubscribe function returned by subscription calls. */
type StandaloneUnsubscribe = () => void
