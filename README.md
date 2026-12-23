# order-ticket-assistant

[![tests](https://github.com/hggag/order-ticket-assistant/actions/workflows/test.yml/badge.svg)](https://github.com/hggag/order-ticket-assistant/actions/workflows/test.yml)
![Manifest V3](https://img.shields.io/badge/Chrome_Extension-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?logo=javascript&logoColor=black)

A Chrome extension (Manifest V3) that speeds up ticket creation for contact-center agents. One click on the order page opens a pre-filled helpdesk ticket, so agents stop re-typing the same customer data for every call.

> **About this repository:** a sanitized portfolio version of a tool used in production. Domains, template IDs, field IDs and the branch list are placeholders, and no customer or company data is included. It needs to be configured (see [Configuration](#configuration)) before it can run against a real system.

## The problem

For every call, agents copied the customer's phone number, order number and branch from the order page into a separate helpdesk form, then picked the right ticket template, category and sub-category and typed boilerplate text by hand. That is slow, repetitive and error-prone, and every second adds to **Average Handling Time (AHT)**.

## The solution

A floating, draggable menu is injected into the order page. When the agent picks a request type, the extension:

1. **Reads the page DOM** to extract the customer's phone number, order number and address.
2. **Detects the branch** from the Arabic address text.
3. **Opens a new ticket** with the right template and boilerplate text for that request type.
4. **Auto-fills the form**, including dropdowns that load asynchronously.
5. Optionally **exports the order as a PDF**.
6. **Locks the Submit button** until the agent replaces the placeholder text, so tickets can't go out half-filled.

## Features

- Data extraction straight from the DOM, with no manual copy-paste.
- **Arabic-aware branch detection**: text normalization (hamza / taa marbuta / alef maksura), compound rules, and a "longest match wins" strategy.
- **Honest ambiguity handling**: if two address candidates point to different branches, the branch is left empty for the agent to choose instead of guessing wrong.
- **Strict-first phone detection**: a valid mobile number (`01xxxxxxxxx`) always wins over other digit strings such as order numbers.
- Reliable auto-fill of async Select2 dropdowns (bounded retry + `MutationObserver`, always cleaned up).
- Data-driven menu: a new request type is one new entry in `CONFIG_MENU_ITEMS`, with no UI code to touch.
- One-click order → PDF export with `html2pdf.js`.
- Submit guard against unedited template text.

## Impact (illustrative)

Approximate times for typical cases:

| Ticket type | Manual | With the extension |
|---|---|---|
| Product inquiry | ~31 s | ~11 s |
| Order follow-up | ~43 s | ~11 s |
| Voucher / bank issue | ~46 s | ~11 s |
| New order | ~45 s | ~11 s |

**Example scenario** (illustrative numbers, not real data): if a contact center receives **1,900 calls a day** and each call needs a ticket, saving about **30 seconds per call** reduces AHT by the same amount and frees roughly **15.8 agent-hours per day** (1,900 × 30 s ÷ 3,600). That capacity can go to answering more calls and shortening customer queues.

## Tech stack

| Area | Tools |
|---|---|
| Platform | Chrome Extension, Manifest V3, content scripts |
| Language | Vanilla JavaScript (ES2020) |
| Browser APIs | `chrome.storage.local`, `MutationObserver`, DOM events |
| Libraries | [html2pdf.js](https://github.com/eKoopmans/html2pdf.js) (MIT, bundled) |
| Testing | Node.js built-in test runner (`node:test`), GitHub Actions |

## Project structure

```
├── manifest.json              Extension configuration (Manifest V3)
├── content.js                 UI, DOM access and form auto-fill (config in APP_CONFIG)
├── lib/
│   ├── helpers.js             Pure logic: normalization, phone / order parsing, branch matching
│   └── store-rules.js         Sample branch rules (replace with your own)
├── test/                      Unit tests (no dependencies)
├── .github/workflows/         CI: runs the tests on every push
└── html2pdf.bundle.min.js     Third-party PDF library (MIT) + its license files
```

The logic that matters most for correctness (parsing and matching) is kept in `lib/` with **no DOM or `chrome.*` dependency**, so it can be tested in plain Node. `content.js` only wires it to the page.

## Configuration

Edit `APP_CONFIG` at the top of `content.js` and the hosts in `manifest.json`:

| Setting | Meaning |
|---|---|
| `helpdeskDomain`, `ordersDomain` | Domains of the ticketing portal and the order page |
| `newTicketPath`, `templateParam` | URL of the "new ticket" page and the query parameter that carries the template id |
| `fieldIds` | DOM ids of the custom fields that are pre-filled (phone, order, flag) |
| `fieldLabels` | Visible labels of the dropdowns to auto-select (store, sub-category, item) |
| `selectors` | Selectors of the form wrapper, description editor and submit button |
| `placeholderMarker` | Text that keeps Submit locked while it is still in the description |

Then replace `YOUR_TEMPLATE_ID_*` in `CONFIG_MENU_ITEMS` and the sample data in `lib/store-rules.js`.

## Install (developer mode)

1. Download or clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the project folder.

## Run the tests

Requires Node.js 18 or newer and has no dependencies to install:

```bash
npm test
```

What is covered:

- **Text normalization**: hamza / taa marbuta / alef maksura, whitespace, casing, idempotence, empty input.
- **Phone detection**: strict-vs-loose precedence (regression: an order number appearing before the phone), spaces, wrong length, empty input.
- **Order number parsing**: noise in the text, the 10-digit limit, missing digits.
- **Branch detection**: compound rules, longest-match-wins, rule priority, case and spelling variants, conflicting candidates.
- **Rule data quality**: unique ids, no empty keys, no key shared by two branches.
- **Repository hygiene**: the manifest is valid and consistent, and the repo contains no real e-mail addresses or non-placeholder URLs. Set `FORBIDDEN_TERMS=term1,term2` locally to also scan for specific words.

## Notes

- Designed, tested and maintained by me from daily agent feedback. AI assistance was used for refactoring and code review.
- Third-party code: `html2pdf.js` (MIT). License texts are included next to the bundle.

## Author

**Mohamed Hagag** — Front-End Developer moving into Software Testing / QA  
[GitHub](https://github.com/hggag) · [LinkedIn](#) <!-- add your LinkedIn URL -->

© 2026 Mohamed Hagag. Portfolio sample, all rights reserved.
