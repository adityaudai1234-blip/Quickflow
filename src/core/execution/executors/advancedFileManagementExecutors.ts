import {
  BatchManageDownloadsConfig,
  CleanDownloadHistoryConfig,
  DeleteDownloadHistoryEntryConfig,
  GenerateFilenameConfig,
  GetDownloadStatisticsConfig,
  OrganizeDownloadRecordsConfig,
  RemoveDownloadedFileConfig,
  RenameDownloadConfig,
  ResolveFilenameConflictConfig,
  SearchDownloadsConfig,
} from '../../workflow/schema';
import { BatchManageOperation } from '../../../file-operations/management';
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
  explicitType?: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null'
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

  ctx.log(
    'info',
    `Variable ${existed ? 'updated' : 'created'}: "${entry.name}" (${entry.type}) = ${formatVariableForLog(
      entry.value,
      entry.sensitive
    )}`,
    undefined,
    'variable'
  );
}

function resolveTemplateIfPresent(raw: unknown, vm: VariableManager): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return hasDynamicReferences(trimmed) ? resolveDynamicString(trimmed, vm).trim() : trimmed;
}

function parseListInput(raw: string[] | string | undefined, vm: VariableManager): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => resolveTemplateIfPresent(String(item), vm))
      .filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const resolved = resolveTemplateIfPresent(raw, vm);
    return resolved
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function resolveDownloadIdsFromInput(
  rawList: unknown,
  fallbackIds: string[]
): Array<string | number> {
  const collected: Array<string | number> = [];
  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      if (typeof item === 'string' || typeof item === 'number') {
        collected.push(item);
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        if (typeof rec.id === 'string' || typeof rec.id === 'number') {
          collected.push(rec.id);
        } else if (typeof rec.browserDownloadId === 'number') {
          collected.push(rec.browserDownloadId);
        }
      }
    }
  } else if (typeof rawList === 'string' || typeof rawList === 'number') {
    collected.push(rawList);
  } else if (rawList && typeof rawList === 'object') {
    const rec = rawList as Record<string, unknown>;
    if (typeof rec.id === 'string' || typeof rec.id === 'number') {
      collected.push(rec.id);
    }
  }

  for (const id of fallbackIds) {
    collected.push(id);
  }
  return collected;
}

export function createRenameDownloadExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as RenameDownloadConfig;
    const vm = getVarManager(ctx);
    const downloadId = resolveTemplateIfPresent(cfg.downloadId, vm);
    const newFilename = resolveTemplateIfPresent(cfg.newFilename, vm);
    const subfolder = resolveTemplateIfPresent(cfg.subfolder, vm) || undefined;
    const strategy = cfg.strategy || 'attempt_browser_rename';

    ctx.log(
      'info',
      `Processing rename request for "${downloadId}" → "${newFilename}" (strategy: ${strategy})`,
      undefined,
      'advanced_file_management'
    );

    const result = await actions.fileManagement.renameDownload(
      {
        downloadId,
        newFilename,
        subfolder,
        strategy,
      },
      {
        workflowId: ctx.context.workflowId,
        workflowName: ctx.context.workflowName,
        executionId: ctx.context.executionId,
        nodeId: ctx.node.id,
        signal: ctx.signal,
      }
    );

    storeVariable(ctx, vm, cfg.variableName || 'renameResult', result, 'object');

    if (result.unsupported) {
      ctx.log('warning', result.reason, undefined, 'advanced_file_management');
    } else {
      ctx.log(
        'success',
        `Re-downloaded file with new name "${result.resolvedRelativePath || newFilename}"`,
        undefined,
        'advanced_file_management'
      );
    }

    return {
      ok: true,
      summary: result.unsupported
        ? result.reason
        : `Re-downloaded file with new name "${result.resolvedRelativePath || newFilename}"`,
      signal: { type: 'NEXT' },
      data: {
        renamed: result.renamed,
        unsupported: result.unsupported,
        strategy: result.strategy,
        requestedFilename: result.requestedFilename,
        reason: result.reason,
      },
    };
  };
}

