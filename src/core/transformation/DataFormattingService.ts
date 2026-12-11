import { parseFieldList } from '../extraction/DuplicateDetectionService';
import {
  ColumnMappingRule,
  ConvertDataTypesConfig,
  DataConversionTargetType,
  ExtractTextPatternsConfig,
  FormatDatesConfig,
  FormatNumbersConfig,
  InlineColumnTransform,
  MapColumnsConfig,
  ReplaceTextConfig,
} from '../workflow/schema';
import { TransformationServiceResult } from './DataCleaningService';
import {
  cloneSafeData,
  compileSafeRegex,
  DataTransformationError,
  decodeSafeHtmlEntities,
  FORBIDDEN_PATH_KEYS,
  hasSafePath,
  MAX_REGEX_MATCHES,
  MAX_TRANSFORMATION_RECORDS,
  readSafePath,
  safeResolveUrl,
  stripHtmlTagsSafe,
  throwIfAborted,
  writeSafePath,
} from './SafePathAndRegex';

const PATTERN_PRESETS: Record<'emails' | 'urls' | 'numbers', string> = {
  emails: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',
  urls: 'https?:\\/\\/[^\\s"\'<>]+',
  numbers: '-?\\d+(?:\\.\\d+)?',
};

function localeUsesCommaDecimal(locale: string): boolean {
  try {
    const parts = new Intl.NumberFormat(locale || 'en-US').formatToParts(1.5);
    return parts.find((p) => p.type === 'decimal')?.value === ',';
  } catch {
    return false;
  }
}

export function parseNumberStrict(raw: unknown, locale = 'en-US'): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      throw new DataTransformationError('INVALID_NUMBER', 'Numeric value cannot be NaN or Infinity.');
    }
    return raw;
  }
  if (typeof raw !== 'string') {
    throw new DataTransformationError(
      'INVALID_NUMBER',
      `Cannot parse non-numeric value (${typeof raw}) as a number.`
    );
  }
  let cleaned = raw.trim().replace(/[\s\u00A0$€£¥%]/g, '');
  if (!cleaned) {
    throw new DataTransformationError('INVALID_NUMBER', 'Cannot parse empty string as a number.');
  }

  const commaDecimal = localeUsesCommaDecimal(locale);
  if (commaDecimal && cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (commaDecimal && /\d\.\d{3},\d+/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    throw new DataTransformationError('INVALID_NUMBER', `Invalid numeric format "${raw}".`);
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    throw new DataTransformationError('INVALID_NUMBER', `Number "${raw}" is out of finite range.`);
  }
  return parsed;
}

function validateCalendarParts(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): Date {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    throw new DataTransformationError(
      'INVALID_DATE',
      `Calendar date components out of range: ${year}-${month}-${day} ${hour}:${minute}:${second}.`
    );
  }
  const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    throw new DataTransformationError(
      'INVALID_DATE',
      `Non-existent calendar date: ${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}.`
    );
  }
  return d;
}

