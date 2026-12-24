import type { LiftPlanCalcs, LiftPlanConfig } from '../../../shared/liftPlan';
import type { LiftSnapshots } from '@/components/CraneScene3D';

export type LiftPlanPdfInput = {
  companyName: string;
  jobNumber: string;
  title: string;
  status: string;
  config: LiftPlanConfig;
  calcs: LiftPlanCalcs;
  snapshots: LiftSnapshots;
  reviewerName?: string | null;
  reviewNotes?: string;
  reviewedAt?: string | null;
};

type JpegImage = { bytes: Uint8Array; width: number; height: number };

function jpegFromDataUrl(dataUrl: string): JpegImage | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0 || !dataUrl.includes('image/jpeg')) return null;
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { bytes, height: (bytes[offset + 5] << 8) | bytes[offset + 6], width: (bytes[offset + 7] << 8) | bytes[offset + 8] };
    }
    offset += 2 + size;
  }
  return { bytes, width: 640, height: 360 };
}

function pdfEscape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export async function buildLiftPlanPdf(input: LiftPlanPdfInput): Promise<Uint8Array> {
  const images = (['iso', 'top', 'side', 'roof'] as const)
    .map((key) => ({ key, image: input.snapshots[key] ? jpegFromDataUrl(input.snapshots[key]!) : null }))
    .filter((item): item is { key: 'iso' | 'top' | 'side' | 'roof'; image: JpegImage } => Boolean(item.image));

  const lines = [
    input.companyName,
    `${input.title}  Job ${input.jobNumber}`,
    `Date ${new Date().toISOString().slice(0, 10)}  Status ${input.status}`,
    '',
    'Crane and rigging',
    input.config.craneName,
    `Counterweight ${input.config.counterweightLbs} lb   Hook block ${input.config.hookBlockLbs} lb`,
    `Outriggers ${input.config.outriggerWidthFt} x ${input.config.outriggerLengthFt} ft   Pad ${input.config.padAreaSqFt} sq ft`,
    `Load ${input.config.loadWeightLbs} lb   Rigging ${input.config.riggingWeightLbs} lb   Sling ${input.config.slingAngleDeg} deg`,
    'Load chart',
    ...input.config.loadChart.map((point) => `Radius ${point.radius} ft   Capacity ${Math.round(point.capacity)} lb`),
    'Engineering and safety',
    `Gross load ${Math.round(input.calcs.grossLoadLbs)} lb`,
    `Rated capacity ${Math.round(input.calcs.ratedCapacityLbs)} lb`,
    `Utilization ${input.calcs.utilizationPct.toFixed(1)}%   ${input.calcs.capacityStatus}`,
    `Boom angle ${input.calcs.boomAngleDeg.toFixed(1)} deg   Tip height ${input.calcs.tipHeightFt.toFixed(1)} ft`,
    `Parapet clearance ${input.calcs.parapetClearanceFt.toFixed(1)} ft${input.calcs.clearanceCollision ? '   Collision risk' : ''}`,
    `Sling leg tension ${Math.round(input.calcs.slingLegTensionLbs)} lb`,
    `Max outrigger reaction ${Math.round(input.calcs.maxOutriggerReactionLbs)} lb`,
    `Ground bearing ${Math.round(input.calcs.groundBearingPsf)} psf`,
    'Safety review',
    `Reviewer ${input.reviewerName || '-'}`,
    `Decision ${input.status}   Date ${input.reviewedAt ? input.reviewedAt.slice(0, 10) : '-'}`,
    `Notes ${input.reviewNotes || '-'}`,
  ];

  const objects: Uint8Array[] = [];
  const add = (body: string | Uint8Array) => {
    objects.push(typeof body === 'string' ? new TextEncoder().encode(body) : body);
    return objects.length;
  };

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const imageIds = images.map(({ image }) => {
    const header = `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`;
    const start = new TextEncoder().encode(header);
    const end = new TextEncoder().encode('\nendstream');
    const packed = new Uint8Array(start.length + image.bytes.length + end.length);
    packed.set(start, 0);
    packed.set(image.bytes, start.length);
    packed.set(end, start.length + image.bytes.length);
    return add(packed);
  });

  const pageIds: number[] = [];
  const contentIds: number[] = [];
  const pagesId = objects.length + 1 + images.length * 0;

  const imagePage = (index: number, label: string) => {
    const image = images[index].image;
    const drawW = 500;
    const drawH = Math.min(320, (image.height / image.width) * drawW);
    const content = `BT /F1 12 Tf 40 760 Td (${pdfEscape(label)}) Tj ET\nq ${drawW} 0 0 ${drawH} 40 ${740 - drawH} cm /Im${index} Do Q\n`;
    const contentId = add(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    contentIds.push(contentId);
    const pageId = add(`<< /Type /Page /Parent PAGES /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> /XObject << /Im${index} ${imageIds[index]} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  };

  images.forEach((item, index) => imagePage(index, `${item.key.toUpperCase()} view`));

  const textContent = ['BT /F1 11 Tf 40 760 Td 14 TL', ...lines.map((line) => `(${pdfEscape(line)}) Tj T*`), 'ET'].join('\n');
  const textId = add(`<< /Length ${textContent.length} >>\nstream\n${textContent}\nendstream`);
  const textPage = add(`<< /Type /Page /Parent PAGES /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${textId} 0 R >>`);
  pageIds.push(textPage);

  const pagesObjectId = add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesObjectId} 0 R >>`);

  const rewritten = objects.map((chunk) => {
    const text = new TextDecoder().decode(chunk);
    if (!text.includes('/Parent PAGES')) return chunk;
    return new TextEncoder().encode(text.replace('/Parent PAGES', `/Parent ${pagesObjectId} 0 R`));
  });

  const parts: Uint8Array[] = [new TextEncoder().encode('%PDF-1.4\n')];
  const offsets = [0];
  let cursor = parts[0].length;
  rewritten.forEach((chunk, index) => {
    const prefix = new TextEncoder().encode(`${index + 1} 0 obj\n`);
    const suffix = new TextEncoder().encode('\nendobj\n');
    offsets.push(cursor);
    parts.push(prefix, chunk, suffix);
    cursor += prefix.length + chunk.length + suffix.length;
  });
  const xrefStart = cursor;
  let xref = `xref\n0 ${rewritten.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= rewritten.length; index += 1) xref += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${rewritten.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  parts.push(new TextEncoder().encode(xref));
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  void pagesId;
  void contentIds;
  return out;
}

export function downloadPdf(bytes: Uint8Array, filename: string) {
  if (typeof document === 'undefined') return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
