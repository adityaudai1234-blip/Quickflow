import {
  CancelDownloadConfig,
  DeleteDownloadHistoryConfig,
  DownloadEventTriggerConfig,
  DownloadFileConfig,
  DownloadGeneratedFileConfig,
  DownloadMultipleFilesConfig,
  GetDownloadInfoConfig,
  ListRecentDownloadsConfig,
  WaitForDownloadConfig,
} from '../../workflow/schema';
import {
  BatchDownloadItemInput,
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  DownloadEventRecord,
  DownloadEventType,
  DownloadExecutionMeta,
  QuickFlowDownload,
} from '../../../services/downloads/DownloadTypes';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { GeneratedFileData, NodeActionResult, NodeExecutorContext } from '../types';
import {
  formatVariableForLog,
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
  resolveDynamicValue,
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
  explicitType?: 'string' | 'number' | 'boolean' | 'array' | 'object'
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
    `Variable ${existed ? 'updated' : 'created'}: "${entry.name}" (${entry.type}) = ${formatVariableForLog(entry.value, entry.sensitive)}`,
    undefined,
    'variable'
  );
}

function resolveStringOrTemplate(raw: unknown, vm: VariableManager): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return hasDynamicReferences(trimmed) ? resolveDynamicString(trimmed, vm).trim() : trimmed;
}

function buildExecutionMeta(
  ctx: NodeExecutorContext,
  baseUrl?: string
): DownloadExecutionMeta {
  return {
    workflowId: ctx.workflow.id,
    workflowName: ctx.workflow.name,
    executionId: ctx.context.executionId,
    nodeId: ctx.node.id,
    baseUrl,
    signal: ctx.signal,
  };
}

function toDownloadSummaryObject(record: QuickFlowDownload): Record<string, unknown> {
  return {
    id: record.id,
    browserDownloadId: record.browserDownloadId,
    sourceType: record.sourceType,
    url: record.url,
    finalUrl: record.finalUrl,
    filename: record.filename,
    relativePath: record.relativePath,
    subfolder: record.subfolder,
    mimeType: record.mimeType,
    format: record.format,
    status: record.status,
    state: record.status,
    paused: record.paused,
    bytesReceived: record.bytesReceived,
    totalBytes: record.totalBytes,
    percentage: record.percentage,
    speedBytesPerSec: record.speedBytesPerSec,
    estimatedRemainingMs: record.estimatedRemainingMs,
    startedAt: record.startedAt,
    updatedAt: record.updatedAt,
    completedAt: record.completedAt,
    durationMs: record.durationMs,
    error: record.error,
    errorCode: record.errorCode,
  };
}

function getNestedValueByPath(obj: Record<string, unknown>, fieldPath: string): unknown {
  const parts = fieldPath.split('.').map((p) => p.trim()).filter(Boolean);
  let curr: unknown = obj;
  for (const part of parts) {
    if (!curr || typeof curr !== 'object' || Array.isArray(curr)) return undefined;
    curr = (curr as Record<string, unknown>)[part];
  }
  return curr;
}

export function createDownloadFileExecutor(actions: BrowserActionService) {
  return async function executeDownloadFileNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<DownloadFileConfig>;
    const vm = getVarManager(ctx);

    const url = resolveStringOrTemplate(cfg.url, vm);
    const filename = cfg.filename ? resolveStringOrTemplate(cfg.filename, vm) : undefined;
    const subfolder = cfg.subfolder ? resolveStringOrTemplate(cfg.subfolder, vm) : undefined;
    const baseUrl = await actions.getTabUrlIfOpen(ctx.context.currentTabId);

    ctx.log('info', `Starting file download from ${url || '(missing URL)'}...`, undefined, 'download', {
      url,
      filename,
      subfolder,
      waitForCompletion: cfg.waitForCompletion !== false,
    });

    const record = await actions.downloads.startUrlDownload(
      {
        url,
        filename,
        subfolder,
        conflictAction: cfg.conflictAction || 'uniquify',
        saveAs: Boolean(cfg.saveAs),
        waitForCompletion: cfg.waitForCompletion !== false,
        timeoutMs: cfg.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
      },
      buildExecutionMeta(ctx, baseUrl)
    );

    const resultObj = toDownloadSummaryObject(record);
    ctx.context.lastActionOutput = resultObj;
    storeVariable(ctx, vm, cfg.variableName || 'downloadResult', resultObj, 'object');
    if (cfg.idVariableName) {
      storeVariable(ctx, vm, cfg.idVariableName, record.id, 'string');
    }

    const summary =
      record.status === 'completed'
        ? `Downloaded "${record.filename}" (${record.bytesReceived} bytes)`
        : `Started download "${record.filename}" (${record.id})`;

    ctx.log('success', summary, undefined, 'download', {
      downloadId: record.id,
      browserDownloadId: record.browserDownloadId,
      filename: record.filename,
      status: record.status,
      bytesReceived: record.bytesReceived,
      totalBytes: record.totalBytes,
    });

    return {
      ok: true,
      summary,
      data: resultObj,
    };
  };
}

