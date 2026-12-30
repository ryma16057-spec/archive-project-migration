<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

«وردية الدهابة» — Arabic RTL app for gold-mine shifts, migrated from a Netlify/Drizzle project.

- All user-facing text is Sudanese-flavoured Arabic, RTL, dark-only black/gold theme (tokens in `src/styles.css`). Why: carried over from the original app.
- Foreman sign-up is open to anyone, so every foreman-side read and write is filtered by the signed-in foreman's account (shifts, stakeholders, notifications, push subscriptions). Why: foremen are strangers to each other.
- Sign-in is app-built (phone + password, one `accounts` row per phone, for foreman, worker and partner; older stakeholders may still sign in by a generated code), not Lovable Cloud auth. Why: users have no email. Rules live in `src/lib/credentials.ts`; hashing, attempt limits and the httpOnly cookie session in `src/lib/auth.server.ts`.
- Every table is closed to the browser (RLS on, no policies, no anon/authenticated grants). Read and write only in `src/lib/*.server.ts` with `supabaseAdmin`, after `getSession(request)`. Why: the database cannot tell who signed in with an app-built session.
- The screens call `/api/*` server routes (`src/routes/api/*.ts`, thin files that dynamic-import `src/lib/api.server.ts`) and poll `/api/state`. POST handlers accept only JSON bodies. Why: keeps the original API contract and blocks cross-site form posts.
- Web push uses `@block65/webcrypto-web-push`, never the Node `web-push` package. Why: server code runs on a Worker runtime. Send at most 6 pushes at a time.
- `public/sw.js` is a push-only worker with no caching; do not add offline caching to it.
- A worker or partner account links to many shifts or foremen through rows (`workers.account_id`, `stakeholders.account_id`); the session never holds a shift. Every per-shift or per-foreman request names the shift or link and the server checks that the row belongs to the session's account. Why: one person works with many foremen, and nobody may see another person's list.
- A row a foreman adds by phone (worker or partner) is linked to the account when that phone signs in. Why: foremen add people before they register.
