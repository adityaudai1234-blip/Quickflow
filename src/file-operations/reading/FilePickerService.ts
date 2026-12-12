import { fileMetadataService, parseAcceptTokens } from './FileMetadataService';
import { FileProcessingError, throwIfFileAborted } from './FileProcessingErrors';
import {
  FilePickerOptions,
  FilePickerPromptRequest,
  FilePickerResult,
  SelectedFileReference,
} from './FileTypes';

interface PendingPromptWaiter {
  request: FilePickerPromptRequest;
  resolve: (result: FilePickerResult) => void;
  reject: (err: unknown) => void;
}

/**
 * Coordinates cross-browser local file selection (<input type="file"> + optional
 * feature-detected showOpenFilePicker) and holds live File handles safely in memory,
 * storing only serializable SelectedFileReference metadata in workflow variables.
 */
export class FilePickerService {
  private readonly runtimeFiles = new Map<string, File>();
  private readonly nodeBindings = new Map<string, File[]>();
  private readonly queuedSelections: File[][] = [];
  private readonly promptListeners = new Set<(req: FilePickerPromptRequest | null) => void>();
  private activePrompt: PendingPromptWaiter | null = null;
  private idCounter = 0;

  private nextRuntimeId(): string {
    this.idCounter++;
    return `rf_${Date.now()}_${this.idCounter}_${Math.random().toString(36).slice(2, 7)}`;
  }

  registerFile(
    file: File,
    source: SelectedFileReference['source'] = 'file_picker',
    downloadId?: string
  ): SelectedFileReference {
    const runtimeFileId = this.nextRuntimeId();
    this.runtimeFiles.set(runtimeFileId, file);
    const meta = fileMetadataService.extractMetadata(file);
    return {
      runtimeFileId,
      name: meta.name,
      extension: meta.extension,
      size: meta.sizeBytes,
      sizeBytes: meta.sizeBytes,
      type: meta.mimeType,
      mimeType: meta.mimeType,
      lastModified: meta.lastModified,
      lastModifiedIso: meta.lastModifiedIso,
      detectedFormat: meta.detectedFormat,
      source,
      ...(downloadId ? { downloadId } : {}),
    };
  }

  getFile(runtimeFileId: string): File | null {
    return this.runtimeFiles.get(runtimeFileId) ?? null;
  }

  hasFile(runtimeFileId: string): boolean {
    return this.runtimeFiles.has(runtimeFileId);
  }

  releaseFile(runtimeFileId: string): void {
    this.runtimeFiles.delete(runtimeFileId);
  }

  clearRuntimeFiles(): void {
    this.runtimeFiles.clear();
    this.nodeBindings.clear();
    this.queuedSelections.length = 0;
  }

  /**
   * Pre-binds File objects to a specific node ID (used by UI node previews or tests).
   */
  bindFilesForNode(nodeId: string, files: File[]): SelectedFileReference[] {
    this.nodeBindings.set(nodeId, [...files]);
    return files.map((file) => this.registerFile(file, 'runtime_binding'));
  }

  consumeBoundFilesForNode(nodeId: string): File[] | null {
    const bound = this.nodeBindings.get(nodeId);
    if (!bound || bound.length === 0) return null;
    this.nodeBindings.delete(nodeId);
    return bound;
  }

  peekBoundFilesForNode(nodeId: string): File[] | null {
    const bound = this.nodeBindings.get(nodeId);
    return bound && bound.length > 0 ? bound : null;
  }

  /**
   * Queues File objects for the next picker invocation (useful for automated runtime flows).
   */
  queueNextSelection(files: File[]): void {
    this.queuedSelections.push([...files]);
  }

  subscribePromptRequests(
    listener: (request: FilePickerPromptRequest | null) => void
  ): () => void {
    this.promptListeners.add(listener);
    listener(this.activePrompt?.request ?? null);
    return () => {
      this.promptListeners.delete(listener);
    };
  }

  private emitPrompt(req: FilePickerPromptRequest | null): void {
    for (const listener of this.promptListeners) {
      try {
        listener(req);
      } catch {
        // Isolate subscriber failures
      }
    }
  }

