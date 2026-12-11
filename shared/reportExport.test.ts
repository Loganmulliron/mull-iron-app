import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { demoReport } from './demoReport';
import { deliveryAddress, exportAllowed, reportMessage, reportQueryFromQuestion } from './reports';
import { renderReport } from '../server/src/reportFiles';
import type { ReportDocument } from './reports';

const document: ReportDocument = {
  kind: 'job-hours',
  title: 'Hours · job 260149',
  filenameBase: 'hours-260149',
  rangeLabel: 'All submitted and approved hours',
  generatedAt: '2026-12-11T12:00:00.000Z',
  requesterName: 'Jordan Reyes',
  kpis: [
    { label: 'Allotted', value: '850' },
    { label: 'Used', value: '720' },
  ],
  columns: ['Person', 'Hours'],
  rows: [
    ['Marcus Hale', 400],
    ['Total', 720],
  ],
  numeric: [false, true],
};

test('report export stays on the signed-in email and the role', () => {
  const asked = reportQueryFromQuestion('email me the hours report for job 260149 as a PDF and send it to outsider@example.com');
  assert.equal(asked?.kind, 'job-hours');
  assert.equal(asked?.format, 'pdf');
  assert.equal(asked?.jobNumber, '260149');
  assert.equal(deliveryAddress('Jordan.Reyes@example.com'), 'jordan.reyes@example.com');
  assert.equal(exportAllowed('projectManager', 'job-hours'), true);
  assert.equal(exportAllowed('projectManager', 'expiring-certs'), false);
  assert.equal(exportAllowed('projectManager', 'weather'), false);
  assert.equal(exportAllowed('safetyCoordinator', 'expiring-certs'), true);
  assert.equal(exportAllowed('safetyCoordinator', 'all-hours'), false);
  assert.equal(exportAllowed('fieldSuperintendent', 'all-hours'), true);
  assert.equal(exportAllowed('fieldSuperintendent', 'expiring-certs'), false);
  assert.equal(exportAllowed('worker', 'job-hours'), false);
  assert.equal(exportAllowed('shop', 'weather'), false);
  assert.equal(exportAllowed('foreman', 'daily-compliance'), false);
  const excel = reportQueryFromQuestion('send me an Excel of all job hours');
  assert.equal(excel?.kind, 'all-hours');
  assert.equal(excel?.format, 'xlsx');
  const mail = reportMessage(document, 'hours-260149.pdf', 'jordan.reyes@example.com');
  assert.match(mail.html, /#2A3E8E/);
  assert.match(mail.text, /jordan.reyes@example.com/);
  assert.equal(mail.text.includes('outsider@example.com'), false);
  const denied = demoReport({ kind: 'job-hours', jobNumber: '260155', format: 'pdf' }, 'user-jordan', 'projectManager');
  assert.equal(denied.ok, false);
  const allowed = demoReport({ kind: 'job-hours', jobNumber: '260149', format: 'pdf' }, 'user-jordan', 'projectManager');
  assert.equal(allowed.ok, true);
  const worker = demoReport({ kind: 'all-hours', format: null }, 'user-marcus', 'worker');
  assert.equal(worker.ok, false);
});

test('PDF and Excel buffers are real files', async () => {
  const pdf = renderReport(document, 'pdf');
  assert.equal(pdf.filename, 'hours-260149.pdf');
  const pdfText = new TextDecoder().decode(pdf.bytes);
  assert.ok(pdfText.startsWith('%PDF-'));
  assert.match(pdfText, /MULL IRON/);
  assert.match(pdfText, /0.165 0.243 0.557 rg/);
  assert.match(pdfText, /260149|Marcus Hale/);
  const xlsx = renderReport(document, 'xlsx');
  assert.equal(xlsx.filename, 'hours-260149.xlsx');
  assert.equal(String.fromCharCode(...xlsx.bytes.slice(0, 2)), 'PK');
  const files = unzipSync(xlsx.bytes);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  assert.match(sheet, /Marcus Hale/);
  assert.match(sheet, />720</);
  assert.match(strFromU8(files['xl/styles.xml']), /2A3E8E/);
});
