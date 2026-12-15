# Home landing page and generated artwork

Updated 15 December 2026. App-only presentation; saved-controller format, identity,
network recovery, session reuse and biometric behavior remain unchanged.

Home uses a themed decorative hero, responsive controller cards, separate Open and
Remove actions, explicit connection status, an Add controller action and empty/error
recovery. The status means validated session/reachability, not a running automation
health report. Artwork is decorative and never conveys a controller reading.

## Bundled assets

Generated with the **built-in image_gen tool**, not the CLI/API fallback. The original
2172 × 724 opaque PNGs remain in the Codex generated-images directory. Selected
outputs were exported as JPEG quality 84 without creative content edits. Only the
selected CSS background is loaded. No runtime image-generation, cloud request,
external font or image host is used. All four final files are in this repository:

- [hero-default.jpg](../public/assets/landing/hero-default.jpg) — 228,944 bytes.
- [hero-analog.jpg](../public/assets/landing/hero-analog.jpg) — 280,690 bytes.
- [hero-digital.jpg](../public/assets/landing/hero-digital.jpg) — 159,254 bytes.
- [hero-aurora.jpg](../public/assets/landing/hero-aurora.jpg) — 199,155 bytes.

Default follows the device palette (Aurora artwork is reused in system dark mode).
Analog, Digital and Aurora use fixed matching artwork. Hero text and the existing
Prakiva logo are separate accessible UI elements, not baked into generated images.

## Validation

`npm.cmd run validate` and `check:home-ui`. Home browser checks cover all four skins,
light/dark system modes, phone/tablet layouts, loaded local artwork, text contrast,
long names, separate removal cancellation, unlocked dashboard entry, discovery and
320px empty/error recovery. Native Android build/tests remain part of packaging.

## Exact generation prompts

### Default

```text
Create one wide landscape hero illustration for PRAKIVA, an offline home and environmental automation app. Premium editorial 3D miniature living-system diorama: a small leafy plant, flowing water channel, discreet sensor and controller modules, warm interior light, a softly glowing circular dial, arranged as one elegant connected ecosystem. Calm sophisticated and believable, not a sci-fi city, no humanoid robot, no cloud/server symbols, absolutely no letters or text or logos. Wide banner composition roughly 3:1: all interesting subjects in the right two-thirds, the left third an uncluttered soft sage mist fading to a very pale warm off-white, generous quiet negative space for UI text applied separately. Refined muted sage, moss, ivory with small teal and warm amber details. Soft natural morning light, matte ceramic and brushed metal, subtle atmospheric depth. Beautiful high-end product illustration rather than a screenshot. Edge-to-edge opaque artwork, no borders, no panels, no typography.
```

### Analog

```text
Create one wide landscape hero illustration for PRAKIVA, an offline environmental automation app. Warm vintage precision instrument atelier, ivory parchment and brass, teak wood, a discreet beautifully machined analog dial, leafy botanical specimen and small water channel on a bench; subtle copper traces suggesting environmental sensing. Soft natural afternoon light, tactile cream ceramic and brushed brass; tasteful restrained realism, not steampunk. Left third fades into warm pale parchment, detailed diorama concentrated to the right. Classic instrument console aesthetic. Wide banner about 3:1, sophisticated editorial 3D still life, generous negative space for UI text added separately. No letters, numbers, logos, text, borders, interface widgets, cloud/server symbols or people. Edge-to-edge opaque finished artwork. This is a decorative UI banner, not a screenshot.
```

### Digital

```text
Create one wide landscape hero illustration for PRAKIVA, an offline environmental automation app. Premium contemporary environmental automation diorama, deep midnight navy and graphite, refined luminous cyan sensor modules and a transparent water channel with a small botanical plant, measured pinpoints of light and precise subtle circuit paths. Calm sophisticated near-future product photography, no city, no robots. Left third nearly empty dark navy, detailed connected miniature ecosystem on the right. Wide banner about 3:1, sophisticated editorial 3D still life, generous negative space for UI text added separately. No letters, numbers, logos, text, borders, interface widgets, cloud/server symbols or people. Edge-to-edge opaque finished artwork. This is a decorative UI banner, not a screenshot.
```

### Aurora

```text
Create one wide landscape hero illustration for PRAKIVA, an offline environmental automation app. A serene premium miniature environmental automation installation, warm charcoal matte ceramic and machined graphite instruments with amber status lights, a small graceful leafy plant, flowing water channel with mint green light reflections and discreet sensor modules. Quiet evening studio lighting with copper highlights, natural rather than fantastical. Left third fades into uninterrupted warm charcoal, sculptural living-system composition on the right, refined low-glare aesthetic. Wide banner about 3:1, sophisticated editorial 3D still life, generous negative space for UI text added separately. No letters, numbers, logos, text, borders, interface widgets, cloud/server symbols or people. Edge-to-edge opaque finished artwork. This is a decorative UI banner, not a screenshot.
```

