# Auriya wiki

English and Indonesian documentation for [Auriya](https://github.com/pavelc4/auriya), an experimental performance module for rooted Android devices. The public site is [auriya.pages.dev](https://auriya.pages.dev/).

## Local development

Run these commands inside the wiki checkout. It can be a standalone repository or the `wiki/` folder nested under Auriya.

```sh
bun install --frozen-lockfile
bun run dev
```

The development server uses port 3000. Content lives in `src/content/docs/`; Indonesian pages use the `id/` subtree. The site uses Astro and Starlight, with local styles in `src/styles/`.

## Validation

```sh
bun run build
bun run validate
bun run preview
```

The build writes `dist/`, including search and LLM text routes. It forces a fresh content build so cached code-block markup does not retain stale stylesheet paths. Validation checks prose punctuation, heading order, table structure, image attributes, and generated local links/anchors. Run it after the build so it checks the current output.

The installed Astro checker does not support TypeScript 7. `bun run astro check` currently stops with that compatibility error. It is separate from the production build and documentation validator.

## Writing and visual direction

Keep English and Indonesian pages aligned in facts. Verify paths, commands, schemas, defaults, and runtime claims in Auriya source. Use sentence-case headings, plain language, descriptive link text, and sequential heading levels. Keep command syntax intact and avoid sentence-pause dashes, decorative emphasis, and invented measurements.

The site's pink accent and warm surfaces follow its existing Auriya palette. Geist remains the locally hosted reading font; system monospace makes commands and paths distinguishable. Articles use a 48 rem width, with contained scrolling for reference tables and diagrams. The layout is calm, with different structures for introductory navigation and technical reference. Motion is limited to interaction feedback.

Use the wiki repository for documentation commits. Keep a source/content update separate from a site-style change. The wiki is licensed under [MIT](LICENSE).
