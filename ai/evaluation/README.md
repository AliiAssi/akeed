# Evaluation

How often does Akeed read a number wrong without marking it? This tests one model on 100 invoices. It uses the
app's own prompts, reader and yellow-mark rule, but not the fallback to other models.

Last final result, 30 December 2026: **1 of 100** with Gemini 3.8 Flash. The website shows this number.

```bash
npm run evaluate -w ai run gemini -- --limit 2   # try two invoices first
npm run evaluate -w ai run gemini                # all 100
npm run evaluate -w ai report                    # the score
```

The models are in `MODELS` in `evaluate.ts`. With a paid key a run costs money: about $2 to $6 for the 100.

## What is here

| | |
|---|---|
| `evaluate.ts` | asks the model and makes the score |
| `final_results/` | the final results: `.md` is the report, `.csv` is what the model answered |
| `akeed_testset/` | the 100 photos and their answers. Not in git |
| `photos.ts` | copies the photos to and from our private storage: `npm run evaluation-photos -w ai download` |
| `make_testset.py` | how the 100 were picked |
| `results/` | made by a run, with every reply, so that no call is paid twice. Not in git |

## Rules

1. Never change `akeed_testset/`, and never use it to improve the prompts or the yellow-mark rule.
2. Run the 100 only when the prompts are final. After a change of the prompts, old results do not count any more.
3. When a result is final, copy it to `final_results/` and put its number in `UNMARKED` in `frontend/app/home/home.tsx`.
4. 100 invoices is a small test: a gap of 2 or 3 points does not name a winner.

## The 100 invoices

Computer-made public invoices, checked by script and reviewed with AI. There is no handwriting, no lira total and
no real photo in them.
Source: [KhalfounMehdi/arabic-latin-invoices-synthetic](https://huggingface.co/datasets/KhalfounMehdi/arabic-latin-invoices-synthetic)
on Hugging Face, CC BY 4.0.
