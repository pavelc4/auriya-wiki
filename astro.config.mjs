import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLlmsTxt from 'starlight-llms-txt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://auriya.pages.dev',
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [
    starlight({
      title: 'Auriya',
      favicon: '/kurukuru.gif',
      plugins: [
        starlightLlmsTxt(),
      ],
      expressiveCode: {
        themes: ['catppuccin-mocha', 'catppuccin-latte'],
        styleOverrides: {
          borderRadius: '8px',
          borderWidth: '0',
          borderColor: 'var(--m3-outline-variant)',
          codeBackground: 'var(--m3-surface-container)',
          codeFontFamily: 'var(--sl-font-mono)',
          codeFontSize: '0.9rem',
          codeLineHeight: '1.7',
          uiFontFamily: 'var(--sl-font)',
          frames: {
            shadowColor: 'transparent',
            terminalBackground: 'var(--m3-surface-container)',
            terminalTitlebarBackground: 'var(--m3-surface-container-high)',
            terminalTitlebarBorderBottomColor: 'var(--m3-outline-variant)',
            editorBackground: 'var(--m3-surface-container)',
            editorTabBarBackground: 'var(--m3-surface-container-high)',
            editorTabBarBorderBottomColor: 'var(--m3-outline-variant)',
            editorActiveTabBackground: 'transparent',
            editorActiveTabBorderColor: 'transparent',
            editorActiveTabIndicatorTopColor: 'transparent',
            editorActiveTabIndicatorBottomColor: 'transparent',
            editorActiveTabForeground: 'var(--m3-on-surface)',
            editorTabBorderRadius: '0',
          },
        },
      },
      head: [
        {
          tag: 'link',
          attrs: {
            rel: 'icon',
            type: 'image/gif',
            href: '/kurukuru.gif',
          },
        },
        {
          tag: 'link',
          attrs: {
            rel: 'preload',
            href: '/fonts/Geist/Geist-Variable.woff2',
            as: 'font',
            type: 'font/woff2',
            crossorigin: 'anonymous',
          },
        },
        {
          tag: 'script',
          attrs: {
            type: 'module',
          },
          content: `
            function enhanceTables() {
              const tables = document.querySelectorAll('.sl-markdown-content table');
              if (!tables || tables.length === 0) return;
              tables.forEach((table) => {
                const parent = table.parentElement;
                if (parent && !parent.classList.contains('table-wrapper')) {
                  const wrapper = document.createElement('div');
                  wrapper.className = 'table-wrapper';
                  wrapper.tabIndex = 0;
                  wrapper.setAttribute('role', 'region');
                  wrapper.setAttribute('aria-label', document.documentElement.lang === 'id' ? 'Tabel, geser untuk membaca kolom lain' : 'Table, scroll to read more columns');
                  parent.insertBefore(wrapper, table);
                  wrapper.appendChild(table);
                }
              });
            }

            function labelSearch() {
              const container = document.getElementById('starlight__search');
              if (!container || container.dataset.labelled) return;
              container.dataset.labelled = 'true';
              const label = document.createElement('label');
              label.htmlFor = 'auriya-search-input';
              label.className = 'search-label';
              label.textContent = document.documentElement.lang === 'id' ? 'Cari dokumentasi' : 'Search the docs';
              container.before(label);
              const status = document.createElement('p');
              status.setAttribute('role', 'status');
              status.hidden = true;
              container.before(status);
              const dialog = container.closest('dialog');
              let checked = false;
              dialog.addEventListener('toggle', async () => {
                if (!dialog.open || checked) return;
                checked = true;
                status.textContent = document.documentElement.lang === 'id' ? 'Memuat pencarian...' : 'Loading search...';
                status.hidden = false;
                try {
                  await import('/pagefind/pagefind.js');
                  status.hidden = true;
                } catch {
                  status.setAttribute('role', 'alert');
                  status.textContent = document.documentElement.lang === 'id' ? 'Pencarian gagal dimuat. Muat ulang halaman untuk mencoba lagi.' : 'Search could not load. Reload the page to try again.';
                  container.hidden = true;
                  label.hidden = true;
                }
              });
              const attachLabel = () => {
                const input = container.querySelector('input');
                if (!input) return false;
                input.id = label.htmlFor;
                return true;
              };
              if (attachLabel()) return;
              const observer = new MutationObserver(() => {
                if (attachLabel()) observer.disconnect();
              });
              observer.observe(container, { childList: true, subtree: true });
            }

            function initEnhancements() {
              enhanceTables();
              labelSearch();
              for (const figure of document.querySelectorAll('.architecture-diagram')) {
                if (figure.querySelector('.diagram-size-toggle')) continue;
                const isId = document.documentElement.lang === 'id';
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'diagram-size-toggle';
                button.textContent = isId ? 'Perbesar diagram' : 'Enlarge diagram';
                button.setAttribute('aria-pressed', 'false');
                button.addEventListener('click', () => {
                  const expanded = figure.classList.toggle('diagram-expanded');
                  button.setAttribute('aria-pressed', String(expanded));
                  button.textContent = expanded ? (isId ? 'Sesuaikan lebar' : 'Fit to width') : (isId ? 'Perbesar diagram' : 'Enlarge diagram');
                  figure.scrollLeft = 0;
                });
                figure.prepend(button);
              }
            }

            if (document.readyState === 'loading') {
              document.addEventListener('DOMContentLoaded', initEnhancements);
            } else {
              initEnhancements();
            }
            document.addEventListener('astro:page-load', initEnhancements);
          `,
        },
      ],
      defaultLocale: 'root',
      locales: {
        root: {
          label: 'English',
          lang: 'en',
          dir: 'ltr',
        },
        id: {
          label: 'Bahasa Indonesia',
          lang: 'id',
          dir: 'ltr',
        },
      },
      sidebar: [
        {
          label: 'Getting started',
          translations: { id: 'Memulai' },
          items: [
            { slug: 'getting-started/requirements' },
            { slug: 'getting-started/installation' },
            { slug: 'getting-started/first-run' },
            { slug: 'getting-started/configuration' },
            { slug: 'getting-started/performance-tuning' },
            { slug: 'getting-started/uninstall' },
          ],
        },
        {
          label: 'Architecture',
          translations: { id: 'Arsitektur' },
          items: [
            { slug: 'architecture/overview' },
            { slug: 'architecture/components' },
            { slug: 'architecture/data-flow' },
            { slug: 'architecture/data-model' },
            { slug: 'architecture/use-cases' },
            { slug: 'architecture/module-lifecycle' },
          ],
        },
        {
          label: 'Internals',
          translations: { id: 'Internal' },
          items: [
            { slug: 'internals/ipc-protocol' },
            { slug: 'internals/binder-ipc' },
            { slug: 'internals/fps-detection' },
            { slug: 'internals/kala-research' },
            { slug: 'internals/game-detection' },
            { slug: 'internals/profile-scheduler' },
            { slug: 'internals/system-tweaks' },
          ],
        },
        {
          label: 'Reference',
          translations: { id: 'Referensi' },
          items: [
            { slug: 'reference/settings' },
            { slug: 'reference/gamelist' },
            { slug: 'reference/blacklist' },
            { slug: 'reference/commands' },
            { slug: 'reference/stats-api' },
            { slug: 'reference/filesystem' },
            { slug: 'reference/llms' },
          ],
        },
        {
          label: 'Development',
          translations: { id: 'Pengembangan' },
          items: [
            { slug: 'development/project-structure' },
            { slug: 'development/building' },
            { slug: 'development/ci-cd' },
            { slug: 'development/debugging' },
            { slug: 'development/contributing' },
          ],
        },
      ],
      components: {
        Header: './src/components/Header.astro',
        LanguageSelect: './src/components/LanguageSelect.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
        Hero: './src/components/Hero.astro',
        TwoColumnContent: './src/components/TwoColumnContent.astro',
      },
      customCss: [
        './src/styles/custom.css',
      ],
    }),
  ],
});
