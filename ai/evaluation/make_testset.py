#!/usr/bin/env python3
"""Akeed: pick 100 test invoices from a public dataset and check each one.

    pip install pyarrow huggingface_hub pillow
    python make_testset.py

Source: KhalfounMehdi/arabic-latin-invoices-synthetic (CC BY 4.0, computer-made invoices)
Creates akeed_testset/ with:
    images/        the 100 invoice images
    answers.jsonl  the answer key, one invoice per line
    review.html    open in a browser to look at each invoice and mark it OK or Problem
The same data always gives the same 100 invoices.
"""
import argparse, collections, datetime, io, json, pathlib, re

import pyarrow.parquet as pq
from PIL import Image

REPO = "KhalfounMehdi/arabic-latin-invoices-synthetic"
FILES = ["test.parquet", "validation.parquet", "train.parquet"]
# (language, digits) -> how many. Persian-digit invoices are never picked.
QUOTA = {("ar", "ARABIC_INDIC"): 50, ("ar", "WESTERN"): 30, ("en", "WESTERN"): 15, ("fr", "WESTERN"): 5}
COLUMNS = ["sample_id", "primary_lang", "numeral_body", "degradation_tier", "canonical", "boxes"]
# Stamped "VOID" at random by the dataset's authors. A real app should not record a void invoice.
EXCLUDE = {"EG_03001865", "AE_03000249", "EG_03000288", "SA_03000606"}
DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def number(raw):
    """Turn a printed number (١٬٢٣٤٫٥٠ / 1,234.50 / 1.234,50) into a float."""
    s = raw.translate(DIGITS).strip()
    if s in ("-", "–", "—"):
        return 0.0
    m = re.search(r"[.,٫](\d{1,2})$", s)
    whole, cents = (s[: m.start()], m.group(1)) if m else (s, "")
    whole = re.sub(r"[^\d-]", "", whole)
    return float(f"{whole or 0}.{cents or 0}")


def close(a, b, tolerance=0.03):
    return abs(a - b) <= tolerance


def check(row):
    """Return (answer, None) if the invoice is usable, or (None, reason)."""
    key = json.loads(row["canonical"])
    boxes = [json.loads(line) for line in row["boxes"].splitlines() if line.strip()]
    printed = {b["field"]: b["text"] for b in boxes if b.get("level") == "field"}

    def read(field, value, required=True):
        """Printed value of a field, checked against the answer key."""
        if field not in printed:
            if required:
                raise ValueError(f"not printed: {re.sub(r'[0-9]+', 'n', field)}")
            return 0.0
        n = number(printed[field])
        if not close(n, value, 0.001):
            raise ValueError(f"page and answer key differ: {re.sub(r'[0-9]+', 'n', field)}")
        return n

    def value(node):
        return float((node or {}).get("value") or 0)

    try:
        lines = []
        for i, item in enumerate(key["line_items"]):
            f = f"line_items[{i}]."
            qty = read(f + "quantity", value(item["quantity"]))
            price = read(f + "unit_price", value(item["unit_price"]))
            total = read(f + "line_total", value(item["line_total"]))
            discount = read(f + "discount", value(item.get("discount")), required=False)
            if not close(qty * price - discount, total):
                raise ValueError("line does not add up from what is printed")
            lines.append({"description": item["description"]["value"], "quantity": qty,
                          "unit_price": price, "discount": discount, "line_total": total})
        if not lines:
            raise ValueError("no lines")

        t = key["totals"]
        subtotal = read("totals.subtotal", value(t["subtotal"]))
        tax = read("totals.tax_total", value(t["tax_total"]))
        shipping = read("totals.shipping", value(t.get("shipping")), required=False)
        rounding = read("totals.rounding", value(t.get("rounding")), required=False)
        total = read("totals.grand_total", value(t["grand_total"]))
        if not close(sum(x["line_total"] for x in lines), subtotal):
            raise ValueError("lines do not add up to the subtotal")
        if not close(subtotal + tax + shipping + rounding, total):
            raise ValueError("total does not add up from what is printed")

        issue = key["dates"]["issue"]
        if issue.get("calendar") != "gregorian":
            raise ValueError("not a Gregorian date")
        shown = printed.get("dates.issue", "").translate(DIGITS)
        d, m, y = (int(x) for x in re.fullmatch(r"(\d+)/(\d+)/(\d{4})", shown).groups())
        if datetime.date(y, m, d).isoformat() != issue["value"]:
            raise ValueError("page and answer key differ: date")
        shown = printed.get("invoice_number", "").translate(DIGITS)
        if shown != key["invoice_number"]["value"]:
            raise ValueError("page and answer key differ: invoice number")
        if printed.get("seller.name") != key["seller"]["name"]["value"]:
            raise ValueError("supplier name not printed in full")
    except AttributeError:
        return None, "unusual date format"
    except ValueError as e:
        return None, str(e)

    return {"id": row["sample_id"], "supplier": key["seller"]["name"]["value"],
            "invoice_number": key["invoice_number"]["value"], "date": issue["value"],
            "currency": key["currency"]["value"], "lines": lines, "subtotal": subtotal, "tax": tax,
            "shipping": shipping, "rounding": rounding, "total": total,
            "language": row["primary_lang"], "digits": row["numeral_body"],
            "image_quality": row["degradation_tier"]}, None


