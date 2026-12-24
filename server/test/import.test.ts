import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { strToU8, zipSync } from 'fflate';
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../content/publicSeed';
import { previewSpreadsheet } from '../../shared/spreadsheetImport';

function colLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function xml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildXlsx(options: {
  sheetName: string;
  rows: string[][];
  fills?: Record<string, string>;
  hiddenRows?: number[];
}): Uint8Array {
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const fillIndex = new Map<string, number>();
  const styleFor = (hex: string) => {
    const key = hex.replace('#', '').toUpperCase();
    if (!fillIndex.has(key)) {
      fillIndex.set(key, fills.length);
      fills.push(`<fill><patternFill patternType="solid"><fgColor rgb="FF${key}"/></patternFill></fill>`);
    }
    return fillIndex.get(key)!;
  };
  const sheetRows = options.rows.map((row, rowIndex) => {
    const cells = row.map((value, colIndex) => {
      const ref = `${colLetter(colIndex)}${rowIndex + 1}`;
      const fill = options.fills?.[ref];
      const style = fill ? ` s="${styleFor(fill)}"` : '';
      return `<c r="${ref}" t="inlineStr"${style}><is><t>${xml(value)}</t></is></c>`;
    }).join('');
    const hidden = options.hiddenRows?.includes(rowIndex + 1) ? ' hidden="1"' : '';
    return `<row r="${rowIndex + 1}"${hidden}>${cells}</row>`;
  }).join('');
  const xfs = ['<xf numFmtId="0" fillId="0"/>', '<xf numFmtId="0" fillId="0"/>', ...[...fillIndex.values()].map((id) => `<xf numFmtId="0" fillId="${id}" applyFill="1"/>`)].join('');
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(options.sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fills count="${fills.length}">${fills.join('')}</fills><cellXfs count="${2 + fillIndex.size}">${xfs}</cellXfs></styleSheet>`),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`),
  });
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

test('spreadsheet parser maps a delivery CSV and a color-coded Gantt workbook', () => {
  const csv = [
    'Job Number,Project Name,Load,Delivery Date,Status,Vendor,Notes,Weight',
    '900101,Acme Warehouse,L-1,12/24/2026,Delivered,Sample Steel,"Gate, north",12',
    '900102,Sample Yard,L-2,2026-12-28,Fabrication,Sample Steel,Call ahead,8',
  ].join('\n');
  const deliveries = previewSpreadsheet(new TextEncoder().encode(csv), 'deliveries.csv', { kind: 'auto' });
  assert.equal(deliveries.detectedType, 'deliveries');
  assert.equal(deliveries.deliveryCount, 2);
  assert.equal(deliveries.parsedPayload.deliveries[0]?.jobNumber, '900101');
  assert.equal(deliveries.parsedPayload.deliveries[0]?.status, 'Delivered');
  assert.equal(deliveries.parsedPayload.deliveries[0]?.shipDate, '2026-12-24');

  const gantt = buildXlsx({
    sheetName: 'GanttChart',
    rows: [
      ['Job #', 'Job Name', 'PM', 'Phase', 'Start', 'End', '2026-12-21', '2026-12-22', '2026-12-23'],
      ['900201', 'Acme Warehouse', 'Alex Sample', 'Shop fab', '', '', '', '', ''],
      ['900201', 'Acme Warehouse', 'Alex Sample', 'Field steel', '', '', '', '', ''],
    ],
    fills: {
      G2: 'FFC000',
      H2: 'FFC000',
      I3: 'E52521',
    },
  });
  const schedule = previewSpreadsheet(gantt, 'gantt.xlsx', { kind: 'auto' });
  assert.equal(schedule.detectedType, 'schedule');
  assert.equal(schedule.jobCount, 1);
  const shop = schedule.parsedPayload.schedule.find((row) => row.task === 'Shop fab');
  const field = schedule.parsedPayload.schedule.find((row) => row.task === 'Field steel');
  assert.equal(shop?.category, 'Shop');
  assert.equal(shop?.startDate, '2026-12-21');
  assert.equal(shop?.endDate, '2026-12-22');
  assert.equal(field?.category, 'Field - Structural');
});

