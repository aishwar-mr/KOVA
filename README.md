# KOVA | Scan. Trace. Reclaim.

KOVA is a prototype of a Smart Fibre Recovery System that I am building for Indian mattress and soft-furnishing makers. It gives each product a digital passport (a QR code on the label), measures the energy and carbon behind it in the factory, and, in simulation so far, follows the product after sale so its fibre can be recovered at end of life.

**Live demo:** https://aishwar-mr.github.io/KOVA/ (the app needs a sign-in; see [Accounts](#accounts))

Everything in the demo runs on **synthetic sample data** for a fictitious foam and mattress plant (about 550 t foam and 7,500 queen mattresses a month). Its plant totals are calibrated to Sheela Foam's published BRSR FY 2024-25 intensities and its end-of-life figures to the Mattress Recycling Council's 2023 LCA (see DATA.md); none of it is real plant data.

## Why I built it

A mattress plant knows its electricity bill but rarely knows what a single batch costs in energy and carbon, and almost no maker knows where a mattress is ten years later. India has no mattress take-back rule that I could find, but buyers, exporters and regulators are asking more questions about footprint and recovery. I wanted one tool that answers three questions with the same data: what did this batch cost in energy and carbon, what is in this product and what should the buyer know, and where did it end up.

## What it does

| Area | What I built |
|---|---|
| **Dashboard** | Factory footprint as Scope 1 + 2 (the GHG Protocol way), with Scope 3 shown apart and never added. Energy by source in kWh, carbon by process stage and by product, filters for machine, shift, job and period. |
| **Process view** | The route a mattress takes through the plant, machine by machine, with energy and carbon at each step. |
| **Product LCA** | Per-batch cradle-to-gate carbon footprint (one mattress at the factory gate) from the bill of materials, metered process energy and allocated site overhead, with a circularity block (pre- and post-consumer recycled content, recoverable share), biogenic carbon reported apart and an end-of-life estimate. Climate change only; not an ISO 14044/14067 conformant study. Every factor carries a status tag: Indian, international stand-in or placeholder. |
| **Energy audit** | Per process and per batch: energy against a sample benchmark, motor loading, findings with possible causes, and a printable summary. |
| **Passport** | A public consumer view (flammability, take-back, care and warranty) and a fuller manufacturer view, reached by two QR codes per mattress. The label saves as a PDF; the QR saves as PNG or SVG. My tests decode the QR codes to prove they scan. |
| **Afterlife tracking (simulated)** | A registry and map of sold units with a tag, last-seen positions, movement alerts, "track now", collected state, and a consent model (see below). |
| **AI feedback** | A written summary with ranked recommendations, and an Ask tab. Answers come from the plant figures plus a library of sourced references, written by models on a server. |
| **Data input** | Three ways in: file upload (CSV, Excel, PDF tables), a sensor JSON feed, and manual entry by an operator that an admin approves. |
| **Roles** | Admin, manufacturer and operator, each with their own pages. The consumer passport is public. |

## How the numbers work

- **Scopes.** The factory footprint is Scope 1 + 2. Materials, freight and commuting are Scope 3, shown beside it and never summed into it. A product footprint does include materials.
- **Energy** is converted to kWh with each fuel's calorific value (piped natural gas 10 kWh per SCM, diesel 9.94 per litre, LPG 13.14 per kg).
- **Emission factors** are labelled by how far I trust them. Indian factors: CEA grid 0.675 kg per kWh and a BEE diesel figure. International stand-ins: IPCC gas, DESNZ LPG and water, EUROPUR foam, ecoinvent polyester. Placeholders: ticking, coir, nonwoven, adhesive, LDPE, freight, commute. The full table and its limits are in [DATA.md](DATA.md).
- **Benchmarks** in the machine file are invented samples. The only real references are the sourced passages in the AI knowledge base (below).

## How the AI feedback works

The browser never holds a model key. A Supabase Edge Function does the work.

