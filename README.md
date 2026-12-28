# Akeed · أكيد

Reads supplier invoices from photos (Arabic, English, ١٢٣ and 123), marks every doubtful number in
yellow instead of saving it quietly, and exports the approved ones to Excel.

| Folder | What it does |
|---|---|
| `backend/` | Accounts, shops, invoices, corrections, approval, Excel. Has the database. |
| `ai/` | Photo in, values and yellow marks out. No database. Only `backend/` may call it. |
| `ai/evaluation/` | The test invoices, and the script that measures the reading. |

Both follow the same layers: `presentation` (API) → `application` (rules) → `infrastructure`
(database, files), wired together in `core/registry.py`. `application` holds only `dtos`,
`iservices` (what a service offers) and `services` (how it does it).

## Start it

Once: add the missing lines of `.env.example` to `.env`, then

```bash
docker compose up -d --wait
cd backend && uv sync && uv run alembic upgrade head
cd ../ai && uv sync
```

Each time, in two terminals:

```bash
cd ai && uv run uvicorn app.main:app --port 8001
```

```bash
cd backend && uv run uvicorn app.main:app --port 8000
```

Then open http://127.0.0.1:8000/docs. Register a shop, copy the `access_token`, press **Authorize**,
paste it, and upload an invoice from `backend/guest_samples`.

## What is not in git

- **Customers' photos** go to a private Cloudflare R2 bucket, or to `uploads/` while the `R2_...` lines
  of `.env` are empty. Use another bucket for the live app than for your own computer.
- **The test photos** are in the same bucket. On a new computer:
  `cd backend && uv run python -m scripts.evaluation_photos download` (`upload` sends new ones).
- **The test answers and the results of each try** stay on our computers. Final results go in
  `ai/evaluation/final_results/`, and that folder is in git.

The only pictures in git are the three invented invoices of the guest page.

## The path of an invoice

`reading` → `needs_check` (something is yellow) or `ready` → `approved` → Excel. If the reading
fails it becomes `failed`: read it again, or type the values.

- The model reads each photo twice, with two different prompts. A part is yellow if the two reads
  differ, the numbers do not add up, or a value could not be read. A lira total beside dollars is
  also yellow if it is too small, because a model can take ١٤٬٩٠١٬٧٥٠ for 14901.75.
- A yellow part is answered by changing the value or by confirming it. A changed value is checked
  again.
- An invoice with an open question can never be approved, and only approved ones reach Excel.
- `possible_duplicate_of` lists invoices of the same shop that look like the same one: the same total
  and currency, and either the same number or the same supplier and date. Once one copy is approved,
  the other is blocked until you delete it or answer `not_duplicate_of`.

## Signing in

- **Password:** `/auth/register`, then `/auth/login`.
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
  `.env`). A day starts at 08:00 UTC, when Google's free key has its new reads.
- **`saved: true`:** the total of the day is used up or the AI did not answer, so the sample shows
  the reading we kept. Say so on the page. An own photo gets an error instead.
- **The frontend's server** must send `X-Client-IP` (the visitor's address) with `X-Internal-Key`.
  Without them, all its visitors count as one address.
- The samples are invented. `backend/scripts/make_guest_samples.py` makes them; run its `readings`
  again when the prompts or the model change.

## When something goes wrong

- **The first model fails** (daily limit, down, too slow, unusable reply): the next one in
  `VISION_MODELS` reads the whole invoice. The order is Gemini 3.8 Flash, Gemini 3.5 Flash-Lite, Groq.
  The first has 140 seconds, or 40 when a guest is waiting, and the others share what is left.
  `invoices.ai_model` says which one did. The fallbacks are not evaluated on the 100 yet.
- **Alerts:** warnings and errors of both services go to Discord, grouped, so a repeating problem is
  two messages and not two hundred. They never carry invoice data.

## Test it

```bash
cd ai && uv run pytest
```

```bash
cd backend && TEST_DATABASE_URL=postgresql://akeed:akeed@127.0.0.1:5433/akeed_test uv run pytest
```

No test calls a real model, Google, Discord or R2. Without `TEST_DATABASE_URL`, the database tests are skipped.

## Good to know

- Google's **free** tier may use what it receives to improve its products, and people may review it.
  Send it only the invented invoices of this project, never a real client's. Guests can upload any
  photo, and it goes to the same key: use a paid key if that should not happen.
- Not tested yet: handwriting, lira totals, and real photos.