function buildSparseGantt(): Uint8Array {
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>Job #</t></is></c><c r="B1" t="inlineStr"><is><t>Job Name</t></is></c><c r="D1" t="inlineStr"><is><t>Phase</t></is></c><c r="G1" t="inlineStr"><is><t>2026-12-21</t></is></c><c r="H1" t="inlineStr"><is><t>2026-12-22</t></is></c><c r="I1" t="inlineStr"><is><t>2026-12-23</t></is></c></row>
    <row r="2"></row>
    <row r="3"><c r="A3" t="inlineStr"><is><t>900501</t></is></c><c r="D3" t="inlineStr"><is><t>Shop fab</t></is></c><c r="G3" s="2" t="inlineStr"><is><t></t></is></c><c r="I3" s="2" t="inlineStr"><is><t></t></is></c></row>
    <row r="4"><c r="A4" t="inlineStr"><is><t>900501</t></is></c><c r="B4" t="inlineStr"><is><t>Sample Yard</t></is></c></row>
  </sheetData></worksheet>`;
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="GanttChart" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/styles.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFC000"/></patternFill></fill></fills><cellXfs count="3"><xf numFmtId="0" fillId="0"/><xf numFmtId="0" fillId="0"/><xf numFmtId="0" fillId="2" applyFill="1"/></cellXfs></styleSheet>'),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  });
}

test('hidden Excel rows are skipped by default and kept when requested', () => {
  const deliveries = buildXlsx({
    sheetName: 'Deliveries',
    hiddenRows: [3, 4],
    rows: [
      ['Job #', 'Project Name', 'Load', 'Delivery Date', 'Status', 'Vendor'],
      ['900601', 'Acme Warehouse', 'L-1', '2026-12-24', 'Ready to Ship', 'Sample Steel'],
      ['900602', 'Hidden Yard', 'L-2', '2026-12-28', 'Fabrication', 'Sample Steel'],
      ['', '', '', '', '', ''],
    ],
  });
  const skippedDeliveries = previewSpreadsheet(deliveries, 'deliveries.xlsx', { kind: 'deliveries' });
  assert.equal(skippedDeliveries.detectedType, 'deliveries');
  assert.equal(skippedDeliveries.deliveryCount, 1);
  assert.equal(skippedDeliveries.skippedHiddenRows, 1);
  assert.equal(skippedDeliveries.parsedPayload.deliveries.some((row) => row.jobNumber === '900602'), false);
  assert.equal(skippedDeliveries.warnings.includes('Skipped 1 hidden Excel rows'), true);

  const keptDeliveries = previewSpreadsheet(deliveries, 'deliveries.xlsx', { kind: 'deliveries', skipHiddenRows: false });
  assert.equal(keptDeliveries.deliveryCount, 2);
  assert.equal(keptDeliveries.skippedHiddenRows, 0);
  assert.equal(keptDeliveries.parsedPayload.deliveries.some((row) => row.jobNumber === '900602'), true);

  const gantt = buildXlsx({
    sheetName: 'GanttChart',
    hiddenRows: [3],
    rows: [
      ['Job #', 'Job Name', 'PM', 'Phase', 'Start', 'End', 'Color'],
      ['900701', 'Sample Yard', 'Alex Sample', 'Drawings', '2026-12-21', '2026-12-23', 'G'],
      ['900701', 'Sample Yard', 'Alex Sample', 'Hidden fab', '2026-12-24', '2026-12-29', 'O'],
      ['900701', 'Sample Yard', 'Alex Sample', 'Field steel', '2026-12-30', '2026-12-31', 'R'],
    ],
  });
  const skippedSchedule = previewSpreadsheet(gantt, 'gantt.xlsx', { kind: 'schedule' });
  assert.equal(skippedSchedule.detectedType, 'schedule');
  assert.equal(skippedSchedule.skippedHiddenRows, 1);
  assert.equal(skippedSchedule.parsedPayload.schedule.some((row) => row.task === 'Hidden fab'), false);
  assert.equal(skippedSchedule.parsedPayload.schedule.some((row) => row.task === 'Field steel'), true);

  const keptSchedule = previewSpreadsheet(gantt, 'gantt.xlsx', { kind: 'schedule', skipHiddenRows: false });
  assert.equal(keptSchedule.skippedHiddenRows, 0);
  assert.equal(keptSchedule.parsedPayload.schedule.some((row) => row.task === 'Hidden fab'), true);
});

function vertexXml(value: string): string {
  return xml(value).replace(/\n/g, '&#10;');
}

function vertexCell(ref: string, value: string, options: { numeric?: boolean; style?: number } = {}): string {
  if (value === '') return '';
  const style = options.style != null ? ` s="${options.style}"` : '';
  if (options.numeric) return `<c r="${ref}"${style}><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${vertexXml(value)}</t></is></c>`;
}

function buildVertex42Gantt(): Uint8Array {
  const headers = [
    'WBS\nLvl', 'WBS', 'Task', 'Tons', 'Assign\nTo', 'Predecessors', 'Lead\n / Lag', 'Start\nDate',
    'Work\nDays', 'Cal. Days', 'End\nDate', 'Color', '%\nDone', 'Priority', 'Start', 'End',
    'Work Days', 'Cal. Days', 'Contract Start', 'Contract End',
  ];
  const headerCells = headers.map((header, index) => vertexCell(`${colLetter(index)}11`, header)).join('');
  const formulaRows = [5, 6, 7, 8].map((row) => (
    `<row r="${row}" hidden="1">${vertexCell(`A${row}`, '1')}${vertexCell(`C${row}`, `Hidden formula ${row}`)}</row>`
  )).join('');
  const job = [
    vertexCell('A12', '1'),
    vertexCell('B12', '1'),
    vertexCell('C12', 'Sample Warehouse / 900101'),
    vertexCell('E12', 'Alex Sample'),
    vertexCell('H12', '46374', { numeric: true, style: 2 }),
    vertexCell('I12', '5', { numeric: true }),
    vertexCell('K12', '46380', { numeric: true, style: 2 }),
    vertexCell('L12', 'K'),
    vertexCell('M12', '0', { numeric: true, style: 3 }),
    vertexCell('O12', '46390', { numeric: true, style: 2 }),
    vertexCell('P12', '46395', { numeric: true, style: 2 }),
    vertexCell('Q12', '99', { numeric: true }),
    vertexCell('S12', '46374', { numeric: true, style: 2 }),
    vertexCell('T12', '46400', { numeric: true, style: 2 }),
  ].join('');
  const tasks = [
    { row: 13, wbs: '1.1', task: 'Drawings', tons: '0', pm: 'Alex Sample', start: '46374', days: '4', end: '46377', color: 'G', done: '1', contractEnd: '46377' },
    { row: 14, wbs: '1.2', task: 'Shop fab', tons: '42', pm: 'Alex Sample', start: '46378', days: '5', end: '46384', color: 'O', done: '0.75', contractEnd: '46384' },
    { row: 15, wbs: '1.3', task: 'Sub fab rails', tons: '8', pm: 'Jordan Sample', start: '46385', days: '3', end: '46387', color: 'K', done: '0.5', contractEnd: '46387' },
    { row: 16, wbs: '1.4', task: 'Erect steel', tons: '42', pm: 'Alex Sample', start: '46388', days: '6', end: '46394', color: 'R', done: '50', contractEnd: '46394' },
    { row: 17, wbs: '1.5', task: 'Misc metals', tons: '6', pm: 'Alex Sample', start: '46396', days: '2', end: '46397', color: 'B', done: '0.25', contractEnd: '46397' },
    { row: 18, wbs: '1.6', task: 'Deliver steel', tons: '42', pm: 'Alex Sample', start: '46398', days: '2', end: '46399', color: 'P', done: '0', contractEnd: '46400' },
  ].map((item) => {
    const cells = [
      vertexCell(`A${item.row}`, '2'),
      vertexCell(`B${item.row}`, item.wbs),
      vertexCell(`C${item.row}`, item.task),
      vertexCell(`D${item.row}`, item.tons, { numeric: true }),
      vertexCell(`E${item.row}`, item.pm),
      vertexCell(`H${item.row}`, item.start, { numeric: true, style: 2 }),
      vertexCell(`I${item.row}`, item.days, { numeric: true }),
      vertexCell(`K${item.row}`, item.end, { numeric: true, style: 2 }),
      vertexCell(`L${item.row}`, item.color),
      vertexCell(`M${item.row}`, item.done, { numeric: true, style: 3 }),
      vertexCell(`N${item.row}`, 'Normal'),
      vertexCell(`O${item.row}`, '46390', { numeric: true, style: 2 }),
      vertexCell(`P${item.row}`, '46395', { numeric: true, style: 2 }),
      vertexCell(`Q${item.row}`, '99', { numeric: true }),
      vertexCell(`S${item.row}`, '46374', { numeric: true, style: 2 }),
      vertexCell(`T${item.row}`, item.contractEnd, { numeric: true, style: 2 }),
    ].join('');
    return `<row r="${item.row}">${cells}</row>`;
  }).join('');
  const hiddenTask = `<row r="19" hidden="1">${vertexCell('A19', '2')}${vertexCell('B19', '1.7')}${vertexCell('C19', 'Hidden punch list')}${vertexCell('D19', '3', { numeric: true })}</row>`;
  const gantt = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="1">${vertexCell('A1', 'Gantt Chart Template')}</row>
    <row r="2">${vertexCell('A2', 'Project Start')} ${vertexCell('B2', '46374', { numeric: true, style: 2 })}</row>
    ${formulaRows}
    <row r="11">${headerCells}</row>
    <row r="12">${job}</row>
    ${tasks}
    ${hiddenTask}
  </sheetData></worksheet>`;
  const helpRows = Array.from({ length: 40 }, (_, index) => `<row r="${index + 1}">${vertexCell(`A${index + 1}`, `Help row ${index + 1} Start Date End Date Task`)}</row>`).join('');
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Help &amp; Settings" sheetId="1" r:id="rId1"/><sheet name="Holidays" sheetId="2" r:id="rId2"/><sheet name="GanttChart" sheetId="3" r:id="rId3"/><sheet name="TermsOfUse" sheetId="4" r:id="rId4"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/></Relationships>'),
    'xl/styles.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><cellXfs count="4"><xf numFmtId="0" fillId="0"/><xf numFmtId="0" fillId="0"/><xf numFmtId="14" fillId="0" applyNumberFormat="1"/><xf numFmtId="9" fillId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${helpRows}</sheetData></worksheet>`),
    'xl/worksheets/sheet2.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="inlineStr"><is><t>Holiday</t></is></c></row><row r="2"><c r="A2" s="2"><v>46374</v></c><c r="B2" t="inlineStr"><is><t>Sample holiday</t></is></c></row></sheetData></worksheet>'),
    'xl/worksheets/sheet3.xml': strToU8(gantt),
    'xl/worksheets/sheet4.xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Terms of use</t></is></c></row></sheetData></worksheet>'),
  });
}

