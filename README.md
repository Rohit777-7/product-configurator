# Interactive Product Configurator: Logo Canopy Tent

A React + TypeScript configurator for a custom printed canopy tent. It is modelled on the
[MVP Visuals 10x10 Logo Canopy Tent](https://mvpvisuals.com/products/10x10-custom-canopy-tent).
Customers design each roof panel and valance in a 2D editor and see the result live on a 3D
model. Prices come from a pricing API. "Add to cart" hands a Shopify-ready payload and a
production PDF to the store.

- **Live demo:** https://product-configurator-rohit.vercel.app/
- **Iframe embed demo:** https://product-configurator-rohit.vercel.app/embed-demo.html, a mock storefront page that embeds the configurator

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (pricing, cart mapping, config validation, UV mapping)
npm run build      # type-check + production build into dist/
```

---

## What it does

| Requirement | Implementation |
|---|---|
| Customise sections independently | 8 panels (4 roof triangles, 4 valances), plus a printable panel for every side wall that is added. Each has its own background, text and logo layers. A background colour can go to one panel, its whole group (all roofs / valances / sidewalls) or the whole tent in one step |
| Text, images, colours, positioning | Text (font, weight, italic, size, colour, outline, letter spacing), PNG/JPG/WEBP/SVG upload, layer order, drag / resize / rotate, centre snapping, keyboard nudging, undo/redo. Artwork refits itself when a size change alters a panel's proportions |
| 2D editing + 3D preview, synchronised | The same renderer draws the 2D artboard and the 3D texture. Picking a panel in 2D turns the 3D camera to it. Clicking the 3D model (walls included) selects the panel and element under the cursor. Printed side walls, leg weights and the roller bag appear on the model when added |
| Structured configuration | Versioned JSON `Configuration` (below), validated on load, auto-saved as a draft, shareable via `?config=<id>` |
| Reusable architecture | The engine in `src/core` knows nothing about tents. A product is a `ProductDefinition` (data) |
| Shopify + dynamic pricing | `PricingService` (mock API with server-side price logic) → `Quote` with Shopify variant IDs → `CartAdapter` (`/cart/add.js`, postMessage, or mock). A confirmation modal shows the line items, total, PDF and exact cart payload |
| PDF production summary | Branded proof: order summary with 3D renders, specs and price; one artwork block per panel with dimension lines, safe area and an element spec in inches; sign-off block; assets and config JSON appendix |
| Embeddable via iframe | `?embed=1`, postMessage protocol (options, theme, cart), auto-height, host script `public/embed/configurator-host.js`, Shopify Liquid snippet |
| Responsive / optimised | Full-viewport app: the page never scrolls (see *App shell*). Light and dark themes. Opens full screen after the preloader. GLBs 10 MB → 0.6 MB. 3D and PDF code are lazy-loaded. Render-on-demand |

---

## Architecture

```
src/
├─ core/                     product-agnostic engine
│  ├─ types.ts               ProductDefinition, Configuration, Quote contracts
│  ├─ configuration.ts       defaults, validation/migration, artboard geometry, quote projection
│  ├─ store.ts               zustand store: immutable updates, undo/redo, selection
│  ├─ render/
│  │  ├─ panelRenderer.ts    THE renderer: draws one panel design (2D editor, 3D atlas, PDF)
│  │  ├─ atlasRenderer.ts    composites all panels into the model's UV texture
│  │  └─ imageCache.ts       shared decoded images
│  ├─ hitTest.ts             3D UV → panel → element (for click-to-select)
│  ├─ walls.ts               which side carries which wall (from the add-on quantities)
│  └─ pdf/
│     ├─ productionPdf.ts    jsPDF production proof (lazy-loaded)
│     └─ pdfImages.ts        logo, rounded preview cards, safe-area overlays, asset thumbnails
├─ products/
│  ├─ registry.ts            available products (?product=<id>)
│  └─ canopy-tent/definition.ts   panels, options, add-ons, models, measured UV layout
├─ services/                 integration boundary (interfaces + implementations)
│  ├─ pricing.ts             PricingService → HttpPricingService | MockPricingService
│  ├─ configurationService.ts  save/load configs, upload PDF → Http | localStorage mock
│  ├─ cart.ts                CartAdapter → ShopifyAjax | PostMessage (iframe) | Mock; buildCartPayload
│  ├─ embedBridge.ts         iframe protocol (resize, quote, set-option, add-to-cart)
│  └─ index.ts               picks implementations from env vars
├─ mock-api/                 "server side" of the mock: price book + pricing engine
├─ components/               React UI (viewer/, editor/, sidebar/, layout/, CartModal, Preloader)
│  └─ viewer/TentAccessories.tsx  leg weights and roller bag on the model
├─ ui/                       UI-only state: layout store, theme, fullscreen, ripple, brand art
└─ hooks/                    useQuote (debounced, abortable), useCheckout (save → PDF → quote → cart)
shopify/                     Liquid snippet + Cart Transform / webhook notes
public/embed/                host-page bridge script; public/embed-demo.html mock storefront
models-source/ + scripts/    original GLBs and the optimisation script
```

Data flows one way: **UI → store (Configuration) → renderers / pricing / cart**. Nothing reads
prices or geometry from component state.

### 1. 2D ↔ 3D synchronisation: one renderer, two views

The supplied GLBs share one print material (`fabric_Mat`), whose UV layout is a flattened
canopy: four roof triangles around the centre and four valance strips at the edges. I measured
this layout from the mesh data (UV occupancy and UV→surface tangent frames, scripts in
`scripts/`). It is stored per model as a rectangle plus a 0/90/180/270° rotation for each panel
(`definition.ts`). The tangent-frame check showed that no panel is mirrored, so each side is a
pure rotation of its upright view.

- `drawPanel()` draws a panel **upright**, in its own artboard space. The 2D editor calls it
  directly.
- `AtlasRenderer` calls the **same** function for every panel. It places each panel into its UV
  rectangle with the recorded rotation and uses the result as the `CanvasTexture` of the print
  material.
- The PDF calls it again at print resolution.

So the 2D view and the 3D view cannot drift apart: they are two outputs of one function over one
JSON document. The artboard aspect ratio comes from the UV rectangle, so artwork is not
distorted on the model.

**Sync path while dragging:** pointer move → `updateElement(…, {transient})` → the store
changes. `useAtlasTexture` is subscribed to the store **outside React**, so it re-draws the
canvas at most once per animation frame and sets `texture.needsUpdate`. The R3F scene does not
re-render. The canvas runs `frameloop="demand"`, so the GPU only works when something changed.

**3D → 2D:** a click on the canopy gives a UV coordinate. `uvToPanel` inverts the placement
transform and `elementAt` finds the topmost element, which is then selected in the editor. A unit
test round-trips every panel of every model layout through this mapping.

### 2. Configuration data model

```jsonc
{
  "schemaVersion": 1,
  "id": "cfg_MXQDI8NG1N8",              // assigned by the configuration service
  "productId": "canopy-tent",
  "options": { "size": "10x10", "frame": "commercial", "frameColor": "black", "production": "standard" },
  "addons":  { "full-wall": 1, "half-wall": 0, "weights": 1, "roller-bag": 0 },
  "quantity": 2,
  "panels": {
    "roof-front": {
      "background": "#1c64f2",
      "elements": [
        { "id": "img_x", "type": "image", "assetId": "asset_1", "x": 0.5, "y": 0.6, "width": 0.4, "rotation": 0, "flipX": false },
        { "id": "txt_y", "type": "text", "text": "ACME", "fontFamily": "Arial", "fontWeight": 700, "italic": false,
          "fontSize": 0.13, "color": "#ffffff", "strokeColor": "", "strokeWidth": 0.06, "letterSpacing": 0,
          "x": 0.5, "y": 0.68, "rotation": 0 }
      ]
    }
    // … one entry per panel
  },
  "assets": { "asset_1": { "id": "asset_1", "name": "logo.png", "mime": "image/png", "width": 800, "height": 800, "src": "…" } },
  "updatedAt": "2026-12-16T16:58:08.862Z"
}
```

- Positions and sizes are **normalised to the artboard** (0..1). One design renders correctly in
  the editor, on the 3D texture, in the PDF and at any print DPI. It also survives a size change.
  Physical inches are derived (`getArtboard`) from `printWidthIn × size.printScale`.
- **Size changes keep the layout.** Panels change proportions between sizes (a valance is
  much wider on the 10×10 than on the 5×5). `refitDesigns` re-expresses each element's
  horizontal position and image width for the new aspect ratio, then scales the panel's
  artwork down if it would leave the print-safe area. Text never overlaps a logo after a
  size change.
- `normalizeConfiguration` validates untrusted input (drafts, shared links, API responses)
  against the product definition. `schemaVersion` leaves room for migrations. It also repairs
  an untouched starter design whose elements collide (for example a draft saved before the
  refit existed), while leaving customer-edited panels alone.
- Assets are referenced by id. In the mock they are inline data URLs. With a real backend,
  `fileToAsset` would upload them and `src` would become a CDN URL.

### 3. Reusability: products are data

`ProductDefinition` describes:

- panels (shape, group, side, print width)
- option groups, with UI hints and **effects**, e.g. frame colour → tint material `Metal_mat`,
  size → model variant
- add-ons, palette and fonts
- one `ModelVariant` per GLB: URL, print material and UV placements

Adding a flag, table cover, T-shirt or backdrop means adding a definition, a GLB and a price
book. It needs no engine or UI changes: option groups, the panel picker, pricing requests, cart
mapping and the PDF are all generated from the definition. `?product=<id>` picks the product.

### 4. Pricing: an API contract, not UI logic

- The UI sends a **`QuoteRequest`**: an image-free projection of the configuration (options,
  add-ons, quantity, per-panel customisation counts). It receives a **`Quote`**: priced lines,
  totals, `quoteId`, expiry, and a Shopify variant per line.
- `MockPricingService` implements the same `PricingService` interface as `HttpPricingService`.
  It adds latency, honours `AbortSignal` and JSON round-trips the payload.
  The authoritative logic lives in `src/mock-api/` ("server side"):
  - base price by size × frame variant
  - option surcharges
  - per-panel customisation fees by panel group
  - logo prepress fee
  - add-ons priced per size
  - rush fee
  - volume discount tiers
- `useQuote` is debounced and cancellable, and it is keyed by the request JSON. Dragging artwork
  around (which doesn't change the price) never hits the API, and stale responses are dropped.
- At checkout the price is **re-quoted**, so the cart always carries a fresh, authoritative
  `quoteId`.
- To go live, set `VITE_PRICING_API_URL`. The backend implements `POST /quotes` with the same
  types (`src/core/types.ts`).

### 5. Shopify integration

Shopify can't take arbitrary prices from the AJAX cart, so the design is:

1. **Every chargeable quote line maps to a Shopify variant** (from the price book). The main
   line is the size × frame variant. Customisation fees, surcharges, add-ons and rush are
   *fee products*, i.e. variants priced at the fee.
2. `buildCartPayload` produces the `/cart/add.js` body:
   - visible line-item properties: size, frame, custom panels…
   - hidden properties: `_configuration_id`, `_quote_id`, `_quote_total`, `_production_pdf`
   - fee lines carry `_configuration_id` too, so operations can group them
3. Cart adapters:
   - `ShopifyAjaxCartAdapter` when served from the storefront origin (`VITE_SHOPIFY_CART_ROOT`)
   - `PostMessageCartAdapter` when embedded in an iframe. The host page performs the cart call
     on its own origin (`public/embed/configurator-host.js`, `shopify/snippets/product-configurator.liquid`)
   - `MockCartAdapter` for the demo. The confirmation modal (`CartModal.tsx`) shows a render
     of the customer's design, the visible line-item properties, the price lines and total,
     the PDF (open / download), copyable configuration and quote ids, and the exact Shopify
     payload in a collapsible section. On phones it becomes a bottom sheet
4. **Order ↔ configuration ↔ PDF:** checkout first saves the configuration
   (`ConfigurationService.save` → id) and uploads the PDF (`uploadDocument` → URL), then adds to
   cart with both references. An `orders/create` webhook can fetch them by `_configuration_id` and
   attach the PDF to the order (metafield / Files API).
5. For Shopify Plus, `shopify/functions/cart-transform.md` sketches price locking with a Cart
   Transform Function: a signed `_quote_id` and a single line, with no fee products.

Volume discounts appear on the quote. In Shopify they would be an automatic discount (or part
of the Cart Transform), so the payload doesn't emit them as lines.

### 6. Production PDF

`generateProductionPdf` (jsPDF, loaded on demand) produces a branded, stable, parseable proof.
Every page has a header (logo, section, configuration id) and a footer (date, page n / N).

- **Order summary:** status pill ("Awaiting approval"), a reference strip (configuration,
  quote, date, quantity), a large 3D render plus front, right, back and left renders (captured
  off-screen from the live scene and framed from the model's bounding sphere), the
  specification with colour swatches, and the price breakdown with quote validity
- **Artwork:** one block per panel, at print aspect, with:
  - dimension lines in inches, the print-safe area and the artwork's bounding box
  - a placement card with a plan-view locator showing where the panel sits on the tent
  - an element card per layer: centre, size, rotation, font, fill, outline, source file,
    mirrored
  - wide valances get a full-width layout
- **Proof approval:** checkboxes and name / signature / date lines for the customer sign-off
- **Data appendix:** an assets table with thumbnails and the configuration JSON in two columns
  (with inline images elided)

PDF metadata (`keywords`) carries `configuration:<id> quote:<id>`, so a stored file can be
matched back to its order. In production I'd generate the same document server-side (headless
Chrome or a PDF service) from the saved configuration. The generator only depends on the
configuration and the renderer.

### 7. Embedding (iframe)

- `/?embed=1&parentOrigin=https://shop.example` gives a compact chrome.
- **Configurator → host messages:** `ready`, `resize` (auto-height on mobile), `quote` (live
  price for the host page), `add-to-cart` (answered by `add-to-cart:result`).
- **Host → configurator messages:** `set-option` (e.g. preselect size from the product page)
  and `set-theme` (`light` / `dark`, to match the storefront). `?theme=` sets the starting
  theme too.
- Inside an iframe the preloader skips the full-screen prompt, since browsers block full
  screen in frames without `allow="fullscreen"`.
- Messages are namespaced (`source: 'product-configurator'`). When an origin is configured,
  messages are origin-checked on both sides.
- The build uses `base: './'`, so it can be served from any path or CDN folder.

### 8. App shell, responsiveness and realism

- **No page scroll.** The UI is a `100dvh` grid, and only the options panel scrolls internally.
  The layout is chosen by media query (`src/ui/uiStore.ts`):
  - **Wide** (desktops, tablets and phones in landscape): studio stage beside a 4-step panel
    (Size, fabric & frame → Design → Extras → Review) with the price and CTA pinned to its footer.
  - **Stacked** (phones and tablets in portrait): stage, then a collapsible bottom sheet with
    step tabs, then a fixed price + CTA bar (safe-area aware).
- **Stage views:** *Split* (3D above the 2D editor, on screens tall enough), *3D*, and *Edit 2D*.
  In *Edit 2D* the live 3D view shrinks to a picture-in-picture inset, so the 2D→3D sync stays
  visible even on phones. On small screens the Design step opens the 2D editor automatically,
  and the editor has its own previous/next panel switcher.
- **Realism:**
  - The artist's baked fabric texture is turned into a luminance shading layer and multiplied
    over the print in the atlas, so creases, seams and folds shade the customer's artwork like
    real cloth. This affects the 3D preview only; production artwork stays flat.
  - The canopy uses a `MeshPhysicalMaterial` with a light sheen.
  - Studio lighting comes from local Lightformers (no HDR download), with a soft directional
    shadow plus contact shadows.
  - Exposure is tuned so on-screen colour matches the artwork hex values.
- **Top bar:** brand, the product being configured with its size chip, short product
  highlights, and a toolbar (undo, redo, reset, full screen, theme) next to *Share*. It drops
  the less important parts step by step as the window narrows.
- **Light and dark themes** (`src/ui/theme.ts`). All colours are CSS tokens; the dark palette
  overrides them under `:root[data-theme='dark']`. The first theme comes from `?theme=`, then
  the saved choice, then the OS setting, and it follows the OS until the user picks one. A
  small inline script in `index.html` applies it before first paint, so there's no flash.
  Switching uses the View Transitions API to reveal the new theme in a circle from the toggle.
- **Full screen** (`src/ui/fullscreen.ts`). Browsers only allow full screen after a user
  gesture, so the preloader ends on an *Enter studio* button that opens the studio full screen
  (Enter or Space work too), with a *continue in window* link. A toolbar button toggles it
  later. Where full screen isn't available (iPhone Safari, iframes) the preloader exits
  straight into the studio.
- **Auto-rotate.** When the customer is idle the tent turns slowly and continuously. It stops
  the moment they drag, resumes 3 s after they let go, and pauses for 6 s after any edit or
  camera move so they can see the change. It's off under `prefers-reduced-motion`.
- **Colour scope.** The Design step's background colour has a *This panel / All roofs (or
  valances) / Whole tent* switch. The wider scopes recolour every panel in one undoable step.
