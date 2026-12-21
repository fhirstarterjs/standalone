# @fhirstarter/standalone

Plug-and-play SMART on FHIR standalone launch: your app initiates sign-in,
the user signs in using their provider account, and your app gets authorized access.
Choose a browser public client with PKCE or a server confidential client
with `private_key_jwt` SSO.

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
   const client = new SomeFhirClient({
      baseUrl: handoff.serverUrl,
      headers: { Authorization: `Bearer ${handoff.accessToken}` }
   })
   handoff.active         // live getter, true while unexpired
   handoff.patient        // when returned by the provider
}
```

Map the browser handoff to your FHIR client's options. Here, `baseUrl`
sets the FHIR base and `headers` supplies the bearer token.

On reload in the same tab, `sessionStorage` restores unexpired access.
The browser client discards refresh tokens.

```js
import { getHandoff, getSession, disconnect } from "@fhirstarter/standalone"

const handoff = getHandoff()   // null when idle or expired
const session = getSession()   // token metadata, null when idle or expired
disconnect()                   // clears everything this package owns
```

Notes:

- Default scopes are `openid fhirUser`. Add `patientContext: true`,
  `encounterContext: true`, or `offlineAccess: true` to opt in to
  `launch/patient`, `launch/encounter`, or `offline_access`.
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

Both bindings complete the redirect automatically on mount (a no-op on
non-callback URLs), so one hook serves your app pages and the callback
route. Load the packaged stylesheet with
`import "@fhirstarter/standalone/style.css"`.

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

Callback route: build the absolute URL using your app's trusted, fixed origin,
then exchange the code and store the session server-side.

```js
app.get("/sso/callback", async (req, res) => {
   const
      url = new URL(req.url, "https://myapp.example.com").href,
      session = await sso.handleCallback(url, req.session.ssoTxn)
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

On logout, the host must clear the application session. `sso.signOut(session)`
does not currently revoke provider tokens.

## Coexisting with @fhirstarter/ehr

Route each request before loading `@fhirstarter/ehr`. Load it only for
EHR launches and EHR callbacks.

- Use distinct callback routes or track which flow initiated sign-in.
  Run only the matching handler. Do not assume EHR ignores other callbacks.
- An explicit EHR launch (Epic `launch` + `iss` parameters) goes to the EHR
  package, even when a saved standalone session exists. A direct visit uses
  standalone.
- Storage namespaces are independent (`fs-sa:` here); neither package
  touches the other's state.
- Never auto-convert an EHR launch failure into a standalone sign-in; that
  is a user decision.
- One active flow per view, and no merging of identities or context between
  the two sessions.

## Error codes

Package-defined errors use `StandaloneError` with a stable `code`.
Native errors may also propagate.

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

## License

[Kopimi](LICENSE.md)
