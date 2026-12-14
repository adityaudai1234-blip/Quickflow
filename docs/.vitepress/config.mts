import { defineConfig } from 'vitepress';

function resolveBasePath(): string {
  const rawBase = process.env.DOCS_BASE?.trim();
  if (rawBase !== undefined && rawBase !== '') {
    const withLeading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
    return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  }
  if (process.env.GITHUB_REPOSITORY) {
    const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
    if (repo && owner && repo.toLowerCase() === `${owner.toLowerCase()}.github.io`) {
      return '/';
    }
    if (repo) {
      return `/${repo}/`;
    }
  }
  return '/quickflow/';
}

const base = resolveBasePath();
const hostname = process.env.DOCS_HOSTNAME?.trim() || undefined;
const githubRepoUrl = process.env.GITHUB_REPOSITORY
  ? `https://github.com/${process.env.GITHUB_REPOSITORY}`
  : undefined;

export default defineConfig({
  title: 'QuickFlow',
  titleTemplate: ':title — QuickFlow Documentation',
  description:
    'Official documentation for QuickFlow: cross-browser visual workflow automation for Google Chrome and Mozilla Firefox MV3.',
  lang: 'en-US',
  base,
  cleanUrls: false,
  lastUpdated: true,
  ignoreDeadLinks: false,

  ...(hostname
    ? {
        sitemap: {
          hostname: `${hostname.replace(/\/$/, '')}${base}`,
        },
      }
    : {}),

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: `${base}favicon.png` }],
    ['meta', { name: 'theme-color', content: '#4f46e5' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'QuickFlow — Visual Browser Workflow Automation' }],
    [
      'meta',
      {
        property: 'og:description',
        content:
          'Build, debug, and run reusable browser automation workflows visually in Chrome and Firefox MV3 — local-first, zero AI required, zero telemetry.',
      },
    ],
    ['meta', { property: 'og:image', content: `${base}icon-128.png` }],
    ['meta', { name: 'twitter:card', content: 'summary' }],
  ],

  markdown: {
    theme: {
      light: 'github-light',
      dark: 'github-dark',
    },
    config: (md) => {
      const defaultFence =
        md.renderer.rules.fence ||
        ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

      md.renderer.rules.fence = (tokens, idx, options, env, self) => {
        const token = tokens[idx];
        const info = token.info ? token.info.trim() : '';
        if (info === 'mermaid') {
          const encoded = encodeURIComponent(token.content);
          return `<MermaidDiagram code="${encoded}" />`;
        }
        return defaultFence(tokens, idx, options, env, self);
      };

      const defaultCodeInline =
        md.renderer.rules.code_inline ||
        ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

      md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
        tokens[idx].attrSet('v-pre', '');
        return defaultCodeInline(tokens, idx, options, env, self);
      };
    },
  },

  themeConfig: {
    logo: '/favicon.png',
    siteTitle: 'QuickFlow Docs',
    outline: {
      level: [2, 3],
      label: 'On this page',
    },
    search: {
      provider: 'local',
      options: {
        detailedView: true,
        miniSearch: {
          searchOptions: {
            fuzzy: 0.2,
            prefix: true,
            boost: { title: 4, text: 2, titles: 2 },
          },
        },
      },
    },
    nav: [
      { text: 'Guide', link: '/getting-started/introduction' },
      { text: 'Nodes (90)', link: '/nodes/' },
      { text: 'Examples', link: '/examples/' },
      { text: 'Developer', link: '/developer-guide/setup' },
      { text: 'FAQ', link: '/faq/' },
      {
        text: 'Project',
        items: [
          { text: 'Architecture', link: '/architecture/' },
          { text: 'API Reference', link: '/api-reference/' },
          { text: 'Troubleshooting', link: '/debugging/troubleshooting' },
          { text: 'Changelog', link: '/changelog/' },
          { text: 'Contributing', link: '/contributing/' },
          ...(githubRepoUrl ? [{ text: 'GitHub Repository', link: githubRepoUrl }] : []),
        ],
      },
    ],
    sidebar: [
      {
        text: 'Getting Started',
        collapsed: false,
        items: [
          { text: 'Introduction', link: '/getting-started/introduction' },
          { text: 'Installation (Chrome & Firefox)', link: '/getting-started/installation' },
          { text: 'Your First Workflow', link: '/getting-started/first-workflow' },
        ],
      },
      {
        text: 'Workflow Editor',
        collapsed: false,
        items: [
          { text: 'Visual Canvas', link: '/workflow-editor/canvas' },
          { text: 'Node Configuration', link: '/workflow-editor/node-configuration' },
          { text: 'Workflow Management', link: '/workflow-editor/workflow-management' },
          { text: 'Productivity & Shortcuts', link: '/workflow-editor/productivity' },
        ],
      },
      {
        text: 'Workflow Node Reference (90)',
        collapsed: false,
        items: [
          { text: 'All 90 Nodes Overview', link: '/nodes/' },
          { text: 'Core & Logic (8)', link: '/nodes/core' },
          { text: 'Browser Automation (8)', link: '/nodes/browser-automation' },
          { text: 'Data Extraction (6)', link: '/nodes/data-extraction' },
          { text: 'Structured Data (9)', link: '/nodes/structured-data' },
          { text: 'Pagination (8)', link: '/nodes/pagination' },
          { text: 'Data Transformation & Export (21)', link: '/nodes/data-transformation' },
          { text: 'File Operations & Events (11)', link: '/nodes/file-operations' },
          { text: 'File Reading & Validation (9)', link: '/nodes/file-reading' },
          { text: 'Advanced File Management (10)', link: '/nodes/file-management' },
        ],
      },
      {
        text: 'Core Guides',
        collapsed: false,
        items: [
          { text: 'Variables & Logic', link: '/variables-and-logic/' },
          { text: 'Advanced Data Extraction', link: '/data-extraction/' },
          { text: 'Data Transformation & CSV/JSON', link: '/data-transformation/' },
          { text: 'File Operations & Limitations', link: '/file-operations/' },
          { text: 'Example Workflow Library', link: '/examples/' },
        ],
      },
      {
        text: 'Debugging & Compatibility',
        collapsed: false,
        items: [
          { text: 'Debugger & Recovery', link: '/debugging/' },
          { text: 'Troubleshooting Reference', link: '/debugging/troubleshooting' },
          { text: 'Chrome & Firefox Compatibility', link: '/browser-compatibility/' },
        ],
      },
      {
        text: 'Developer Resources',
        collapsed: false,
        items: [
          { text: 'Development Setup & Builds', link: '/developer-guide/setup' },
          { text: 'Architecture & Diagrams', link: '/architecture/' },
          { text: 'Adding a New Node', link: '/developer-guide/adding-a-node' },
          { text: 'API & Service Reference', link: '/api-reference/' },
          { text: 'Testing & QA Guide', link: '/developer-guide/testing' },
        ],
      },
      {
        text: 'Project & Support',
        collapsed: false,
        items: [
          { text: 'FAQ', link: '/faq/' },
          { text: 'Contributing', link: '/contributing/' },
          { text: 'Changelog', link: '/changelog/' },
        ],
      },
    ],
    ...(githubRepoUrl
      ? {
          socialLinks: [{ icon: 'github', link: githubRepoUrl }],
        }
      : {}),
    footer: {
      message: 'QuickFlow — Local-First Visual Browser Automation (Chrome MV3 & Firefox WebExtensions).',
      copyright: 'Zero AI required · Zero telemetry · Static GitHub Pages documentation.',
    },
    docFooter: {
      prev: 'Previous Page',
      next: 'Next Page',
    },
  },
});
