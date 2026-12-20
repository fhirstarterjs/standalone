# @fhirstarter/standalone

Plug-and-play SMART on FHIR standalone launch: your app initiates sign-in,
the user picks their provider account, and you get back a flat authorized
handoff (`serverUrl`, `accessToken`, context) that any FHIR library can
spread in. Two modes: a browser public client with PKCE, or a server
confidential client with `private_key_jwt` SSO where tokens never reach the
browser.

## Install

```sh
npm i @fhirstarter/standalone
```

## Browser recipe (framework-free)

Call `connect()` from a sign-in action. It redirects the page to the
provider's authorize endpoint, so the promise never resolves on success:
completion is observed on the callback route, not awaited across navigation.

```js
import { connect } from "@fhirstarter/standalone"

signInButton.onclick = () => connect({
   clientId: "my-public-client-id",
   iss: "https://fhir.example.com/r4",
   redirectUri: "https://myapp.example.com/callback"
})
```

On the dedicated callback route, call `completeRedirect()` exactly once:

```js
import { completeRedirect } from "@fhirstarter/standalone"

const handoff = await completeRedirect()
if (handoff) {
   handoff.serverUrl      // FHIR base
   handoff.accessToken    // bearer token
   handoff.active         // live getter, true while unexpired
   handoff.patient        // when patientContext was requested
}
```

The handoff spreads straight into most FHIR clients:

```js
const client = new SomeFhirClient({ ...handoff })
```

A reload does not end the session. A sessionStorage snapshot restores it:

```js
import { getHandoff, getSession, disconnect } from "@fhirstarter/standalone"

const handoff = getHandoff()   // null when idle or expired
const session = getSession()   // token metadata snapshot, null when idle
disconnect()                   // clears everything this package owns
```

Notes:

- Default scopes are `openid fhirUser`. Add `patientContext: true`,
  `encounterContext: true`, or `offlineAccess: true` to opt in to
  `launch/patient`, `launch/encounter`, or `offline_access`.
- Refresh tokens are memory-only and never persisted.
- Browser mode talks to the provider's token endpoint directly, so the
  provider must allow CORS from your origin.

## Vue

```js
import { useStandalone } from "@fhirstarter/standalone/vue"

const { status, session, handoff, error, signIn, signOut } = useStandalone({
   clientId: "my-public-client-id",
   iss: "https://fhir.example.com/r4",
   redirectUri: "https://myapp.example.com/callback"
})
```

The composable completes the redirect automatically on mount (a no-op on
non-callback URLs), so one hook serves both your app pages and the callback
route. `import "@fhirstarter/standalone/style.css"` if your bundler does not
already handle the scss side-effect.

## React

Same shape from `/react`:

```js
import { useStandalone } from "@fhirstarter/standalone/react"

const { status, session, handoff, error, signIn, signOut } = useStandalone({
   clientId: "my-public-client-id",
   iss: "https://fhir.example.com/r4",
   redirectUri: "https://myapp.example.com/callback"
})
```

## Server SSO (confidential client)

The host adapter owns the application session, cookies, and logout. This
client owns one provider grant per host session and never exposes tokens to
the browser (the browser only ever sees the token-free summary).

```js
import { createServerClient } from "@fhirstarter/standalone/server"

const sso = createServerClient({
   clientId: "my-confidential-client-id",
   iss: "https://fhir.example.com/r4",
   redirectUri: "https://myapp.example.com/sso/callback",
   privateKey: myPrivateKeyJwk,
   kid: "my-registered-kid"
})
```

Sign-in route: store the transaction in the host session, then redirect.

```js
app.get("/sso/sign-in", async (req, res) => {
   const { url, transaction } = await sso.signInUrl()
   req.session.ssoTxn = transaction
   res.redirect(url)
})
```

Callback route: exchange and store the session server-side.

```js
app.get("/sso/callback", async (req, res) => {
   const session = await sso.handleCallback(req.url, req.session.ssoTxn)
   delete req.session.ssoTxn
   req.session.fhir = session
   res.redirect("/")
})
```

Protected route: give the browser the summary, never the session.

```js
app.get("/api/me", (req, res) => res.json(sso.summarize(req.session.fhir)))
```

Refresh respects rotation: store the returned replacement session.

```js
req.session.fhir = await sso.refresh(req.session.fhir)
```

On logout, call `sso.signOut(session)` (best-effort provider revocation),
then clear your own host session as usual.

## Coexisting with @fhirstarter/ehr

Hosts can run both launch modes side by side:

- Route each callback to its owner first. Each package ignores URLs it does
  not own (`completeRedirect()` resolves null on unrelated URLs), so it is
  safe to try both handlers on a shared route.
- An explicit EHR launch (Epic `launch` + `iss` parameters) goes to the EHR
  package, even when a saved standalone session exists. A direct visit uses
  standalone.
- Storage namespaces are independent (`fs-sa:` here vs the EHR package's own
  prefix); neither touches the other's state.
- Never auto-convert an EHR launch failure into a standalone sign-in; that is
  a user decision.
- One active flow per view, and no merging of identities or context between
  the two sessions.

## Error codes

Every failure path throws a `StandaloneError` with a stable `code`:

| Code                | Meaning                                              |
| ------------------- | ---------------------------------------------------- |
| `config_invalid`    | Missing or malformed options                         |
| `discovery_failed`  | SMART/OIDC endpoint discovery failed                 |
| `authorize_denied`  | The user or provider denied the authorization        |
| `callback_invalid`  | Callback malformed or the sign-in attempt expired    |
| `callback_mismatch` | State mismatch or missing code (possible tampering)  |
| `exchange_failed`   | Token exchange rejected or returned no access token  |
| `identity_invalid`  | id_token missing or failed verification              |
| `session_expired`   | The stored session's access token has expired        |
| `refresh_failed`    | No refresh grant, or the refresh request failed      |
| `not_connected`     | An operation needing a session was called while idle |

## Notes

- Epic does not promise refresh tokens to clinician-facing public clients;
  whether `offlineAccess` yields one is registration-dependent.
- The sessionStorage snapshot means any same-origin script running in the
  tab can read the access token. That is the standard public-client
  trade-off; use the server mode when that is unacceptable.
- `aud` is always sent and always equals `iss`.
- The bare `launch` scope (EHR-only) and `online_access` are never sent,
  even if passed in `scopes`.
