import { parseAcceptTokens } from '../../../file-operations/reading/FileMetadataService';
import { FileProcessingError } from '../../../file-operations/reading/FileProcessingErrors';
import { ReadCsvResult, ReadJsonResult, ReadTextResult } from '../../../file-operations/reading/FileTypes';
import type { QuickFlowDownload } from '../../../services/downloads/DownloadTypes';
import {
  GetFileMetadataConfig,
  ParseCsvContentConfig,
  ParseJsonContentConfig,
  ReadCsvFileConfig,
  ReadDownloadedFileConfig,
  ReadJsonFileConfig,
  ReadTextFileConfig,
  SelectFileConfig,
  ValidateFileConfig,
} from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { NodeActionResult, NodeExecutorContext, NodeExecutorFn } from '../types';
import {
  formatVariableForLog,
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
  VariableManager,
} from '../variables';

function getVarManager(ctx: NodeExecutorContext): VariableManager {
  if (ctx.variableManager) return ctx.variableManager;
  const fallback = new VariableManager();
  for (const [k, v] of Object.entries(ctx.context.variables || {})) {
    fallback.setVariable(k, v);
  }
  return fallback;
}

function storeVariable(
  ctx: NodeExecutorContext,
  vm: VariableManager,
  variableName: string | undefined,
  value: unknown,
  explicitType?: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null',
  suppressRawContentLog = false
): void {
  const trimmed = (variableName || '').trim();
  if (!trimmed) return;

  if (!isValidVariableName(trimmed)) {
    throw new ExecutionActionError(
      'INVALID_VARIABLE',
      `Invalid target variable name "${variableName}". Use letters, numbers, and underscores only.`
    );
  }

  const existed = vm.hasVariable(trimmed);
  const entry = vm.setVariable(trimmed, value, {
    type: explicitType,
    sourceNodeId: ctx.node.id,
  });
  ctx.context.variables = vm.toRecord();
  ctx.context.variableEntries = vm.toEntryRecord();

  const displayValue = suppressRawContentLog
    ? summarizeForLog(value)
    : formatVariableForLog(entry.value, entry.sensitive);

  ctx.log(
    'info',
    `Variable ${existed ? 'updated' : 'created'}: "${entry.name}" (${entry.type}) = ${displayValue}`,
    undefined,
    'variable'
  );
}

function summarizeForLog(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return `<text:${value.length} chars>`;
  if (Array.isArray(value)) return `<array:${value.length} items>`;
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    return `<object:${keys.length} keys>`;
  }
  return String(value);
}

function resolveTemplateIfPresent(raw: unknown, vm: VariableManager): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return hasDynamicReferences(trimmed) ? resolveDynamicString(trimmed, vm).trim() : trimmed;
}

function resolveVariableInput(sourceVarExpr: string | undefined, vm: VariableManager, fallbackName: string): unknown {
  const name = (sourceVarExpr || fallbackName).trim();
  if (!name) {
    throw new FileProcessingError('MISSING_VARIABLE', 'Source variable name is required.');
  }
  const cleanName = name.startsWith('{{') && name.endsWith('}}') ? name.slice(2, -2).trim() : name;
  const resolved = vm.resolvePath(cleanName);
  if (!resolved.found) {
    throw new FileProcessingError(
      'MISSING_VARIABLE',
      `Source variable "${cleanName}" does not exist or has no value.`
    );
  }
  return resolved.value;
}

function parseListField(input: string[] | string | undefined): string[] {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : input.split(',');
  return raw.map((s) => String(s).trim()).filter(Boolean);
}

function mapFileError(err: unknown, fallbackCode: ExecutionActionError['code'] = 'FILE_READ_FAILED'): ExecutionActionError {
  if (err instanceof ExecutionActionError) return err;
  return new FileProcessingError(
    fallbackCode,
    err instanceof Error ? err.message : 'File processing failed.'
  );
}

