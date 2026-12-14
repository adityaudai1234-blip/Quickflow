<script setup lang="ts">
import { computed } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';

const route = useRoute();
const { site } = useData();

const SECTION_LABELS: Record<string, string> = {
  'getting-started': 'Getting Started',
  'workflow-editor': 'Workflow Editor',
  nodes: 'Node Reference',
  'variables-and-logic': 'Variables & Logic',
  'data-extraction': 'Data Extraction',
  'data-transformation': 'Data Transformation',
  'file-operations': 'File Operations',
  examples: 'Example Workflows',
  debugging: 'Debugging & Troubleshooting',
  'browser-compatibility': 'Browser Compatibility',
  'developer-guide': 'Developer Guide',
  architecture: 'Architecture',
  'api-reference': 'API Reference',
  faq: 'FAQ',
  contributing: 'Contributing',
  changelog: 'Changelog',
};

const crumbs = computed(() => {
  const basePrefix = site.value.base || '/';
  const normalizedPath =
    basePrefix !== '/' && route.path.startsWith(basePrefix)
      ? '/' + route.path.slice(basePrefix.length)
      : route.path;

  const raw = normalizedPath
    .replace(/\.html$/, '')
    .replace(/\/index$/, '/')
    .split('/')
    .filter(Boolean);

  return raw.map((segment, index) => {
    const label =
      SECTION_LABELS[segment] ||
      segment
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    const targetPath =
      '/' + raw.slice(0, index + 1).join('/') + (index === 0 && raw.length > 1 ? '/' : '.html');
    return {
      label,
      href: withBase(targetPath),
      isLast: index === raw.length - 1,
    };
  });
});
</script>

<template>
  <nav v-if="crumbs.length > 0" class="qf-breadcrumbs" aria-label="Breadcrumb">
    <a :href="withBase('/')" class="qf-crumb-link">Docs</a>
    <template v-for="item in crumbs" :key="item.href">
      <span class="qf-crumb-sep" aria-hidden="true">/</span>
      <span v-if="item.isLast" class="qf-crumb-current">{{ item.label }}</span>
      <a v-else :href="item.href" class="qf-crumb-link">{{ item.label }}</a>
    </template>
  </nav>
</template>