export function createDownloadGeneratedFileExecutor(actions: BrowserActionService) {
  return async function executeDownloadGeneratedFileNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<DownloadGeneratedFileConfig>;
    const vm = getVarManager(ctx);
    const mode = cfg.sourceMode || 'generated_file';

    let generatedFile: GeneratedFileData | undefined;
    let rawContent: string | undefined;

    if (mode === 'generated_file') {
      const fileVar = (cfg.fileVariableName || 'generatedFile').trim();
      const resolved = fileVar ? vm.resolvePath(fileVar).value ?? ctx.context.generatedFiles?.[fileVar] : undefined;
      if (resolved && typeof resolved === 'object' && 'content' in (resolved as Record<string, unknown>)) {
        generatedFile = resolved as GeneratedFileData;
      } else if (typeof resolved === 'string') {
        rawContent = resolved;
      } else if (ctx.context.lastActionOutput && typeof ctx.context.lastActionOutput === 'object' && 'content' in (ctx.context.lastActionOutput as Record<string, unknown>)) {
        generatedFile = ctx.context.lastActionOutput as GeneratedFileData;
      }
      if (!generatedFile && rawContent === undefined) {
        throw new ExecutionActionError(
          'MISSING_VARIABLE',
          `Generated file variable "${fileVar || 'generatedFile'}" was not found. Connect a Generate CSV, Generate JSON, or Generate Text File block first.`
        );
      }
    } else {
      const contentVar = (cfg.contentVariableName || '').trim();
      if (!contentVar) {
        throw new ExecutionActionError(
          'MISSING_VARIABLE',
          'Content variable name is required when sourceMode is "variable_content".'
        );
      }
      const val = hasDynamicReferences(contentVar)
        ? resolveDynamicValue(contentVar, vm, { preserveSingleReferenceType: true })
        : vm.resolvePath(contentVar).value;
      if (val === undefined) {
        throw new ExecutionActionError(
          'MISSING_VARIABLE',
          `Content variable "${contentVar}" is undefined.`
        );
      }
      if (val && typeof val === 'object' && 'content' in (val as Record<string, unknown>)) {
        generatedFile = val as GeneratedFileData;
      } else if (typeof val === 'string') {
        rawContent = val;
      } else {
        rawContent = JSON.stringify(val, null, 2);
      }
    }

    const filename = cfg.filename ? resolveStringOrTemplate(cfg.filename, vm) : undefined;
    const subfolder = cfg.subfolder ? resolveStringOrTemplate(cfg.subfolder, vm) : undefined;

    ctx.log(
      'info',
      `Downloading generated ${cfg.format || generatedFile?.format || 'file'} "${filename || generatedFile?.filename || 'export'}"...`,
      undefined,
      'download'
    );

    const record = await actions.downloads.startGeneratedFileDownload(
      {
        generatedFile,
        content: rawContent,
        format: cfg.format || generatedFile?.format,
        mimeType: generatedFile?.mimeType,
        filename,
        subfolder,
        includeBom: cfg.includeBom,
        conflictAction: cfg.conflictAction || 'uniquify',
        saveAs: Boolean(cfg.saveAs),
        waitForCompletion: cfg.waitForCompletion !== false,
        timeoutMs: cfg.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
      },
      buildExecutionMeta(ctx)
    );

    const resultObj = toDownloadSummaryObject(record);
    ctx.context.lastActionOutput = resultObj;
    storeVariable(ctx, vm, cfg.variableName || 'downloadResult', resultObj, 'object');
    if (cfg.idVariableName) {
      storeVariable(ctx, vm, cfg.idVariableName, record.id, 'string');
    }

    const summary =
      record.status === 'completed'
        ? `Saved generated file "${record.filename}" (${record.bytesReceived || record.totalBytes} bytes)`
        : `Started generated download "${record.filename}" (${record.id})`;

    ctx.log('success', summary, undefined, 'download', {
      downloadId: record.id,
      browserDownloadId: record.browserDownloadId,
      filename: record.filename,
      format: record.format,
      status: record.status,
    });

    return {
      ok: true,
      summary,
      data: resultObj,
    };
  };
}

