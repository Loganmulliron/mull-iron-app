import { strFromU8, unzipSync } from 'fflate';
import { allStatuses, defaultDeliverySettings, normalizeStatus, type DeliverySettings } from './delivery';
import {
  canonicalCategory,
  DEFAULT_CATEGORIES,
  excelSerialToIso,
  type ScheduleCategory,
  type SchedulePriority,
  type ScheduleTask,
} from './schedule';

export type ImportKind = 'auto' | 'deliveries' | 'schedule';
export type DetectedType = 'deliveries' | 'schedule';

export type SpreadsheetCell = {
  value: string;
  fill: string;
  date: boolean;
};

export type SpreadsheetSheet = {
  name: string;
  rows: SpreadsheetCell[][];
  skippedHiddenRows: number;
};

export type ImportedJob = {
  jobNumber: string;
  jobName: string;
  pmName: string;
  foreman: string;
};

export type ImportedDelivery = {
  jobNumber: string;
  jobName: string;
  loadNumber: string;
  trailer: string;
  status: string;
  shipper: string;
  truckType: string;
  shipDate: string;
  deliveryTime: string;
  deliveryAddress: string;
  siteContacts: string;
  siteContactPhones: string;
  pmName: string;
  pieces: string;
  notes: string;
  weightLb?: number;
};

export type ImportPayload = {
  jobs: ImportedJob[];
  deliveries: ImportedDelivery[];
  schedule: ScheduleTask[];
};

export type ImportPreview = {
  detectedType: DetectedType;
  sheetName: string;
  totalRows: number;
  jobCount: number;
  deliveryCount: number;
  scheduleRowCount: number;
  sampleRows: Record<string, string>[];
  warnings: string[];
  detectedColumns: Record<string, string>;
  parsedPayload: ImportPayload;
  skippedHiddenRows: number;
};

export type ImportParseOptions = {
  kind?: ImportKind;
  categories?: ScheduleCategory[];
  deliverySettings?: DeliverySettings;
  skipHiddenRows?: boolean;
};

const INDEXED_COLORS = [
  '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080',
  '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF',
  '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696',
  '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333',
];

const BUILTIN_DATE_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

function xmlText(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

function attr(tag: string, name: string): string {
  return new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
}

function rowIsHidden(attrs: string): boolean {
  const value = /(?:^|\s)hidden\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const raw = (value?.[1] ?? value?.[2] ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

function rowHasContent(row: SpreadsheetCell[]): boolean {
  return denseRow(row).some((cell) => cell.value.trim() || cell.fill);
}

function hexRgb(value: string): string {
  const raw = value.replace(/^#/, '').toUpperCase();
  if (/^[0-9A-F]{8}$/.test(raw)) return raw.slice(2);
  if (/^[0-9A-F]{6}$/.test(raw)) return raw;
  return '';
}

function applyTint(hex: string, tint: number): string {
  if (!hex || !tint) return hex;
  const next = [0, 2, 4].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16);
    const mixed = tint < 0 ? channel * (1 + tint) : channel + (255 - channel) * tint;
    return Math.max(0, Math.min(255, Math.round(mixed))).toString(16).padStart(2, '0');
  });
  return next.join('').toUpperCase();
}

function rgbDistance(left: string, right: string): number {
  const a = hexRgb(left);
  const b = hexRgb(right);
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const dr = parseInt(a.slice(0, 2), 16) - parseInt(b.slice(0, 2), 16);
  const dg = parseInt(a.slice(2, 4), 16) - parseInt(b.slice(2, 4), 16);
  const db = parseInt(a.slice(4, 6), 16) - parseInt(b.slice(4, 6), 16);
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function isBlankFill(hex: string): boolean {
  const value = hexRgb(hex);
  if (!value) return true;
  return value === 'FFFFFF' || value === '000000' || rgbDistance(value, 'F2F2F2') < 12;
}

export function nearestScheduleColor(hex: string, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): ScheduleCategory | null {
  const value = hexRgb(hex);
  if (!value || isBlankFill(value)) return null;
  let best: ScheduleCategory | null = null;
  let bestDistance = 72;
  for (const category of categories) {
    const distance = rgbDistance(value, category.color);
    if (distance < bestDistance) {
      best = category;
      bestDistance = distance;
    }
  }
  return best;
}

function parseThemeColors(xml: string): string[] {
  if (!xml) return [];
  const scheme = /<a:clrScheme[\s\S]*?<\/a:clrScheme>/.exec(xml)?.[0] ?? xml;
  const names = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
  return names.map((name) => {
    const block = new RegExp(`<a:${name}[^>]*>([\\s\\S]*?)</a:${name}>`).exec(scheme)?.[1] ?? '';
    return hexRgb(/srgbClr[^>]*val="([^"]+)"/.exec(block)?.[1] ?? /lastClr="([^"]+)"/.exec(block)?.[1] ?? '');
  });
}

function colorFromTag(tag: string, theme: string[]): string {
  const rgb = hexRgb(attr(tag, 'rgb'));
  if (rgb) return applyTint(rgb, Number(attr(tag, 'tint') || 0));
  const indexed = attr(tag, 'indexed');
  if (indexed) return INDEXED_COLORS[Number(indexed)] ?? '';
  const themeIndex = attr(tag, 'theme');
  if (themeIndex) {
    const mapped = [1, 0, 3, 2, 4, 5, 6, 7, 8, 9, 10, 11][Number(themeIndex)] ?? Number(themeIndex);
    return applyTint(theme[mapped] ?? '', Number(attr(tag, 'tint') || 0));
  }
  return '';
}

function parseStyles(xml: string, theme: string[]): { fills: string[]; dateStyles: boolean[] } {
  const fillsXml = /<fills[^>]*>([\s\S]*?)<\/fills>/.exec(xml)?.[1] ?? '';
  const fills = [...fillsXml.matchAll(/<fill\b[^>]*>([\s\S]*?)<\/fill>/g)].map((match) => {
    const fg = /<(?:fgColor|bgColor)\b([^>]*)\/?>/.exec(match[1]);
    return fg ? colorFromTag(fg[1], theme) : '';
  });
  const custom = new Map<number, string>();
  for (const match of xml.matchAll(/<numFmt\b([^>]*)\/?>/g)) {
    custom.set(Number(attr(match[1], 'numFmtId')), attr(match[1], 'formatCode'));
  }
  const xfsXml = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? '';
  const dateStyles: boolean[] = [];
  const fillIds: number[] = [];
  for (const match of xfsXml.matchAll(/<xf\b([^>]*)\/?>/g)) {
    const numFmtId = Number(attr(match[1], 'numFmtId') || 0);
    const format = custom.get(numFmtId) ?? '';
    dateStyles.push(BUILTIN_DATE_FMTS.has(numFmtId) || /[ymdhs]/i.test(format.replace(/\[[^\]]*]/g, '')));
    fillIds.push(Number(attr(match[1], 'fillId') || 0));
  }
  return {
    fills: fillIds.map((id) => fills[id] ?? ''),
    dateStyles,
  };
}

function sharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) =>
    [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((part) => xmlText(part[1])).join(''),
  );
}