- UI state (step, view, camera presets, colour scope) lives in a separate store, so it never
  leaks into the configuration, pricing or cart.

### 8b. Fabric shader, motion and preloader (three.js + GSAP)

- **Fabric finishes are product data.** A *Fabric finish* option group (matte polyester, satin,
  heavy canvas, coated vinyl) carries `fabricFinish` effects: PBR values (roughness, sheen,
  clearcoat, environment response) plus a weave pattern, scale and depth. The price book adds a
  surcharge per finish, each backed by its own Shopify variant.
  The picker shows lit "material balls" tinted with the customer's own canopy colour.
- **Procedural textile shader** (`src/components/viewer/fabricShader.ts`). The print
  material is a `MeshPhysicalMaterial` extended through `onBeforeCompile`:
  - a procedural weave (plain, twill, basket, or a pebbled coating), with per-yarn slub
    variation
  - derivative bump-mapping in world units, so relief depth doesn't change with zoom
  - thread-level shading and roughness
  - a fresnel rim tinted by the print
  - the weave fades out before it becomes sub-pixel, so there's no moiré at a distance
  - clearcoat (vinyl) keeps its own smooth normal, as a real lacquer layer would
  All finishes share one shader program, so switching never triggers a recompile.
- **Animated changes (GSAP):**
  - **Colour sweep:** a look change (background or element colour, artwork added, removed or
    copied; see `isStyleChange`) washes the new print over the old one from the canopy apex,
    with a noise-edged light band. The atlas keeps a snapshot of the previous print for this.
    Dragging, resizing and typing still update instantly.
  - **Finish change:** the material glides to its new PBR values while the weave relaxes,
    re-weaves and tightens.
  - **Other motion:** the price counts to its new value, step content staggers in, and the
    camera glides in on first load.
  - All motion respects `prefers-reduced-motion`.
