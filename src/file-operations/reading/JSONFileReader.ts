import { ReadJsonOptions, ReadJsonResult } from './FileTypes';
import { TextFileReader } from './TextFileReader';
import { parseJsonText } from './parsers/JSONParser';

export class JSONFileReader {
  constructor(private readonly textReader = new TextFileReader()) {}

  async readFile(file: File, options: ReadJsonOptions = {}): Promise<ReadJsonResult> {
    const textResult = await this.textReader.readFile(file, {
      encoding: options.encoding || 'utf-8',
      maxFileSizeBytes: options.maxFileSizeBytes,
      stripBom: true,
      signal: options.signal,
    });

    const parsed = parseJsonText(textResult.text, options);
    return {
      ...parsed,
      metadata: textResult.metadata,
    };
  }
}

export const jsonFileReader = new JSONFileReader();
