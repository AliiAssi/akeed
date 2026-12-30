# The website

React and React Router. Every public page is made as a ready HTML file, once in English and once in
Arabic. How to start it and how it goes live is in the [main README](../README.md).

## Where things are

| Folder in `app/` | What it is |
|---|---|
| `home/`, `try/`, `about/` | the public pages: home, Try it, privacy and terms |
| `account/` | sign up and sign in |
| `inside/` | the pages for shops and accountants |
| `invoice/` | the questions about an invoice, and the form to correct it |
| `ui/` | colours, fonts and the parts that all pages use |
| `photos.ts`, `pdf.ts`, `excel.ts` | shrink photos, turn PDF pages into pictures, and make the Excel file, all in the browser |

## Good to know before a change

- **Two languages:** write every text as `say('English', 'عربي')`. The website opens in English and in
  light mode, and remembers what a visitor chose.
- **`UNMARKED` in `home/home.tsx`** is the test result on the home page. Fill it in only from a final
  result, and only with the model that reads for our users.
- **`about/privacy.tsx`:** everything there must be true. When something changes, change the page and
  its date.
- **`contact.ts`** is the address to write to. While it is empty, no page shows one.
- **`public/_headers`** lists the only addresses that the pages may talk to. A new one must be added
  there, or the browser blocks it.
