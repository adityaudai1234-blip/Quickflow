import { describe, it, expect } from 'vitest';
import {
  ContentActionError,
  performClickAction,
  performGetTextAction,
  performTypeAction,
  performWaitForElement,
  waitForDomElement,
} from '../extension/content/domActions';

interface MockElementInit {
  tagName: string;
  id?: string;
  type?: string;
  value?: string;
  innerText?: string;
  textContent?: string;
  disabled?: boolean;
  readOnly?: boolean;
  isContentEditable?: boolean;
  attributes?: Record<string, string>;
  rect?: { width: number; height: number };
}

function createMockElement(init: MockElementInit) {
  const attrs = new Map<string, string>(Object.entries(init.attributes ?? {}));
  const dispatchedEvents: string[] = [];
  let clickedCount = 0;
  let scrolledIntoView = false;
  let focused = false;

  const el: any = {
    tagName: init.tagName.toUpperCase(),
    id: init.id ?? '',
    type: init.type ?? 'text',
    value: init.value ?? '',
    innerText: init.innerText ?? '',
    textContent: init.textContent ?? init.innerText ?? '',
    disabled: Boolean(init.disabled),
    readOnly: Boolean(init.readOnly),
    isContentEditable: Boolean(init.isContentEditable),
    isConnected: true,
    getAttribute(name: string) {
      return attrs.has(name) ? attrs.get(name)! : null;
    },
    getBoundingClientRect() {
      return init.rect ?? { width: 120, height: 32 };
    },
    scrollIntoView() {
      scrolledIntoView = true;
    },
    focus() {
      focused = true;
    },
    click() {
      clickedCount++;
    },
    dispatchEvent(evt: { type: string }) {
      dispatchedEvents.push(evt.type);
      return true;
    },
    _meta: {
      get clickedCount() {
        return clickedCount;
      },
      get scrolledIntoView() {
        return scrolledIntoView;
      },
      get focused() {
        return focused;
      },
      dispatchedEvents,
    },
  };

  return el;
}

function createMockDocument(elements: Record<string, any>): Document {
  return {
    documentElement: null,
    querySelector(selector: string) {
      if (selector.includes('[[[')) {
        throw new SyntaxError(`'${selector}' is not a valid selector.`);
      }
      return elements[selector] ?? null;
    },
  } as unknown as Document;
}

