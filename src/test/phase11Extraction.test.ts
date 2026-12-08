import { afterEach, describe, expect, it } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { validateIncomingMessage } from '../core/browser/messaging/messageValidation';
import { createMessageEnvelope } from '../core/browser/messaging/messageClient';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { VariableManager, isValidVariableName } from '../core/execution/variables';
import { validateWorkflow } from '../core/workflow/validation';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { ContentActionError } from '../extension/content/domActions';
import { DOMExtractionService } from '../extension/content/DOMExtractionService';

interface MockElSpec {
  tagName: string;
  id?: string;
  classes?: string[];
  innerText?: string;
  textContent?: string;
  type?: string;
  attributes?: Record<string, string>;
}

function createMockElement(spec: MockElSpec): HTMLElement {
  const attrs = spec.attributes || {};
  const attrList = Object.entries(attrs).map(([name, value]) => ({ name, value }));

  const el: any = {
    tagName: spec.tagName.toUpperCase(),
    id: spec.id ?? '',
    type: spec.type ?? '',
    classList: spec.classes ?? [],
    innerText: spec.innerText,
    textContent: spec.textContent ?? spec.innerText ?? '',
    attributes: attrList,
    getAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
  };
  return el as HTMLElement;
}

function createMockDocument(
  elementsBySelector: Record<string, HTMLElement[]>,
  baseURI = 'https://shop.example.test/catalog/item-1'
): Document {
  const doc: any = {
    baseURI,
    location: { href: baseURI },
    documentElement: { tagName: 'HTML' },
    querySelector(selector: string) {
      if (selector.includes('[[invalid')) {
        throw new SyntaxError(`Failed to execute 'querySelector': '${selector}' is not a valid selector.`);
      }
      const list = elementsBySelector[selector];
      return list && list.length > 0 ? list[0] : null;
    },
    querySelectorAll(selector: string) {
      if (selector.includes('[[invalid')) {
        throw new SyntaxError(
          `Failed to execute 'querySelectorAll': '${selector}' is not a valid selector.`
        );
      }
      return elementsBySelector[selector] || [];
    },
    evaluate() {
      return {
        singleNodeValue: null,
        snapshotLength: 0,
        snapshotItem: () => null,
      };
    },
  };
  return doc as Document;
}

