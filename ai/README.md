# The AI service

Photo in, values and yellow marks out. It has no database and no address: only `backend/` can call it.
How to start it and how it goes live is in the [main README](../README.md).

## One reading

1. The photo goes to the first model twice at the same time, with the two prompts of
   [`prompts.ts`](src/core/prompts.ts). The first reading is the answer, and the second only checks it.
2. [`parser.ts`](src/application/services/reading/parser.ts) turns each reply into an invoice: Arabic
   digits become 123, and what could not be read becomes `null`.
3. [`flag-rule.ts`](src/application/services/reading/flag-rule.ts) marks what is doubtful:

| Reason | Meaning |
|---|---|
| `reads_differ` | the two readings saw something else |
| `maths` | the numbers do not add up |
| `unreadable` | the value could not be read |

Item names are not compared. Small spelling differences would only add questions.

## Models

`VISION_MODELS` in [`wrangler.toml`](wrangler.toml) says who reads, in which order. When one fails, the
next one does both readings, because comparing two different models was never measured. All but the
first are skipped while they have no key. Any provider that speaks the OpenAI format can be added in
[`providers.ts`](src/application/services/llm/providers.ts).

## Before you change something

- **The prompts, the yellow-mark rule or the first model:** older results of the
  [evaluation](evaluation/README.md) do not count any more. Run it again before going live.
- **The maths of the marks** is in `shared/src/rules.ts`, because `backend/` uses it too, each time a
  person corrects a value.
