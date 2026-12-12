export interface StylePreset {
  id: string;
  label: string;
  description: string;
  promptSuffix: string;
}

export const LASER_STYLE_PRESETS: StylePreset[] = [
  {
    id: 'woodcut',
    label: 'Woodcut / Engraving',
    description: 'Bold linocut lines, high contrast, great for signs & plaques',
    promptSuffix:
      'Pure black and white woodcut linocut engraving illustration on a solid pure white background. Bold clean black shapes and crisp thick lines, NO gray shading, NO gradients, NO photorealism, NO background clutter, laser-engraving ready vector style.',
  },
  {
    id: 'silhouette',
    label: 'Bold Silhouette',
    description: 'Solid crisp black shapes, ideal for cutouts & ornaments',
    promptSuffix:
      'Minimalist solid pure black vector silhouette icon on a solid pure white background. Clean smooth outer contours, bold recognizable shape, NO gray tones, NO fine tiny details, centered with generous white margin, laser-cutting ready.',
  },
  {
    id: 'lineart',
    label: 'Clean Line Art',
    description: 'Uniform bold black outlines, easy to engrave or hand-rout',
    promptSuffix:
      'Clean bold black-and-white vector line art drawing on a solid pure white background. Uniform medium-thick black ink lines, open white areas, NO grayscale, NO stippling, NO shadows, centered composition suitable for laser engraving.',
  },
  {
    id: 'cabin-sign',
    label: 'Rustic Cabin Sign',
    description: 'Horizontal plaque composition with sturdy bold lettering',
    promptSuffix:
      'Horizontal rustic cabin sign design in pure black ink on a solid pure white background. Bold sturdy serif block lettering, clean simplified nature silhouettes, NO wood texture, NO mockup, NO gray shading, strictly pure black and pure white for laser engraving and routing.',
  },
];

export function describeTargetSize(widthIn: number, heightIn: number): {
  orientation: string;
  ratioLabel: string;
  promptClause: string;
} {
  const w = Math.max(0.5, Number(widthIn) || 12);
  const h = Math.max(0.5, Number(heightIn) || 6);
  const ratio = w / h;
  let orientation = 'square';
  let ratioLabel = '1:1';
  if (ratio > 1.15) {
    orientation = ratio >= 1.8 ? 'wide horizontal' : 'horizontal landscape';
    ratioLabel = `${ratio.toFixed(1).replace(/\.0$/, '')}:1`;
  } else if (ratio < 0.87) {
    orientation = ratio <= 0.55 ? 'tall vertical' : 'vertical portrait';
    ratioLabel = `1:${(1 / ratio).toFixed(1).replace(/\.0$/, '')}`;
  }
  const wStr = Number(w.toFixed(2));
  const hStr = Number(h.toFixed(2));
  const promptClause = `Target physical size: ${wStr} inches wide by ${hStr} inches tall (${orientation}, ${ratioLabel} aspect ratio). Compose the artwork cleanly inside a ${orientation} ${ratioLabel} proportion with generous solid white margin on all sides so nothing is cropped.`;
  return { orientation, ratioLabel, promptClause };
}

export function buildLaserPrompt(
  userPrompt: string,
  presetId: string,
  widthIn?: number,
  heightIn?: number
): string {
  const preset = LASER_STYLE_PRESETS.find((p) => p.id === presetId) ?? LASER_STYLE_PRESETS[0];
  const clean = userPrompt.trim();
  const sizePart =
    widthIn && heightIn ? ` ${describeTargetSize(widthIn, heightIn).promptClause}` : '';
  if (!clean) return `${preset.promptSuffix}${sizePart}`;
  return `${clean}. ${preset.promptSuffix}${sizePart}`;
}

/**
 * Optional direct Gemini API image generation (uses user's own API key stored locally in browser).
 */
export async function generateWithGeminiApi(
  apiKey: string,
  prompt: string,
  presetId: string,
  widthIn?: number,
  heightIn?: number
): Promise<string> {
  const fullPrompt = buildLaserPrompt(prompt, presetId, widthIn, heightIn);
  const model = 'gemini-2.5-flash-image';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: fullPrompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 240)}`);
  }

  const json = await res.json();
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part?.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      return `data:${mime};base64,${part.inlineData.data}`;
    }
  }

  throw new Error('Gemini API returned no image data. Check that your API key has billing/credits enabled.');
}

/**
 * Convert an uploaded photo into crisp black-and-white ink line art on a pure white background
 * using Gemini image-to-image (preserves facial likeness + fine details like hats, watches, belts, hair).
 */
export async function convertPhotoToLineArtWithGemini(
  apiKey: string,
  imageDataUrl: string,
  detailNote = 'faces, expressions, hair, hats, sunglasses, watches, belts, jewelry, shoes, and clothing folds'
): Promise<string> {
  // Normalize input photo to a clean JPEG <= 1536px so Gemini processes it quickly and reliably
  const base64Jpeg = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 1536;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 800) * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const out = c.toDataURL('image/jpeg', 0.92);
      resolve(out.replace(/^data:image\/[^;]+;base64,/, ''));
    };
    img.onerror = () => reject(new Error('Could not read uploaded photo for AI Line Art.'));
    img.src = imageDataUrl;
  });

  const prompt =
    `Create clean, crisp pure black-and-white ink line art outlines of the subject silhouette from this photo on a solid pure white background. ` +
    `Preserve exact facial likeness, poses, and proportions, and add crisp clean line detail for ${detailNote}. ` +
    `Use ONLY pure black (#000000) ink lines on a completely pure white (#FFFFFF) background. ` +
    `Remove the entire photo background. NO gray shading, NO halftone dots, NO watercolor, NO drop shadows, laser-engraving ready.`;

  const model = 'gemini-2.5-flash-image';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: base64Jpeg } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 240)}`);
  }

  const json = await res.json();
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    if (part?.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      return `data:${mime};base64,${part.inlineData.data}`;
    }
  }

  throw new Error('Gemini API returned no line-art image. Check that your API key is valid.');
}
