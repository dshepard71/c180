import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, X } from 'lucide-react';

interface BoothQrModalProps {
  onClose: () => void;
}

type LayoutKind = 'dual-table' | 'single-counter' | 'care-cards';
type QrTargetKey = 'storefront' | 'reviews' | 'quote' | 'facebook';

interface QrTargetInfo {
  key: QrTargetKey;
  label: string;
  url: string;
  shortUrl: string;
  headline: string;
  subtitle: string;
}

const QR_TARGETS: QrTargetInfo[] = [
  {
    key: 'storefront',
    label: 'Website & Customizers (shepscw.web.app)',
    url: 'https://shepscw.web.app',
    shortUrl: 'shepscw.web.app',
    headline: 'Browse & Customize Online',
    subtitle: 'See custom signs, ornaments, and furniture — or design your own piece live!',
  },
  {
    key: 'reviews',
    label: 'Leave a Review (shepscw.web.app/#reviews)',
    url: 'https://shepscw.web.app/#reviews',
    shortUrl: 'shepscw.web.app/#reviews',
    headline: 'Loved Your Piece? Leave a Review!',
    subtitle: 'Snap a photo of your piece at home and share a quick review — no login needed.',
  },
  {
    key: 'quote',
    label: 'Custom Order / Quote Form',
    url: 'https://shepscw.web.app/#quote-section',
    shortUrl: 'shepscw.web.app/#quote-section',
    headline: 'Request a Custom Piece',
    subtitle: 'Have a camp sign, gift, or custom build in mind? Send us your idea in 60 seconds.',
  },
  {
    key: 'facebook',
    label: 'Facebook Page (fb.com/shepscw)',
    url: 'https://www.facebook.com/shepscw',
    shortUrl: 'fb.com/shepscw',
    headline: 'Follow Us on Facebook',
    subtitle: 'New builds, upcoming craft fairs, and behind-the-scenes shop updates.',
  },
];