export function parseDateExplicit(
  raw: unknown,
  inputFormat: FormatDatesConfig['inputFormat']
): Date {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      throw new DataTransformationError('INVALID_DATE', 'Invalid Date object.');
    }
    return new Date(raw.getTime());
  }

  if (inputFormat === 'timestamp_ms') {
    const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
    if (!Number.isFinite(n)) {
      throw new DataTransformationError('INVALID_DATE', `Invalid timestamp_ms value "${String(raw)}".`);
    }
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) {
      throw new DataTransformationError('INVALID_DATE', `Invalid timestamp_ms value "${String(raw)}".`);
    }
    return d;
  }

  if (inputFormat === 'timestamp_s') {
    const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
    if (!Number.isFinite(n)) {
      throw new DataTransformationError('INVALID_DATE', `Invalid timestamp_s value "${String(raw)}".`);
    }
    const d = new Date(n * 1000);
    if (Number.isNaN(d.getTime())) {
      throw new DataTransformationError('INVALID_DATE', `Invalid timestamp_s value "${String(raw)}".`);
    }
    return d;
  }

  if (typeof raw !== 'string' || !raw.trim()) {
    throw new DataTransformationError('INVALID_DATE', `Empty or non-string date value "${String(raw)}".`);
  }
  const str = raw.trim();

  if (inputFormat === 'yyyy-mm-dd') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!m) {
      throw new DataTransformationError('INVALID_DATE', `Date "${str}" does not match explicit YYYY-MM-DD format.`);
    }
    return validateCalendarParts(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  if (inputFormat === 'dd/mm/yyyy') {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
    if (!m) {
      throw new DataTransformationError('INVALID_DATE', `Date "${str}" does not match explicit DD/MM/YYYY format.`);
    }
    return validateCalendarParts(Number(m[3]), Number(m[2]), Number(m[1]));
  }

  if (inputFormat === 'mm/dd/yyyy') {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
    if (!m) {
      throw new DataTransformationError('INVALID_DATE', `Date "${str}" does not match explicit MM/DD/YYYY format.`);
    }
    return validateCalendarParts(Number(m[3]), Number(m[1]), Number(m[2]));
  }

  if (inputFormat === 'yyyy-mm-dd_hh_mm_ss') {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(str);
    if (!m) {
      throw new DataTransformationError(
        'INVALID_DATE',
        `Date "${str}" does not match explicit YYYY-MM-DD HH:mm:ss format.`
      );
    }
    return validateCalendarParts(
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      m[6] ? Number(m[6]) : 0
    );
  }

  // ISO 8601 strict check (YYYY-MM-DD or YYYY-MM-DDTHH:mm...)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(
    str
  );
  if (!isoMatch) {
    throw new DataTransformationError('INVALID_DATE', `Date "${str}" is not valid ISO 8601 format.`);
  }
  validateCalendarParts(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    throw new DataTransformationError('INVALID_DATE', `Invalid ISO 8601 date "${str}".`);
  }
  return parsed;
}

