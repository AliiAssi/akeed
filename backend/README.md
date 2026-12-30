# The API

How invoices, sign-in and guests work, for whoever works on the API or the website. How to start it and
how it goes live is in the [main README](../README.md).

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
