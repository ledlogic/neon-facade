# Neon Facade

Cyberpunk building paint palette randomizer. A static JavaScript page that generates five-colour paint schemes for cyberpunk buildings: two dark structural colours, one hardware accent and two lit neon colours. Every set gets a generated name, probable usage per swatch, hex and RGB values, and the closest Army Painter Warpaints Fanatic paints (including the fluorescent glow paints for the neon slots). You can lock swatches you like and reroll the rest.

Current version: **1.10.0**. The version shows next to the title in the page header.

## Modes

The switch in the header reads Any, Cyberpunk, Vehicles and Glow: three generators and the Mix Explorer. Cyberpunk is still the default when a link names no mode. Cyberpunk is the original: a curated library of dark, hardware and neon colours, each matched to the nearest Fanatic paints. Any Warpaints (labelled Any in the header) is for everything else, minis, terrain, vehicles, any genre. It builds a classic five-paint scheme straight from the whole Fanatic range (every paint except washes, varnishes and mediums): Base, a Shade and Highlight from the base's own triad where possible, a Secondary chosen by the harmony scheme, and an Accent that can be any paint including metallics, fluorescents and effects. Its schemes are complementary, split complementary, triadic, analogous with a pop, monochrome and metal, and muted with a pop. Swatches in this mode show the paint itself plus its two closest alternatives, and set names use a non-cyberpunk word bank.

Vehicles builds seven-paint schemes for cars, trucks, tanks and ships, again straight from the Fanatic range, now including the 17 Fanatic washes: Body panels, Trim and stripe, Chassis and metal, Windshield and glass, Lights, Panel lines and gaps (usually a wash for pin-washing the recesses) and Weathering (rust, dirt, mud or oil, from the washes and Effects paints). Every slot carries a short technique description, and the six vehicle styles (street car, military, racing livery, wasteland wreck, sci-fi transport, utility and hazard) add style-specific tips. Each slot's colour rules live in `roles.json` (`vehicleRoles[].spec`) and each style overrides them per slot in `schemes.json` (`vehicleSchemes[].slots`), so you can retune a style without touching code. Wash hex values are an estimate of how the wash looks pooled on a light base.

The URL carries the mode (`&m=open` or `&m=vehicle`), so shared links open in the right one.

## Mix Explorer

The Glow tab is the Mix Explorer, for exploring any colour rather than generating a set. A grid shows 24 hues across and 11 lightness steps down, with a row of greys at the bottom. Sliders set the hue the grid starts at, how much of the colour wheel it spans, the saturation, and the darkest and lightest rows. Click a square, type a hex or use the colour picker, and the panel beside it shows the colour's hex, RGB and HSL, the three closest Warpaints Fanatic paints (plus a fluorescent or metallic option when one is close), an Essentials acrylic mix with the colour it should come out as, and the closest single Essentials tube. Copy colour and paints puts all of that on the clipboard. Regenerate (or Space) moves the grid to a random hue and saturation and picks a random colour from it, and the browser's back button steps back through those picks. The URL keeps the picked colour and slider settings (`?m=explore&c=4b5230&h=200&w=360&sat=30&lmin=12&lmax=92`), so a link reopens exactly that view. Mixes in the explorer are worked out live, which takes a fraction of a second per colour.

## Essentials acrylic mixes

Every swatch in every mode also shows a mixing recipe from Royal & Langnickel Essentials 120 ml acrylics (44 colours: the 38 in the RAA series plus six more sold at Walmart), for when you are painting with craft-store tubes instead of Fanatic dropper bottles, for example "3 parts Titanium White + 1 part Primary Cyan". A recipe uses at most three tubes and a few parts each, with a small colour chip of the predicted mix and its ΔE from the target. Each tube name links to Walmart: 39 of the 44 tubes open their Walmart product page directly, and the rest (Burnt Umber, Raw Umber, Scarlet Lake, Cerulean Blue, Viridian) open a Walmart search for that Essentials 120 ml colour. To link a tube straight to its product page, add its page address as a `walmart` field on that tube in `data/essentials.json` (the short form `https://www.walmart.com/ip/<item number>` works, no tracking parameters needed). Hover a tube for its RAA code, and Copy paint list includes the codes. Metallic targets tint the Essentials Silver or Gold, washes come with a thinning note, and fluorescents get the nearest daylight colour, since no ordinary mix glows. Download paint list (.txt) in the header saves the current set as a text file named after it: the set's link, a per-swatch breakdown, then shopping checklists of the Warpaints Fanatic bottles and the Essentials tubes it needs (each listed once, with the swatches that use it, and each tube's Walmart link). Two checkboxes under Generator mood show or hide the Warpaints Fanatic matches and the Essentials recipes. The page remembers your choice in that browser, and Copy paint list and the downloaded file leave out whatever is hidden.