export function formatParsedDate(
  date: Date,
  outputFormat: FormatDatesConfig['outputFormat'],
  timezone: string,
  locale: string
): string | number {
  if (outputFormat === 'timestamp_ms') {
    return date.getTime();
  }
  if (outputFormat === 'iso') {
    return date.toISOString();
  }

  const tz = timezone?.trim() || 'UTC';
  const loc = locale?.trim() || 'en-US';

  const getZonedParts = (): Record<string, string> => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const out: Record<string, string> = {};
    for (const part of formatter.formatToParts(date)) {
      if (part.type !== 'literal') out[part.type] = part.value;
    }
    return out;
  };

  if (outputFormat === 'date_only') {
    const p = getZonedParts();
    return `${p.year}-${p.month}-${p.day}`;
  }
  if (outputFormat === 'time_only') {
    const p = getZonedParts();
    const hour = p.hour === '24' ? '00' : p.hour;
    return `${hour}:${p.minute}:${p.second}`;
  }
  if (outputFormat === 'datetime') {
    const p = getZonedParts();
    const hour = p.hour === '24' ? '00' : p.hour;
    return `${p.year}-${p.month}-${p.day} ${hour}:${p.minute}:${p.second}`;
  }
  // long_date
  return new Intl.DateTimeFormat(loc, {
    timeZone: tz,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function convertExplicitValue(
  raw: unknown,
  targetType: DataConversionTargetType,
  emptyPolicy: 'keep_null' | 'use_default' | 'fail',
  strictValidation: boolean
): unknown {
  const isEmpty = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
  if (targetType === 'null') {
    return null;
  }

  if (isEmpty && targetType !== 'string') {
    if (emptyPolicy === 'keep_null') return null;
    if (emptyPolicy === 'fail') {
      throw new DataTransformationError(
        'UNSUPPORTED_CONVERSION',
        `Cannot convert empty value to "${targetType}" under strict empty policy.`
      );
    }
    // use_default
    switch (targetType) {
      case 'number':
      case 'integer':
        return 0;
      case 'boolean':
        return false;
      case 'array':
        return [];
      case 'object':
        return {};
      default:
        return '';
    }
  }

  switch (targetType) {
    case 'string':
      if (raw === null || raw === undefined) return '';
      if (typeof raw === 'object') return JSON.stringify(raw);
      return String(raw);
    case 'number':
      return parseNumberStrict(raw);
    case 'integer': {
      const n = parseNumberStrict(raw);
      if (strictValidation && !Number.isInteger(n)) {
        return Math.trunc(n);
      }
      return Math.trunc(n);
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'number') {
        if (raw === 1) return true;
        if (raw === 0) return false;
        if (strictValidation) {
          throw new DataTransformationError('UNSUPPORTED_CONVERSION', `Ambiguous numeric boolean value "${raw}".`);
        }
        return raw !== 0;
      }
      const norm = String(raw).trim().toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(norm)) return true;
      if (['false', '0', 'no', 'off'].includes(norm)) return false;
      throw new DataTransformationError(
        'UNSUPPORTED_CONVERSION',
        `Cannot explicitly convert "${String(raw)}" to boolean.`
      );
    }
    case 'array': {
      if (Array.isArray(raw)) return cloneSafeData(raw);
      if (typeof raw === 'string') {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return cloneSafeData(parsed);
        } catch {
          throw new DataTransformationError(
            'UNSUPPORTED_CONVERSION',
            'String value is not valid JSON array.'
          );
        }
      }
      throw new DataTransformationError('UNSUPPORTED_CONVERSION', 'Value cannot be converted to array.');
    }
    case 'object': {
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) return cloneSafeData(raw);
      if (typeof raw === 'string') {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return cloneSafeData(parsed);
          }
        } catch {
          throw new DataTransformationError(
            'UNSUPPORTED_CONVERSION',
            'String value is not valid JSON object.'
          );
        }
      }
      throw new DataTransformationError('UNSUPPORTED_CONVERSION', 'Value cannot be converted to object.');
    }
    default:
      throw new DataTransformationError(
        'UNSUPPORTED_CONVERSION',
        `Unsupported conversion target "${String(targetType)}".`
      );
  }
}

function applyInlineTransform(
  val: unknown,
  transform: InlineColumnTransform,
  baseUrl?: string
): unknown {
  if (val === null || val === undefined) return val;
  switch (transform) {
    case 'none':
      return val;
    case 'trim':
      return typeof val === 'string' ? val.trim() : String(val).trim();
    case 'collapse_whitespace':
      return String(val).replace(/\s+/g, ' ').trim();
    case 'lowercase':
      return String(val).toLowerCase();
    case 'uppercase':
      return String(val).toUpperCase();
    case 'titlecase':
      return String(val).replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    case 'keep_text':
      return decodeSafeHtmlEntities(stripHtmlTagsSafe(String(val))).replace(/\s+/g, ' ').trim();
    case 'resolve_url':
      return safeResolveUrl(String(val), baseUrl);
    case 'to_number':
      return parseNumberStrict(val);
    case 'to_integer':
      return Math.trunc(parseNumberStrict(val));
    case 'to_boolean':
      return convertExplicitValue(val, 'boolean', 'keep_null', true);
    case 'to_string':
      return typeof val === 'object' ? JSON.stringify(val) : String(val);
    default:
      return val;
  }
}

export class DataFormattingService {
  formatNumbers(
    input: unknown,
    cfg: FormatNumbersConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const fields = parseFieldList(cfg.targetFields);
    const decimals = Math.min(10, Math.max(0, Math.floor(cfg.decimals ?? 2)));
    const locale = cfg.locale?.trim() || 'en-US';
    const formatterOpts: Intl.NumberFormatOptions = {
      style: cfg.style || 'decimal',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: cfg.useGrouping !== false,
    };
    if (formatterOpts.style === 'currency') {
      formatterOpts.currency = (cfg.currencyCode || 'USD').trim().toUpperCase();
    }
    const formatter = new Intl.NumberFormat(locale, formatterOpts);
    let modifiedCount = 0;

    const formatSingle = (val: unknown): unknown => {
      if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
        if (cfg.invalidValueBehavior === 'fail') {
          throw new DataTransformationError('INVALID_NUMBER', 'Empty value encountered during number formatting.');
        }
        return cfg.invalidValueBehavior === 'null' ? null : val;
      }
      try {
        const num = parseNumberStrict(val, locale);
        const formattedCore = formatter.format(num);
        modifiedCount++;
        return `${cfg.prefix || ''}${formattedCore}${cfg.suffix || ''}`;
      } catch (err) {
        if (cfg.invalidValueBehavior === 'fail') throw err;
        return cfg.invalidValueBehavior === 'null' ? null : val;
      }
    };

