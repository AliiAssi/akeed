"""Makes the 3 invoices a guest can try, and the saved readings shown when no live read is left.

    uv run python -m scripts.make_guest_samples pictures   # needs Google Chrome
    uv run python -m scripts.make_guest_samples readings   # needs the AI service running

The shops and people are invented. Run `readings` again when the prompts or the model change.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx

OUT = Path(__file__).resolve().parents[1] / "guest_samples"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

ARABIC = {
    "dir": "rtl",
    "font": "'Geeza Pro'",
    "color": "#1f5135",
    "name": "سنديانة الحيّ للمواد الغذائية",
    "place": "شارع السوق، صيدا",
    "title": "فاتورة",
    "facts": [("رقم الفاتورة", "٢٠٤٨"), ("التاريخ", "١٦/١٢/٢٠٢٦"), ("الزبون", "دكان أبو سامر")],
    "head": ["الصنف", "الكمية", "سعر الوحدة", "المجموع"],
    "rows": [
        ["أرز مصري ٥ كغ", "١٠", "٦٫٥٠", "٦٥٫٠٠"],
        ["زيت دوّار الشمس ٤ ليتر", "٦", "٨٫٢٥", "٤٩٫٥٠"],
        ["سكر أبيض ١ كغ", "٢٠", "٠٫٩٠", "١٨٫٠٠"],
        ["عدس أحمر ١ كغ", "١٠", "١٫٧٥", "١٧٫٥٠"],
    ],
    "totals": [
        ("المجموع قبل الضريبة", "١٥٠٫٠٠ $"),
        ("الضريبة على القيمة المضافة ١١٪", "١٦٫٥٠ $"),
        ("المجموع العام", "١٦٦٫٥٠ $"),
        ("المجموع بالليرة اللبنانية", "١٤٬٩٠١٬٧٥٠ ل.ل."),
    ],
    "note": "نموذج للتجربة فقط، ليست فاتورة حقيقية",
}
ENGLISH = {
    "dir": "ltr",
    "font": "'Helvetica Neue'",
    "color": "#23395d",
    "name": "Cedar Lane Paper & Packaging",
    "place": "Mill Road, Zahle",
    "title": "INVOICE",
    "facts": [
        ("Invoice no.", "INV-1093"),
        ("Date", "3 December 2026"),
        ("Bill to", "Corner Gifts"),
    ],
    "head": ["Description", "Qty", "Unit price", "Discount", "Amount"],
    "rows": [
        ["Brown paper bags, pack of 500", "4", "18.00", "0.00", "72.00"],
        ["Receipt rolls, box of 50", "3", "24.50", "3.50", "70.00"],
        ["Packing tape 48 mm", "12", "1.25", "0.00", "15.00"],
        ["Gift boxes, medium", "10", "2.30", "0.00", "23.00"],
    ],
    "totals": [
        ("Subtotal", "USD 180.00"),
        ("VAT 11%", "USD 19.80"),
        ("Delivery", "USD 5.00"),
        ("Total due", "USD 204.80"),
    ],
    "note": "Sample for trying the app, not a real invoice",
}
# The page itself is wrong: 6 x 4.25 is 25.50 and not 27.50. This is what a yellow mark is for.
MIXED = {
    "dir": "ltr",
    "font": "'Avenir Next', 'Geeza Pro'",
    "color": "#7a2e2e",
    "name": "Karam Cleaning Supplies · كرم لمواد التنظيف",
    "place": "Station Street, Tripoli · شارع المحطة، طرابلس",
    "title": "Invoice · فاتورة",
    "facts": [
        ("No. · رقم", "KC-317"),
        ("Date · التاريخ", "21/12/2026"),
        ("To · إلى", "مطعم الزاوية"),
    ],
    "head": ["Item · الصنف", "Qty · الكمية", "Price · السعر", "Total · المجموع"],
    "rows": [
        ["Dish soap 1 L · سائل جلي", "12", "1.80", "21.60"],
        ["Floor cleaner 4 L · منظف أرضيات", "6", "4.25", "27.50"],
        ["Paper towels · محارم ورقية", "8", "3.10", "24.80"],
    ],
    "totals": [
        ("Subtotal · المجموع", "$73.90"),
        ("VAT 11% · الضريبة", "$8.13"),
        ("Total · المجموع العام", "$82.03"),
    ],
    "note": "Sample, not a real invoice · نموذج للتجربة فقط",
}
SAMPLES = {1: ARABIC, 2: ENGLISH, 3: MIXED}

STYLE = """
body { margin: 0; padding: 70px; width: 960px; box-sizing: border-box; color: #222;
       font: 22px FONT, sans-serif; background: #fdfcf8; }
h1 { color: COLOR; font-size: 36px; margin: 0 0 6px; } h2 { color: COLOR; margin: 44px 0 14px; }
p { margin: 0; color: #666; } hr { border: 0; border-top: 4px solid COLOR; margin: 26px 0 0; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 8px 30px; margin: 0 0 40px; }
dt { color: #666; } dd { margin: 0; font-weight: 600; }
table { border-collapse: collapse; width: 100%; }
th { background: COLOR; color: white; padding: 12px; text-align: start; font-size: 20px; }
td { border-bottom: 1px solid #ccc; padding: 13px 12px; }
.totals { width: 62%; margin-inline-start: auto; margin-top: 28px; }
.totals td:last-child { text-align: end; font-weight: 600; white-space: nowrap; }
footer { margin-top: 60px; color: #888; font-size: 18px; text-align: center; }
"""


def page(sample: dict) -> str:
    def row(cells, tag="td") -> str:
        return "<tr>" + "".join(f"<{tag}>{cell}</{tag}>" for cell in cells) + "</tr>"

    style = STYLE.replace("FONT", sample["font"]).replace("COLOR", sample["color"])
    facts = "".join(f"<dt>{name}</dt><dd>{value}</dd>" for name, value in sample["facts"])
    return f"""<!doctype html><html dir="{sample["dir"]}"><meta charset="utf-8">
<style>{style}</style><h1>{sample["name"]}</h1><p>{sample["place"]}</p><hr>
<h2>{sample["title"]}</h2><dl>{facts}</dl>
<table>{row(sample["head"], "th")}{"".join(row(cells) for cells in sample["rows"])}</table>
<table class="totals">{"".join(row(cells) for cells in sample["totals"])}</table>
<footer>{sample["note"]}</footer></html>"""


def make_pictures() -> None:
    OUT.mkdir(exist_ok=True)
    for number, sample in SAMPLES.items():
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "page.html"
            source.write_text(page(sample), encoding="utf-8")
            subprocess.run(
                [CHROME, "--headless=new", f"--user-data-dir={folder}/profile", "--no-first-run",
                 "--hide-scrollbars", "--window-size=960,1240",
                 f"--screenshot={OUT / f'{number}.png'}", source.as_uri()],
                check=True, capture_output=True, timeout=60,
            )  # fmt: skip
        print("made", OUT / f"{number}.png")


def save_readings() -> None:
    from app.core.config import get_settings

    settings = get_settings()
    for number in SAMPLES:
        response = httpx.post(
            f"{settings.AI_SERVICE_URL.rstrip('/')}/invoices/read",
            headers={"X-Internal-Key": settings.INTERNAL_API_KEY},
            files={"file": ("invoice", (OUT / f"{number}.png").read_bytes())},
            timeout=settings.AI_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        text = json.dumps(response.json(), ensure_ascii=False, indent=2)
        (OUT / f"{number}.json").write_text(text + "\n", encoding="utf-8")
        print("read", number, "by", response.json()["model"], "yellow:", response.json()["flags"])


if __name__ == "__main__":
    jobs = {"pictures": make_pictures, "readings": save_readings}
    if len(sys.argv) != 2 or sys.argv[1] not in jobs:
        sys.exit(__doc__)
    jobs[sys.argv[1]]()