function sheetPath(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  return `xl/${target.replace(/^\.\//, '')}`;
}

function readSheetCells(
  files: Record<string, Uint8Array>,
  path: string,
  shared: string[],
  fills: string[],
  dateStyles: boolean[],
  skipHiddenRows = true,
): { rows: SpreadsheetCell[][]; skippedHiddenRows: number } {
  if (!path || !files[path]) return { rows: [], skippedHiddenRows: 0 };
  const sheet = strFromU8(files[path]);
  const rows: SpreadsheetCell[][] = [];
  let skippedHiddenRows = 0;
  for (const rowMatch of sheet.matchAll(/<row\b([^>]*)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowAttrs = rowMatch[1] ?? rowMatch[2] ?? '';
    const row: SpreadsheetCell[] = [];
    for (const cell of (rowMatch[3] ?? '').matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g)) {
      const attrs = cell[1] ?? cell[3] ?? '';
      const body = cell[2] ?? '';
      const ref = attr(attrs, 'r');
      const index = ref ? colIndex(ref) : row.length;
      const type = attr(attrs, 't');
      const style = Number(attr(attrs, 's') || 0);
      let value = '';
      if (type === 'inlineStr') value = xmlText(/<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1] ?? '');
      else if (type === 's') value = shared[Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '')] ?? '';
      else if (type === 'b') value = (/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '') === '1' ? 'TRUE' : 'FALSE';
      else value = xmlText(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1] ?? '');
      const date = Boolean(dateStyles[style]) && /^\d+(\.\d+)?$/.test(value);
      if (date) value = excelSerialToIso(value);
      if (index < 0) continue;
      row[index] = { value, fill: fills[style] ?? '', date: Boolean(date) };
    }
    const dense = denseRow(row);
    if (skipHiddenRows && rowIsHidden(rowAttrs)) {
      if (rowHasContent(dense)) skippedHiddenRows += 1;
      continue;
    }
    rows.push(dense);
  }
  return { rows, skippedHiddenRows };
}

function denseRow(row: SpreadsheetCell[] | undefined): SpreadsheetCell[] {
  if (!row?.length) return [];
  const dense: SpreadsheetCell[] = [];
  for (let index = 0; index < row.length; index += 1) {
    const cell = row[index];
    dense.push({
      value: String(cell?.value ?? ''),
      fill: String(cell?.fill ?? ''),
      date: Boolean(cell?.date),
    });
  }
  return dense;
}

function headerValues(row: SpreadsheetCell[] | undefined): string[] {
  return denseRow(row).map((cell) => cell.value);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((item) => item.some((value) => value.trim()));
}

function csvSheets(text: string): SpreadsheetSheet[] {
  return [{
    name: 'CSV',
    rows: parseCsv(text).map((row) => row.map((value) => ({ value, fill: '', date: false }))),
    skippedHiddenRows: 0,
  }];
}

export function readSpreadsheet(bytes: Uint8Array, filename = '', options: { skipHiddenRows?: boolean } = {}): SpreadsheetSheet[] {
  const skipHiddenRows = options.skipHiddenRows !== false;
  const lower = filename.toLowerCase();
  const zip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!zip || lower.endsWith('.csv')) {
    return csvSheets(new TextDecoder('utf-8').decode(bytes));
  }
  const files = unzipSync(bytes);
  const workbook = files['xl/workbook.xml'] ? strFromU8(files['xl/workbook.xml']) : '';
  const rels = files['xl/_rels/workbook.xml.rels'] ? strFromU8(files['xl/_rels/workbook.xml.rels']) : '';
  const shared = files['xl/sharedStrings.xml'] ? sharedStrings(strFromU8(files['xl/sharedStrings.xml'])) : [];
  const themeFile = Object.keys(files).find((name) => /xl\/theme\/theme\d+\.xml$/.test(name));
  const theme = parseThemeColors(themeFile && files[themeFile] ? strFromU8(files[themeFile]) : '');
  const styles = files['xl/styles.xml'] ? parseStyles(strFromU8(files['xl/styles.xml']), theme) : { fills: [], dateStyles: [] };
  const sheets = [...workbook.matchAll(/<sheet\b([^>]*)\/?>/g)].map((match) => {
    const name = xmlText(attr(match[1], 'name') || 'Sheet');
    const relId = attr(match[1], 'r:id') || attr(match[1], 'id');
    const target = new RegExp(`Id="${relId}"[^>]*Target="([^"]+)"`).exec(rels)?.[1]
      ?? new RegExp(`Target="([^"]+)"[^>]*Id="${relId}"`).exec(rels)?.[1]
      ?? '';
    return { name, path: sheetPath(target) };
  }).filter((sheet) => sheet.path);
  const fallback = Object.keys(files).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort();
  const list = sheets.length ? sheets : fallback.map((path, index) => ({ name: `Sheet${index + 1}`, path }));
  return list.map((sheet) => {
    const parsed = readSheetCells(files, sheet.path, shared, styles.fills, styles.dateStyles, skipHiddenRows);
    return {
      name: sheet.name,
      rows: parsed.rows,
      skippedHiddenRows: parsed.skippedHiddenRows,
    };
  });
}

