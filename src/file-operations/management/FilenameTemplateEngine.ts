import { ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import {
  DEFAULT_MAX_FILENAME_LENGTH,
  FilenameTemplateContext,
  GeneratedFilenameResult,
} from './FileManagementTypes';

const RESERVED_WINDOWS_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/g;
const INVALID_FILENAME_CHAR_REGEX = /[<>:"/\\|?*]/g;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function padNum(n: number, width: number): string {
  const safeWidth = Math.max(1, Math.min(10, Math.floor(width)));
  return String(Math.max(0, Math.floor(n))).padStart(safeWidth, '0');
}

export function formatTemplateDate(dateInput: Date | number | undefined, pattern?: string): string {
  const date =
    dateInput instanceof Date
      ? dateInput
      : typeof dateInput === 'number' && Number.isFinite(dateInput)
      ? new Date(dateInput)
      : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;

  const year = String(safeDate.getFullYear());
  const month = pad2(safeDate.getMonth() + 1);
  const day = pad2(safeDate.getDate());
  const hour = pad2(safeDate.getHours());
  const minute = pad2(safeDate.getMinutes());
  const second = pad2(safeDate.getSeconds());

  if (!pattern || pattern === 'YYYY-MM-DD') {
    return `${year}-${month}-${day}`;
  }
  if (pattern === 'HH-mm-ss') {
    return `${hour}-${minute}-${second}`;
  }

  return pattern
    .replace(/YYYY/g, year)
    .replace(/MM/g, month)
    .replace(/DD/g, day)
    .replace(/HH/g, hour)
    .replace(/mm/g, minute)
    .replace(/ss/g, second);
}

export function sanitizeFilenameSegment(
  raw: string,
  options: { replaceInvalid?: boolean; caseStyle?: 'preserve' | 'lowercase' | 'kebab' | 'snake' } = {}
): string {
  const replaceInvalid = options.replaceInvalid !== false;
  let value = String(raw ?? '')
    .normalize('NFKC')
    .replace(CONTROL_CHAR_REGEX, '');

  if (replaceInvalid) {
    value = value.replace(INVALID_FILENAME_CHAR_REGEX, '_');
  } else {
    value = value.replace(INVALID_FILENAME_CHAR_REGEX, '');
  }

  value = value.replace(/\.\.+/g, '_');
  value = value.replace(/\s+/g, ' ').trim();
  value = value.replace(/^[.\s]+|[.\s]+$/g, '');

  if (options.caseStyle === 'lowercase') {
    value = value.toLowerCase();
  } else if (options.caseStyle === 'kebab') {
    value = value
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  } else if (options.caseStyle === 'snake') {
    value = value
      .toLowerCase()
      .replace(/[\s-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  const upperStem = value.split('.')[0].toUpperCase();
  if (RESERVED_WINDOWS_NAMES.has(upperStem)) {
    value = `file_${value}`;
  }

  return value;
}

export function splitFilenameAndExtension(filename: string): {
  baseName: string;
  extension: string;
} {
  const trimmed = String(filename || '').trim();
  if (!trimmed) return { baseName: '', extension: '' };
  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  const leaf = lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed;
  const dotIdx = leaf.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === leaf.length - 1) {
    return { baseName: leaf, extension: '' };
  }
  return {
    baseName: leaf.slice(0, dotIdx),
    extension: leaf.slice(dotIdx + 1).replace(/[^A-Za-z0-9]/g, '').toLowerCase(),
  };
}

export function sanitizeSubfolderPath(rawSubfolder?: string): {
  valid: boolean;
  subfolder?: string;
  error?: string;
} {
  if (typeof rawSubfolder !== 'string' || !rawSubfolder.trim()) {
    return { valid: true, subfolder: undefined };
  }
  const normalized = rawSubfolder.trim().replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) || normalized.includes('\0')) {
    return { valid: false, error: 'Subfolder cannot be an absolute path or drive-qualified path.' };
  }
  const segments = normalized.split('/').filter(Boolean);
  const safeSegments: string[] = [];
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.includes('..')) {
      return { valid: false, error: 'Subfolder path traversal ("..") is not permitted.' };
    }
    const cleanSeg = sanitizeFilenameSegment(seg);
    if (!cleanSeg) {
      return { valid: false, error: `Invalid subfolder segment "${seg}".` };
    }
    safeSegments.push(cleanSeg);
  }
  return {
    valid: true,
    subfolder: safeSegments.length > 0 ? safeSegments.join('/') : undefined,
  };
}

