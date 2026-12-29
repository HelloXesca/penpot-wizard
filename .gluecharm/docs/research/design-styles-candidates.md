# Research: new design styles for the catalog (checked 2026-12-29)

Status: added to the catalog by SRS-32 on 2026-12-29. **25 new styles**, written in the catalog's own format, to add to the 22 that exist today.

## Summary

| Priority | Meaning | Styles |
|---|---|---|
| A | Add first: often requested and clearly different from the current 22 | [Constructivism](#constructivism), [Mid-Century Modern](#mid-century-modern), [Memphis](#memphis), [Pop Art](#pop-art), [Y2K](#y2k-chrome), [Frutiger Aero](#frutiger-aero), [Synthwave](#synthwave), [Terminal / Monospace](#terminal), [Bento Grid](#bento-grid), [Dark Precision (Linear-style SaaS)](#dark-precision), [Aurora / Mesh Gradient](#aurora-gradient), [Risograph Print](#risograph), [Japandi / Wabi-Sabi](#japandi) |
| B | Add next: useful for a narrower set of briefs | [Art Nouveau](#art-nouveau), [De Stijl (Neoplasticism)](#de-stijl), [Grunge / 90s Deconstruction](#grunge), [Vaporwave](#vaporwave), [Pixel Art / 8-bit](#pixel-art), [Material Expressive](#material-expressive), [Isometric Illustration](#isometric), [Duotone](#duotone), [Dark Academia](#dark-academia), [Cottagecore](#cottagecore) |
| C | Optional: known accessibility or drawing limits | [Psychedelic 60s](#psychedelic), [Neumorphism (Soft UI)](#neumorphism) |

The priorities are our judgment. They are not based on usage data.

## How this was made

- **From sources:** what defines each style (history, motifs, typical color families, known problems). We read web search summaries of the linked pages, not every page in full. Many sources are design blogs and vendor pages, so treat them as descriptions, not measurements.
- **Our proposals:** the exact hex palettes, font choices, icon libraries, layout rules and most accessibility notes. Review them as design work.
- **Checked by script:** no id repeats an existing style; every font family is on Google Fonts; every icon library id is in the `icon-libraries` skill; in every palette, the second color (text) on the first (background) has a contrast of at least 7:1. Accent colors were not checked as text colors.
- **Not checked:** the styles have not been tried with the agents or drawn in Penpot. The "In Penpot" notes are estimates.

## Overview

| Style | Group | Priority | Closest existing or proposed style, and the difference | In Penpot |
|---|---|---|---|---|
| [Art Nouveau](#art-nouveau) | Historical | B | Art Deco (geometric, symmetrical); this one is organic and flowing | Good. Draw the curved frames as paths |
| [Constructivism](#constructivism) | Historical | A | Bauhaus (balanced, functional); this one is diagonal and agitational | Very good. Rotated shapes, flat fills and cut-out images |
| [De Stijl (Neoplasticism)](#de-stijl) | Historical | B | Bauhaus and Swiss Style; this one uses only straight lines and primaries | Excellent. Rectangles, strokes and grid layout only |
| [Mid-Century Modern](#mid-century-modern) | Historical | A | Bauhaus; this one is warmer, playful and illustrated | Excellent. Simple overlapping shapes, multiply blend |
| [Memphis](#memphis) | Historical | A | New Maximalism; this one has a specific 1980s shape vocabulary | Excellent. Shapes, squiggle paths and pattern fills |
| [Pop Art](#pop-art) | Historical | A | Narrative Pop (dense editorial); this one is comic and advertising based | Good. Halftone needs an image or a repeated dot component |
| [Psychedelic 60s](#psychedelic) | Historical | C | New Maximalism; this one is defined by liquid lettering | Limited. Warped lettering must be drawn or imported as SVG |
| [Grunge / 90s Deconstruction](#grunge) | Historical | B | Imperfect by Design (friendly, handmade); this one is dark and breaks the grid | Good. Needs texture images |
| [Y2K](#y2k-chrome) | Digital nostalgia | A | Pure Steel (sober metal); this one is glossy, bubbly and pop | Good. Multi-stop gradients, inner shadows and blur |
| [Frutiger Aero](#frutiger-aero) | Digital nostalgia | A | Glassmorphism; this one is glossy, bright and full of nature | Good. Gradients and highlights; scenery needs images |
| [Vaporwave](#vaporwave) | Digital nostalgia | B | Alt-History; this one is ironic, pastel and 90s-computer based | Good. Gradients, grids and image cut-outs |
| [Synthwave](#synthwave) | Digital nostalgia | A | Kinetic Typography and Pure Steel (neon accents); this one is an 80s night scene | Good. Gradients and glow shadows |
| [Pixel Art / 8-bit](#pixel-art) | Digital nostalgia | B | None (VT323 and Sixtyfour appear in other styles as accents) | Good for frames and UI; detailed sprites need images |
| [Terminal / Monospace](#terminal) | Digital product | A | Ultra-Clean Industrial; this one is a text-only command line look | Excellent. Text, strokes and flat fills |
| [Bento Grid](#bento-grid) | Digital product | A | Ultra-Clean Industrial; this one is a layout system of uneven tiles | Excellent. Penpot grid layout with spans |
| [Dark Precision (Linear-style SaaS)](#dark-precision) | Digital product | A | Ultra-Clean Industrial (light); this one is dark-first with soft glow | Good. Radial gradients, blur and thin strokes |
| [Aurora / Mesh Gradient](#aurora-gradient) | Digital product | A | Glassmorphism (panels); here the color field itself is the style | Good. Blurred ellipses approximate a mesh |
| [Neumorphism (Soft UI)](#neumorphism) | Digital product | C | Tactile Maximalism (colorful, inflated); this one is monochrome and embossed | Excellent. Two shadows per shape |
| [Material Expressive](#material-expressive) | Digital product | B | Tactile Maximalism; this one is a flat, tonal shape system | Excellent. Shapes, tonal colors and tokens |
| [Risograph Print](#risograph) | Print and image | A | Imprinted (stamp) and Imperfect by Design (handmade); this one is spot-color overprint | Excellent. Multiply blend; grain needs an image |
| [Isometric Illustration](#isometric) | Print and image | B | None | Fair. Shapes must be drawn as paths on a 30-degree grid |
| [Duotone](#duotone) | Print and image | B | Risograph Print (texture and inks); this one is a clean two-color photo treatment | Good. Color overlay with blend modes; check export |
| [Japandi / Wabi-Sabi](#japandi) | Mood and culture | A | Organic Minimalism and Classic Minimalism; this one is defined by empty space and irregularity | Excellent. Spacing and flat color |
| [Dark Academia](#dark-academia) | Mood and culture | B | Heritage Etch and Apothecary Aesthetic; this one is darker, literary and moody | Excellent. Type, borders and photos |
| [Cottagecore](#cottagecore) | Mood and culture | B | Organic Minimalism (clean); this one is decorative and romantic | Good. Patterns and florals need images or paths |

## Considered and left out

| Style | Why |
|---|---|
| Claymorphism | Already covered by Tactile Maximalism (its tags include clay, soft, pastel) |
| Liquid Glass | An evolution of Glassmorphism. Better as an update to that file: use it on floating layers only |
| Scrapbook / collage | Already covered by Imperfect by Design (its tags include collage and photocopy) |
| Corporate Memphis | Many brands have dropped it, and it is an illustration style more than a UI style |
| Solarpunk | Only one weak source found |
| Blueprint / technical drawing | No source found for it as a design style |

## Style entries

Palette order: background, text, then accents and surfaces.

<a id="art-nouveau"></a>

### Art Nouveau

`art-nouveau` · tags: art nouveau, organic, floral, ornamental, whiplash curve, botanical, elegant, poster

A turn-of-the-century style built on flowing lines taken from plants and nature. Ornament frames the content and lettering is part of the illustration.

- Bring craft, romance and natural elegance to a brand.
- Ideal for florists, perfume, tea and wine labels, boutique hotels, and theatre posters.

| Palette | Colors |
|---|---|
| Lily Pond | `#F6EFDD` `#2B3A2E` `#7A9471` `#C99A3B` `#A4502F` |
| Absinthe Evening | `#1F2A24` `#F3E9CF` `#8FA96B` `#D0A54A` `#B5654A` |

**Rules**

- **Line**: long, asymmetric curves with varying thickness.
- **Ornament**: concentrate it in frames, corners and dividers; keep the center calm.
- **Color**: muted naturals with one gold or rust accent.

**Typography:** Limelight, Federo, Almendra, Cormorant Garamond, EB Garamond

**Layout**

- **Hero** as a framed poster with an arched or curved border.
- **Cards** with one decorative corner, not four.
- **Dividers** as stems or vines.

**Accessibility**

- Use display lettering for short headings only; set body in EB Garamond at 16px or more.
- Mark ornament as decorative.

**Icon libraries:** iconoir

**Imagery**

- Botanical line illustration with flat fills.
- Portraits framed by plants or halos.

**Sources:** [Creative Bloq, 15 influential art and design movements](https://www.creativebloq.com/inspiration/15-influential-art-and-design-movements-you-should-know/2) · [Fiveable, key movements and styles](https://library.fiveable.me/graphic-design/unit-2/key-movements-styles-graphic-design/study-guide/vC55BtKBcbOIMtfW)

<a id="constructivism"></a>

### Constructivism

`constructivism` · tags: constructivist, diagonal, red black, propaganda poster, photomontage, geometric, dynamic, activist

An early Soviet avant-garde style that uses a minimal palette, diagonal composition and photomontage to push a strong message.

- Create urgency and a call to action.
- Ideal for campaigns, activism, political and cultural events, music, and sports launches.

| Palette | Colors |
|---|---|
| Red Wedge | `#F2E8D5` `#141414` `#C8102E` `#8C8577` `#E3B23C` |
| Night Shift | `#141414` `#F2E8D5` `#E03A2F` `#6F6A60` `#E3B23C` |

**Rules**

- **Composition**: one dominant diagonal, 15 to 45 degrees.
- **Color**: red, black and off-white; yellow only as a spark.
- **Shape**: wedges, bars, circles and arrows that point at the message.

**Typography:** Oswald, Russo One, Anton, Roboto Condensed, IBM Plex Sans

**Layout**

- **Hero** with a rotated headline block and a cut-out figure.
- **Sections** split by angled bars.
- **Body copy** stays horizontal.

**Accessibility**

- Never rotate body text or controls.
- Do not rely on red alone to signal errors, because red is the brand color.

**Icon libraries:** tabler

**Imagery**

- High-contrast black and white cut-out photos.
- Photomontage with flat geometric shapes.
- Avoid real political symbols unless the brief asks for them.

**Sources:** [CreativePro, Russian Constructivism and graphic design](https://creativepro.com/russian-constructivism-and-graphic-design/) · [Smarthistory, Constructivism, Part II](https://smarthistory.org/?p=44236)

<a id="de-stijl"></a>

### De Stijl (Neoplasticism)

`de-stijl` · tags: de stijl, mondrian, neoplastic, primary colors, black lines, asymmetry, grid, abstract

A Dutch movement from 1917 that reduces design to horizontal and vertical lines, primary colors and neutrals.

- Show order and modernity with very few elements.
- Ideal for museums, architecture studios, design events, and art education.

| Palette | Colors |
|---|---|
| Composition | `#FAFAF5` `#111111` `#D01C1F` `#1D4E9E` `#F4C20D` |
| Quiet Plane | `#ECEAE4` `#1A1A1A` `#B3282D` `#2B4C7E` `#C9C5BA` |

**Rules**

- **Line**: thick black horizontals and verticals; no diagonals or curves.
- **Balance**: asymmetric; large empty planes against small color planes.
- **Color**: at most three color blocks per screen.

**Typography:** Jost, Archivo, Work Sans, Public Sans

**Layout**

- **Grid** with uneven columns and visible 4 to 8px black gutters.
- **Cards** are planes of the grid with no radius or shadow.
- **Navigation** sits in a narrow plane at the edge.

**Accessibility**

- Put black text on yellow and white text on blue and red.
- Make sure reading order follows the grid.

**Icon libraries:** lucide

**Imagery**

- Abstract planes in place of photos.
- Photos, if needed, fill a whole plane.

**Sources:** [Creative Bloq, 15 influential art and design movements](https://www.creativebloq.com/inspiration/15-influential-art-and-design-movements-you-should-know/2) · [Fiveable, key movements and styles](https://library.fiveable.me/graphic-design/unit-2/key-movements-styles-graphic-design/study-guide/vC55BtKBcbOIMtfW)

<a id="mid-century-modern"></a>

### Mid-Century Modern

`mid-century-modern` · tags: mid-century, 1950s, atomic, cut-out, warm, playful, geometric, retro, saul bass

Postwar design that distills an idea into its simplest visual form with bold geometric shapes, hand-cut edges and bright hues against earthy ones.

- Feel warm, confident and timeless.
- Ideal for furniture, coffee, hospitality, podcasts, publishing, and explainer pages.

| Palette | Colors |
|---|---|
| Palm Springs | `#F7EFE0` `#2C2A29` `#D9622B` `#2A7F7B` `#E2A72E` |
| Title Sequence | `#F3E3C3` `#1E1E1E` `#C8372D` `#3E5C76` `#E0A030` |

**Rules**

- **Shape**: overlapping cut-out forms with slightly uneven edges.
- **Color**: two warm hues, one cool hue, cream ground.
- **Idea**: one visual metaphor per composition.

**Typography:** Josefin Sans, Jost, Poppins, Lora

**Layout**

- **Hero** with one large abstract illustration and a short headline.
- **Cards** as solid color blocks with a single shape.
- **Spacing** generous and even.

**Accessibility**

- Do not set small text in orange or mustard on cream.
- Keep text off overlapping shapes.

**Icon libraries:** phosphor

**Imagery**

- Abstracted objects, starbursts and boomerangs.
- Flat illustration with light paper grain.

**Sources:** [Creative Bloq, Mid-century modern graphic design](https://www.creativebloq.com/features/mid-century-modern-graphic-design-a-designers-guide)

<a id="memphis"></a>

### Memphis

`memphis` · tags: memphis, 1980s, squiggle, geometric, pattern, playful, postmodern, colorful

A 1980s reaction against modernist restraint: simple geometric shapes, flat clashing colors, black and white stripes and abstract squiggles.

- Add humor and energy to a simple layout.
- Ideal for youth brands, events, games, creative schools, and party or snack products.

| Palette | Colors |
|---|---|
| Milano 81 | `#FFF8EC` `#1A1A1A` `#FF5C8A` `#00B2A9` `#FFD23F` |
| Laminate | `#F4F1FF` `#1B1B2F` `#6C4DFF` `#FF7A3D` `#2EC4B6` |

**Rules**

- **Pattern**: squiggles, dots, stripes and confetti around content, never behind text.
- **Color**: flat, no gradients.
- **Outline**: black strokes or hard offset shadows on key shapes.

**Typography:** Righteous, Fredoka, Rubik, Poppins

**Layout**

- **Hero** with shapes scattered at the edges and a calm center.
- **Cards** in different flat colors with one shared grid.
- **Buttons** as pills or blocks with a hard shadow.

**Accessibility**

- Keep patterns away from text and form fields.
- Limit moving shapes and respect reduced motion.

**Icon libraries:** phosphor

**Imagery**

- Geometric objects, terrazzo and stripes.
- Photos cut out on flat color.

**Sources:** [Creative Bloq, 15 influential art and design movements](https://www.creativebloq.com/inspiration/15-influential-art-and-design-movements-you-should-know/2) · [Envato, The rise and fall (and return) of Memphis patterns](https://elements.envato.com/learn/memphis-patterns)

<a id="pop-art"></a>

### Pop Art

`pop-art` · tags: pop art, comic, halftone, speech bubble, primary colors, 1960s, repetition, bold outline

A style drawn from comics, television and advertising, with primary hues, halftone dots, thick outlines and repeated images.

- Get attention quickly and with humor.
- Ideal for promotions, food and drink, entertainment, merchandise, and social campaigns.

| Palette | Colors |
|---|---|
| Comic Panel | `#FFFFFF` `#111111` `#E4002B` `#0057B8` `#FFD100` |
| Screenprint | `#FFF3D6` `#1A1A1A` `#FF4F79` `#00A6D6` `#FFC20E` |

**Rules**

- **Outline**: 3 to 6px black strokes.
- **Halftone**: one dot size per composition, in shadows only.
- **Repetition**: repeat one image with changed colors.

**Typography:** Bangers, Luckiest Guy, Archivo Black, Work Sans

**Layout**

- **Sections** as comic panels with uneven widths.
- **Callouts** as speech bubbles or bursts.
- **Grid** of repeated product images.

**Accessibility**

- Use comic fonts for short headings only.
- Do not place text over halftone.

**Icon libraries:** boxicons

**Imagery**

- Halftoned portraits and products.
- Bursts, bubbles and action lines.
- Do not copy existing comic characters or artworks.

**Sources:** [Shopify, graphic design styles](https://www.shopify.com/blog/graphic-design-styles)

<a id="psychedelic"></a>

### Psychedelic 60s

`psychedelic` · tags: psychedelic, 1960s, 1970s, liquid type, swirl, groovy, vibrant, festival, poster

The language of 1960s and 70s music posters: vibrating color contrast and distorted, flowing lettering that fills the space.

- Evoke music, freedom and altered perception.
- Ideal for festivals, record labels, craft drinks, and limited-edition packaging.

| Palette | Colors |
|---|---|
| Fillmore | `#FFF1D0` `#3B1052` `#F2541B` `#D91A7A` `#F5B41A` |
| Lava Lamp | `#2A0A3D` `#FFE9B8` `#FF6B2C` `#E0308A` `#2BB5A0` |

**Rules**

- **Lettering**: warped headlines that fill a shape.
- **Color**: neighboring saturated hues; keep a calm ground for text.
- **Line**: concentric swirls and waves.

**Typography:** Shrikhand, Chicle, Monoton, Rubik, Nunito

**Layout**

- **Hero** as a centered, full-frame poster.
- **Content** in plain panels below the poster.
- **Dividers** as waves.

**Accessibility**

- Provide warped headlines as real text too.
- Avoid moving swirls and flicker; they can cause discomfort.

**Icon libraries:** phosphor

**Imagery**

- Swirls, flowers, suns and flowing hair.
- High-contrast portraits with solarized color.

**Sources:** [Fiveable, key movements and styles](https://library.fiveable.me/graphic-design/unit-2/key-movements-styles-graphic-design/study-guide/vC55BtKBcbOIMtfW)

<a id="grunge"></a>

### Grunge / 90s Deconstruction

`grunge` · tags: grunge, 1990s, distressed, torn, anti-grid, layered type, alternative, gritty

The messy, torn and stained look of 1990s alternative magazines, with unconventional, anti-grid typography.

- Signal rebellion and authenticity.
- Ideal for bands, skate and streetwear, film titles, and youth culture magazines.

| Palette | Colors |
|---|---|
| Ray | `#E8E3D8` `#1C1B1A` `#7A2E22` `#5D6350` `#B08D3C` |
| Basement | `#191817` `#E6E0D3` `#A8402F` `#7C8068` `#C9A24A` |

**Rules**

- **Type**: mix sizes, cut and overlap headlines.
- **Texture**: scratches, tape and photocopy noise on backgrounds.
- **Order**: break the grid in heroes, keep it in functional screens.

**Typography:** Special Elite, Rubik Distressed, Staatliches, Archivo Narrow, Work Sans

**Layout**

- **Hero** with overlapping type and image.
- **Text blocks** offset but left-aligned.
- **Forms** plain and undistorted.

**Accessibility**

- Keep controls and body text free of distortion.
- Give overlapped headlines a readable text version.

**Icon libraries:** tabler

**Imagery**

- Grainy, high-contrast photos.
- Torn edges, tape and stains.

**Sources:** [Tuts+, 90s graphic design](https://design.tutsplus.com/articles/why-90s-graphic-design-was-a-total-game-changer--cms-108390) · [Medium, The work of David Carson](https://medium.com/swlh/the-work-of-designer-david-carson-f7431646be3e) · [CARI, Corporate Grunge](https://cari.institute/aesthetics/corporate-grunge-grunge)

<a id="y2k-chrome"></a>

### Y2K

`y2k-chrome` · tags: y2k, 2000s, chrome, gloss, translucent, bubble, futuristic, pop, iridescent

The optimistic look of about 1998 to 2003: chrome, gloss, translucency and blocky outlined type.

- Give a product a fun, nostalgic and futuristic feel.
- Ideal for fashion, beauty, music, Gen Z products, and event pages.

| Palette | Colors |
|---|---|
| CD-ROM | `#EEF3FA` `#15183A` `#5B7CFA` `#FF6EC7` `#B8C4D6` |
| Bubble Phone | `#F7ECFF` `#2A1548` `#A05CFF` `#3DD6D0` `#FF8AD1` |

**Rules**

- **Material**: chrome gradients on a few hero elements.
- **Shape**: blobs, capsules, stars and orbits.
- **Finish**: glossy highlights on buttons; flat surfaces for reading.

**Typography:** Orbitron, Michroma, Audiowide, Syncopate, Exo 2

**Layout**

- **Hero** with one chrome object or wordmark.
- **Panels** as rounded device screens.
- **Buttons** as glossy capsules.

**Accessibility**

- Do not put text on chrome gradients.
- Set body in Exo 2, not in the wide display fonts.

**Icon libraries:** mingcute

**Imagery**

- 3D chrome shapes, stars and lens flares.
- Flash photography with cool tints.

**Sources:** [Gigwise, digital retro design](https://www.gigwise.com/neon-nostalgia-and-noise-why-digital-retro-design-is-everywhere-again/) · [Tuts+, 90s graphic design](https://design.tutsplus.com/articles/why-90s-graphic-design-was-a-total-game-changer--cms-108390)

<a id="frutiger-aero"></a>

### Frutiger Aero

`frutiger-aero` · tags: frutiger aero, aero, glossy, web 2.0, nature, water, sky, skeuomorphic, optimistic, 2000s

The glossy style of roughly 2004 to 2013: skeuomorphic buttons, humanist type, blue skies, grass, water and bubbles.

- Feel fresh, friendly and optimistic about technology.
- Ideal for clean energy, weather, travel, family apps, and nostalgic campaigns.

| Palette | Colors |
|---|---|
| Blue Sky | `#F2FAFF` `#0B3A5B` `#1E9BE0` `#6CC24A` `#BFE8FF` |
| Green Hill | `#F4FCEB` `#1F4A1C` `#5DB52E` `#2AA7D8` `#D9F2B8` |

**Rules**

- **Gloss**: a white highlight on the top half of buttons and icons.
- **Depth**: soft reflections and shadows.
- **Color**: blue, green and white lead.

**Typography:** Istok Web, Open Sans, Hind, Mukta, Nunito Sans

**Layout**

- **Hero** with a sky or water scene and a glass panel.
- **Toolbars** with glossy, labelled icons.
- **Cards** white, with soft reflections.

**Accessibility**

- White text on light blue gloss often fails; use dark blue text.
- Put text on a solid panel, not on scenery.

**Icon libraries:** ionicons

**Imagery**

- Skies, grass, water drops, bubbles and fish.
- Glossy 3D icons.

**Sources:** [Wikipedia, Frutiger Aero](https://en.wikipedia.org/wiki/Frutiger_Aero) · [University of Waterloo Computer Museum, Frutiger Aero](https://uwaterloo.ca/computer-museum/exhibits/frutiger-aero-future-2000s)

<a id="vaporwave"></a>

### Vaporwave

`vaporwave` · tags: vaporwave, pastel, pink cyan, 1990s, greek bust, glitch, surreal, ironic, mall

An ironic collage of 1980s and 90s consumer culture: classical statues, palms, tiled floors, pastel pink and cyan, and early computer windows.

- Create a dreamy, surreal and self-aware mood.
- Ideal for music, art projects, streetwear, and experimental portfolios.

| Palette | Colors |
|---|---|
| Mall Fountain | `#FFF0FA` `#2D1B4E` `#FF8AD8` `#6FE3E1` `#B79CFF` |
| Dial-up Dusk | `#2B1B4D` `#FFE6F7` `#FF9BDD` `#7DE8E6` `#A98BFF` |

**Rules**

- **Collage**: place unrelated objects on a pastel gradient.
- **Interface**: old window frames as containers.
- **Type**: plain serif or pixel type with wide spacing.

**Typography:** Tinos, VT323, DotGothic16, Zen Kaku Gothic New, Work Sans

**Layout**

- **Hero** with a bust or object over a tiled floor.
- **Cards** as overlapping desktop windows.
- **Text** in short centered lines.

**Accessibility**

- Do not put pink text on cyan or the reverse.
- Add Japanese text only if it is correct and useful.

**Icon libraries:** boxicons

**Imagery**

- Statues, palms, sunsets and tiled floors.
- Light glitch effects on images, never on text.

**Sources:** [Adobe, What is vaporwave](https://www.adobe.com/uk/express/learn/blog/what-is-vaporwave) · [Aesthetics Wiki, Vaporwave](https://aesthetics.fandom.com/wiki/Vaporwave)

<a id="synthwave"></a>

### Synthwave

`synthwave` · tags: synthwave, outrun, 1980s, neon, dark, sunset, grid, retro-futurism, arcade

A sincere celebration of the 1980s: dark backgrounds, vivid neon, sunset gradients and perspective grids.

- Build excitement and speed.
- Ideal for games, music, nightlife, esports, and developer events.

| Palette | Colors |
|---|---|
| Outrun | `#140B2E` `#F8F0FF` `#FF2E97` `#00E5FF` `#FFB627` |
| Night Drive | `#0B1030` `#EAF2FF` `#FF4F6D` `#7A5CFF` `#21D4FD` |

**Rules**

- **Glow**: only on headlines, key lines and the main button.
- **Horizon**: grid floor and sunset as one hero scene.
- **Color**: one main neon and one support neon.

**Typography:** Orbitron, Monoton, Audiowide, Exo 2, Rajdhani

**Layout**

- **Hero** full width with a horizon line.
- **Cards** dark with a thin neon border.
- **Headlines** wide, uppercase.

**Accessibility**

- Set body text in near-white, not in neon.
- Avoid flicker and flashing neon.

**Icon libraries:** tabler

**Imagery**

- Sunsets, cars, palms and city skylines.
- Wireframe grids and mountains.

**Sources:** [Website designs, Synthwave](https://chrislemke.github.io/website_designs/examples/Synthwave.html) · [Adobe, What is vaporwave](https://www.adobe.com/uk/express/learn/blog/what-is-vaporwave)

<a id="pixel-art"></a>

### Pixel Art / 8-bit

`pixel-art` · tags: pixel, 8-bit, retro game, arcade, blocky, sprite, bitmap, nostalgic

A style in which the pixel is a visible building block for type, icons, borders and grid.

- Refer to digital culture in a playful way.
- Ideal for games, indie apps, coding schools, web3, and event badges.

| Palette | Colors |
|---|---|
| Handheld | `#E3EBC5` `#1D2B1F` `#5B7F3A` `#8FAE4B` `#34502B` |
| Arcade | `#1A1C2C` `#F4F4F4` `#EF476F` `#41A6F6` `#FFCD75` |

**Rules**

- **Unit**: pick one pixel size (4 or 8px) and align everything to it.
- **Edges**: stepped corners; no radius, blur or anti-aliased curves.
- **Color**: at most 8 colors.

**Typography:** Press Start 2P, Pixelify Sans, Silkscreen, VT323, Space Mono

**Layout**

- **Panels** as game dialog boxes with double borders.
- **Progress** as segmented bars.
- **Menus** as lists with a cursor marker.

**Accessibility**

- Pixel fonts are hard to read at small sizes; use Space Mono for body.
- Do not mix pixel sizes in one screen.

**Icon libraries:** boxicons

**Imagery**

- Sprites, tiles and scenes at one resolution.
- Dithered photos.

**Sources:** [Digital Synopsis, trends 2026](https://digitalsynopsis.com/design/graphic-design-trends-2026/)

<a id="terminal"></a>

### Terminal / Monospace

`terminal` · tags: terminal, cli, monospace, developer, hacker, console, phosphor, dense, keyboard

An interface that looks like a command line: monospace type, prompts, cursors and text-based structure.

- Speak directly to technical users.
- Ideal for developer tools, security products, APIs, infrastructure, and technical portfolios.

| Palette | Colors |
|---|---|
| Green Phosphor | `#0A0F0B` `#C9F7D0` `#3DDC68` `#6B8F72` `#E6C84F` |
| Paper Console | `#F7F6F1` `#1F1F1C` `#0F6B4F` `#6A6A62` `#B4442C` |

**Rules**

- **Type**: one monospace family for everything; hierarchy by weight, case and color.
- **Grid**: align to character width and line height.
- **Decoration**: borders and ASCII rules only; no shadows.

**Typography:** JetBrains Mono, IBM Plex Mono, Fira Code, Space Mono

**Layout**

- **Hero** with a prompt and a copyable command.
- **Panels** with 1px borders and a title in the border.
- **Tables** for features and pricing.

**Accessibility**

- Limit line length to about 75 characters.
- Avoid scan lines behind text and blinking that cannot stop.
- Do not use color alone for status; add a word or symbol.

**Icon libraries:** lucide

**Imagery**

- ASCII art, logs and code blocks.
- No stock photography.

**Sources:** [daisyUI trends, Terminal / CLI UI](https://trends.daisyui.com/trend/terminal-cli-ui/) · [The Monospace Web](https://gwern.net/doc/www/owickstrom.github.io/abb00592013666d65dc50b5f37ca262fd1cd679f.html)

<a id="bento-grid"></a>

### Bento Grid

`bento-grid` · tags: bento, modular, tiles, cards, grid, saas, features, showcase, rounded

A modular layout of uneven tiles, named after the Japanese lunchbox. Each tile holds one idea.

- Show many features at a glance with clear priority.
- Ideal for SaaS feature sections, product launches, dashboards, and personal pages.

| Palette | Colors |
|---|---|
| Soft Tray | `#F5F5F7` `#1D1D1F` `#FFFFFF` `#0066CC` `#FF7A45` |
| Night Tray | `#0E0E11` `#F5F5F7` `#1C1C21` `#7C9CFF` `#5EE0B5` |

**Rules**

- **Tiles**: 6 to 9 per section; one or two large ones lead.
- **Content**: one message and one visual per tile.
- **Consistency**: one gap and one radius for all tiles.

**Typography:** Inter, Geist, Manrope, Plus Jakarta Sans

**Layout**

- **Grid** of 4 columns on desktop, 2 on tablet, 1 on mobile.
- **Large tiles** span 2 by 2; small ones 1 by 1.
- **Gap** 16 to 24px, radius 16 to 28px.

**Accessibility**

- Keep source order equal to visual priority.
- If a tile is a link, make the whole tile one target with a visible focus ring.

**Icon libraries:** phosphor

**Imagery**

- Cropped product UI, big numbers and small charts.
- One visual style across tiles.

**Sources:** [Superdesign, design styles encyclopedia](https://superdesign.dev/styles) · [daisyUI, 18 UI design trends for 2026](https://trends.daisyui.com/ui-design-trends-2026/)

<a id="dark-precision"></a>

### Dark Precision (Linear-style SaaS)

`dark-precision` · tags: dark mode, saas, linear style, precise, gradient glow, crisp, developer, premium

The dark-first SaaS look linked to the product Linear: near-black surfaces, crisp type, thin borders and controlled glow.

- Look fast, focused and premium.
- Ideal for B2B SaaS, productivity tools, AI products, and developer platforms.

| Palette | Colors |
|---|---|
| Graphite Violet | `#0B0C10` `#F2F3F7` `#5E6AD2` `#9AA0B2` `#1A1C23` |
| Carbon Mint | `#0A0D0D` `#EEF4F2` `#2FBF9B` `#93A19D` `#171C1C` |

**Rules**

- **Surfaces**: 3 or 4 near-black levels, separated by 1px borders.
- **Glow**: one soft light source per section.
- **Color**: neutral, with a single accent.

**Typography:** Inter, Geist, Manrope, JetBrains Mono

**Layout**

- **Hero** centered, with a large product screenshot below.
- **Sections** with wide spacing and short copy.
- **Tables and lists** dense and aligned.

**Accessibility**

- Check gray secondary text on every surface level.
- Offer a light theme where people read for long periods.

**Icon libraries:** lucide

**Imagery**

- Real product UI with slight perspective or fade.
- Abstract light, no stock photos.

**Sources:** [LogRocket, Linear design](https://blog.logrocket.com/ux-design/linear-design) · [UX Collective Bootcamp, The rise of Linear style design](https://bootcamp.uxdesign.cc/the-rise-of-linear-style-design-origins-trends-and-techniques-4fd96aab7646)

<a id="aurora-gradient"></a>

### Aurora / Mesh Gradient

`aurora-gradient` · tags: aurora, mesh gradient, luminous, soft, atmospheric, ai, dreamy, color field

Atmospheric gradients that blend several luminous colors into soft clouds behind clean type.

- Add emotion and depth without illustration.
- Ideal for AI tools, creative software, fintech, wellness, and launch pages.

| Palette | Colors |
|---|---|
| Morning Aurora | `#FBFAFF` `#1C1A33` `#8B7CFF` `#FF9EC4` `#7FE0E8` |
| Polar Night | `#0C1026` `#F1F4FF` `#4F6BFF` `#29D3B2` `#B26BFF` |

**Rules**

- **Color**: 3 or 4 close hues; avoid muddy mixes.
- **Placement**: gradients in heroes and banners, plain surfaces elsewhere.
- **Grain**: a light noise layer prevents banding.

**Typography:** Sora, Outfit, Inter, Instrument Serif

**Layout**

- **Hero** with a large gradient field and little text.
- **Cards** solid white or dark, on top.
- **Buttons** solid, not gradient.

**Accessibility**

- Test text against the lightest and the darkest point of the gradient.
- Keep background motion slow and stoppable.

**Icon libraries:** iconoir

**Imagery**

- Blurred color fields and soft 3D shapes.
- Product UI on top of the gradient.

**Sources:** [Superdesign, design styles encyclopedia](https://superdesign.dev/styles) · [daisyUI, 18 UI design trends for 2026](https://trends.daisyui.com/ui-design-trends-2026/)

<a id="neumorphism"></a>

### Neumorphism (Soft UI)

`neumorphism` · tags: neumorphism, soft ui, embossed, monochrome, dual shadow, subtle, plastic

Elements that seem pressed out of the background, made with one light and one dark shadow on a single color.

- Give a small interface a calm, physical feel.
- Ideal for smart home controls, music players, calculators, and concept work.

| Palette | Colors |
|---|---|
| Porcelain | `#E6EAF0` `#2B3440` `#FFFFFF` `#B8C2D0` `#3454D1` |
| Clay Gray | `#E9E5E1` `#38322D` `#FFFFFF` `#C4BCB3` `#A8431F` |

**Rules**

- **Shadow**: one light source; light top-left, dark bottom-right.
- **State**: raised for default, inset for pressed.
- **Scope**: controls only; avoid it for dense content.

**Typography:** Nunito Sans, Poppins, Rubik, Inter

**Layout**

- **Controls** large, with 24px or more between them.
- **Cards** in the background color, radius 16 to 24px.
- **Primary action** in a solid accent color.

**Accessibility**

- The main criticism of this style is low contrast; add a border of at least 3:1 to every control.
- Show state with color or an icon as well as shadow.
- Do not use it for forms, health or public services.

**Icon libraries:** iconoir

**Imagery**

- Little imagery; dials, sliders and simple icons.

**Sources:** [Wikipedia, Neumorphism](https://en.wikipedia.org/wiki/Neumorphism) · [Built In, Neumorphism and accessibility](https://builtin.com/design-ux/neumorphism-accessibility)

<a id="material-expressive"></a>

### Material Expressive

`material-expressive` · tags: material, expressive, android, tonal, shape, rounded, bold, friendly, dynamic color

A direction based on Google Material 3 Expressive, which uses shape, color and motion to make key actions stand out.

- Make functional apps feel personal without losing clarity.
- Ideal for Android and cross-platform apps, health, messaging, and consumer utilities.

| Palette | Colors |
|---|---|
| Tonal Violet | `#FEF7FF` `#1D1B20` `#6750A4` `#EADDFF` `#7D5260` |
| Tonal Moss | `#F8FAF0` `#1A1C16` `#4C662B` `#CDEDA3` `#386663` |

**Rules**

- **Shape**: mix round and squared corners to mark importance.
- **Color**: tonal roles (primary, container, surface), not loose colors.
- **Emphasis**: one oversized main action per screen.

**Typography:** Roboto Flex, Google Sans Flex, Figtree, Nunito Sans

**Layout**

- **App screens** with a large title and a floating toolbar.
- **Lists** in grouped, rounded containers.
- **Buttons** in several sizes; the main one is the largest.

**Accessibility**

- Pair each container color with its matching text color.
- Keep touch targets at 48dp or more.

**Icon libraries:** mingcute

**Imagery**

- Simple shapes used as photo masks.
- Flat, tonal illustration.

**Sources:** [Android Developers, Benefits of expressive design](https://developer.android.com/design/ui/wear/guides/get-started/benefits?hl=en) · [9to5Google, Material 3 Expressive recap](https://9to5google.com/2025/12/27/recap-material-3-expressive/)

<a id="risograph"></a>

### Risograph Print

`risograph` · tags: risograph, riso, overprint, grain, spot color, misregistration, zine, indie, print

The raw, lo-fi look of Risograph printing: two or three spot inks, visible grain, overprint and slight misregistration.

- Feel independent, warm and crafted.
- Ideal for festivals, zines, indie publishers, cafés, and cultural spaces.

| Palette | Colors |
|---|---|
| Pink and Blue | `#FAF5EA` `#1F2A60` `#FF4C8B` `#0078BF` `#FFE800` |
| Forest and Coral | `#F8F3E6` `#1E3B34` `#FF6F61` `#00838A` `#F2C14E` |

**Rules**

- **Inks**: two or three colors plus the paper.
- **Overprint**: overlap with multiply to create a third color.
- **Misregistration**: shift one layer 2 to 4px, on images only.

**Typography:** Familjen Grotesk, Bricolage Grotesque, Space Grotesk, Work Sans

**Layout**

- **Hero** as a poster with one large overprinted image.
- **Cards** flat, on paper color, without shadows.
- **Grid** simple, with wide margins.

**Accessibility**

- Print text in the darkest ink only.
- Keep grain out of text areas.

**Icon libraries:** phosphor

**Imagery**

- Halftone photos in one or two inks.
- Simple shapes with rough fills.

**Sources:** [It's Nice That, graphic trends 2026](https://www.itsnicethat.com/features/forward-thinking-graphic-trends-2026-graphic-design-120126) · [ManyPixels, trends 2026](https://www.manypixels.co/blog/graphic-design/trends)

<a id="isometric"></a>

### Isometric Illustration

`isometric` · tags: isometric, 3d, technical, system, diagram, infrastructure, explainer, geometric

Illustration that shows objects in three dimensions without perspective, with axes at 30 degrees and parallel lines.

- Explain how parts of a system fit together.
- Ideal for cloud and infrastructure products, logistics, smart cities, and process explainers.

| Palette | Colors |
|---|---|
| Data Center | `#F6F8FC` `#14213D` `#3A66DB` `#8FB3FF` `#FF9F1C` |
| Warehouse | `#FFFAF3` `#2A2D34` `#009688` `#7FD1C7` `#F26430` |

**Rules**

- **Angle**: 30 degrees on both axes, for every object.
- **Light**: three tones per object (top, left, right).
- **Scope**: illustrations only; UI stays flat.

**Typography:** IBM Plex Sans, Manrope, Inter, DM Sans

**Layout**

- **Hero** with one large isometric scene beside the text.
- **Steps** as a row of small scenes.
- **Labels** flat and horizontal, linked by thin lines.

**Accessibility**

- Give each scene a text description.
- Do not set text on isometric planes.

**Icon libraries:** tabler

**Imagery**

- Buildings, servers, devices and boxes on one grid.
- Avoid it if the brand must not look cartoonish.

**Sources:** [IBM Design Language, isometric style](https://www.ibm.com/design/language/illustration/isometric-style/usage) · [Design Shack, isometric design](https://designshack.net/articles/trends/isometric-design-illustration)

<a id="duotone"></a>

### Duotone

`duotone` · tags: duotone, two-color, overlay, photography, bold, gradient map, campaign, unified

A photo treatment that maps darks and lights to two colors, so mixed photos look like one set.

- Unify different photos and give them a brand color.
- Ideal for music and streaming, conferences, universities, sports, and campaign heroes.

| Palette | Colors |
|---|---|
| Indigo and Lime | `#F7F9F2` `#1E1452` `#3D2BB8` `#C6F432` `#FFFFFF` |
| Plum and Peach | `#FFF6F0` `#3A0F3D` `#8A1C7C` `#FFB38A` `#FFFFFF` |

**Rules**

- **Pair**: one dark and one light color, with a clear difference in lightness.
- **Use**: one or two treated images per screen.
- **Interface**: use the same two colors for buttons and links.

**Typography:** Outfit, Red Hat Display, Work Sans, Inter

**Layout**

- **Hero** with a full-width duotone photo and a large headline.
- **Cards** with duotone thumbnails.
- **Plain sections** between images.

**Accessibility**

- Place text on the dark area or add a solid panel.
- Do not use duotone when the photo must show true color, for example products.

**Icon libraries:** heroicons

**Imagery**

- Portraits and action photos with strong contrast.
- Remove busy backgrounds first.

**Sources:** [Speckyboy, duo-toned color schemes](https://speckyboy.com/2016/08/09/duo-toned-color-schemes-web-design/) · [Designmodo, duotone websites](https://designmodo.com/duotone-website-design/)

<a id="japandi"></a>

### Japandi / Wabi-Sabi

`japandi` · tags: japandi, wabi-sabi, ma, scandinavian, calm, natural, quiet, negative space, craft

Japanese acceptance of imperfection and negative space combined with Scandinavian restraint and function.

- Communicate calm, quality and care.
- Ideal for interiors, ceramics, tea, architecture, slow fashion, and small hotels.

| Palette | Colors |
|---|---|
| Linen and Ash | `#F4F0E8` `#2E2B27` `#B7A58E` `#7C8471` `#8C5E45` |
| Ink and Clay | `#EAE6DF` `#23262A` `#A39B8F` `#5E6B66` `#A65E44` |

**Rules**

- **Space**: leave large areas empty on purpose.
- **Color**: three or four natural tones per view.
- **Irregularity**: one off-center or uneven element per screen.

**Typography:** Shippori Mincho, Zen Old Mincho, Zen Kaku Gothic New, Karla

**Layout**

- **Hero** with one image and a few words, off center.
- **Text** in narrow columns, line height 1.6 to 1.8.
- **Lists** separated by space or hairlines.

**Accessibility**

- Do not use light weights for body text.
- Do not use clay or sand colors for small text on linen.

**Icon libraries:** circum

**Imagery**

- Natural light, wood, stone, paper and ceramics.
- Objects alone, with visible texture.

**Sources:** [Website designs, Japandi](https://chrislemke.github.io/website_designs/examples/Japandi.html) · [DEV, Wabi-sabi and whitespace](https://dev.to/easterndev/wabi-sabi-and-whitespace-eastern-philosophy-for-web-design-1d51)

<a id="dark-academia"></a>

### Dark Academia

`dark-academia` · tags: dark academia, literary, library, gothic, vintage, scholarly, moody, classic

A mood based on old libraries and 19th-century universities: dark greens, browns and black, leather, lamps and serif type.

- Suggest knowledge, mystery and tradition.
- Ideal for bookshops, publishers, courses, writing apps, whisky, and stationery.

| Palette | Colors |
|---|---|
| Reading Room | `#1E1A16` `#EFE4CF` `#8B5E34` `#2F4A3A` `#B08D57` |
| Parchment | `#F1E7D3` `#2A211B` `#6B3E26` `#2F4A3A` `#A67C3D` |

**Rules**

- **Tone**: dark grounds with warm light text.
- **Detail**: thin double rules, small caps and drop caps.
- **Color**: one metallic or leather accent.

**Typography:** Cormorant Garamond, IM Fell English, EB Garamond, Crimson Pro

**Layout**

- **Hero** as a book cover or title page.
- **Articles** in one column with wide margins.
- **Navigation** as a table of contents.

**Accessibility**

- Use at least 18px for thin serifs on dark backgrounds.
- Do not set body text in small caps or italics.

**Icon libraries:** iconoir

**Imagery**

- Books, desks, lamps, statues and arches.
- Low-key photos with warm shadows.

**Sources:** [Adobe, What is dark academia](https://www.adobe.com/uk/express/learn/blog/what-is-dark-academia)

<a id="cottagecore"></a>

### Cottagecore

`cottagecore` · tags: cottagecore, rustic, floral, pastoral, cozy, handmade, gentle, garden, nostalgic

A soft, romantic view of country life: muted earthy colors, wildflowers, mushrooms and home crafts.

- Feel cozy, gentle and homemade.
- Ideal for bakeries, garden shops, craft kits, children's books, and small food brands.

| Palette | Colors |
|---|---|
| Wildflower | `#FBF5E9` `#3E3A2F` `#7E8F5A` `#C97B7B` `#E3B866` |
| Strawberry Jam | `#FFF6EE` `#47302B` `#A63D40` `#8A9A5B` `#EBC9A8` |

**Rules**

- **Color**: muted and warm; no pure white, neon or cool gray.
- **Pattern**: small florals or gingham in borders and footers.
- **Edges**: scalloped or softly rounded.

**Typography:** Gowun Batang, Gaegu, Lora, Nunito

**Layout**

- **Hero** with a framed photo or a floral wreath.
- **Cards** like recipe cards or labels.
- **Dividers** as sprigs or stitched lines.

**Accessibility**

- Use handwriting fonts for short accents only.
- Do not use rose or sage for small text on cream.

**Icon libraries:** phosphor

**Imagery**

- Meadows, bread, baskets, mushrooms and strawberries.
- Watercolor illustration and soft daylight.

**Sources:** [Adobe, What is cottagecore](https://www.adobe.com/uk/express/learn/blog/what-is-cottagecore) · [Creative Market, cottagecore moodboard](https://creativemarket.com/blog/moodboard-series-cottagecore)

## What adding them involves

SRS-32 did all of this on 2026-12-29, except repeating E-1. The section is kept as history.

The catalog exists in two places, and agents use both (SRS-8 D-4 keeps the RAG tool for now). Both need the same styles, or the two will give different answers.

1. **Skill** (`src/assets/skills/design-styles/`): one file per style, one line per style in `SKILL.md`, and the count "22" in its description.
2. **RAG database** (`public/designRagToolContents.zip`): about 10 records per style (intent, one per palette, rules, typography, layout, accessibility, icon libraries, imagery), plus the `styles-index:catalog` record. The generator was removed from this repo in commit `cebbd1b`; use the external `orama-persistence-generator` or restore it. The vectors must come from Orama's local model (512 dimensions), as today.
3. **Tests**: `EXPECTED_STYLES` in `src/skills/__tests__/builtinSkills.test.js` fixes the list at 22. It also limits `SKILL.md` to 20,000 characters.
4. **SRS-8**: FR-11.5 and FR-12.1 say "22 styles".
5. ~~Do not run `scripts/buildDesignStylesSkill.js`.~~ SRS-32 removed it.
6. **Evaluate**: repeat the E-1 briefs. With about twice as many styles, check that agents still choose well, and that the RAG search (top 6 results) still finds the right records.
