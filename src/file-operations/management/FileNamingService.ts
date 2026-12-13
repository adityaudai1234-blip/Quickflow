import { FilenameTemplateEngine, sanitizeFilenameSegment, sanitizeSubfolderPath, splitFilenameAndExtension } from './FilenameTemplateEngine';
import { GenerateFilenameOptions, GeneratedFilenameResult } from './FileManagementTypes';

export class FileNamingService {
  private readonly engine = new FilenameTemplateEngine();
  private readonly counters = new Map<string, number>();

  nextCounter(key = 'default', startAt = 1): number {
    const current = this.counters.get(key) ?? startAt - 1;
    const next = current + 1;
    this.counters.set(key, next);
    return next;
  }

  resetCounter(key?: string): void {
    if (key) {
      this.counters.delete(key);
    } else {
      this.counters.clear();
    }
  }

  generateFilename(options: GenerateFilenameOptions): GeneratedFilenameResult {
    const counterValue =
      typeof options.counter === 'number' && Number.isFinite(options.counter)
        ? options.counter
        : options.counterIncrementKey
        ? this.nextCounter(options.counterIncrementKey)
        : 1;

    return this.engine.render(
      options.template,
      {
        baseFilename: options.baseFilename,
        extension: options.extension,
        workflowName: options.workflowName,
        workflowId: options.workflowId,
        counter: counterValue,
        variables: options.variables,
      },
      {
        subfolder: options.subfolder,
        counterPadWidth: options.counterPadWidth,
        maxLength: options.maxLength,
        caseStyle: options.caseStyle,
        sanitizeInvalidChars: options.sanitizeInvalidChars,
      }
    );
  }

  normalizeSingleFilename(rawFilename: string, rawSubfolder?: string): {
    filename: string;
    subfolder?: string;
    relativePath: string;
  } {
    const split = splitFilenameAndExtension(rawFilename);
    const stem = sanitizeFilenameSegment(split.baseName || 'download') || 'download';
    const ext = split.extension ? `.${split.extension}` : '';
    const filename = `${stem}${ext}`;
    const sub = sanitizeSubfolderPath(rawSubfolder);
    const relativePath = sub.subfolder ? `${sub.subfolder}/${filename}` : filename;
    return {
      filename,
      subfolder: sub.subfolder,
      relativePath,
    };
  }
}