  getActivePrompt(): FilePickerPromptRequest | null {
    return this.activePrompt?.request ?? null;
  }

  submitPromptFiles(requestId: string, files: File[]): void {
    if (!this.activePrompt || this.activePrompt.request.requestId !== requestId) return;
    const waiter = this.activePrompt;
    this.activePrompt = null;
    this.emitPrompt(null);

    if (files.length === 0) {
      waiter.resolve({ cancelled: true, files: [], references: [], usedApi: 'input_file' });
      return;
    }

    const references = files.map((f) =>
      this.registerFile(
        f,
        waiter.request.downloadId ? 'reimport_download' : 'file_picker',
        waiter.request.downloadId
      )
    );
    waiter.resolve({
      cancelled: false,
      files,
      references,
      usedApi: 'input_file',
    });
  }

  cancelPrompt(requestId: string): void {
    if (!this.activePrompt || this.activePrompt.request.requestId !== requestId) return;
    const waiter = this.activePrompt;
    this.activePrompt = null;
    this.emitPrompt(null);
    waiter.resolve({
      cancelled: true,
      files: [],
      references: [],
      usedApi: 'input_file',
    });
  }

  /**
   * Opens a browser file picker directly in UI contexts (using standard <input type="file">
   * across Chrome & Firefox, or optional feature-detected showOpenFilePicker).
   */
  async openFilePicker(options: FilePickerOptions = {}): Promise<FilePickerResult> {
    throwIfFileAborted(options.signal, 'File picker');

    if (this.queuedSelections.length > 0) {
      const queued = this.queuedSelections.shift()!;
      const references = queued.map((f) => this.registerFile(f, 'runtime_binding'));
      return {
        cancelled: queued.length === 0,
        files: queued,
        references,
        usedApi: 'runtime_binding',
      };
    }

    const acceptTokens = parseAcceptTokens(options.accept);
    const acceptAttr = acceptTokens.join(',');

    // Optional File System Access API only if explicitly requested AND feature-detected
    const maybeWindow = typeof window !== 'undefined' ? (window as unknown as {
      showOpenFilePicker?: (opts: Record<string, unknown>) => Promise<Array<{ getFile: () => Promise<File> }>>;
    }) : undefined;

    if (
      options.preferredApi === 'file_system_access_or_input' &&
      typeof maybeWindow?.showOpenFilePicker === 'function'
    ) {
      try {
        const pickerOpts: Record<string, unknown> = {
          multiple: Boolean(options.multiple),
        };
        const extList = acceptTokens
          .map((t) => (t.startsWith('.') ? t : !t.includes('/') ? `.${t}` : ''))
          .filter(Boolean);
        if (extList.length > 0) {
          pickerOpts.types = [
            {
              description: 'Supported files',
              accept: {
                'text/plain': extList,
              },
            },
          ];
        }
        const handles = await maybeWindow.showOpenFilePicker(pickerOpts);
        throwIfFileAborted(options.signal, 'File picker');
        const files = await Promise.all(handles.map((h) => h.getFile()));
        const references = files.map((f) => this.registerFile(f, 'file_picker'));
        return {
          cancelled: files.length === 0,
          files,
          references,
          usedApi: 'file_system_access',
        };
      } catch (err) {
        if (err instanceof FileProcessingError) throw err;
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') {
          return { cancelled: true, files: [], references: [], usedApi: 'file_system_access' };
        }
        // Fall through to standard <input type="file"> when restricted in iframe/extension context
      }
    }

    if (typeof document === 'undefined') {
      throw new FileProcessingError(
        'FILE_SELECTION_REQUIRED',
        'No pre-selected file was provided and interactive browser file picker UI is unavailable in this non-DOM context.'
      );
    }

