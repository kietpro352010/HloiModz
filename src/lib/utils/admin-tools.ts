export interface KeyBatchAnalysis {
  totalNonEmptyLines: number;
  validUniqueKeys: string[];
  duplicateCount: number;
  blankLineCount: number;
}

/**
 * Parses a multiline raw license-key batch, counting blank lines and duplicates
 * while preserving original insertion order for unique keys.
 */
export function analyzeRawKeyBatch(raw: string): KeyBatchAnalysis {
  const lines = raw.split(/\r?\n/);
  const seen = new Set<string>();
  const validUniqueKeys: string[] = [];
  let totalNonEmptyLines = 0;
  let duplicateCount = 0;
  let blankLineCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (lines.length > 1 || raw.length > 0) {
        blankLineCount += 1;
      }
      continue;
    }
    totalNonEmptyLines += 1;
    if (seen.has(trimmed)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(trimmed);
    validUniqueKeys.push(trimmed);
  }

  return {
    totalNonEmptyLines,
    validUniqueKeys,
    duplicateCount,
    blankLineCount,
  };
}

/**
 * Escapes a single CSV cell and guards against spreadsheet formula injection
 * (=, +, -, @, |, tab, CR), including cells prefixed with leading whitespace.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '""';
  }
  // Strip ASCII control bytes (preserving tab/CR/LF first), flatten embedded newlines,
  // then guard against spreadsheet formula triggers even after leading whitespace.
  let text = String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r?\n/g, " / ");
  if (/^[\s]*[=+\-@|\t\r]/.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildUtf8CsvContent(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(",")
  );
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

export function downloadUtf8Csv(
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  const csv = buildUtf8CsvContent(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