- **Brand.** The storefront brand is **Tendra**, an original placeholder name. Its logo mark
  combines a canopy roof, a valance band and a centre pole into a "T". Name, copy and mark live
  in `src/brand.ts`, and `BrandMark` renders the mark. The top bar, preloader, PDF, title and
  favicon all follow it.
- **Sample artwork.** A new canopy opens branded rather than with placeholder text:
  - a Tendra logo badge (`public/brand/tendra-logo.png`) over the wide-tracked name on each roof
  - a logo + name lockup on each valance
  It comes from the product definition (`defaults.assets` and `defaults.starter`), is
  positioned for each panel's aspect inside the print-safe area, and is ordinary editable
  artwork. Because it includes an image, the default quote includes the per-panel logo
  prepress fee.
- **Preloader** (`src/components/Preloader.tsx`), in an award-site style:
  - The wordmark rises letter by letter through masks.
  - The logo tile fills with *real* loading progress (the viewer chunk, then the GLB and
    texture loading manager, then the first model on screen).
  - An odometer counter rolls its digits upward.
  - The phases (Geometry, Fabric, Light) tick off.
  - A soft light follows the cursor over a slow outlined marquee.
  - At 100% it shows the *Enter studio* button (see *Full screen* above).
  - On exit the type leaves, the logo flies (FLIP) into its spot in the top bar, and five
    shutters lift to reveal the studio while the camera glides in.