1. **Sign-in.** Only a signed-in admin or manufacturer can use it. Rate limit: 30 runs an hour per account.
2. **Retrieval.** It embeds the question with Gemini and finds the closest passages in a knowledge base of sourced references (BEE, DOE, IPCC, GHG Protocol, EUROPUR, Sheela Foam's BRSR, the MRC recycling LCA, GS1 Digital Link, schema.org, DPDP Act, BIS and others). If embedding fails it falls back to full-text search.
3. **Three models with fallback.** Groq first, then Gemini, then OpenRouter. Each gets one retry, and a provider that keeps failing is skipped for 60 seconds. If all three fail the page still shows the rule-based findings from the readings.
4. **Reflection.** One model writes, a different model reviews against the figures and sources, and the writer revises. Up to 4 rounds for the Summary, 2 for Ask. A separate check rejects any number in the answer that is not in the inputs (within 1%).
5. **Honesty.** Answers cite sources as [S1]. If the figures and sources do not cover a question, the model is told to say so. Anything the review could not verify is flagged on screen.

Every run is logged (models tried, rounds, scores). Data an admin approves or imports on the website is saved to the database, and recent readings are given to the model as context.

The knowledge base is [`supabase/knowledge/passages.json`](supabase/knowledge/passages.json). Each passage has its source link and where in the document it comes from. I check each quote and figure against the saved source text with `node scripts/verify-knowledge.mjs`. I did not invent any benchmark. There is an empty `company_benchmarks` table reserved for a plant's own targets, which the model reads first once it has rows.

## Consent and tracking

Customer consent for tracking is collected offline: a signed letter in the store, or an email reply after an online purchase. It is never collected on this website. The admin portal records the channel, status (opted in, opted out, awaiting reply), the letter version and the tag's device ID. With no opt-in, no location is recorded or shown. An opt-out deletes the location history and keeps only the count. I wrote this around the intent of India's DPDP Act (notice, specific consent, easy withdrawal, erasure), but I am not a lawyer, and a real launch needs a legal review.

The tag is an ESP32-S3 broadcasting through Google Find Hub, which I confirmed working on 2026-12-08. The sample positions on the tracking page are simulated. The one physical tag is assigned to `KV-COIR-202603-0002`: pressing **Simulate movement** on that row asks a helper on the computer that holds the Google keys for the tag's latest report, then checks again every minute while the page is open. The helper starts with `npm run dev` when [GoogleFindMyTools](https://github.com/leonboe1/GoogleFindMyTools) is set up in `~/kova-tracker` and the tracker ID is saved in `~/kova-tracker/tag-id`. The position is kept only in that browser. A box for pasting a device report also remains. There is no motion or sleep trigger yet, so the tag broadcasts all the time and needs USB power, not a coin cell.

## Architecture

    Browser (React + Vite, GitHub Pages)
      |-- static sample data: public/data/*.csv  (public to anyone)
      |-- Supabase Auth: email + password, sign-ups closed, role from a profiles table
      '-- Supabase Edge Function `ai`
            |-- Postgres + pgvector: knowledge_chunks, submissions, company_benchmarks, ai_runs
            '-- Groq -> Gemini -> OpenRouter  (keys are Supabase secrets, never in this repo)

- **Frontend:** React, Vite, hash routing, Chart.js, Leaflet with OpenStreetMap tiles, `qrcode`, a hand-written PDF writer for the label.
- **Backend:** Supabase (Postgres, pgvector, Auth, Edge Functions). Schema in [`supabase/migrations/`](supabase/migrations/).
- **Hosting:** GitHub Pages, deployed by GitHub Actions on every push to `main`.

## Accounts

The app needs a sign-in. I create the three accounts (admin, manufacturer, operator) in the Supabase dashboard and sign-ups are closed. I do not publish credentials. If you want to try it, ask me. The consumer passport pages (`#/p/<serial>`) are public.

## Run it yourself

    npm install
    npx playwright install chromium   # once, for the browser check
    npm run dev                       # local preview at /app/
    npm test                          # unit tests
    npm run build && npm run check    # headless browser check at 1280 and 360 px
    npm run data                      # regenerate the sample data (deterministic)

To use your own backend you need a Supabase project, the three model keys as secrets (`supabase secrets set --env-file supabase/.env`; copy `supabase/.env.example`), `supabase db push`, `supabase functions deploy ai --no-verify-jwt`, and `node scripts/load-knowledge.mjs` with an admin account to load the passages. The Supabase URL and publishable key in `src/auth/auth.js` point to my project; change them for yours. The publishable key is designed to be public. The secret key and model keys must never be committed.

## How I test

- **Unit tests** (`npm test`): the ledger and scope maths, factors, validation, the passport and label files (including decoding the QR), tracking and consent rules, the AI fallback chain, circuit breaker, reflection loop and number check, and the row-cleaning rules for the database.
- **Browser check** (`npm run check`): a headless run at desktop and phone width through every page and role, including sign-in, approvals across browsers, label downloads, and the AI page. **It mocks Supabase**, so it proves the pages work, not that my live backend does.
- **Golden-question evaluation** (`node scripts/eval-ai.mjs`): 25 questions in [`supabase/knowledge/golden.json`](supabase/knowledge/golden.json), each with the sources a good answer should draw on. It calls the live AI function and scores every answer: the right source was retrieved and cited, no number appears that is not in the inputs, the review did not flag it, and, for the 3 questions my library cannot answer (a mattress price, the CEA grid factor, boiler efficiency), the answer says so and cites nothing. It needs an account password, so it is a script I run, not part of CI. The scoring logic itself is unit tested.
- **CI:** every push runs the unit tests and the browser check before it deploys.

## What I have not done, and the limits

- All data is synthetic. Sample benchmarks are invented. Several emission factors are international stand-ins or placeholders and say so in the app.
- I have no CEA grid-factor passage or BEE guide-book benchmarks in the knowledge base yet, because those sites were not reachable when I collected sources. Compressor and oven benchmarks are thin until I add them.
- The AI backend is deployed and I have run it end to end with real Groq, Gemini and OpenRouter calls, but it has had only a few runs so far. Treat its answers as drafts to check. Model names retire, so I keep them as overridable secrets.
- The figures sent with an AI question come from the signed-in browser, not the database. The number check proves the answer matches those inputs, not that the inputs are true.
- "Reset demo data" also wipes the shared demo entries in the database. I marked that as a shortcut to remove before any real plant data goes in.
- Everything in `public/data/` is downloadable by anyone, because the site is static. Sign-in protects the AI, the database and writes, not those files.
- Tracking is simulated. I have not tested a phone scan of the printed label or a paper print.
- The map shows OpenStreetMap tiles, which may not match India's official border depiction.
- I have made no compliance claim: no BEE, DPDP or BIS certification, and no tamper-proof records. Browser storage is editable.

## What I plan next

1. Add the CEA and BEE sources, and company benchmarks per plant.
2. Run the golden-question evaluation after every prompt or model change, keep the scores over time, and grow the question set.
3. Build the remaining three product categories: sofas and upholstery, curtains and draperies, carpets and institutional.
4. Tracking hardware: a motion and sleep trigger, the Apple route, automatic Google re-registration, and merging both broadcasts into one firmware.
5. Real telemetry ingestion, email, SMS and WhatsApp notices, and a legal review of consent before any real customer data.

## Repository map

| Path | What is in it |
|---|---|
| `src/demo/` | The app pages: dashboard, analytics, audit, LCA, process, AI, approvals, data input |
| `src/lca/`, `src/data/` | Footprint engine and the data model, validation and file readers |
| `src/passport/`, `src/track/` | Passport, QR and label files; tracking and consent |
| `src/ai/`, `src/auth/` | AI client and sign-in |
| `supabase/` | Migrations, the `ai` edge function, the knowledge passages |
| `scripts/` | Sample data generator, knowledge loader and verifier |
| `check.mjs` | The headless browser check |
| `DATA.md` | Data formats, factors table and the limits of the numbers |

## Credits and sources

Reference passages come from the Bureau of Energy Efficiency (India), the US Department of Energy, the IPCC 2006 Guidelines, the GHG Protocol, EUROPUR / PlasticsEurope, ICRC, Sheela Foam (BRSR 2024-25), the Mattress Recycling Council (California recycling LCA, 2023), two peer-reviewed reviews of digital product passports (Psarommatis & May, 2026; Fares et al., 2025), the GS1 Digital Link standard and GS1 Web Vocabulary, schema.org, the Bureau of Indian Standards and the Government of India (DPDP Act 2023, Plastic Waste Management Rules). Each passage in the knowledge base links to its source. The earlier karbon_shunya project by shaunakwa was a reference only; nothing from it is merged.
