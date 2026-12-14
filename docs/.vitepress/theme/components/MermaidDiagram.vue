<script setup lang="ts">
import { onMounted, ref, watch, nextTick } from 'vue';
import { useData } from 'vitepress';

const props = defineProps<{
  code: string;
}>();

const { isDark } = useData();
const container = ref<HTMLElement | null>(null);
const svgOutput = ref('');
const renderError = ref('');

let renderCounter = 0;

async function renderDiagram() {
  if (typeof window === 'undefined') return;
  try {
    const mermaidMod = await import('mermaid');
    const mermaid = mermaidMod.default;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: isDark.value ? 'dark' : 'default',
      themeVariables: isDark.value
        ? {
            primaryColor: '#312e81',
            primaryTextColor: '#e0e7ff',
            primaryBorderColor: '#6366f1',
            lineColor: '#38bdf8',
            secondaryColor: '#0f172a',
            tertiaryColor: '#1e293b',
          }
        : {
            primaryColor: '#eef2ff',
            primaryTextColor: '#1e1b4b',
            primaryBorderColor: '#4f46e5',
            lineColor: '#0284c7',
            secondaryColor: '#f8fafc',
            tertiaryColor: '#f1f5f9',
          },
      flowchart: { curve: 'basis', htmlLabels: true },
    });

    renderCounter += 1;
    const id = `qf-mermaid-${Date.now()}-${renderCounter}`;
    const decoded = decodeURIComponent(props.code);
    const { svg } = await mermaid.render(id, decoded);
    svgOutput.value = svg;
    renderError.value = '';
  } catch (err) {
    renderError.value = err instanceof Error ? err.message : 'Unable to render diagram.';
  }
}

onMounted(async () => {
  await nextTick();
  await renderDiagram();
});

watch(isDark, () => {
  void renderDiagram();
});
</script>

<template>
  <div class="qf-mermaid-wrapper" role="region" aria-label="Architecture diagram">
    <div v-if="renderError" class="qf-mermaid-fallback">
      <p class="qf-mermaid-error">Diagram fallback: {{ renderError }}</p>
      <pre><code>{{ decodeURIComponent(code) }}</code></pre>
    </div>
    <div v-else ref="container" class="qf-mermaid-svg" v-html="svgOutput" />
  </div>
</template>