- **Interaction polish:**
  - A GSAP ink ripple on every button, card and tab, from one document listener
    (`src/ui/ripple.ts`).
  - The step-tab pill glides between steps.
  - Steppers roll their number in from the direction it moved.
  - Option cards lift on hover and get a check badge when selected.
  - Primary buttons get a light sweep on hover.
  - Add-ons are cards with icons. When selected they show a live line-price chip taken from
    the quote.
- **Printed sidewalls.** The supplied GLBs have no walls, so they're generated, and each one
  is a printable panel like the roof and valances.
  - Add-ons with `wall: 'full' | 'half'` hang draped fabric sheets between the legs, in this
    order: back, then left, then right, then front (`src/core/walls.ts`).
  - The viewer measures the loaded model (legs from the frame material, eave height from the
    bottom of the print mesh) to size and place them.
  - The product definition has one panel per side with `surface: 'wall'`. A wall panel exists
    only while its side carries a wall (`activePanels`): it appears in the panel picker, the
    2D editor, the quote (a *Custom sidewall artwork* fee), the cart and the PDF only then.
    With no walls added, the picker shows a link to the Extras step instead.
  - **Shape:** a wall panel's artboard is the shape of the wall on that side, full or half.
    Those shapes are measured from each GLB (`npm run measure:walls`) and stored per model
    variant (`wallAspect`), so the 2D editor and the PDF know them without loading 3D.
    Swapping a full wall for a half wall refits its artwork like a size change does.
  - **3D:** each wall draws its panel with the same `drawPanel` as the editor into its own
    texture, fitted to the sheet without stretching and facing outward. It uses the
    textile shader and selected finish; a per-material UV scale keeps the weave the same
    thread size as the canopy. Clicking a wall selects its panel and the element under the
    pointer.
  - Copying a design to other panels refits it for each panel's proportions, so a valance
    lockup copied onto a wall stays inside the wall.
  - Half walls get a rail that follows the frame colour.
  - Walls unroll and roll up with GSAP.
  - The 3D walls work for any model variant. The only per-model data is the artboard shape
    (`wallAspect`), and a variant without it falls back to a default shape.
