import { discoverOidc, exchangeServerCode, refreshGrant } from "./oauth.js"
import { verifyIdentity } from "./identity.js"

/** Create a confidential server SSO client. The host adapter owns the
    application session, cookie policy and logout; this client owns one
    provider grant per host session and never exposes tokens to the browser. */
export const createServerClient = (config: StandaloneServerConfig): StandaloneServerClient => {
   for (const key of ["clientId", "iss", "redirectUri"] as const)
      if (typeof config[key] !== "string" || !config[key]) throw err("config_invalid", `${key} is required`)
   return {
      signInUrl: async () => {
         const
            endpoints = await discoverOidc(config.iss, config.discoveryTtlMs),
            state = random(),
            nonce = random(),
            codeVerifier = random(),
            challenge = await s256(codeVerifier),
            url = new URL(endpoints.authorize)
         for (const [k, v] of Object.entries({
            response_type: "code",
            client_id: config.clientId,
            redirect_uri: config.redirectUri,
            scope: buildScope(config),
            state,
            nonce,
            aud: config.iss,
            code_challenge: challenge,
            code_challenge_method: "S256"
         })) url.searchParams.set(k, v)
         return { url: String(url), transaction: { state, nonce, codeVerifier, createdAt: Date.now() } }
      },

      handleCallback: async (callbackUrl, transaction) => {
         const
            params = new URL(callbackUrl).searchParams,
            error = params.get("error"),
            state = params.get("state"),
            code = params.get("code")
         if (error) throw err("authorize_denied", params.get("error_description") || error)
         if (!state || state !== transaction.state) throw err("callback_mismatch", "state mismatch")
         if (transaction.createdAt + 600000 < Date.now()) throw err("callback_invalid", "sign-in attempt expired")
         if (!code) throw err("callback_mismatch", "missing authorization code")
         const
            endpoints = await discoverOidc(config.iss, config.discoveryTtlMs),
            body = await exchangeServerCode(endpoints.token, config,
               { code, codeVerifier: transaction.codeVerifier })
         if (typeof body.id_token !== "string") throw err("identity_invalid", "provider returned no identity")
         const identity = await verifyIdentity({
            idToken: body.id_token,
            jwksUri: endpoints.jwks,
            issuer: endpoints.issuer,
            clientId: config.clientId,
            nonce: transaction.nonce,
            patient: typeof body.patient === "string" ? body.patient : undefined
         })
         return toSession(body, identity, config.iss)
      },

      summarize: session =>
         !session || session.expiresAt <= Date.now()
            ? { signedIn: false }
            : {
               signedIn: true,
               fhirUser: session.identity.fhirUser,
               patient: session.identity.patient,
               expiresAt: session.expiresAt
            },

      refresh: async session => {
         if (!session.refreshToken) throw err("refresh_failed", "no refresh grant")
         const
            endpoints = await discoverOidc(config.iss, config.discoveryTtlMs),
            body = await refreshGrant(endpoints.token, config, session.refreshToken)
         if (typeof body.access_token !== "string") throw err("refresh_failed", "no access token granted")
         return {
            ...session,
            accessToken: body.access_token,
            tokenType: typeof body.token_type === "string" ? body.token_type : session.tokenType,
            scope: typeof body.scope === "string" ? body.scope : session.scope,
            expiresAt: Date.now() + (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000,
            refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : session.refreshToken
         }
      },

      signOut: async session => { void session }
   }
}

const
   err = (code: string, message: string) => Object.assign(new Error(message), { code }),
   b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url"),
   random = () => b64url(crypto.getRandomValues(new Uint8Array(32))),
   s256 = async (verifier: string) =>
      b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))),

   buildScope = (config: StandaloneServerConfig) => {
      const extra = typeof config.scopes === "string" ? config.scopes.split(/\s+/) : [...config.scopes ?? []]
      config.offlineAccess && extra.push("offline_access")
      return [...new Set(["openid", "fhirUser", ...extra])]
         .filter(s => s && s !== "launch" && s !== "online_access").join(" ")
   },

   toSession = (body: Record<string, unknown>, identity: StandaloneIdentity, iss: string):
      StandaloneServerSession => {
      if (typeof body.access_token !== "string") throw err("exchange_failed", "no access token granted")
      return {
         identity,
         serverUrl: iss,
         accessToken: body.access_token,
         refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : undefined,
         tokenType: typeof body.token_type === "string" ? body.token_type : "Bearer",
         scope: typeof body.scope === "string" ? body.scope : "",
         expiresAt: Date.now() + (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000
      }
   }