The mixer uses a Kubelka-Munk paint mixing model with a tinting strength per tube, so strong pigments like phthalo blue and black behave closer to the real thing than a simple RGB blend. The tube colours and strengths in `data/essentials.json` are estimates from the pigment each colour is named after, so mix the ratio given, then adjust by eye. If you correct a tube or a paint hex, run `node scripts/build-mixes.mjs` from the repo root to rebuild `data/mixes.json`; until you do, the page works out any recipe whose target hex has changed on the fly, which is slower.

## Running it

It is plain HTML, CSS and ES modules with JSON data, so GitHub Pages serves it as is from `index.html`. Locally, browsers block `fetch()` of the JSON files from `file://`, so serve the folder: `python3 -m http.server 8000` then open `http://localhost:8000/`.

## Sharing a set

The URL always reflects the current set, for example `index.html?s=d-void-navy.d-slate-concrete.a-chrome-trim.l-hot-magenta.l-cyber-cyan&k=complementary`. `s` is the five colour ids in slot order (Fanatic product codes in Any Warpaints mode), `k` is the harmony scheme and `m=open` marks Any Warpaints mode. The name is derived from those, so the same link always shows the same set and the same name. Back and forward in the browser step through sets you generated.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell |
| `css/style.css` | Styling |
| `js/color.js` | sRGB, CIELAB, LCh, CIEDE2000 ΔE, mixing, seeded RNG |
| `js/version.js` | The app version shown in the header |
| `js/explorer.js` | Mix Explorer: colour grid, sliders and the picked colour's paints and mix |
| `js/vehicle.js` | Vehicle mode: slot rules, scoring and generation |
| `js/generator.js` | Pure logic: paint matching, scoring, generation, naming (no DOM, testable in node) |
| `js/app.js` | UI, URL handling, paint list copy and download |
| `data/colors.json` | The generator's colour library, tagged dark, accent or lit |
| `data/roles.json` | The five slots and their usage text, per mode |
| `data/schemes.json` | Harmony rules for both modes |
| `data/paints.json` | Warpaints Fanatic names, codes, families and approximate hex |
| `data/names.json` | Word banks and patterns for set names, per mode |
| `data/essentials.json` | Royal & Langnickel Essentials 120 ml tubes: RAA codes (or Walmart item numbers for the six without one), names, approximate hex, tinting strength and Walmart links |
| `data/mixes.json` | Precomputed Essentials recipes for every colour and paint (generated) |
| `js/mix.js` | Paint mixing model and recipe search |
| `scripts/build-mixes.mjs` | Rebuilds data/mixes.json |

## How generation works

A scheme is picked first (weighted by `weight` in `schemes.json`). The generator then draws 160 candidate sets from the colour pools, keeping locked slots fixed, and scores each one. The score rewards neons that sit at the scheme's target hue distance, a facade that is actually dark and tinted toward the scheme's chosen hue, a structure colour that separates from the facade by a readable step without drifting into another hue family, strong lit to dark contrast, a hardware accent that neither competes with the neons nor disappears into the facade, and colours with a close Fanatic match. One candidate is then picked by softmax over the scores, and the Safe to Wild slider is the softmax temperature.

Paint matching uses CIEDE2000. Under 4 is a close match, under 8 near, under 14 workable with a glaze, above that the nearest available is shown with a red badge. Lit swatches also show the nearest fluorescent glow paint.

## Caveats

The paint names and codes come from the Warpaints Fanatic range, but The Army Painter does not publish hex values, so the hex numbers in `paints.json` are estimates. Correct them against real bottles or swatch cards when you have them, every match improves immediately. The hues of Plasma Coil Glow (blue) and Power Node Glow (rose) are confirmed; Data System Glow, Lens Flare Glow and Radiation Glow are guesses and are flagged with a `?` on the page until you confirm them. Paint links go to the Army Painter site search for the product code.

To add colours, put them in `colors.json` with a new id and the right tone. Do not rename existing ids, or links to sets that use them stop working.

## Version history

Versioning is MAJOR.MINOR.PATCH: a new mode or feature bumps MINOR, a data or colour correction bumps PATCH. When releasing, change `VERSION` in `js/version.js`, update the current version line at the top of this README and add an entry here.