- **Accessories on the model** (`TentAccessories.tsx`). Add-ons declare an `accessory` kind in
  the product definition:
  - `leg-weights`: a filled weight bag at the foot of each leg, stacked one level per bag set
    ordered (up to four levels)
  - `carry-bag`: a wheeled roller bag with zip, strap, handle and brand patch, parked beside
    the tent and always clear of the walls
  - Both are sized from the measured frame, so they fit every model variant, and they drop in
    with a small bounce (GSAP) when added.
- **Print-safe area.** The 2D editor draws a dotted safe zone (inset about the triangle's
  incentre for roof panels). The starter artwork sits inside it, so roof logos keep clear of the
  hip seams where neighbouring panels meet.

### 9. Performance

- **GLB optimisation:** 31 MB → 1.7 MB total (textures resized to 1024 px and converted to WebP,
  meshopt geometry; `npm run optimize:models`). UVs stay plain 0..1 (no texture transform),
  which the UV layout relies on.
- **Bundle:** the initial JS is ≈123 kB gz (including GSAP for the preloader). three.js / R3F (≈300 kB gz) and jsPDF load lazily, in
  parallel with the UI. Other sizes' GLBs are preloaded after first render, so switching size
  is instant.
- **Rendering:** render-on-demand. Atlas redraws are coalesced to one per frame and happen
  outside React. The idle auto-rotate requests frames only while it is turning. Zustand selectors are granular (panel thumbnails subscribe to their own panel
  only). The atlas drops to 1024² on touch devices.
