# Wiki validation

Source review used Auriya `941a546` (version 2.2.2). Changes and commits belong to the separate wiki repository. The review covered all 64 English/Indonesian documents: architecture, getting started, internals, reference, development, and both home pages. All edited documents were reread in full.

## Checks run

| Check | Result |
| --- | --- |
| `bun install --frozen-lockfile` | PASS, installed the existing lockfile without dependency changes |
| `bun run build` | PASS, 65 HTML pages plus search, sitemap, and LLM routes |
| `bun run validate` | PASS, 64 documents, 256 Markdown sections, 3933 local references, no errors |
| Source comparison | PASS, 32 bilingual page pairs, two exact settings-template blocks, 92 existing source paths, and all 13 game-profile fields in both languages |
| Generated signing path | PASS, the intentionally absent real signing file is defined by Gradle and its checked-in example |
| Browser layout | PASS, six routes at 320, 390, 768, 1024, and 1440 CSS pixels in both themes, 60 combinations |
| Final home layout | PASS, 20 English/Indonesian home combinations after the final spacing change; paired headings aligned |
| Browser interaction | PASS, actions listed below; zero console errors during normal operation |
| Contrast | PASS, inspected text/background pairs on home, architecture, settings, and building pages in both themes; no failures |
| `git diff --check` | PASS |

The browser checks used Chromium through Playwright. They checked page overflow, rendered headings, diagram rendering, keyboard table regions, primary control sizes, and pointer affordances. Core color checks measured body text at 16.39:1 in light mode and 14.53:1 in dark mode. The lowest measured primary text pairing was 6.13:1; the lowest control-border pairing was 3.83:1.

## Interaction evidence

| Control | Observed result |
| --- | --- |
| Theme selector | Changed to dark and light, updating the document theme |
| Language selector | Opened the equivalent Indonesian page with `lang="id"` |
| Sidebar | Used localized page titles and a current-page marker |
| Search | Query returned 14 result links; an exact absent phrase showed the empty-result message |
| Search shortcut and Escape | Opened and closed the native dialog |
| Search failure | Blocking the Pagefind module displayed the Indonesian error alert and the dialog remained dismissible |
| Search loading and label | Delaying the module displayed loading feedback, then the labelled input became ready |
| Copy code | Keyboard activation wrote the expected Cargo commands to the clipboard |
| Keyboard focus | Copy control showed a solid 3 px outline |
| Mobile menu | Opened its popover and closed with Escape |
| Mobile contents | Expanded and collapsed its native disclosure |
| Table region | ArrowRight moved the scroll position |
| Home installation link | Navigated to the installation page |
| Next-page link | Navigated from architecture overview to components |
| 404 home link | Returned to the home page |
| Reduced motion | No active element animations remained under the reduced-motion setting |
| Text resize | A narrow viewport retained page reflow at 200% root text size |

## Delivery Gate

