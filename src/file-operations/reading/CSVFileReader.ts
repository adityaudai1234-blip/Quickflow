import { ReadCsvOptions, ReadCsvResult } from './FileTypes';
import { TextFileReader } from './TextFileReader';
import { parseCsvText } from './parsers/CSVParser';

export class CSVFileReader {
  constructor(private readonly textReader = new TextFileReader()) {}

  async readFile(file: File, options: ReadCsvOptions = {}): Promise<ReadCsvResult> {
    const textResult = await this.textReader.readFile(file, {
      encoding: options.encoding || 'utf-8',
      maxFileSizeBytes: options.maxFileSizeBytes,
      stripBom: true,
      signal: options.signal,
    });

    const parsed = await parseCsvText(textResult.text, options);
    return {
      ...parsed,
      metadata: textResult.metadata,
    };
  }
}

export const csvFileReader = new CSVFileReader();