test('Vertex42 Gantt Pro workbook maps columns, dates, tons, PMs, colors, and WBS with zero shift', () => {
  const preview = previewSpreadsheet(buildVertex42Gantt(), 'vertex42-gantt.xlsx', { kind: 'auto' });
  assert.equal(preview.sheetName, 'GanttChart');
  assert.equal(preview.detectedType, 'schedule');
  assert.equal(preview.skippedHiddenRows, 5);
  assert.equal(preview.parsedPayload.schedule.some((row) => row.task === 'Hidden punch list' || row.task.startsWith('Hidden formula')), false);
  assert.match(String(preview.detectedColumns.wbs ?? ''), /wbs/i);
  assert.equal(preview.detectedColumns.level?.replace(/\s+/g, ' ').toLowerCase().includes('wbs'), true);
  assert.equal(preview.detectedColumns.tons, 'Tons');
  assert.match(String(preview.detectedColumns.assignedTo ?? ''), /assign/i);
  assert.match(String(preview.detectedColumns.startDate ?? '').replace(/\s+/g, ' ').toLowerCase(), /start date/);
  assert.match(String(preview.detectedColumns.endDate ?? '').replace(/\s+/g, ' ').toLowerCase(), /end date/);
  assert.match(String(preview.detectedColumns.contractStart ?? '').toLowerCase(), /contract start/);
  assert.match(String(preview.detectedColumns.contractEnd ?? '').toLowerCase(), /contract end/);

  const job = preview.parsedPayload.schedule.find((row) => row.level === 1);
  assert.equal(job?.wbs, '1');
  assert.equal(job?.jobNumber, '900101');
  assert.equal(job?.task, 'Sample Warehouse / 900101');
  assert.equal(job?.assignedTo, 'Alex Sample');
  assert.equal(job?.startDate, '2026-12-18');
  assert.equal(job?.endDate, '2026-12-24');
  assert.equal(job?.workDays, 5);
  assert.equal(job?.category, 'Sub Fab');
  assert.equal(job?.contractStart, '2026-12-18');
  assert.equal(job?.contractEnd, '2027-01-13');

  const expected = [
    { wbs: '1.1', task: 'Drawings', tons: 0, assignedTo: 'Alex Sample', startDate: '2026-12-18', workDays: 4, endDate: '2026-12-21', category: 'Drawings', percentDone: 100, contractEnd: '2026-12-21' },
    { wbs: '1.2', task: 'Shop fab', tons: 42, assignedTo: 'Alex Sample', startDate: '2026-12-22', workDays: 5, endDate: '2026-12-28', category: 'Shop', percentDone: 75, contractEnd: '2026-12-28' },
    { wbs: '1.3', task: 'Sub fab rails', tons: 8, assignedTo: 'Jordan Sample', startDate: '2026-12-29', workDays: 3, endDate: '2026-12-31', category: 'Sub Fab', percentDone: 50, contractEnd: '2026-12-31' },
    { wbs: '1.4', task: 'Erect steel', tons: 42, assignedTo: 'Alex Sample', startDate: '2027-01-01', workDays: 6, endDate: '2027-01-07', category: 'Field - Structural', percentDone: 50, contractEnd: '2027-01-07' },
    { wbs: '1.5', task: 'Misc metals', tons: 6, assignedTo: 'Alex Sample', startDate: '2027-01-09', workDays: 2, endDate: '2027-01-10', category: 'Field - Misc. Metal', percentDone: 25, contractEnd: '2027-01-10' },
    { wbs: '1.6', task: 'Deliver steel', tons: 42, assignedTo: 'Alex Sample', startDate: '2027-01-11', workDays: 2, endDate: '2027-01-12', category: 'Delivery', percentDone: 0, contractEnd: '2027-01-13' },
  ];
  for (const item of expected) {
    const row = preview.parsedPayload.schedule.find((task) => task.wbs === item.wbs);
    assert.equal(row?.level, 2);
    assert.equal(row?.jobNumber, '900101');
    assert.equal(row?.task, item.task);
    assert.equal(row?.tons, item.tons);
    assert.equal(row?.assignedTo, item.assignedTo);
    assert.equal(row?.startDate, item.startDate);
    assert.equal(row?.workDays, item.workDays);
    assert.equal(row?.endDate, item.endDate);
    assert.equal(row?.category, item.category);
    assert.equal(row?.percentDone, item.percentDone);
    assert.equal(row?.contractStart, '2026-12-18');
    assert.equal(row?.contractEnd, item.contractEnd);
    assert.notEqual(row?.startDate, '2027-01-03');
    assert.notEqual(row?.endDate, '2027-01-08');
    assert.notEqual(row?.workDays, 99);
    assert.equal(typeof row?.tons, 'number');
    assert.equal(String(row?.assignedTo).includes('-'), false);
  }
});

