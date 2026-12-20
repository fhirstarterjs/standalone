/** Resolves SMART authorize/token endpoints for an issuer, coalescing concurrent lookups per iss+client */
export const discover = async (iss: string, clientId: string): Promise<{ authorize: string, token: string }> => {
   const
      key = `${iss}|${clientId}`,
      hit = cache.get(key)
   if (hit) return hit
   const pending = resolve(iss).catch(e => {
      cache.delete(key)
      throw e
   })
   cache.set(key, pending)
   return pending
}

const
   cache = new Map<string, Promise<{ authorize: string, token: string }>>(),

   fail = (msg: string): never => {
      throw Object.assign(new Error(msg), { code: "discovery_failed" as const })
   },

   resolve = async (iss: string) => {
      const res = await fetch(`${iss.replace(/\/+$/, "")}/.well-known/smart-configuration`, {
         headers: { accept: "application/json" }
      }).catch((e: unknown) => fail(e instanceof Error ? e.message : "network failure"))
      res.ok || fail(`discovery returned ${res.status}`)
      const body = await res.json().catch(() => fail("invalid discovery response"))
      return body.authorization_endpoint && body.token_endpoint
         ? { authorize: body.authorization_endpoint as string, token: body.token_endpoint as string }
         : fail("discovery missing endpoints")
   }
