/**
 * Makes the 3 invoices a guest can try, and the saved readings shown when no live read is left.
 *
 *   npm run guest-samples -w backend pictures   # needs Google Chrome
 *   npm run guest-samples -w backend readings   # 6 calls to the models of .env
 *
 * The shops and people are invented. Run `readings` again when the prompts or the model change.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { answer } from '../../ai/src/core/answer.ts';

const OUT = fileURLToPath(new URL('../guest_samples/', import.meta.url));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

interface Page {
  dir: 'ltr' | 'rtl';
  font: string;
  color: string;
  name: string;
  place: string;
  title: string;
  facts: string[][];
  head: string[];
  rows: string[][];
  totals: string[][];
  note: string;
}

const ARABIC: Page = {
  dir: 'rtl',
  font: "'Geeza Pro'",
  color: '#1f5135',
  name: 'سنديانة الحيّ للمواد الغذائية',
  place: 'شارع السوق، صيدا',
  title: 'فاتورة',
  facts: [
    ['رقم الفاتورة', '٢٠٤٨'],
    ['التاريخ', '١٦/١٢/٢٠٢٦'],
    ['الزبون', 'دكان أبو سامر'],
  ],
  head: ['الصنف', 'الكمية', 'سعر الوحدة', 'المجموع'],
  rows: [
    ['أرز مصري ٥ كغ', '١٠', '٦٫٥٠', '٦٥٫٠٠'],
    ['زيت دوّار الشمس ٤ ليتر', '٦', '٨٫٢٥', '٤٩٫٥٠'],
    ['سكر أبيض ١ كغ', '٢٠', '٠٫٩٠', '١٨٫٠٠'],
    ['عدس أحمر ١ كغ', '١٠', '١٫٧٥', '١٧٫٥٠'],
  ],
  totals: [
    ['المجموع قبل الضريبة', '١٥٠٫٠٠ $'],
    ['الضريبة على القيمة المضافة ١١٪', '١٦٫٥٠ $'],
    ['المجموع العام', '١٦٦٫٥٠ $'],
    ['المجموع بالليرة اللبنانية', '١٤٬٩٠١٬٧٥٠ ل.ل.'],
  ],
  note: 'نموذج للتجربة فقط، ليست فاتورة حقيقية',
};

const ENGLISH: Page = {
  dir: 'ltr',
  font: "'Helvetica Neue'",
  color: '#23395d',
  name: 'Cedar Lane Paper & Packaging',
  place: 'Mill Road, Zahle',
  title: 'INVOICE',
  facts: [
    ['Invoice no.', 'INV-1093'],
    ['Date', '3 December 2026'],
    ['Bill to', 'Corner Gifts'],
  ],
  head: ['Description', 'Qty', 'Unit price', 'Discount', 'Amount'],
  rows: [
    ['Brown paper bags, pack of 500', '4', '18.00', '0.00', '72.00'],
    ['Receipt rolls, box of 50', '3', '24.50', '3.50', '70.00'],
    ['Packing tape 48 mm', '12', '1.25', '0.00', '15.00'],
    ['Gift boxes, medium', '10', '2.30', '0.00', '23.00'],
  ],
  totals: [
    ['Subtotal', 'USD 180.00'],
    ['VAT 11%', 'USD 19.80'],
    ['Delivery', 'USD 5.00'],
    ['Total due', 'USD 204.80'],
  ],
  note: 'Sample for trying the app, not a real invoice',
};

// The page itself is wrong: 6 x 4.25 is 25.50 and not 27.50. This is what a yellow mark is for.
const MIXED: Page = {
  dir: 'ltr',
  font: "'Avenir Next', 'Geeza Pro'",
  color: '#7a2e2e',
  name: 'Karam Cleaning Supplies · كرم لمواد التنظيف',
  place: 'Station Street, Tripoli · شارع المحطة، طرابلس',
  title: 'Invoice · فاتورة',
  facts: [
    ['No. · رقم', 'KC-317'],
    ['Date · التاريخ', '21/12/2026'],
    ['To · إلى', 'مطعم الزاوية'],
  ],
  head: ['Item · الصنف', 'Qty · الكمية', 'Price · السعر', 'Total · المجموع'],
  rows: [
    ['Dish soap 1 L · سائل جلي', '12', '1.80', '21.60'],
    ['Floor cleaner 4 L · منظف أرضيات', '6', '4.25', '27.50'],
    ['Paper towels · محارم ورقية', '8', '3.10', '24.80'],
  ],
  totals: [
    ['Subtotal · المجموع', '$73.90'],
    ['VAT 11% · الضريبة', '$8.13'],
    ['Total · المجموع العام', '$82.03'],
  ],
  note: 'Sample, not a real invoice · نموذج للتجربة فقط',
};

const SAMPLES = { 1: ARABIC, 2: ENGLISH, 3: MIXED };

const STYLE = `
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
`;

function html(page: Page): string {
  const row = (cells: string[], tag = 'td') => `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
  const rows = (all: string[][]) => all.map((cells) => row(cells)).join('');
  const style = STYLE.replaceAll('FONT', page.font).replaceAll('COLOR', page.color);
  const facts = page.facts.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('');
  return `<!doctype html><html dir="${page.dir}"><meta charset="utf-8">
<style>${style}</style><h1>${page.name}</h1><p>${page.place}</p><hr>
<h2>${page.title}</h2><dl>${facts}</dl>
<table>${row(page.head, 'th')}${rows(page.rows)}</table>
<table class="totals">${rows(page.totals)}</table>
<footer>${page.note}</footer></html>`;
}

function makePictures(out: string): void {
  for (const [number, page] of Object.entries(SAMPLES)) {
    const folder = mkdtempSync(join(tmpdir(), 'akeed-'));
    const source = join(folder, 'page.html');
    writeFileSync(source, html(page));
    execFileSync(
      CHROME,
      [
        '--headless=new', `--user-data-dir=${folder}/profile`, '--no-first-run', '--hide-scrollbars',
        '--window-size=960,1240', `--screenshot=${join(out, `${number}.png`)}`, pathToFileURL(source).href,
      ],
      { timeout: 60_000, stdio: 'ignore' },
    );
    rmSync(folder, { recursive: true, force: true });
    console.log('made', join(out, `${number}.png`));
  }
}

async function saveReadings(out: string): Promise<void> {
  for (const number of Object.keys(SAMPLES)) {
    const result = await answer(process.env, new Uint8Array(readFileSync(join(out, `${number}.png`))));
    if (!result.ok) throw new Error(`Sample ${number} was not read: ${result.message}`);
    writeFileSync(join(out, `${number}.json`), `${JSON.stringify(result.reading, null, 2)}\n`);
    console.log('read', number, 'by', result.reading.model, 'yellow:', result.reading.flags);
  }
}

const [job, out = OUT] = process.argv.slice(2);
if (job === 'pictures') makePictures(out);
else if (job === 'readings') await saveReadings(out);
else console.log('Say what to make: pictures or readings');
