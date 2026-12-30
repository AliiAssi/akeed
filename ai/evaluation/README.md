# Evaluation

It uses the app's own prompts, model client and flag rule, so it measures what we ship.

```bash
npm run evaluate -w ai run gemini -- --data akeed_practice
npm run evaluate -w ai report -- --data akeed_practice
```

Without `--data` it uses the 100. To add a model, add a line to `MODELS` in `evaluate.ts`.

It tests one model alone, without the fallback of the app.

## Rules

1. Never change `akeed_testset/`, and never use it to improve the prompts or the flag rule. Use
   `akeed_practice/` for that.
2. Run the 100 only when the prompts are final.
3. Results are kept in `results/<prompts id>/`. A changed prompt gets a new id, so old replies are
   never mixed in. Results of different ids are not comparable. If you change the flag rule or the
   scoring instead, run `report` again for every model.
4. 100 invoices is a small test: a gap of 2 or 3 points does not name a winner.

5. `results/` is not in git. Copy a result to `final_results/` only when it is final. The `.md` file is the
   report. The `.csv` file has what the model answered, two reads for each invoice, to score again without new calls.

## The data

`akeed_practice/` and `akeed_testset/` are not in git. The photos are in the R2 bucket (see the main
README), and the answers are on our computers.

100 computer-made public invoices, checked by script and reviewed with AI. There is no handwriting,
no lira total and no real photo in it.
Source: [KhalfounMehdi/arabic-latin-invoices-synthetic](https://huggingface.co/datasets/KhalfounMehdi/arabic-latin-invoices-synthetic)
on Hugging Face, CC BY 4.0. `make_testset.py` builds both sets from it.
