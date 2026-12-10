import { describe, expect, it } from 'vitest';
import { createMessageEnvelope } from '../core/browser/messaging/messageClient';
import { validateIncomingMessage } from '../core/browser/messaging/messageValidation';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { ExecutionSnapshotManager } from '../core/execution/ExecutionSnapshotManager';
import { RecoveryManager } from '../core/execution/RecoveryManager';
import { SNAPSHOT_SCHEMA_VERSION, VersionedExecutionSnapshot } from '../core/execution/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import {
  DuplicateDetectionService,
  normalizeUrlForDedupe,
  readSafeFieldPath,
} from '../core/extraction/DuplicateDetectionService';
import {
  ResultCombineError,
  ResultCombinerService,
} from '../core/extraction/ResultCombinerService';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { validateWorkflow } from '../core/workflow/validation';
import { ContentActionError } from '../extension/content/domActions';
import { waitForPageChange } from '../extension/content/PageChangeWaitService';
import {
  performClickNextPage,
  performInfiniteScrollStep,
  performResolveNextPageUrl,
} from '../extension/content/PaginationActionService';
import { detectPagination } from '../extension/content/PaginationDetectionService';

interface MockNodeSpec {
  tagName: string;
  id?: string;
  classes?: string[];
  innerText?: string;
  textContent?: string;
  attributes?: Record<string, string>;
  disabled?: boolean;
  hidden?: boolean;
  children?: MockNodeSpec[];
  onClick?: () => void;
}

function buildMockNode(spec: MockNodeSpec, parent: any = null): any {
  const attrs: Record<string, string> = { ...(spec.attributes || {}) };
  if (spec.id && !attrs.id) attrs.id = spec.id;
  if (spec.classes?.length && !attrs.class) attrs.class = spec.classes.join(' ');

  const node: any = {
    tagName: spec.tagName.toUpperCase(),
    id: spec.id ?? attrs.id ?? '',
    className: attrs.class || '',
    classList: spec.classes ?? (attrs.class ? attrs.class.split(/\s+/).filter(Boolean) : []),
    parentElement: parent,
    disabled: Boolean(spec.disabled),
    hidden: Boolean(spec.hidden),
    isConnected: true,
    scrollTop: 0,
    scrollHeight: 1200,
    children: [] as any[],
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    getAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value;
      if (name === 'class') {
        node.className = value;
        node.classList = value.split(/\s+/).filter(Boolean);
      }
    },
    removeAttribute(name: string) {
      delete attrs[name];
    },
    hasAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name);
    },
    click() {
      spec.onClick?.();
    },
  };

  node.children = (spec.children || []).map((c) => buildMockNode(c, node));

  Object.defineProperty(node, 'innerText', {
    get() {
      if (spec.innerText !== undefined) return spec.innerText;
      if (node.children.length > 0) {
        return node.children.map((c: any) => c.innerText).filter(Boolean).join(' ');
      }
      return spec.textContent ?? '';
    },
    set(val: string) {
      spec.innerText = val;
    },
  });

  Object.defineProperty(node, 'textContent', {
    get() {
      if (spec.textContent !== undefined) return spec.textContent;
      if (node.children.length > 0) {
        return node.children.map((c: any) => c.textContent).join('');
      }
      return spec.innerText ?? '';
    },
    set(val: string) {
      spec.textContent = val;
    },
  });

  const matchSelectorToken = (el: any, token: string): boolean => {
    const trimmed = token.trim();
    if (!trimmed) return false;
    if (trimmed === '*') return true;

    const attrMatch = trimmed.match(
      /^([a-zA-Z0-9_-]*)\[([a-zA-Z0-9_-]+)(?:(\*?=|\^=|\$=)?(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]$/
    );
    if (attrMatch) {
      const [, tagPart, attrName, op, v1, v2, v3] = attrMatch;
      if (tagPart && el.tagName.toLowerCase() !== tagPart.toLowerCase()) return false;
      if (!el.hasAttribute(attrName)) return false;
      const expected = v1 ?? v2 ?? v3;
      if (expected !== undefined) {
        const actual = String(el.getAttribute(attrName) || '');
        if (op === '*=') {
          if (!actual.toLowerCase().includes(expected.toLowerCase())) return false;
        } else if (op === '^=') {
          if (!actual.startsWith(expected)) return false;
        } else if (actual !== expected) {
          return false;
        }
      }
      return true;
    }

    if (trimmed.startsWith('.')) {
      const classes = trimmed.slice(1).split('.');
      return classes.every((cls) => Array.isArray(el.classList) && el.classList.includes(cls));
    }
    if (trimmed.startsWith('#')) {
      return el.id === trimmed.slice(1);
    }
    if (trimmed.includes('.')) {
      const [tagPart, ...clsParts] = trimmed.split('.');
      if (tagPart && el.tagName.toLowerCase() !== tagPart.toLowerCase()) return false;
      return clsParts.every((c) => Array.isArray(el.classList) && el.classList.includes(c));
    }
    return el.tagName.toLowerCase() === trimmed.toLowerCase();
  };

  const matchSelector = (el: any, selector: string): boolean => {
    if (selector.includes('[[invalid')) {
      throw new SyntaxError(`Invalid selector: ${selector}`);
    }
    const cleaned = selector.replace(/\s+i\]/g, ']');
    const alternatives = cleaned
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    return alternatives.some((alt) => {
      const parts = alt.split(/\s+/).filter(Boolean);
      if (parts.length === 1) {
        return matchSelectorToken(el, parts[0]);
      }
      if (!matchSelectorToken(el, parts[parts.length - 1])) return false;
      let ancestor = el.parentElement;
      for (let i = parts.length - 2; i >= 0; i--) {
        while (ancestor && !matchSelectorToken(ancestor, parts[i])) {
          ancestor = ancestor.parentElement;
        }
        if (!ancestor) return false;
        ancestor = ancestor.parentElement;
      }
      return true;
    });
  };

  const collectDescendants = (root: any, out: any[] = []): any[] => {
    for (const child of root.children) {
      out.push(child);
      collectDescendants(child, out);
    }
    return out;
  };

  node.querySelectorAll = (selector: string) => {
    return collectDescendants(node).filter((el) => matchSelector(el, selector));
  };

  node.querySelector = (selector: string) => {
    const matches = node.querySelectorAll(selector);
    return matches.length > 0 ? matches[0] : null;
  };

  return node;
}

