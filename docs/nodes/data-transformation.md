---
title: Data Transformation & Export Nodes (Phase 14)
description: Complete 21-block reference for cleaning, filtering, sorting, shaping, aggregating, formatting, regex matching, column mapping, and CSV/JSON/TXT generation.
---

# Data Transformation & Export Nodes (21 Blocks)

Phase 14 executes **100% locally in deterministic TypeScript** (`src/core/transformation/`) without `eval()`, `new Function()`, or mutating source workflow variables. Transformation arrays are bounded safely at `25,000` records max.

Every block uses standard handles (`input` → `output`) and supports live **Preview Result** testing directly inside the Properties Panel.

---

## Cleaning & Normalization Blocks

### Clean Text (`clean_text`)
- **Purpose**: Normalizes text strings, arrays, or record fields in one pass.
- **Inputs / Outputs**: Reads `sourceVariable` → writes clean clone to `variableName`.
- **Configuration**: `sourceVariable`, `variableName`, `targetFields`, `trimWhitespace`, `collapseSpaces`, `removeLineBreaks`, `stripHtmlTags`, `decodeHtmlEntities`, `unicodeNormalize` (`NFC`/`NFKC`), `caseTransform` (`lower`/`upper`/`titlecase`), `stripMode`, `stripPattern`, `stripCharacters`.
- **Limitations**: Custom regex patterns pass through `validateSafeRegex()` (`ReDoS` prevention).

### Remove Empty Values (`remove_empty_values`)
- **Purpose**: Strips `null`, `undefined`, blank/whitespace strings, empty arrays, or empty objects recursively while preserving `0` and `false` by default.
- **Configuration**: `sourceVariable`, `variableName`, `targetFields`, `removeNull`, `removeUndefined`, `removeEmptyStrings`, `removeWhitespaceStrings`, `removeEmptyArrays`, `removeEmptyObjects`, `preserveZero`, `preserveFalse`, `recursive`.
- **Example**: `{ "sourceVariable": "raw", "preserveZero": true, "preserveFalse": true, "recursive": true, "variableName": "compact" }`.

### Remove Empty Records (`remove_empty_records`)
- **Purpose**: Drops completely empty record objects or records missing required fields.
- **Configuration**: `sourceVariable`, `variableName`, `checkMode` (`'all_empty' | 'required_fields'`), `requiredFields`, `preserveZero`, `preserveFalse`.

### Normalize Data (`normalize_data`)
- **Purpose**: Trims field names, normalizes Unicode, converts boolean/number strings, formats explicit dates, and resolves relative URLs cleanly.
- **Configuration**: `sourceVariable`, `variableName`, `targetFields`, `normalizeStrings`, `unicodeForm`, `normalizeNumbers`, `normalizeDates`, `dateInputFormat`, `dateOutputFormat`, `dateTimezone`, `normalizeBooleans`, `normalizeUrls`, `baseUrl`, `trimFieldNames`.

---

## Filtering, Sorting & Reshaping Blocks

### Filter Records (`filter_records`)
- **Purpose**: Filters arrays with nested `AND`/`OR` rule groups across text, numeric, empty, boolean, and safe regex operators.
- **Configuration**: `sourceVariable`, `variableName`, `logicOperator` (`'AND' | 'OR'`), `rules`, `caseSensitive`.
- **Example**: Keep rows where `status === "active"` AND `price >= 20`.

### Sort Records (`sort_records`)
- **Purpose**: Non-mutating stable multi-field sort (`asc` / `desc`) with explicit `text`, `number`, `date`, or `auto` comparison.
- **Configuration**: `sourceVariable`, `variableName`, `sortRules` (`[{ field, direction, type, nullsPosition }]`).

### Select Fields (`select_fields`)
- **Purpose**: Projects only specific columns or nested dot paths (e.g., `pricing.amount`) with optional aliases.
- **Configuration**: `sourceVariable`, `variableName`, `fields`, `missingFieldBehavior`, `preserveNestedStructure`.
- **Limitations**: Prototype keys (`__proto__`, `constructor`, `prototype`) are blocked.

### Rename Fields (`rename_fields`)
- **Purpose**: Renames object/record property keys safely with conflict policies (`error`, `skip`, `overwrite`).
- **Configuration**: `sourceVariable`, `variableName`, `mappings`, `conflictPolicy`.

### Merge Objects (`merge_objects`)
- **Purpose**: Combines multiple workflow variables via `deep_object`, `shallow_object`, `append_arrays`, or `records_by_key` join.
- **Configuration**: `sourceVariables`, `variableName`, `mergeMode`, `matchKey`, `selectedFields`, `arrayMergePolicy`, `conflictStrategy`.

### Split Data (`split_data`)
- **Purpose**: Splits an array into fixed-size chunks (`chunkSize`), fixed batch count (`groupCount`), or partitions keyed by a field value (`splitField`).
- **Configuration**: `sourceVariable`, `variableName`, `splitMode`, `chunkSize`, `groupCount`, `splitField`, `emptyFieldGroupName`.

