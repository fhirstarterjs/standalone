import { createRemoteJWKSet, jwtVerify } from "jose"

const
   jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>(),
   fail = () => Object.assign(new Error("identity verification failed"), { code: "identity_invalid" as const })

/** Verifies an OIDC id_token against the issuer JWKS and returns the authenticated identity. */
export const verifyIdentity = async (
   { idToken, jwksUri, issuer, clientId, nonce, patient }:
   { idToken: string, jwksUri: string, issuer: string, clientId: string, nonce: string, patient?: string }
): Promise<StandaloneIdentity> => {
   jwksCache.has(jwksUri) || jwksCache.set(jwksUri, createRemoteJWKSet(new URL(jwksUri)))
   const { payload } = await jwtVerify(idToken, jwksCache.get(jwksUri)!, {
      issuer,
      audience: clientId,
      algorithms: ["RS256", "RS384", "ES384"]
   }).catch(() => { throw fail() })
   if (typeof payload.sub !== "string" || !payload.sub) throw fail()
   if (typeof payload.iss !== "string" || !payload.iss) throw fail()
   if (payload.nonce !== nonce) throw fail()
   if (payload.azp !== undefined && payload.azp !== clientId) throw fail()
   return {
      iss: payload.iss,
      sub: payload.sub,
      fhirUser: typeof payload.fhirUser === "string" ? payload.fhirUser : undefined,
      patient,
      claims: payload
   }
}
