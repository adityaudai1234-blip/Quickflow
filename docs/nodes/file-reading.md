---
title: File Reading & Validation Nodes (Phase 16)
description: Reference for Select File, Read Text File, Read CSV File, Read JSON File, Parse CSV/JSON Content, Get File Metadata, Validate File, and Read Downloaded File.
---

# File Reading & Processing Nodes (9 Blocks)

Phase 16 keeps **100% of file reading local and user-initiated**. Live browser `File` handles stay in transient runtime memory (`FilePickerService` keyed by `runtimeFileId`)—never serialized into storage—and throwing `FILE_REFERENCE_EXPIRED` cleanly if a service worker restarts between runs.

Default limits: `20 MB` max file size, `50,000` CSV rows, depth `100` for JSON, `100` UI preview rows, max `2` concurrent reads.

---

## Select File (`select_file`)

1. **Description**: Opens a user-initiated file picker (`<input type="file">`) and stores serializable `SelectedFileReference` metadata (`runtimeFileId`, sanitized basename, extension, MIME, byte size, `lastModified`).
2. **Purpose**: Secure entry point to read local `.txt`, `.csv`, `.tsv`, `.json`, or `.log` files into a workflow.
3. **Configuration Options**: `acceptedTypes`, `multiple`, `variableName`, `filesVariableName`, `metadataVariableName`, `required`, `promptMessage`.
4. **Example Usage**: `{ "acceptedTypes": ".csv,.json", "multiple": false, "variableName": "pickedFile", "required": true }`
5. **Common Errors**: `FILE_SELECTION_CANCELLED` if dismissed while `required: true`.
6. **Limitations**: Requires user gesture / extension page context; background headless runs cannot silently pick files off disk.

---

## Read Text File (`read_text_file`)

1. **Description**: Decodes UTF-8 or UTF-16 local text files with strict `TextDecoder(..., { fatal: true })`, BOM stripping, binary NUL-byte rejection, line-ending normalization, and character caps.
2. **Configuration Options**: `sourceVariable`, `encoding`, `maxFileSizeMb`, `maxChars`, `lineEndings` (`'preserve' | 'lf' | 'crlf'`), `trimWhitespace`, `stripBom`, `variableName`, `metadataVariableName`.
3. **Common Errors**: `INVALID_ENCODING` (binary/corrupt bytes), `FILE_TOO_LARGE`, `FILE_REFERENCE_EXPIRED`.

---

## Read CSV File (`read_csv_file`)

1. **Description**: Parses RFC-4180 CSV/TSV files locally into keyed objects or 2D arrays with custom delimiter, quoting, escaping, header deduplication, and row caps.
2. **Configuration Options**: `sourceVariable`, `delimiter`, `customDelimiter`, `firstRowHeaders`, `customHeaders`, `quoteChar`, `escapeChar`, `skipEmptyRows`, `trimCellValues`, `maxRows`, `maxFileSizeMb`, `outputFormat` (`'objects' | 'arrays'`), `encoding`, `variableName`, `headersVariableName`, `metadataVariableName`.
3. **Example Usage**: `{ "sourceVariable": "pickedFile", "delimiter": "auto", "firstRowHeaders": true, "outputFormat": "objects", "variableName": "csvRows" }`
4. **Common Errors**: `CSV_PARSE_ERROR` (unclosed quotes), prototype header keys stripped (`__proto__`).

---

## Read JSON File (`read_json_file`)

1. **Description**: Parses local `.json` files via native `JSON.parse()` with nesting depth bounds (`maxDepth`), prototype-key stripping, `expectedRootType` assertion, and dot/bracket `jsonPath` extraction.
2. **Configuration Options**: `sourceVariable`, `jsonPath`, `expectedRootType`, `maxDepth`, `maxFileSizeMb`, `encoding`, `variableName`, `metadataVariableName`.
3. **Common Errors**: `INVALID_JSON`, `JSON_PATH_NOT_FOUND`, `FILE_TOO_LARGE`.

---

## Parse CSV Content (`parse_csv_content`)

1. **Description**: Parses an in-memory CSV string or Phase 14 `GeneratedFileData` object already stored in a workflow variable.
2. **Configuration Options**: `sourceVariable`, `delimiter`, `customDelimiter`, `firstRowHeaders`, `customHeaders`, `quoteChar`, `escapeChar`, `skipEmptyRows`, `trimCellValues`, `maxRows`, `outputFormat`, `variableName`, `headersVariableName`.

---

## Parse JSON Content (`parse_json_content`)

1. **Description**: Parses an in-memory JSON string or Phase 14 `GeneratedFileData` payload via `JSON.parse()` with depth limits and optional `jsonPath`.
2. **Configuration Options**: `sourceVariable`, `jsonPath`, `expectedRootType`, `maxDepth`, `variableName`.

---

## Get File Metadata (`get_file_metadata`)

1. **Description**: Inspects sanitized basename, extension, MIME type, byte size, formatted size, `lastModified`, empty flag, and detected format without reading full file bytes.
2. **Configuration Options**: `sourceVariable`, `acceptedTypes`, `variableName`.

---

## Validate File (`validate_file`)

1. **Description**: Validates extension, MIME type, min/max file size, encoding, required CSV column headers, and required JSON top-level keys before committing reads.
2. **Configuration Options**: `sourceVariable`, `acceptedExtensions`, `acceptedMimeTypes`, `expectedFormat`, `minSizeBytes`, `maxFileSizeMb`, `allowEmpty`, `requiredCsvColumns`, `requiredJsonKeys`, `delimiter`, `customDelimiter`, `encoding`, `failOnInvalid`, `variableName`.
3. **Limitations**: Never mutates or overwrites existing workflow data variables if validation fails.

---

## Read Downloaded File (`read_downloaded_file`)

1. **Description**: Looks up a QuickFlow download record, prompts explicit user file selection (never auto-reads Downloads), scores filename/byte-size verification match, and parses text/CSV/JSON cleanly.
2. **Configuration Options**: `downloadId`, `expectedFilename`, `parseMode`, `delimiter`, `customDelimiter`, `firstRowHeaders`, `jsonPath`, `encoding`, `failOnMismatch`, `required`, `variableName`, `dataVariableName`, `metadataVariableName`, `matchVariableName`.
3. **Limitations**: Browser extensions cannot silently open files from the Downloads directory by path; explicit selection is required by platform security rules.