export function createDownloadMultipleFilesExecutor(actions: BrowserActionService) {
  return async function executeDownloadMultipleFilesNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<DownloadMultipleFilesConfig>;
    const vm = getVarManager(ctx);
    const sourceVar = (cfg.sourceVariable || '').trim();

    if (!sourceVar) {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        'Download Multiple Files requires a sourceVariable containing URLs or records.'
      );
    }

    const rawSource = hasDynamicReferences(sourceVar)
      ? resolveDynamicValue(sourceVar, vm, { preserveSingleReferenceType: true })
      : vm.resolvePath(sourceVar).value;

    if (!Array.isArray(rawSource)) {
      throw new ExecutionActionError(
        'INVALID_INPUT_TYPE',
        `Source variable "${sourceVar}" must resolve to an array of URLs or objects.`
      );
    }

    const urlField = (cfg.urlField || '').trim();
    const filenameField = (cfg.filenameField || '').trim();
    const subfolder = cfg.subfolder ? resolveStringOrTemplate(cfg.subfolder, vm) : undefined;
    const baseUrl = await actions.getTabUrlIfOpen(ctx.context.currentTabId);

    const items: BatchDownloadItemInput[] = [];
    for (const entry of rawSource) {
      if (typeof entry === 'string') {
        const clean = entry.trim();
        if (clean) items.push({ url: clean, subfolder });
      } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const rec = entry as Record<string, unknown>;
        const rawUrl = urlField
          ? getNestedValueByPath(rec, urlField)
          : rec.url ?? rec.src ?? rec.href ?? rec.imageUrl ?? rec.link;
        if (typeof rawUrl === 'string' && rawUrl.trim()) {
          const rawFilename = filenameField
            ? getNestedValueByPath(rec, filenameField)
            : rec.filename ?? rec.fileName;
          items.push({
            url: rawUrl.trim(),
            filename: typeof rawFilename === 'string' && rawFilename.trim() ? rawFilename.trim() : undefined,
            subfolder,
          });
        }
      }
    }

    ctx.log(
      'info',
      `Starting batch download of ${items.length} file(s) (concurrency ${cfg.maxConcurrency ?? 2})...`,
      undefined,
      'download'
    );

    const batchResult = await actions.downloads.downloadMultipleFiles(
      {
        items,
        subfolder,
        conflictAction: cfg.conflictAction || 'uniquify',
        maxConcurrency: cfg.maxConcurrency ?? 2,
        waitForAll: cfg.waitForAll !== false,
        timeoutMs: cfg.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
        failurePolicy: cfg.failurePolicy || 'continue',
        deduplicateUrls: cfg.deduplicateUrls !== false,
      },
      buildExecutionMeta(ctx, baseUrl)
    );

    const summaryPayload = {
      total: batchResult.total,
      completedCount: batchResult.completedCount,
      failedCount: batchResult.failedCount,
      cancelledCount: batchResult.cancelledCount,
      results: batchResult.results.map(toDownloadSummaryObject),
      completedDownloads: batchResult.completedDownloads.map(toDownloadSummaryObject),
      failedDownloads: batchResult.failedDownloads,
    };

    ctx.context.lastActionOutput = summaryPayload;
    storeVariable(ctx, vm, cfg.variableName || 'multipleDownloadResults', summaryPayload, 'object');
    if (cfg.completedVariableName) {
      storeVariable(
        ctx,
        vm,
        cfg.completedVariableName,
        summaryPayload.completedDownloads,
        'array'
      );
    }
    if (cfg.failedVariableName) {
      storeVariable(ctx, vm, cfg.failedVariableName, summaryPayload.failedDownloads, 'array');
    }

    const summary = `Batch download: ${batchResult.completedCount}/${batchResult.total} completed (${batchResult.failedCount} failed)`;
    ctx.log(batchResult.failedCount > 0 ? 'warning' : 'success', summary, undefined, 'download', {
      total: batchResult.total,
      completedCount: batchResult.completedCount,
      failedCount: batchResult.failedCount,
    });

    return {
      ok: true,
      summary,
      data: summaryPayload,
    };
  };
}

