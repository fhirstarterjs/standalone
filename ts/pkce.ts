/** Base64url (no padding) token from 32 bytes of crypto randomness */
export const randomToken = () => toB64url(crypto.getRandomValues(new Uint8Array(32)))

/** Base64url (no padding) SHA-256 of a PKCE verifier */
export const s256 = async (verifier: string) =>
   toB64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))))

const toB64url = (bytes: Uint8Array) =>
   btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")
