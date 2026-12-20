/** Writes the pending auth transaction to sessionStorage. */
export const saveTxn = (txn: {
   state: string, verifier: string, nonce: string, iss: string,
   clientId: string, redirectUri: string, scope: string, created: number
}) => {
   typeof window !== "undefined" && sessionStorage.setItem(KEY, JSON.stringify(txn))
}

/** Claims and deletes the stored transaction, returning it only if state matches and it is fresh. */
export const claimTxn = (state: string) => {
   const raw = readRaw()
   if (raw === null) return null
   sessionStorage.removeItem(KEY)
   const txn = parse(raw)
   return !txn || txn.state !== state || txn.created + 600000 < Date.now() ? null : txn
}

/** Returns the stored transaction's state without consuming it. */
export const peekTxnState = () => {
   const raw = readRaw()
   return raw ? (parse(raw)?.state ?? null) : null
}

const
   KEY = "fs-sa:txn",
   readRaw = () => typeof window === "undefined"
      ? null
      : sessionStorage.getItem(KEY),
   parse = (raw: string) => {
      try {
         return JSON.parse(raw) as {
            state: string, verifier: string, nonce: string, iss: string,
            clientId: string, redirectUri: string, scope: string, created: number
         }
      } catch {
         return null
      }
   }