export function createSelectFileExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as SelectFileConfig;
    const vm = getVarManager(ctx);
    const accept = parseAcceptTokens(cfg.acceptedTypes);

    ctx.setStatus('waiting');
    ctx.log(
      'info',
      cfg.promptMessage?.trim()
        ? `Waiting for local file selection: ${cfg.promptMessage}`
        : `Requesting local file selection${accept.length > 0 ? ` (${accept.join(', ')})` : ''}...`,
      undefined,
      'file_reading'
    );

    try {
      const pickerRes = await actions.fileReader.picker.requestExecutionSelection({
        nodeId: ctx.node.id,
        nodeLabel: ctx.node.data.label || 'Select File',
        accept,
        multiple: Boolean(cfg.multiple),
        reason:
          cfg.promptMessage?.trim() ||
          `Select ${cfg.multiple ? 'one or more local files' : 'a local file'} for workflow processing.`,
        signal: ctx.signal,
      });

      ctx.setStatus('running');

      if (pickerRes.cancelled || pickerRes.references.length === 0) {
        if (cfg.required !== false) {
          throw new FileProcessingError(
            'FILE_SELECTION_CANCELLED',
            'File selection was cancelled by the user.'
          );
        }
        storeVariable(ctx, vm, cfg.variableName || 'selectedFile', null, 'null', true);
        if (cfg.filesVariableName) {
          storeVariable(ctx, vm, cfg.filesVariableName, [], 'array', true);
        }
        ctx.log('warning', 'Optional file selection was cancelled; continuing.', undefined, 'file_reading');
        return {
          ok: true,
          summary: 'File selection skipped (optional)',
          data: { cancelled: true, count: 0 },
        };
      }

      const primaryRef = pickerRes.references[0];
      const primaryMeta = actions.fileReader.getMetadata(primaryRef, cfg.acceptedTypes);

      storeVariable(ctx, vm, cfg.variableName || 'selectedFile', primaryRef, 'object', true);
      if (cfg.filesVariableName) {
        storeVariable(ctx, vm, cfg.filesVariableName, pickerRes.references, 'array', true);
      }
      if (cfg.metadataVariableName) {
        storeVariable(ctx, vm, cfg.metadataVariableName, primaryMeta, 'object', true);
      }

      ctx.log(
        'success',
        `Selected "${primaryRef.name}" (${primaryRef.sizeBytes} bytes, ${primaryRef.detectedFormat}) via ${pickerRes.usedApi}.`,
        undefined,
        'file_reading'
      );

      return {
        ok: true,
        summary: `Selected "${primaryRef.name}" (${primaryRef.sizeBytes} bytes)`,
        data: {
          selectedFile: primaryRef,
          count: pickerRes.references.length,
          metadata: primaryMeta,
        },
      };
    } catch (err) {
      ctx.setStatus('running');
      throw mapFileError(err, 'FILE_SELECTION_REQUIRED');
    }
  };
}

export function createReadTextFileExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ReadTextFileConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'selectedFile');

    const result = await actions.fileReader.readTextFile(sourceVal, {
      encoding: cfg.encoding || 'utf-8',
      maxFileSizeBytes:
        typeof cfg.maxFileSizeMb === 'number' && cfg.maxFileSizeMb > 0
          ? cfg.maxFileSizeMb * 1024 * 1024
          : undefined,
      maxChars: typeof cfg.maxChars === 'number' && cfg.maxChars > 0 ? cfg.maxChars : undefined,
      lineEndings: cfg.lineEndings || 'preserve',
      trimWhitespace: Boolean(cfg.trimWhitespace),
      stripBom: cfg.stripBom !== false,
      signal: ctx.signal,
    });

    storeVariable(ctx, vm, cfg.variableName || 'fileText', result.text, 'string', true);
    if (cfg.metadataVariableName) {
      storeVariable(ctx, vm, cfg.metadataVariableName, result.metadata, 'object', true);
    }

    ctx.log(
      'success',
      `Read text file "${result.metadata.name}" (${result.lineCount} lines, ${result.charCount} chars, ${result.encoding.toUpperCase()}).`,
      undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `Read "${result.metadata.name}" (${result.lineCount} lines, ${result.charCount} chars)`,
      data: {
        filename: result.metadata.name,
        encoding: result.encoding,
        lineCount: result.lineCount,
        charCount: result.charCount,
        byteLength: result.byteLength,
        truncated: result.truncated,
        isEmpty: result.isEmpty,
      },
    };
  };
}

