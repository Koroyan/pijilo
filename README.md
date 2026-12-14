# PIJILO studio and shop

Storefront and studio for PIJILO / პიჭილო, personalized figurines from photos (made in Georgia).
Georgian (default), English and Russian at `/ka`, `/en`, `/ru`.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Motion and Lucide.

## Run it locally

Use Node.js 24 (the server uses node:sqlite).

### Local preview on Windows

Extract a clean checkout, install Node.js 24 and run `START.cmd`. The first run installs packages.
On other platforms use `npm ci` and `npm run preview`. The preview opens at http://127.0.0.1:3010/ka.
Use http://127.0.0.1:3010/admin with the password in `data/preview/local-password.txt`. No username is needed.
The launcher creates a new random password if that file is missing. Keep the file private.
Preview data stays in `data/preview`. Telegram is disabled and Flitt runs in test mode.
Use a clean checkout without live environment files. Never use preview passwords in production.

When both hero images are missing the landing page shows a labelled AI sample pair from `public/samples`.
Upload both real pictures in the admin panel to replace them. Fonts are served locally.
The confirmation displays a searchable reference for requests saved to SQLite.
The admin request list supports paging and keeps the search when filtering by status.

### Development

```bash
npm install
npm run dev            # http://localhost:3000  (use -- -p 3100 if 3000 is busy)
```

Production check:

```bash
npm run build
npm run test:orders      # temporary database, isolated server, no Telegram
npm start
```

## Personalized 3D

`/ka/custom-3d` (also `/en`, `/ru`) is the hub for everything made from the customer's own photo: the 3D bust (`/custom-3d/bust`), String Art (`/custom-3d/string-art`) and the PIJILO figurine (`/order`). New products get a card there.

## String Art

A photo becomes one continuous thread between hundreds of numbered pins on a 3D-printed frame. No generative AI and no paid service: everything is computed by `src/lib/string-art/engine.ts`, the same file in the browser (live preview), the server and `scripts/string-art-mesh.mjs`, so the customer's preview, the instructions and the frame always agree.

