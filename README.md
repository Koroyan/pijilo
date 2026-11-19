# PIJILO — landing page

One-page site for PIJILO / პიჭილო, personalized figurines from photos (made in Georgia).
Georgian (default), English and Russian at `/ka`, `/en`, `/ru`.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Motion and Lucide.

## Run it locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev            # http://localhost:3000  (use -- -p 3100 if 3000 is busy)
```

Production check:

```bash
npm run build
npm start
```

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
- **Prices:** `src/config/market.ts` → `priceBase` (`"unit"` = dealer price, `"srp"` = recommended retail),
  `multiplier` (3) and `eurToGel`. Price = ⌈base € × multiplier × rate⌉ ₾. Prices are always re-checked on the server.
- **Official partner badge:** `officialPartner: true` in the same file.
- **Payments (Flitt):** test mode by default. Live: set `FLITT_MERCHANT_ID`, `FLITT_SECRET_KEY`,
  `FLITT_TEST_MODE=false` (see `.env.example`). Flitt calls `/api/market/flitt-callback`; every new order and
  every confirmed payment is sent to your Telegram.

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
- **Delivery.** "Send order" delivers everything — the details plus the photos as an album — straight to your Telegram. Nothing is stored on the site.
  If the customer chose WhatsApp or Telegram, the order includes a one-tap link to message them back.
- **Before Telegram is set up**, the form shows a Messenger button instead, so no button pretends to send.

#### Connecting Telegram (about 2 minutes)
1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name, e.g. "PIJILO Orders".
2. Copy the token it gives you and paste it after `TELEGRAM_BOT_TOKEN=` in **`.env.local`** (project root).
3. Open your new bot in Telegram and press **Start**, or send "hi".
4. Run `npm run telegram:setup`. It saves your chat ID to `.env.local` and sends you a test message.
5. Restart the site (`npm run dev`, or `npm run build && npm start`).
6. On Vercel, add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` under **Settings → Environment Variables**, then redeploy.

Keep the token private. `.env.local` is already excluded from git.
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

## Photos

Each photo slot has a fixed file path. **Drop a photo at that path and it appears automatically** (restart `npm run dev` or redeploy).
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

## Deploy (Vercel, recommended)

1. Push the folder to a GitHub repository.
2. On vercel.com: **Add New → Project**, import the repository. Keep the defaults.
3. Under **Environment Variables**, add `NEXT_PUBLIC_SITE_URL` = your final address (e.g. `https://pijilo.ge`).
   It's used for SEO, the sitemap and social share previews.
4. Deploy, then attach your domain under **Settings → Domains**.

Any Node.js host that runs `npm run build && npm start` also works.
The site uses a small `src/proxy.ts`, which redirects `/` to the visitor's language, so a plain static export is not supported.

## Languages

- `/` goes to the language the visitor chose last (cookie `pijilo-locale`), otherwise Georgian.
- Switching language keeps the scroll position.
- Each language has its own title, description, keywords, `hreflang` links and share image.
