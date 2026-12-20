import type { CryptoKey, JWK, JWTPayload } from "jose"

declare global {

   /** Configuration for the confidential server SSO client. Endpoints are
       trusted configuration, never derived from request input. */
   interface StandaloneServerConfig {
      /** Registered confidential client_id (distinct from any browser client). */
      clientId: string
      /** FHIR base URL of the provider (also the `aud` parameter). */
      iss: string
      /** Exact registered redirect URI for the server-owned callback route. */
      redirectUri: string
      /** Private key for `private_key_jwt` client authentication. */
      privateKey: CryptoKey | JWK
      /** `kid` of the registered key, when the registration requires it. */
      kid?: string
      /** Signing algorithm for the client assertion. Default `RS384`. */
      alg?: string
      /** Extra scopes beyond the `openid fhirUser` defaults. */
      scopes?: string | string[]
      /** Request a refresh token (`offline_access`) where the provider allows it. */
      offlineAccess?: boolean
      /** Discovery cache lifetime in ms. Default one hour. */
      discoveryTtlMs?: number
   }

   /** Verified OIDC identity. `iss`/`sub` come from the signed id_token and
       are the only durable identity key; `fhirUser` and `patient` are FHIR
       references relative to the FHIR base, not the OIDC issuer. */
   interface StandaloneIdentity {
      iss: string
      sub: string
      fhirUser?: string
      patient?: string
      claims: JWTPayload
   }

   /** Server-held grant for one host session. Tokens never leave the server;
       the browser only ever sees `StandaloneSessionSummary`. */
   interface StandaloneServerSession {
      identity: StandaloneIdentity
      serverUrl: string
      accessToken: string
      refreshToken?: string
      tokenType: string
      scope: string
      expiresAt: number
   }

   /** Safe, token-free summary the host may expose to its browser code. */
   interface StandaloneSessionSummary {
      signedIn: boolean
      fhirUser?: string
      patient?: string
      expiresAt?: number
   }

   /** Pending sign-in transaction persisted by the host between the redirect
       and the callback; single-use and expiring. */
   interface StandaloneServerTransaction {
      state: string
      nonce: string
      codeVerifier: string
      createdAt: number
   }

   /** Server SSO client surface returned by `createServerClient`. */
   interface StandaloneServerClient {
      /** Build the authorization URL and the transaction the host must store
          (bound to the initiating browser) before redirecting. */
      signInUrl: () => Promise<{ url: string, transaction: StandaloneServerTransaction }>
      /** Exchange the callback for a verified session. Rejects denials,
          expired/foreign transactions, and invalid identity tokens. */
      handleCallback: (callbackUrl: string, transaction: StandaloneServerTransaction) => Promise<StandaloneServerSession>
      /** Token-free summary for the browser. */
      summarize: (session: StandaloneServerSession | null) => StandaloneSessionSummary
      /** Refresh when granted; respects rotation. Returns the replacement
          session or throws with `refresh_failed`. */
      refresh: (session: StandaloneServerSession) => Promise<StandaloneServerSession>
      /** Best-effort provider revocation; host clears its own session. */
      signOut: (session: StandaloneServerSession) => Promise<void>
   }

}

export {}