function parseDownloadIdInput(raw: unknown, vm: VariableManager): string | number {
  const resolved = resolveStringOrTemplate(String(raw ?? ''), vm);
  if (!resolved) {
    throw new ExecutionActionError('MISSING_VARIABLE', 'Download ID cannot be empty.');
  }
  if (/^\d+$/.test(resolved)) {
    return Number(resolved);
  }
  return resolved;
}

export function createWaitForDownloadExecutor(actions: BrowserActionService) {
  return async function executeWaitForDownloadNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<WaitForDownloadConfig>;
    const vm = getVarManager(ctx);
    const idOrBrowserId = parseDownloadIdInput(cfg.downloadId, vm);
    const timeoutMs = cfg.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;

    ctx.log('info', `Waiting for download "${String(idOrBrowserId)}"...`, undefined, 'download');

    try {
      const record = await actions.downloads.waitForDownload(idOrBrowserId, timeoutMs, ctx.signal);
      const summaryObj = toDownloadSummaryObject(record);
      ctx.context.lastActionOutput = summaryObj;
      storeVariable(ctx, vm, cfg.variableName || 'downloadResult', summaryObj, 'object');
      if (cfg.statusVariableName) {
        storeVariable(ctx, vm, cfg.statusVariableName, record.status, 'string');
      }

      const summary = `Download "${record.filename}" finished (${record.status})`;
      ctx.log('success', summary, undefined, 'download', {
        downloadId: record.id,
        status: record.status,
      });

      return {
        ok: true,
        summary,
        data: summaryObj,
      };
    } catch (err) {
      if (cfg.failOnError === false && !(err instanceof ExecutionActionError && err.code === 'EXECUTION_CANCELLED')) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const fallbackInfo = await actions.downloads.getDownloadInfo(idOrBrowserId).catch(() => null);
        const payload = fallbackInfo && 'id' in fallbackInfo && 'status' in fallbackInfo
          ? toDownloadSummaryObject(fallbackInfo as QuickFlowDownload)
          : {
              id: String(idOrBrowserId),
              status: 'failed',
              state: 'failed',
              error: errMsg,
            };
        ctx.context.lastActionOutput = payload;
        storeVariable(ctx, vm, cfg.variableName || 'downloadResult', payload, 'object');
        if (cfg.statusVariableName) {
          storeVariable(ctx, vm, cfg.statusVariableName, String(payload.status || 'failed'), 'string');
        }
        ctx.log('warning', `Wait for download non-fatal error: ${errMsg}`, undefined, 'download');
        return {
          ok: true,
          summary: `Wait finished with status: ${String(payload.status || 'failed')}`,
          data: payload,
        };
      }
      throw err;
    }
  };
}

export function createCancelDownloadExecutor(actions: BrowserActionService) {
  return async function executeCancelDownloadNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<CancelDownloadConfig>;
    const vm = getVarManager(ctx);
    const idOrBrowserId = parseDownloadIdInput(cfg.downloadId, vm);

    ctx.log('info', `Cancelling download "${String(idOrBrowserId)}"...`, undefined, 'download');

    try {
      const res = await actions.downloads.cancelDownload(idOrBrowserId);
      const payload = {
        cancelled: res.cancelled,
        download: res.download ? toDownloadSummaryObject(res.download) : undefined,
      };
      ctx.context.lastActionOutput = payload;
      if (cfg.variableName) {
        storeVariable(ctx, vm, cfg.variableName, payload, 'object');
      }

      const summary = `Cancelled download "${res.download?.filename || String(idOrBrowserId)}"`;
      ctx.log('warning', summary, undefined, 'download', payload);

      return {
        ok: true,
        summary,
        data: payload,
      };
    } catch (err) {
      if (cfg.ignoreIfCompleted !== false) {
        const info = await actions.downloads.getDownloadInfo(idOrBrowserId).catch(() => null);
        if (info && (('status' in info && info.status === 'completed') || ('state' in info && info.state === 'completed'))) {
          const payload = { cancelled: false, alreadyCompleted: true };
          ctx.context.lastActionOutput = payload;
          if (cfg.variableName) {
            storeVariable(ctx, vm, cfg.variableName, payload, 'object');
          }
          ctx.log('info', 'Download already completed before cancel.', undefined, 'download');
          return {
            ok: true,
            summary: 'Already completed (not cancelled)',
            data: payload,
          };
        }
      }
      throw err;
    }
  };
}