    const transformRecord = (rec: unknown): unknown => {
      if (typeof rec === 'number' || typeof rec === 'string') return formatSingle(rec);
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return rec;
      let next = cloneSafeData(rec as Record<string, unknown>);
      const targets =
        fields.length > 0
          ? fields
          : Object.keys(next).filter((k) => !FORBIDDEN_PATH_KEYS.has(k));

      for (const path of targets) {
        if (!hasSafePath(next, path)) continue;
        const raw = readSafePath(next, path);
        if (cfg.keepOriginalField) {
          const origName = `${path}${cfg.originalSuffix || '_raw'}`;
          next = writeSafePath(next, origName, raw, { overwrite: true });
        }
        next = writeSafePath(next, path, formatSingle(raw), { overwrite: true });
      }
      return next;
    };

    if (typeof input === 'number' || typeof input === 'string') {
      const out = formatSingle(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Formatted number value`,
      };
    }

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return transformRecord(item);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount, removedCount: 0 },
        summary: `Formatted numbers across ${out.length} record(s)`,
      };
    }

    if (input && typeof input === 'object') {
      const out = transformRecord(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Formatted object number fields`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Format Numbers expects a number, string, object, or record array.'
    );
  }

  formatDates(
    input: unknown,
    cfg: FormatDatesConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const fields = parseFieldList(cfg.targetFields);
    let modifiedCount = 0;

    const formatSingle = (val: unknown): unknown => {
      if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
        if (cfg.invalidDateBehavior === 'fail') {
          throw new DataTransformationError('INVALID_DATE', 'Empty date value encountered.');
        }
        return cfg.invalidDateBehavior === 'null' ? null : val;
      }
      try {
        const parsed = parseDateExplicit(val, cfg.inputFormat || 'iso');
        modifiedCount++;
        return formatParsedDate(
          parsed,
          cfg.outputFormat || 'date_only',
          cfg.timezone || 'UTC',
          cfg.locale || 'en-US'
        );
      } catch (err) {
        if (cfg.invalidDateBehavior === 'fail') throw err;
        return cfg.invalidDateBehavior === 'null' ? null : val;
      }
    };

    const transformRecord = (rec: unknown): unknown => {
      if (typeof rec === 'string' || typeof rec === 'number' || rec instanceof Date) {
        return formatSingle(rec);
      }
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return rec;
      let next = cloneSafeData(rec as Record<string, unknown>);
      const targets =
        fields.length > 0
          ? fields
          : Object.keys(next).filter((k) => !FORBIDDEN_PATH_KEYS.has(k));

      for (const path of targets) {
        if (!hasSafePath(next, path)) continue;
        const raw = readSafePath(next, path);
        next = writeSafePath(next, path, formatSingle(raw), { overwrite: true });
      }
      return next;
    };

    if (typeof input === 'string' || typeof input === 'number' || input instanceof Date) {
      const out = formatSingle(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Formatted date (${cfg.inputFormat} → ${cfg.outputFormat})`,
      };
    }

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return transformRecord(item);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount, removedCount: 0 },
        summary: `Formatted dates across ${out.length} record(s)`,
      };
    }

    if (input && typeof input === 'object') {
      const out = transformRecord(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Formatted object date fields`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Format Dates expects a date string, timestamp, object, or record array.'
    );
  }