export function createReadCsvFileExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ReadCsvFileConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'selectedFile');

    const result = await actions.fileReader.readCsvFile(sourceVal, {
      delimiter: cfg.delimiter || ',',
      customDelimiter: cfg.customDelimiter,
      firstRowHeaders: cfg.firstRowHeaders !== false,
      customHeaders: cfg.customHeaders,
      quoteChar: cfg.quoteChar || '"',
      escapeChar: cfg.escapeChar || '"',
      skipEmptyRows: cfg.skipEmptyRows !== false,
      trimCellValues: Boolean(cfg.trimCellValues),
      maxRows: cfg.maxRows,
      maxFileSizeBytes:
        typeof cfg.maxFileSizeMb === 'number' && cfg.maxFileSizeMb > 0
          ? cfg.maxFileSizeMb * 1024 * 1024
          : undefined,
      outputFormat: cfg.outputFormat || 'objects',
      encoding: cfg.encoding || 'utf-8',
      signal: ctx.signal,
    });

    storeVariable(ctx, vm, cfg.variableName || 'csvRows', result.rows, 'array', true);
    if (cfg.headersVariableName) {
      storeVariable(ctx, vm, cfg.headersVariableName, result.headers, 'array', true);
    }
    if (cfg.metadataVariableName) {
      storeVariable(ctx, vm, cfg.metadataVariableName, result.metadata, 'object', true);
    }

    ctx.log(
      result.warnings.length > 0 ? 'warning' : 'success',
      `Parsed CSV "${result.metadata?.name || 'file'}": ${result.recordCount} row(s), ${result.headers.length} column(s)${result.truncated ? ' (truncated to maxRows)' : ''}.`,
      result.warnings.length > 0 ? result.warnings.map((w) => w.message).slice(0, 5).join(' | ') : undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `CSV "${result.metadata?.name || 'file'}": ${result.recordCount} rows × ${result.headers.length} cols`,
      data: {
        filename: result.metadata?.name,
        headers: result.headers,
        recordCount: result.recordCount,
        truncated: result.truncated,
        warningCount: result.warnings.length,
      },
    };
  };
}

export function createReadJsonFileExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ReadJsonFileConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'selectedFile');
    const resolvedJsonPath = resolveTemplateIfPresent(cfg.jsonPath, vm);

    const result = await actions.fileReader.readJsonFile(sourceVal, {
      jsonPath: resolvedJsonPath || undefined,
      expectedRootType: cfg.expectedRootType || 'any',
      maxDepth: cfg.maxDepth,
      maxFileSizeBytes:
        typeof cfg.maxFileSizeMb === 'number' && cfg.maxFileSizeMb > 0
          ? cfg.maxFileSizeMb * 1024 * 1024
          : undefined,
      encoding: cfg.encoding || 'utf-8',
      signal: ctx.signal,
    });

    const explicitType =
      result.rootType === 'array'
        ? 'array'
        : result.rootType === 'object'
        ? 'object'
        : undefined;
    storeVariable(ctx, vm, cfg.variableName || 'jsonData', result.data, explicitType, true);
    if (cfg.metadataVariableName) {
      storeVariable(ctx, vm, cfg.metadataVariableName, result.metadata, 'object', true);
    }

    ctx.log(
      'success',
      `Parsed JSON "${result.metadata?.name || 'file'}" (${result.rootType}, ${result.topLevelCount} top-level entries, depth ${result.maxDepthObserved}).`,
      undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `JSON "${result.metadata?.name || 'file'}": ${result.rootType} (${result.topLevelCount})`,
      data: {
        filename: result.metadata?.name,
        rootType: result.rootType,
        topLevelCount: result.topLevelCount,
        maxDepthObserved: result.maxDepthObserved,
        extractedFromPath: result.extractedFromPath,
      },
    };
  };
}

