# Akeed · أكيد

Reads supplier invoices from photos (Arabic, English, ١٢٣ and 123), marks every doubtful number in
yellow instead of saving it quietly, and gives the approved ones to the website for Excel.

| Folder | What it does |
|---|---|
| `backend/` | The API: accounts, shops, invoices, corrections, approval, guests. Has the database. |
| `ai/` | Photo in, values and yellow marks out. No database and no address: only `backend/` can call it. |
| `frontend/` | The website, in Arabic and English: the public pages, and the pages for shops and accountants. Not online yet. |
| `ai/evaluation/` | The test invoices, and the script that measures the reading. |
| `shared/` | What they all need: the invoice, exact money, the maths of the yellow marks, and what an answer changes. |

Both services follow the same layers: `presentation` (API) → `application` (rules) →
`infrastructure` (database, photos, queue), wired together in `core/registry.ts`. `application` holds
only `dtos`, `iservices` (what a service offers) and `services` (how it does it).

It is TypeScript on Cloudflare's free plan: Workers, D1 (database), R2 (photos) and Queues.

```
frontend → backend → D1, R2
              ↓ queue, three at a time
           backend → ai → Gemini 3.8 Flash → Flash-Lite → Groq
```

## Start it

You need Node 22. Once: `npm install`, and add the missing lines of `.env.example` to `.env`. Then:

```bash
npm run dev
```

The API is on http://localhost:8787, with its own database and photos on your computer. The models
are the real ones and use up their free reads.

```bash
npm run dev -w frontend
```

The website is on http://localhost:5173. Trying Akeed, signing in and everything after it need the API.

- `app/about/results.json`: the number of the accuracy page. Fill it in only from a final result, and only with the
  model that reads for our users. When that model changes, test again and change it.
- `app/about/privacy.tsx`: everything there must be true. When something changes, change the page and its date.
- `app/contact.ts`: the address to write to. While it is empty, no page shows one.

```bash
npm run check
```

runs all tests and checks the types. No test calls a real model, Google, Discord or Cloudflare.

## Going live

Every push to `main` runs the checks, then updates the database, `ai/` and `backend/`, and asks the
API if it is well (`.github/workflows/deploy.yml`). To undo a release, `git revert` it and push.

- Database changes are new files in `backend/migrations/`. Never edit one that is already live.
- The keys stay in Cloudflare. After changing one in `.env`, send it with `npm run secrets`.
- Never lose or change `PASSWORD_PEPPER`: every password would stop working.
- Workers, D1 and Queues stop at the free limits and never charge. R2 could, above 10 GB of photos.
- A request may use 10 ms of computing time. That is why photos are limited to 700 KB and why
  passwords use PBKDF2 (`PASSWORD_ROUNDS`, which can be raised later).

## What is not in git

- **Customers' photos** are in the private R2 bucket `akeed-live`.
- **The test photos** are in another private bucket. On a new computer:
  `npm run evaluation-photos -w ai download` (`upload` sends new ones).
- **The test answers and the results of each try** stay on our computers. Final results go in
  `ai/evaluation/final_results/`, and that folder is in git.

The only pictures in git are the three invented invoices of the guest page.

## The path of an invoice

`reading` → `needs_check` (something is yellow) or `ready` → `approved` → Excel. If the reading
fails it becomes `failed`: read it again, or type the values.

- **Photos** are JPEG or PNG, up to 700 KB. What a phone hides in them, such as the place, is taken
  out. The website shrinks photos, turns them upright, and makes pictures of PDFs.
- A photo sent again with the same `Idempotency-Key` header is the same invoice, so nothing is saved
  twice when the internet cuts.
- The model reads each photo twice, with two different prompts. A part is yellow if the two reads
  differ, the numbers do not add up, or a value could not be read. A lira total beside dollars is
  also yellow if it is too small, because a model can take ١٤٬٩٠١٬٧٥٠ for 14901.75.
- A yellow part is answered by changing the value or by confirming it. A changed value is checked
  again.
- An invoice with an open question can never be approved, and only approved ones are exported.
- `possible_duplicate_of` lists invoices of the same shop that look like the same one: the same total
  and currency, and either the same number or the same supplier and date. Once one copy is approved,
  the other is blocked until you delete it or answer `not_duplicate_of`.
- `GET /shops?month=2027-01` counts each shop's invoices of the month: received, approved, ready,
  needs_check, failed and reading.
- `GET /shops/{id}/export?month=2027-01` gives the rows and the totals of a month, one total for each
  currency. The website makes the Excel file from it.
- Amounts are exact text, such as `"38.3"`, so no digit is lost.

## Signing in

- **Password:** `/auth/register`, then `/auth/login`. After 10 wrong passwords, one waits 15 minutes.
- **Google:** the page sends the token of Google's button to `/auth/google`. A new person gets
  `signup_needed`; ask "shop or accountant?" and send the same token again with `role` (and
  `shop_name`). `/auth/config` gives the page the client ID.
- If the email already has a password account, its Google owner takes it over: the password, the
  older sign-ins and the shop's accountants are removed. Anybody can type an email, but only its
  owner can open it with Google.

## Guests

Anybody can try the tool without an account: three sample invoices, or their own photo.

1. `GET /guest` gives a `guest_token`. The page keeps it and sends it back as `X-Guest-Token`.
2. `POST /guest/samples/{1-3}/read` or `POST /guest/read` answers with the values and the yellow
   marks. This takes a while, because the AI reads it live.

- **Nothing is stored:** not the photo, not the values. We only keep today's counts, without
  readable IP addresses.
- **Limits a day:** 5 per browser, 15 per IP address, 8 for all guests together (`GUEST_...` in
  `backend/src/core/config.ts`). A day starts at 08:00 UTC, when Google's free key has its new reads.
- **`saved: true`:** the total of the day is used up or the AI did not answer, so the sample shows
  the reading we kept. Say so on the page. An own photo gets an error instead.
- The samples are invented. `backend/scripts/make-guest-samples.ts` makes them; run its `readings`
  again when the prompts or the model change.

## When something goes wrong

- **The first model fails** (daily limit, down, too slow, unusable reply): the next one in
  `VISION_MODELS` (`ai/wrangler.toml`) reads the whole invoice. The first has 140 seconds, or 40 when
  a guest is waiting, and the others share what is left. `invoices.ai_model` says which one did. The
  fallbacks are not evaluated on the 100 yet.
- **A read that stops in the middle** becomes `failed` a few minutes later, and can be read again.
- **Alerts:** warnings and errors go to Discord, at most one every 15 minutes for the same problem.
  They never carry invoice data. The logs are in Cloudflare, under Workers.

## Good to know

- The free Gemini key reads about 10 invoices a day with the best model, for shops and guests
  together. After that, the fallbacks read.
- Google's **free** tier may use what it receives to improve its products, and people may review it.
  This is known and accepted for the photos of shops and guests. A paid key changes that.
- Final test of 30 December 2026: 1 of 100 invoices had a wrong number that Akeed did not mark, with
  Gemini 3.8 Flash. The fallbacks were not tested on the 100.
- Not tested yet: handwriting, lira totals, and real photos.