  replaceText(
    input: unknown,
    cfg: ReplaceTextConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const fields = parseFieldList(cfg.targetFields);
    const replaceWith = cfg.replaceWith ?? '';

    const compileMatcher = (): RegExp => {
      if (cfg.matchMode === 'regex') {
        const flags = Array.from(
          new Set(
            `${cfg.replaceAll ? 'g' : ''}${cfg.caseSensitive ? '' : 'i'}${cfg.regexFlags || ''}`.split('')
          )
        ).join('');
        return compileSafeRegex(cfg.searchPattern, flags);
      }
      const escaped = cfg.searchPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const flags = `${cfg.replaceAll ? 'g' : ''}${cfg.caseSensitive ? '' : 'i'}`;
      return new RegExp(escaped, flags);
    };

    const matcher = compileMatcher();
    let modifiedCount = 0;

    const replaceInStr = (val: string): string => {
      const next = val.replace(matcher, replaceWith);
      if (next !== val) modifiedCount++;
      return next;
    };

    const transformRecord = (rec: unknown): unknown => {
      if (typeof rec === 'string') return replaceInStr(rec);
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return rec;
      let next = cloneSafeData(rec as Record<string, unknown>);
      const targets =
        fields.length > 0
          ? fields
          : Object.keys(next).filter((k) => !FORBIDDEN_PATH_KEYS.has(k));

      for (const path of targets) {
        const val = readSafePath(next, path);
        if (typeof val === 'string') {
          next = writeSafePath(next, path, replaceInStr(val), { overwrite: true });
        }
      }
      return next;
    };

    if (typeof input === 'string') {
      const out = replaceInStr(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Replaced text (${modifiedCount} modification)`,
      };
    }

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return transformRecord(item);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount, removedCount: 0 },
        summary: `Applied text replacement across ${out.length} item(s)`,
      };
    }

    if (input && typeof input === 'object') {
      const out = transformRecord(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Applied text replacement on object`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Replace Text expects a string, array, or object.'
    );
  }

  extractTextPatterns(
    input: unknown,
    cfg: ExtractTextPatternsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const pattern =
      cfg.preset && cfg.preset !== 'custom' ? PATTERN_PRESETS[cfg.preset] : cfg.pattern;
    const rawFlags = cfg.flags || 'gi';
    const flags = cfg.extractAll && !rawFlags.includes('g') ? `${rawFlags}g` : rawFlags;
    const regex = compileSafeRegex(pattern, flags);

    const extractFromString = (text: string): unknown => {
      if (!cfg.extractAll) {
        const singleRx = new RegExp(regex.source, regex.flags.replace('g', ''));
        const m = singleRx.exec(text);
        if (!m) return null;
        if (cfg.includeNamedGroups && m.groups) {
          return cloneSafeData(m.groups);
        }
        const capGroup = cfg.captureGroup;
        if (typeof capGroup === 'string' && capGroup.trim() && m.groups && capGroup in m.groups) {
          return m.groups[capGroup] ?? null;
        }
        const idx = Number(capGroup ?? 0);
        return m[Number.isInteger(idx) && idx >= 0 ? idx : 0] ?? m[0];
      }

      const globalRx = new RegExp(
        regex.source,
        regex.flags.includes('g') ? regex.flags : `${regex.flags}g`
      );
      const matches: unknown[] = [];
      let iterations = 0;
      let m: RegExpExecArray | null;
      while ((m = globalRx.exec(text)) !== null) {
        iterations++;
        if (iterations > MAX_REGEX_MATCHES) break;
        if (cfg.includeNamedGroups && m.groups) {
          matches.push(cloneSafeData(m.groups));
        } else {
          const capGroup = cfg.captureGroup;
          if (typeof capGroup === 'string' && capGroup.trim() && m.groups && capGroup in m.groups) {
            matches.push(m.groups[capGroup] ?? '');
          } else {
            const idx = Number(capGroup ?? 0);
            matches.push(m[Number.isInteger(idx) && idx >= 0 ? idx : 0] ?? m[0]);
          }
        }
        if (m[0] === '') {
          globalRx.lastIndex++;
        }
      }
      return matches;
    };

    if (typeof input === 'string') {
      const res = extractFromString(input);
      const count = Array.isArray(res) ? res.length : res !== null ? 1 : 0;
      return {
        data: res,
        stats: { inputCount: 1, outputCount: count, modifiedCount: count, removedCount: 0 },
        summary: `Extracted ${count} pattern match(es)`,
      };
    }

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }

      if (cfg.outputMode === 'attach_to_records') {
        const outField = (cfg.outputFieldName || 'matches').trim();
        const out = input.map((rec, idx) => {
          if (idx % 500 === 0) throwIfAborted(signal);
          if (typeof rec === 'string') {
            return { source: rec, [outField]: extractFromString(rec) };
          }
          if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
            const text =
              cfg.sourceField && cfg.sourceField.trim()
                ? String(readSafePath(rec, cfg.sourceField.trim()) ?? '')
                : JSON.stringify(rec);
            return writeSafePath(
              cloneSafeData(rec as Record<string, unknown>),
              outField,
              extractFromString(text),
              { overwrite: true }
            );
          }
          return rec;
        });
        return {
          data: out,
          stats: { inputCount: input.length, outputCount: out.length, modifiedCount: out.length, removedCount: 0 },
          summary: `Attached extracted patterns across ${out.length} record(s)`,
        };
      }