| Item | Status | Evidence |
| --- | --- | --- |
| R-02 punctuation | PASS | No em/en dashes or sentence-pause hyphens in document validation |
| R-03 mobile | PASS | All 60 layout checks had no document overflow; primary controls met 44 px targets |
| R-17 numbers | PASS | Defaults and limits traced to source; no invented device measurements |
| R-18 testimonials | PASS | No testimonial content |
| R-23 assets and scope | PASS | Existing palette/font reused; navigation targets already exist; no new visual assets |
| R-24 navigation | PASS | Generated local links and anchors resolve on disk |
| R-25 contrast | PASS | Computed theme pairings and inspected page text passed the applicable thresholds |
| R-26 controls | PASS | Theme, locale, search, menu, disclosure, copy, pagination, and links exercised |
| R-27 states | PASS | Static document content, search loading/empty/error feedback, and readable diagram-source fallback |
| R-28 FAQ | PASS | No template FAQ |
| R-32 keyboard | PASS | Focus outline, Enter copy, Escape dismissal, native disclosures, and arrow scrolling checked |
| R-33 source edits | PASS | UI changes live in source CSS/components/configuration; no file-rewriting patch script |
| R-34 themes | PASS | Light and dark included in the layout and contrast checks |
| R-35 runtime verification | PASS | Production build and recorded browser interactions completed |
| R-36 claims | PASS | Unsupported latency, RAM, zero-I/O, and compatibility claims removed |
| R-37 direction | PASS | Existing Auriya pink/warm palette, locally hosted Geist, reading-first layout |
| R-38 content | PASS | Pages describe inspected source and identify runtime limits |
| R-39 semantics | PASS | Generated language/title/headings checked; native controls, named scroll regions, visible search label, focus, pointer, and reduced motion |
| R-40 media and loading | PASS | No new document media; bundled diagram renderer replaces duplicate CDN import; no unmeasured performance score |
| R-01 palette | PASS | Existing Auriya accent marks links and active controls |
| R-04 icons | PASS | Starlight control icons indicate their actions; decorative feature icons removed |
| R-06 typography | PASS | Geist for reading; system monospace for commands and paths |
| R-07 background | PASS | Warm solid surfaces, no decorative grid |
| R-08 arrows | PASS | Pagination arrows indicate previous/next navigation |
| R-09 badges | PASS | Decorative feature/status badges removed from the home page |
| R-10 glass | PASS | No custom backdrop blur added |
| R-12 shadows | PASS | Tables and code use boundaries rather than floating-window decoration |
| R-13 glow | PASS | No decorative glow |
| R-14 cards | PASS | Home destinations use text rows; reference data uses tables |
| R-19 motion | PASS | Interaction feedback only, with a reduced-motion override |
| R-22 illustrations | PASS | No new illustrations |
| Energy dial | PASS | ENERGY 1, a quiet documentation surface |
| Rhythm dial | PASS | RHYTHM 2, home navigation differs from article/reference composition |
| Motion dial | PASS | MOTION 1, no entrance or perpetual animation |
| Focal point | PASS | Page heading and primary installation action establish hierarchy |
| Whitespace | PASS | Section spacing and a 48 rem article width separate reading tasks |
| Accent and identity | PASS | The existing pink/warm Auriya palette repeats in links and selection |
| Design read | PASS | Declared before implementation and recorded in the README |
| C-1 intentionality | PASS | Palette, type, width, navigation rows, and scroll regions have written purposes |
| C-2 completeness | PASS | Recorded controls performed their actions |
| C-3 composition | PASS | Home paths follow installation, game setup, runtime, and troubleshooting tasks |
| C-4 resilience | PASS | Layout, theme, keyboard, search failure, reduced motion, and text resize checked |
| C-5 evidence | PASS | Source comparisons and actual browser/build results support the report |
| R-05 layout | PASS | Content-specific home navigation and reference articles |
| R-11 radius | PASS | Small controls/code borders and medium pagination corners |
| R-15 actions | PASS | Installation and architecture links name their destinations |
| R-16 copy | PASS | Direct descriptions replace marketing and generic claims |
| R-20 identity | PASS | Existing Auriya colors retained across a reading-focused documentation layout |
| R-21 theme choice | PASS | Working light/dark/automatic selector retained |
| R-29 color budget | PASS | Warm neutral surfaces and one main pink accent |
| R-30 originality | PASS | Existing site identity retained without copying a named product |
| R-31 decisions | PASS | Reasons recorded in README and this report |

The humanizer and copywriting pass checked factual preservation, sentence-case headings, direct voice, excessive emphasis, staged contrasts, filler, and unsupported numbers. The accessibility pass checked heading order, labels, keyboard focus, contained scrolling, contrast, and image attributes.

## Limits

`astro check` stops because the installed checker does not support TypeScript 7. This is a tool compatibility failure, not a successful type check. The production build and document validator pass. Build warnings about a large Mermaid chunk and default i18n/404 collection fallbacks remain.

No Android runtime tests, device benchmarks, physical mobile-keyboard checks, Lighthouse scores, or full WCAG conformance assessment were performed. Runtime facts were checked in source; this documentation update does not prove device-specific hardware behavior. No deployment was run.