function createMockDocument(
  bodyChildren: MockNodeSpec[],
  options: {
    url?: string;
    title?: string;
    headChildren?: MockNodeSpec[];
    scrollHeight?: number;
  } = {}
): any {
  const url = options.url ?? 'https://catalog.example.test/items?page=1';
  let scrollCalls = 0;

  const headNode = buildMockNode({ tagName: 'head', children: options.headChildren || [] });
  const bodyNode = buildMockNode({ tagName: 'body', children: bodyChildren });
  const htmlNode = buildMockNode({ tagName: 'html', children: [] });
  headNode.parentElement = htmlNode;
  bodyNode.parentElement = htmlNode;
  htmlNode.children = [headNode, bodyNode];
  htmlNode.scrollHeight = options.scrollHeight ?? 1500;
  bodyNode.scrollHeight = options.scrollHeight ?? 1500;

  const doc: any = {
    baseURI: url,
    URL: url,
    title: options.title ?? 'Catalog Page 1',
    location: { href: url },
    head: headNode,
    body: bodyNode,
    documentElement: htmlNode,
    defaultView: {
      scrollY: 0,
      scrollTo: (_x: number, y: number) => {
        scrollCalls += 1;
        doc.defaultView.scrollY = y;
      },
      scrollBy: (_x: number, y: number) => {
        scrollCalls += 1;
        doc.defaultView.scrollY += y;
      },
    },
    getScrollCalls: () => scrollCalls,
    querySelector(selector: string) {
      return htmlNode.querySelector(selector);
    },
    querySelectorAll(selector: string) {
      return htmlNode.querySelectorAll(selector);
    },
    evaluate() {
      return { singleNodeValue: null, snapshotLength: 0, snapshotItem: () => null };
    },
  };

  return doc;
}

interface SimulatedPageData {
  url: string;
  title: string;
  items: Array<Record<string, unknown>>;
  table?: {
    headers: string[];
    rows: string[][];
    records: Array<Record<string, string>>;
  };
  nextPageUrl?: string | null;
  nextButtonDisabled?: boolean;
  hasStopSelector?: boolean;
}