function getNestedVariableValue(variables: Record<string, unknown> | undefined, path: string): unknown {
  if (!variables || !path) return undefined;
  if (Object.prototype.hasOwnProperty.call(variables, path)) {
    return variables[path];
  }
  const parts = path.split('.');
  let current: unknown = variables;
  for (const part of parts) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function truncateUnicodeSafe(str: string, maxUnits: number): string {
  if (str.length <= maxUnits) return str;
  const chars = Array.from(str);
  let out = '';
  for (const ch of chars) {
    if (out.length + ch.length > maxUnits) break;
    out += ch;
  }
  return out;
}

export function validateFilenameTemplate(template: string): {
  valid: boolean;
  error?: string;
} {
  if (typeof template !== 'string' || !template.trim()) {
    return { valid: false, error: 'Filename template must be a non-empty string.' };
  }

  let scanIdx = 0;
  while (scanIdx < template.length) {
    const openIdx = template.indexOf('{{', scanIdx);
    const closeIdx = template.indexOf('}}', scanIdx);
    if (closeIdx !== -1 && (openIdx === -1 || closeIdx < openIdx)) {
      return { valid: false, error: 'Filename template contains an unexpected closing "}}".' };
    }
    if (openIdx === -1) break;
    const matchingClose = template.indexOf('}}', openIdx + 2);
    if (matchingClose === -1) {
      return { valid: false, error: 'Filename template contains an unclosed "{{" token.' };
    }
    const nextOpen = template.indexOf('{{', openIdx + 2);
    if (nextOpen !== -1 && nextOpen < matchingClose) {
      return { valid: false, error: 'Filename template cannot contain nested "{{" tokens.' };
    }
    const tokenExpr = template.slice(openIdx + 2, matchingClose).trim();
    if (!tokenExpr) {
      return { valid: false, error: 'Empty "{{}}" placeholder in filename template.' };
    }
    if (
      /[()[\];=<>!]/.test(tokenExpr) ||
      /\b(function|return|eval|window|document|globalThis)\b/i.test(tokenExpr)
    ) {
      return {
        valid: false,
        error: `Unsafe expression syntax in template token "{{${tokenExpr}}}". Only static tokens and variable names are supported.`,
      };
    }
    scanIdx = matchingClose + 2;
  }

  return { valid: true };
}

/**
 * Pure, safe filename template evaluator.
 * Uses strict token parsing (NO eval, NO new Function, NO arbitrary expressions).
 */
export class FilenameTemplateEngine {
  render(
    template: string,
    context: FilenameTemplateContext = {},
    options: {
      subfolder?: string;
      counterPadWidth?: number;
      maxLength?: number;
      caseStyle?: 'preserve' | 'lowercase' | 'kebab' | 'snake';
      sanitizeInvalidChars?: boolean;
    } = {}
  ): GeneratedFilenameResult {
    const warnings: string[] = [];
    const tokensUsed: string[] = [];

    const validation = validateFilenameTemplate(template);
    if (!validation.valid) {
      throw new ExecutionActionError('INVALID_TEMPLATE', validation.error || 'Invalid filename template.');
    }

    const baseSplit = splitFilenameAndExtension(context.baseFilename || 'download');
    const resolvedBase = sanitizeFilenameSegment(baseSplit.baseName || 'download') || 'download';
    const rawExt =
      (context.extension ?? baseSplit.extension ?? '')
        .replace(/^\.+/, '')
        .replace(/[^A-Za-z0-9]/g, '')
        .toLowerCase();

    const dateObj =
      context.date instanceof Date
        ? context.date
        : typeof context.date === 'number'
        ? new Date(context.date)
        : new Date();
    const safeDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
    const timestampSec = String(Math.floor(safeDate.getTime() / 1000));
    const workflowName = sanitizeFilenameSegment(context.workflowName || 'workflow') || 'workflow';
    const workflowId = sanitizeFilenameSegment(context.workflowId || 'wf') || 'wf';
    const counter = typeof context.counter === 'number' && Number.isFinite(context.counter) ? context.counter : 1;
    const defaultPad = typeof options.counterPadWidth === 'number' ? options.counterPadWidth : 1;

    const renderedRaw = template.replace(/\{\{([^{}]+)\}\}/g, (_match, rawToken: string) => {
      const tokenExpr = rawToken.trim();
      if (!tokenExpr) {
        throw new ExecutionActionError('INVALID_TEMPLATE', 'Empty "{{}}" placeholder in filename template.');
      }

      if (/[()[\];=<>!]/.test(tokenExpr) || /\b(function|return|eval|window|document|globalThis)\b/i.test(tokenExpr)) {
        throw new ExecutionActionError(
          'INVALID_TEMPLATE',
          `Unsafe expression syntax in template token "{{${tokenExpr}}}". Only static tokens and variable names are supported.`
        );
      }

      const colonIdx = tokenExpr.indexOf(':');
      const tokenName = (colonIdx >= 0 ? tokenExpr.slice(0, colonIdx) : tokenExpr).trim();
      const tokenArg = colonIdx >= 0 ? tokenExpr.slice(colonIdx + 1).trim() : undefined;
      tokensUsed.push(tokenExpr);

      switch (tokenName) {
        case 'filename':
          return resolvedBase;
        case 'extension':
          return rawExt;
        case 'date':
          return formatTemplateDate(safeDate, tokenArg || 'YYYY-MM-DD');
        case 'time':
          return formatTemplateDate(safeDate, tokenArg || 'HH-mm-ss');
        case 'timestamp':
          return tokenArg === 'ms' ? String(safeDate.getTime()) : timestampSec;
        case 'workflowName':
          return workflowName;
        case 'workflowId':
          return workflowId;
        case 'counter': {
          const width = tokenArg ? Number(tokenArg) : defaultPad;
          return Number.isFinite(width) && width >= 1 ? padNum(counter, width) : padNum(counter, defaultPad);
        }
        default: {
          const val = getNestedVariableValue(context.variables, tokenName);
          if (val === undefined || val === null) {
            warnings.push(`Variable token "{{${tokenName}}}" had no value; substituted empty string.`);
            return '';
          }
          if (typeof val === 'object') {
            warnings.push(`Variable token "{{${tokenName}}}" resolved to an object; coerced to JSON summary.`);
            return sanitizeFilenameSegment(JSON.stringify(val)).slice(0, 64);
          }
          return String(val);
        }
      }
    });

    // Block path traversal inside rendered filename directly
    if (renderedRaw.includes('..') || renderedRaw.includes('/') || renderedRaw.includes('\\')) {
      if (renderedRaw.includes('..')) {
        throw new ExecutionActionError(
          'INVALID_FILENAME',
          'Generated filename resolved to an unsafe path traversal sequence ("..").'
        );
      }
    }

    // Separate extension if present in template output
    let outputBase = renderedRaw;
    let outputExt = rawExt;
    const templateSplit = splitFilenameAndExtension(renderedRaw);
    if (templateSplit.extension) {
      outputBase = templateSplit.baseName;
      outputExt = templateSplit.extension;
    } else if (!rawExt && templateSplit.baseName) {
      outputBase = templateSplit.baseName;
    }

    // Remove trailing dots left when extension was empty (e.g. "{{filename}}.{{extension}}")
    outputBase = outputBase.replace(/\.+$/g, '');

    let cleanBase = sanitizeFilenameSegment(outputBase, {
      replaceInvalid: options.sanitizeInvalidChars !== false,
      caseStyle: options.caseStyle || 'preserve',
    });
    if (!cleanBase) {
      cleanBase = 'file';
      warnings.push('Template output sanitized to empty stem; defaulted to "file".');
    }

    const maxLen = Math.max(16, Math.min(240, Math.floor(options.maxLength ?? DEFAULT_MAX_FILENAME_LENGTH)));
    const extSuffix = outputExt ? `.${outputExt}` : '';
    const maxStemLen = Math.max(8, maxLen - extSuffix.length);
    let truncated = false;
    if (cleanBase.length > maxStemLen) {
      cleanBase = truncateUnicodeSafe(cleanBase, maxStemLen).replace(/[.\s_-]+$/g, '') || 'file';
      truncated = true;
      warnings.push(`Filename exceeded ${maxLen} characters and was safely truncated.`);
    }

    const finalFilename = `${cleanBase}${extSuffix}`;

    const subfolderCheck = sanitizeSubfolderPath(options.subfolder);
    if (!subfolderCheck.valid) {
      throw new ExecutionActionError('INVALID_FILENAME', subfolderCheck.error || 'Invalid subfolder path.');
    }

    const relativePath = subfolderCheck.subfolder
      ? `${subfolderCheck.subfolder}/${finalFilename}`
      : finalFilename;

    return {
      filename: finalFilename,
      baseName: cleanBase,
      extension: outputExt,
      subfolder: subfolderCheck.subfolder,
      relativePath,
      tokensUsed,
      truncated,
      warnings,
    };
  }
}
