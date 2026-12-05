# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project

Website + admin panel for "Çocuklar Üşümesin" (a Turkish charity): public donation flow (cart of products or cash amount → IBAN payment → donor info → thanks), help/refund request forms, and an AI-driven Instagram/Facebook DM & comment assistant. The UI, identifiers, comments and commit messages are all in **Turkish** — keep new code consistent with that (e.g. `hata`, `ayarlariOku`, `yoneticiDogrula`). Deployed on Vercel.

## Commands

- `npm run dev` — dev server (Turbopack)
- `npm run build` — production build (also the main type check; there is no separate `tsc` script)
- `npm run lint` — ESLint (`eslint-config-next` core-web-vitals + typescript)
- There is no test suite. The DM assistant can be exercised without touching Instagram through the admin panel's test chat (`POST /api/instagram-webhook/test`, admin-auth required; sends nothing to Instagram and writes nothing to the CRM).

## Stack notes

- Next.js 16 / React 19 with `cacheComponents` and `partialPrefetching` enabled (`next.config.ts`). Per AGENTS.md, read `node_modules/next/dist/docs/` before using Next APIs — they differ from older versions.
- Tailwind CSS v4 via `@tailwindcss/turbopack` loader; FontAwesome icons.
- Path alias `@/*` → repo root.
- Env vars: see `.env.example`. Server code needs `SUPABASE_SERVICE_ROLE_KEY`; DM-related keys (OpenRouter, Instagram, ManyChat) may alternatively be stored via the admin panel, and **panel values take precedence over env** (`etkinAnahtarlar()` in `lib/dmStorage.ts`).

## Architecture

### Supabase access — two clients, strict split
- `lib/supabaseClient.ts`: anon client, used by client components for public reads only.
- `lib/server/supabaseAdmin.ts` (`supabaseAdminOlustur()`): service-role client for route handlers only. Returns `null` if the key is missing (never falls back to anon). Uses `cache: "no-store"` fetch so data is always fresh.
- RLS (`supabase/guvenlik.sql`) makes `yardim_talepleri`/`iade_talepleri` insert-only for anon, and `bagis_gizli_bilgiler` (real names of anonymous donors) server-only. Any read of sensitive data must go through an API route with the admin client.
- Schema reference: `supabase/veritabani_semasi.md` / `.json` — check before writing queries.

### Admin API
- Every `app/api/admin/*` route calls `yoneticiDogrula(req)` (`lib/server/adminYetki.ts`): validates the `Authorization: Bearer <supabase access token>`, requires a row in `public.profiles`, and returns the service-role client (or a ready `NextResponse` error — check with `instanceof NextResponse`). Use the `hata()` / `govdeOku()` helpers from the same file.
- Client side calls these via `adminIstek()` in `lib/adminApi.ts`, which attaches the session token and throws `YetkiHatasi` on 401/403.
- Admin UI: `app/admin/page.tsx` → `components/admin/*`; DM assistant UI at `app/admin/dm-asistani` → `components/admin/dm/*`.

### Public donation flow
- `app/page.tsx` switches between `HizliGorunum` and `SepetGorunumu` (cart mode, triggered by `?destek` / `?hikaye` / `?sepet` and persisted in sessionStorage).
- Step state lives in `lib/useBagisAkisi.ts`; steps in `components/bagis/*`.
- `POST /api/bagis` validates and inserts server-side (`lib/server/bagisDogrulama.ts`); anonymous donors are shown as initials while the real name goes to `bagis_gizli_bilgiler`. It returns an HMAC edit token (`lib/server/duzenlemeToken.ts`, 24h) that `/api/bagis-duzenle` accepts so donors can edit their own entry.

### DM & comment assistant
- **Storage:** no SQL tables — all DM data (settings, campaigns/"gönderiler", contacts CRM, per-contact messages, learned memory) is JSON in the private Storage bucket `sistem-ozel` under `sistem/…`, read/written by `lib/dmStorage.ts`. Never write secrets or private messages to the public buckets. Settings carry a schema version (`AYAR_SURUMU`) and are auto-upgraded on read.
- **Entry points:** `app/api/instagram-webhook` (Meta webhook; verifies `X-Hub-Signature-256` if `INSTAGRAM_APP_SECRET` is set) and `app/api/manychat` (ManyChat External Request, protected by a secret; Instagram and Facebook Messenger channels). Both respond quickly and do the work in `after()`, with `maxDuration = 180`.
- **Brain:** `lib/dmBeyin.ts` — `gelenIsle()` is the single decision path shared by webhook, ManyChat and the panel test chat. It builds the prompt (recent history, active campaigns, learned memory, live site data), calls OpenRouter (`openrouterCagir`, default model `VARSAYILAN_MODEL`), parses hidden `[[...]]` tags from the model output (`ciktiyiAyristir`; tags may be unterminated if output was cut), handles "support signals" (heart/emoji/"ben"/"+" → donation info when a donation campaign is active), receipt (dekont) detection for images/PDFs, and handoff to a human (`INSANA_DEVRET`). Admin replies sent from Instagram are echoed back and learned (`adminEchoIsle`, `yoneticiCevabiniOgren`).
- **Sending:** `lib/dmGonderim.ts` — Instagram Graph API and ManyChat sendContent; handles the 24h messaging window (HUMAN_AGENT retry only for admin-sent messages) and splits IBAN/recipient into separate messages for easy copying.
- **Help matching:** `lib/dmYardimEslestirme.ts` shares matching help applications (by city) with people who want to help in person, with per-person limits.
