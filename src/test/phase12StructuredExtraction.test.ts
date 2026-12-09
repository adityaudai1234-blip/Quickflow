import { describe, expect, it } from 'vitest';
import { createMessageEnvelope } from '../core/browser/messaging/messageClient';
import { validateIncomingMessage } from '../core/browser/messaging/messageValidation';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { buildStructuredObject } from '../core/execution/executors/StructuredObjectBuilder';
import { VariableManager } from '../core/execution/variables';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { validateWorkflow } from '../core/workflow/validation';
import { ContentActionError } from '../extension/content/domActions';
import { JSONLDExtractionService } from '../extension/content/JSONLDExtractionService';
import { MetadataExtractionService } from '../extension/content/MetadataExtractionService';
import { MicrodataExtractionService } from '../extension/content/MicrodataExtractionService';
import { StructuredRecordExtractionService } from '../extension/content/StructuredRecordExtractionService';
import { runStructuredPreview } from '../extension/content/StructuredPreviewService';
import {
  TableExtractionService,
  parseHtmlTableElement,
} from '../extension/content/TableExtractionService';

interface TreeNodeSpec {
  tagName: string;
  id?: string;
  classes?: string[];
  innerText?: string;
  textContent?: string;
  attributes?: Record<string, string>;
  children?: TreeNodeSpec[];
}

