# PIJILO studio and shop

Storefront and studio for PIJILO / პიჭილო, personalized figurines from photos (made in Georgia).
Georgian (default), English and Russian at `/ka`, `/en`, `/ru`.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Motion and Lucide.

## Run it locally

Use Node.js 24 (the server uses node:sqlite).

### Personalized 3D and Telegram on port 3100

1. Install Node.js 24. Keep your current private `.env.local` and back up your existing `data/` folder when moving to a new checkout. For a fresh setup, copy `.env.example` to `.env.local` beside `package.json`.
2. Set `OPENAI_API_KEY` for AI previews and `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` for studio notifications. Lithophane design and printing work without either service. Keep these variables server-side. A private chat needs to start the bot first. Run `npm run telegram:check` to check bot and chat access without posting a message.
3. Run `START-STUDIO.cmd` on Windows. On other platforms run `npm ci` once and then `npm run studio`. Open [Lithophane](http://127.0.0.1:3100/ka/custom-3d/lithophane), [PIJILO four-view figurines](http://127.0.0.1:3100/ka/custom-3d/pijilo), [Personalized 3D](http://127.0.0.1:3100/ka/custom-3d) or [PIJILO Pop](http://127.0.0.1:3100/ka/custom-3d/pop). Use the same hostname throughout to keep your draft cookie.
4. [Admin](http://127.0.0.1:3100/admin) uses `ADMIN_PASSWORD` or the local password in `data/local-password.txt` under the selected data directory. The Studio launcher binds to loopback, uses configured integrations and keeps card payments in test mode. Restart after editing settings. Only run one copy of the bot in polling mode.

**Studio can create paid images and send real messages.** `START.cmd` remains an isolated demo on 3010. The preview launcher blanks OpenAI and Telegram credentials. On a hosted server set a strong admin password, persistent writable `DATA_DIR`, and the real HTTPS origin before building.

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

`/ka/custom-3d` (also `/en`, `/ru`) is the hub for everything made from the customer's own photo: PIJILO Pop (`/custom-3d/pop`), the 3D bust (`/custom-3d/bust`), lithophanes (`/custom-3d/lithophane`), String Art (`/custom-3d/string-art` and `/custom-3d/string-art-print`) and the PIJILO figurine (`/custom-3d/pijilo`). The original direct order form and shop cart remain available at `/{locale}/order`.

## Lithophane studio

![Globe on a wooden LED base, heart keyring and faceted photo lamp](docs/PIJILO-Lithophane-Samples.webp)

[View the Georgian lithophane editor](docs/PIJILO-Lithophane.webp)

Open `/{locale}/custom-3d/lithophane`. The sample can be explored without sharing any images. To order, upload your own JPG, PNG or WebP, at least 300 pixels on both sides and up to 12 MB. The browser handles rotation, cropping, exposure, contrast, sharpening, automatic levels and the backlight simulation. The 3D viewer has a 2D fallback. The illuminated preview is an approximation. White filament, lamp intensity and viewing distance affect the finished piece.

- Flat prints support rectangles, squares, circles, hearts, hexagons, ovals, arches and diamonds. Enter 28–210 mm dimensions. A square, circle, heart or diamond keeps equal width and height. The 45 mm keyring preset can be edited. Enable the through-hole independently, adjust diameter (2–8 mm in 0.5 mm steps, capped for small pieces) and edge allowance (2–5 mm). On hearts put it on either lobe or in a reinforced centre tab.
- A 90° arc has separate height and inner arc length. Round cylinders have two to six panels. Choose flat faces for a three- to six-sided prism. Height is 45–200 mm and outside diameter is 55–190 mm (circumscribed circle for a prism). Upload one image per panel in order or repeat one. Each slot keeps its own crop, rotation and tone settings. Missing photos show the sample and block checkout. Allow up to 76 MiB per multipart order at the reverse proxy.
- The globe uses a front projection and a hollow 70–190 mm shell. The adjustable neck sits 2 mm into a wooden LED base. Select oak or walnut and specify the base diameter, thickness, neck height and clear LED aperture. Admin provides separate globe and base STL files plus a 1:1 SVG drilling template. Print at 100% on paper large enough for the template and measure the 50 mm scale bar. The through-hole and recess are dimensioned for the selected aperture, with 0.3 mm clearance per side around the collar. Check the fit against the actual LED module and machine a test piece. The wood finish is an order preference. Hardware and wiring are not modeled.
- Configure GEL prices via `LITHO_PRICE_<FLAT|ARC|LANTERN|GLOBE>_<100|120|150>`. Empty prices and custom outlines, holes, sizes and multi-photo lamps are quotes. Standard globe prices include the default oak LED base. Standard cylinder pricing applies to the three-panel round single-photo model when height and diameter match, and to legacy cylinders. Delivery uses shop settings.
- Each order retains its normalized photos, proof, tone maps and parameters under one private `LT-` reference. The existing Telegram queue sends order details, proof and photos when configured. Admin downloads stream on demand after checking the tone map digest. Legacy orders remain readable.
- Output units are millimetres. Shaped flats are exported back down with relief above +Z. Arc, cylinder, original rectangular and globe models stand upright. Check orientation, overhangs, wall thickness, adhesion and actual light transmission in a test print before producing customer orders. Verify the neck, globe overhangs and base fit in particular.
- After `npm run build`, run `npm run test:lithophane`. It covers 162 legacy settings, closed oriented surfaces, ring holes, multi-photo lamps, globe and base fit, private production downloads, pricing, duplicate orders and local Telegram delivery.

## OpenAI image edits and cost tracking

PIJILO, Pop and busts share the [GPT-Image-2.6 Sunburst](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst) edit settings. Blank model values, `gpt-image-2` and `gpt-image-2-2026-04-21` from older installations resolve to `gpt-image-2.6-sunburst`. Other explicit model IDs remain in force. Each edit requests one high-quality PNG. Sunburst also receives high planning complexity. Verify model access on the actual OpenAI account. The automated tests replace live APIs with local fixtures.

The admin dashboard shows today's image responses by product in Tbilisi time. Estimated USD uses reported tokens and standard uncached rates ($5 text input, $8 image input and $30 image output per million). The measured count excludes unrecognized rates and missing usage. Retries with no successful response can affect billing without appearing here. Tripo, discounts and taxes are excluded. Reconcile charges in OpenAI billing. Each bust angle is one image. API responses are aggregated without saving customer identifiers in the usage table.

## PIJILO figurines in four views

![The Georgian PIJILO figurine studio](docs/PIJILO-Four-Views.webp)

Open `/{locale}/custom-3d/pijilo` in Georgian, English or Russian. A front photo is required. The back and two profile photos are optional. Each slot accepts one JPG, PNG or WebP up to 12 MB with both sides at least 300 pixels. Choose one person or a couple together on one black base. Both people should appear in the couple’s front photo.

Customers select 15, 20 or 25 cm before generating. The optional design comment travels with each requested size. The server prompt in `src/lib/figurine/prompt.ts` keeps the studio’s 24/76 proportions, likeness, paintable shapes and FDM constraints. Each API call requests one square PNG with a 2 × 2 arrangement. The top row shows front and back. The lower row shows profiles facing left and right. The first successful sheet guides later sizes regardless of which size the visitor chose first. A generated image can contain mistakes, particularly when side or rear references are missing. Review the result before sculpting or printing.

- **Generation** uses the server’s `OPENAI_API_KEY`. The defaults are `PIJILO_IMAGE_MODEL=gpt-image-2.6-sunburst`, high quality and `PIJILO_IMAGE_SIZE=2048`. The optional lower resolution is `1024`. Without a key or with `PIJILO_AI_ENABLED=false`, visitors can still request a figurine manually. The studio creates image references and does not call Tripo.
- **Cost control** reserves one attempt per explicit size request. The default `PIJILO_DAILY_SHEETS=18` covers up to 18 initial sheets per Tbilisi calendar day. Additional sizes and retries each use one slot. Failed and interrupted attempts stay counted. Switching sizes, refreshing, downloading or ordering a ready design does not trigger another API call. Old three-sheet drafts remain readable.
- **Review and order** lets the customer switch sizes, inspect or download each sheet, and approve a single size. Catalog prices and current delivery fees are checked on the server. Couples follow the catalog's quote pricing. A `PJ-` request contains the selected PNG first, original references in angle order, the design comment, optional order notes and delivery details. Admin and Telegram receive the same selection. The browser can resume a draft for 24 hours.
- **Testing** uses `npm run build` followed by `npm run test:figurine`. A fixture replaces OpenAI with a sample PNG and a loopback server captures Telegram calls. These tests exercise reference mapping, prompt and output settings, failed-size recovery, authorization, quotas, idempotency, order price and attachment selection. They do not evaluate the visual quality of a paid generation.

## PIJILO Pop

![PIJILO Pop studio in Georgian](docs/PIJILO-Pop.webp)

The customer submits one to three JPG, PNG or WebP photos, up to 12 MB each, at least 300 pixels on the shorter side. A couple shares one base. The studio accepts optional pose, outfit and inscription notes. The server rotates the photos, removes metadata and sends them to OpenAI with the design instructions only after consent. The result is one square, high-quality image preview. Print preparation follows studio approval. The Pop flow does not call Tripo or collect a payment.

- `POP_IMAGE_MODEL` defaults to `gpt-image-2.6-sunburst`. PIJILO Pop creates a single high-quality preview at `POP_IMAGE_SIZE=1024`. Choose `1536` for more detail and potentially higher cost. The private PNG can be downloaded without a second generation. With an API key, automatic previews are enabled unless `POP_AI_ENABLED=false`. Without image generation, a clearly labelled photo quote is available.
- `POP_DAILY_PREVIEWS` defaults to 20 attempts across the whole site per Tbilisi day. A request counts when it enters the queue. The server avoids repeating a possibly billed call after interruption. Unsubmitted drafts expire in 24 hours. A refresh in the same browser restores progress.
- Set optional prices in GEL per finished piece. For example, `POP_PRICE_2_150` is the full price for a couple on one base, 15 cm tall, excluding delivery. Empty prices mean quote on request. Shipping uses the admin rates.
- Orders appear under **Admin → Figurine requests** with a `POP-` number, the approved image first, the original references, contact details, notes and delivery. Back up the SQLite database and uploads together.
- Every new personalized request has a Telegram delivery status in the admin detail view. Text, albums and documents are tracked separately. Network failures and temporary limits are retried up to three times after the first attempt. Completed parts are skipped. A process interruption between remote acceptance and local confirmation can still duplicate a message. Use the order number to reconcile it.
- If delivery is marked failed or unconfigured, correct the credentials, start the bot or grant access, restart the server, then send the remaining parts from the request page. No historical backlog is broadcast when credentials are first supplied.
- Run `npm run build`, `npm run lint` and `npm run test:pop`. Tests use a temporary database, an intercepted image response and a loopback Telegram server. They cover duplicate submissions, private images, server prices, consent, budgets, disabled AI, rate limits, restart recovery and permanent delivery failures.

## String Art Studio v2

Both modes are available under `/{locale}/custom-3d/` for `ka`, `en` and `ru`.

- **Printed** at `string-art-print` builds a frame and filament strands on a Bambu Lab P2S. Sizes are 15, 20 and 25 cm. A square stops at 20 cm to clear the excluded bed corner.
- **Hand-wound** at `string-art` builds a frame for one continuous length of thread. Sizes are 20, 30, 40 and 45 cm with 160–400 pins, subject to spacing. The 20 cm frame prints as one piece. Larger frames have four parts.

Customers can try a sample, drop a JPG, PNG or WebP, inspect the original crop and tones, adjust the image, and save a full-size PNG. MediaPipe runs on the device. Several faces in a couple stay in one frame. The optional English prompts for a portrait, a couple or a pet target grayscale input for the algorithm. Copying a prompt sends no image. The customer can choose to use an external editor and bring its result back. Neither local generation nor checkout needs an AI API key.

The solver runs in a cancellable Web Worker with a chunked fallback. It separates local details from broad shadows, scores the remaining contrast along candidate lines and penalises crowded directions. It refines pairs of adjacent strands while keeping the path continuous. It excludes duplicate edges, nearby pins and paths crossing the cutout of a heart.

The print presets request up to 300, 500 or 800 pins. The UI shows the feasible count, with at least 1.22 mm between centres. For example, the 25 cm circle has up to 626 physical pins. The density control sets a budget of 600–1,450 strands. Preview and print share pin coordinates, launch offsets and the length-dependent strand width. The downloadable print simulation and studio preview use the same 1,400 px rasteriser. Lighting, material, tension and the wall change how the finished object looks.

### Orders and recovery

Run on Node 24 with persistent, writable `DATA_DIR` and the project scripts available to the Node process. Set `ADMIN_PASSWORD` to enable orders. Configure `STRING_PRINT_PRICE_150`, `STRING_PRINT_PRICE_200`, `STRING_PRINT_PRICE_250` and `STRING_PRICE_200`, `STRING_PRICE_300`, `STRING_PRICE_400`, `STRING_PRICE_450` in GEL before delivery. A blank price means the studio quotes the customer. Order submission takes no payment.

The server checks consent and validates the approved pin sequence against the selected geometry, visit limits and line count. Machine commands are generated only by the server. Each submission saves a request and a durable SQLite job together. Retrying the same form with the same key returns the same reference. The background process picks up interrupted jobs after the five-minute lease expires. It retries a failed build once after 30 seconds. For persistent failures check the server log, correct the cause and retry on the admin request page.

Files stay under `DATA_DIR/uploads/string-art/<reference>/`. Back up this folder and the database together. The signed-in admin can download the photo, preview and workshop files. Configured Telegram notifications also send the customer details, images and files to the owner chat.

- Printed orders produce `string-art.gcode.3mf` and `print.txt`. The customer preview stays upright. The complete plate, including the pins and all strands, rotates 180°. After removing the print, turn the portrait upright. Each loop closes at the bottom centre. A narrow outer rail supports the slower cover passes, followed by a retraction, short wipe along the rim and vertical lift. For compatible archived prints, the admin request offers an updated download based on the saved pin sequence. It keeps the original file and sends no new Telegram notification. Review the path and machine profile in Bambu Studio before printing. Validate with a physical sample on a P2S with a 0.4 mm nozzle, PLA and textured PEI before accepting production work. No job is sent to the printer automatically.
- Hand-wound orders produce frame STLs and `instructions.txt` with Georgian and English winding instructions.

Run `npm run lint`, `npm run build` and `npm run test:string-art`. The integration suite uses isolated storage and a mock Telegram server. It checks all supported printed pin layouts, the print preview, strand coordinates in the G-code, private downloads, duplicate submissions and malformed pin sequences.

The start and end G-code are Bambu Studio's own P2S output, kept in `scripts/string-art-print/`. Only the levelling area, the times and the final lift are filled in. To refresh them, slice a plain ring of the right footprint in Bambu Studio and replace the head and tail at `; MACHINE_START_GCODE_END` and `M981 S0`.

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
6. On an authorized pilot, confirm the actual account supports `BUST_IMAGE_MODEL` and `BUST_TRIPO_MODEL`. Defaults are `gpt-image-2.6-sunburst` and `v3.5-20261108`. Check both profiles, the rear view, portrait likeness, task costs, orientation, signed asset host and a real slicer preview. If the provider returns a different verified CDN host, add only that exact hostname to `BUST_ASSET_HOSTS`. Never add a customer-controlled host. No redirects are followed. Images are rendered sequentially and the customer must approve them before Tripo receives any view.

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
4. Enter the intended `TELEGRAM_CHAT_ID` in `.env.local` and run `npm run telegram:check` to verify access. Use `npm run telegram:setup` to send a real test to this chat. With no configured ID, setup requires confirmation of a single candidate chat and saves the ID only after a successful test.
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
