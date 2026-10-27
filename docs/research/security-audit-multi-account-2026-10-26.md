# Security audit and review of multi-account (2026-10-26)

Scope: PRs #664, #673 (D373), #707 (D381) and #718 (D385), on main
`bc1ca97b`. Two independent read-only passes: a security audit and an
engineering review. Each finding below cites the code it was read in.

## Security

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Critical | A server added by SSO gets a login token of the main account. The add-account popup gives that server a way back carrying the `state` (`session.tsx`, `addAccountWithSso`). Its SSO page sends the popup on to the SSO of the deployment with the same way back. Synapse, the Chat host in `sso.client_whitelist`, answers at once while the identity provider has a session. The page then posted the token to the added server, which redeems it at the deployment and reads the recovery key at ToM. Login tokens do not name their issuer. | Fixed: `claimLoginToken` asks the deployment first; `/accounts/callback` sits outside the whitelist (`docs/deploy.md`); e2e `multi-account.e2e.ts` |
| 2 | High | The `user_id` a server answers is trusted and keys the account everywhere. A server answering the id of the main account took its place: the worker handed back the running session, wired to the services of the added server. | Fixed: `servesUser` (server part = host, or well-known points there), worker refuses the same id on another homeserver |
| 3 | Medium | The sign-in popup kept its `opener`: the page of the added server could navigate the Chat tab (reverse tabnabbing). | Fixed: `popup.opener = null` |
| 4 | Medium | Every account's homeserver got the push subscription of the browser and the push gateway of the deployment: an added server could push any text as Twake Chat. | Fixed: web push for accounts of the deployment only |
| 5 | Low | `connect-src` allows any `https:`/`wss:` (D385). `script-src 'self'`, `object-src 'none'` and tokens only to https services compensate. | Accepted (D385) |
| 6 | Low | Discovery had no timeout on `/versions` and `/login`; `MAX_ACCOUNTS` was checked per page only. | Fixed: 10 s timeout, the cap counts the stored sessions |
| 7 | Info | Room ids of one account stay in keys shared by all (`folded-spaces`, `folded-sections`, `declined-calls`). The audit also named `twake-chat.notifications`, but that key holds the preferences of the browser, not of an account. | Lifecycle work |

Left after the fix: the SSO of another *added* server (not the deployment)
can be bounced the same way, behind its own confirmation page. OIDC-native
Matrix (MSC3861) closes it: its tokens name their issuer.

Deployments must whitelist the exact callback URLs, not the host
(`docs/deploy.md`): with the host alone, `/accounts/callback` is trusted too
and only `claimLoginToken` stops a bounce to the deployment.

## Engineering review

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Major | An account added again from a second tab made a second device; the vault and the device id disagreed and the first device's keys were orphaned. | Fixed: it joins the session running in the worker |
| 2 | Major | `pageAccounts` is refreshed by an effect: two accounts ending in one render leave a dead account on screen. | Fixed: read from the live accounts of the page |
| 3 | Major | `isSessionValid` is `response.ok`: a 429 or 502 at load forgets the account. | Fixed: a 401 only |
| 4 | Major | No account list across tabs: an account added in another tab neither notifies nor rings here. | Fixed: the worker sends `started` |
| 5 | Major | `ownsWorkplace` needs the `sub` or e-mail localpart of the Twake SSO to equal the Matrix localpart. | Fixed: lenient for the only account of the server; the real identity provider is still to check |
| 6 | Major | A soft logout of a secondary account forgets it and shows only « Add it again ». | Fixed: « Add it again » opens the dialog on the user id |
| 7 | Major | A secondary account that fails to start vanishes without a notice. | Fixed: said like an ended account |
| 8 | Major | The login screen offers the configured homeserver only. | Checked: the stored accounts start again after a sign-in at the deployment, no change |
| 9 | Minor | `isLastAccount` counted the accounts of the tab: one tab signing out unsubscribed the push of the others. | Fixed: counts the deployment accounts of the worker |
| 10–12 | Minor | Twake Space takes the first account, not the active one; per-account keys of phase 5 not done; drafts cleared in one tab only. | Fixed: the active account, per-account keys; drafts stay in the `sessionStorage` of their tab |
| 13 | Minor | D381 only fires for `http://` servers since D385. | Kept: a decision of 2026-10-26 |
| 14 | Minor | No unit test for `session.tsx`, `matrixWorker.ts`, `sharedSession.ts`. | Tests come with each fix |