      // outputMode === 'matches' -> flatten all matches into an array
      const collected: unknown[] = [];
      for (let i = 0; i < input.length; i++) {
        if (i % 500 === 0) throwIfAborted(signal);
        const rec = input[i];
        const text =
          typeof rec === 'string'
            ? rec
            : rec && typeof rec === 'object' && cfg.sourceField?.trim()
            ? String(readSafePath(rec, cfg.sourceField.trim()) ?? '')
            : typeof rec === 'object' && rec !== null
            ? JSON.stringify(rec)
            : String(rec ?? '');
        const extracted = extractFromString(text);
        if (Array.isArray(extracted)) {
          collected.push(...extracted);
        } else if (extracted !== null) {
          collected.push(extracted);
        }
      }
      return {
        data: collected,
        stats: {
          inputCount: input.length,
          outputCount: collected.length,
          modifiedCount: collected.length,
          removedCount: 0,
        },
        summary: `Extracted ${collected.length} pattern match(es) from ${input.length} item(s)`,
      };
    }

    if (input && typeof input === 'object') {
      const text = cfg.sourceField?.trim()
        ? String(readSafePath(input, cfg.sourceField.trim()) ?? '')
        : JSON.stringify(input);
      const extracted = extractFromString(text);
      if (cfg.outputMode === 'attach_to_records') {
        const next = writeSafePath(
          cloneSafeData(input as Record<string, unknown>),
          (cfg.outputFieldName || 'matches').trim(),
          extracted,
          { overwrite: true }
        );
        return {
          data: next,
          stats: { inputCount: 1, outputCount: 1, modifiedCount: 1, removedCount: 0 },
          summary: `Attached pattern match(es) to object`,
        };
      }
      return {
        data: extracted,
        stats: {
          inputCount: 1,
          outputCount: Array.isArray(extracted) ? extracted.length : extracted ? 1 : 0,
          modifiedCount: 1,
          removedCount: 0,
        },
        summary: `Extracted pattern match(es) from object`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Extract Text Patterns expects a string, object, or record array.'
    );
  }

  convertDataTypes(
    input: unknown,
    cfg: ConvertDataTypesConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const rules = cfg.rules || [];
    const emptyPolicy = cfg.emptyValuePolicy || 'keep_null';
    const strict = cfg.strictValidation !== false;
    let modifiedCount = 0;

    const convertRecord = (rec: unknown): unknown => {
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
        if (rules.length === 1 && (rules[0].field === '.' || rules[0].field === 'value' || !rules[0].field)) {
          modifiedCount++;
          return convertExplicitValue(rec, rules[0].targetType, emptyPolicy, strict);
        }
        throw new DataTransformationError(
          'INVALID_INPUT_TYPE',
          'Convert Data Types expects an object or record array.'
        );
      }
      let next = cloneSafeData(rec as Record<string, unknown>);
      for (const r of rules) {
        const path = r.field.trim();
        if (!hasSafePath(next, path)) continue;
        const raw = readSafePath(next, path);
        if (r.preserveOriginal) {
          const backupPath = (r.originalFieldName || `${path}_raw`).trim();
          next = writeSafePath(next, backupPath, raw, { overwrite: true });
        }
        const converted = convertExplicitValue(raw, r.targetType, emptyPolicy, strict);
        next = writeSafePath(next, path, converted, { overwrite: true });
        modifiedCount++;
      }
      return next;
    };

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((rec, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return convertRecord(rec);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount, removedCount: 0 },
        summary: `Converted types across ${out.length} record(s)`,
      };
    }

    const out = convertRecord(input);
    return {
      data: out,
      stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
      summary: `Converted data types`,
    };
  }

  mapColumns(
    input: unknown,
    cfg: MapColumnsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const mappings: ColumnMappingRule[] = cfg.mappings || [];
    if (mappings.length === 0) {
      throw new DataTransformationError(
        'INVALID_FIELD_MAPPING',
        'Map Columns requires at least one column mapping rule.'
      );
    }

    // Check duplicate output fields upfront
    const seenOutputs = new Set<string>();
    for (const m of mappings) {
      const outField = m.outputField.trim();
      if (seenOutputs.has(outField)) {
        throw new DataTransformationError(
          'DUPLICATE_OUTPUT_FIELD',
          `Duplicate mapped output field "${outField}".`
        );
      }
      seenOutputs.add(outField);
    }

    const mapSingle = (rec: unknown): Record<string, unknown> => {
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
        throw new DataTransformationError(
          'INVALID_INPUT_TYPE',
          'Map Columns expects an object or array of object records.'
        );
      }

      let mapped: Record<string, unknown> = cfg.includeUnmappedFields
        ? cloneSafeData(rec as Record<string, unknown>)
        : {};

      const mappedSourceRoots = new Set<string>();

      for (const rule of mappings) {
        const src = (rule.sourceField || '').trim();
        const out = rule.outputField.trim();
        if (src) mappedSourceRoots.add(src.split('.')[0]);

        const exists = src ? hasSafePath(rec, src) : false;
        let value = exists ? cloneSafeData(readSafePath(rec, src)) : undefined;

        const isMissing =
          value === undefined ||
          value === null ||
          (typeof value === 'string' && value.trim() === '');

        if (isMissing) {
          if (rule.defaultValue !== undefined && rule.defaultValue !== '') {
            value = rule.defaultValue;
          } else if (rule.required) {
            throw new DataTransformationError(
              'INVALID_FIELD_MAPPING',
              `Required column "${src || out}" is missing or empty.`
            );
          } else if (!exists) {
            value = rule.defaultValue ?? '';
          }
        }

        if (rule.transform && rule.transform !== 'none') {
          value = applyInlineTransform(value, rule.transform, rule.baseUrl);
        }

        mapped = writeSafePath(mapped, out, value, {
          overwrite: cfg.overwriteExisting !== false || !cfg.includeUnmappedFields,
        });
      }

      return mapped;
    };

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((rec, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return mapSingle(rec);
      });
      return {
        data: out,
        stats: {
          inputCount: input.length,
          outputCount: out.length,
          modifiedCount: out.length,
          removedCount: 0,
        },
        summary: `Mapped ${mappings.length} column(s) across ${out.length} record(s)`,
      };
    }

    const outObj = mapSingle(input);
    return {
      data: outObj,
      stats: { inputCount: 1, outputCount: 1, modifiedCount: 1, removedCount: 0 },
      summary: `Mapped ${mappings.length} column(s) on object`,
    };
  }
}

export const dataFormattingService = new DataFormattingService();
