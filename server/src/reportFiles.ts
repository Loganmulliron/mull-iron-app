import { zipSync, strToU8 } from 'fflate';
import { hexToPdfRgb, MULL_COMPANY, type Brand } from '../../shared/company';
import type { ReportDocument, ReportFormat } from '../../shared/reports';

function ascii(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, ' ').replace(/[()\\]/g, (char) => `\\${char}`);
}

function filenameFor(document: ReportDocument, format: ReportFormat): string {
  return `${document.filenameBase}.${format === 'pdf' ? 'pdf' : 'xlsx'}`;
}

export function renderReport(document: ReportDocument, format: ReportFormat, brand: Brand = { name: MULL_COMPANY.shortName, color: MULL_COMPANY.primaryColor }): { filename: string; contentType: string; bytes: Uint8Array } {
  const filename = filenameFor(document, format);
  if (format === 'pdf') {
    return { filename, contentType: 'application/pdf', bytes: strToU8(renderPdf(document, brand)) };
  }
  return { filename, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: renderXlsx(document, brand) };
}

function renderPdf(document: ReportDocument, brand: Brand): string {
  const pages: string[] = [];
  const rows = [document.columns, ...document.rows];
  const pageSize = 28;
  for (let start = 0; start < rows.length; start += pageSize) {
    const slice = rows.slice(start, start + pageSize);
    const commands: string[] = [`${hexToPdfRgb(brand.color)} rg`, '0 742 612 50 re f', '1 1 1 rg', `BT /F2 16 Tf 36 760 Td (${ascii(brand.name.toUpperCase())}) Tj ET`, '0.110 0.141 0.204 rg'];
    if (start === 0) {
      commands.push(`BT /F2 14 Tf 36 710 Td (${ascii(document.title)}) Tj ET`);
      commands.push(`BT /F1 9 Tf 36 692 Td (${ascii(`${document.rangeLabel} | ${document.requesterName} | ${document.generatedAt}`)}) Tj ET`);
      commands.push(`BT /F2 10 Tf 36 672 Td (${ascii(document.kpis.map((item) => `${item.label}: ${item.value}`).join('   '))}) Tj ET`);
    }
    let y = start === 0 ? 646 : 710;
    slice.forEach((row, index) => {
      const strong = start + index === 0 || String(row[0]) === 'Total';
      if (strong) commands.push(`0.933 0.945 0.980 rg ${36} ${y - 3} 540 14 re f`, '0.110 0.141 0.204 rg');
      const font = strong ? 'F2' : 'F1';
      row.forEach((value, col) => {
        const x = 40 + col * (540 / document.columns.length);
        commands.push(`BT /${font} 8 Tf ${x.toFixed(1)} ${y} Td (${ascii(String(value)).slice(0, 28)}) Tj ET`);
      });
      y -= 16;
    });
    pages.push(commands.join('\n'));
  }
  const objects: string[] = [];
  const kids = pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
  objects.push(`2 0 obj << /Type /Pages /Count ${pages.length} /Kids [${kids}] >> endobj`);
  pages.forEach((stream, index) => {
    const pageId = 3 + index * 2;
    const contentId = pageId + 1;
    objects.push(`${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R /F2 ${4 + pages.length * 2} 0 R >> >> >> endobj`);
    objects.push(`${contentId} 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`);
  });
  const fontId = 3 + pages.length * 2;
  objects.push(`${fontId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`);
  objects.push(`${fontId + 1} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj`);
  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += `${object}\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index < offsets.length; index += 1) body += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return body;
}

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

function renderXlsx(document: ReportDocument, brand: Brand): Uint8Array {
  const rows = [document.columns, ...document.rows];
  const sheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, colIndex) => {
          const ref = `${colLetter(colIndex)}${rowIndex + 1}`;
          const header = rowIndex === 0;
          const numeric = !header && document.numeric[colIndex] && value !== '' && !Number.isNaN(Number(value));
          if (numeric) return `<c r="${ref}" s="2"><v>${Number(value)}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${header ? ' s="1"' : ''}><is><t>${xml(String(value))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');
  const cols = document.columns.map((_, index) => `<col min="${index + 1}" max="${index + 1}" width="${index === 1 ? 36 : 18}" customWidth="1"/>`).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${brand.color.replace('#', '').toUpperCase()}"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;
  const zipped = zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${xml(document.title).slice(0, 31) || 'Report'}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`),
    'xl/styles.xml': strToU8(styles),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  });
  return zipped;
}
