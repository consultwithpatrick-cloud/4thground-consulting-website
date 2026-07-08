# Fourth Ground Consulting

The marketing website for [Fourth Ground Consulting](https://4thground.consulting), a growth and brand consultancy based in Davao City, Philippines.

This repository is a public showcase of the front end I designed and built. Proprietary strategy documents, client proposals, pricing, and internal tooling live in a separate private repository and are intentionally not included here.

## Built by

**Patrick Panuncillon**, Systems and Growth Architect at Fourth Ground Consulting.
GitHub: [@consultwithpatrick-cloud](https://github.com/consultwithpatrick-cloud)

Design, front-end engineering, SEO and schema architecture, and the serverless form integration were built by Patrick Panuncillon for Fourth Ground Consulting.

## What is in here

- `public/` : the static site. Hand-built HTML, CSS, and vanilla JavaScript for every page (homepage, the three service pages, the Growth Multiplier quiz, the coaching hub, a client case study, and the legal pages), plus images, SVG artwork, logos, and self-hosted fonts.
- `src/` : the Astro entry point.
- `functions/` : Cloudflare Pages Functions that validate form submissions and forward them to the CRM and email service. No credentials are stored in code. Every secret is read from environment variables at runtime.
- `build.mjs` : a selective deploy and sitemap generator driven by `publish.config.json`. It emits only the pages marked ready and regenerates both `sitemap.xml` and `sitemap.html`.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Astro 6 (static output) |
| Styling | Inline CSS per page, CSS custom properties, no CSS framework |
| Serverless | Cloudflare Pages Functions |
| Hosting | Cloudflare Pages |
| Media | Video reels stream from a Cloudflare R2 CDN and are not committed to this repository |

## Design language, in brief

- Background is always a warm Cream (`#FAF9F6`), never pure white. Body text is Charcoal (`#3A3A3B`), never pure black.
- Forest green (`#586B55`) is the signature color for calls to action and links.
- Playfair Display for display headings and accent moments only. Glacial Indifference for body and UI.
- Motion is restrained: only `transform` and `opacity` animate, with soft ease-out entrances.
- A three-phase color system (30x Forest, 60x Mauve, 100x Charcoal) maps to the Growth Multiplier framework.

## Run it locally

```sh
npm install
npm run dev        # Astro dev server at localhost:4321
npm run build      # selective production build into ./dist
```

## Scope and licensing

The video reels shown on the live site are served from a CDN and are excluded from this repository on purpose. Brand strategy documents, pricing, client proposals, and the private proposal gate are not part of this repository.

The brand, copy, visual identity, and artwork belong to Fourth Ground Consulting. This code is published for reference and portfolio purposes. See [LICENSE](LICENSE).
