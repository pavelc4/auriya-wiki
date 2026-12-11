# Auriya wiki

English and Indonesian documentation for [Auriya](https://github.com/pavelc4/auriya), an experimental performance module for rooted Android devices. The public site is [auriya.pages.dev](https://auriya.pages.dev/).

## Local development

Run these commands inside the wiki checkout. It can be a standalone repository or the `wiki/` folder nested under Auriya.

```sh
bun install --frozen-lockfile
bun run dev
```

The development server uses port 3000. The site uses Astro, Starlight, and Tailwind CSS 4.

## Validation

```sh
bun run build
bun run validate
bun run preview
```

The build writes `dist/`, including the search index and LLM text routes. Validation checks bilingual code examples, headings, tables, images, diagrams, and local links. Run it after the build so it checks the current output.

The installed Astro checker does not support TypeScript 7. `bun run astro check` currently stops with that compatibility error. It is separate from the production build and documentation validator.

## Project files

- `src/content/docs/`: English documentation, with Indonesian pages in `id/`.
- `src/components/`: shared Astro components.
- `src/styles/`: site styles and theme tokens.
- `public/diagrams/`: Mermaid sources and rendered SVGs for both themes.
- `scripts/validate-docs.mjs`: documentation validator.
- `astro.config.mjs`: site configuration and navigation.

## License

[MIT](LICENSE).