describe('Phase 11 — Advanced Data Extraction Foundation', () => {
  const originalMutationObserver = globalThis.MutationObserver;

  afterEach(() => {
    globalThis.MutationObserver = originalMutationObserver;
  });

  describe('DOMExtractionService unit coverage', () => {
    it('extracts and normalizes whitespace in innerText and textContent modes', async () => {
      const doc = createMockDocument({
        'h1.title': [
          createMockElement({
            tagName: 'h1',
            innerText: '   Wireless   Noise-Canceling\n\t  Headphones   ',
            textContent: '  Raw   DOM   Text  ',
          }),
        ],
      });

      const inner = await DOMExtractionService.extractText(doc, {
        selector: 'h1.title',
        mode: 'innerText',
        trimWhitespace: true,
        normalizeWhitespace: true,
        waitForElement: false,
      });
      expect(inner.extractedValue).toBe('Wireless Noise-Canceling Headphones');

      const rawText = await DOMExtractionService.extractText(doc, {
        selector: 'h1.title',
        mode: 'textContent',
        trimWhitespace: false,
        normalizeWhitespace: false,
        waitForElement: false,
      });
      expect(rawText.extractedValue).toBe('  Raw   DOM   Text  ');
    });

    it('throws INVALID_SELECTOR on malformed CSS selector', async () => {
      const doc = createMockDocument({});
      await expect(
        DOMExtractionService.extractText(doc, {
          selector: 'div[[invalid',
          waitForElement: false,
        })
      ).rejects.toMatchObject({ code: 'INVALID_SELECTOR' });
    });

    it('handles missing required vs optional elements consistently', async () => {
      const doc = createMockDocument({});

      await expect(
        DOMExtractionService.extractText(doc, {
          selector: '.missing',
          waitForElement: false,
          required: true,
        })
      ).rejects.toBeInstanceOf(ContentActionError);

      const optionalText = await DOMExtractionService.extractText(doc, {
        selector: '.missing',
        waitForElement: false,
        required: false,
      });
      expect(optionalText.found).toBe(false);
      expect(optionalText.extractedValue).toBe('');

      const optionalMultiple = await DOMExtractionService.extractMultiple(doc, {
        selector: '.missing-items',
        waitForElement: false,
        required: false,
      });
      expect(optionalMultiple.extractedValue).toEqual([]);
    });

    it('extracts multiple elements in exact DOM order and respects maxElements cap', async () => {
      const doc = createMockDocument({
        '.feature': [
          createMockElement({ tagName: 'li', innerText: '  First   item  ' }),
          createMockElement({ tagName: 'li', innerText: 'Second item' }),
          createMockElement({ tagName: 'li', innerText: 'Third item' }),
        ],
      });

      const res = await DOMExtractionService.extractMultiple(doc, {
        selector: '.feature',
        maxElements: 2,
        trimWhitespace: true,
        normalizeWhitespace: true,
      });
      expect(res.count).toBe(2);
      expect(res.matchCount).toBe(3);
      expect(res.extractedValue).toEqual(['First item', 'Second item']);
    });

    it('resolves relative link URLs safely and neutralizes javascript: URLs without navigating', async () => {
      const doc = createMockDocument(
        {
          'a.rel': [
            createMockElement({
              tagName: 'a',
              innerText: '  View   Specs ',
              attributes: { href: '/products/headphones-99?ref=list' },
            }),
          ],
          'a.xss': [
            createMockElement({
              tagName: 'a',
              innerText: 'Click',
              attributes: { href: 'javascript:alert(1)' },
            }),
          ],
        },
        'https://shop.example.test/catalog/audio'
      );

      const rel = await DOMExtractionService.extractLink(doc, {
        selector: 'a.rel',
        includeText: true,
        includeUrl: true,
        includeHref: true,
        waitForElement: false,
      });
      expect(rel.extractedValue).toEqual({
        text: 'View Specs',
        href: '/products/headphones-99?ref=list',
        url: 'https://shop.example.test/products/headphones-99?ref=list',
      });

      const unsafe = await DOMExtractionService.extractLink(doc, {
        selector: 'a.xss',
        includeText: true,
        includeUrl: true,
        includeHref: true,
        waitForElement: false,
      });
      expect(unsafe.extractedValue).toEqual({
        text: 'Click',
        href: 'javascript:alert(1)',
        url: null,
      });
    });

    it('extracts single & multiple images with lazy-load fallback attribute', async () => {
      const doc = createMockDocument(
        {
          'img.gallery': [
            createMockElement({
              tagName: 'img',
              attributes: {
                'data-src': '/media/hero-1.webp',
                src: '/media/placeholder.gif',
                alt: '  Front View  ',
                title: 'Headphones Hero',
              },
            }),
            createMockElement({
              tagName: 'img',
              attributes: {
                src: 'https://cdn.example.test/side.png',
                alt: 'Side View',
              },
            }),
          ],
        },
        'https://shop.example.test/item/1'
      );

      const single = await DOMExtractionService.extractImageUrl(doc, {
        selector: 'img.gallery',
        lazyAttribute: 'data-src',
        includeSrc: true,
        includeRawSrc: true,
        includeAlt: true,
        includeTitle: true,
        multiple: false,
        waitForElement: false,
      });
      expect(single.extractedValue).toEqual({
        src: 'https://shop.example.test/media/hero-1.webp',
        rawSrc: '/media/hero-1.webp',
        alt: 'Front View',
        title: 'Headphones Hero',
      });

      const multi = await DOMExtractionService.extractImageUrl(doc, {
        selector: 'img.gallery',
        lazyAttribute: 'data-src',
        multiple: true,
        maxElements: 10,
        waitForElement: false,
      });
      expect(Array.isArray(multi.extractedValue)).toBe(true);
      expect((multi.extractedValue as any[]).length).toBe(2);
    });

    it('extracts standard & data-* attributes and rejects invalid attribute names or password value', async () => {
      const doc = createMockDocument({
        '.price-badge': [
          createMockElement({
            tagName: 'span',
            attributes: { 'data-price': '  149.99  ', 'aria-label': 'Current price' },
          }),
        ],
        'input[type="password"]': [
          createMockElement({
            tagName: 'input',
            type: 'password',
            attributes: { value: 's3cr3t' },
          }),
        ],
      });

      const attr = await DOMExtractionService.extractAttribute(doc, {
        selector: '.price-badge',
        attributeName: 'data-price',
        trimWhitespace: true,
        waitForElement: false,
      });
      expect(attr.extractedValue).toBe('149.99');

      await expect(
        DOMExtractionService.extractAttribute(doc, {
          selector: '.price-badge',
          attributeName: 'bad attr name!',
          waitForElement: false,
        })
      ).rejects.toMatchObject({ code: 'INVALID_ATTRIBUTE' });

      await expect(
        DOMExtractionService.extractAttribute(doc, {
          selector: 'input[type="password"]',
          attributeName: 'value',
          waitForElement: false,
        })
      ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    });

    it('returns plain serializable element info object without raw DOM node references', async () => {
      const doc = createMockDocument(
        {
          '.product-card': [
            createMockElement({
              tagName: 'div',
              id: 'prod-42',
              classes: ['product-card', 'featured'],
              innerText: '  Compact   DAC ',
              attributes: {
                id: 'prod-42',
                'data-price': '89.50',
                'data-sku': 'SKU-042',
                href: '/products/dac-42',
              },
            }),
          ],
        },
        'https://shop.example.test/'
      );

      const res = await DOMExtractionService.extractElementInfo(doc, {
        selector: '.product-card',
        includeTagName: true,
        includeText: true,
        includeId: true,
        includeClasses: true,
        includeAttributes: true,
        attributeNames: ['data-price', 'data-sku'],
        includeUrl: true,
        waitForElement: false,
      });

      expect(res.extractedValue).toEqual({
        tagName: 'div',
        text: 'Compact DAC',
        id: 'prod-42',
        classes: ['product-card', 'featured'],
        attributes: {
          'data-price': '89.50',
          'data-sku': 'SKU-042',
        },
        url: 'https://shop.example.test/products/dac-42',
      });
      expect(() => JSON.stringify(res.extractedValue)).not.toThrow();
    });

    it('waits via MutationObserver for delayed element and cleans up observer on match & abort', async () => {
      let observerDisconnected = 0;
      let latestCallback: (() => void) | null = null;

      class FakeMutationObserver {
        constructor(cb: () => void) {
          latestCallback = cb;
        }
        observe() {}
        disconnect() {
          observerDisconnected++;
        }
      }
      globalThis.MutationObserver = FakeMutationObserver as any;

      const store: Record<string, HTMLElement[]> = {};
      const doc = createMockDocument(store);

      // 1. Delayed appearance resolves cleanly and disconnects observer
      const pending = DOMExtractionService.extractText(doc, {
        selector: '.late-node',
        waitForElement: true,
        timeoutMs: 3000,
      });

      setTimeout(() => {
        store['.late-node'] = [createMockElement({ tagName: 'div', innerText: 'Arrived!' })];
        latestCallback?.();
      }, 25);

      const extracted = await pending;
      expect(extracted.extractedValue).toBe('Arrived!');
      expect(observerDisconnected).toBe(1);

      // 2. AbortController cancels cleanly and disconnects observer
      const abortController = new AbortController();
      const abortPromise = DOMExtractionService.extractText(
        doc,
        {
          selector: '.never-arrives',
          waitForElement: true,
          timeoutMs: 5000,
        },
        abortController.signal
      );

      setTimeout(() => abortController.abort(), 20);
      await expect(abortPromise).rejects.toMatchObject({ code: 'EXECUTION_CANCELLED' });
      expect(observerDisconnected).toBe(2);
    });
  });

  describe('Security & Messaging Validation', () => {
    it('blocks reserved quickflow_* variable names and validates extraction message payloads', () => {
      expect(isValidVariableName('quickflow_internal')).toBe(false);
      expect(isValidVariableName('QuickFlow_state')).toBe(false);
      expect(isValidVariableName('__proto__')).toBe(false);
      expect(isValidVariableName('productName')).toBe(true);

      const vm = new VariableManager();
      expect(() => vm.setVariable('quickflow_sys', 'x')).toThrow();

      const validEnv = createMessageEnvelope('EXECUTE_EXTRACT_TEXT', {
        selector: 'h1.product-title',
        mode: 'innerText',
      });
      expect(validateIncomingMessage(validEnv).valid).toBe(true);

      const badAttrEnv = createMessageEnvelope('EXECUTE_EXTRACT_ATTRIBUTE', {
        selector: '[data-price]',
        attributeName: 'bad attr!',
      });
      expect(validateIncomingMessage(badAttrEnv).valid).toBe(false);

      const validTestEnv = createMessageEnvelope('TEST_EXTRACTION_SELECTOR', {
        selector: '.product-card',
        selectorType: 'css',
      });
      expect(validateIncomingMessage(validTestEnv).valid).toBe(true);
    });
  });

  describe('Full WorkflowEngine Integration (Product Information Extractor)', () => {
    function createExtractionMockAdapter(doc: Document): IBrowserCompatibilityAdapter {
      const base = createPreviewAdapter();
      const tabs = new Map<number, NormalizedTab>();
      let nextTabId = 200;

      tabs.set(1, {
        id: 1,
        windowId: 1,
        index: 0,
        url: 'https://shop.example.test/',
        title: 'Storefront',
        active: true,
        pinned: false,
        status: 'complete',
        accessible: true,
      });

      return {
        ...base,
        platform: 'chrome-mv3',
        target: 'chrome',
        isExtensionContext: true,
        tabs: {
          ...base.tabs,
          getActiveTab: async () => tabs.get(1) || null,
          listTabs: async () => Array.from(tabs.values()),
          createTab: async (opts) => {
            const id = nextTabId++;
            const tab: NormalizedTab = {
              id,
              windowId: 1,
              index: tabs.size,
              url: opts.url || 'about:blank',
              title: 'Extraction Tab',
              active: opts.active ?? true,
              pinned: false,
              status: 'complete',
              accessible: true,
            };
            tabs.set(id, tab);
            return tab;
          },
          navigateTab: async (tabId, url) => {
            const existing = tabs.get(tabId)!;
            const updated: NormalizedTab = { ...existing, url, status: 'complete' };
            tabs.set(tabId, updated);
            return updated;
          },
          getTabInfo: async (tabId) => {
            const tab = tabs.get(tabId);
            if (!tab) throw new Error(`Missing tab ${tabId}`);
            return tab;
          },
          sendMessage: async <TResponse = unknown>(_tabId: number, rawMsg: any): Promise<TResponse> => {
            const check = validateIncomingMessage(rawMsg);
            if (!check.valid || !check.data) {
              return {
                ok: false,
                error: { code: 'INVALID_MESSAGE', message: check.error || 'Invalid message' },
              } as TResponse;
            }
            const msg = check.data;
            try {
              switch (msg.type) {
                case 'EXECUTE_EXTRACT_TEXT':
                  return {
                    ok: true,
                    data: await DOMExtractionService.extractText(doc, msg.payload as any),
                  } as TResponse;
                case 'EXECUTE_EXTRACT_MULTIPLE':
                  return {
                    ok: true,
                    data: await DOMExtractionService.extractMultiple(doc, msg.payload as any),
                  } as TResponse;
                case 'EXECUTE_EXTRACT_LINK':
                  return {
                    ok: true,
                    data: await DOMExtractionService.extractLink(doc, msg.payload as any),
                  } as TResponse;
                case 'EXECUTE_EXTRACT_IMAGE_URL':
                  return {
                    ok: true,
                    data: await DOMExtractionService.extractImageUrl(doc, msg.payload as any),
                  } as TResponse;
                case 'EXECUTE_EXTRACT_ATTRIBUTE':
                  return {
                    ok: true,
                    data: await DOMExtractionService.extractAttribute(doc, msg.payload as any),
                  } as TResponse;
                case 'EXECUTE_EXTRACT_ELEMENT_INFO':
                  return {
                    ok: true,
                    data: await DOMExtractionService.extractElementInfo(doc, msg.payload as any),
                  } as TResponse;
                default:
                  return {
                    ok: false,
                    error: { code: 'INVALID_MESSAGE', message: `Unhandled ${msg.type}` },
                  } as TResponse;
              }
            } catch (err) {
              if (err instanceof ContentActionError) {
                return {
                  ok: false,
                  error: { code: err.code, message: err.message },
                } as TResponse;
              }
              throw err;
            }
          },
        },
      };
    }

    it('executes Product Information Extractor sample workflow end-to-end using DOMExtractionService', async () => {
      const sample = TEMPLATE_WORKFLOWS.find(
        (t) => t.id === 'tmpl_phase11_product_info_extractor'
      );
      expect(sample).toBeDefined();
      const validation = validateWorkflow(sample!);
      expect(validation.isValid).toBe(true);

      const doc = createMockDocument(
        {
          'h1.product-title, h1': [
            createMockElement({
              tagName: 'h1',
              innerText: '  Studio   Monitor Headphones  ',
            }),
          ],
          '.product-item-title, .feature-item': [
            createMockElement({ tagName: 'li', innerText: '45mm Drivers' }),
            createMockElement({ tagName: 'li', innerText: 'Detached Cable' }),
          ],
          'a.product-link, a': [
            createMockElement({
              tagName: 'a',
              innerText: 'Product Sheet',
              attributes: { href: '/specs/studio-monitor' },
            }),
          ],
          'img.product-image, img': [
            createMockElement({
              tagName: 'img',
              attributes: {
                'data-src': '/images/headphones-hd.jpg',
                alt: 'Studio Monitor',
              },
            }),
          ],
          '[data-price]': [
            createMockElement({
              tagName: 'span',
              attributes: { 'data-price': '199.00' },
            }),
          ],
          '.product-card, body': [
            createMockElement({
              tagName: 'article',
              id: 'product-main',
              classes: ['product-card', 'in-stock'],
              innerText: 'Studio Monitor Headphones',
              attributes: {
                'data-price': '199.00',
                'data-sku': 'SMH-200',
              },
            }),
          ],
        },
        'https://shop.example.test/products/1'
      );

      const engine = new WorkflowEngine(createExtractionMockAdapter(doc));
      const finalSnapshot = await engine.executeToCompletion(sample!);

      expect(finalSnapshot.status).toBe('completed');
      expect(finalSnapshot.variables?.productName).toBe('Studio Monitor Headphones');
      expect(finalSnapshot.variables?.productNames).toEqual(['45mm Drivers', 'Detached Cable']);
      expect(finalSnapshot.variables?.productLink).toEqual({
        text: 'Product Sheet',
        href: '/specs/studio-monitor',
        url: 'https://shop.example.test/specs/studio-monitor',
      });
      expect(finalSnapshot.variables?.productImage).toEqual({
        src: 'https://shop.example.test/images/headphones-hd.jpg',
        rawSrc: '/images/headphones-hd.jpg',
        alt: 'Studio Monitor',
      });
      expect(finalSnapshot.variables?.productPrice).toBe('199.00');
      expect(finalSnapshot.variables?.productInfo).toEqual({
        tagName: 'article',
        text: 'Studio Monitor Headphones',
        id: 'product-main',
        classes: ['product-card', 'in-stock'],
        attributes: {
          'data-price': '199.00',
          'data-sku': 'SMH-200',
        },
        url: null,
      });
      expect(finalSnapshot.nodeStates['pie-end']).toBe('completed');
    });

    it('fails cleanly when a required extraction element is missing', async () => {
      const sample = TEMPLATE_WORKFLOWS.find(
        (t) => t.id === 'tmpl_phase11_product_info_extractor'
      )!;
      const cloned = JSON.parse(JSON.stringify(sample));
      // Speed up wait timeout for fast test execution
      const textNode = cloned.nodes.find((n: any) => n.id === 'pie-text');
      textNode.data.config.waitForElement = false;
      textNode.data.config.timeoutMs = 100;

      const emptyDoc = createMockDocument({});
      const engine = new WorkflowEngine(createExtractionMockAdapter(emptyDoc));
      const finalSnapshot = await engine.executeToCompletion(cloned);

      expect(finalSnapshot.status).toBe('failed');
      expect(finalSnapshot.error?.code).toBe('ELEMENT_NOT_FOUND');
      expect(finalSnapshot.error?.nodeId).toBe('pie-text');
    });

    it('cancels extraction workflow cleanly when stopped mid-run', async () => {
      const sample = TEMPLATE_WORKFLOWS.find(
        (t) => t.id === 'tmpl_phase11_product_info_extractor'
      )!;
      const doc = createMockDocument({
        'h1.product-title, h1': [createMockElement({ tagName: 'h1', innerText: 'Headphones' })],
      });
      const baseAdapter = createExtractionMockAdapter(doc);
      const delayedAdapter: IBrowserCompatibilityAdapter = {
        ...baseAdapter,
        tabs: {
          ...baseAdapter.tabs,
          sendMessage: async <TResponse = unknown>(tabId: number, rawMsg: any): Promise<TResponse> => {
            await new Promise((r) => setTimeout(r, 80));
            return baseAdapter.tabs.sendMessage(tabId, rawMsg);
          },
        },
      };

      const engine = new WorkflowEngine(delayedAdapter);
      const started = await engine.startExecution(sample);
      expect(started.accepted).toBe(true);
      await new Promise((r) => setTimeout(r, 30));
      const stopped = await engine.stopExecution(started.executionId);
      expect(stopped.stopped).toBe(true);
      const finalSnap = await engine.waitForCompletion();
      expect(finalSnap?.status).toBe('cancelled');
    });
  });
});
