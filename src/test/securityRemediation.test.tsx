import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import safeD3SelectionHtml from '../core/security/safeD3Html';
import {
  clearElementSafely,
  isSafeHttpUrl,
  sanitizeHttpUrl,
  sanitizeTextContent,
  setElementTextSafely,
} from '../core/security/safeDom';
import { verifyExtensionBuild } from '../../scripts/verify-builds.mjs';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Mozilla Firefox Add-ons Validation & Security Remediation', () => {
  it('declares valid data_collection_permissions: { required: ["none"] } in Firefox manifest without affecting Chrome', () => {
    const firefoxManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'extension/firefox/manifest.json'), 'utf8')
    );
    const chromeManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'extension/chrome/manifest.json'), 'utf8')
    );

    expect(firefoxManifest.manifest_version).toBe(3);
    expect(firefoxManifest.browser_specific_settings.gecko.id).toBe('quickflow@automation.dev');
    expect(firefoxManifest.browser_specific_settings.gecko.strict_min_version).toBe('140.0');
    expect(firefoxManifest.browser_specific_settings.gecko.data_collection_permissions).toEqual({
      required: ['none'],
    });
    expect(firefoxManifest.options_ui.page).toBe('options/index.html');
    expect(chromeManifest.options_ui.page).toBe('options/index.html');
    expect(firefoxManifest.permissions).toEqual(['storage', 'activeTab', 'contextMenus']);
    expect(firefoxManifest.background).toEqual({ scripts: ['background/background.js'] });

    // Chrome manifest remains isolated and unaffected
    expect(chromeManifest.browser_specific_settings).toBeUndefined();
    expect(chromeManifest.background).toEqual({
      service_worker: 'background/background.js',
      type: 'module',
    });
  });

  it('safeD3SelectionHtml never assigns innerHTML and renders XSS payloads safely as textContent', () => {
    const xssPayloads = [
      `<script>alert('test')</script>`,
      `<img src=x onerror=alert('test')>`,
      `<svg onload=alert('test')>`,
      `<a href="javascript:alert('test')">Click</a>`,
    ];

    for (const payload of xssPayloads) {
      let innerHtmlSetCount = 0;
      let replacedChildrenCalled = false;
      const mockNode = {
        _text: '',
        set textContent(val: string) {
          this._text = val;
        },
        get textContent() {
          return this._text;
        },
        set innerHTML(_val: string) {
          innerHtmlSetCount += 1;
          throw new Error('innerHTML must never be assigned');
        },
        replaceChildren() {
          replacedChildrenCalled = true;
          this._text = '';
        },
      };

      const selection = {
        each(cb: (this: any, d: unknown, i: number, group: unknown[]) => void) {
          cb.call(mockNode, { payload }, 0, [mockNode]);
          return this;
        },
        node() {
          return mockNode as unknown as Element;
        },
      };

      safeD3SelectionHtml.call(selection, payload);
      expect(innerHtmlSetCount).toBe(0);
      expect(mockNode.textContent).toBe(payload);
      expect(safeD3SelectionHtml.call(selection)).toBe(payload);

      safeD3SelectionHtml.call(selection, (d: { payload: string }) => `Prefix: ${d.payload}`);
      expect(innerHtmlSetCount).toBe(0);
      expect(mockNode.textContent).toBe(`Prefix: ${payload}`);

      safeD3SelectionHtml.call(selection, null);
      expect(innerHtmlSetCount).toBe(0);
      expect(replacedChildrenCalled).toBe(true);
      expect(mockNode.textContent).toBe('');
    }
  });

  it('safeDom utilities reject dangerous URL schemes and avoid innerHTML mutations', () => {
    expect(isSafeHttpUrl('https://example.com/workflow')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:3000')).toBe(true);
    expect(sanitizeHttpUrl('  https://example.com/data  ')).toBe('https://example.com/data');

    expect(isSafeHttpUrl(`javascript:alert('test')`)).toBe(false);
    expect(isSafeHttpUrl(`  JAVASCRIPT:alert(1)`)).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(sanitizeHttpUrl(`javascript:alert('test')`)).toBeNull();

    let innerHtmlTouched = false;
    const mockElObj = {
      _text: 'old',
      set textContent(v: string) {
        this._text = v;
      },
      get textContent(): string {
        return this._text;
      },
      set innerHTML(_v: string) {
        innerHtmlTouched = true;
      },
      replaceChildren() {
        this._text = '';
      },
    };
    const mockEl = mockElObj as unknown as Element;

    setElementTextSafely(mockEl, `<img src=x onerror=alert('test')>`);
    expect(innerHtmlTouched).toBe(false);
    expect(mockEl.textContent).toBe(`<img src=x onerror=alert('test')>`);
    expect(sanitizeTextContent(null)).toBe('');

    clearElementSafely(mockEl);
    expect(innerHtmlTouched).toBe(false);
    expect(mockEl.textContent).toBe('');
  });

  it('React JSX safely escapes malicious workflow labels, descriptions, and links', () => {
    const payloads = [
      `<script>alert('test')</script>`,
      `<img src=x onerror=alert('test')>`,
      `<svg onload=alert('test')>`,
      `<a href="javascript:alert('test')">Click</a>`,
    ];

    for (const payload of payloads) {
      const html = renderToStaticMarkup(
        React.createElement(
          'div',
          { 'data-testid': 'node-card' },
          React.createElement('span', { className: 'label' }, payload),
          React.createElement('p', { className: 'desc' }, `Imported: ${payload}`)
        )
      );

      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img ');
      expect(html).not.toContain('<svg ');
      expect(html).not.toContain('href="javascript:');
      expect(html).toContain('&lt;');
    }

    // Legitimate workflow labels still render cleanly
    const validHtml = renderToStaticMarkup(
      React.createElement('span', null, 'Extract Product Table (Page 1)')
    );
    expect(validHtml).toBe('<span>Extract Product Table (Page 1)</span>');
  });

  it('verifyExtensionBuild flags compiled JS containing dynamic innerHTML assignments', () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quickflow-innerhtml-check-'));
    tempDirs.push(rootDir);

    const ffDir = path.join(rootDir, 'firefox-dist');
    fs.mkdirSync(path.join(ffDir, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(ffDir, 'background'), { recursive: true });
    fs.mkdirSync(path.join(ffDir, 'content'), { recursive: true });
    fs.mkdirSync(path.join(ffDir, 'popup'), { recursive: true });
    fs.mkdirSync(path.join(ffDir, 'options'), { recursive: true });
    fs.mkdirSync(path.join(ffDir, 'icons'), { recursive: true });

    fs.writeFileSync(path.join(rootDir, 'package.json'), JSON.stringify({ name: 'quickflow', version: '1.0.0' }));
    fs.writeFileSync(path.join(ffDir, 'assets', 'app.js'), 'function f(e,n){e.innerHTML=n}');
    fs.writeFileSync(path.join(ffDir, 'assets', 'popup.js'), 'console.log("ok")');
    fs.writeFileSync(path.join(ffDir, 'assets', 'app.css'), 'body{}');
    fs.writeFileSync(path.join(ffDir, 'background', 'background.js'), 'console.log("bg")');
    fs.writeFileSync(path.join(ffDir, 'content', 'content.js'), 'console.log("ct")');
    fs.writeFileSync(path.join(ffDir, 'icons', 'icon-16.png'), '16');
    fs.writeFileSync(path.join(ffDir, 'icons', 'icon-48.png'), '48');
    fs.writeFileSync(path.join(ffDir, 'icons', 'icon-128.png'), '128');
    fs.writeFileSync(
      path.join(ffDir, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="./assets/app.css"></head><body><script type="module" src="./assets/app.js"></script></body></html>'
    );
    fs.writeFileSync(
      path.join(ffDir, 'popup', 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="../assets/app.css"></head><body><script type="module" src="../assets/popup.js"></script></body></html>'
    );
    fs.writeFileSync(
      path.join(ffDir, 'options', 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="../assets/app.css"></head><body><script type="module" src="../assets/app.js"></script></body></html>'
    );
    fs.writeFileSync(
      path.join(ffDir, 'manifest.json'),
      JSON.stringify({
        manifest_version: 3,
        name: 'QuickFlow',
        version: '1.0.0',
        description: 'Firefox build',
        permissions: ['storage', 'activeTab', 'contextMenus'],
        background: { scripts: ['background/background.js'] },
        action: {
          default_popup: 'popup/index.html',
          default_icon: { '16': 'icons/icon-16.png', '48': 'icons/icon-48.png', '128': 'icons/icon-128.png' },
        },
        options_ui: { page: 'options/index.html', open_in_tab: true },
        browser_specific_settings: {
          gecko: {
            id: 'quickflow@automation.dev',
            strict_min_version: '140.0',
            data_collection_permissions: { required: ['none'] },
          },
        },
        icons: { '16': 'icons/icon-16.png', '48': 'icons/icon-48.png', '128': 'icons/icon-128.png' },
      })
    );

    expect(() => verifyExtensionBuild('firefox', { rootDir })).toThrow(
      /Unsafe dynamic HTML insertion detected/i
    );
  });
});
