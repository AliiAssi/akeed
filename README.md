# Akeed (أكيد)

[![Deploy](https://github.com/AliiAssi/akeed/actions/workflows/deploy.yml/badge.svg)](https://github.com/AliiAssi/akeed/actions/workflows/deploy.yml)

For small shops in Lebanon and their accountants. Akeed reads supplier invoices from photos (Arabic,
English, ١٢٣ and 123), marks every doubtful number in yellow instead of saving it quietly, and puts
the approved invoices in an Excel file.

**[Open Akeed](https://akeed.pages.dev)** (you can try it without an account)

**Accuracy:** on 100 computer-made invoices, 99 totals were right, and 1 invoice had a wrong number that was not marked ([Gemini 3.8 Flash, 30 December 2026](ai/evaluation/final_results/2026-12-30-gemini-3.8-flash.md)).

| Home | A question, in Arabic |
|---|---|
| ![Akeed home page: is this a 6 or a 9?](docs/images/akeed-home.jpg) | ![Akeed asks in Arabic about a line that does not add up, next to the invoice](docs/images/akeed-arabic-question.jpg) |

The invoice in the picture is invented.

## How a photo is read

1. The website shrinks the photo and turns it upright. A PDF becomes one picture per page.
2. The model reads the photo twice, with two different prompts: once from the top, and once from the
   bottom up, only to check the first.
3. Code, not the model, decides what is doubtful. A part turns yellow when the two readings differ,
   when the numbers do not add up, or when a value could not be read.
4. A person answers each yellow part. An invoice with an open question can never be approved, and only
   approved invoices go into the Excel file.

The rule is in [`shared/src/rules.ts`](shared/src/rules.ts) and
[`flag-rule.ts`](ai/src/application/services/reading/flag-rule.ts).

## Architecture

| Folder | What it does |
|---|---|
| [`frontend/`](frontend/README.md) | The website, in Arabic and English: the public pages, and the pages for shops and accountants. |
| [`backend/`](backend/README.md) | The API: accounts, shops, invoices, corrections, approval, guests. Has the database. |
| [`ai/`](ai/README.md) | Photo in, values and yellow marks out. No database and no address: only `backend/` can call it. |
| [`ai/evaluation/`](ai/evaluation/README.md) | The test invoices, and the script that measures the reading. |
| `shared/` | What they all need: the invoice, exact money, the maths of the yellow marks, and what an answer changes. |

```
frontend → backend → D1 (database), R2 (photos)
              ↓ queue, three at a time
           backend → ai → Gemini 3.8 Flash → Flash-Lite → Groq
```

`backend/` has three layers: `presentation` (API) → `application` (rules) → `infrastructure` (database,
photos, queue). `ai/` needs only `application`. In both, `core/registry.ts` wires the parts together,
and `application` holds only `dtos`, `iservices` (what a service offers) and `services` (how it does it).

Built with TypeScript, React, React Router, GSAP and Hono, on Cloudflare's free plan: Pages, Workers,
D1, R2 and Queues.

## Run locally

You need Node 22. Once: `npm install`, and copy `.env.example` to `.env` and fill it in. Then, in two
terminals:

```bash
npm run dev                  # the API and the AI service: http://localhost:8787
npm run dev -w frontend      # the website: http://localhost:5173
```

The database and the photos are on your computer. The models are the real ones: a read uses up a free
read, or costs about 2 cents with a paid key.

## Tests

```bash
npm run check                # all tests and types
npm test -w backend          # one folder: shared, ai, backend or frontend
```

No test calls a real model, Google, Discord or Cloudflare. How well the model reads is measured apart,
in [`ai/evaluation/`](ai/evaluation/README.md).

## Going live

Every push to `main` runs the checks, then updates the database, `ai/`, `backend/` and the website
([deploy.yml](.github/workflows/deploy.yml)). Other branches and pull requests only run the checks
([ci.yml](.github/workflows/ci.yml)). To undo a release, `git revert` it and push.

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

## License

[MIT](LICENSE), except what others made:

- the [React Bits](https://reactbits.dev) components in `frontend/app/ui/rb/`, under
  [their own license](frontend/app/ui/rb/LICENSE.md)
- the fonts Kufam and Alexandria, under the SIL Open Font License 1.1
- the test invoices, from [KhalfounMehdi/arabic-latin-invoices-synthetic](https://huggingface.co/datasets/KhalfounMehdi/arabic-latin-invoices-synthetic),
  under CC BY 4.0
