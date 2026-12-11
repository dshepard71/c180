const PT_PER_INCH = 72;

/**
 * Opens a print-ready window that tiles any sign SVG at exact 1:1 physical inches
 * across standard US Letter (8.5" x 11") sheets with alignment crosshairs & Ink-Saver Outline mode
 * for hand-carved router signs!
 */
export function openTiledRouterPatternPrint(
  previewSvg: string,
  widthIn: number,
  heightIn: number,
  title = 'Router Sign Pattern'
): void {
  // Choose portrait vs landscape Letter to minimize total sheet count
  const portraitCols = Math.ceil(widthIn / 7.5);
  const portraitRows = Math.ceil(heightIn / 9.8);
  const landscapeCols = Math.ceil(widthIn / 10.0);
  const landscapeRows = Math.ceil(heightIn / 7.3);
  const useLandscape = landscapeCols * landscapeRows < portraitCols * portraitRows;

  const tileWIn = useLandscape ? 10.0 : 7.5;
  const tileHIn = useLandscape ? 7.3 : 9.8;
  const cols = Math.max(1, Math.ceil(widthIn / tileWIn));
  const rows = Math.max(1, Math.ceil(heightIn / tileHIn));
  const totalSheets = cols * rows;

  // Extract inner SVG body so we can wrap it with exact per-tile viewBox slices
  const innerMatch = previewSvg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  const svgInner = innerMatch ? innerMatch[1] : previewSvg;

  const sheetsHtml: string[] = [];
  let sheetIdx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sheetIdx++;
      const vxIn = c * tileWIn;
      const vyIn = r * tileHIn;
      const sliceWIn = Math.min(tileWIn, Math.max(0.5, widthIn - vxIn));
      const sliceHIn = Math.min(tileHIn, Math.max(0.5, heightIn - vyIn));
      const vxPt = vxIn * PT_PER_INCH;
      const vyPt = vyIn * PT_PER_INCH;
      const vwPt = sliceWIn * PT_PER_INCH;
      const vhPt = sliceHIn * PT_PER_INCH;

      sheetsHtml.push(`
      <section class="sheet">
        <div class="sheet-meta">
          <span><strong>${title}</strong> — ${widthIn.toFixed(2)}&quot; × ${heightIn.toFixed(2)}&quot; (1:1 Full Scale)</span>
          <span>Sheet ${sheetIdx} of ${totalSheets} • Row ${r + 1}/${rows}, Col ${c + 1}/${cols}</span>
        </div>
        <div class="tile-wrap" style="width:${sliceWIn.toFixed(4)}in; height:${sliceHIn.toFixed(4)}in;">
          <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
               width="${sliceWIn.toFixed(4)}in" height="${sliceHIn.toFixed(4)}in"
               viewBox="${vxPt.toFixed(2)} ${vyPt.toFixed(2)} ${vwPt.toFixed(2)} ${vhPt.toFixed(2)}"
               class="pattern-svg">
            ${svgInner}
          </svg>
          <div class="crosshair tl"></div>
          <div class="crosshair tr"></div>
          <div class="crosshair bl"></div>
          <div class="crosshair br"></div>
        </div>
      </section>`);
    }
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title} — 1:1 Router Pattern (${totalSheets} ${totalSheets === 1 ? 'Sheet' : 'Sheets'})</title>
  <style>
    @page {
      size: letter ${useLandscape ? 'landscape' : 'portrait'};
      margin: 0.45in;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #18181b;
      color: #f4f4f5;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: #09090b;
      border-bottom: 1px solid #27272a;
      padding: 12px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .toolbar-left { display: flex; flex-direction: column; gap: 2px; }
    .toolbar-title { font-size: 14px; font-weight: 700; color: #fff; }
    .toolbar-sub { font-size: 12px; color: #a1a1aa; }
    .toolbar-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .toggle-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      color: #fde68a;
      background: #27272a;
      border: 1px solid #3f3f46;
      padding: 6px 10px;
      border-radius: 8px;
      cursor: pointer;
    }
    .print-btn {
      background: #f59e0b;
      color: #09090b;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .print-btn:hover { background: #fbbf24; }
    .sheets-container {
      padding: 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 24px;
    }
    .sheet {
      background: #ffffff;
      color: #111111;
      padding: 0.25in;
      border-radius: 6px;
      box-shadow: 0 12px 32px rgba(0,0,0,0.45);
      page-break-after: always;
      break-after: page;
    }
    .sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .sheet-meta {
      display: flex;
      justify-content: space-between;
      font-size: 9pt;
      color: #52525b;
      margin-bottom: 6pt;
      border-bottom: 0.5pt solid #d4d4d8;
      padding-bottom: 3pt;
    }
    .tile-wrap {
      position: relative;
      border: 0.5pt dashed #a1a1aa;
      overflow: hidden;
      background: #ffffff;
    }
    .pattern-svg {
      display: block;
    }
    /* Alignment crosshairs at all 4 tile corners for dead-accurate taping */
    .crosshair {
      position: absolute;
      width: 14px;
      height: 14px;
      pointer-events: none;
    }
    .crosshair::before, .crosshair::after {
      content: '';
      position: absolute;
      background: #2563eb;
    }
    .crosshair::before { left: 6px; top: 0; width: 1.5px; height: 14px; }
    .crosshair::after { top: 6px; left: 0; height: 1.5px; width: 14px; }
    .crosshair.tl { top: -7px; left: -7px; }
    .crosshair.tr { top: -7px; right: -7px; }
    .crosshair.bl { bottom: -7px; left: -7px; }
    .crosshair.br { bottom: -7px; right: -7px; }

    /* Ink-Saver Router Outline Mode */
    body.outline-only #Engrave path,
    body.outline-only #Engrave text,
    body.outline-only #Engrave textPath,
    body.outline-only #Engrave rect,
    body.outline-only #Engrave circle,
    body.outline-only #Engrave ellipse {
      fill: none !important;
      stroke: #000000 !important;
      stroke-width: 1.1pt !important;
    }
    body.outline-only #Cut path,
    body.outline-only #Cut rect,
    body.outline-only #Cut circle,
    body.outline-only #Cut ellipse {
      stroke: #dc2626 !important;
      stroke-width: 1pt !important;
    }

    @media print {
      body { background: #ffffff; }
      .toolbar { display: none !important; }
      .sheets-container { padding: 0; gap: 0; display: block; }
      .sheet {
        padding: 0;
        border-radius: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body class="outline-only">
  <div class="toolbar">
    <div class="toolbar-left">
      <div class="toolbar-title">1:1 Full-Size Router Pattern — ${widthIn.toFixed(2)}&quot; × ${heightIn.toFixed(2)}&quot; (${totalSheets} ${totalSheets === 1 ? 'Letter Sheet' : 'Letter Sheets'})</div>
      <div class="toolbar-sub">Important: In your print dialog, set Scale to <strong>100% / Actual Size</strong> (turn off "Fit to Page"), then line up the blue corner crosshairs.</div>
    </div>
    <div class="toolbar-actions">
      <label class="toggle-label">
        <input type="checkbox" id="outlineToggle" checked onchange="document.body.classList.toggle('outline-only', this.checked)" />
        Ink-Saver Outline Mode (Best for Hand-Routing)
      </label>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>
  <div class="sheets-container">
    ${sheetsHtml.join('\n')}
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (!win) {
    alert('Pop-up blocked! Allow pop-ups for this site to open the 1:1 printable router pattern.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

/**
 * Exports a clean Wood-Grain Customer Proof PNG with board dimensions & Shep's Custom Woodworks footer
 * so you can text or email a mockup to a customer for approval before carving!
 */
export function downloadCustomerProofPng(
  previewSvg: string,
  widthIn: number,
  heightIn: number,
  designName: string
): void {
  const baseName = (designName || 'sign-proof').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  const suggested = `${baseName}-proof-${String(widthIn).replace('.', '_')}x${String(heightIn).replace('.', '_')}in`;
  const chosen = window.prompt('Name your Customer Proof PNG:', suggested);
  if (chosen === null) return;
  const cleanName =
    chosen
      .trim()
      .replace(/\.png$/i, '')
      .replace(/[^a-zA-Z0-9_\- ]+/g, '')
      .replace(/\s+/g, '-') || suggested;

  const svgBlob = new Blob([previewSvg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const aspect = widthIn / Math.max(0.5, heightIn);
    const maxArtW = 1400;
    const maxArtH = 1000;
    let artW = maxArtW;
    let artH = artW / aspect;
    if (artH > maxArtH) {
      artH = maxArtH;
      artW = artH * aspect;
    }
    const padX = 70;
    const padTop = 60;
    const footerH = 88;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(artW + padX * 2);
    canvas.height = Math.round(artH + padTop + footerH);
    const ctx = canvas.getContext('2d')!;

    // Clean studio dark slate background
    const bgGrad = ctx.createRadialGradient(
      canvas.width * 0.5,
      canvas.height * 0.45,
      60,
      canvas.width * 0.5,
      canvas.height * 0.5,
      canvas.width * 0.75
    );
    bgGrad.addColorStop(0, '#27272a');
    bgGrad.addColorStop(1, '#121215');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Warm wood board with realistic drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    const woodGrad = ctx.createLinearGradient(padX, padTop, padX, padTop + artH);
    woodGrad.addColorStop(0, '#d2a16d');
    woodGrad.addColorStop(0.5, '#be8751');
    woodGrad.addColorStop(1, '#ae7540');
    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.roundRect(padX, padTop, artW, artH, 12);
    ctx.fill();
    ctx.restore();

    // Subtle wood grain lines
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, padTop, artW, artH, 12);
    ctx.clip();
    ctx.strokeStyle = 'rgba(70, 38, 12, 0.09)';
    ctx.lineWidth = 2;
    for (let y = padTop + 14; y < padTop + artH; y += 18) {
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.bezierCurveTo(padX + artW * 0.33, y + 4, padX + artW * 0.66, y - 4, padX + artW, y + 1);
      ctx.stroke();
    }

    // Draw carved/engraved SVG artwork multiplied into the wood
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.88;
    ctx.drawImage(img, padX, padTop, artW, artH);
    ctx.restore();

    // Proof footer with exact board dimensions
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '700 22px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText("Shep's Custom Woodworks — Design Proof", padX, canvas.height - 34);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`Size: ${widthIn.toFixed(2)}" × ${heightIn.toFixed(2)}"`, canvas.width - padX, canvas.height - 34);

    URL.revokeObjectURL(svgUrl);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${cleanName}.png`;
    a.click();
  };
  img.onerror = () => {
    URL.revokeObjectURL(svgUrl);
    alert('Could not render customer proof image.');
  };
  img.src = svgUrl;
}
