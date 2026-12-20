import "../../scss/standalone.scss"

import { computed, onMounted, onUnmounted, shallowRef } from "vue"
import {
   completeRedirect, connect, disconnect, getHandoff, getSession, getStatus, onStatus
} from "../../ts/index.js"

/** Vue composable for the redirect-only standalone flow: reactive status,
    session and handoff, with `signIn`/`signOut` actions. Completes the
    redirect automatically on mount (no-op on non-callback URLs). */
export const useStandalone = (options?: StandaloneConnectOptions) => {
   const
      status = shallowRef<StandaloneStatus>(getStatus()),
      handoff = shallowRef<StandaloneHandoff | null>(getHandoff()),
      error = shallowRef<StandaloneError | null>(null),
      session = computed(() => (status.value, getSession())),

      sync = () => {
         status.value = getStatus()
         handoff.value = getHandoff()
      },

      signIn = (extra?: StandaloneConnectOptions) => {
         error.value = null
         connect({ ...options, ...extra } as StandaloneConnectOptions)
            .catch(e => { error.value = e })
      },

      signOut = () => {
         disconnect()
         error.value = null
         sync()
      }

   onMounted(() => {
      const off = onStatus(() => sync())
      onUnmounted(off)
      completeRedirect()
         .then(h => h && (handoff.value = h))
         .catch(e => { error.value = e })
         .finally(sync)
   })

   return { status, session, handoff, error, signIn, signOut }
}