export function createParseCsvContentExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ParseCsvContentConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'generatedFile');

    const result = await actions.fileReader.parseCsvContent(sourceVal, {
      delimiter: cfg.delimiter || ',',
      customDelimiter: cfg.customDelimiter,
      firstRowHeaders: cfg.firstRowHeaders !== false,
      customHeaders: cfg.customHeaders,
      quoteChar: cfg.quoteChar || '"',
      escapeChar: cfg.escapeChar || '"',
      skipEmptyRows: cfg.skipEmptyRows !== false,
      trimCellValues: Boolean(cfg.trimCellValues),
      maxRows: cfg.maxRows,
      outputFormat: cfg.outputFormat || 'objects',
      signal: ctx.signal,
    });

    storeVariable(ctx, vm, cfg.variableName || 'parsedData', result.rows, 'array', true);
    if (cfg.headersVariableName) {
      storeVariable(ctx, vm, cfg.headersVariableName, result.headers, 'array', true);
    }

    ctx.log(
      'success',
      `Parsed CSV content from $${cfg.sourceVariable}: ${result.recordCount} row(s), ${result.headers.length} column(s).`,
      undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `Parsed CSV content: ${result.recordCount} rows × ${result.headers.length} cols`,
      data: {
        headers: result.headers,
        recordCount: result.recordCount,
        truncated: result.truncated,
        warningCount: result.warnings.length,
      },
    };
  };
}

export function createParseJsonContentExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ParseJsonContentConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'generatedFile');
    const resolvedJsonPath = resolveTemplateIfPresent(cfg.jsonPath, vm);

    const result = actions.fileReader.parseJsonContent(sourceVal, {
      jsonPath: resolvedJsonPath || undefined,
      expectedRootType: cfg.expectedRootType || 'any',
      maxDepth: cfg.maxDepth,
      signal: ctx.signal,
    });

    const explicitType =
      result.rootType === 'array'
        ? 'array'
        : result.rootType === 'object'
        ? 'object'
        : undefined;
    storeVariable(ctx, vm, cfg.variableName || 'parsedData', result.data, explicitType, true);

    ctx.log(
      'success',
      `Parsed JSON content from $${cfg.sourceVariable} (${result.rootType}, ${result.topLevelCount} top-level entries).`,
      undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `Parsed JSON content: ${result.rootType} (${result.topLevelCount})`,
      data: {
        rootType: result.rootType,
        topLevelCount: result.topLevelCount,
        maxDepthObserved: result.maxDepthObserved,
        extractedFromPath: result.extractedFromPath,
      },
    };
  };
}

export function createGetFileMetadataExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as GetFileMetadataConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'selectedFile');

    const metadata = actions.fileReader.getMetadata(sourceVal, cfg.acceptedTypes);
    storeVariable(ctx, vm, cfg.variableName || 'fileMetadata', metadata, 'object', true);

    ctx.log(
      'info',
      `Extracted metadata for "${metadata.name}" (${metadata.sizeBytes} bytes, ${metadata.mimeType}).`,
      undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `${metadata.name} (${metadata.sizeBytes} bytes, ${metadata.detectedFormat})`,
      data: { metadata },
    };
  };
}