function cellValue(row: SpreadsheetCell[] | undefined, index: number): string {
  if (index < 0) return '';
  return String(row?.[index]?.value ?? '').trim();
}

function cellFill(row: SpreadsheetCell[] | undefined, index: number): string {
  if (index < 0) return '';
  return String(row?.[index]?.fill ?? '');
}

function normalizeHeader(value: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function headerKey(value: string): string {
  return normalizeHeader(value).replace(/[^a-z0-9]+/g, ' ').trim();
}

function headerEquals(header: string, alias: string): boolean {
  const left = normalizeHeader(header);
  const right = normalizeHeader(alias);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftKey = headerKey(header);
  const rightKey = headerKey(alias);
  return Boolean(leftKey) && leftKey === rightKey;
}

function fuzzyScore(header: string, aliases: string[]): number {
  const key = headerKey(header);
  if (!key) return 0;
  let best = 0;
  for (const alias of aliases) {
    const aliasKey = headerKey(alias);
    if (!aliasKey) continue;
    if (key === aliasKey) best = Math.max(best, 100);
    else if (key.includes(aliasKey) || (key.length >= 4 && aliasKey.includes(key))) best = Math.max(best, 70);
    else {
      const words = aliasKey.split(' ');
      if (words.every((word) => key.includes(word))) best = Math.max(best, 60);
    }
  }
  return best;
}

const DELIVERY_ALIASES: Record<string, string[]> = {
  jobNumber: ['job number', 'job no', 'job #', 'job id', 'job'],
  jobName: ['job name', 'project name', 'project', 'job title'],
  loadNumber: ['load number', 'load #', 'load', 'piece', 'ticket'],
  shipDate: ['delivery date', 'due date', 'ship date', 'needed by', 'date'],
  status: ['status', 'delivered', 'delivery status', 'load status'],
  description: ['description', 'material', 'item', 'pieces', 'piece mark'],
  shipper: ['vendor', 'supplier', 'hauler', 'shipper', 'carrier', 'shipper carrier'],
  notes: ['notes', 'note', 'contact', 'comments', 'comment'],
  weight: ['weight', 'tons', 'ton', 'lbs', 'pounds', 'weight lb'],
  trailer: ['trailer', 'trailer #', 'trailer number', 'truck'],
  truckType: ['truck type', 'equipment'],
  deliveryTime: ['delivery time', 'time', 'ship time'],
  deliveryAddress: ['delivery address', 'address', 'site address'],
  siteContacts: ['site contact', 'site contacts', 'contact name'],
  siteContactPhones: ['site contact number', 'contact phone', 'phone'],
  pmName: ['pm', 'project manager'],
};

const SCHEDULE_FIELD_ALIASES: [string, string[]][] = [
  ['level', ['wbs lvl', 'wbs level']],
  ['wbs', ['wbs']],
  ['jobNumber', ['job number', 'job no', 'job #', 'job id']],
  ['task', ['task', 'task name']],
  ['jobName', ['job name', 'project name', 'project']],
  ['phase', ['phase', 'activity']],
  ['tons', ['tons', 'tonnage', 'weight', 'ton']],
  ['assignedTo', ['assign to', 'assigned to', 'pm', 'project manager', 'owner']],
  ['foreman', ['foreman', 'superintendent']],
  ['predecessors', ['predecessors', 'predecessor']],
  ['leadLag', ['lead / lag', 'lead/lag', 'lead lag']],
  ['startDate', ['start date']],
  ['workDays', ['work days', 'workdays']],
  ['calendarDays', ['cal. days', 'cal days', 'calendar days']],
  ['endDate', ['end date', 'finish date']],
  ['color', ['color', 'colour', 'category']],
  ['percentDone', ['% done', 'percent done', '% complete']],
  ['priority', ['priority']],
  ['contractStart', ['contract start']],
  ['contractEnd', ['contract end']],
  ['notes', ['notes', 'note']],
  ['startDate', ['start', 'begin']],
  ['endDate', ['end', 'finish']],
  ['jobNumber', ['job']],
];

function mapColumns(headers: string[], aliases: Record<string, string[]>): Record<string, number> {
  const used = new Set<number>();
  const mapped: Record<string, number> = {};
  const ranked = Object.entries(aliases).flatMap(([field, names]) =>
    headers.map((header, index) => ({ field, index, score: fuzzyScore(String(header ?? ''), names) })),
  ).sort((a, b) => b.score - a.score);
  for (const item of ranked) {
    if (item.score < 60 || mapped[item.field] != null || used.has(item.index)) continue;
    mapped[item.field] = item.index;
    used.add(item.index);
  }
  return mapped;
}

function findHeaderIndex(headers: string[], aliases: string[], used: Set<number>): number | undefined {
  for (const alias of aliases) {
    for (let index = 0; index < headers.length; index += 1) {
      if (used.has(index)) continue;
      if (headerEquals(String(headers[index] ?? ''), alias)) return index;
    }
  }
  return undefined;
}

function mapScheduleColumns(headers: string[]): Record<string, number> {
  const used = new Set<number>();
  const mapped: Record<string, number> = {};
  for (const [field, aliases] of SCHEDULE_FIELD_ALIASES) {
    if (mapped[field] != null) continue;
    const index = findHeaderIndex(headers, aliases, used);
    if (index == null) continue;
    mapped[field] = index;
    used.add(index);
  }
  const startFallback = findHeaderIndex(headers, ['start', 'begin'], used);
  if (mapped.startDate != null && startFallback != null) mapped.startDateFallback = startFallback;
  const endFallback = findHeaderIndex(headers, ['end', 'finish'], used);
  if (mapped.endDate != null && endFallback != null) mapped.endDateFallback = endFallback;
  const workFallback = findHeaderIndex(headers, ['work days', 'workdays'], used);
  if (mapped.workDays != null && workFallback != null) mapped.workDaysFallback = workFallback;
  const calendarFallback = findHeaderIndex(headers, ['cal. days', 'cal days', 'calendar days'], used);
  if (mapped.calendarDays != null && calendarFallback != null) mapped.calendarDaysFallback = calendarFallback;
  return mapped;
}

function isWbsSchedule(mapped: Record<string, number>): boolean {
  return mapped.wbs != null && (mapped.task != null || mapped.jobName != null || mapped.phase != null);
}

export function parseFlexibleDate(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const serial = excelSerialToIso(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(serial) && serial !== raw) return serial;
  const mdy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (mdy) {
    const year = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
    return `${year}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime()) && /[a-z]/i.test(raw)) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return '';
}

function looksLikeDate(value: string): boolean {
  return Boolean(parseFlexibleDate(value));
}

function headerRowIndex(rows: SpreadsheetCell[][]): number {
  let best = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, 20);
  for (let index = 0; index < limit; index += 1) {
    const headers = headerValues(rows[index]);
    const delivery = Object.keys(mapColumns(headers, DELIVERY_ALIASES)).length;
    const scheduleMapped = mapScheduleColumns(headers);
    const schedule = Object.keys(scheduleMapped).filter((field) => !field.endsWith('Fallback')).length;
    const dates = headers.filter((header) => looksLikeDate(header)).length;
    const vertex = isWbsSchedule(scheduleMapped) && scheduleMapped.startDate != null ? 12 : 0;
    const score = delivery * 3 + schedule * 3 + dates + vertex;
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  }
  return best;
}

function dateColumns(headers: string[]): { index: number; date: string }[] {
  return headers
    .map((header, index) => ({ index, date: parseFlexibleDate(header) }))
    .filter((item) => item.date);
}

function jobNumberFrom(text: string): string {
  return text.match(/\b\d{5,}\b/)?.[0] ?? '';
}

function mapDeliveryStatus(value: string, settings: DeliverySettings, warnings: string[]): string {
  const raw = value.trim();
  if (!raw) return 'Not started';
  const lower = raw.toLowerCase();
  if (['yes', 'y', 'true', 'delivered', 'done', 'complete', 'completed'].includes(lower)) return 'Delivered';
  if (['no', 'n', 'false', 'pending', 'open'].includes(lower)) return 'Not started';
  const normalized = normalizeStatus(raw);
  const allowed = allStatuses(settings);
  const exact = allowed.find((item) => item.toLowerCase() === normalized.toLowerCase());
  if (exact) return exact;
  if (/fab/.test(lower)) return 'Fabrication';
  if (/load/.test(lower)) return 'Loading';
  if (/ready|ship/.test(lower)) return 'Ready to Ship';
  if (/deliver/.test(lower)) return 'Delivered';
  warnings.push(`Status "${raw}" was mapped to Not started.`);
  return 'Not started';
}

function workDaysBetween(start: string, end: string): number {
  if (!start) return 1;
  if (!end || end < start) return 1;
  let count = 0;
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  while (cursor <= last) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return Math.max(1, count);
}

function categoryFromCode(value: string, categories: ScheduleCategory[]): string {
  const raw = value.trim();
  if (!raw) return '';
  return canonicalCategory(raw, categories);
}

function helperSheetName(name: string): boolean {
  return /holiday|help|setting|terms/.test(name);
}

function pickSheet(sheets: SpreadsheetSheet[], kind: ImportKind): SpreadsheetSheet {
  if (sheets.length === 1) return sheets[0];
  const gantt = sheets.find((sheet) => sheet.name.trim().toLowerCase() === 'ganttchart');
  if (gantt && kind !== 'deliveries') return gantt;
  const scored = sheets.map((sheet) => {
    const headers = headerValues(sheet.rows[headerRowIndex(sheet.rows)]);
    const name = sheet.name.toLowerCase();
    const scheduleMapped = mapScheduleColumns(headers);
    let score = sheet.rows.length;
    if (helperSheetName(name)) score -= 1000;
    if (/gantt|schedule/.test(name)) score += 80;
    if (/deliver|ship|load/.test(name)) score += 40;
    score += dateColumns(headers).length * 4;
    score += Object.keys(mapColumns(headers, DELIVERY_ALIASES)).length * 3;
    score += Object.keys(scheduleMapped).filter((field) => !field.endsWith('Fallback')).length * 3;
    if (kind === 'deliveries' && /deliver|ship/.test(name)) score += 20;
    if (kind === 'schedule' && /gantt|schedule/.test(name)) score += 20;
    if (isWbsSchedule(scheduleMapped)) score += 30;
    return { sheet, score };
  });
  return scored.sort((a, b) => b.score - a.score)[0]?.sheet ?? sheets[0];
}

function detectType(sheet: SpreadsheetSheet, kind: ImportKind): DetectedType {
  if (kind === 'deliveries' || kind === 'schedule') return kind;
  const headerIndex = headerRowIndex(sheet.rows);
  const headers = headerValues(sheet.rows[headerIndex]);
  const deliveryCols = mapColumns(headers, DELIVERY_ALIASES);
  const scheduleCols = mapScheduleColumns(headers);
  const dates = dateColumns(headers);
  const name = sheet.name.toLowerCase();
  let delivery = 0;
  let schedule = 0;
  if (deliveryCols.jobNumber != null) delivery += 3;
  if (deliveryCols.shipDate != null) delivery += 3;
  if (deliveryCols.status != null) delivery += 2;
  if (deliveryCols.loadNumber != null || deliveryCols.description != null) delivery += 2;
  if (deliveryCols.shipper != null) delivery += 1;
  if (/deliver|ship|load/.test(name)) delivery += 4;
  if (scheduleCols.startDate != null && scheduleCols.endDate != null) schedule += 4;
  if (scheduleCols.jobNumber != null && (scheduleCols.phase != null || scheduleCols.jobName != null || scheduleCols.task != null)) schedule += 3;
  if (scheduleCols.task != null && (scheduleCols.startDate != null || scheduleCols.wbs != null)) schedule += 3;
  if (dates.length >= 3) schedule += 6;
  if (scheduleCols.wbs != null) schedule += 3;
  if (/gantt|schedule/.test(name)) schedule += 4;
  const fills = sheet.rows.slice(headerIndex + 1).some((row) => denseRow(row).some((cell) => cell.fill && !isBlankFill(cell.fill)));
  if (fills && dates.length) schedule += 3;
  return schedule > delivery ? 'schedule' : 'deliveries';
}

function parseTons(value: string): number | undefined {
  const raw = value.replace(/,/g, '').trim();
  if (!raw || /[a-z]/i.test(raw) || /^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function parseAssignedTo(value: string): string {
  const raw = value.trim();
  if (!raw || looksLikeDate(raw)) return '';
  return raw;
}

function parsePercentDone(value: string): number {
  const raw = value.trim().replace('%', '');
  if (!raw) return 0;
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  const scaled = num > 0 && num <= 1 ? num * 100 : num;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

function parsePriority(value: string): SchedulePriority {
  const raw = value.trim();
  return raw === 'Low' || raw === 'High' || raw === 'Critical' ? raw : 'Normal';
}

function parseWorkDays(value: string, start: string, end: string): number {
  const num = Number(String(value).replace(/,/g, '').trim());
  if (Number.isFinite(num) && num > 0) return Math.round(num);
  return workDaysBetween(start, end);
}

function mappedDate(row: SpreadsheetCell[], mapped: Record<string, number>, field: string, fallbackField: string): string {
  return parseFlexibleDate(cellValue(row, mapped[field] ?? -1))
    || parseFlexibleDate(cellValue(row, mapped[fallbackField] ?? -1));
}

function mappedNumberText(row: SpreadsheetCell[], mapped: Record<string, number>, field: string, fallbackField: string): string {
  return cellValue(row, mapped[field] ?? -1) || cellValue(row, mapped[fallbackField] ?? -1);
}

function namedColumns(headers: string[], mapped: Record<string, number>): Record<string, string> {
  return Object.fromEntries(Object.entries(mapped).map(([field, index]) => [field, headers[index] || field]));
}

function parseDeliveries(sheet: SpreadsheetSheet, settings: DeliverySettings): { jobs: ImportedJob[]; deliveries: ImportedDelivery[]; warnings: string[]; detectedColumns: Record<string, string>; totalRows: number } {
  const warnings: string[] = [];
  const headerIndex = headerRowIndex(sheet.rows);
  const headers = headerValues(sheet.rows[headerIndex]);
  const mapped = mapColumns(headers, DELIVERY_ALIASES);
  if (mapped.jobNumber == null) warnings.push('No job number column was found. Rows without a job number are skipped.');
  const jobs = new Map<string, ImportedJob>();
  const deliveries: ImportedDelivery[] = [];
  const data = sheet.rows.slice(headerIndex + 1);
  data.forEach((raw, rowIndex) => {
    const row = denseRow(raw);
    const jobNumber = cellValue(row, mapped.jobNumber ?? -1) || jobNumberFrom(cellValue(row, mapped.jobName ?? -1));
    if (!jobNumber) return;
    const jobName = cellValue(row, mapped.jobName ?? -1) || `Job ${jobNumber}`;
    const loadNumber = cellValue(row, mapped.loadNumber ?? -1) || cellValue(row, mapped.description ?? -1) || `Load ${rowIndex + 1}`;
    const dateRaw = cellValue(row, mapped.shipDate ?? -1);
    const shipDate = parseFlexibleDate(dateRaw) || new Date().toISOString().slice(0, 10);
    if (dateRaw && !parseFlexibleDate(dateRaw)) warnings.push(`Row ${headerIndex + rowIndex + 2}: date "${dateRaw}" could not be read.`);
    const weightRaw = cellValue(row, mapped.weight ?? -1).replace(/,/g, '');
    const weightNum = Number(weightRaw);
    const header = headers[mapped.weight ?? -1] ?? '';
    const weightLb = Number.isFinite(weightNum) && weightRaw
      ? (/ton/i.test(header) ? weightNum * 2000 : weightNum)
      : undefined;
    const delivery: ImportedDelivery = {
      jobNumber,
      jobName,
      loadNumber,
      trailer: cellValue(row, mapped.trailer ?? -1),
      status: mapDeliveryStatus(cellValue(row, mapped.status ?? -1), settings, warnings),
      shipper: cellValue(row, mapped.shipper ?? -1),
      truckType: cellValue(row, mapped.truckType ?? -1),
      shipDate,
      deliveryTime: cellValue(row, mapped.deliveryTime ?? -1) || 'TBD',
      deliveryAddress: cellValue(row, mapped.deliveryAddress ?? -1),
      siteContacts: cellValue(row, mapped.siteContacts ?? -1) || cellValue(row, mapped.notes ?? -1),
      siteContactPhones: cellValue(row, mapped.siteContactPhones ?? -1),
      pmName: cellValue(row, mapped.pmName ?? -1),
      pieces: cellValue(row, mapped.description ?? -1),
      notes: cellValue(row, mapped.notes ?? -1),
      weightLb,
    };
    deliveries.push(delivery);
    if (!jobs.has(jobNumber)) {
      jobs.set(jobNumber, { jobNumber, jobName, pmName: delivery.pmName, foreman: '' });
    }
  });
  if (!deliveries.length) warnings.push('No delivery rows were found.');
  return { jobs: [...jobs.values()], deliveries, warnings, detectedColumns: namedColumns(headers, mapped), totalRows: data.filter((row) => denseRow(row).some((cell) => cell.value.trim())).length };
}

function barSpan(row: SpreadsheetCell[], dates: { index: number; date: string }[], categories: ScheduleCategory[]): { start: string; end: string; category: string; color: string } {
  const hits = dates.filter((item) => {
    const fill = cellFill(row, item.index);
    const value = cellValue(row, item.index);
    if (fill && nearestScheduleColor(fill, categories)) return true;
    const code = value.trim().toUpperCase();
    return Boolean(code && categories.some((category) => category.code === code || category.label.toLowerCase() === value.trim().toLowerCase()));
  });
  if (!hits.length) return { start: '', end: '', category: '', color: '' };
  const firstFill = cellFill(row, hits[0].index);
  const firstValue = cellValue(row, hits[0].index);
  const fromFill = firstFill ? nearestScheduleColor(firstFill, categories) : null;
  const fromCode = firstValue ? categories.find((item) => item.code === firstValue.trim().toUpperCase()) : null;
  const category = fromFill ?? fromCode;
  return {
    start: hits[0].date,
    end: hits[hits.length - 1].date,
    category: category?.label ?? '',
    color: category?.color ?? (firstFill ? `#${hexRgb(firstFill)}` : ''),
  };
}

function scheduleDetectedColumns(headers: string[], mapped: Record<string, number>, dates: { index: number; date: string }[]): Record<string, string> {
  const visible = Object.fromEntries(Object.entries(mapped).filter(([field]) => !field.endsWith('Fallback')));
  return {
    ...namedColumns(headers, visible),
    ...(dates.length ? { dateColumns: `${dates[0].date} … ${dates[dates.length - 1].date}` } : {}),
  };
}

function parseWbsSchedule(sheet: SpreadsheetSheet, categories: ScheduleCategory[], headerIndex: number, headers: string[], mapped: Record<string, number>): { jobs: ImportedJob[]; schedule: ScheduleTask[]; warnings: string[]; detectedColumns: Record<string, string>; totalRows: number } {
  const warnings: string[] = [];
  const dates = dateColumns(headers);
  const jobs = new Map<string, ImportedJob>();
  const schedule: ScheduleTask[] = [];
  let currentJob = '';
  let currentJobName = '';
  const data = sheet.rows.slice(headerIndex + 1);
  data.forEach((raw, rowIndex) => {
    const row = denseRow(raw);
    const title = cellValue(row, mapped.task ?? mapped.jobName ?? mapped.phase ?? -1);
    if (!title) return;
    const wbs = cellValue(row, mapped.wbs ?? -1);
    const levelRaw = Number(cellValue(row, mapped.level ?? -1) || (wbs.includes('.') ? 2 : 1));
    const level: 1 | 2 = levelRaw === 1 ? 1 : 2;
    const explicitJob = cellValue(row, mapped.jobNumber ?? -1) || jobNumberFrom(title);
    if (level === 1) {
      currentJob = explicitJob || currentJob;
      currentJobName = title;
    }
    const jobNumber = explicitJob || currentJob;
    if (!jobNumber) return;
    currentJob = jobNumber;
    const span = barSpan(row, dates, categories);
    const startDate = mappedDate(row, mapped, 'startDate', 'startDateFallback') || span.start;
    const endDate = mappedDate(row, mapped, 'endDate', 'endDateFallback') || span.end || startDate;
    if (!startDate) warnings.push(`Row ${headerIndex + rowIndex + 2}: no start date was found.`);
    const colorText = cellValue(row, mapped.color ?? -1);
    const fillCategory = denseRow(row).find((cell) => cell.fill && nearestScheduleColor(cell.fill, categories))?.fill ?? '';
    const category = categoryFromCode(colorText, categories)
      || span.category
      || nearestScheduleColor(fillCategory, categories)?.label
      || (level === 1 ? 'Sub Fab' : 'Shop');
    const assignedTo = parseAssignedTo(cellValue(row, mapped.assignedTo ?? -1)) || parseAssignedTo(cellValue(row, mapped.foreman ?? -1));
    const tons = parseTons(cellValue(row, mapped.tons ?? -1));
    const workDays = parseWorkDays(mappedNumberText(row, mapped, 'workDays', 'workDaysFallback'), startDate, endDate);
    const calendarRaw = Number(mappedNumberText(row, mapped, 'calendarDays', 'calendarDaysFallback'));
    if (!jobs.has(jobNumber)) {
      jobs.set(jobNumber, {
        jobNumber,
        jobName: currentJobName || title,
        pmName: assignedTo,
        foreman: parseAssignedTo(cellValue(row, mapped.foreman ?? -1)),
      });
    }
    schedule.push({
      id: `imp-${schedule.length + 1}`,
      wbs: wbs || (level === 1 ? String(jobs.size) : `${jobs.size}.${schedule.filter((task) => task.jobNumber === jobNumber && task.level === 2).length + 1}`),
      level,
      jobNumber,
      task: title,
      tons,
      assignedTo,
      predecessors: cellValue(row, mapped.predecessors ?? -1),
      leadLagDays: Number(cellValue(row, mapped.leadLag ?? -1) || 0) || 0,
      startDate: startDate || new Date().toISOString().slice(0, 10),
      workDays,
      calendarDays: Number.isFinite(calendarRaw) ? calendarRaw : 0,
      endDate: endDate || startDate,
      contractStart: parseFlexibleDate(cellValue(row, mapped.contractStart ?? -1)),
      contractEnd: parseFlexibleDate(cellValue(row, mapped.contractEnd ?? -1)),
      category,
      percentDone: parsePercentDone(cellValue(row, mapped.percentDone ?? -1)),
      priority: parsePriority(cellValue(row, mapped.priority ?? -1)),
      notes: [cellValue(row, mapped.notes ?? -1), span.color ? `Fill ${span.color}` : ''].filter(Boolean).join(' · ').slice(0, 240),
    });
  });
  if (!schedule.length) warnings.push('No schedule rows were found.');
  return {
    jobs: [...jobs.values()],
    schedule,
    warnings,
    detectedColumns: scheduleDetectedColumns(headers, mapped, dates),
    totalRows: data.filter((row) => denseRow(row).some((cell) => cell.value.trim() || cell.fill)).length,
  };
}

function parseSchedule(sheet: SpreadsheetSheet, categories: ScheduleCategory[]): { jobs: ImportedJob[]; schedule: ScheduleTask[]; warnings: string[]; detectedColumns: Record<string, string>; totalRows: number } {
  const warnings: string[] = [];
  const headerIndex = headerRowIndex(sheet.rows);
  const headers = headerValues(sheet.rows[headerIndex]);
  const mapped = mapScheduleColumns(headers);
  if (isWbsSchedule(mapped)) return parseWbsSchedule(sheet, categories, headerIndex, headers, mapped);
  const dates = dateColumns(headers);
  if (mapped.jobNumber == null && mapped.jobName == null && mapped.phase == null && mapped.task == null) {
    warnings.push('No job or task column was found.');
  }
  const jobs = new Map<string, ImportedJob>();
  const schedule: ScheduleTask[] = [];
  let currentJob = '';
  const data = sheet.rows.slice(headerIndex + 1);
  data.forEach((raw, rowIndex) => {
    const row = denseRow(raw);
    const jobName = cellValue(row, mapped.jobName ?? -1);
    const phase = cellValue(row, mapped.phase ?? mapped.task ?? -1);
    const explicitJob = cellValue(row, mapped.jobNumber ?? -1) || jobNumberFrom(`${jobName} ${phase}`);
    const jobNumber = explicitJob || currentJob;
    const title = phase || jobName;
    if (!jobNumber || !title) return;
    currentJob = jobNumber;
    const span = barSpan(row, dates, categories);
    const startDate = mappedDate(row, mapped, 'startDate', 'startDateFallback') || span.start;
    const endDate = mappedDate(row, mapped, 'endDate', 'endDateFallback') || span.end || startDate;
    if (!startDate) warnings.push(`Row ${headerIndex + rowIndex + 2}: no start date was found.`);
    const colorText = cellValue(row, mapped.color ?? -1);
    const fillCategory = denseRow(row).find((cell) => cell.fill && nearestScheduleColor(cell.fill, categories))?.fill ?? '';
    const category = categoryFromCode(colorText, categories)
      || span.category
      || nearestScheduleColor(fillCategory, categories)?.label
      || 'Shop';
    const pmName = parseAssignedTo(cellValue(row, mapped.assignedTo ?? -1));
    const foreman = parseAssignedTo(cellValue(row, mapped.foreman ?? -1));
    const tons = parseTons(cellValue(row, mapped.tons ?? -1));
    if (!jobs.has(jobNumber)) {
      jobs.set(jobNumber, { jobNumber, jobName: jobName || `Job ${jobNumber}`, pmName, foreman });
      schedule.push({
        id: `imp-${schedule.length + 1}`,
        wbs: String(jobs.size),
        level: 1,
        jobNumber,
        task: jobName || `Job ${jobNumber}`,
        assignedTo: pmName || foreman,
        predecessors: '',
        leadLagDays: 0,
        startDate: startDate || new Date().toISOString().slice(0, 10),
        workDays: parseWorkDays(mappedNumberText(row, mapped, 'workDays', 'workDaysFallback'), startDate, endDate),
        calendarDays: 0,
        endDate: endDate || startDate,
        contractStart: parseFlexibleDate(cellValue(row, mapped.contractStart ?? -1)),
        contractEnd: parseFlexibleDate(cellValue(row, mapped.contractEnd ?? -1)),
        category: 'Sub Fab',
        percentDone: 0,
        priority: 'Normal',
        notes: '',
      });
    }
    const isSummary = !phase && jobName && (!mapped.phase || mapped.phase === mapped.jobName);
    if (isSummary && schedule.some((task) => task.level === 1 && task.jobNumber === jobNumber && task.task === (jobName || title))) {
      const summary = schedule.find((task) => task.level === 1 && task.jobNumber === jobNumber);
      if (summary && startDate) {
        summary.startDate = startDate;
        summary.endDate = endDate || startDate;
      }
      return;
    }
    schedule.push({
      id: `imp-${schedule.length + 1}`,
      wbs: `${[...jobs.keys()].indexOf(jobNumber) + 1}.${schedule.filter((task) => task.jobNumber === jobNumber && task.level === 2).length + 1}`,
      level: 2,
      jobNumber,
      task: title,
      tons,
      assignedTo: pmName || foreman,
      predecessors: cellValue(row, mapped.predecessors ?? -1),
      leadLagDays: Number(cellValue(row, mapped.leadLag ?? -1) || 0) || 0,
      startDate: startDate || new Date().toISOString().slice(0, 10),
      workDays: parseWorkDays(mappedNumberText(row, mapped, 'workDays', 'workDaysFallback'), startDate, endDate),
      calendarDays: 0,
      endDate: endDate || startDate,
      contractStart: parseFlexibleDate(cellValue(row, mapped.contractStart ?? -1)),
      contractEnd: parseFlexibleDate(cellValue(row, mapped.contractEnd ?? -1)),
      category,
      percentDone: parsePercentDone(cellValue(row, mapped.percentDone ?? -1)),
      priority: parsePriority(cellValue(row, mapped.priority ?? -1)),
      notes: [cellValue(row, mapped.notes ?? -1), span.color ? `Fill ${span.color}` : ''].filter(Boolean).join(' · ').slice(0, 240),
    });
  });
  if (!schedule.length) warnings.push('No schedule rows were found.');
  return { jobs: [...jobs.values()], schedule, warnings, detectedColumns: scheduleDetectedColumns(headers, mapped, dates), totalRows: data.filter((row) => denseRow(row).some((cell) => cell.value.trim() || cell.fill)).length };
}

function sampleFromDeliveries(rows: ImportedDelivery[]): Record<string, string>[] {
  return rows.slice(0, 10).map((row) => ({
    jobNumber: row.jobNumber,
    jobName: row.jobName,
    loadNumber: row.loadNumber,
    shipDate: row.shipDate,
    status: row.status,
    shipper: row.shipper,
  }));
}

function sampleFromSchedule(rows: ScheduleTask[], categories: ScheduleCategory[]): Record<string, string>[] {
  return rows.slice(0, 10).map((row) => ({
    jobNumber: row.jobNumber,
    task: row.task,
    startDate: row.startDate,
    endDate: row.endDate,
    category: row.category,
    color: categories.find((item) => item.label === row.category)?.color ?? '',
    level: String(row.level),
  }));
}

function hiddenRowNote(count: number): string[] {
  return count > 0 ? [`Skipped ${count} hidden Excel rows`] : [];
}

export function previewSpreadsheet(bytes: Uint8Array, filename: string, options: ImportParseOptions = {}): ImportPreview {
  const kind = options.kind ?? 'auto';
  const categories = options.categories?.length ? options.categories : DEFAULT_CATEGORIES;
  const settings = options.deliverySettings ?? defaultDeliverySettings('Company');
  const skipHiddenRows = options.skipHiddenRows !== false;
  const sheets = readSpreadsheet(bytes, filename, { skipHiddenRows });
  if (!sheets.length || sheets.every((sheet) => !sheet.rows.length)) {
    const skippedHiddenRows = sheets.reduce((sum, sheet) => sum + (sheet.skippedHiddenRows ?? 0), 0);
    return {
      detectedType: kind === 'schedule' ? 'schedule' : 'deliveries',
      sheetName: '',
      totalRows: 0,
      jobCount: 0,
      deliveryCount: 0,
      scheduleRowCount: 0,
      sampleRows: [],
      warnings: ['The file is empty.', ...hiddenRowNote(skippedHiddenRows)],
      detectedColumns: {},
      parsedPayload: { jobs: [], deliveries: [], schedule: [] },
      skippedHiddenRows,
    };
  }
  const sheet = pickSheet(sheets, kind);
  const skippedHiddenRows = sheet.skippedHiddenRows ?? 0;
  const detectedType = detectType(sheet, kind);
  if (detectedType === 'schedule') {
    const parsed = parseSchedule(sheet, categories);
    return {
      detectedType,
      sheetName: sheet.name,
      totalRows: parsed.totalRows,
      jobCount: parsed.jobs.length,
      deliveryCount: 0,
      scheduleRowCount: parsed.schedule.length,
      sampleRows: sampleFromSchedule(parsed.schedule, categories),
      warnings: [...parsed.warnings, ...hiddenRowNote(skippedHiddenRows)],
      detectedColumns: parsed.detectedColumns,
      parsedPayload: { jobs: parsed.jobs, deliveries: [], schedule: parsed.schedule },
      skippedHiddenRows,
    };
  }
  const parsed = parseDeliveries(sheet, settings);
  return {
    detectedType,
    sheetName: sheet.name,
    totalRows: parsed.totalRows,
    jobCount: parsed.jobs.length,
    deliveryCount: parsed.deliveries.length,
    scheduleRowCount: 0,
    sampleRows: sampleFromDeliveries(parsed.deliveries),
    warnings: [...parsed.warnings, ...hiddenRowNote(skippedHiddenRows)],
    detectedColumns: parsed.detectedColumns,
    parsedPayload: { jobs: parsed.jobs, deliveries: parsed.deliveries, schedule: [] },
    skippedHiddenRows,
  };
}

export function decodeImportBytes(contentBase64: string): Uint8Array {
  const binary = atob(contentBase64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