test('sparse Gantt rows with omitted cells preview without throwing', () => {
  const preview = previewSpreadsheet(buildSparseGantt(), 'sparse-gantt.xlsx', { kind: 'schedule' });
  assert.equal(preview.detectedType, 'schedule');
  assert.equal(preview.parsedPayload.schedule.some((row) => row.jobNumber === '900501' && row.task === 'Shop fab'), true);
  const shop = preview.parsedPayload.schedule.find((row) => row.task === 'Shop fab');
  assert.equal(shop?.category, 'Shop');
  assert.equal(shop?.startDate, '2026-12-21');
  assert.equal(shop?.endDate, '2026-12-23');
});

test('smart import preview and apply stay inside the company', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'import-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
  process.env.COMPANY_ACCESS_CODE = 'test-gate';
  process.env.NODE_ENV = 'test';
  delete process.env.DATABASE_URL;

  const { start, shutdown } = await import('../src/app');
  let server: Server | null = null;
  try {
    server = await start(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;

    async function call(pathname: string, options: { method?: string; token?: string; body?: unknown } = {}) {
      const response = await fetch(base + pathname, {
        method: options.method ?? 'GET',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : {};
      return { status: response.status, data };
    }

    async function login(email: string) {
      const result = await call('/api/auth/login', { method: 'POST', body: { email, password: DEMO_PASSWORD } });
      assert.equal(result.status, 200);
      return result.data as { token: string };
    }

    const admin = await login(DEMO_LOGINS.admin.email);
    const shop = await login(DEMO_LOGINS.shop.email);
    const otherAdmin = await login('riley.brooks@demo-steel.example');

    const csv = [
      'Job #,Project Name,Load,Due Date,Status,Shipper / Carrier,Notes',
      '900101,Acme Warehouse,L-9,2026-12-24,Ready to Ship,Sample Steel,Sample load',
    ].join('\n');
    const denied = await call('/api/import/preview', {
      method: 'POST',
      token: shop.token,
      body: { filename: 'deliveries.csv', contentBase64: toBase64(new TextEncoder().encode(csv)), kind: 'auto' },
    });
    assert.equal(denied.status, 403);

    const sparse = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'sparse-gantt.xlsx', contentBase64: toBase64(buildSparseGantt()), kind: 'schedule' },
    });
    assert.equal(sparse.status, 200);
    assert.equal(sparse.data.detectedType, 'schedule');
    assert.equal((sparse.data.parsedPayload.schedule as { jobNumber: string; task: string }[]).some((row) => row.jobNumber === '900501' && row.task === 'Shop fab'), true);

    const hiddenGantt = buildXlsx({
      sheetName: 'GanttChart',
      hiddenRows: [3],
      rows: [
        ['Job #', 'Job Name', 'PM', 'Phase', 'Start', 'End', 'Color'],
        ['900801', 'Sample Yard', 'Alex Sample', 'Drawings', '2026-12-21', '2026-12-23', 'G'],
        ['900801', 'Sample Yard', 'Alex Sample', 'Hidden fab', '2026-12-24', '2026-12-29', 'O'],
      ],
    });
    const hiddenPreview = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'hidden-gantt.xlsx', contentBase64: toBase64(hiddenGantt), kind: 'schedule' },
    });
    assert.equal(hiddenPreview.status, 200);
    assert.equal(hiddenPreview.data.skippedHiddenRows, 1);
    assert.equal((hiddenPreview.data.parsedPayload.schedule as { task: string }[]).some((row) => row.task === 'Hidden fab'), false);

    const shownHidden = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'hidden-gantt.xlsx', contentBase64: toBase64(hiddenGantt), kind: 'schedule', skipHiddenRows: false },
    });
    assert.equal(shownHidden.status, 200);
    assert.equal(shownHidden.data.skippedHiddenRows, 0);
    assert.equal((shownHidden.data.parsedPayload.schedule as { task: string }[]).some((row) => row.task === 'Hidden fab'), true);

    const broken = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'broken.xlsx', contentBase64: toBase64(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01])), kind: 'auto' },
    });
    assert.equal(broken.status, 400);
    assert.match(String(broken.data.error ?? ''), /spreadsheet|xlsx|csv|read/i);

    const preview = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'deliveries.csv', contentBase64: toBase64(new TextEncoder().encode(csv)), kind: 'deliveries' },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.detectedType, 'deliveries');
    assert.equal(preview.data.deliveryCount, 1);
    assert.ok(preview.data.previewId);

    const stolen = await call('/api/import/apply', {
      method: 'POST',
      token: otherAdmin.token,
      body: { previewId: preview.data.previewId, mode: 'merge' },
    });
    assert.equal(stolen.status, 403);

    const applied = await call('/api/import/apply', {
      method: 'POST',
      token: admin.token,
      body: { previewId: preview.data.previewId, mode: 'merge' },
    });
    assert.equal(applied.status, 200);
    assert.equal(applied.data.importedDeliveries, 1);
    assert.equal(applied.data.importedJobs, 1);

    const loads = await call('/api/deliveries?includeDelivered=true', { token: admin.token });
    assert.equal(loads.status, 200);
    assert.equal(loads.data.deliveries.some((row: { jobNumber: string; loadNumber: string }) => row.jobNumber === '900101' && row.loadNumber === 'L-9'), true);
    const shopLoads = await call('/api/shop/deliveries', { token: admin.token });
    assert.equal(shopLoads.status, 200);
    assert.equal(shopLoads.data.shipments.some((row: { jobNumber: string; loadNumber: string }) => row.jobNumber === '900101' && row.loadNumber === 'L-9'), true);

    const otherLoads = await call('/api/deliveries?includeDelivered=true', { token: otherAdmin.token });
    assert.equal(otherLoads.data.deliveries.some((row: { jobNumber: string }) => row.jobNumber === '900101'), false);

    const beforeSchedule = await call('/api/schedule', { token: admin.token });
    const beforeExisting = beforeSchedule.data.tasks.find((row: { jobNumber: string; wbs: string }) => row.jobNumber === '260149' && row.wbs === '1.2');

    const gantt = buildXlsx({
      sheetName: 'Master Gantt',
      rows: [
        ['Job #', 'Job Name', 'PM', 'Phase', 'Start', 'End', 'Color'],
        ['900301', 'Sample Yard', 'Alex Sample', 'Drawings', '2026-12-21', '2026-12-23', 'G'],
        ['900301', 'Sample Yard', 'Alex Sample', 'Shop fab', '2026-12-24', '2026-12-29', 'O'],
      ],
    });
    const schedulePreview = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'schedule.xlsx', contentBase64: toBase64(gantt), kind: 'schedule' },
    });
    assert.equal(schedulePreview.status, 200);
    assert.equal(schedulePreview.data.detectedType, 'schedule');
    assert.ok(schedulePreview.data.scheduleRowCount >= 2);

    const scheduleApplied = await call('/api/import/apply', {
      method: 'POST',
      token: admin.token,
      body: { previewId: schedulePreview.data.previewId, mode: 'merge' },
    });
    assert.equal(scheduleApplied.status, 200);
    assert.ok(scheduleApplied.data.importedScheduleRows >= 2);

    const schedule = await call('/api/schedule', { token: admin.token });
    assert.equal(schedule.status, 200);
    assert.equal(schedule.data.tasks.some((row: { jobNumber: string; task: string; category: string }) => row.jobNumber === '900301' && row.task === 'Shop fab' && row.category === 'Shop'), true);
    const existing = schedule.data.tasks.find((row: { jobNumber: string; wbs: string }) => row.jobNumber === '260149' && row.wbs === '1.2');
    assert.equal(existing?.predecessors, beforeExisting.predecessors);
    assert.equal(existing?.startDate, beforeExisting.startDate);
    assert.equal(existing?.endDate, beforeExisting.endDate);

    const otherSchedule = await call('/api/schedule', { token: otherAdmin.token });
    assert.equal(otherSchedule.data.tasks.some((row: { jobNumber: string }) => row.jobNumber === '900301'), false);

    const ask = await call('/api/assistant/ask', { method: 'POST', token: admin.token, body: { question: 'How do I import Excel?' } });
    assert.equal(ask.status, 200);
    assert.equal(ask.data.links?.[0]?.href, '/import');
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});

