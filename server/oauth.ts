import { SignJWT, importJWK } from "jose"

/** Fetch and cache the provider's SMART discovery document endpoints. */
export const discoverOidc = async (iss: string, ttlMs?: number):
   Promise<{ authorize: string, token: string, jwks: string, issuer: string }> => {
   const
      now = Date.now(),
      hit = discoveryCache.get(iss)
   if (hit && hit.expires > now) return hit.value
   try {
      const
         res = await fetch(`${iss.replace(/\/$/, "")}/.well-known/smart-configuration`,
            { headers: { Accept: "application/json" } }),
         body = await res.json() as Record<string, unknown>
      if (!res.ok || !body.authorization_endpoint || !body.token_endpoint || !body.jwks_uri) throw new Error()
      const value = {
         authorize: body.authorization_endpoint as string,
         token: body.token_endpoint as string,
         jwks: body.jwks_uri as string,
         issuer: (body.issuer as string | undefined) ?? ""
      }
      return discoveryCache.set(iss, { value, expires: now + (ttlMs ?? 3600000) }), value
   } catch {
      discoveryCache.delete(iss)
      throw Object.assign(new Error("discovery failed"), { code: "discovery_failed" as const })
   }
}

/** Build a signed `private_key_jwt` client assertion for the token endpoint. */
export const clientAssertion = async (config: StandaloneServerConfig, tokenUrl: string): Promise<string> => {
   const
      alg = config.alg ?? "RS384",
      key = "kty" in config.privateKey ? await importJWK(config.privateKey, alg) : config.privateKey
   return new SignJWT({})
      .setProtectedHeader({ alg, ...(config.kid && { kid: config.kid }), typ: "JWT" })
      .setIssuer(config.clientId)
      .setSubject(config.clientId)
      .setAudience(tokenUrl)
      .setJti(crypto.randomUUID())
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(key)
}

/** Exchange an authorization code for tokens using PKCE and a client assertion. */
export const exchangeServerCode = async (
   tokenUrl: string,
   config: StandaloneServerConfig,
   params: { code: string, codeVerifier: string }
): Promise<Record<string, unknown>> =>
   postForm(tokenUrl, config, {
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: config.redirectUri,
      code_verifier: params.codeVerifier
   }, "token exchange failed", "exchange_failed")

/** Redeem a refresh token for a new access token using a client assertion. */
export const refreshGrant = async (
   tokenUrl: string,
   config: StandaloneServerConfig,
   refreshToken: string
): Promise<Record<string, unknown>> =>
   postForm(tokenUrl, config,
      { grant_type: "refresh_token", refresh_token: refreshToken }, "refresh failed", "refresh_failed")

const
   discoveryCache = new Map<string, {
      value: { authorize: string, token: string, jwks: string, issuer: string },
      expires: number
   }>(),

   postForm = async (
      tokenUrl: string,
      config: StandaloneServerConfig,
      grant: Record<string, string>,
      message: string,
      code: "exchange_failed" | "refresh_failed"
   ): Promise<Record<string, unknown>> => {
      const
         assertion = await clientAssertion(config, tokenUrl),
         res = await fetch(tokenUrl, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
               ...grant,
               client_id: config.clientId,
               client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
               client_assertion: assertion
            })
         }),
         body = await res.json().catch(() => undefined) as Record<string, unknown> | undefined
      if (res.ok && body) return body
      throw Object.assign(new Error(message), {
         code,
         ...(body && { error: body.error, error_description: body.error_description })
      })
   }