- The customer uploads a photo and the studio frames the face itself: MediaPipe's face detector (BlazeFace, Apache-2.0) runs in the browser, so the photo isn't uploaded. Its model is `public/string-art/face-detector.tflite`, and `scripts/copy-vendor.mjs` copies the runtime to `public/vendor/mediapipe/` on install; that folder is git-ignored. Several faces (a couple) are framed together. Without a face found, a plain backdrop gives the outline and the head sits above the neck. The customer can still drag and zoom, adjust brightness, contrast, detail and focus (which fades away from the faces), then pick the shape (circle, square, heart), size (20, 30, 40, 45 cm), pin count (160–400), density, thread colour (black on a light wall, white on a dark wall) and frame colour. The picture is recalculated live in a second or two. Faces read best from 40 cm with a close crop.
- The engine: a plain background (studio, AI portrait, figurine) is found and left without thread. The walk is greedy and minimises squared error close to linear light (γ 1.6), with overlap-aware coverage (c ← c + w·(1 − c)), diagonal length, feature-weighted errors, a minimum chord span of 15 % of the pins and no repeated chord. It is planned for a line budget: density 1–5 is 1600–3600 lines on a 40 cm frame, scaled with size. A face drawn with ~2600 lines reads far better than the ~1000 an exact tone match allows; the planned thread is never heavier than the real 0.18 mm thread and never lighter than a quarter of it. It is deterministic.
- The frame: a band with pins near its inner edge, numbers every 10 pins, two countersunk screw holes. Printed pins (Ø3.2 mm) where there are ≥ 5.2 mm between pins; denser rows use 1.2 × 20 mm metal nails pressed into printed holes in a 7 mm band. Frames over 25 cm print in four parts, cut between pins, with dovetail keys (a plain glued joint where the band is too narrow, e.g. the heart's cleft); every part fits a 256 mm bed and prints without supports.
- An order (`POST /api/string-art`) stores the prepared photo, then makes the frame STL(s), `instructions.txt` (pin order, in rows of 10, Georgian and English) and a preview after the response, and sends the owner's Telegram the details, the preview with the photo, and the files. Files live privately in `DATA_DIR/uploads/string-art/<SA-reference>/`; the admin request page shows and downloads them.
- Prices: `STRING_PRICE_200`, `_300`, `_400`, `_450` (GEL, blank = quote). Tests: `npm run test:string-art` (after `npm run build`).

### Printed String Art (`/custom-3d/string-art-print`)

The printer draws the threads itself, the technique of stringart3d.com. The studio is the same as String Art; the result is computed with a 0.1 mm strand and a line budget of 600–1450 strands. Bambu Studio's preview stalls on much more than ~1500 air strands, so 1450 is the ceiling. Sizes are 15, 20 and 25 cm; a square stops at 20 cm, clear of the P2S's excluded front-left corner. There are 300, 500 or 800 anchor points. Physical pins stand 1.22 mm apart, so with more anchors than pins, neighbouring anchors share a pin.

`scripts/string-art-print.mjs` writes `string-art.gcode.3mf`, a ready Bambu Lab P2S print file: 0.4 mm nozzle, PLA, textured PEI. The owner opens it in Bambu Studio and presses Print plate. It prints in four steps:

1. A 5 mm rim of 12 concentric layers.
2. A 0.6 mm pin at each point.
3. Every strand at 200 °C with full fan. The nozzle bonds the strand on the pin, rises to about 5.2–5.5 mm, moves at 62 mm/s with about 0.0035 mm of filament per mm, comes down and bonds on the next pin.
4. Three cover rings at 220 °C lock the strands.

The start and end G-code are Bambu Studio's own P2S output, kept in `scripts/string-art-print/`. Only the levelling area, the times and the final lift are filled in. To refresh them, slice a plain ring of the right footprint in Bambu Studio and replace the head and tail at `; MACHINE_START_GCODE_END` and `M981 S0`. Prices: `STRING_PRINT_PRICE_150`, `_200`, `_250`.

## Custom 3D portrait studio

[Detailed Claude Code task and acceptance criteria](docs/CLAUDE-CUSTOM-3D.md)

- Open `/ka/custom-3d/bust`, `/en/custom-3d/bust` or `/ru/custom-3d/bust`. In Windows preview the Georgian studio is at http://127.0.0.1:3010/ka/custom-3d/bust. The launcher intentionally turns off paid providers. You can submit a manual request and see it at http://127.0.0.1:3010/admin/custom-3d.
- Upload one photo per angle: front (required), left profile, right profile, back and from above. Each generated view is drawn from the matching photo, so profiles follow the real silhouette. For a couple every photo shows both people together. The customer then picks a stand template (museum, classic, minimal, heart, shown as real renders), 10/12/15 cm total height, PLA color, an optional raised inscription and design notes.
- One AI portrait uses four GPT Image edit calls and, only after the customer approves, one Tripo multiview generation (H3.5, detailed geometry, upscale, 700 000 triangles). The views are drawn in order and each one receives every render made before it, so hair, clothing and pedestal stay one consistent object from all sides. Couples use the same four calls and one Tripo job for one sculpture with joined shoulders. Changing the preview color or repositioning a portrait on its base uses no provider credits.
- The image model sculpts the pedestal (socle) as part of the bust: the museum template's chest flows into a tall turned pedestal, the others stand on a short socle. The flat plinth in the template's shape and the inscription are then built geometrically (`scripts/bust-mesh.mjs`): exact size, a flat bed, raised letters that are never misspelled. Long names widen the plinth so letters stay at least 5.5 mm (4.5 mm on the heart's top face). Every profile only steps inward or flares ≤ 45°, so the stand prints without supports. `npm run bust:stands` re-renders the template pictures in `public/bust/bases/` from the same code (with a faceless mannequin).
- While views or the model are made, the studio shows honest progress: each view's slot, Tripo's own percentage, time left, and the percentage in the browser tab. A per-minute OpenAI rate limit (429) or a temporary fault is retried (up to 4 times); an empty OpenAI or Tripo account fails the draft and alerts the owner on Telegram, at most hourly.
- A placed order reaches the owner's Telegram as the full details, one album (the four views and the customer's photos, captioned) and the print-ready STL (under Telegram's 50 MB limit; otherwise download it from the admin).
- Orders enter the studio request queue with a `3D-` reference. They await review and confirmation, with no automatic payment or print. Only the signed-in operator can download original GLBs and the full manufacturing STL. The owner of a draft can inspect the views and a reduced mesh. Any 3D preview delivered to a browser can be saved by that visitor.
- `/admin/custom-3d` shows the usage counter and orders. Open an order to see the references, available views, models, dimensions, color, inscription and contact details.

### Enable a paid pilot on your server

1. Use a long-running Node.js 24 process with a private writable persistent volume mounted as `DATA_DIR`. Back up the whole existing volume before deploying. The first server start migrates SQLite automatically. Use one app instance with the volume on local disk. The queue runs in the Node instrumentation hook. Static hosting and short-lived request functions cannot run this worker. Keep the project root as the working directory with `scripts/bust-mesh.mjs`, runtime fonts and dependencies present.
2. Set a private, strong `ADMIN_PASSWORD` in the server environment and use HTTPS. Copy only the required names from `.env.example`. Keep credentials out of the browser, Git and screenshots. Keep AI disabled while checking manual orders. The local preview password has no production role.
3. Choose the retail prices in GEL using `BUST_PRICE_1_100`, `BUST_PRICE_1_120`, `BUST_PRICE_1_150` and the equivalent `BUST_PRICE_2_*` for couples. Empty prices mean the studio will quote. Delivery comes from shop settings. Verify available filament colors, privacy notices and fulfillment terms before accepting real orders.
4. To test with real services, supply `OPENAI_API_KEY` and `TRIPO_API_KEY`, set `BUST_AI_ENABLED=true` and start with `BUST_DAILY_PORTRAITS=1` for one authorized portrait or `2` for a couple. The default allowance is six portraits per UTC day across the whole site. Zero blocks new AI work. The allowance counts starts, including failed or abandoned work. Set independent spending controls with each provider. Limit public traffic at your trusted proxy, overwrite incoming client-IP headers and allow multipart bodies up to 52 MiB. Individual images are at most 8 MiB, JPEG/PNG/WebP, 256 px minimum on both axes, 48 MP maximum.
5. Run `npm ci`, `npm run lint`, `npm run build`, `npm run test:orders`, `npm run test:bust`, then `npm start`. The test scripts use isolated temporary databases. The bust suite uses local API responses and synthetic meshes. It checks the server contract and geometry path without incurring provider costs. Restart the server after changing environment values.
6. On an authorized pilot, confirm the actual account supports `BUST_IMAGE_MODEL` and `BUST_TRIPO_MODEL`. Defaults are `gpt-image-2` and `v3.5-20261108`. Check both profiles, the rear view, portrait likeness, task costs, orientation, signed asset host and a real slicer preview. If the provider returns a different verified CDN host, add only that exact hostname to `BUST_ASSET_HOSTS`. Never add a customer-controlled host. No redirects are followed. Images are rendered sequentially and the customer must approve them before Tripo receives any view.

### Files, recovery and printing

- References are re-encoded, metadata stripped and stored under `DATA_DIR/uploads/busts/<job-id>` with the views and meshes. A private same-browser cookie lasts 24 hours. Unordered inactive drafts expire after 24 hours and are swept hourly while the server is running. This applies to local files. Review provider retention separately. Submitted orders are retained for fulfillment. Use a studio retention policy and handle deletion requests in both the database and private files.
- The small admin backup ZIP contains the database and public shop photos. **Back up the private uploads separately.** Use a consistent volume snapshot or stop the app before copying the entire data directory. Protect backups like the original data.
- Jobs persist through page refreshes. An expired lease with an uncertain charge is marked for review. Check the provider dashboard before initiating any new paid attempt. `mesh_review` indicates that the input needs inspection. Preserve any available source GLB. The customer may request manual handling even after generation fails.
- Tripo runs without texture or PBR. The local mesh process expects a self-contained Y-up GLB, rotates the requested X-forward output toward the plate front, cuts the lower 4%, adds a geometric base, mounts and optional font outlines, then checks connectedness, volume, selected height and a 245 mm footprint limit. A couple must be connected above the mount. The viewer supports 90° adjustments of the complete sculpture before ordering. Unsupported, broken, detached or oversized geometry needs manual work.
- Always inspect the full STL in Bambu Studio in millimetres. Confirm likeness, both profile directions, the plate contact, bridges, base connection, wall and letter thickness, overhangs, supports and the actual sliced layers. A connected mesh cannot guarantee a good physical print. No printer integration is enabled.

## What to edit, and where

| What | File |
|---|---|
| Prices, delivery fees, promotion, social links, where "Order" buttons lead | `src/config/site.ts` |
| Photos and their alt text (all three languages) | `src/config/images.ts` |
| All site text | `src/i18n/dictionaries/ka.ts`, `en.ts`, `ru.ts` |
| Colours and typography | `src/app/globals.css` |

### Prices
`site.sizes` in `src/config/site.ts`. They are reference prices; confirm them before publishing.
The 15% discount for two figurines is ready but **off**. Set `promotion.enabled: true` only once it's confirmed.

### Shop (`/ka/shop`) and cart
- **Products.** All products live in **`src/config/products.ts`**: name, description, category, size variants and prices, in all three languages.
  To add a product, copy one block and give it a new `id`. Its photo goes at `public/images/shop/<id>.jpg`.
- **Prices.** A number in GEL, or `null` for "price on request".
  **Couple and family figurines are currently `null` — set their prices before publishing.**
- **Cart.**
  - The cart icon in the header opens a side panel (a bottom sheet on phones).
  - The cart is remembered in the visitor's browser.
  - "Checkout" leads to the order form, which lists the cart items.
- **Prices are recalculated on the server** from `products.ts` when an order is sent, so nobody can change a price in their browser.

### Vallejo market (`/ka/market`)
- **Data:** price lists + catalogs live in `vallejo/`. Re-import after a new price list: `npm run market:import`
  (needs Python with `pymupdf`). Colors are read from the catalog's own sRGB swatches.
- **Real product photos:** put Vallejo's official photos into `vallejo/photos/` (any sub-folders). The file name
  must contain the reference (`70951`, `70.951`) or the EAN barcode. Then run `npm run market:photos` — matched
  products switch from the drawn bottle to the real photo automatically; unmatched files are listed.
- **Photos from Vallejo's PDFs:** `vallejo/charts/` holds the official color charts. `scripts/vallejo/charts.json` lists
  which picture in which PDF is which product (codes read from the labels), the example bottle of each range, the
  wide artwork and the brochure covers (`vallejo/photos/categories/`). `npm run market:import` cuts them out again.
  Products without their own photo show their exact catalog color next to the range's real bottle (black & white,
  code strip cleared, so it never shows a wrong code).
- **Hand-checked picture fixes (`charts.json`):** `products` also maps brushes, tools, books, sets and auxiliaries
  to their own catalog photo (one photo can serve several sizes); `clips` cuts a product out of a catalog page
  (spare blades, needle, nozzle set); `noPhoto` drops catalog photos that show something else; `examples` sets the
  illustrative picture where the PDFs have none (`{"art": …}` = a drawing in `scripts/vallejo/art/`, e.g. O-rings,
  compressors); `colors.fixed` gives a color where a chart prints a texture. One-color sets ("Forged Red", 4 colors)
  show their Light / Base / Shade / Airbrush colors. Re-run `npm run market:import` after editing.
- **Bottles in each product's color:** `images.mjs` builds a paint map per range bottle (`public/market/lines/*-paint.webp`:
  alpha = where the paint shows, grey = its light & shadow). The store fills that area of the black & white bottle with
  the product's exact color and puts the photo's shading back on top (`mix-blend-mode: hard-light`). Hovering a tile
  floods it with the exact color and shows the HEX. Tubes keep a big color swatch beside the tube (their paint is
  only a label band). `charts.json → blankLabel` clears labels that print the example's own code & name.