def open_parquet(name, local):
    if local:
        return pq.ParquetFile(pathlib.Path(local) / name)
    from huggingface_hub import HfFileSystem
    return pq.ParquetFile(HfFileSystem().open(f"datasets/{REPO}/{name}", "rb"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--local", help="folder with the .parquet files, if already downloaded")
    ap.add_argument("--out", default="akeed_testset")
    args = ap.parse_args()
    out = pathlib.Path(args.out)
    if (out / "answers.jsonl").exists():
        raise SystemExit(f"{out} already has a test set. Delete it first if you really want a new one.")
    (out / "images").mkdir(parents=True, exist_ok=True)

    need, picked, rejected, seen = dict(QUOTA), [], collections.Counter(), 0
    for name in FILES:
        if not any(need.values()):
            break
        if args.local and not (pathlib.Path(args.local) / name).exists():
            continue
        pf = open_parquet(name, args.local)
        for g in range(pf.num_row_groups):
            if not any(need.values()):
                break
            good = []
            for i, row in enumerate(pf.read_row_group(g, columns=COLUMNS).to_pylist()):
                group = (row["primary_lang"], row["numeral_body"])
                if not need.get(group) or row["sample_id"] in EXCLUDE:
                    continue
                seen += 1
                answer, reason = check(row)
                if reason:
                    rejected[reason] += 1
                    continue
                need[group] -= 1
                good.append((i, group, answer))
            if not good:
                continue
            images = pf.read_row_group(g, columns=["image"]).column("image")
            for i, group, answer in good:
                data = images[i].as_py()["bytes"]
                try:
                    with Image.open(io.BytesIO(data)) as im:
                        im.load()
                        kind, small = im.format.lower(), min(im.size) < 400
                    if small:
                        raise OSError("too small")
                except OSError:
                    rejected["image broken or too small"] += 1
                    need[group] += 1
                    continue
                answer["image"] = f"images/{answer['id']}.{'jpg' if kind == 'jpeg' else kind}"
                (out / answer["image"]).write_bytes(data)
                picked.append(answer)
            print(f"{name} part {g + 1}/{pf.num_row_groups}: {len(picked)} picked", flush=True)

    (out / "answers.jsonl").write_text(
        "".join(json.dumps(a, ensure_ascii=False) + "\n" for a in picked), encoding="utf-8")
    data = json.dumps(picked, ensure_ascii=False).replace("<", "\\u003c")
    (out / "review.html").write_text(REVIEW.replace("__DATA__", data), encoding="utf-8")

    print(f"\nLooked at {seen}, picked {len(picked)}. Rejected:")
    for reason, n in rejected.most_common():
        print(f"  {n:5}  {reason}")
    print("Image quality:", dict(collections.Counter(a["image_quality"] for a in picked)))
    if any(need.values()):
        print("NOT FULL, still missing:", {" ".join(k): v for k, v in need.items() if v})
    print(f"\nNext: open {out / 'review.html'} and check the invoices yourself.")


REVIEW = """<!doctype html><html lang="en"><meta charset="utf-8"><title>Akeed test set review</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;font:16px/1.45 system-ui,sans-serif;color:#1d2521;background:#f3f5f2}
header{position:sticky;top:0;display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:10px 18px;background:#fff;border-bottom:1px solid #d5dbd5}
header b{margin-right:auto}
button{font:inherit;padding:8px 14px;border:1px solid #9aa59c;border-radius:6px;background:#fff;cursor:pointer}
button.ok{background:#1f6b45;border-color:#1f6b45;color:#fff}button.bad{background:#a33a2a;border-color:#a33a2a;color:#fff}
main{display:grid;grid-template-columns:minmax(0,3fr) minmax(330px,2fr);gap:18px;padding:18px}
@media(max-width:900px){main{grid-template-columns:minmax(0,1fr)}}
img{width:100%;border:1px solid #d5dbd5;background:#fff}
section{background:#fff;border:1px solid #d5dbd5;border-radius:6px;padding:14px;align-self:start;overflow-x:auto}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}td,th{padding:5px 6px;border-bottom:1px solid #e6eae6;text-align:right}
td:first-child,th:first-child{text-align:start}#mark{font-weight:600}
</style>
<header><b id="where"></b><span id="mark"></span><button id="prev">Back</button>
<button class="ok" id="ok">OK (A)</button><button class="bad" id="bad">Problem (X)</button>
<button id="save">Download results</button></header>
<main><a id="full" target="_blank"><img id="img" alt="Invoice image"></a><section id="key"></section></main>
<script>
const D=__DATA__,K="akeed-review";let R={},i=0;
try{R=JSON.parse(localStorage.getItem(K))||{}}catch(e){}
i=Math.max(0,D.findIndex(d=>!R[d.id]));
const $=x=>document.getElementById(x),n=x=>x.toLocaleString("en",{maximumFractionDigits:2}),m=x=>x.toLocaleString("en",{minimumFractionDigits:2,maximumFractionDigits:2});
function row(tag,cells){const r=document.createElement("tr");cells.forEach(c=>{const e=document.createElement(tag);e.dir="auto";e.textContent=c;r.append(e)});return r}
function show(){const d=D[i];if(!d)return;$("img").src=$("full").href=d.image;
 const done=D.filter(x=>R[x.id]).length;$("where").textContent=`Invoice ${i+1} of ${D.length} (${done} checked)`;
 $("mark").textContent=R[d.id]||"";const a=document.createElement("table"),b=document.createElement("table");
 [["Supplier",d.supplier],["Number",d.invoice_number],["Date",d.date.split("-").reverse().join("/")]].forEach(x=>a.append(row("td",x)));
 b.append(row("th",["Item","Qty","Price","Disc.","Total"]));
 d.lines.forEach(l=>b.append(row("td",[l.description,n(l.quantity),m(l.unit_price),l.discount?m(l.discount):"",m(l.line_total)])));
 const c=document.createElement("table");[["Subtotal",d.subtotal],["Tax",d.tax],["Shipping",d.shipping],["Rounding",d.rounding],["Total "+d.currency,d.total]]
 .filter(x=>x[1]||!/Ship|Round/.test(x[0])).forEach(x=>c.append(row("td",[x[0],m(x[1])])));$("key").replaceChildren(a,b,c);scrollTo(0,0)}
function mark(v){R[D[i].id]=v;try{localStorage.setItem(K,JSON.stringify(R))}catch(e){}if(i<D.length-1)i++;show()}
$("ok").onclick=()=>mark("OK");$("bad").onclick=()=>mark("Problem");$("prev").onclick=()=>{if(i)i--;show()};
onkeydown=e=>{if(e.ctrlKey||e.metaKey)return;const k=e.key.toLowerCase();if(k=="a")mark("OK");if(k=="x")mark("Problem");if(e.key=="ArrowLeft"&&i){i--;show()}if(e.key=="ArrowRight"&&i<D.length-1){i++;show()}};
$("save").onclick=()=>{const t="id,result\\n"+D.map(d=>d.id+","+(R[d.id]||"not checked")).join("\\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([t],{type:"text/csv"}));a.download="review.csv";a.click()};
show();
</script></html>"""

if __name__ == "__main__":
    main()