export function createGetDownloadInfoExecutor(actions: BrowserActionService) {
  return async function executeGetDownloadInfoNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<GetDownloadInfoConfig>;
    const vm = getVarManager(ctx);
    const idOrBrowserId = parseDownloadIdInput(cfg.downloadId, vm);

    const info = await actions.downloads.getDownloadInfo(idOrBrowserId);
    if (!info) {
      throw new ExecutionActionError(
        'DOWNLOAD_FAILED',
        `Download "${String(idOrBrowserId)}" was not found.`
      );
    }

    const payload =
      'status' in info
        ? toDownloadSummaryObject(info)
        : {
            browserDownloadId: info.id,
            url: info.url,
            finalUrl: info.finalUrl,
            filename: info.filename,
            status: info.state,
            state: info.state,
            paused: info.paused,
            bytesReceived: info.bytesReceived,
            totalBytes: info.totalBytes,
            percentage:
              info.totalBytes > 0
                ? Math.min(100, Math.round((info.bytesReceived / info.totalBytes) * 100))
                : undefined,
            mimeType: info.mime,
            error: info.error,
          };

    ctx.context.lastActionOutput = payload;
    storeVariable(ctx, vm, cfg.variableName || 'downloadInfo', payload, 'object');
    if (cfg.progressVariableName) {
      storeVariable(
        ctx,
        vm,
        cfg.progressVariableName,
        typeof payload.percentage === 'number' ? payload.percentage : -1,
        'number'
      );
    }
    if (cfg.statusVariableName) {
      storeVariable(ctx, vm, cfg.statusVariableName, String(payload.status || 'unknown'), 'string');
    }

    const summary = `Download info: ${String(payload.filename || idOrBrowserId)} (${String(payload.status)})`;
    ctx.log('info', summary, undefined, 'download', payload);

    return {
      ok: true,
      summary,
      data: payload,
    };
  };
}

export function createListRecentDownloadsExecutor(actions: BrowserActionService) {
  return async function executeListRecentDownloadsNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ListRecentDownloadsConfig>;
    const vm = getVarManager(ctx);

    const list = await actions.downloads.listRecentDownloads({
      limit: cfg.limit ?? 20,
      state: cfg.stateFilter || 'all',
      workflowId: cfg.workflowOnly ? ctx.workflow.id : undefined,
      includeBrowserHistory: Boolean(cfg.includeBrowserHistory),
    });

    const mapped = list.map(toDownloadSummaryObject);
    ctx.context.lastActionOutput = mapped;
    storeVariable(ctx, vm, cfg.variableName || 'downloadHistory', mapped, 'array');

    const summary = `Listed ${mapped.length} recent download(s)`;
    ctx.log('info', summary, undefined, 'download', { count: mapped.length });

    return {
      ok: true,
      summary,
      data: { count: mapped.length, downloads: mapped },
    };
  };
}

export function createDeleteDownloadHistoryExecutor(actions: BrowserActionService) {
  return async function executeDeleteDownloadHistoryNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<DeleteDownloadHistoryConfig>;
    const vm = getVarManager(ctx);
    const scope = cfg.scope || 'completed';

    let result: { removedQuickFlowCount: number; erasedBrowserIds: number[] };
    if (scope === 'single') {
      const idOrBrowserId = parseDownloadIdInput(cfg.downloadId, vm);
      result = await actions.downloads.deleteDownloadHistory({
        downloadId: idOrBrowserId,
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      });
    } else if (scope === 'older_than') {
      result = await actions.downloads.deleteDownloadHistory({
        olderThanHours: cfg.olderThanHours ?? 24,
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      });
    } else if (scope === 'all_quickflow') {
      result = await actions.downloads.deleteDownloadHistory({
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      });
    } else {
      result = await actions.downloads.deleteDownloadHistory({
        status: 'completed',
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      });
    }

    ctx.context.lastActionOutput = result;
    if (cfg.variableName) {
      storeVariable(ctx, vm, cfg.variableName, result, 'object');
    }

    const summary = `Removed ${result.removedQuickFlowCount} download history record(s) (files kept on disk)`;
    ctx.log('info', summary, undefined, 'download', result);

    return {
      ok: true,
      summary,
      data: result,
    };
  };
}