- **Colors from the charts:** ranges the catalogs don't swatch (Squidmar, Acrylic Artist/Studio/Fluid, Liquid
  Watercolor, Textile, Premium, primers) are sampled from the official charts — `charts.json → colors` says where each
  chart's swatches sit. Sets show the exact colors listed under them in the catalog; anything left without a photo
  or color gets an example picture (same item in another size, the range's bottle or cover), labelled as such.
- **Search** (`src/lib/market/search.ts`) works in Georgian, English and Russian on every page language: names, codes,
  barcodes, color families ("წითელი"), product types ("ფუნჯი", "ლაქი", "აკრილი") and categories. Georgian and Russian
  word endings are ignored. To teach it a new word, add it to `NAME_WORDS` (from the English name) or `LINE_WORDS`.
- **Prices:** Price = ⌈base € × multiplier × rate⌉ ₾ (base = Vallejo partner price, multiplier 3). Change the formula,
  the EUR rate (one click fetches the National Bank rate) and single prices in the **admin panel** (`/admin`);
  `src/config/market.ts` only holds the starting values. Prices are always re-checked on the server.
- **Official partner badge:** `officialPartner: true` in the same file.
- **Payments (Flitt):** test mode while no keys are set. Live: set `FLITT_MERCHANT_ID` and `FLITT_SECRET_KEY`
  (see `.env.example`; `FLITT_TEST_MODE` stays empty). Flitt calls `/api/market/flitt-callback` (signature-checked);
  every new order and every confirmed payment is sent to your Telegram.

### Ordering
- **Order builder.** It's on the home page (`#order`) and on its own page at **`/ka/order`** (also `/en/order`, `/ru/order`).
  Use the standalone page as the link in your Instagram bio, stories and ads.
  1. The visitor picks a size, who the figurine is for and the occasion.
  2. They add up to 6 photos.
  3. The site writes the order message.
- **The order form.** The customer fills in:
  - size;
  - photos (required, up to 6);
  - name and mobile number (both required);
  - delivery address (optional);
  - where to contact them: WhatsApp, Telegram or Messenger, plus their Facebook name if they pick Messenger;
  - extra wishes (optional).
- **Delivery.** "Send order" saves the request with its photos in the admin panel (**Figurine requests**) and
  sends everything — the details plus the photos as an album — to your Telegram.
  If the customer chose WhatsApp or Telegram, the order includes a one-tap link to message them back.
- **If sending fails**, the form offers a Messenger link, so the customer is never stuck.

#### Connecting Telegram (about 2 minutes)
1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name, e.g. "PIJILO Orders".
2. Copy the token it gives you and paste it after `TELEGRAM_BOT_TOKEN=` in **`.env.local`** (project root).
3. Open your new bot in Telegram and press **Start**, or send "hi".
4. Run `npm run telegram:setup`. It saves your chat ID to `.env.local` and sends you a test message.
5. Restart the site (`npm run dev`, or `npm run build && npm start`).
6. On the server, add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` to the host's environment variables, then redeploy.

Keep the token private. `.env.local` is already excluded from git.

**What arrives in Telegram** (admin → Settings → Telegram notifications, with a "send a test message" button):
figurine requests (always, with the photos); Vallejo market — a new order before payment, the **paid order in full**
(products, customer, address, what to bring in from the supplier), a failed payment (a customer to call back);
in-store sales from the scanner. On the live https site every message links to the order in the admin panel.
(`TELEGRAM_API_URL` can point to a self-hosted Bot API server; leave it unset.)

**Bot commands — the same bot answers you** (only your chat; anyone else gets "private bot"). Send `/start` and
buttons appear under the typing field:
- 📊 `/today` — revenue, profit, average order, yesterday, what to ship, new figurine requests, supplier list;
- 📅 `/month` — this month vs. the same days last month, profit and margin, pace to month end, top 3, last month's total;
- 📦 `/ship` — paid orders to send (oldest first), tap one to open it;
- 🧾 `/restock` — what to order from Vallejo (sold "to order") and what is running low;
- 🔥 `/demand` — most viewed / added / sold products and what visitors search for (30 days);
- type a **product code, barcode or name** (`70.950`, `შავი`) → price, stock, sales; an **order number** → the order.

Under a paid order: **✅ Sent** → then **🏁 Delivered** or **↩️ Undo** — the status changes in the admin panel too.
On the live site the bot also sends an **evening summary at 21:00** (skipped on a quiet day) and **last month's
summary on the 1st** (admin → Settings → Telegram, both can be switched off).

How messages reach the bot (`src/instrumentation.ts` → `lib/server/bot-runner.ts`): on the live https site Telegram
calls `POST /api/telegram` (webhook with a secret header, set automatically at start-up); on a computer the server
fetches the messages itself. When the live site is up, a copy running on a computer stays quiet, so nothing is
answered twice. Nothing to configure — the same `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`.
- Most "Order" buttons on the home page scroll to the builder.
- **`site.orderUrl`.** The chat the builder opens. It's currently the PIJILO Messenger link (`https://m.me/61588386519975`).
  To send people to the Facebook page instead, set it to the Facebook URL.
- **`site.instagramDm`.** The second channel, an Instagram direct message. Set it to `null` to hide it.
- **Message wording.** `builder` in the dictionaries.

### Trust and season
- **`site.socialProof.facebookFollowers`.** The real Facebook follower count shown in the hero. Update it occasionally, or set it to `null`.
- **`site.reviews`.** Real customer quotes only, shared with their permission. The block stays hidden while the list is empty.
- **`site.seasonal.enabled`.** The "New Year gifts — order in good time" pill in the hero. Turn it off after the holidays.

### FAQ
`faq.items` in each dictionary. Delivery prices are filled in automatically.
**Please confirm the answers before publishing**, especially "How long does it take?".
The FAQ is also published as FAQPage structured data for Google.

### Social links
`site.social`. Set a value to `null` to hide that network everywhere.

## Admin panel (`/admin`)

The owner's back office — works on a phone and on a computer, in Georgian.

- **Sign in:** `/admin` with the password from `ADMIN_PASSWORD` (`.env.local` locally, the host's environment
  variables online). 5 wrong passwords lock that device for 10 minutes. Changing the password signs everyone out.
- **Dashboard:** today / 7 / 30 days revenue, profit, average order, a 30-day chart (site vs. shop), orders to ship,
  new figurine requests, low stock, best sellers.
- **Orders:** every web order (saved before payment, marked paid by Flitt) and every in-store sale. Change the status
  (paid → shipped → completed, cancel, refund — stock goes back automatically), private notes, print, CSV export.
- **Figurine requests:** the order form's requests with the customer's photos (private, admin only), status and
  quick WhatsApp / Telegram / call buttons. Telegram notifications keep working as before.
- **Products:** all Vallejo products + your own. Search by name, code or barcode, filters (in stock, running low,
  to order, stock-only, on sale, hidden, own), quick ± stock. Per product: manual price or the formula, "old price" for
  a sale (shown crossed out with −X%), stock count, "when not in stock" rule, hide from the shop, stock history,
  units sold, margin.
- **Your own products** (`/admin/products/new`): scan the barcode (or type it), name, brand, category, size, photo
  (resized automatically), cost and price (suggests cost × multiplier), sale price, stock. They appear in the market
  at once, with their own page, cart and card payment — exactly like the Vallejo products.
- **Scanner** (`/admin/scan`): phone camera or any USB barcode scanner (they type like a keyboard). Three modes:
  *Receive* — a goods-receipt list: every scan adds +1 (or type the quantity, +5 / +10 / +12), then "confirm" adds
  everything to stock at once and lists the paid orders that were waiting for those products;
  *Sell* — in-store sale: cash (with change) / card / transfer, discount — stock and statistics update;
  *Check* — price, stock, quick edit. Lists survive a page refresh. You can also type a product code (`70.950`).
  The camera only works on `https://` (the live site) or `localhost`; on a local network address use a USB scanner.
- **Vallejo barcodes:** 2,670 of the 2,673 catalog products carry their EAN-13 from the official price lists, so a
  scan finds the product directly. Every Vallejo barcode is `8429551` (Acrylicos Vallejo's GS1 prefix) + the 5-digit
  product code + a check digit (70.950 Black → `8429551709507`); an unknown Vallejo barcode is still recognised and
  the "new product" form is pre-filled with brand, code and category.
- **Stock and "to order":** the number on a product = units on the shelf. The shop shows "In stock · N" / "Only N
  left"; a product that is not on the shelf shows "Not in stock — special order" (ka: „ინდივიდუალური შეკვეთით“) and
  can still be bought — the delivery time is agreed with the customer after the order. Settings → stock: on/off and
  an optional delivery time shown on the site (default: none); per product: "only from stock". The market has an
  "All products / In stock" switch (`?stock=1`), shown while at least one product is on the shelf.
  Units sold that way push the count below zero — they appear in **To order** (`/admin/purchase`: grouped by series,
  with Vallejo codes, quantities and € prices, CSV / print) until you scan the delivery in. Orders show which lines
  are still waiting and turn "arrived ✓" once the stock comes in. In-store sales never push stock below zero.
- **Statistics:** 7 / 30 / 90 / 365 days, by category, channel and payment, best sellers with profit, stock value at
  cost and at retail, slow movers. **Customers:** who buys and how much. CSV exports open in Excel.
- **Analytics** (`/admin/insights`): what visitors open, add to the cart, search for and buy in the market — the most
  wanted products (sortable by demand / views / cart / sales), demand by colour, series and category, the shopper's
  path (market → product → cart → checkout → paid), top search words and searches that found nothing, and
  **"what to order from Vallejo"** with a suggested quantity (CSV). Counted anonymously: daily totals only, no
  cookies, no IP addresses; repeat views within 30 minutes, bots, "Do Not Track" browsers and the signed-in owner
  are not counted (`/api/t`, `src/lib/server/insights.ts`).
- **Site photos** (`/admin/photos`): upload real photos for every place on the site (hero, gallery, photo → figurine,
  gift section, steps, shop cards) from a phone — they are resized to WebP and appear at once in all languages.
  An uploaded photo wins over a file in `public/images`.
- **Settings:** price formula and EUR rate, delivery fees, stock rules ("to order" on/off, delivery time, low-stock
  level), **business details** (shown on the legal pages and in the footer), a sale (−X%) on a whole range or
  category, **backup** (one ZIP: database + product and site photos), and clearing **test orders** before launch.
- **Dashboard → "Ready to go live?"**: a checklist (photos, business details, live payments, Telegram, https address,
  strong password, recent backup, no test orders) that disappears once everything is done.

**Data:** everything the admin panel stores lives in one SQLite file, `data/pijilo.db`, plus uploaded photos in
`data/uploads/` (folder set by `DATA_DIR`). It is not in git — download a backup from Settings regularly
(to restore: unzip it into the `DATA_DIR` folder while the site is stopped).
Without a database the shop still works on the plain catalog.

**Safety:** admin sign-in is locked after 5 wrong passwords per address (and after 40 wrong passwords overall in
15 minutes); the public forms are rate-limited; payment callbacks are signature-checked; customers' photos are only
visible inside the admin panel; every page is sent with basic security headers (`next.config.ts`).

## Legal pages

`/ka/info/delivery`, `/returns`, `/terms`, `/privacy` (all languages) — linked in the footer and at checkout, as card
payment providers require. Texts: `src/content/legal.ts`. Fill in the business details (registered name, ID code,
address, email, phone) in the admin panel → **Settings → Business details** (starting values: `site.ts → legal`);
empty values are hidden. Have a lawyer review the texts.

## Photos

**Easiest: admin panel → Site photos** — upload from a phone, it appears at once (no redeploy).

Alternatively each photo slot has a fixed file path. **Drop a photo at that path and it appears automatically** (restart `npm run dev` or redeploy).
`.jpg`, `.jpeg`, `.png`, `.webp` and `.avif` all work, whatever extension the config shows.
Until a file exists, the site shows a drawn figurine; during `npm run dev` it is also labelled with the exact path it expects (visitors never see the path).

| Slot | Path in `public/` | Shape |
|---|---|---|
| Hero — figurine (large arch) | `images/hero/hero-figurine.jpg` | portrait ~3:4 |
| Hero — original photo (polaroid) | `images/hero/hero-photo.jpg` | square |
| Gallery — couple | `images/gallery/couple.jpg` | 4:5 |
| Gallery — individual | `images/gallery/individual.jpg` | 3:4 |
| Gallery — special gift | `images/gallery/special.jpg` | 4:5 |
| Gallery — family | `images/gallery/family.jpg` | 5:4 |
| Gallery — details close-up | `images/gallery/details.jpg` | square |
| Photo → figurine: the photo | `images/gallery/before-photo.jpg` | 4:5 |
| Photo → figurine: the figurine | `images/gallery/after-figurine.jpg` | 4:5 |
| Gift section | `images/gift/gift-moment.jpg` | 3:4 |
| How it works (optional, replaces the illustrations) | `images/process/step-1.jpg` … `step-3.jpg` | square |

Use real PIJILO photos only, at least 1200 px on the long side. Next.js resizes and compresses them automatically.
To change captions or alt text, or to add or remove gallery items, edit `src/config/images.ts`.

## Logo

`public/brand/` contains:

- `wordmark.svg` — the site logo (header and footer): clean vector "PIJILO" lettering in the brand
  colours (PI blue `#3B6FE0`, JI yellow `#F5AD22`, LO orange `#F07F2C`). The browser-tab icon
  (`src/app/icon.svg`) uses its blue "P". Logo size is set in `src/components/Logo.tsx`.
- `logo.png` — the original full logo with the PIJILO couple (social share image)
- `mascot.png` — the PIJILO couple (above the final call to action)
- `wordmark.png` — the original 3D lettering (no longer used on the site)

`logo.png` and `mascot.png` were cut out of the logo shown on the Facebook page. For the sharpest result, replace them
with the original files (transparent PNG or SVG) under the same names. An `.svg` with the same name takes priority.

## Deploy

The admin panel keeps its data in a file (`data/`), so the site needs a **Node.js server with a persistent disk**:
a small VPS (e.g. Hetzner, DigitalOcean), or Railway / Render / Fly.io with a mounted volume. Serverless hosting
without a disk (plain Vercel) would lose orders and stock — don't use it for this site.

1. Push the repository to GitHub and connect it to the host (Node 22+; build `npm run build`, start `npm start`).
   A `Dockerfile` is included for hosts that build containers (Railway, Render, Fly.io, any VPS with Docker).
2. Mount a persistent volume and set `DATA_DIR` to it (e.g. `/data`).
3. Environment variables (see `.env.example`): `NEXT_PUBLIC_SITE_URL` (e.g. `https://pijilo.ge` — also needed at
   build time), `ADMIN_PASSWORD` (a new one, 12+ characters), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and for real
   payments `FLITT_MERCHANT_ID` and `FLITT_SECRET_KEY`.
4. Attach the domain with HTTPS (needed for card payments and the phone-camera scanner).
5. Copy your local `data/` folder to the volume (or upload a backup ZIP's contents) to keep orders, stock and photos.

Pages are prerendered and refresh themselves: at once after an admin change, and within a minute after a deploy.

**Before launch** the admin dashboard shows a checklist: real photos (admin → Site photos), business details
(admin → Settings), live Flitt keys, Telegram, https address, a strong password, a backup, no test orders.
Then place one real order end to end. A plain static export is not supported (`src/proxy.ts`).

## Languages

- `/` goes to the language the visitor chose last (cookie `pijilo-locale`), otherwise Georgian.
- Switching language keeps the scroll position.
- Each language has its own title, description, keywords, `hreflang` links and share image.