    return await new Promise<FilePickerResult>((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = Boolean(options.multiple);
      if (acceptAttr) input.accept = acceptAttr;
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.style.opacity = '0';

      let settled = false;
      const cleanup = () => {
        options.signal?.removeEventListener('abort', onAbort);
        window.removeEventListener('focus', onWindowFocus);
        if (input.parentNode) input.parentNode.removeChild(input);
      };

      const finish = (files: File[]) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (files.length === 0) {
          resolve({ cancelled: true, files: [], references: [], usedApi: 'input_file' });
          return;
        }
        const references = files.map((f) => this.registerFile(f, 'file_picker'));
        resolve({ cancelled: false, files, references, usedApi: 'input_file' });
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new FileProcessingError('EXECUTION_CANCELLED', 'File selection was cancelled.'));
      };

      const onWindowFocus = () => {
        setTimeout(() => {
          if (!settled && (!input.files || input.files.length === 0)) {
            finish([]);
          }
        }, 350);
      };

      input.addEventListener('change', () => {
        const list = input.files ? Array.from(input.files) : [];
        finish(list);
      });
      input.addEventListener('cancel', () => {
        finish([]);
      });

      options.signal?.addEventListener('abort', onAbort, { once: true });
      window.addEventListener('focus', onWindowFocus, { once: true });

      document.body.appendChild(input);
      input.click();
    });
  }

  /**
   * Used during workflow execution when a Select File / Read Downloaded File node
   * needs an explicit user file selection. Uses bound files if provided, otherwise
   * triggers an interactive prompt listener in the UI if attached.
   */
  async requestExecutionSelection(options: {
    nodeId?: string;
    nodeLabel?: string;
    accept?: string[];
    multiple?: boolean;
    reason?: string;
    expectedFilename?: string;
    expectedSizeBytes?: number;
    downloadId?: string;
    signal?: AbortSignal;
  }): Promise<FilePickerResult> {
    throwIfFileAborted(options.signal, 'File selection');

    if (options.nodeId) {
      const bound = this.consumeBoundFilesForNode(options.nodeId);
      if (bound && bound.length > 0) {
        const references = bound.map((f) =>
          this.registerFile(
            f,
            options.downloadId ? 'reimport_download' : 'runtime_binding',
            options.downloadId
          )
        );
        return {
          cancelled: false,
          files: bound,
          references,
          usedApi: 'runtime_binding',
        };
      }
    }

    if (this.queuedSelections.length > 0) {
      const queued = this.queuedSelections.shift()!;
      const references = queued.map((f) =>
        this.registerFile(
          f,
          options.downloadId ? 'reimport_download' : 'runtime_binding',
          options.downloadId
        )
      );
      return {
        cancelled: queued.length === 0,
        files: queued,
        references,
        usedApi: 'runtime_binding',
      };
    }

    if (this.promptListeners.size > 0) {
      if (this.activePrompt) {
        throw new FileProcessingError(
          'CONCURRENCY_LIMIT_EXCEEDED',
          'Another file selection prompt is already waiting for user input.'
        );
      }

      const requestId = `prompt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const request: FilePickerPromptRequest = {
        requestId,
        nodeId: options.nodeId,
        nodeLabel: options.nodeLabel,
        accept: options.accept || [],
        multiple: Boolean(options.multiple),
        reason: options.reason || 'Select a local file to continue workflow execution.',
        expectedFilename: options.expectedFilename,
        expectedSizeBytes: options.expectedSizeBytes,
        downloadId: options.downloadId,
      };

      return await new Promise<FilePickerResult>((resolve, reject) => {
        const onAbort = () => {
          if (this.activePrompt?.request.requestId === requestId) {
            this.activePrompt = null;
            this.emitPrompt(null);
          }
          reject(new FileProcessingError('EXECUTION_CANCELLED', 'Workflow file selection cancelled.'));
        };

        options.signal?.addEventListener('abort', onAbort, { once: true });

        this.activePrompt = {
          request,
          resolve: (res) => {
            options.signal?.removeEventListener('abort', onAbort);
            resolve(res);
          },
          reject: (err) => {
            options.signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
        };
        this.emitPrompt(request);
      });
    }

    // No UI prompt listener attached and no pre-bound/queued files
    throw new FileProcessingError(
      'FILE_SELECTION_REQUIRED',
      'No local file was pre-selected for this step. Choose a file in the block Properties Panel or grant selection when prompted.'
    );
  }
}

export const filePickerService = new FilePickerService();