describe('Phase 5 Content Script DOM Actions', () => {
  it('clicks visible interactable elements and records click metadata', async () => {
    const btn = createMockElement({
      tagName: 'button',
      innerText: 'Submit Order',
    });
    const doc = createMockDocument({ 'button[type="submit"]': btn });

    const res = await performClickAction(doc, {
      selector: 'button[type="submit"]',
      clickType: 'single',
    });

    expect(res.action).toBe('click');
    expect(res.tagName).toBe('button');
    expect(res.textPreview).toBe('Submit Order');
    expect(btn._meta.scrolledIntoView).toBe(true);
    expect(btn._meta.focused).toBe(true);
    expect(btn._meta.clickedCount).toBe(1);

    await performClickAction(doc, {
      selector: 'button[type="submit"]',
      clickType: 'double',
    });
    expect(btn._meta.dispatchedEvents).toContain('dblclick');

    await performClickAction(doc, {
      selector: 'button[type="submit"]',
      clickType: 'right',
    });
    expect(btn._meta.dispatchedEvents).toContain('contextmenu');
  });

  it('types text into inputs, textareas, and contenteditable elements while firing input/change events', async () => {
    const input = createMockElement({
      tagName: 'input',
      type: 'text',
      value: 'old value',
    });
    const editable = createMockElement({
      tagName: 'div',
      isContentEditable: true,
      textContent: '',
    });
    const doc = createMockDocument({
      'input[name="q"]': input,
      '[contenteditable="true"]': editable,
    });

    const clearTypeRes = await performTypeAction(doc, {
      selector: 'input[name="q"]',
      text: 'QuickFlow',
      clearExisting: true,
    });
    expect(clearTypeRes.action).toBe('type');
    expect(input.value).toBe('QuickFlow');
    expect(input._meta.dispatchedEvents).toContain('input');
    expect(input._meta.dispatchedEvents).toContain('change');

    // Append mode
    await performTypeAction(doc, {
      selector: 'input[name="q"]',
      text: ' App',
      clearExisting: false,
    });
    expect(input.value).toBe('QuickFlow App');

    // Contenteditable
    await performTypeAction(doc, {
      selector: '[contenteditable="true"]',
      text: 'Rich text note',
      clearExisting: true,
    });
    expect(editable.textContent).toBe('Rich text note');
  });

  it('rejects disabled, readonly, hidden, file, or non-input elements when typing', async () => {
    const disabledBtn = createMockElement({ tagName: 'button', disabled: true });
    const readonlyInput = createMockElement({ tagName: 'input', readOnly: true });
    const fileInput = createMockElement({ tagName: 'input', type: 'file' });
    const plainDiv = createMockElement({ tagName: 'div' });

    const doc = createMockDocument({
      '#disabled-btn': disabledBtn,
      '#ro-input': readonlyInput,
      '#file-input': fileInput,
      '#plain-div': plainDiv,
    });

    await expect(
      performClickAction(doc, { selector: '#disabled-btn', waitForElement: false })
    ).rejects.toMatchObject({ code: 'ELEMENT_NOT_INTERACTABLE' });

    await expect(
      performTypeAction(doc, { selector: '#ro-input', text: 'abc', waitForElement: false })
    ).rejects.toMatchObject({ code: 'ELEMENT_NOT_INTERACTABLE' });

    await expect(
      performTypeAction(doc, { selector: '#file-input', text: 'abc', waitForElement: false })
    ).rejects.toMatchObject({ code: 'ELEMENT_NOT_INTERACTABLE' });

    await expect(
      performTypeAction(doc, { selector: '#plain-div', text: 'abc', waitForElement: false })
    ).rejects.toMatchObject({ code: 'ELEMENT_NOT_INTERACTABLE' });
  });

  it('extracts text and attributes safely while blocking password field value reads', async () => {
    const heading = createMockElement({
      tagName: 'h1',
      innerText: '  Example Domain  ',
      attributes: { 'data-id': 'hero-title' },
    });
    const passwordInput = createMockElement({
      tagName: 'input',
      type: 'password',
      value: 'super-secret',
    });

    const doc = createMockDocument({
      h1: heading,
      'input[type="password"]': passwordInput,
    });

    const trimmed = await performGetTextAction(doc, {
      selector: 'h1',
      extractAttribute: 'innerText',
      trimWhitespace: true,
    });
    expect(trimmed.value).toBe('Example Domain');

    const attrRes = await performGetTextAction(doc, {
      selector: 'h1',
      extractAttribute: 'data-id',
      trimWhitespace: true,
    });
    expect(attrRes.value).toBe('hero-title');

    await expect(
      performGetTextAction(doc, {
        selector: 'input[type="password"]',
        extractAttribute: 'value',
      })
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });

  it('waits dynamically for delayed elements and fails cleanly on timeout or invalid CSS', async () => {
    const store: Record<string, any> = {};
    const doc = createMockDocument(store);

    setTimeout(() => {
      store['#delayed'] = createMockElement({ tagName: 'span', innerText: 'Loaded' });
    }, 120);

    const waitRes = await performWaitForElement(doc, {
      selector: '#delayed',
      timeoutMs: 1000,
    });
    expect(waitRes.found).toBe(true);
    expect(waitRes.tagName).toBe('span');

    await expect(
      waitForDomElement(doc, '#never-appears', { waitForElement: true, timeoutMs: 150 })
    ).rejects.toMatchObject({ code: 'ELEMENT_NOT_FOUND' });

    try {
      await waitForDomElement(doc, 'div[[[invalid', { waitForElement: false });
      expect.unreachable('Expected invalid selector error');
    } catch (err) {
      expect(err).toBeInstanceOf(ContentActionError);
      expect((err as ContentActionError).code).toBe('INVALID_SELECTOR');
    }
  });
});