### Group Records (`group_records`)
- **Purpose**: Groups array items by one or more fields into keyed buckets or nested trees.
- **Configuration**: `sourceVariable`, `variableName`, `groupByFields`, `outputMode`, `includeCounts`.

### Aggregate Data (`aggregate_data`)
- **Purpose**: Computes `count`, `unique_count`, `sum`, `average`, `minimum`, `maximum`, and `median` globally or per `groupByField`.
- **Configuration**: `sourceVariable`, `variableName`, `metrics`, `groupByField`, `invalidNumericPolicy`.

---

## Formatting, Regex, Type Conversion & Column Mapping

### Format Numbers (`format_numbers`)
- **Purpose**: Formats numbers as decimals, currencies (`USD`, `EUR`, etc.), or percentages with locale grouping and optional suffix/prefix.
- **Configuration**: `sourceVariable`, `variableName`, `targetFields`, `locale`, `style`, `currencyCode`, `decimals`, `useGrouping`, `prefix`, `suffix`, `keepOriginalField`, `originalSuffix`, `invalidValueBehavior`.

### Format Dates (`format_dates`)
- **Purpose**: Validates dates against an **explicit** `inputFormat` (never guessing ambiguous `DD/MM/YYYY` vs `MM/DD/YYYY` strings) and outputs ISO, date-only, datetime, long format, or timestamp in a target timezone.
- **Configuration**: `sourceVariable`, `variableName`, `targetFields`, `inputFormat`, `outputFormat`, `timezone`, `locale`, `invalidDateBehavior`.

### Replace Text (`replace_text`)
- **Purpose**: Replaces literal substrings or safe regex patterns across strings, arrays, or selected object fields.
- **Configuration**: `sourceVariable`, `variableName`, `targetFields`, `searchPattern`, `replaceWith`, `matchMode`, `replaceAll`, `caseSensitive`, `regexFlags`.

### Extract Text Patterns (`extract_text_patterns`)
- **Purpose**: Extracts `email`, `url`, `number`, custom regex matches, or named capture groups into structured variables or new fields.
- **Configuration**: `sourceVariable`, `variableName`, `sourceField`, `preset`, `pattern`, `flags`, `extractAll`, `captureGroup`, `includeNamedGroups`, `outputMode`, `outputFieldName`.

### Convert Data Types (`convert_data_types`)
- **Purpose**: Converts specific fields to `string`, `number`, `integer`, `boolean`, `null`, `array`, or `object` with optional strict validation.
- **Configuration**: `sourceVariable`, `variableName`, `rules`, `emptyValuePolicy`, `strictValidation`.

### Map Columns (`map_columns`)
- **Purpose**: Visual column mapper to reorder, rename, set defaults, and run inline transforms (`trim`, `to_number`, `resolve_url`, `keep_text`) in one step.
- **Configuration**: `sourceVariable`, `variableName`, `mappings`, `includeUnmappedFields`, `overwriteExisting`.

---

## Local Export Generation Blocks (In-Memory Payloads)

::: info Export Generation vs File Download
`generate_csv`, `generate_json`, and `generate_text_file` generate `GeneratedFileData` cleanly in local workflow memory without touching disk. Pass `fileVariableName` to [Download Generated File](/nodes/file-operations#download-generated-file-download-generated-file) to save to the browser's Downloads directory.
:::

### Generate CSV (`generate_csv`)
- **Purpose**: Serializes records to RFC-4180 CSV with custom delimiters (`,` / `;` / `\t`), optional UTF-8 BOM, nested object flattening, and array join/JSON policies.
- **Configuration**: `sourceVariable`, `variableName` (compact summary), `fileVariableName` (`GeneratedFileData`), `filename`, `includeHeaders`, `columns`, `delimiter`, `quoteChar`, `lineEnding`, `includeBom`, `emptyValueBehavior`, `flattenNestedObjects`, `arrayPolicy`.

### Generate JSON (`generate_json`)
- **Purpose**: Builds compact or pretty-printed JSON `GeneratedFileData` with field inclusion/exclusion and optional `rootKey` wrapper.
- **Configuration**: `sourceVariable`, `variableName`, `fileVariableName`, `filename`, `prettyPrint`, `indentSpaces`, `includeFields`, `excludeFields`, `flattenNestedObjects`, `rootMode`, `rootKey`.

### Generate Text File (`generate_text_file`)
- **Purpose**: Produces UTF-8 `.txt` reports from static content, a variable, template text, or per-record `{{field}}` layouts with header/footer lines.
- **Configuration**: `sourceVariable`, `variableName`, `fileVariableName`, `filename`, `contentMode`, `staticContent`, `templateContent`, `recordTemplate`, `recordSeparator`, `headerText`, `footerText`, `lineEnding`.