export function createValidateFileExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ValidateFileConfig;
    const vm = getVarManager(ctx);
    const sourceVal = resolveVariableInput(cfg.sourceVariable, vm, 'selectedFile');

    const result = await actions.fileReader.validateFile(sourceVal, {
      acceptedExtensions: parseListField(cfg.acceptedExtensions),
      acceptedMimeTypes: parseListField(cfg.acceptedMimeTypes),
      expectedFormat: cfg.expectedFormat || 'auto',
      minSizeBytes: cfg.minSizeBytes,
      maxSizeBytes:
        typeof cfg.maxFileSizeMb === 'number' && cfg.maxFileSizeMb > 0
          ? cfg.maxFileSizeMb * 1024 * 1024
          : undefined,
      allowEmpty: cfg.allowEmpty !== false,
      requiredCsvColumns: parseListField(cfg.requiredCsvColumns),
      requiredJsonKeys: parseListField(cfg.requiredJsonKeys),
      delimiter: cfg.delimiter,
      customDelimiter: cfg.customDelimiter,
      encoding: cfg.encoding || 'utf-8',
      signal: ctx.signal,
    });

    if (!result.isValid && cfg.failOnInvalid) {
      throw new FileProcessingError(
        'VALIDATION_FAILED',
        result.errors.join(' ') || `File "${result.metadata.name}" failed validation.`
      );
    }

    storeVariable(ctx, vm, cfg.variableName || 'validationResult', result, 'object', true);

    ctx.log(
      result.isValid ? (result.warnings.length > 0 ? 'warning' : 'success') : 'warning',
      `Validation (${result.metadata.name}): ${result.summary}`,
      result.errors.length > 0 ? result.errors.join(' | ') : undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: result.summary,
      data: { validationResult: result },
    };
  };
}