export function createGenerateFilenameExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as GenerateFilenameConfig;
    const vm = getVarManager(ctx);
    const baseFilename = resolveTemplateIfPresent(cfg.baseFilename, vm) || undefined;
    const extension = resolveTemplateIfPresent(cfg.extension, vm) || undefined;
    const subfolder = resolveTemplateIfPresent(cfg.subfolder, vm) || undefined;
    const workflowName =
      resolveTemplateIfPresent(cfg.workflowName, vm) || ctx.context.workflowName || undefined;

    let counterValue: number | undefined;
    if (cfg.counter !== undefined && String(cfg.counter).trim() !== '') {
      const resolvedCounter = resolveTemplateIfPresent(String(cfg.counter), vm);
      const parsed = Number(resolvedCounter);
      if (Number.isFinite(parsed)) {
        counterValue = Math.floor(parsed);
      }
    }

    const generated = actions.fileManagement.generateFilename({
      template: cfg.template || '{{filename}}_{{date}}.{{extension}}',
      baseFilename,
      extension,
      subfolder,
      workflowName,
      workflowId: ctx.context.workflowId,
      counter: counterValue,
      counterPadWidth: cfg.counterPadWidth,
      counterIncrementKey: cfg.counterIncrementKey || ctx.node.id,
      maxLength: cfg.maxLength,
      caseStyle: cfg.caseStyle,
      sanitizeInvalidChars: cfg.sanitizeInvalidChars,
      variables: vm.toRecord(),
    });

    storeVariable(ctx, vm, cfg.variableName || 'generatedFilename', generated.filename, 'string');
    if (cfg.relativePathVariableName) {
      storeVariable(ctx, vm, cfg.relativePathVariableName, generated.relativePath, 'string');
    }

    ctx.log(
      'success',
      `Generated filename "${generated.relativePath}"`,
      generated.warnings.length > 0 ? generated.warnings.join(' | ') : undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: `Generated filename "${generated.relativePath}"`,
      signal: { type: 'NEXT' },
      data: {
        filename: generated.filename,
        relativePath: generated.relativePath,
        extension: generated.extension,
        truncated: generated.truncated,
      },
    };
  };
}

export function createResolveFilenameConflictExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as ResolveFilenameConflictConfig;
    const vm = getVarManager(ctx);
    const filename = resolveTemplateIfPresent(cfg.filename, vm);
    const subfolder = resolveTemplateIfPresent(cfg.subfolder, vm) || undefined;

    const resolution = await actions.fileManagement.resolveFilenameConflict({
      filename,
      subfolder,
      strategy: cfg.strategy || 'numeric_suffix',
    });

    storeVariable(
      ctx,
      vm,
      cfg.variableName || 'resolvedFilename',
      resolution.resolvedFilename,
      'string'
    );
    if (cfg.resultVariableName) {
      storeVariable(ctx, vm, cfg.resultVariableName, resolution, 'object');
    }

    ctx.log(
      resolution.hasConflict ? 'info' : 'success',
      resolution.hasConflict
        ? `Conflict detected for "${resolution.originalRelativePath}" → resolved as "${resolution.resolvedRelativePath}" (${resolution.strategy})`
        : `No history conflict found for "${resolution.originalRelativePath}"`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: resolution.hasConflict
        ? `Resolved conflict as "${resolution.resolvedRelativePath}"`
        : `No conflict for "${resolution.originalRelativePath}"`,
      signal: { type: 'NEXT' },
      data: {
        hasConflict: resolution.hasConflict,
        resolvedFilename: resolution.resolvedFilename,
        resolvedRelativePath: resolution.resolvedRelativePath,
        shouldDownload: resolution.shouldDownload,
        strategy: resolution.strategy,
      },
    };
  };
}

export function createOrganizeDownloadRecordsExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as OrganizeDownloadRecordsConfig;
    const vm = getVarManager(ctx);

    const singleId = resolveTemplateIfPresent(cfg.downloadId, vm);
    const rawList = cfg.downloadIdsVariable
      ? vm.resolvePath(cfg.downloadIdsVariable).value
      : undefined;
    const ids = resolveDownloadIdsFromInput(rawList, singleId ? [singleId] : []).map(String);

    if (ids.length === 0) {
      throw new ExecutionActionError(
        'NOT_FOUND',
        'No download IDs provided to Organize Download Records.'
      );
    }

    const category =
      cfg.category !== undefined ? resolveTemplateIfPresent(cfg.category, vm) : undefined;
    const addTags = parseListInput(cfg.addTags, vm);
    const removeTags = parseListInput(cfg.removeTags, vm);
    const notes = cfg.notes !== undefined ? resolveTemplateIfPresent(cfg.notes, vm) : undefined;
    const displayLabel =
      cfg.displayLabel !== undefined ? resolveTemplateIfPresent(cfg.displayLabel, vm) : undefined;

    const res = await actions.fileManagement.organizeDownloadRecords({
      downloadIds: ids,
      category: category || undefined,
      addTags: addTags.length > 0 ? addTags : undefined,
      removeTags: removeTags.length > 0 ? removeTags : undefined,
      notes,
      pinned: typeof cfg.pinned === 'boolean' ? cfg.pinned : undefined,
      displayLabel: displayLabel || undefined,
    });

    storeVariable(ctx, vm, cfg.variableName || 'organizedDownloads', res, 'object');

    ctx.log(
      'success',
      `Organized ${res.updatedCount} download record(s)${category ? ` in "${category}"` : ''}`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: `Organized ${res.updatedCount} download record(s)`,
      signal: { type: 'NEXT' },
      data: {
        updatedCount: res.updatedCount,
        missingCount: res.missingIds.length,
        category,
      },
    };
  };
}

export function createSearchDownloadsExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as SearchDownloadsConfig;
    const vm = getVarManager(ctx);

    const query = resolveTemplateIfPresent(cfg.query, vm) || undefined;
    const filenamePattern = resolveTemplateIfPresent(cfg.filenamePattern, vm) || undefined;
    const category = resolveTemplateIfPresent(cfg.category, vm) || undefined;
    const workflowId = resolveTemplateIfPresent(cfg.workflowId, vm) || undefined;
    const extension = resolveTemplateIfPresent(cfg.extension, vm) || undefined;
    const tags = parseListInput(cfg.tags, vm);

    const dateAfterMs =
      typeof cfg.dateAfterDays === 'number' && cfg.dateAfterDays > 0
        ? Date.now() - cfg.dateAfterDays * 86_400_000
        : undefined;

    const results = await actions.fileManagement.searchDownloads({
      query,
      filenamePattern,
      useRegex: Boolean(cfg.useRegex),
      status: cfg.status || 'all',
      sourceType: cfg.sourceType || 'all',
      workflowId,
      category,
      tags: tags.length > 0 ? tags : undefined,
      pinnedOnly: Boolean(cfg.pinnedOnly),
      extension,
      dateAfterMs,
      minBytes: cfg.minBytes,
      maxBytes: cfg.maxBytes,
      sortBy: cfg.sortBy || 'newest',
      limit: cfg.limit ?? 50,
      includeBrowserHistory: Boolean(cfg.includeBrowserHistory),
    });

    storeVariable(ctx, vm, cfg.variableName || 'matchedDownloads', results, 'array');
    if (cfg.countVariableName) {
      storeVariable(ctx, vm, cfg.countVariableName, results.length, 'number');
    }

    ctx.log(
      'success',
      `Found ${results.length} matching download record(s)`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: `Found ${results.length} matching download record(s)`,
      signal: { type: 'NEXT' },
      data: {
        count: results.length,
        variableName: cfg.variableName || 'matchedDownloads',
      },
    };
  };
}

export function createDeleteDownloadHistoryEntryExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as DeleteDownloadHistoryEntryConfig;
    const vm = getVarManager(ctx);
    const downloadId = resolveTemplateIfPresent(cfg.downloadId, vm);

    const res = await actions.fileManagement.deleteDownloadHistoryEntry({
      downloadId,
      eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      confirmed: Boolean(cfg.confirmed),
      requireConfirmation: Boolean(cfg.requireConfirmation),
      signal: ctx.signal,
    });

    if (cfg.variableName) {
      storeVariable(ctx, vm, cfg.variableName, res, 'object');
    }

    ctx.log(
      'info',
      `Deleted QuickFlow history entry "${res.targetId}" (disk files untouched)`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: `Deleted QuickFlow history entry "${res.targetId}"`,
      signal: { type: 'NEXT' },
      data: {
        deleted: res.deleted,
        removedQuickFlowCount: res.removedQuickFlowCount,
        erasedBrowserIds: res.erasedBrowserIds,
      },
    };
  };
}

export function createRemoveDownloadedFileExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as RemoveDownloadedFileConfig;
    const vm = getVarManager(ctx);
    const downloadId = resolveTemplateIfPresent(cfg.downloadId, vm);

    try {
      const res = await actions.fileManagement.removeDownloadedFile({
        downloadId,
        confirmed: Boolean(cfg.confirmed),
        alsoDeleteHistoryEntry: Boolean(cfg.alsoDeleteHistoryEntry),
        signal: ctx.signal,
      });

      if (cfg.variableName) {
        storeVariable(ctx, vm, cfg.variableName, res, 'object');
      }

      ctx.log(
        'success',
        `Removed downloaded file "${res.filename || res.browserDownloadId}" from disk`,
        undefined,
        'advanced_file_management'
      );

      return {
        ok: true,
        summary: `Removed downloaded file "${res.filename || res.browserDownloadId}" from disk`,
        signal: { type: 'NEXT' },
        data: {
          removed: res.removed,
          browserDownloadId: res.browserDownloadId,
          historyDeleted: res.historyDeleted,
        },
      };
    } catch (err) {
      if (
        cfg.failIfUnsupported === false &&
        err instanceof ExecutionActionError &&
        err.code === 'UNSUPPORTED_OPERATION'
      ) {
        const fallback = {
          removed: false,
          unsupported: true,
          reason: err.message,
          downloadId,
        };
        if (cfg.variableName) {
          storeVariable(ctx, vm, cfg.variableName, fallback, 'object');
        }
        ctx.log('warning', err.message, undefined, 'advanced_file_management');
        return {
          ok: true,
          summary: err.message,
          signal: { type: 'NEXT' },
          data: fallback,
        };
      }
      throw err;
    }
  };
}

export function createCleanDownloadHistoryExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as CleanDownloadHistoryConfig;
    const vm = getVarManager(ctx);
    const category = resolveTemplateIfPresent(cfg.category, vm) || undefined;
    const tags = parseListInput(cfg.tags, vm);

    const result = await actions.fileManagement.cleanDownloadHistory(
      {
        olderThanDays: cfg.olderThanDays,
        statusFilter: cfg.statusFilter,
        category,
        tags: tags.length > 0 ? tags : undefined,
        keepMostRecent: cfg.keepMostRecent,
        includeMissingFilesOnly: Boolean(cfg.includeMissingFilesOnly),
        includePinned: Boolean(cfg.includePinned),
      },
      {
        dryRun: cfg.dryRun !== false,
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
        removeFilesFromDisk: Boolean(cfg.removeFilesFromDisk),
        confirmed: Boolean(cfg.confirmed),
        requireConfirmation: cfg.requireConfirmation,
        signal: ctx.signal,
      }
    );

    storeVariable(ctx, vm, cfg.variableName || 'cleanupResult', result, 'object');

    ctx.log(
      'info',
      result.dryRun
        ? `Dry-run cleanup matched ${result.preview.matchedCount} download record(s)`
        : `Cleaned ${result.removedHistoryCount} history record(s) and removed ${result.removedFilesCount} file(s)`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: result.dryRun
        ? `Dry-run cleanup matched ${result.preview.matchedCount} record(s)`
        : `Cleaned ${result.removedHistoryCount} history record(s)`,
      signal: { type: 'NEXT' },
      data: {
        dryRun: result.dryRun,
        matchedCount: result.preview.matchedCount,
        removedHistoryCount: result.removedHistoryCount,
        removedFilesCount: result.removedFilesCount,
      },
    };
  };
}

export function createGetDownloadStatisticsExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as GetDownloadStatisticsConfig;
    const vm = getVarManager(ctx);
    const category = resolveTemplateIfPresent(cfg.category, vm) || undefined;
    const workflowId = resolveTemplateIfPresent(cfg.workflowId, vm) || undefined;

    const stats = await actions.fileManagement.getDownloadStatistics({
      status: cfg.status || 'all',
      category,
      workflowId,
      includeBrowserHistory: Boolean(cfg.includeBrowserHistory),
    });

    storeVariable(ctx, vm, cfg.variableName || 'downloadStatistics', stats, 'object');

    ctx.log(
      'success',
      `Computed download stats: ${stats.totalCount} total (${stats.completedCount} completed, ${stats.unknownSizeCount} unknown size)`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: `Computed download stats (${stats.totalCount} total)`,
      signal: { type: 'NEXT' },
      data: {
        totalCount: stats.totalCount,
        completedCount: stats.completedCount,
        knownSizeBytes: stats.knownSizeBytes,
        unknownSizeCount: stats.unknownSizeCount,
      },
    };
  };
}

export function createBatchManageDownloadsExecutor(
  actions: BrowserActionService
): NodeExecutorFn {
  return async (ctx: NodeExecutorContext): Promise<NodeActionResult> => {
    const cfg = ctx.node.data.config as unknown as BatchManageDownloadsConfig;
    const vm = getVarManager(ctx);

    const rawSource = cfg.sourceVariable ? vm.resolvePath(cfg.sourceVariable).value : undefined;
    const explicitIds = parseListInput(cfg.downloadIds, vm);
    const downloadIds = resolveDownloadIdsFromInput(rawSource, explicitIds);

    const category =
      cfg.category !== undefined ? resolveTemplateIfPresent(cfg.category, vm) : undefined;
    const tags = parseListInput(cfg.tags, vm);

    const result = await actions.fileManagement.batchManageDownloads({
      downloadIds,
      operation: (cfg.operation || 'assign_category') as BatchManageOperation,
      category,
      tags,
      pinned: cfg.pinned,
      conflictStrategy: cfg.conflictStrategy,
      eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      maxConcurrency: cfg.maxConcurrency,
      failurePolicy: cfg.failurePolicy || 'continue',
      confirmed: Boolean(cfg.confirmed),
      signal: ctx.signal,
    });

    storeVariable(ctx, vm, cfg.variableName || 'batchManageResult', result, 'object');

    ctx.log(
      result.failedCount > 0 ? 'warning' : 'success',
      `Batch "${result.operation}": ${result.succeededCount} succeeded, ${result.failedCount} failed, ${result.skippedCount} skipped`,
      undefined,
      'advanced_file_management'
    );

    return {
      ok: true,
      summary: `Batch "${result.operation}": ${result.succeededCount} succeeded`,
      signal: { type: 'NEXT' },
      data: {
        operation: result.operation,
        uniqueTargetCount: result.uniqueTargetCount,
        succeededCount: result.succeededCount,
        failedCount: result.failedCount,
      },
    };
  };
}
