// Changing any text here changes what the model reads. The evaluation keeps results of different
// prompts apart by itself: see evaluation/README.md.

const RULES = `Rules:
- Copy exactly what is printed. Do not calculate, correct or adjust any value to fit the others, even if the
  invoice does not add up.
- Write all numbers with the digits 0-9 and a dot for decimals: ١٬٢٣٤٫٥٠ becomes 1234.50.
- If you cannot read every character of a value with certainty, use null for that value. Do not guess.
- description is the item name as printed. Do not translate it.
- discount is the amount printed on that line. Use 0 if the line shows "-" or there is no discount column.
- shipping is any delivery, freight or shipping charge. Use 0 if none is printed.
- rounding is a small adjustment printed on its own row near the total, plus or minus. Use 0 if none is printed.
- currency is the currency sign or code next to the amounts, copied exactly as printed. Do not translate it into
  another code. Use null if none is printed.
- total_lbp is the total in Lebanese lira when it is printed next to a total in another currency. Use 0 if there
  is none.
- Printed dates are day/month/year. Return the issue date, not the due date, as YYYY-MM-DD.
- supplier is the full name of the seller, not the buyer.
Reply with JSON only.`;

// Two different ways of asking. If the answers differ, Akeed shows the value in yellow.
export const FIRST_READ = `Read this invoice photo and return it as JSON in exactly this shape:
{"supplier": "", "invoice_number": "", "date": "YYYY-MM-DD", "currency": "",
 "lines": [{"description": "", "quantity": 0, "unit_price": 0, "discount": 0, "line_total": 0}],
 "subtotal": 0, "tax": 0, "shipping": 0, "rounding": 0, "total": 0, "total_lbp": 0}
Keep the lines in the order they are printed.
${RULES}`;

export const CHECK_READ = `You are double-checking the figures on an invoice. Start at the bottom of the page and work up:
first the final total, then rounding, shipping, tax and subtotal, then each row of the table read digit by digit,
then the invoice number and date. Return JSON in exactly this shape:
{"total_lbp": 0, "total": 0, "rounding": 0, "shipping": 0, "tax": 0, "subtotal": 0,
 "lines": [{"line_total": 0, "discount": 0, "unit_price": 0, "quantity": 0}],
 "currency": "", "invoice_number": "", "date": "YYYY-MM-DD", "supplier": ""}
List the rows from the top of the table to the bottom.
${RULES}`;