- Uploaded images are downscaled to ≤1600 px and decoded once (shared `imageCache`).

---

## Testing

- `npm test`: Vitest unit tests for:
  - the pricing engine (base, fees, add-ons, rush, volume tiers, invalid combinations)
  - the Shopify payload mapping
  - configuration validation
  - artboard geometry
  - the UV ↔ artboard round trip for every panel of every model
  - refitting artwork on a size change, and repairing a colliding starter design
  - printed sidewalls: which exist, their full / half shapes, pricing, selection when a wall is
    removed, refitting full → half, and copying a valance design onto a wall
  - background colour scopes (panel, group, whole tent)
- Lint is clean with the React Compiler-aware `eslint-plugin-react-hooks`.
- I verified the full flow in headless Chrome: upload, drag, 3D click-select, size change, PDF,
  add to cart, iframe embed round trip, the mobile layout, both themes, the accessories and
  the rendered PDF pages.

## Deploy

The live demo is hosted on **Vercel**, which builds and deploys every push to `main`
(framework preset *Vite*, build `npm run build`, output `dist/`).
`.github/workflows/ci.yml` runs lint, tests and the build on every push and pull request.
The output is static and uses relative paths (`base: './'`), so Netlify, GitHub Pages, S3 or a
Shopify app proxy work equally well. For a real store, set the env vars in `.env.example`.

## Assumptions and limitations

- **Options and prices are illustrative.** The reference page rate-limited automated access, so
  the option set follows its description (size, frame, printed panels, add-ons, production
  time). Prices and variant IDs live in the mock price book.
- **Sizes:** models were supplied for 5×5, 6.5×6.5 and 8×8. The 10×10 option (the reference
  product) reuses the 8×8 mesh scaled ×1.25. A dedicated GLB would be one more `ModelVariant`.
  The 6.5×6.5 GLB was authored at the 5×5 footprint, so it gets a ×1.3 correction.
- **Add-ons:** no meshes were supplied for walls or accessories, so they are generated in code
  from the measured frame. Walls are flat printed sheets with soft folds. Doors, zips and
  windows are not modelled.
- **Full screen** isn't available on iPhone Safari or inside an iframe without
  `allow="fullscreen"`; there the studio simply opens in the window.
- **Fonts:** a curated set of system fonts keeps the demo offline. Web fonts would need a
  `document.fonts.load` step before rendering.
- **Persistence:** the mock saves configurations and assets to `localStorage` and returns PDF
  links as `blob:` URLs. Both are behind `ConfigurationService`, ready for a real API.