function downloadTextSvg(filename: string, svgText: string) {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function BoothQrModal({ onClose }: BoothQrModalProps) {
  const [layout, setLayout] = useState<LayoutKind>('dual-table');
  const [singleTarget, setSingleTarget] = useState<QrTargetKey>('storefront');
  const [svgs, setSvgs] = useState<Partial<Record<QrTargetKey, string>>>({});

  useEffect(() => {
    let active = true;
    Promise.all(
      QR_TARGETS.map(async (t) => {
        const svg = await QRCode.toString(t.url, {
          type: 'svg',
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#1F140E', light: '#FFFFFF' },
        });
        return [t.key, svg] as const;
      })
    )
      .then((entries) => {
        if (!active) return;
        const map: Partial<Record<QrTargetKey, string>> = {};
        for (const [k, s] of entries) map[k] = s;
        setSvgs(map);
      })
      .catch(() => {
        // ignore QR generation errors
      });
    return () => {
      active = false;
    };
  }, []);

  const activeSingle = QR_TARGETS.find((t) => t.key === singleTarget) || QR_TARGETS[0];

  const handlePrint = () => {
    const storeSvg = svgs.storefront || '';
    const revSvg = svgs.reviews || '';
    const singleSvg = svgs[singleTarget] || storeSvg;
    const logoUrl = `${window.location.origin}/shepscw-logo.png`;

    const pageCss =
      layout === 'single-counter'
        ? '@page { size: 5in 7in portrait; margin: 0.35in; }'
        : '@page { size: letter portrait; margin: 0.45in; }';

    let bodyHtml = '';
    if (layout === 'dual-table') {
      bodyHtml = `
        <div class="sheet dual">
          <div class="header">
            <img src="${logoUrl}" alt="Shep's Custom Woodworks" class="logo" />
            <h1>Shep's Custom Woodworks</h1>
            <div class="loc">Brownfield, Maine &bull; Handcrafted Woodwork &amp; Laser Keepsakes</div>
          </div>
          <div class="dual-grid">
            <div class="qr-card">
              <div class="qr-box">${storeSvg}</div>
              <h2>Browse &amp; Customize Online</h2>
              <p>Explore custom signs, ornaments &amp; furniture — or design your own piece live!</p>
              <div class="url">shepscw.web.app</div>
            </div>
            <div class="qr-card">
              <div class="qr-box">${revSvg}</div>
              <h2>Loved Your Piece?</h2>
              <p>Scan anytime to share a quick review &amp; photo of your piece — no login required!</p>
              <div class="url">shepscw.web.app/#reviews</div>
            </div>
          </div>
          <div class="footer">
            <span><strong>Website:</strong> shepscw.web.app</span>
            <span>&bull;</span>
            <span><strong>Facebook:</strong> fb.com/shepscw</span>
          </div>
        </div>
      `;
    } else if (layout === 'single-counter') {
      bodyHtml = `
        <div class="sheet single">
          <img src="${logoUrl}" alt="Shep's Custom Woodworks" class="logo-sm" />
          <div class="brand-sm">Shep's Custom Woodworks &bull; Brownfield, ME</div>
          <h1>${activeSingle.headline}</h1>
          <p class="sub">${activeSingle.subtitle}</p>
          <div class="qr-box-lg">${singleSvg}</div>
          <div class="url-pill">${activeSingle.shortUrl}</div>
        </div>
      `;
    } else {
      const cardHtml = `
        <div class="bag-card">
          <div class="bag-top">
            <img src="${logoUrl}" alt="Shep's Custom Woodworks" class="bag-logo" />
            <div>
              <div class="bag-title">Thank You for Supporting Local Woodwork!</div>
              <div class="bag-sub">Shep's Custom Woodworks &bull; Brownfield, Maine</div>
            </div>
          </div>
          <div class="bag-care">
            <strong>Quick Wood Care:</strong> Wipe clean with a damp cloth and dry right away (never soak or dishwasher). Refresh cutting boards or wood pieces occasionally with a food-safe 50/50 mix of tung oil and citrus solvent.
          </div>
          <div class="bag-qr-row">
            <div class="bag-qr">${revSvg}</div>
            <div>
              <div class="bag-cta">Love your new piece?</div>
              <div class="bag-cta-sub">Scan to leave a quick review &amp; snap a photo of it in your home — no Facebook login needed!</div>
              <div class="bag-url">shepscw.web.app/#reviews</div>
            </div>
          </div>
        </div>
      `;
      bodyHtml = `
        <div class="cards-grid">
          ${cardHtml}
          ${cardHtml}
          ${cardHtml}
          ${cardHtml}
        </div>
      `;
    }

    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) return;
    win.document.open();
    win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Shep's Custom Woodworks — Printable Booth QR</title>
  <style>
    ${pageCss}
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Georgia, 'Times New Roman', serif;
      color: #2B1E16;
      background: #FFFFFF;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet.dual {
      border: 3px solid #9A4A12;
      border-radius: 18px;
      padding: 28px 28px 22px;
      text-align: center;
      background: #FFFDF8;
      min-height: 9.8in;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .logo { width: 92px; height: 92px; object-fit: contain; margin: 0 auto 8px; display: block; }
    h1 { margin: 0; font-size: 30px; color: #2B1E16; letter-spacing: -0.02em; }
    .loc { font-family: Arial, sans-serif; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #9A4A12; margin-top: 6px; }
    .dual-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 22px 0; }
    .qr-card { background: #FFFFFF; border: 2px solid #DFCEB8; border-radius: 16px; padding: 20px 16px; }
    .qr-box { width: 220px; height: 220px; margin: 0 auto 12px; }
    .qr-box svg, .qr-box-lg svg, .bag-qr svg { width: 100%; height: 100%; display: block; }
    .qr-card h2 { margin: 0 0 6px; font-size: 19px; color: #2B1E16; }
    .qr-card p { margin: 0 0 10px; font-family: Arial, sans-serif; font-size: 12.5px; line-height: 1.45; color: #5E4838; }
    .url { font-family: Arial, sans-serif; font-size: 12px; font-weight: 700; color: #9A4A12; }
    .footer { border-top: 1px solid #DFCEB8; padding-top: 12px; font-family: Arial, sans-serif; font-size: 13px; color: #4A3628; display: flex; justify-content: center; gap: 12px; }
    .sheet.single {
      border: 3px solid #9A4A12;
      border-radius: 16px;
      padding: 20px 18px;
      text-align: center;
      background: #FFFDF8;
      min-height: 6.1in;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
    }
    .logo-sm { width: 58px; height: 58px; object-fit: contain; }
    .brand-sm { font-family: Arial, sans-serif; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #9A4A12; margin-top: 4px; }
    .sheet.single h1 { font-size: 23px; margin: 6px 0 4px; }
    .sub { font-family: Arial, sans-serif; font-size: 12px; color: #5E4838; margin: 0 0 10px; max-width: 3.6in; line-height: 1.4; }
    .qr-box-lg { width: 230px; height: 230px; background: #FFFFFF; padding: 10px; border: 2px solid #DFCEB8; border-radius: 14px; }
    .url-pill { font-family: Arial, sans-serif; font-size: 13px; font-weight: 700; background: #9A4A12; color: #FFFFFF; padding: 6px 14px; border-radius: 999px; margin-top: 8px; }
    .cards-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr 1fr;
      gap: 0.25in;
      min-height: 9.8in;
    }
    .bag-card {
      border: 1.5px dashed #C7B299;
      border-radius: 10px;
      padding: 16px;
      background: #FFFDF8;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .bag-top { display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #E5D8C5; padding-bottom: 8px; }
    .bag-logo { width: 42px; height: 42px; object-fit: contain; flex-shrink: 0; }
    .bag-title { font-size: 14px; font-weight: 700; color: #2B1E16; }
    .bag-sub { font-family: Arial, sans-serif; font-size: 10px; font-weight: 700; color: #9A4A12; margin-top: 2px; }
    .bag-care { font-family: Arial, sans-serif; font-size: 11px; line-height: 1.45; color: #4A3628; background: #FAF4EA; border: 1px solid #EFE6D6; border-radius: 8px; padding: 9px 10px; margin: 10px 0; }
    .bag-qr-row { display: flex; align-items: center; gap: 12px; }
    .bag-qr { width: 104px; height: 104px; flex-shrink: 0; background: #FFFFFF; padding: 4px; border: 1px solid #DFCEB8; border-radius: 8px; }
    .bag-cta { font-size: 13px; font-weight: 700; color: #2B1E16; margin-bottom: 3px; }
    .bag-cta-sub { font-family: Arial, sans-serif; font-size: 10.5px; line-height: 1.38; color: #5E4838; margin-bottom: 4px; }
    .bag-url { font-family: Arial, sans-serif; font-size: 10.5px; font-weight: 700; color: #9A4A12; }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 200);
    };
  </script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="max-w-4xl w-full max-h-[92vh] rounded-2xl bg-zinc-900 border border-zinc-700 overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Printable Craft Fair QR Signs &amp; Bag Cards</h2>
              <p className="text-xs text-zinc-400">
                Print booth table signs, 4-up care/review bag cards, or download laser-ready QR SVGs to engrave on wood.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
              {[
                { id: 'dual-table', label: '8.5×11" Booth Sign (Dual QR)' },
                { id: 'single-counter', label: '5×7" Counter Sign' },
                { id: 'care-cards', label: '4-Up Care & Review Cards' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayout(opt.id as LayoutKind)}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                    layout === opt.id ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {layout === 'single-counter' && (
              <select
                value={singleTarget}
                onChange={(e) => setSingleTarget(e.target.value as QrTargetKey)}
                className="rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-xs text-zinc-100"
              >
                {QR_TARGETS.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Live Preview */}
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800 p-4 sm:p-6 flex justify-center">
            {layout === 'dual-table' && (
              <div className="w-full max-w-xl rounded-2xl bg-[#FFFDF8] text-[#2B1E16] border-2 border-[#9A4A12] p-6 text-center space-y-5 shadow-xl">
                <div>
                  <img
                    src="/shepscw-logo.png"
                    alt="Shep's Custom Woodworks"
                    className="w-14 h-14 object-contain mx-auto mb-1.5"
                  />
                  <div className="text-xl font-extrabold font-serif">Shep&apos;s Custom Woodworks</div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#9A4A12] mt-0.5">
                    Brownfield, Maine &bull; Handcrafted Woodwork &amp; Laser Keepsakes
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-white border border-[#DFCEB8] p-4 space-y-2">
                    <div
                      className="w-32 h-32 mx-auto [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: svgs.storefront || '' }}
                    />
                    <div className="text-sm font-extrabold">Browse &amp; Customize Online</div>
                    <p className="text-[11px] text-[#5E4838]">
                      Explore signs, ornaments &amp; furniture — or design your own piece live!
                    </p>
                    <div className="text-[11px] font-bold text-[#9A4A12]">shepscw.web.app</div>
                  </div>
                  <div className="rounded-xl bg-white border border-[#DFCEB8] p-4 space-y-2">
                    <div
                      className="w-32 h-32 mx-auto [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: svgs.reviews || '' }}
                    />
                    <div className="text-sm font-extrabold">Loved Your Piece?</div>
                    <p className="text-[11px] text-[#5E4838]">
                      Scan anytime to share a quick review &amp; photo of your piece — no login needed!
                    </p>
                    <div className="text-[11px] font-bold text-[#9A4A12]">shepscw.web.app/#reviews</div>
                  </div>
                </div>
                <div className="pt-2 border-t border-[#DFCEB8] text-[11px] text-[#4A3628]">
                  <strong>Website:</strong> shepscw.web.app &bull; <strong>Facebook:</strong> fb.com/shepscw
                </div>
              </div>
            )}

            {layout === 'single-counter' && (
              <div className="w-full max-w-sm rounded-2xl bg-[#FFFDF8] text-[#2B1E16] border-2 border-[#9A4A12] p-6 text-center space-y-3 shadow-xl">
                <img
                  src="/shepscw-logo.png"
                  alt="Shep's Custom Woodworks"
                  className="w-12 h-12 object-contain mx-auto"
                />
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#9A4A12]">
                  Shep&apos;s Custom Woodworks &bull; Brownfield, ME
                </div>
                <div className="text-lg font-extrabold font-serif">{activeSingle.headline}</div>
                <p className="text-xs text-[#5E4838]">{activeSingle.subtitle}</p>
                <div
                  className="w-44 h-44 mx-auto bg-white p-2 rounded-xl border border-[#DFCEB8] [&>svg]:w-full [&>svg]:h-full"
                  dangerouslySetInnerHTML={{ __html: svgs[singleTarget] || '' }}
                />
                <div className="inline-block px-3.5 py-1 rounded-full bg-[#9A4A12] text-white text-xs font-bold">
                  {activeSingle.shortUrl}
                </div>
              </div>
            )}

            {layout === 'care-cards' && (
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-[#FFFDF8] text-[#2B1E16] border-2 border-dashed border-[#C7B299] p-4 space-y-2.5 shadow-md"
                  >
                    <div className="flex items-center gap-2 border-b border-[#E5D8C5] pb-2">
                      <img src="/shepscw-logo.png" alt="Logo" className="w-8 h-8 object-contain shrink-0" />
                      <div>
                        <div className="text-xs font-extrabold">Thank You for Supporting Local Woodwork!</div>
                        <div className="text-[10px] font-bold text-[#9A4A12]">
                          Shep&apos;s Custom Woodworks &bull; Brownfield, ME
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] text-[#4A3628] bg-[#FAF4EA] border border-[#EFE6D6] rounded-lg p-2">
                      <strong>Quick Wood Care:</strong> Wipe clean with a damp cloth &amp; dry right away (never soak or
                      dishwasher). Refresh cutting boards or wood pieces occasionally with a food-safe 50/50 mix of tung
                      oil and citrus solvent.
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-16 h-16 shrink-0 bg-white p-1 rounded border border-[#DFCEB8] [&>svg]:w-full [&>svg]:h-full"
                        dangerouslySetInnerHTML={{ __html: svgs.reviews || '' }}
                      />
                      <div className="text-[10px] text-[#5E4838] leading-snug">
                        <div className="font-bold text-[#2B1E16] text-[11px]">Love your piece?</div>
                        Scan to leave a quick review &amp; photo!
                        <div className="font-bold text-[#9A4A12] mt-0.5">shepscw.web.app/#reviews</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-900/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!svgs.storefront}
              onClick={() => svgs.storefront && downloadTextSvg('shepscw-storefront-qr.svg', svgs.storefront)}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              title="Download crisp SVG to engrave a wooden QR sign on your laser"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              Laser QR SVG (Storefront)
            </button>
            <button
              type="button"
              disabled={!svgs.reviews}
              onClick={() => svgs.reviews && downloadTextSvg('shepscw-reviews-qr.svg', svgs.reviews)}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              title="Download crisp SVG for the Leave a Review page"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              Laser QR SVG (Reviews)
            </button>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}