export function createDownloadEventNodeExecutor(
  actions: BrowserActionService,
  eventType: DownloadEventType
) {
  return async function executeDownloadEventNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<DownloadEventTriggerConfig>;
    const vm = getVarManager(ctx);

    if (cfg.enabled === false) {
      ctx.log('info', `Download event node "${eventType}" is disabled; continuing.`, undefined, 'download');
      return {
        ok: true,
        summary: `${eventType} skipped (disabled)`,
        data: { skipped: true },
      };
    }

    const filenameFilter = cfg.filenameFilter
      ? resolveStringOrTemplate(cfg.filenameFilter, vm)
      : undefined;
    const urlFilter = cfg.urlFilter ? resolveStringOrTemplate(cfg.urlFilter, vm) : undefined;
    const isRootTrigger = !ctx.workflow.edges.some((e) => e.target === ctx.node.id);

    // If workflow was launched from a background download event trigger, consume the injected payload
    const existingEvent = vm.getVariable('downloadEvent') as DownloadEventRecord | undefined;
    if (
      existingEvent &&
      typeof existingEvent === 'object' &&
      existingEvent.eventType === eventType
    ) {
      const outVar = (cfg.outputVariable || 'downloadEvent').trim() || 'downloadEvent';
      ctx.context.lastActionOutput = existingEvent;
      storeVariable(ctx, vm, outVar, existingEvent, 'object');
      if (outVar !== 'downloadEvent') {
        storeVariable(ctx, vm, 'downloadEvent', existingEvent, 'object');
      }
      storeVariable(
        ctx,
        vm,
        'downloadId',
        existingEvent.quickFlowId || existingEvent.browserDownloadId,
        'string'
      );
      ctx.log(
        'success',
        `Download event "${eventType}" captured for "${existingEvent.filename || existingEvent.url}".`,
        undefined,
        'download'
      );
      return {
        ok: true,
        summary: `Event ${eventType}: ${existingEvent.filename || existingEvent.url}`,
        data: existingEvent as unknown as Record<string, unknown>,
      };
    }

    // If manually invoked from a root trigger during editor testing without pre-existing event,
    // await the next matching event (default 30s or configured timeout).
    const timeoutMs = cfg.timeoutMs ?? (isRootTrigger ? 15000 : 30000);
    ctx.log(
      'info',
      `Waiting for "${eventType}" event (timeout ${timeoutMs}ms)...`,
      undefined,
      'download',
      { filenameFilter, urlFilter, onlyQuickFlowDownloads: cfg.onlyQuickFlowDownloads !== false }
    );

    const matched = await actions.downloads.events.waitForEvent(
      eventType,
      {
        filenameContains: filenameFilter,
        urlContains: urlFilter,
        workflowId: cfg.onlyQuickFlowDownloads !== false && !isRootTrigger ? ctx.workflow.id : undefined,
        onlyQuickFlowDownloads: cfg.onlyQuickFlowDownloads !== false,
      },
      timeoutMs,
      ctx.signal
    );

    const outVar = (cfg.outputVariable || 'downloadEvent').trim() || 'downloadEvent';
    ctx.context.lastActionOutput = matched;
    storeVariable(ctx, vm, outVar, matched, 'object');
    if (outVar !== 'downloadEvent') {
      storeVariable(ctx, vm, 'downloadEvent', matched, 'object');
    }
    storeVariable(ctx, vm, 'downloadId', matched.quickFlowId || matched.browserDownloadId, 'string');

    const summary = `Captured ${eventType}: ${matched.filename || matched.url}`;
    ctx.log('success', summary, undefined, 'download', matched as unknown as Record<string, unknown>);

    return {
      ok: true,
      summary,
      data: matched as unknown as Record<string, unknown>,
    };
  };
}
