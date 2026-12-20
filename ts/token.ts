const
   fail = (detail?: Record<string, unknown>): never => {
      throw Object.assign(new Error("token exchange failed"), {
         code: "exchange_failed" as const,
         ...(typeof detail?.error === "string" && { error: detail.error }),
         ...(typeof detail?.error_description === "string" && { error_description: detail.error_description }),
      })
   },

   decodeIdToken = (raw: unknown): { fhirUser?: unknown, iss?: unknown, sub?: unknown } => {
      if (typeof raw !== "string") return {}
      try {
         const payload = JSON.parse(atob((raw.split(".")[1] ?? "").replaceAll("-", "+").replaceAll("_", "/")))
         return payload && typeof payload === "object" ? payload : {}
      } catch {
         return {}
      }
   }

/** Exchange an authorization code for tokens and build the persisted session snapshot. */
export const exchangeCode = async (
   tokenUrl: string,
   params: { code: string, redirectUri: string, clientId: string, verifier: string, iss: string },
): Promise<{ session: StandaloneSession, token: string }> => {
   const res = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
         grant_type: "authorization_code",
         code: params.code,
         redirect_uri: params.redirectUri,
         client_id: params.clientId,
         code_verifier: params.verifier,
      }),
   }).catch(() => fail())
   const data = await res.json().catch(() => ({})) as Record<string, unknown>
   if (!res.ok || typeof data.access_token !== "string") fail(data)
   const
      { fhirUser, iss: idIss, sub: idSub } = decodeIdToken(data.id_token),
      session: StandaloneSession = {
         status: typeof fhirUser === "string" || typeof idSub === "string" ? "authenticated" : "authorized",
         iss: params.iss,
         clientId: params.clientId,
         tokenType: typeof data.token_type === "string" ? data.token_type : "Bearer",
         scope: typeof data.scope === "string" ? data.scope : "",
         expiresAt: Date.now() + (typeof data.expires_in === "number" ? data.expires_in : 3600) * 1000,
         ...(typeof data.patient === "string" && { patient: data.patient }),
         ...(typeof data.encounter === "string" && { encounter: data.encounter }),
         ...(typeof fhirUser === "string" && { fhirUser }),
         ...(typeof idIss === "string" && { idIss }),
         ...(typeof idSub === "string" && { idSub }),
      }
   return { session, token: data.access_token as string }
}

/** Build a fresh, expiry-aware handoff object from a session and its access token. */
export const buildHandoff = (session: StandaloneSession, token: string): StandaloneHandoff => ({
   serverUrl: session.iss,
   clientId: session.clientId,
   accessToken: token,
   tokenType: session.tokenType,
   scope: session.scope,
   expiresAt: session.expiresAt,
   ...(session.patient && { patient: session.patient }),
   ...(session.encounter && { encounter: session.encounter }),
   ...(session.fhirUser && { fhirUser: session.fhirUser }),
   get active() { return Date.now() < session.expiresAt },
})