### 1.10.0 (2026-12-17)

- Mix Explorer gets Regenerate and Space: a random hue start and saturation for the grid and a random colour from it. Copy link works there too.
- Header tabs renamed and reordered: Any (was Any Warpaints), Cyberpunk, Vehicles, Glow (was Mix Explorer).

### 1.9.0 (2026-12-17)

- Added the Mix Explorer tab: a hue by lightness colour grid with sliders for hue start, hue span, saturation and lightness range, plus a hex box and colour picker. The picked colour shows its hex, RGB and HSL, closest Warpaints Fanatic paints, an Essentials mix and the closest single tube, and the URL keeps the colour and settings.
- The Essentials mixer now tries wide white-to-colour ratios (up to 20 to 1) for pale tints, and no longer avoids bright tubes when mixing pale colours. Close matches went from 227 to 236 of 284.

### 1.8.0 (2026-12-13)

- Removed rating: the Rate this set panel (stars, note, what the generator has learned, feedback export, import and clear), the per-swatch ▲ ▼ votes, the Rated sets history, `data/feedback.json` and the feedback weighting in all three generators. Sets are now picked on the colour rules alone.
- Shortened the header subtitles for Cyberpunk and Vehicles.

### 1.7.0 (2026-12-13)

- Added Download paint list (.txt): the set's link, a per-swatch breakdown and de-duplicated shopping checklists of Warpaints Fanatic bottles and Essentials tubes with Walmart links. It follows the show/hide checkboxes.

### 1.6.1 (2026-12-13)

- Added a checkbox to show or hide the Warpaints Fanatic matches, next to the Essentials one. Copy paint list follows both checkboxes.

### 1.6.0 (2026-12-13)

- Added six Essentials 120 ml colours sold at Walmart to the mixer: Chrome Oxide Green, Light Olive Green, Neutral Gray, Ocean Green, Permanent Red and Blockout White. They have no published RAA code, so they are labelled with their Walmart item numbers.
- Rebuilt all recipes: close matches up from 213 to 227 of 284, with the biggest gains on greys, pale neutrals and silvers.

### 1.5.1 (2026-12-13)

- Direct Walmart product links for 33 Essentials tubes, taken from Walmart's own colour list for the range.

### 1.5.0 (2026-12-13)

- Essentials tube names in recipes link to Walmart: direct product pages for Aqua and Raw Sienna, a search for that tube everywhere else.

### 1.4.0 (2026-12-13)

- Added Royal & Langnickel Essentials 120 ml acrylic mixing recipes to every swatch in all three modes, with predicted mix colour, ΔE, RAA codes in Copy paint list and a toggle to hide them.
- Added the Essentials tube range (38 colours), the paint mixing model and a script that precomputes recipes.

### 1.3.0 (2026-12-13)

- Added Vehicles mode: seven slots (body panels, trim and stripe, chassis and metal, windshield and glass, lights, panel lines and gaps, weathering), each with a technique description.
- Six vehicle styles with style-specific tips: street car, military, racing livery, wasteland wreck, sci-fi transport, utility and hazard.
- Added the 17 Fanatic washes (Dark Tone through Dark Skin Shade), used by Vehicles mode for panel lines and grime.
- Version number shown in the header.

### 1.2.2 (2026-11-21)

- Lens Flare Glow recalibrated to #EFDF1B from a photo of the bottle.

### 1.2.1 (2026-11-10)

- Lens Flare Glow corrected from orange to fluorescent yellow.

### 1.2.0 (2026-11-05)

- Added Any Warpaints mode: base, shade, highlight, secondary and accent built from the whole Fanatic range, with six harmony schemes and its own name bank.
- Added the remaining 54 Fanatic paints (skin tones, bone, khaki and ochre neutrals, extra greens, effects and metallics), 193 in total.
- Each mode learns from its own feedback, and links carry the mode.

### 1.1.0 (2026-11-05)

- Doubled the cyberpunk colour library from 37 to 74 colours.
- Removed the building preview, the page shows only the palette swatches.
- Page description set to "Cyberpunk building paint palette randomizer".

### 1.0.0 (2026-11-04)

- First release: five-colour cyberpunk building palettes (facade, structure, hardware, two neons) matched to Warpaints Fanatic, with generated set names, locks, rerolls, shareable URLs, star ratings and per-swatch votes that tune the generator, and feedback export and import.