test('import undo and clear restore only the caller company', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'import-undo-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
  process.env.COMPANY_ACCESS_CODE = 'test-gate';
  process.env.NODE_ENV = 'test';
  delete process.env.DATABASE_URL;

  const { start, shutdown } = await import('../src/app');
  let server: Server | null = null;
  try {
    server = await start(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;

    async function call(pathname: string, options: { method?: string; token?: string; body?: unknown } = {}) {
      const response = await fetch(base + pathname, {
        method: options.method ?? 'GET',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : {};
      return { status: response.status, data };
    }

    async function login(email: string) {
      const result = await call('/api/auth/login', { method: 'POST', body: { email, password: DEMO_PASSWORD } });
      assert.equal(result.status, 200);
      return result.data as { token: string };
    }

    const admin = await login(DEMO_LOGINS.admin.email);
    const shop = await login(DEMO_LOGINS.shop.email);
    const otherAdmin = await login('riley.brooks@demo-steel.example');

    const beforeSchedule = await call('/api/schedule', { token: admin.token });
    const beforeLoads = await call('/api/deliveries?includeDelivered=true', { token: admin.token });
    const beforeSites = await call('/api/sites', { token: admin.token });
    const beforeOtherSchedule = await call('/api/schedule', { token: otherAdmin.token });
    const beforeOtherLoads = await call('/api/deliveries?includeDelivered=true', { token: otherAdmin.token });
    const beforeTaskCount = beforeSchedule.data.tasks.length;
    const beforeLoadCount = beforeLoads.data.deliveries.length;
    const beforeSiteCount = beforeSites.data.sites.length;

    const csv = [
      'Job #,Project Name,Load,Due Date,Status,Shipper / Carrier,Notes',
      '900901,Acme Warehouse,L-4,2026-12-24,Ready to Ship,Sample Steel,Sample load',
    ].join('\n');
    const preview = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'deliveries.csv', contentBase64: toBase64(new TextEncoder().encode(csv)), kind: 'deliveries' },
    });
    assert.equal(preview.status, 200);
    const applied = await call('/api/import/apply', {
      method: 'POST',
      token: admin.token,
      body: { previewId: preview.data.previewId, mode: 'merge' },
    });
    assert.equal(applied.status, 200);
    assert.ok(applied.data.historyId);

    const afterImport = await call('/api/deliveries?includeDelivered=true', { token: admin.token });
    assert.equal(afterImport.data.deliveries.some((row: { jobNumber: string }) => row.jobNumber === '900901'), true);
    const history = await call('/api/import/history', { token: admin.token });
    assert.equal(history.status, 200);
    assert.equal(history.data.history[0]?.id, applied.data.historyId);
    assert.equal(history.data.history[0]?.snapshot, undefined);
    assert.equal(JSON.stringify(history.data).includes('snapshot'), false);

    const deniedHistory = await call('/api/import/history', { token: shop.token });
    assert.equal(deniedHistory.status, 403);
    const deniedUndo = await call(`/api/import/undo/${applied.data.historyId}`, { method: 'POST', token: shop.token });
    assert.equal(deniedUndo.status, 403);
    const deniedClear = await call('/api/import/clear', { method: 'POST', token: shop.token, body: { target: 'deliveries' } });
    assert.equal(deniedClear.status, 403);

    const stolenUndo = await call(`/api/import/undo/${applied.data.historyId}`, { method: 'POST', token: otherAdmin.token });
    assert.equal(stolenUndo.status, 404);

    const undone = await call(`/api/import/undo/${applied.data.historyId}`, { method: 'POST', token: admin.token });
    assert.equal(undone.status, 200);
    const restoredLoads = await call('/api/deliveries?includeDelivered=true', { token: admin.token });
    const restoredSites = await call('/api/sites', { token: admin.token });
    const restoredSchedule = await call('/api/schedule', { token: admin.token });
    assert.equal(restoredLoads.data.deliveries.length, beforeLoadCount);
    assert.equal(restoredLoads.data.deliveries.some((row: { jobNumber: string }) => row.jobNumber === '900901'), false);
    assert.equal(restoredSites.data.sites.length, beforeSiteCount);
    assert.equal(restoredSites.data.sites.some((row: { jobNumber: string }) => row.jobNumber === '900901'), false);
    assert.equal(restoredSchedule.data.tasks.length, beforeTaskCount);

    const gantt = buildXlsx({
      sheetName: 'Master Gantt',
      rows: [
        ['Job #', 'Job Name', 'PM', 'Phase', 'Start', 'End', 'Color'],
        ['900902', 'Sample Yard', 'Alex Sample', 'Shop fab', '2026-12-24', '2026-12-29', 'O'],
      ],
    });
    const schedulePreview = await call('/api/import/preview', {
      method: 'POST',
      token: admin.token,
      body: { filename: 'schedule.xlsx', contentBase64: toBase64(gantt), kind: 'schedule' },
    });
    const scheduleApplied = await call('/api/import/apply', {
      method: 'POST',
      token: admin.token,
      body: { previewId: schedulePreview.data.previewId, mode: 'merge' },
    });
    assert.equal(scheduleApplied.status, 200);
    const importedSchedule = await call('/api/schedule', { token: admin.token });
    assert.equal(importedSchedule.data.tasks.some((row: { jobNumber: string }) => row.jobNumber === '900902'), true);

    const cleared = await call('/api/import/clear', { method: 'POST', token: admin.token, body: { target: 'schedule' } });
    assert.equal(cleared.status, 200);
    const clearedSchedule = await call('/api/schedule', { token: admin.token });
    assert.equal(clearedSchedule.data.tasks.length, 0);
    const otherAfterClear = await call('/api/schedule', { token: otherAdmin.token });
    assert.equal(otherAfterClear.data.tasks.length, beforeOtherSchedule.data.tasks.length);
    const otherLoadsAfterClear = await call('/api/deliveries?includeDelivered=true', { token: otherAdmin.token });
    assert.equal(otherLoadsAfterClear.data.deliveries.length, beforeOtherLoads.data.deliveries.length);

    const undoClear = await call(`/api/import/undo/${cleared.data.historyId}`, { method: 'POST', token: admin.token });
    assert.equal(undoClear.status, 200);
    const scheduleBack = await call('/api/schedule', { token: admin.token });
    assert.equal(scheduleBack.data.tasks.some((row: { jobNumber: string }) => row.jobNumber === '900902'), true);

    const clearDeliveries = await call('/api/import/clear', { method: 'POST', token: admin.token, body: { target: 'deliveries' } });
    assert.equal(clearDeliveries.status, 200);
    const emptyLoads = await call('/api/deliveries?includeDelivered=true', { token: admin.token });
    assert.equal(emptyLoads.data.deliveries.length, 0);
    const scheduleStillThere = await call('/api/schedule', { token: admin.token });
    assert.equal(scheduleStillThere.data.tasks.some((row: { jobNumber: string }) => row.jobNumber === '900902'), true);
    const undoDeliveries = await call(`/api/import/undo/${clearDeliveries.data.historyId}`, { method: 'POST', token: admin.token });
    assert.equal(undoDeliveries.status, 200);
    const loadsBack = await call('/api/deliveries?includeDelivered=true', { token: admin.token });
    assert.equal(loadsBack.data.deliveries.length, beforeLoadCount);
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