function buildDomNode(spec: TreeNodeSpec, parent: any = null): any {
  const attrs: Record<string, string> = { ...(spec.attributes || {}) };
  if (spec.id && !attrs.id) attrs.id = spec.id;
  if (spec.classes?.length && !attrs.class) attrs.class = spec.classes.join(' ');

  const node: any = {
    tagName: spec.tagName.toUpperCase(),
    id: spec.id ?? attrs.id ?? '',
    classList: spec.classes ?? (attrs.class ? attrs.class.split(/\s+/).filter(Boolean) : []),
    parentElement: parent,
    children: [] as any[],
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    getAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
    hasAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name);
    },
  };

  node.children = (spec.children || []).map((child) => buildDomNode(child, node));

  Object.defineProperty(node, 'innerText', {
    get() {
      if (spec.innerText !== undefined) return spec.innerText;
      if (node.children.length > 0) {
        return node.children.map((c: any) => c.innerText).filter(Boolean).join(' ');
      }
      return spec.textContent ?? '';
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
  });

  const matchSelectorToken = (el: any, token: string): boolean => {
    const trimmed = token.trim();
    if (!trimmed) return false;
    if (trimmed === '*') return true;
    const attrBracket = trimmed.match(/^([a-zA-Z0-9_-]*)\[([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]$/);
    if (attrBracket) {
      const [, tagPart, attrName, v1, v2, v3] = attrBracket;
      if (tagPart && el.tagName.toLowerCase() !== tagPart.toLowerCase()) return false;
      if (!el.hasAttribute(attrName)) return false;
      const expectedVal = v1 ?? v2 ?? v3;
      if (expectedVal !== undefined && el.getAttribute(attrName) !== expectedVal) return false;
      return true;
    }
    if (trimmed.startsWith('.')) {
      const cls = trimmed.slice(1);
      return Array.isArray(el.classList) && el.classList.includes(cls);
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
    const alternatives = selector.split(',').map((s) => s.trim()).filter(Boolean);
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
    const descendants = collectDescendants(node);
    return descendants.filter((el) => matchSelector(el, selector));
  };

  node.querySelector = (selector: string) => {
    const matches = node.querySelectorAll(selector);
    return matches.length > 0 ? matches[0] : null;
  };

  return node;
}

function createTreeDocument(
  rootChildren: TreeNodeSpec[],
  baseURI = 'https://shop.example.test/catalog/item-1'
): Document {
  const htmlNode = buildDomNode({
    tagName: 'html',
    children: [
      {
        tagName: 'body',
        children: rootChildren,
      },
    ],
  });

  const doc: any = {
    baseURI,
    location: { href: baseURI },
    documentElement: htmlNode,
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
  return doc as Document;
}

describe('Phase 12 — Structured Data & Table Extraction', () => {
  describe('TableExtractionService', () => {
    it('extracts standard thead/tbody tables, handles duplicate headers, and ignores nested tables', async () => {
      const doc = createTreeDocument([
        {
          tagName: 'table',
          id: 'pricing-grid',
          children: [
            {
              tagName: 'thead',
              children: [
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'th', innerText: 'Product' },
                    { tagName: 'th', innerText: 'Price' },
                    { tagName: 'th', innerText: 'Price' },
                  ],
                },
              ],
            },
            {
              tagName: 'tbody',
              children: [
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'td', innerText: '  Widget Alpha  ' },
                    { tagName: 'td', innerText: '$19.99' },
                    {
                      tagName: 'td',
                      innerText: '$17.99',
                      children: [
                        {
                          tagName: 'table',
                          children: [
                            {
                              tagName: 'tr',
                              children: [{ tagName: 'td', innerText: 'Nested Leak Guard' }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'td', innerText: 'Widget Beta' },
                    { tagName: 'td', innerText: '$29.99' },
                    { tagName: 'td', innerText: '$24.99' },
                  ],
                },
              ],
            },
          ],
        },
      ]);

      const res = await TableExtractionService.extractHtmlTable(doc, {
        selector: '#pricing-grid',
        hasHeaders: true,
        outputFormat: 'structured',
        waitForElement: false,
      });

      expect(res.found).toBe(true);
      expect(res.headers).toEqual(['Product', 'Price', 'Price_2']);
      const value = res.extractedValue as any;
      expect(value.rowCount).toBe(2);
      expect(value.rows[0]).toEqual(['Widget Alpha', '$19.99', '$17.99']);
      expect(value.records[1]).toEqual({
        Product: 'Widget Beta',
        Price: '$29.99',
        Price_2: '$24.99',
      });
      expect(res.warnings?.some((w) => w.includes('Nested <table>'))).toBe(true);
      expect(res.warnings?.some((w) => w.includes('Duplicate column headers'))).toBe(true);
    });

    it('expands colspan and rowspan cells and generates default headers when hasHeaders=false', () => {
      const tableEl = buildDomNode({
        tagName: 'table',
        children: [
          {
            tagName: 'tbody',
            children: [
              {
                tagName: 'tr',
                children: [
                  { tagName: 'td', innerText: 'Quarter', attributes: { rowspan: '2' } },
                  { tagName: 'td', innerText: 'Metrics', attributes: { colspan: '2' } },
                ],
              },
              {
                tagName: 'tr',
                children: [
                  { tagName: 'td', innerText: 'Sales' },
                  { tagName: 'td', innerText: 'Profit' },
                ],
              },
            ],
          },
        ],
      });

      const parsed = parseHtmlTableElement(tableEl as HTMLElement, { hasHeaders: false });
      expect(parsed.headers).toEqual(['Column_1', 'Column_2', 'Column_3']);
      expect(parsed.rows).toEqual([
        ['Quarter', 'Metrics', 'Metrics'],
        ['Quarter', 'Sales', 'Profit'],
      ]);
      expect(parsed.warnings.some((w) => w.includes('colspan/rowspan'))).toBe(true);
    });

    it('supports extractTableRows range slicing and extractTableColumns by name or 0-based index', async () => {
      const doc = createTreeDocument([
        {
          tagName: 'table',
          children: [
            {
              tagName: 'thead',
              children: [
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'th', innerText: 'SKU' },
                    { tagName: 'th', innerText: 'Title' },
                    { tagName: 'th', innerText: 'Stock' },
                  ],
                },
              ],
            },
            {
              tagName: 'tbody',
              children: [
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'td', innerText: 'A1' },
                    { tagName: 'td', innerText: 'Mouse' },
                    { tagName: 'td', innerText: '12' },
                  ],
                },
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'td', innerText: 'A2' },
                    { tagName: 'td', innerText: 'Keyboard' },
                    { tagName: 'td', innerText: '8' },
                  ],
                },
                {
                  tagName: 'tr',
                  children: [
                    { tagName: 'td', innerText: 'A3' },
                    { tagName: 'td', innerText: 'Monitor' },
                    { tagName: 'td', innerText: '4' },
                  ],
                },
              ],
            },
          ],
        },
      ]);

      const rowsRes = await TableExtractionService.extractTableRows(doc, {
        selector: 'table',
        startRow: 1,
        maxRows: 1,
        rowFormat: 'arrays',
        waitForElement: false,
      });
      expect(rowsRes.extractedValue).toEqual([['A2', 'Keyboard', '8']]);

      const colMapRes = await TableExtractionService.extractTableColumns(doc, {
        selector: 'table',
        columnNames: ['title', '0'],
        outputMode: 'map',
        waitForElement: false,
      });
      expect(colMapRes.extractedValue).toEqual({
        Title: ['Mouse', 'Keyboard', 'Monitor'],
        SKU: ['A1', 'A2', 'A3'],
      });

      const singleColRes = await TableExtractionService.extractTableColumns(doc, {
        selector: 'table',
        columnNames: ['Stock'],
        outputMode: 'single_array',
        waitForElement: false,
      });
      expect(singleColRes.extractedValue).toEqual(['12', '8', '4']);
    });

    it('throws TABLE_NOT_FOUND when required table is missing', async () => {
      const doc = createTreeDocument([]);
      await expect(
        TableExtractionService.extractHtmlTable(doc, {
          selector: 'table.missing',
          waitForElement: false,
          required: true,
        })
      ).rejects.toMatchObject({ code: 'TABLE_NOT_FOUND' });
    });
  });

  describe('JSONLDExtractionService', () => {
    it('parses @graph blocks, filters by @type, evaluates safe jsonPath, and strips prototype keys', async () => {
      const ldPayload = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Organization', name: 'QuickShop' },
          {
            '@type': ['Product', 'Thing'],
            name: 'Noise-Canceling Headset',
            offers: [{ '@type': 'Offer', price: '149.00', currency: 'USD' }],
            __proto__: { polluted: true },
          },
        ],
      });

      const doc = createTreeDocument([
        {
          tagName: 'script',
          attributes: { type: 'application/ld+json' },
          textContent: ldPayload,
        },
      ]);

      const res = await JSONLDExtractionService.extractJsonLd(doc, {
        schemaType: 'Product',
        flattenGraph: true,
        jsonPath: 'offers[0].price',
      });

      expect(res.found).toBe(true);
      expect(res.extractedValue).toBe('149.00');

      const fieldsRes = await JSONLDExtractionService.extractJsonLd(doc, {
        schemaType: 'Product',
        flattenGraph: true,
        selectedFields: ['name', 'offers[0].currency'],
      });
      expect(fieldsRes.extractedValue).toEqual({
        name: 'Noise-Canceling Headset',
        'offers[0].currency': 'USD',
      });
    });

    it('throws INVALID_JSON_LD when all scripts are malformed, and warns when mixed', async () => {
      const badDoc = createTreeDocument([
        {
          tagName: 'script',
          attributes: { type: 'application/ld+json' },
          textContent: '{ bad json ',
        },
      ]);

      await expect(JSONLDExtractionService.extractJsonLd(badDoc, {})).rejects.toMatchObject({
        code: 'INVALID_JSON_LD',
      });

      const mixedDoc = createTreeDocument([
        {
          tagName: 'script',
          attributes: { type: 'application/ld+json' },
          textContent: '{ bad json ',
        },
        {
          tagName: 'script',
          attributes: { type: 'application/ld+json' },
          textContent: '{"@type":"Product","name":"USB Hub"}',
        },
      ]);
      const res = await JSONLDExtractionService.extractJsonLd(mixedDoc, { schemaType: 'Product' });
      expect(res.found).toBe(true);
      expect((res.extractedValue as any).name).toBe('USB Hub');
      expect(res.warnings?.length).toBeGreaterThan(0);
    });

    it('enforces maxOutputBytes cap cleanly', async () => {
      const bigString = 'x'.repeat(2000);
      const doc = createTreeDocument([
        {
          tagName: 'script',
          attributes: { type: 'application/ld+json' },
          textContent: JSON.stringify({ '@type': 'Article', body: bigString }),
        },
      ]);

      await expect(
        JSONLDExtractionService.extractJsonLd(doc, { maxOutputBytes: 1024 })
      ).rejects.toMatchObject({ code: 'OUTPUT_LIMIT_EXCEEDED' });
    });
  });

  describe('MicrodataExtractionService', () => {
    it('extracts nested itemscope hierarchies cleanly without leaking child props into parent', async () => {
      const doc = createTreeDocument([
        {
          tagName: 'div',
          attributes: { itemscope: '', itemtype: 'https://schema.org/Product' },
          children: [
            { tagName: 'h2', attributes: { itemprop: 'name' }, innerText: 'Mechanical Keyboard' },
            { tagName: 'a', attributes: { itemprop: 'url', href: '/kb-1' }, innerText: 'View' },
            { tagName: 'span', attributes: { itemprop: 'tag' }, innerText: 'Wireless' },
            { tagName: 'span', attributes: { itemprop: 'tag' }, innerText: 'RGB' },
            {
              tagName: 'div',
              attributes: {
                itemprop: 'offers',
                itemscope: '',
                itemtype: 'https://schema.org/Offer',
              },
              children: [
                { tagName: 'meta', attributes: { itemprop: 'priceCurrency', content: 'USD' } },
                { tagName: 'data', attributes: { itemprop: 'price', value: '129.00' }, innerText: '$129' },
              ],
            },
          ],
        },
      ]);

      const res = await MicrodataExtractionService.extractMicrodata(doc, {
        itemTypeFilter: 'Product',
        multiple: false,
      });

      expect(res.found).toBe(true);
      const item = res.extractedValue as any;
      expect(item.type).toBe('https://schema.org/Product');
      expect(item.properties.name).toBe('Mechanical Keyboard');
      expect(item.properties.url).toBe('https://shop.example.test/kb-1');
      expect(item.properties.tag).toEqual(['Wireless', 'RGB']);
      // Child price/priceCurrency stayed inside nested offers object, not parent properties
      expect(item.properties.price).toBeUndefined();
      expect(item.properties.offers.type).toBe('https://schema.org/Offer');
      expect(item.properties.offers.properties).toEqual({
        priceCurrency: 'USD',
        price: '129.00',
      });
    });
  });

  describe('MetadataExtractionService (Open Graph & Meta Tags)', () => {
    it('extracts og:* metadata, resolves relative URLs, blocks javascript: URLs, and handles repeated tags', async () => {
      const doc = createTreeDocument([
        { tagName: 'meta', attributes: { property: 'og:title', content: 'QuickFlow Store' } },
        { tagName: 'meta', attributes: { property: 'og:image', content: '/assets/hero-1.png' } },
        { tagName: 'meta', attributes: { property: 'og:image', content: '/assets/hero-2.png' } },
        { tagName: 'meta', attributes: { property: 'og:url', content: 'javascript:alert(1)' } },
        { tagName: 'meta', attributes: { name: 'description', content: 'Automation catalog' } },
        { tagName: 'meta', attributes: { 'http-equiv': 'content-language', content: 'en-US' } },
      ]);

      const og = await MetadataExtractionService.extractOpenGraph(doc, {
        resolveUrls: true,
        stripPrefix: true,
      });
      expect(og.found).toBe(true);
      expect(og.extractedValue).toEqual({
        title: 'QuickFlow Store',
        image: [
          'https://shop.example.test/assets/hero-1.png',
          'https://shop.example.test/assets/hero-2.png',
        ],
      });
      expect(og.warnings?.length).toBe(1);

      const meta = await MetadataExtractionService.extractMetaTags(doc, {
        includeStandard: true,
        includeProperty: true,
        includeHttpEquiv: true,
      });
      expect(meta.extractedValue).toMatchObject({
        description: 'Automation catalog',
        'content-language': 'en-US',
        'og:title': 'QuickFlow Store',
      });
    });
  });

  describe('StructuredRecordExtractionService', () => {
    it('extracts repeating records in DOM order, resolves links/images, and respects optional defaults & skipEmpty', async () => {
      const doc = createTreeDocument([
        {
          tagName: 'div',
          classes: ['product-card'],
          children: [
            { tagName: 'h3', classes: ['title'], innerText: '  Item One  ' },
            { tagName: 'span', classes: ['price'], innerText: '$15' },
            { tagName: 'a', attributes: { href: '/item/1' }, innerText: 'Details' },
            { tagName: 'img', attributes: { 'data-src': '/img/1.jpg' } },
          ],
        },
        {
          tagName: 'div',
          classes: ['product-card'],
          children: [{ tagName: 'span', classes: ['empty'] }],
        },
        {
          tagName: 'div',
          classes: ['product-card'],
          children: [
            { tagName: 'h3', classes: ['title'], innerText: 'Item Two' },
            { tagName: 'a', attributes: { href: 'https://cdn.example.test/item/2' } },
          ],
        },
      ]);

      const res = await StructuredRecordExtractionService.extractRepeatingRecords(doc, {
        containerSelector: '.product-card',
        fields: [
          {
            id: 'f1',
            fieldName: 'title',
            selector: '.title',
            extractionType: 'innerText',
            required: false,
            defaultValue: '',
          },
          {
            id: 'f2',
            fieldName: 'price',
            selector: '.price',
            extractionType: 'innerText',
            required: false,
            defaultValue: 'N/A',
          },
          {
            id: 'f3',
            fieldName: 'url',
            selector: 'a',
            extractionType: 'link_url',
            required: false,
          },
          {
            id: 'f4',
            fieldName: 'image',
            selector: 'img',
            extractionType: 'image_url',
            required: false,
          },
        ],
        maxRecords: 10,
        skipEmptyRecords: true,
        waitForElement: false,
      });

      expect(res.found).toBe(true);
      expect(res.extractedValue).toEqual([
        {
          title: 'Item One',
          price: '$15',
          url: 'https://shop.example.test/item/1',
          image: 'https://shop.example.test/img/1.jpg',
        },
        {
          title: 'Item Two',
          price: 'N/A',
          url: 'https://cdn.example.test/item/2',
          image: null,
        },
      ]);
      expect(res.warnings?.some((w) => w.includes('Skipped 1 empty container'))).toBe(true);
    });

    it('throws ELEMENT_NOT_FOUND when a required record field is missing', async () => {
      const doc = createTreeDocument([
        {
          tagName: 'div',
          classes: ['product-card'],
          children: [{ tagName: 'span', classes: ['price'], innerText: '$10' }],
        },
      ]);

      await expect(
        StructuredRecordExtractionService.extractRepeatingRecords(doc, {
          containerSelector: '.product-card',
          fields: [
            {
              id: 'f1',
              fieldName: 'title',
              selector: '.title',
              extractionType: 'innerText',
              required: true,
            },
          ],
          waitForElement: false,
        })
      ).rejects.toBeInstanceOf(ContentActionError);
    });
  });

  describe('StructuredObjectBuilder', () => {
    it('builds nested fields and preserves types in json_template mode', () => {
      const vm = new VariableManager();
      vm.setVariable('siteUrl', 'https://shop.example.test');
      vm.setVariable('itemsCount', 3);
      vm.setVariable('records', [{ title: 'Alpha', price: '$10' }]);

      const builtFields = buildStructuredObject(
        {
          sourceMode: 'fields',
          fields: [
            { id: '1', key: 'meta.url', valueTemplate: '{{siteUrl}}', valueType: 'string' },
            { id: '2', key: 'meta.count', valueTemplate: '{{itemsCount}}', valueType: 'number' },
            { id: '3', key: 'meta.active', valueTemplate: 'true', valueType: 'boolean' },
            { id: '4', key: 'items', valueTemplate: '{{records}}', valueType: 'auto' },
          ],
        },
        vm
      );

      expect(builtFields.value).toEqual({
        meta: { url: 'https://shop.example.test', count: 3, active: true },
        items: [{ title: 'Alpha', price: '$10' }],
      });

      const builtTemplate = buildStructuredObject(
        {
          sourceMode: 'json_template',
          jsonTemplate: JSON.stringify({
            source: '{{siteUrl}}',
            total: '{{itemsCount}}',
            data: '{{records}}',
          }),
        },
        vm
      );

      expect(builtTemplate.value).toEqual({
        source: 'https://shop.example.test',
        total: 3,
        data: [{ title: 'Alpha', price: '$10' }],
      });
    });

    it('detects circular references and enforces size and reserved-key safety', () => {
      const vm = new VariableManager();
      const circular: any = { name: 'loop' };
      circular.self = circular;
      vm.setVariable('circularVar', circular);

      expect(() =>
        buildStructuredObject(
          {
            sourceMode: 'fields',
            fields: [{ id: '1', key: 'bad', valueTemplate: '{{circularVar}}', valueType: 'auto' }],
          },
          vm
        )
      ).toThrowError(/Circular reference/);

      expect(() =>
        buildStructuredObject(
          {
            sourceMode: 'fields',
            fields: [{ id: '1', key: '__proto__.polluted', valueTemplate: '1', valueType: 'string' }],
          },
          vm
        )
      ).toThrowError(/Disallowed property segment/);
    });
  });

  describe('WorkflowEngine Integration — Phase 12 Sample Workflows', () => {
    function createMockEngineAdapter(): {
      adapter: IBrowserCompatibilityAdapter;
      dispatchedActions: Array<{ action: string; payload: any }>;
    } {
      const dispatchedActions: Array<{ action: string; payload: any }> = [];
      let nextTabId = 400;
      const openTabs = new Map<number, NormalizedTab>();
      const base = createPreviewAdapter();

      const adapter: IBrowserCompatibilityAdapter = {
        ...base,
        platform: 'chrome-mv3',
        target: 'chrome',
        isExtensionContext: true,
        tabs: {
          ...base.tabs,
          async createTab(options) {
            const newId = ++nextTabId;
            const tab: NormalizedTab = {
              id: newId,
              windowId: 1,
              index: openTabs.size,
              url: options.url || 'about:blank',
              title: 'Sample Tab',
              active: options.active !== false,
              pinned: false,
              status: 'complete',
              accessible: true,
            };
            openTabs.set(newId, tab);
            return tab;
          },
          async getActiveTab() {
            const values = Array.from(openTabs.values());
            return values[values.length - 1] || null;
          },
          async getTabInfo(tabId: number) {
            const found = openTabs.get(tabId);
            if (!found) throw new Error(`Missing tab ${tabId}`);
            return found;
          },
          async listTabs() {
            return Array.from(openTabs.values());
          },
          async sendMessage<TResponse = unknown>(_tabId: number, rawMsg: any): Promise<TResponse> {
            const check = validateIncomingMessage(rawMsg);
            if (!check.valid || !check.data) {
              return {
                ok: false,
                error: { code: 'INVALID_MESSAGE', message: check.error || 'Invalid message' },
              } as TResponse;
            }
            const type = check.data.type;
            const payload = check.data.payload as any;
            dispatchedActions.push({ action: type, payload });

            if (type === 'EXECUTE_EXTRACT_REPEATING_RECORDS') {
              return {
                ok: true,
                data: {
                  action: 'extract_repeating_records',
                  selector: payload.containerSelector,
                  found: true,
                  matchCount: 2,
                  count: 2,
                  headers: ['title', 'price', 'link'],
                  warnings: [],
                  extractedValue: [
                    { title: 'Mouse Pro', price: '$49', link: 'https://example.com/p/1' },
                    { title: 'Dock Station', price: '$89', link: 'https://example.com/p/2' },
                  ],
                  textPreview: '2 record(s) extracted',
                },
              } as TResponse;
            }
            if (type === 'EXECUTE_EXTRACT_HTML_TABLE') {
              return {
                ok: true,
                data: {
                  action: 'extract_html_table',
                  selector: payload.selector,
                  found: true,
                  matchCount: 1,
                  count: 2,
                  headers: ['Plan', 'Price'],
                  warnings: [],
                  extractedValue: {
                    headers: ['Plan', 'Price'],
                    rows: [
                      ['Starter', '$0'],
                      ['Pro', '$19'],
                    ],
                    records: [
                      { Plan: 'Starter', Price: '$0' },
                      { Plan: 'Pro', Price: '$19' },
                    ],
                    rowCount: 2,
                    columnCount: 2,
                    warnings: [],
                  },
                  textPreview: '2 rows × 2 cols',
                },
              } as TResponse;
            }
            if (type === 'EXECUTE_EXTRACT_TABLE_COLUMNS') {
              return {
                ok: true,
                data: {
                  action: 'extract_table_columns',
                  selector: payload.selector,
                  found: true,
                  matchCount: 1,
                  count: 2,
                  headers: ['Plan', 'Price'],
                  warnings: [],
                  extractedValue: {
                    Plan: ['Starter', 'Pro'],
                    Price: ['$0', '$19'],
                  },
                  textPreview: '2 column(s) × 2 rows',
                },
              } as TResponse;
            }
            if (type === 'EXECUTE_EXTRACT_JSON_LD') {
              return {
                ok: true,
                data: {
                  action: 'extract_json_ld',
                  selector: 'script[type="application/ld+json"]',
                  found: true,
                  matchCount: 1,
                  count: 1,
                  warnings: [],
                  extractedValue: [{ '@type': 'WebSite', name: 'QuickFlow Docs' }],
                  textPreview: '[{"@type":"WebSite","name":"QuickFlow Docs"}]',
                },
              } as TResponse;
            }
            if (type === 'EXECUTE_EXTRACT_OPEN_GRAPH') {
              return {
                ok: true,
                data: {
                  action: 'extract_open_graph',
                  selector: 'meta[property^="og:"]',
                  found: true,
                  matchCount: 2,
                  count: 2,
                  warnings: [],
                  extractedValue: {
                    title: 'QuickFlow Docs',
                    image: 'https://example.com/og.png',
                  },
                  textPreview: '{"title":"QuickFlow Docs"}',
                },
              } as TResponse;
            }
            return { ok: true, data: { found: true } } as TResponse;
          },
        },
      };

      return { adapter, dispatchedActions };
    }

    it('validates and executes all three Phase 12 sample workflows end-to-end', async () => {
      const phase12Ids = [
        'tmpl_phase12_product_listing_extractor',
        'tmpl_phase12_html_table_extractor',
        'tmpl_phase12_structured_website_metadata',
      ];

      for (const id of phase12Ids) {
        const wf = TEMPLATE_WORKFLOWS.find((t) => t.id === id);
        expect(wf).toBeDefined();
        const validation = validateWorkflow(wf!);
        expect(validation.isValid).toBe(true);
        expect(validation.errors).toHaveLength(0);

        const { adapter } = createMockEngineAdapter();
        const engine = new WorkflowEngine(adapter);
        const snap = await engine.executeToCompletion(wf!);
        expect(snap.status).toBe('completed');

        if (id === 'tmpl_phase12_product_listing_extractor') {
          expect(snap.variables?.catalogPayload).toEqual({
            sourceUrl: 'https://example.com/catalog',
            items: [
              { title: 'Mouse Pro', price: '$49', link: 'https://example.com/p/1' },
              { title: 'Dock Station', price: '$89', link: 'https://example.com/p/2' },
            ],
          });
        } else if (id === 'tmpl_phase12_html_table_extractor') {
          expect(snap.variables?.tableColumnsMap).toEqual({
            Plan: ['Starter', 'Pro'],
            Price: ['$0', '$19'],
          });
        } else if (id === 'tmpl_phase12_structured_website_metadata') {
          expect(snap.variables?.siteMetadataSummary).toEqual({
            url: 'https://example.com',
            structured: {
              jsonLd: [{ '@type': 'WebSite', name: 'QuickFlow Docs' }],
              openGraph: {
                title: 'QuickFlow Docs',
                image: 'https://example.com/og.png',
              },
            },
          });
        }
      }
    });

    it('runs non-destructive structured preview and validates Phase 12 message envelopes', async () => {
      const doc = createTreeDocument([
        {
          tagName: 'meta',
          attributes: { property: 'og:title', content: 'Preview Title' },
        },
        {
          tagName: 'table',
          children: [
            {
              tagName: 'thead',
              children: [{ tagName: 'tr', children: [{ tagName: 'th', innerText: 'City' }] }],
            },
            {
              tagName: 'tbody',
              children: [{ tagName: 'tr', children: [{ tagName: 'td', innerText: 'Seattle' }] }],
            },
          ],
        },
      ]);

      const tablePreview = await runStructuredPreview(doc, {
        nodeType: 'extract_html_table',
        config: { selector: 'table' },
      });
      expect(tablePreview.found).toBe(true);
      expect(tablePreview.headers).toEqual(['City']);
      expect(tablePreview.count).toBe(1);

      const ogPreview = await runStructuredPreview(doc, {
        nodeType: 'extract_open_graph',
        config: { stripPrefix: true },
      });
      expect(ogPreview.found).toBe(true);
      expect(ogPreview.sampleData).toEqual({ title: 'Preview Title' });

      const env = createMessageEnvelope('PREVIEW_STRUCTURED_EXTRACTION', {
        nodeType: 'extract_html_table',
        config: { selector: 'table' },
      });
      const validated = validateIncomingMessage(env);
      expect(validated.valid).toBe(true);
      expect(validated.data?.type).toBe('PREVIEW_STRUCTURED_EXTRACTION');

      const controller = new AbortController();
      controller.abort();
      await expect(
        JSONLDExtractionService.extractJsonLd(doc, {}, controller.signal)
      ).rejects.toMatchObject({ code: 'EXECUTION_CANCELLED' });
    });
  });
});
