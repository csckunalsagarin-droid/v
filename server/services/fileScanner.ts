import fs from 'node:fs';
import path from 'node:path';

export interface FileSecurityScanResult {
  passed: boolean;
  detectedMimeSignature: string;
  findings: string[];
  piiDetected: boolean;
  scannedBytes: number;
  scannedAt: string;
}

export interface SafeDatasetSamplePreview {
  format: 'csv' | 'tsv' | 'json' | 'jsonl';
  columns: string[];
  rows: Array<Record<string, string>>;
  totalSampledRows: number;
  previewText: string;
}

function matchMagicBytes(buf: Buffer): string {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 6 &&
    (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buf.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return 'image/gif';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    return 'application/zip';
  }
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    return 'application/gzip';
  }
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'PAR1') {
    return 'application/vnd.apache.parquet';
  }
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) {
    return 'application/x-msdownload-pe';
  }
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return 'application/x-elf';
  }
  return 'application/octet-stream-or-text';
}

const SECRET_LEAK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Private cryptographic key header', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'AWS Access Key ID pattern', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'Live secret token prefix', regex: /\b(?:sk_live_|rzp_live_|ghp_|xoxb-)[A-Za-z0-9_]{12,}\b/ },
];

const STRICT_PII_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'US Social Security Number (SSN) pattern', regex: /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/ },
  { label: 'Indian PAN card identifier pattern', regex: /\b[A-Z]{5}\d{4}[A-Z]\b/ },
  { label: 'Payment card (Visa/Mastercard/Amex) 15–16 digit number', regex: /\b(?:4\d{3}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}|5[1-5]\d{2}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}|3[47]\d{2}[\s-]?\d{6}[\s-]?\d{5})\b/ },
  { label: 'Aadhaar-style 12-digit spaced/hyphenated national ID', regex: /\b[2-9]\d{3}[\s-]\d{4}[\s-]\d{4}\b/ },
];

