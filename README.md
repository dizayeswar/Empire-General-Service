# Empire General Service (EGS)

Web dashboards for Empire World departments: cleaning, civil, electrical, HSE, and on-site issue tracking.

**Live site:** https://dizayeswar.github.io/Empire-General-Service/

---

## Departments

| Section | Pages |
|---------|--------|
| **Hub** | `index.html` — login, live stats, department tiles |
| **Cleaning** | `cleaning-dashboard.html` — daily reports, task checklists, monthly report |
| **Cleaning issues** | `civil-issue.html`, `fire-issue.html`, `electric-issue.html` |
| **Civil** | `civil-department.html` — jobs, monthly reports & civil issues (merged desk like Electrical); workers use `civil-issue.html` |
| **Electrical** | `electrical.html` — electrical jobs, field reports & electric issues |
| **Charging Electricity** | `charging-electricity.html` — live charge log (RU, unit, T1/T2, amount, invoice or cause). Nova Pay stays on the laptop robot. |
| **Charge robot** | `charge-robot/` — local NovaSys electricity charge tool (laptop only, not the live site). See `charge-robot/CHARGE-ROBOT.md` |
| **HSE** | `hse-inspection.html` — observation register + action plan, incidents & alarms, safety performance, monthly report (Excel / PDF) |
| **Car Park** | `car-park.html` — security reports wrong parking (photo + plate); apartment gets an automatic WhatsApp warning; portal keeps apartment phones, car plates and a 1st / 2nd / 3rd warning dashboard |
| **Corridor Penalties** | `corridor.html` — cleaning supervisor reports trash / items / dirt in a corridor (photos), CCTV finds the apartment and attaches the clip, the penalty invoice closes the case. Files are in the private bucket `corridor-private`; supervisors see only the status |

---

## Features

- Single login with session across dashboards
- Role-based access (admin / editor / viewer), managed on the **Admin** page
- Per-user project scope for cleaning supervisors
- Per-user section hiding (e.g. hide Analytics)
- Live open-issue counts on the hub
- PWA — install on phone for full-screen use on site
- Offline photo queue — cleaning task photos save without signal, sync later
- Filter memory — search/filters restored when returning to a page (same tab)
- Recycle bin — restore deleted reports and photos
- Dark / light theme

---

## Data storage

Reports, issues, jobs, and users are saved to **Supabase Postgres** through the Edge Function `empire-api` (`EMPIRE_API_URL` in `config.js`). Photos go to **Supabase Storage**; URLs are stored with the rows.

The old Google Sheets + Apps Script backend was retired after the 2026-08-10 cutover. History: **[SUPABASE-DATABASE-MIGRATION.md](SUPABASE-DATABASE-MIGRATION.md)**, **[SUPABASE-MIGRATION.md](SUPABASE-MIGRATION.md)**.

---

## For administrators

See **[DEPLOY.md](DEPLOY.md)** for:

- Redeploying `empire-api` after backend changes
- GitHub Pages frontend updates
- User field reference
- PWA and offline queue notes
- Release checklist

### Quick redeploy reminder

1. If backend changed: `npx supabase functions deploy empire-api --no-verify-jwt --project-ref nobcitpaudeopzfymgzi`
2. Push frontend changes to GitHub `main`
3. Hard refresh the live site

---

## For supervisors

1. Open the live link (or your installed home-screen app).
2. Log in with your username and password.
3. Cleaning-only users go straight to the cleaning dashboard.
4. Multi-department users see the hub and pick a section.
5. On poor signal: confirm task photos anyway — they queue and sync when online.

---

## Project structure

```
assets/           Shared CSS, JS (auth, API, core, issue tracker, PWA, offline queue)
icons/            PWA home-screen icons
config.js         Backend URL (EMPIRE_API_URL) and app version
supabase/         Postgres migration SQL + Edge Function empire-api (the backend)
scripts/          Sheet export, import-to-supabase, smoke tests
*.html            Department dashboards
charge-robot/     Local NovaSys charge robot (Windows laptop only)
DEPLOY.md         Full deployment guide
SUPABASE-DATABASE-MIGRATION.md   Sheets → Postgres cutover runbook
```

---

## Support

Prepared by **Swar Dizayee**.

For access changes, use the **Admin** page. For deployment, see [DEPLOY.md](DEPLOY.md).
