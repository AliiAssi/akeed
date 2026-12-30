# Akeed · أكيد

For small shops in Lebanon and their accountants. Akeed reads supplier invoices from photos (Arabic,
English, ١٢٣ and 123), marks every doubtful number in yellow instead of saving it quietly, and gives
the approved ones to the website for Excel.

**[Open Akeed](https://akeed.pages.dev)**

**Accuracy:** on 100 computer-made invoices, 99 totals were right, and 1 invoice had a wrong number that was not marked ([Gemini 3.8 Flash, 30 December 2026](ai/evaluation/final_results/2026-12-30-gemini-3.8-flash.md)).

| Home | A question, in Arabic |
|---|---|
| ![Akeed home page: is this a 6 or a 9?](docs/images/akeed-home.jpg) | ![Akeed asks in Arabic about a line that does not add up, next to the invoice](docs/images/akeed-arabic-question.jpg) |

The invoice in the picture is invented.

| Folder | What it does |
|---|---|
| [`backend/`](backend/README.md) | The API: accounts, shops, invoices, corrections, approval, guests. Has the database. |
| `ai/` | Photo in, values and yellow marks out. No database and no address: only `backend/` can call it. |
| `frontend/` | The website, in Arabic and English: the public pages, and the pages for shops and accountants. |
| [`ai/evaluation/`](ai/evaluation/README.md) | The test invoices, and the script that measures the reading. |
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
are the real ones: a read uses up a free read, or costs about 2 cents with a paid key.

```bash
npm run dev -w frontend
```

The website is on http://localhost:5173. Trying Akeed, signing in and everything after it need the API.

- `UNMARKED` in `app/home/home.tsx`: the test result on the home page. Fill it in only from a final result, and only
  with the model that reads for our users. When that model changes, test again and change it.
- `app/about/privacy.tsx`: everything there must be true. When something changes, change the page and its date.
- `app/contact.ts`: the address to write to. While it is empty, no page shows one.

```bash
npm run check
```

runs all tests and checks the types. No test calls a real model, Google, Discord or Cloudflare.

## Going live

Every push to `main` runs the checks, then updates the database, `ai/`, `backend/` and the website
(`.github/workflows/deploy.yml`). To undo a release, `git revert` it and push.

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

The only pictures in git are the three invented invoices of the guest page and the two pictures above.

## When something goes wrong

- **The first model fails** (daily limit, down, too slow, unusable reply): the next one in
  `VISION_MODELS` (`ai/wrangler.toml`) reads the whole invoice. The first has 140 seconds, or 40 when
  a guest is waiting, and the others share what is left. `invoices.ai_model` says which one did.
- **A read that stops in the middle** becomes `failed` a few minutes later, and can be read again.
- **Leftovers:** every night, photos that no invoice has, old guest codes and old wrong-password counts
  are deleted (`backend/src/application/services/cleanup-service.ts`). Invoices and their photos never are.
- **Alerts:** warnings and errors go to Discord, at most one every 15 minutes for the same problem.
  They never carry invoice data. The logs are in Cloudflare, under Workers.