function createMultiPageEngineAdapter(
  target: 'chrome' | 'firefox',
  pages: SimulatedPageData[],
  options: { infiniteScrollBatches?: Array<Array<Record<string, unknown>>>; stopAfterScrollBatch?: boolean } = {}
): {
  adapter: IBrowserCompatibilityAdapter;
  dispatchedMessages: Array<{ type: string; payload: unknown }>;
} {
  const dispatchedMessages: Array<{ type: string; payload: unknown }> = [];
  const base = createPreviewAdapter();
  const tabs = new Map<number, NormalizedTab>();
  let nextTabId = target === 'chrome' ? 100 : 200;
  let currentPageIdx = 0;
  let scrollBatchIdx = 0;

  const findPageIndexByUrl = (rawUrl: string): number => {
    const exactIdx = pages.findIndex((p) => p.url === rawUrl);
    if (exactIdx >= 0) return exactIdx;
    const match = rawUrl.match(/page=(\d+)/);
    if (match) {
      const idx = Math.max(0, parseInt(match[1], 10) - 1);
      if (idx < pages.length) return idx;
    }
    return currentPageIdx;
  };

  const activePage = (): SimulatedPageData => pages[currentPageIdx] || pages[0];

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: target === 'chrome' ? 'chrome-mv3' : 'firefox-webext',
    target,
    isExtensionContext: true,
    tabs: {
      ...base.tabs,
      async createTab(opts) {
        const id = ++nextTabId;
        const targetUrl = opts.url || pages[0]?.url || 'https://example.com';
        currentPageIdx = findPageIndexByUrl(targetUrl);
        const page = activePage();
        const tab: NormalizedTab = {
          id,
          windowId: 1,
          index: tabs.size,
          url: targetUrl,
          title: page?.title || 'Tab',
          active: opts.active !== false,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabs.set(id, tab);
        return tab;
      },
      async getActiveTab() {
        const list = Array.from(tabs.values());
        return list[list.length - 1] || null;
      },
      async getTabInfo(tabId: number) {
        const found = tabs.get(tabId);
        if (!found) throw new Error(`Tab ${tabId} not found`);
        const page = activePage();
        return {
          ...found,
          url: page?.url || found.url,
          title: page?.title || found.title,
        };
      },
      async navigateTab(tabId: number, url: string) {
        const found = tabs.get(tabId);
        if (!found) throw new Error(`Tab ${tabId} not found`);
        currentPageIdx = findPageIndexByUrl(url);
        const page = activePage();
        const updated: NormalizedTab = {
          ...found,
          url,
          title: page?.title || found.title,
          status: 'complete',
        };
        tabs.set(tabId, updated);
        return updated;
      },
      async listTabs() {
        return Array.from(tabs.values());
      },
      async sendMessage<TResponse = unknown>(tabId: number, rawMsg: any): Promise<TResponse> {
        const check = validateIncomingMessage(rawMsg);
        if (!check.valid || !check.data) {
          return {
            ok: false,
            error: { code: 'INVALID_MESSAGE', message: check.error || 'Invalid message' },
          } as TResponse;
        }

        const { type, payload } = check.data as { type: string; payload: any };
        dispatchedMessages.push({ type, payload });
        const page = activePage();

        if (type === 'CONTENT_PAGE_METADATA') {
          return {
            ok: true,
            data: { url: page.url, title: page.title },
          } as TResponse;
        }

        if (type === 'EXECUTE_GET_ELEMENT_COUNT') {
          const isStop = Boolean(
            page.hasStopSelector ||
              (options.stopAfterScrollBatch &&
                options.infiniteScrollBatches &&
                scrollBatchIdx >= options.infiniteScrollBatches.length - 1)
          );
          return {
            ok: true,
            data: { count: isStop ? 1 : 0 },
          } as TResponse;
        }

        if (type === 'EXECUTE_GET_ELEMENTS_DATA') {
          return {
            ok: true,
            data: {
              items: page.items.map((item, idx) => ({
                index: idx,
                text: String(item.title || item.id || idx),
              })),
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_EXTRACT_REPEATING_RECORDS') {
          const items = options.infiniteScrollBatches
            ? options.infiniteScrollBatches
                .slice(0, scrollBatchIdx + 1)
                .flat()
            : page.items;
          return {
            ok: true,
            data: {
              action: 'extract_repeating_records',
              selector: payload.containerSelector,
              found: items.length > 0,
              matchCount: items.length,
              count: items.length,
              extractedValue: items,
              warnings: [],
              textPreview: `${items.length} records`,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_EXTRACT_HTML_TABLE') {
          const table = page.table || { headers: [], rows: [], records: [] };
          const outVal =
            payload.outputFormat === 'objects'
              ? table.records
              : {
                  headers: table.headers,
                  rows: table.rows,
                  records: table.records,
                  rowCount: table.rows.length,
                  columnCount: table.headers.length,
                  warnings: [],
                };
          return {
            ok: true,
            data: {
              action: 'extract_html_table',
              selector: payload.selector,
              found: true,
              matchCount: 1,
              count: table.rows.length,
              headers: table.headers,
              extractedValue: outVal,
              warnings: [],
              textPreview: `${table.rows.length} rows`,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_DETECT_PAGINATION') {
          const hasNext = currentPageIdx < pages.length - 1 && !page.nextButtonDisabled;
          return {
            ok: true,
            data: {
              hasPagination: pages.length > 1,
              hasNextPage: hasNext,
              currentPage: currentPageIdx + 1,
              nextPageUrl: page.nextPageUrl ?? (hasNext ? pages[currentPageIdx + 1]?.url : null),
              nextButtonSelector: hasNext ? '.pagination .next a' : null,
              nextButtonText: hasNext ? 'Next' : null,
              paginationType: pages.length > 1 ? 'next_button' : 'none',
              confidence: 'high',
              isNextDisabled: Boolean(page.nextButtonDisabled),
              warnings: [],
              url: page.url,
              totalDetectedPageLinks: pages.length,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_CLICK_NEXT_PAGE') {
          if (page.nextButtonDisabled) {
            return {
              ok: true,
              data: {
                action: 'click_next_page',
                clicked: false,
                reason: 'disabled',
                selector: payload.selector,
                previousUrl: page.url,
                currentUrl: page.url,
                changed: false,
                durationMs: 5,
              },
            } as TResponse;
          }
          if (currentPageIdx >= pages.length - 1) {
            return {
              ok: true,
              data: {
                action: 'click_next_page',
                clicked: false,
                reason: 'missing',
                selector: payload.selector,
                previousUrl: page.url,
                currentUrl: page.url,
                changed: false,
                durationMs: 5,
              },
            } as TResponse;
          }
          const prevUrl = page.url;
          currentPageIdx += 1;
          const nextPage = activePage();
          const tab = tabs.get(tabId);
          if (tab) {
            tabs.set(tabId, { ...tab, url: nextPage.url, title: nextPage.title });
          }
          return {
            ok: true,
            data: {
              action: 'click_next_page',
              clicked: true,
              selector: payload.selector,
              previousUrl: prevUrl,
              currentUrl: nextPage.url,
              changed: true,
              durationMs: 8,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_RESOLVE_NEXT_PAGE_URL') {
          let nextUrl: string | null = null;
          if (payload.sourceMode === 'url_pattern' && payload.urlPattern) {
            const pNum = Number(payload.pageNumber || 1);
            nextUrl = String(payload.urlPattern).replace(/\{\{\s*pageNumber\s*\}\}/gi, String(pNum));
            const targetIdx = findPageIndexByUrl(nextUrl);
            if (pNum > pages.length && targetIdx === currentPageIdx) {
              // Out of simulated pages unless explicitly testing repeated URL
              nextUrl = null;
            }
          } else if (page.nextPageUrl) {
            nextUrl = page.nextPageUrl;
          } else if (currentPageIdx < pages.length - 1 && !page.nextButtonDisabled) {
            nextUrl = pages[currentPageIdx + 1].url;
          }

          if (!nextUrl) {
            return {
              ok: true,
              data: {
                action: 'resolve_next_page_url',
                found: false,
                nextUrl: null,
                currentUrl: page.url,
                repeated: false,
                reason: page.nextButtonDisabled ? 'disabled' : 'missing',
              },
            } as TResponse;
          }

          const visited = new Set<string>(payload.visitedUrls || []);
          const repeated = nextUrl === page.url || visited.has(nextUrl);
          if (repeated && payload.stopOnRepeatedUrl !== false) {
            return {
              ok: true,
              data: {
                action: 'resolve_next_page_url',
                found: false,
                nextUrl,
                currentUrl: page.url,
                repeated: true,
                reason: 'repeated_url',
              },
            } as TResponse;
          }

          return {
            ok: true,
            data: {
              action: 'resolve_next_page_url',
              found: true,
              nextUrl,
              currentUrl: page.url,
              repeated,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_WAIT_FOR_PAGE_CHANGE') {
          return {
            ok: true,
            data: {
              action: 'wait_for_page_change',
              condition: payload.condition || 'dom_content_changed',
              changed: true,
              elapsedMs: 12,
              url: page.url,
              title: page.title,
              details: 'Simulated change ready',
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_INFINITE_SCROLL_STEP') {
          const batches = options.infiniteScrollBatches || [];
          const prevCount = batches.slice(0, scrollBatchIdx + 1).flat().length;
          if (scrollBatchIdx < batches.length - 1) {
            scrollBatchIdx += 1;
            const newCount = batches.slice(0, scrollBatchIdx + 1).flat().length;
            const hitStop = Boolean(
              options.stopAfterScrollBatch && scrollBatchIdx >= batches.length - 1
            );
            return {
              ok: true,
              data: {
                action: 'infinite_scroll_step',
                scrolled: true,
                previousCount: prevCount,
                newCount,
                addedCount: newCount - prevCount,
                previousHeight: 1000 * scrollBatchIdx,
                newHeight: 1000 * (scrollBatchIdx + 1),
                newContentDetected: true,
                stopSelectorMatched: hitStop,
              },
            } as TResponse;
          }
          return {
            ok: true,
            data: {
              action: 'infinite_scroll_step',
              scrolled: true,
              previousCount: prevCount,
              newCount: prevCount,
              addedCount: 0,
              previousHeight: 2000,
              newHeight: 2000,
              newContentDetected: false,
              stopSelectorMatched: Boolean(options.stopAfterScrollBatch),
            },
          } as TResponse;
        }

        return { ok: true, data: { found: true } } as TResponse;
      },
    },
  };

  return { adapter, dispatchedMessages };
}

describe('Phase 13 — Advanced Extraction & Pagination', () => {
  describe('PaginationDetectionService', () => {
    it('detects rel="next" anchors, active currentPage, and resolves relative URLs cleanly', () => {
      const doc = createMockDocument(
        [
          {
            tagName: 'nav',
            attributes: { 'aria-label': 'Pagination' },
            children: [
              { tagName: 'span', attributes: { 'aria-current': 'page' }, innerText: '2' },
              {
                tagName: 'a',
                attributes: { rel: 'next', href: '/items?page=3' },
                innerText: 'Next',
              },
            ],
          },
        ],
        { url: 'https://catalog.example.test/items?page=2' }
      );

      const detected = detectPagination(doc);
      expect(detected.hasPagination).toBe(true);
      expect(detected.hasNextPage).toBe(true);
      expect(detected.paginationType).toBe('url_rel_next');
      expect(detected.currentPage).toBe(2);
      expect(detected.nextPageUrl).toBe('https://catalog.example.test/items?page=3');
      expect(detected.nextButtonSelector).toBe('a[rel="next"]');
      expect(detected.isNextDisabled).toBe(false);
    });

    it('detects disabled next buttons cleanly without clicking', () => {
      const doc = createMockDocument([
        {
          tagName: 'div',
          classes: ['pagination'],
          children: [
            { tagName: 'span', classes: ['active'], innerText: '5' },
            {
              tagName: 'button',
              classes: ['next', 'disabled'],
              attributes: { 'aria-disabled': 'true' },
              disabled: true,
              innerText: 'Next',
            },
          ],
        },
      ]);

      const detected = detectPagination(doc);
      expect(detected.hasPagination).toBe(true);
      expect(detected.hasNextPage).toBe(false);
      expect(detected.isNextDisabled).toBe(true);
      expect(detected.currentPage).toBe(5);
      expect(detected.paginationType).toBe('next_button');
    });

    it('detects numbered page links and load more buttons, and reports none cleanly when absent', () => {
      const numberedDoc = createMockDocument(
        [
          {
            tagName: 'div',
            classes: ['pagination'],
            children: [
              { tagName: 'a', attributes: { href: '/p/1', 'aria-current': 'page' }, innerText: '1' },
              { tagName: 'a', classes: ['page-link'], attributes: { href: '/p/2' }, innerText: '2' },
              { tagName: 'a', classes: ['page-link'], attributes: { href: '/p/3' }, innerText: '3' },
            ],
          },
        ],
        { url: 'https://catalog.example.test/p/1' }
      );
      const numRes = detectPagination(numberedDoc);
      expect(numRes.paginationType).toBe('numbered_links');
      expect(numRes.currentPage).toBe(1);
      expect(numRes.hasNextPage).toBe(true);
      expect(numRes.nextPageUrl).toBe('https://catalog.example.test/p/2');

      const loadMoreDoc = createMockDocument([
        { tagName: 'button', id: 'load-more-btn', innerText: 'Load More Results' },
      ]);
      const lmRes = detectPagination(loadMoreDoc);
      expect(lmRes.paginationType).toBe('load_more');
      expect(lmRes.hasNextPage).toBe(true);
      expect(lmRes.nextButtonSelector).toBe('#load-more-btn');

      const emptyDoc = createMockDocument([{ tagName: 'div', innerText: 'Single page content' }]);
      const emptyRes = detectPagination(emptyDoc);
      expect(emptyRes.hasPagination).toBe(false);
      expect(emptyRes.paginationType).toBe('none');
    });
  });

  describe('PaginationActionService (clickNextPage, resolveNextPageUrl, infiniteScrollStep)', () => {
    it('clicks enabled next button, awaits DOM update, and handles missing/disabled boundaries cleanly', async () => {
      let clickCount = 0;
      const doc = createMockDocument([
        { tagName: 'div', id: 'list', children: [{ tagName: 'span', innerText: 'Item Page 1' }] },
        {
          tagName: 'button',
          id: 'next-btn',
          innerText: 'Next Page',
          onClick: () => {
            clickCount += 1;
            const listEl = doc.querySelector('#list');
            listEl.children = [buildMockNode({ tagName: 'span', innerText: 'Item Page 2 Loaded' }, listEl)];
          },
        },
      ]);

      const clickRes = await performClickNextPage(doc, {
        selector: '#next-btn',
        waitBeforeClickMs: 0,
        waitForChange: true,
        waitCondition: 'dom_content_changed',
        timeoutMs: 1000,
      });

      expect(clickCount).toBe(1);
      expect(clickRes.clicked).toBe(true);
      expect(clickRes.changed).toBe(true);

      const missingSkip = await performClickNextPage(doc, {
        selector: '#does-not-exist',
        failIfMissing: false,
      });
      expect(missingSkip.clicked).toBe(false);
      expect(missingSkip.reason).toBe('missing');

      await expect(
        performClickNextPage(doc, { selector: '#does-not-exist', failIfMissing: true })
      ).rejects.toMatchObject({ code: 'NEXT_BUTTON_NOT_FOUND' });

      const disabledDoc = createMockDocument([
        { tagName: 'button', id: 'next-btn', disabled: true, innerText: 'Next' },
      ]);
      const disabledSkip = await performClickNextPage(disabledDoc, {
        selector: '#next-btn',
        failIfDisabled: false,
      });
      expect(disabledSkip.clicked).toBe(false);
      expect(disabledSkip.reason).toBe('disabled');

      await expect(
        performClickNextPage(disabledDoc, { selector: '#next-btn', failIfDisabled: true })
      ).rejects.toMatchObject({ code: 'NEXT_BUTTON_DISABLED' });
    });

    it('resolves next URLs via auto_detect, selector_href, url_pattern and rejects repeated or unsafe URLs', () => {
      const doc = createMockDocument(
        [
          { tagName: 'a', classes: ['next-link'], attributes: { href: '/products?page=2' }, innerText: 'Next' },
          { tagName: 'a', classes: ['bad-js'], attributes: { href: 'javascript:alert(1)' }, innerText: 'Bad' },
        ],
        { url: 'https://shop.example.test/products?page=1' }
      );

      const selRes = performResolveNextPageUrl(doc, {
        sourceMode: 'selector_href',
        selector: '.next-link',
      });
      expect(selRes.found).toBe(true);
      expect(selRes.nextUrl).toBe('https://shop.example.test/products?page=2');

      const patRes = performResolveNextPageUrl(doc, {
        sourceMode: 'url_pattern',
        urlPattern: 'https://shop.example.test/products?page={{pageNumber}}',
        pageNumber: 3,
      });
      expect(patRes.found).toBe(true);
      expect(patRes.nextUrl).toBe('https://shop.example.test/products?page=3');

      const repeatRes = performResolveNextPageUrl(doc, {
        sourceMode: 'selector_href',
        selector: '.next-link',
        visitedUrls: ['https://shop.example.test/products?page=2'],
        stopOnRepeatedUrl: true,
      });
      expect(repeatRes.found).toBe(false);
      expect(repeatRes.repeated).toBe(true);
      expect(repeatRes.reason).toBe('repeated_url');

      expect(() =>
        performResolveNextPageUrl(doc, {
          sourceMode: 'selector_href',
          selector: '.bad-js',
        })
      ).toThrowError(ContentActionError);

      expect(() =>
        performResolveNextPageUrl(doc, {
          sourceMode: 'url_pattern',
          urlPattern: 'data:text/html,<script>alert(1)</script>',
          pageNumber: 2,
        })
      ).toThrowError(ContentActionError);
    });

    it('performs infinite scroll bottom/container steps, counts added items, and stops on stopSelector', async () => {
      const doc = createMockDocument(
        [
          {
            tagName: 'div',
            id: 'feed',
            children: [{ tagName: 'div', classes: ['card'], innerText: 'Card 1' }],
          },
        ],
        { scrollHeight: 1500 }
      );
      const feed = doc.querySelector('#feed');
      doc.defaultView.scrollTo = (_x: number, y: number) => {
        doc.defaultView.scrollY = y;
        feed.children.push(buildMockNode({ tagName: 'div', classes: ['card'], innerText: 'Card 2' }, feed));
        doc.documentElement.scrollHeight = 2600;
      };

      const step1 = await performInfiniteScrollStep(doc, {
        scrollMode: 'bottom',
        itemsSelector: '.card',
        waitAfterScrollMs: 10,
      });
      expect(step1.scrolled).toBe(true);
      expect(step1.previousCount).toBe(1);
      expect(step1.newCount).toBe(2);
      expect(step1.addedCount).toBe(1);
      expect(step1.newHeight).toBe(2600);
      expect(step1.newContentDetected).toBe(true);

      feed.children.push(buildMockNode({ tagName: 'div', classes: ['end-banner'], innerText: 'No more items' }, feed));
      const stopRes = await performInfiniteScrollStep(doc, {
        scrollMode: 'container',
        scrollContainerSelector: '#feed',
        itemsSelector: '.card',
        stopSelector: '.end-banner',
        waitAfterScrollMs: 10,
      });
      expect(stopRes.scrolled).toBe(false);
      expect(stopRes.stopSelectorMatched).toBe(true);
    });
  });

  describe('PageChangeWaitService', () => {
    it('detects url_changed, title_changed, element_appeared, element_disappeared, element_text_changed, and selector_available', async () => {
      const doc = createMockDocument(
        [
          { tagName: 'div', id: 'status', innerText: 'Page 1' },
          { tagName: 'div', id: 'spinner', innerText: 'Loading...' },
        ],
        { url: 'https://example.test/page/1', title: 'Page 1' }
      );

      setTimeout(() => {
        doc.location.href = 'https://example.test/page/2';
      }, 30);
      const urlRes = await waitForPageChange(doc, {
        condition: 'url_changed',
        timeoutMs: 1000,
        pollIntervalMs: 25,
      });
      expect(urlRes.changed).toBe(true);
      expect(urlRes.url).toBe('https://example.test/page/2');

      setTimeout(() => {
        doc.title = 'Page 2';
      }, 30);
      const titleRes = await waitForPageChange(doc, {
        condition: 'title_changed',
        timeoutMs: 1000,
        pollIntervalMs: 25,
      });
      expect(titleRes.changed).toBe(true);
      expect(titleRes.title).toBe('Page 2');

      setTimeout(() => {
        doc.body.children.push(
          buildMockNode({ tagName: 'button', id: 'ready-next', innerText: 'Next' }, doc.body)
        );
      }, 30);
      const appearedRes = await waitForPageChange(doc, {
        condition: 'selector_available',
        selector: '#ready-next',
        timeoutMs: 1000,
        pollIntervalMs: 25,
      });
      expect(appearedRes.changed).toBe(true);

      setTimeout(() => {
        doc.body.children = doc.body.children.filter((c: any) => c.id !== 'spinner');
      }, 30);
      const disappearedRes = await waitForPageChange(doc, {
        condition: 'element_disappeared',
        selector: '#spinner',
        timeoutMs: 1000,
        pollIntervalMs: 25,
      });
      expect(disappearedRes.changed).toBe(true);

      setTimeout(() => {
        const statusEl = doc.querySelector('#status');
        statusEl.innerText = 'Page 2';
      }, 30);
      const textRes = await waitForPageChange(doc, {
        condition: 'element_text_changed',
        selector: '#status',
        timeoutMs: 1000,
        pollIntervalMs: 25,
      });
      expect(textRes.changed).toBe(true);
    });

    it('rejects on timeout with PAGE_CHANGE_TIMEOUT and honors AbortSignal', async () => {
      const doc = createMockDocument([{ tagName: 'div', id: 'steady', innerText: 'Same' }]);

      await expect(
        waitForPageChange(doc, {
          condition: 'element_appeared',
          selector: '.never-appears',
          timeoutMs: 120,
          pollIntervalMs: 25,
        })
      ).rejects.toMatchObject({ code: 'PAGE_CHANGE_TIMEOUT' });

      const controller = new AbortController();
      const pending = waitForPageChange(
        doc,
        {
          condition: 'dom_content_changed',
          timeoutMs: 2000,
          pollIntervalMs: 25,
        },
        controller.signal
      );
      setTimeout(() => controller.abort(), 30);
      await expect(pending).rejects.toMatchObject({ code: 'EXECUTION_CANCELLED' });
    });
  });

  describe('DuplicateDetectionService', () => {
    it('supports all 5 strategies and all 3 conflict resolution policies without mutating inputs', () => {
      const sample = [
        { id: '1', title: 'Mouse', url: 'https://shop.test/p?b=2&a=1#top' },
        { id: '1', title: 'Mouse Pro', url: 'https://shop.test/p/?a=1&b=2', extra: 'In stock' },
        { id: '2', title: 'Keyboard', url: 'https://shop.test/k' },
        { id: '2', title: 'Keyboard', url: 'https://shop.test/k' },
      ];
      const snapshotBefore = JSON.stringify(sample);

      expect(normalizeUrlForDedupe('https://shop.test:443/p/?b=2&a=1#frag')).toBe(
        'https://shop.test/p?a=1&b=2'
      );
      expect(readSafeFieldPath({ meta: { id: '42' } }, 'meta.id')).toBe('42');
      expect(readSafeFieldPath({ meta: { id: '42' } }, '__proto__.polluted')).toBeUndefined();

      const byExact = DuplicateDetectionService.deduplicate(sample, { strategy: 'exact' });
      expect(byExact.uniqueRecords).toHaveLength(3);
      expect(byExact.stats.duplicateCount).toBe(1);

      const byIdMostComplete = DuplicateDetectionService.deduplicate(sample, {
        strategy: 'unique_id',
        idField: 'id',
        conflictResolution: 'most_complete',
      });
      expect(byIdMostComplete.uniqueRecords).toHaveLength(2);
      expect((byIdMostComplete.uniqueRecords[0] as any).extra).toBe('In stock');

      const byUrlKeepLast = DuplicateDetectionService.deduplicate(sample, {
        strategy: 'url',
        urlField: 'url',
        normalizeUrls: true,
        conflictResolution: 'keep_last',
      });
      expect(byUrlKeepLast.uniqueRecords).toHaveLength(2);
      expect((byUrlKeepLast.uniqueRecords[0] as any).title).toBe('Mouse Pro');

      const byFields = DuplicateDetectionService.deduplicate(sample, {
        strategy: 'selected_fields',
        keyFields: ['id', 'title'],
        conflictResolution: 'keep_first',
      });
      expect(byFields.uniqueRecords).toHaveLength(3);

      const byComposite = DuplicateDetectionService.deduplicate(sample, {
        strategy: 'composite_key',
        keyFields: 'id, url',
        conflictResolution: 'keep_first',
      });
      expect(byComposite.uniqueRecords).toHaveLength(2);

      // Verify original array untouched
      expect(JSON.stringify(sample)).toBe(snapshotBefore);
    });
  });

  describe('ResultCombinerService', () => {
    it('combines append_arrays, merge_arrays, flatten_grouped_pages, and merge_objects_by_key cleanly', () => {
      const appended = ResultCombinerService.combine(
        [
          [{ sku: 'A' }],
          [{ sku: 'A' }, { sku: 'B' }],
        ],
        { combineMode: 'append_arrays' }
      );
      expect(appended.combined).toHaveLength(3);

      const mergedUnique = ResultCombinerService.combine(
        [
          [{ sku: 'A' }],
          [{ sku: 'A' }, { sku: 'B' }],
        ],
        { combineMode: 'merge_arrays' }
      );
      expect(mergedUnique.combined).toHaveLength(2);
      expect(mergedUnique.stats.duplicatesRemoved).toBe(1);

      const flattened = ResultCombinerService.combine(
        [
          [
            {
              pageNumber: 1,
              sourceUrl: 'https://shop.test?page=1',
              records: [{ title: 'Alpha' }],
            },
            {
              pageNumber: 2,
              sourceUrl: 'https://shop.test?page=2',
              records: [{ title: 'Beta' }],
            },
          ],
        ],
        {
          combineMode: 'flatten_grouped_pages',
          preservePageMetadata: true,
        }
      );
      expect(flattened.combined).toEqual([
        { title: 'Alpha', pageNumber: 1, sourceUrl: 'https://shop.test?page=1' },
        { title: 'Beta', pageNumber: 2, sourceUrl: 'https://shop.test?page=2' },
      ]);

      const mergedByKey = ResultCombinerService.combine(
        [
          [{ sku: 'X1', title: 'Mouse' }],
          [{ sku: 'X1', price: '$25' }],
        ],
        {
          combineMode: 'merge_objects_by_key',
          mergeKey: 'sku',
        }
      );
      expect(mergedByKey.combined).toEqual([{ sku: 'X1', title: 'Mouse', price: '$25' }]);

      expect(() =>
        ResultCombinerService.combine(['not-an-array'], { combineMode: 'append_arrays' })
      ).toThrowError(ResultCombineError);
    });
  });

  describe('WorkflowEngine — extract_across_pages, pagination_loop & MV3 Recovery', () => {
    const samplePages: SimulatedPageData[] = [
      {
        url: 'https://example.com/catalog?page=1',
        title: 'Catalog 1',
        items: [
          { title: 'Mouse Pro', price: '$49', url: 'https://example.com/p/1' },
          { title: 'Keyboard Mini', price: '$79', url: 'https://example.com/p/2' },
        ],
        table: {
          headers: ['SKU', 'Item'],
          rows: [['S1', 'Mouse']],
          records: [{ SKU: 'S1', Item: 'Mouse' }],
        },
        nextPageUrl: 'https://example.com/catalog?page=2',
      },
      {
        url: 'https://example.com/catalog?page=2',
        title: 'Catalog 2',
        items: [
          { title: 'Keyboard Mini', price: '$79', url: 'https://example.com/p/2/#top' },
          { title: 'Dock Station', price: '$129', url: 'https://example.com/p/3' },
        ],
        table: {
          headers: ['SKU', 'Item'],
          rows: [['S2', 'Dock']],
          records: [{ SKU: 'S2', Item: 'Dock' }],
        },
        nextPageUrl: 'https://example.com/catalog?page=3',
      },
      {
        url: 'https://example.com/catalog?page=3',
        title: 'Catalog 3',
        items: [{ title: 'Webcam 4K', price: '$99', url: 'https://example.com/p/4' }],
        table: {
          headers: ['SKU', 'Item'],
          rows: [['S3', 'Webcam']],
          records: [{ SKU: 'S3', Item: 'Webcam' }],
        },
        nextButtonDisabled: true,
        nextPageUrl: null,
      },
    ];

    it('executes pagination_loop with break early exit and tracks paginationState accurately', async () => {
      const wf: Workflow = {
        id: 'wf_pag_loop_break',
        name: 'Pagination Loop Break Test',
        description: 'Verify pagination_loop early exit via break',
        schemaVersion: SCHEMA_VERSION,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        metadata: {
          schemaVersion: SCHEMA_VERSION,
          targetBrowser: 'universal',
          author: 'Test',
          tags: ['pagination', 'test'],
        },
        nodes: [
          {
            id: 't1',
            type: 'quickflowNode',
            position: { x: 0, y: 0 },
            data: { label: 'Trigger', description: '', nodeType: 'trigger', category: 'flow', config: { triggerType: 'manual' } },
          },
          {
            id: 'tab1',
            type: 'quickflowNode',
            position: { x: 200, y: 0 },
            data: {
              label: 'New Tab',
              description: '',
              nodeType: 'new_tab',
              category: 'browser',
              config: { url: 'https://example.com/catalog?page=1', active: true },
            },
          },
          {
            id: 'ploop',
            type: 'quickflowNode',
            position: { x: 400, y: 0 },
            data: {
              label: 'Paginate',
              description: '',
              nodeType: 'pagination_loop',
              category: 'pagination',
              config: {
                paginationMethod: 'next_button',
                nextButtonSelector: '.pagination .next a',
                maxPages: 5,
                delayBetweenPagesMs: 0,
                waitForChangeCondition: 'none',
                pageVariableName: 'currentPage',
                indexVariableName: 'index',
              },
            },
          },
          {
            id: 'cond1',
            type: 'quickflowNode',
            position: { x: 650, y: 0 },
            data: {
              label: 'Stop on page 2',
              description: '',
              nodeType: 'condition',
              category: 'logic',
              config: {
                conditionMode: 'simple',
                variableName: 'currentPage',
                operator: 'equals',
                compareValue: '2',
                operandType: 'number',
                rightValueType: 'number',
              },
            },
          },
          {
            id: 'brk',
            type: 'quickflowNode',
            position: { x: 900, y: -50 },
            data: { label: 'Break', description: '', nodeType: 'break', category: 'logic', config: {} },
          },
          {
            id: 'noop',
            type: 'quickflowNode',
            position: { x: 900, y: 60 },
            data: {
              label: 'Mark Page',
              description: '',
              nodeType: 'set_variable',
              category: 'logic',
              config: { variableName: 'lastVisitedPage', variableType: 'number', valueSource: 'variable', value: 'currentPage' },
            },
          },
          {
            id: 'end1',
            type: 'quickflowNode',
            position: { x: 650, y: 200 },
            data: { label: 'End', description: '', nodeType: 'end', category: 'flow', config: { status: 'success', completionMessage: 'Done' } },
          },
        ],
        edges: [
          { id: 'e1', source: 't1', target: 'tab1' },
          { id: 'e2', source: 'tab1', target: 'ploop' },
          { id: 'e3', source: 'ploop', target: 'cond1', sourceHandle: 'body', data: { edgeType: 'loop_body' } },
          { id: 'e4', source: 'cond1', target: 'brk', sourceHandle: 'true', data: { edgeType: 'condition_true' } },
          { id: 'e5', source: 'cond1', target: 'noop', sourceHandle: 'false', data: { edgeType: 'condition_false' } },
          { id: 'e6', source: 'ploop', target: 'end1', sourceHandle: 'complete', data: { edgeType: 'loop_complete' } },
        ],
      };

      const validation = validateWorkflow(wf);
      expect(validation.isValid).toBe(true);

      const { adapter } = createMultiPageEngineAdapter('chrome', samplePages);
      const engine = new WorkflowEngine(adapter);
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('completed');
      expect(snap.variables?.lastVisitedPage).toBe(1);
      expect(snap.variables?.currentPage).toBe(2);
    });

    it('rejects recovery during ambiguous navigating_next checkpoint and permits resume on page_completed', async () => {
      const wf = TEMPLATE_WORKFLOWS.find((t) => t.id === 'tmpl_phase13_product_listing_pagination')!;
      const { adapter } = createMultiPageEngineAdapter('firefox', samplePages);
      const snapshots = new ExecutionSnapshotManager(adapter.storage.local);
      const recovery = new RecoveryManager({
        adapter,
        snapshotManager: snapshots,
        getWorkflowById: async (id) => (id === wf.id ? wf : null),
      });

      const baseSnap: VersionedExecutionSnapshot = {
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        snapshotId: 'snap_test_nav',
        executionId: 'exec_nav_1',
        workflowId: wf.id,
        workflowName: wf.name,
        workflowUpdatedAt: wf.updatedAt,
        nodeCount: wf.nodes.length,
        savedAt: Date.now(),
        status: 'running',
        currentNodeId: 'plp-extract',
        nextNodeId: 'plp-extract',
        lastCompletedNodeId: 'plp-open',
        completedNodeIds: ['plp-trigger', 'plp-open'],
        currentTabId: null,
        createdTabIds: [],
        startedAt: Date.now() - 2000,
        currentStepIndex: 2,
        totalExecutableNodes: wf.nodes.length,
        variables: {},
        variableEntries: {},
        loopStack: [],
        branchDecisions: {},
        executedEdgeIds: [],
        skippedEdgeIds: [],
        nodeStates: {},
        nodeRecords: {},
        paginationState: {
          currentPage: 2,
          processedPages: 1,
          extractedRecords: 2,
          navigationAttempts: 1,
          visitedUrls: ['https://example.com/catalog?page=1'],
          completedPages: [1],
          lastCheckpointPhase: 'navigating_next',
          lastCompletedPageUrl: 'https://example.com/catalog?page=1',
          stopReason: 'active',
          isRunning: true,
          method: 'next_button',
        },
        pendingAmbiguousAction: false,
      };

      const unsafe = await recovery.evaluateSnapshotSafety(baseSnap);
      expect(unsafe.canResumeSafely).toBe(false);
      expect(unsafe.hasAmbiguousAction).toBe(true);
      expect(unsafe.recommendedAction).toBe('restart');
      expect(unsafe.reason).toContain('AMBIGUOUS_RECOVERY_STATE');

      const safe = await recovery.evaluateSnapshotSafety({
        ...baseSnap,
        paginationState: {
          ...baseSnap.paginationState!,
          lastCheckpointPhase: 'page_completed',
        },
      });
      expect(safe.canResumeSafely).toBe(true);
      expect(safe.hasAmbiguousAction).toBe(false);
      expect(safe.recommendedAction).toBe('resume');
    });

    it('validates Phase 13 message envelopes cleanly', () => {
      const validTypes = [
        createMessageEnvelope('EXECUTE_DETECT_PAGINATION', { nextSelectorHint: '.next' }),
        createMessageEnvelope('PREVIEW_PAGINATION_DETECTION', { nextSelectorHint: '.next' }),
        createMessageEnvelope('EXECUTE_CLICK_NEXT_PAGE', { selector: '.next' }),
        createMessageEnvelope('EXECUTE_RESOLVE_NEXT_PAGE_URL', {
          sourceMode: 'url_pattern',
          urlPattern: 'https://example.com?page={{pageNumber}}',
          pageNumber: 2,
        }),
        createMessageEnvelope('EXECUTE_WAIT_FOR_PAGE_CHANGE', {
          condition: 'element_appeared',
          selector: '.results',
        }),
        createMessageEnvelope('EXECUTE_INFINITE_SCROLL_STEP', {
          scrollMode: 'bottom',
          itemsSelector: '.item',
        }),
      ];

      for (const env of validTypes) {
        const res = validateIncomingMessage(env);
        expect(res.valid).toBe(true);
      }

      const invalidClick = validateIncomingMessage(
        createMessageEnvelope('EXECUTE_CLICK_NEXT_PAGE', { selector: '   ' })
      );
      expect(invalidClick.valid).toBe(false);
    });

    it.each(['chrome', 'firefox'] as const)(
      'validates and executes all 4 Phase 13 sample workflows under %s adapter',
      async (browserTarget) => {
        const phase13Ids = [
          'tmpl_phase13_product_listing_pagination',
          'tmpl_phase13_multipage_table_extraction',
          'tmpl_phase13_url_based_pagination',
          'tmpl_phase13_infinite_scroll_extraction',
        ] as const;

        for (const id of phase13Ids) {
          const rawWf = TEMPLATE_WORKFLOWS.find((t) => t.id === id);
          expect(rawWf).toBeDefined();

          // Clone with zero delays for fast unit test execution while validating the real template
          const wf: Workflow = structuredClone(rawWf!);
          for (const node of wf.nodes) {
            if (node.data?.config) {
              if ('delayBetweenPagesMs' in node.data.config) {
                (node.data.config as any).delayBetweenPagesMs = 0;
              }
            }
          }

          const validation = validateWorkflow(wf);
          expect(validation.isValid).toBe(true);
          expect(validation.errors).toHaveLength(0);

          const infiniteBatches =
            id === 'tmpl_phase13_infinite_scroll_extraction'
              ? [
                  [{ id: '1', title: 'Post 1', url: 'https://example.com/f/1' }],
                  [{ id: '2', title: 'Post 2', url: 'https://example.com/f/2' }],
                  [
                    { id: '2', title: 'Post 2', url: 'https://example.com/f/2' },
                    { id: '3', title: 'Post 3', url: 'https://example.com/f/3' },
                  ],
                ]
              : undefined;

          const { adapter } = createMultiPageEngineAdapter(browserTarget, samplePages, {
            infiniteScrollBatches: infiniteBatches,
            stopAfterScrollBatch: id === 'tmpl_phase13_infinite_scroll_extraction',
          });

          const engine = new WorkflowEngine(adapter);
          const snap = await engine.executeToCompletion(wf);
          expect({ id, status: snap.status, error: snap.error }).toEqual({
            id,
            status: 'completed',
            error: null,
          });

          if (id === 'tmpl_phase13_product_listing_pagination') {
            expect(Array.isArray(snap.variables?.uniqueProducts)).toBe(true);
            expect(snap.variables?.uniqueProducts).toHaveLength(4);
            expect((snap.variables?.paginationState as any).processedPages).toBe(3);
          } else if (id === 'tmpl_phase13_multipage_table_extraction') {
            expect(Array.isArray(snap.variables?.combinedTableRows)).toBe(true);
            expect(snap.variables?.combinedTableRows).toHaveLength(3);
            expect((snap.variables?.combinedTableRows as any[])[0]).toMatchObject({
              SKU: 'S1',
              pageNumber: 1,
            });
          } else if (id === 'tmpl_phase13_url_based_pagination') {
            expect(Array.isArray(snap.variables?.collectedItems)).toBe(true);
            expect((snap.variables?.collectedItems as any[]).length).toBeGreaterThanOrEqual(4);
            expect((snap.variables?.paginationState as any).processedPages).toBe(3);
          } else if (id === 'tmpl_phase13_infinite_scroll_extraction') {
            expect(Array.isArray(snap.variables?.scrollItems)).toBe(true);
            expect(snap.variables?.scrollItems).toHaveLength(3);
            expect((snap.variables?.paginationState as any).stopReason).toBe(
              'stop_selector_matched'
            );
          }
        }
      }
    );
  });
});