const SENSITIVE_FIELD_HEADER_REGEX =
  /(?:^|["',\s{])(ssn|social_security|aadhaar|aadhar|pan_number|pan_card|passport_no|passport_number|credit_card|card_number|cvv|bank_account|iban|password|passwd|password_hash|secret_key|private_key)(?:["':,\s}]|$)/i;

const BANNED_ARCHIVE_EXECUTABLES = /\.(?:exe|bat|cmd|vbs|scr|pif|com|msi|ps1)\b/i;

function scanDatasetTextForPii(sampleText: string): string[] {
  const piiFindings: string[] = [];

  for (const pat of STRICT_PII_PATTERNS) {
    if (pat.regex.test(sampleText)) {
      piiFindings.push(`Strict PII policy violation: ${pat.label} detected.`);
    }
  }

  // Inspect header/key names in first 8 KB for raw sensitive personal/credential columns
  const headerSlice = sampleText.slice(0, 8192);
  const headerMatch = headerSlice.match(SENSITIVE_FIELD_HEADER_REGEX);
  if (headerMatch) {
    piiFindings.push(
      `Strict PII policy violation: Restricted personal or credential field "${headerMatch[1]}" is not permitted in marketplace datasets or previews.`
    );
  }

  // Detect bulk unredacted personal email addresses (ignores @example.com / masked *** values)
  const emailMatches = sampleText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  const nonRedactedEmails = emailMatches.filter((em) => {
    const lower = em.toLowerCase();
    return (
      !lower.includes('***') &&
      !lower.includes('redacted') &&
      !lower.endsWith('@example.com') &&
      !lower.endsWith('@example.org') &&
      !lower.endsWith('.local')
    );
  });
  if (nonRedactedEmails.length >= 2) {
    piiFindings.push(
      `Strict PII policy violation: ${nonRedactedEmails.length} unredacted personal email addresses detected. Anonymize or redact emails before uploading.`
    );
  }

  // Detect bulk unredacted phone numbers
  const phoneMatches = sampleText.match(/(?:\+\d{1,3}[\s-]?)?\b[6-9]\d{9}\b/g) || [];
  if (phoneMatches.length >= 2) {
    piiFindings.push(
      `Strict PII policy violation: ${phoneMatches.length} unredacted personal mobile/phone numbers detected. Redact phone numbers before uploading.`
    );
  }

  return piiFindings;
}

export async function scanUploadedFile(
  filePath: string,
  kind: 'software' | 'ai_model' | 'data' | 'data_sample' | 'preview'
): Promise<FileSecurityScanResult> {
  const fd = await fs.promises.open(filePath, 'r');
  try {
    const stat = await fd.stat();
    const sampleSize = Math.min(stat.size, 512 * 1024);
    const buffer = Buffer.alloc(sampleSize);
    await fd.read(buffer, 0, sampleSize, 0);

    const detectedMimeSignature = matchMagicBytes(buffer);
    const findings: string[] = [];
    let piiDetected = false;

    if (stat.size === 0) {
      findings.push('Uploaded file is empty (0 bytes).');
    }

    if (kind === 'preview') {
      if (stat.size > 15 * 1024 * 1024) {
        findings.push('Preview file exceeds the 15 MB maximum limit.');
      }
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(detectedMimeSignature)) {
        findings.push(
          `Preview media failed magic-byte signature verification (detected: ${detectedMimeSignature}). Accepted formats: PNG, JPG, WebP, and animated GIF.`
        );
      }
    }

    if (kind === 'data' || kind === 'data_sample' || kind === 'ai_model') {
      if (
        detectedMimeSignature === 'application/x-msdownload-pe' ||
        detectedMimeSignature === 'application/x-elf'
      ) {
        findings.push(
          `Executable binary signature (${detectedMimeSignature}) is not permitted in ${kind} uploads.`
        );
      }
    }

    if (kind === 'software' && detectedMimeSignature === 'application/zip') {
      const asciiView = buffer.toString('latin1');
      if (BANNED_ARCHIVE_EXECUTABLES.test(asciiView)) {
        findings.push(
          'Software archive contains prohibited Windows executable/script payload (.exe, .bat, .cmd, .vbs, .ps1, .msi).'
        );
      }
    }

    // Check UTF-8 text head for script injections & secret key leaks
    const sampleText = buffer.toString('utf8');
    if (kind === 'preview' && /<script[\s>]/i.test(sampleText)) {
      findings.push('Suspicious script markup detected inside preview payload.');
    }
    for (const pat of SECRET_LEAK_PATTERNS) {
      if (pat.regex.test(sampleText)) {
        findings.push(`Potential credential exposure detected: ${pat.label}.`);
      }
    }

    // Strict PII scanning for Data Marketplace full files & safe sample previews
    if (kind === 'data' || kind === 'data_sample') {
      if (
        detectedMimeSignature !== 'application/zip' &&
        detectedMimeSignature !== 'application/gzip' &&
        detectedMimeSignature !== 'application/vnd.apache.parquet'
      ) {
        const piiIssues = scanDatasetTextForPii(sampleText);
        if (piiIssues.length > 0) {
          piiDetected = true;
          findings.push(...piiIssues);
        }
      }
    }

    return {
      passed: findings.length === 0,
      detectedMimeSignature,
      findings,
      piiDetected,
      scannedBytes: sampleSize,
      scannedAt: new Date().toISOString(),
    };
  } finally {
    await fd.close();
  }
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export async function extractSafeDatasetSamplePreview(
  filePath: string,
  originalFilename: string
): Promise<SafeDatasetSamplePreview> {
  const ext = path.extname(originalFilename).toLowerCase();
  const raw = await fs.promises.readFile(filePath, 'utf8');
  const sliced = raw.slice(0, 64 * 1024);

  if (ext === '.json') {
    const parsed = JSON.parse(raw) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { data?: unknown[] }).data)
        ? (parsed as { data: unknown[] }).data
        : [parsed];
    const limited = arr.slice(0, 20).map((item) => {
      const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : { value: item };
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj).slice(0, 12)) {
        out[k] = typeof v === 'object' && v !== null ? JSON.stringify(v).slice(0, 120) : String(v ?? '');
      }
      return out;
    });
    const columns = Array.from(new Set(limited.flatMap((r) => Object.keys(r)))).slice(0, 12);
    return {
      format: 'json',
      columns,
      rows: limited,
      totalSampledRows: arr.length,
      previewText: JSON.stringify(limited.slice(0, 8), null, 2).slice(0, 4000),
    };
  }

  if (ext === '.jsonl') {
    const lines = sliced
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const limited = lines.slice(0, 20).map((line) => {
      const obj = JSON.parse(line) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj).slice(0, 12)) {
        out[k] = typeof v === 'object' && v !== null ? JSON.stringify(v).slice(0, 120) : String(v ?? '');
      }
      return out;
    });
    const columns = Array.from(new Set(limited.flatMap((r) => Object.keys(r)))).slice(0, 12);
    return {
      format: 'jsonl',
      columns,
      rows: limited,
      totalSampledRows: lines.length,
      previewText: lines.slice(0, 10).join('\n').slice(0, 4000),
    };
  }

  const delimiter = ext === '.tsv' ? '\t' : ',';
  const lines = sliced
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  if (lines.length === 0) {
    throw new Error('Sample file contains zero rows.');
  }
  const headers = parseDelimitedLine(lines[0], delimiter).slice(0, 16);
  const rows = lines.slice(1, 21).map((line) => {
    const values = parseDelimitedLine(line, delimiter);
    const rowObj: Record<string, string> = {};
    headers.forEach((col, idx) => {
      rowObj[col || `col_${idx + 1}`] = (values[idx] ?? '').slice(0, 160);
    });
    return rowObj;
  });

  return {
    format: ext === '.tsv' ? 'tsv' : 'csv',
    columns: headers,
    rows,
    totalSampledRows: Math.max(0, lines.length - 1),
    previewText: lines.slice(0, 12).join('\n').slice(0, 4000),
  };
}