export function createReadDownloadedFileExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as unknown as ReadDownloadedFileConfig;
    const vm = getVarManager(ctx);

    const resolvedDownloadId = resolveTemplateIfPresent(cfg.downloadId, vm);
    const resolvedExpectedFilename = resolveTemplateIfPresent(cfg.expectedFilename, vm);

    // Look up tracked QuickFlow download record (never reads Downloads folder without user selection)
    let downloadRecord = resolvedDownloadId
      ? actions.downloads.tracker.findByAnyId(resolvedDownloadId) ??
        (await actions.downloads.getDownloadInfo(resolvedDownloadId))
      : null;

    if (!downloadRecord) {
      const recent = await actions.downloads.listRecentDownloads({
        limit: 20,
        state: 'completed',
      });
      if (resolvedExpectedFilename) {
        downloadRecord =
          recent.find(
            (d) => d.filename.toLowerCase() === resolvedExpectedFilename.toLowerCase()
          ) ?? null;
      } else if (recent.length > 0) {
        downloadRecord = recent[0];
      }
    }

    const normalizedRecord: Partial<QuickFlowDownload> | undefined = downloadRecord
      ? {
          id: String(downloadRecord.id),
          filename: downloadRecord.filename,
          totalBytes: downloadRecord.totalBytes,
          bytesReceived: downloadRecord.bytesReceived,
          relativePath:
            'relativePath' in downloadRecord ? downloadRecord.relativePath : downloadRecord.filename,
          mimeType:
            'mimeType' in downloadRecord
              ? downloadRecord.mimeType
              : (downloadRecord as { mime?: string }).mime,
        }
      : undefined;

    const expectedFilename = normalizedRecord?.filename || resolvedExpectedFilename || undefined;

    ctx.setStatus('waiting');
    ctx.log(
      'info',
      expectedFilename
        ? `Select downloaded file "${expectedFilename}" via file picker to read its contents safely.`
        : 'Select the downloaded local file via file picker to read its contents safely.',
      undefined,
      'file_reading'
    );

    let pickerRes;
    try {
      pickerRes = await actions.fileReader.picker.requestExecutionSelection({
        nodeId: ctx.node.id,
        nodeLabel: ctx.node.data.label || 'Read Downloaded File',
        accept: [],
        multiple: false,
        expectedFilename,
        expectedSizeBytes:
          normalizedRecord?.totalBytes || normalizedRecord?.bytesReceived || undefined,
        downloadId: normalizedRecord?.id || resolvedDownloadId || undefined,
        reason: expectedFilename
          ? `Select downloaded file "${expectedFilename}" to import into workflow.`
          : 'Select a downloaded local file to import into workflow.',
        signal: ctx.signal,
      });
    } finally {
      ctx.setStatus('running');
    }

    if (pickerRes.cancelled || pickerRes.files.length === 0) {
      if (cfg.required !== false) {
        throw new FileProcessingError(
          'FILE_SELECTION_CANCELLED',
          'Downloaded file selection was cancelled by the user.'
        );
      }
      storeVariable(ctx, vm, cfg.variableName || 'selectedFile', null, 'null', true);
      return {
        ok: true,
        summary: 'Downloaded file selection skipped (optional)',
        data: { cancelled: true },
      };
    }

    const selectedFile = pickerRes.files[0];
    const resolvedJsonPath = resolveTemplateIfPresent(cfg.jsonPath, vm);
    const reimportResult = await actions.fileReader.reimportDownloadedFile({
      file: selectedFile,
      downloadId: normalizedRecord?.id || resolvedDownloadId || undefined,
      expectedDownload:
        normalizedRecord ?? (expectedFilename ? { filename: expectedFilename } : undefined),
      failOnMismatch: Boolean(cfg.failOnMismatch),
      parseMode: cfg.parseMode || 'auto',
      csvOptions: {
        delimiter: cfg.delimiter || ',',
        customDelimiter: cfg.customDelimiter,
        firstRowHeaders: cfg.firstRowHeaders !== false,
        encoding: cfg.encoding || 'utf-8',
      },
      jsonOptions: {
        jsonPath: resolvedJsonPath || undefined,
        encoding: cfg.encoding || 'utf-8',
      },
      textOptions: {
        encoding: cfg.encoding || 'utf-8',
      },
      signal: ctx.signal,
    });

    storeVariable(ctx, vm, cfg.variableName || 'selectedFile', reimportResult.reference, 'object', true);
    if (cfg.metadataVariableName) {
      storeVariable(ctx, vm, cfg.metadataVariableName, reimportResult.metadata, 'object', true);
    }
    if (cfg.matchVariableName) {
      storeVariable(ctx, vm, cfg.matchVariableName, reimportResult.matchReport, 'object', true);
    }

    const dataVarName = (cfg.dataVariableName || 'downloadedFileData').trim();
    if (reimportResult.parsed && dataVarName) {
      if ('rows' in reimportResult.parsed) {
        storeVariable(
          ctx,
          vm,
          dataVarName,
          (reimportResult.parsed as ReadCsvResult).rows,
          'array',
          true
        );
      } else if ('data' in reimportResult.parsed) {
        const jRes = reimportResult.parsed as ReadJsonResult;
        storeVariable(
          ctx,
          vm,
          dataVarName,
          jRes.data,
          jRes.rootType === 'array' ? 'array' : jRes.rootType === 'object' ? 'object' : undefined,
          true
        );
      } else if ('text' in reimportResult.parsed) {
        storeVariable(
          ctx,
          vm,
          dataVarName,
          (reimportResult.parsed as ReadTextResult).text,
          'string',
          true
        );
      }
    }

    ctx.log(
      reimportResult.matchReport.matchConfidence === 'mismatch' ? 'warning' : 'success',
      `Imported downloaded file "${reimportResult.metadata.name}" (match: ${reimportResult.matchReport.matchConfidence}).`,
      reimportResult.matchReport.differences.join(' | ') || undefined,
      'file_reading'
    );

    return {
      ok: true,
      summary: `Imported "${reimportResult.metadata.name}" (${reimportResult.matchReport.matchConfidence})`,
      data: {
        reference: reimportResult.reference,
        metadata: reimportResult.metadata,
        matchReport: reimportResult.matchReport,
      },
    };
  };
}
