import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload,
  Download,
  Wand2,
  Eraser,
  Paintbrush,
  Move,
  RotateCcw,
  Image as ImageIcon,
  Sun,
  Layers,
  Sparkles,
  Loader2,
  Undo2,
  Type,
  Trash2,
} from 'lucide-react';
import SliderNumber from '../components/SliderNumber';

type StagerTool = 'move' | 'wand' | 'erase' | 'restore';
type AspectPreset = '1:1' | '4:5' | '4:3' | '16:9';

interface StagerTextOverlay {
  id: string;
  text: string;
  xPct: number;
  yPct: number;
  sizePx: number;
  color: 'white' | 'amber' | 'cream' | 'dark';
  style: 'plain' | 'pill';
  font: 'sans' | 'serif';
}

interface BackdropOption {
  id: string;
  label: string;
  render: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

const BACKDROPS: BackdropOption[] = [
  {
    id: 'farmhouse-wood',
    label: 'Warm Wood',
    render: (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#c89b6e');
      grad.addColorStop(0.5, '#b68556');
      grad.addColorStop(1, '#9b6b3e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Subtle horizontal plank seams & warm wood grain
      ctx.strokeStyle = 'rgba(65, 36, 12, 0.22)';
      ctx.lineWidth = Math.max(2, h * 0.0025);
      for (let i = 1; i < 6; i++) {
        const y = (h / 6) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 235, 205, 0.08)';
      ctx.lineWidth = 1.5;
      for (let y = 12; y < h; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.33, y + 6, w * 0.66, y - 6, w, y + 2);
        ctx.stroke();
      }
    },
  },
  {
    id: 'dark-slate',
    label: 'Dark Slate',
    render: (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.4, w * 0.08, w * 0.5, h * 0.5, w * 0.75);
      grad.addColorStop(0, '#3f444c');
      grad.addColorStop(0.6, '#272b30');
      grad.addColorStop(1, '#181a1e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'cream-linen',
    label: 'Cream Linen',
    render: (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.05, w * 0.5, h * 0.5, w * 0.8);
      grad.addColorStop(0, '#faf6ef');
      grad.addColorStop(0.65, '#ede4d5');
      grad.addColorStop(1, '#dfd2bd');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'studio-white',
    label: 'Studio White',
    render: (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.05, w * 0.5, h * 0.5, w * 0.85);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.75, '#f4f4f5');
      grad.addColorStop(1, '#e4e4e7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'evergreen',
    label: 'Holiday Pine',
    render: (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.08, w * 0.5, h * 0.5, w * 0.75);
      grad.addColorStop(0, '#264636');
      grad.addColorStop(0.65, '#193125');
      grad.addColorStop(1, '#0f1f17');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: 'warm-wall',
    label: 'Gallery Wall',
    render: (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#e5e0d8');
      grad.addColorStop(0.72, '#d5cec3');
      grad.addColorStop(0.725, '#8c6239');
      grad.addColorStop(1, '#6c4928');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
];

const ASPECT_DIMS: Record<AspectPreset, { w: number; h: number; label: string }> = {
  '1:1': { w: 1200, h: 1200, label: '1:1 Square (Etsy / IG)' },
  '4:5': { w: 1200, h: 1500, label: '4:5 Portrait (IG)' },
  '4:3': { w: 1400, h: 1050, label: '4:3 Landscape (FB)' },
  '16:9': { w: 1600, h: 900, label: '16:9 Wide Banner' },
};

export default function PhotoStager() {
  const [productImg, setProductImg] = useState<HTMLImageElement | null>(null);
  const [productName, setProductName] = useState<string>('product-photo');
  const [customBgImg, setCustomBgImg] = useState<HTMLImageElement | null>(null);
  const [backdropId, setBackdropId] = useState<string>('cream-linen');
  const [aspect, setAspect] = useState<AspectPreset>('1:1');

  // Interactive cutout mask (Uint8Array: 255 = visible, 0 = removed) + Undo/Redo history
  const maskRef = useRef<Uint8Array | null>(null);
  const maskHistoryRef = useRef<Uint8Array[]>([]);
  const maskRedoRef = useRef<Uint8Array[]>([]);
  const [canUndoMask, setCanUndoMask] = useState<boolean>(false);
  const prodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prodDimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const [maskVersion, setMaskVersion] = useState<number>(0);

  const pushMaskHistory = useCallback(() => {
    const cur = maskRef.current;
    if (!cur) return;
    maskHistoryRef.current = [...maskHistoryRef.current.slice(-19), new Uint8Array(cur)];
    maskRedoRef.current = [];
    setCanUndoMask(true);
  }, []);

  const handleUndoMask = useCallback(() => {
    const hist = maskHistoryRef.current;
    const cur = maskRef.current;
    if (!cur || hist.length === 0) return;
    const prev = hist[hist.length - 1];
    maskHistoryRef.current = hist.slice(0, -1);
    maskRedoRef.current = [new Uint8Array(cur), ...maskRedoRef.current.slice(0, 19)];
    maskRef.current = prev;
    setCanUndoMask(maskHistoryRef.current.length > 0);
    setMaskVersion((v) => v + 1);
  }, []);

  const handleRedoMask = useCallback(() => {
    const redo = maskRedoRef.current;
    const cur = maskRef.current;
    if (!cur || redo.length === 0) return;
    const next = redo[0];
    maskRedoRef.current = redo.slice(1);
    maskHistoryRef.current = [...maskHistoryRef.current.slice(-19), new Uint8Array(cur)];
    maskRef.current = next;
    setCanUndoMask(true);
    setMaskVersion((v) => v + 1);
  }, []);

  // Tools & staging controls
  const [tool, setTool] = useState<StagerTool>('move');
  const [wandTolerance, setWandTolerance] = useState<number>(36);
  const [brushSize, setBrushSize] = useState<number>(28);
  const [isAiCutting, setIsAiCutting] = useState<boolean>(false);
  const [aiCutStatus, setAiCutStatus] = useState<string | null>(null);
  const [scalePct, setScalePct] = useState<number>(72);
  const [posX, setPosX] = useState<number>(50);
  const [posY, setPosY] = useState<number>(50);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [perspV, setPerspV] = useState<number>(0); // Vertical keystone (-35..35) straightens downward-angled photos
  const [perspH, setPerspH] = useState<number>(0); // Horizontal keystone (-35..35) adjusts left/right angle

  // Natural grounding (shadow + lighting match + watermark)
  const [shadowOpacity, setShadowOpacity] = useState<number>(38);
  const [shadowBlur, setShadowBlur] = useState<number>(28);
  const [shadowOffsetY, setShadowOffsetY] = useState<number>(18);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(102);
  const [warmth, setWarmth] = useState<number>(0);
  const [watermarkText, setWatermarkText] = useState<string>("Shep's Custom Woodworks");
  const [watermarkMode, setWatermarkMode] = useState<'logo' | 'text' | 'none'>('logo');
  const [logoWatermarkImg, setLogoWatermarkImg] = useState<HTMLImageElement | null>(null);

  // Promotional Text & Price Badge overlays
  const [textOverlays, setTextOverlays] = useState<StagerTextOverlay[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);

  const selectedText = textOverlays.find((t) => t.id === selectedTextId) ?? null;

  const addStagerText = (presetText = 'Custom Hand-Carved Sign', style: 'plain' | 'pill' = 'plain', yPct = 12) => {
    const id = `stxt-${Date.now()}`;
    const item: StagerTextOverlay = {
      id,
      text: presetText,
      xPct: 50,
      yPct,
      sizePx: style === 'pill' ? 46 : 56,
      color: style === 'pill' ? 'amber' : 'white',
      style,
      font: style === 'pill' ? 'sans' : 'serif',
    };
    setTextOverlays((prev) => [...prev, item]);
    setSelectedTextId(id);
    setTool('move');
  };

  const updateSelectedText = (patch: Partial<StagerTextOverlay>) => {
    if (!selectedTextId) return;
    setTextOverlays((prev) => prev.map((t) => (t.id === selectedTextId ? { ...t, ...patch } : t)));
  };

  const deleteStagerText = (id: string) => {
    setTextOverlays((prev) => prev.filter((t) => t.id !== id));
    if (selectedTextId === id) setSelectedTextId(null);
  };

  // Preload Shep's Custom Woodworks logo for crisp corner watermarking in Photo Stager
  useEffect(() => {
    const img = new Image();
    img.onload = () => setLogoWatermarkImg(img);
    img.src = '/shepscw-logo.png';
  }, []);

  const stageCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const isPointerDownRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const loadProductFromUrl = useCallback((dataUrl: string, name: string) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1100;
      const s = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const w = Math.max(16, Math.round((img.naturalWidth || img.width) * s));
      const h = Math.max(16, Math.round((img.naturalHeight || img.height) * s));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, w, h);

      // Initialize mask from existing alpha channel
      const data = ctx.getImageData(0, 0, w, h).data;
      const mask = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        mask[i] = data[i * 4 + 3];
      }
      prodCanvasRef.current = c;
      prodDimsRef.current = { w, h };
      maskRef.current = mask;
      maskHistoryRef.current = [];
      maskRedoRef.current = [];
      setCanUndoMask(false);
      setProductImg(img);
      setProductName(name);
      setPosX(50);
      setPosY(50);
      setRotationDeg(0);
      setPerspV(0);
      setPerspH(0);
      setScalePct(74);
      setMaskVersion((v) => v + 1);
    };
    img.src = dataUrl;
  }, []);

  // Global Ctrl+V paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              loadProductFromUrl(reader.result, `staged-${Date.now().toString().slice(-4)}`);
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadProductFromUrl]);

  // Global Ctrl+Z / Ctrl+Y keyboard undo/redo for cutout mask edits
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTextInput =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' &&
          !['range', 'checkbox', 'radio', 'button', 'color'].includes((target as HTMLInputElement).type));
      if (isTextInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoMask();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        handleRedoMask();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndoMask, handleRedoMask]);

  // Flood-fill background removal starting at (startX, startY) in product pixel space
  const floodRemoveAt = useCallback(
    (startX: number, startY: number, tolerance: number) => {
      const c = prodCanvasRef.current;
      const mask = maskRef.current;
      if (!c || !mask) return;
      const { w, h } = prodDimsRef.current;
      const sx = Math.max(0, Math.min(w - 1, Math.round(startX)));
      const sy = Math.max(0, Math.min(h - 1, Math.round(startY)));

      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      const data = ctx.getImageData(0, 0, w, h).data;
      const seedIdx = sy * w + sx;
      const sr = data[seedIdx * 4];
      const sg = data[seedIdx * 4 + 1];
      const sb = data[seedIdx * 4 + 2];
      const tolSq = (tolerance * 1.75) * (tolerance * 1.75);

      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;
      queue[tail++] = seedIdx;
      visited[seedIdx] = 1;

      while (head < tail) {
        const curr = queue[head++];
        mask[curr] = 0;
        const cx = curr % w;
        const cy = (curr - cx) / w;

        const tryPush = (nx: number, ny: number) => {
          const n = ny * w + nx;
          if (visited[n] || mask[n] === 0) return;
          const dr = data[n * 4] - sr;
          const dg = data[n * 4 + 1] - sg;
          const db = data[n * 4 + 2] - sb;
          if (dr * dr + dg * dg + db * db <= tolSq) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        };

        if (cx > 0) tryPush(cx - 1, cy);
        if (cx < w - 1) tryPush(cx + 1, cy);
        if (cy > 0) tryPush(cx, cy - 1);
        if (cy < h - 1) tryPush(cx, cy + 1);
      }

      setMaskVersion((v) => v + 1);
    },
    []
  );

  // Smart In-Browser AI Subject Segmentation (@imgly/background-removal):
  // Recognizes furniture/woodworking against busy shop backgrounds, while extracting ONLY the alpha mask
  // so 100% of your original product RGB pixels stay completely untouched!
  const handleSmartAiCutout = async () => {
    const c = prodCanvasRef.current;
    if (!c) return;
    setIsAiCutting(true);
    setAiCutStatus('Loading AI cutout engine (first time takes ~15s, then cached)...');
    try {
      const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not read product canvas.');

      const { removeBackground } = await import('@imgly/background-removal');
      const resultBlob = await removeBackground(blob, {
        progress: (key, current, total) => {
          if (total > 0) {
            const pct = Math.min(100, Math.round((current / total) * 100));
            const label = key.includes('fetch') ? 'Downloading cutout model' : 'Detecting product edges';
            setAiCutStatus(`${label}... ${pct}%`);
          }
        },
      });

      const resultUrl = URL.createObjectURL(resultBlob);
      await new Promise<void>((resolve, reject) => {
        const resImg = new Image();
        resImg.onload = () => {
          const { w, h } = prodDimsRef.current;
          const tmp = document.createElement('canvas');
          tmp.width = w;
          tmp.height = h;
          const tCtx = tmp.getContext('2d', { willReadFrequently: true })!;
          tCtx.drawImage(resImg, 0, 0, w, h);
          const alphaData = tCtx.getImageData(0, 0, w, h).data;
          const newMask = new Uint8Array(w * h);
          for (let i = 0; i < w * h; i++) {
            newMask[i] = alphaData[i * 4 + 3];
          }
          pushMaskHistory();
          maskRef.current = newMask;
          setMaskVersion((v) => v + 1);
          URL.revokeObjectURL(resultUrl);
          resolve();
        };
        resImg.onerror = () => {
          URL.revokeObjectURL(resultUrl);
          reject(new Error('Failed to apply AI cutout mask.'));
        };
        resImg.src = resultUrl;
      });
      setAiCutStatus('Cutout complete! Use Erase / Restore brush for any fine touch-ups.');
    } catch (err) {
      setAiCutStatus(err instanceof Error ? `Error: ${err.message}` : 'Cutout failed.');
    } finally {
      setIsAiCutting(false);
    }
  };

  // Auto-remove background from all 4 outer corners (fast for plain solid walls/sheets)
  const handleAutoRemoveBg = () => {
    const { w, h } = prodDimsRef.current;
    if (!w || !h) return;
    pushMaskHistory();
    floodRemoveAt(2, 2, wandTolerance);
    floodRemoveAt(w - 3, 2, wandTolerance);
    floodRemoveAt(2, h - 3, wandTolerance);
    floodRemoveAt(w - 3, h - 3, wandTolerance);
  };

  const handleResetCutout = () => {
    const c = prodCanvasRef.current;
    if (!c) return;
    pushMaskHistory();
    const { w, h } = prodDimsRef.current;
    const data = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = data[i * 4 + 3];
    maskRef.current = mask;
    setMaskVersion((v) => v + 1);
  };

  // Compute product placement rectangle in stage coordinates
  const getProductStageRect = useCallback(() => {
    const dim = ASPECT_DIMS[aspect];
    const { w: pw, h: ph } = prodDimsRef.current;
    if (!pw || !ph) return null;
    const baseFit = Math.min(dim.w / pw, dim.h / ph) * (scalePct / 100);
    const drawW = pw * baseFit;
    const drawH = ph * baseFit;
    const cx = (posX / 100) * dim.w;
    const cy = (posY / 100) * dim.h;
    return { cx, cy, drawW, drawH, stageW: dim.w, stageH: dim.h };
  }, [aspect, scalePct, posX, posY]);

  // Render full staged composition onto stageCanvasRef
  useEffect(() => {
    const canvas = stageCanvasRef.current;
    if (!canvas) return;
    const dim = ASPECT_DIMS[aspect];
    canvas.width = dim.w;
    canvas.height = dim.h;
    const ctx = canvas.getContext('2d')!;

    // 1. Draw backdrop
    if (backdropId === 'custom' && customBgImg) {
      const imgAspect = (customBgImg.naturalWidth || 1) / (customBgImg.naturalHeight || 1);
      const stageAspect = dim.w / dim.h;
      let sw = dim.w,
        sh = dim.h,
        sx = 0,
        sy = 0;
      if (imgAspect > stageAspect) {
        sw = dim.h * imgAspect;
        sx = (dim.w - sw) / 2;
      } else {
        sh = dim.w / imgAspect;
        sy = (dim.h - sh) / 2;
      }
      ctx.drawImage(customBgImg, sx, sy, sw, sh);
    } else {
      const bg = BACKDROPS.find((b) => b.id === backdropId) ?? BACKDROPS[0];
      bg.render(ctx, dim.w, dim.h);
    }

    // 2. Draw masked product with natural drop shadow & subtle lighting match (ZERO pixel warping!)
    const prodCanvas = prodCanvasRef.current;
    const mask = maskRef.current;
    const rect = getProductStageRect();
    if (prodCanvas && mask && rect) {
      const { w: pw, h: ph } = prodDimsRef.current;
      const maskedCanvas = document.createElement('canvas');
      maskedCanvas.width = pw;
      maskedCanvas.height = ph;
      const mCtx = maskedCanvas.getContext('2d')!;
      mCtx.drawImage(prodCanvas, 0, 0);
      const mImg = mCtx.getImageData(0, 0, pw, ph);
      for (let i = 0; i < pw * ph; i++) {
        mImg.data[i * 4 + 3] = mask[i];
      }
      mCtx.putImageData(mImg, 0, 0);

      ctx.save();
      ctx.translate(rect.cx, rect.cy);
      ctx.rotate((rotationDeg * Math.PI) / 180);

      // Realistic soft drop shadow
      if (shadowOpacity > 0) {
        ctx.shadowColor = `rgba(0, 0, 0, ${(shadowOpacity / 100).toFixed(2)})`;
        ctx.shadowBlur = shadowBlur;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = shadowOffsetY;
      }

      // Subtle lighting/warmth match without distorting any product details
      const sepia = warmth > 0 ? warmth * 0.45 : 0;
      const hue = warmth < 0 ? warmth * 0.25 : 0;
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) sepia(${sepia}%) hue-rotate(${hue}deg)`;

      // Apply optional keystone perspective correction (straightens downward-angled shop photos!)
      if (perspV !== 0 || perspH !== 0) {
        // Render warped image onto an offscreen canvas first so drop-shadow applies cleanly to the whole piece
        const padW = Math.round(rect.drawW * 1.45);
        const padH = Math.round(rect.drawH * 1.45);
        const warpCanvas = document.createElement('canvas');
        warpCanvas.width = Math.max(4, padW);
        warpCanvas.height = Math.max(4, padH);
        const wCtx = warpCanvas.getContext('2d')!;
        wCtx.imageSmoothingEnabled = true;
        wCtx.imageSmoothingQuality = 'high';

        // Step 1: Vertical keystone (taper top vs bottom width — straightens leaning furniture legs)
        const vCanvas = document.createElement('canvas');
        vCanvas.width = Math.max(4, padW);
        vCanvas.height = Math.max(4, Math.round(rect.drawH));
        const vCtx = vCanvas.getContext('2d')!;
        vCtx.imageSmoothingEnabled = true;
        vCtx.imageSmoothingQuality = 'high';

        const vFactor = perspV / 100; // -0.35..0.35
        const vSlices = Math.min(240, Math.max(40, Math.round(rect.drawH / 2)));
        for (let i = 0; i < vSlices; i++) {
          const t = i / vSlices; // 0 = top, 1 = bottom
          const scaleW = 1 + vFactor * (t - 0.5) * 1.4;
          const sy = t * ph;
          const sh = ph / vSlices + 0.5;
          const dy = t * rect.drawH;
          const dh = rect.drawH / vSlices + 0.8;
          const dw = rect.drawW * scaleW;
          const dx = (padW - dw) * 0.5;
          vCtx.drawImage(maskedCanvas, 0, sy, pw, sh, dx, dy, dw, dh);
        }

        // Step 2: Horizontal keystone (taper left vs right height)
        const hFactor = perspH / 100;
        const hSlices = Math.min(240, Math.max(40, Math.round(padW / 2)));
        for (let i = 0; i < hSlices; i++) {
          const t = i / hSlices; // 0 = left, 1 = right
          const scaleH = 1 + hFactor * (t - 0.5) * 1.4;
          const sx = t * padW;
          const sw = padW / hSlices + 0.5;
          const dx = t * padW;
          const dw = padW / hSlices + 0.8;
          const dh = rect.drawH * scaleH;
          const dy = (padH - dh) * 0.5;
          wCtx.drawImage(vCanvas, sx, 0, sw, vCanvas.height, dx, dy, dw, dh);
        }

        ctx.drawImage(warpCanvas, -padW / 2, -padH / 2, padW, padH);
      } else {
        ctx.drawImage(maskedCanvas, -rect.drawW / 2, -rect.drawH / 2, rect.drawW, rect.drawH);
      }
      ctx.restore();
    }

    // 3. Optional Shep's Custom Woodworks Logo or Text Watermark
    if (watermarkMode === 'logo' && logoWatermarkImg) {
      ctx.save();
      const logoW = Math.round(dim.w * 0.16);
      const logoAspect = (logoWatermarkImg.naturalWidth || 1) / (logoWatermarkImg.naturalHeight || 1);
      const logoH = Math.round(logoW / logoAspect);
      const lx = dim.w - logoW - 24;
      const ly = dim.h - logoH - 24;
      // Subtle translucent white pill behind logo so black sawblade & text read cleanly on any backdrop
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.beginPath();
      ctx.roundRect(lx - 8, ly - 8, logoW + 16, logoH + 16, 14);
      ctx.fill();
      ctx.drawImage(logoWatermarkImg, lx, ly, logoW, logoH);
      ctx.restore();
    } else if (watermarkMode === 'text' && watermarkText.trim()) {
      ctx.save();
      const fontSize = Math.round(dim.w * 0.024);
      ctx.font = `600 ${fontSize}px Georgia, serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillText(watermarkText.trim(), dim.w - 28 + 1.5, dim.h - 24 + 1.5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.fillText(watermarkText.trim(), dim.w - 28, dim.h - 24);
      ctx.restore();
    }

    // 4. Promotional Text & Price Badge Overlays
    for (const tItem of textOverlays) {
      const lines = (tItem.text || '').split(/\r?\n/).filter((l) => l.length > 0);
      if (lines.length === 0) continue;
      ctx.save();
      const fontFamily =
        tItem.font === 'serif'
          ? 'Georgia, "Times New Roman", serif'
          : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const fontWeight = tItem.style === 'pill' ? '800' : '700';
      ctx.font = `${fontWeight} ${tItem.sizePx}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const cx = (tItem.xPct / 100) * dim.w;
      const cy = (tItem.yPct / 100) * dim.h;
      const lineH = tItem.sizePx * 1.2;
      const totalH = lineH * lines.length;
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));

      const colorHex =
        tItem.color === 'amber'
          ? '#fbbf24'
          : tItem.color === 'cream'
          ? '#fef3c7'
          : tItem.color === 'dark'
          ? '#18181b'
          : '#ffffff';

      if (tItem.style === 'pill') {
        const padX = Math.round(tItem.sizePx * 0.55);
        const padY = Math.round(tItem.sizePx * 0.32);
        const pillW = maxLineW + padX * 2;
        const pillH = totalH + padY * 2;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = tItem.color === 'dark' ? 'rgba(255, 255, 255, 0.92)' : 'rgba(18, 18, 22, 0.86)';
        ctx.beginPath();
        ctx.roundRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH, Math.min(28, pillH / 2));
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = tItem.color === 'amber' ? 'rgba(251, 191, 36, 0.7)' : 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.shadowColor = tItem.color === 'dark' ? 'rgba(255,255,255,0.65)' : 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
      }

      ctx.fillStyle = colorHex;
      const startY = cy - ((lines.length - 1) * lineH) / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, cx, startY + idx * lineH);
      });
      ctx.restore();
    }
  }, [
    productImg,
    maskVersion,
    backdropId,
    customBgImg,
    aspect,
    scalePct,
    posX,
    posY,
    rotationDeg,
    perspV,
    perspH,
    shadowOpacity,
    shadowBlur,
    shadowOffsetY,
    brightness,
    contrast,
    warmth,
    watermarkText,
    watermarkMode,
    logoWatermarkImg,
    textOverlays,
    getProductStageRect,
  ]);

  // Convert pointer event on stage canvas to product pixel coordinates
  const pointerToProductPx = (clientX: number, clientY: number): { px: number; py: number } | null => {
    const canvas = stageCanvasRef.current;
    const rect = getProductStageRect();
    if (!canvas || !rect) return null;
    const bounds = canvas.getBoundingClientRect();
    const sx = ((clientX - bounds.left) / bounds.width) * rect.stageW;
    const sy = ((clientY - bounds.top) / bounds.height) * rect.stageH;

    // Inverse rotate around (rect.cx, rect.cy)
    const dx = sx - rect.cx;
    const dy = sy - rect.cy;
    const rad = (-rotationDeg * Math.PI) / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);

    const { w: pw, h: ph } = prodDimsRef.current;
    const px = ((rx + rect.drawW / 2) / rect.drawW) * pw;
    const py = ((ry + rect.drawH / 2) / rect.drawH) * ph;
    if (px < 0 || px >= pw || py < 0 || py >= ph) return null;
    return { px, py };
  };

  const paintBrushAt = (px: number, py: number, erase: boolean) => {
    const mask = maskRef.current;
    if (!mask) return;
    const { w, h } = prodDimsRef.current;
    const r = brushSize;
    const rSq = r * r;
    const x0 = Math.max(0, Math.floor(px - r));
    const x1 = Math.min(w - 1, Math.ceil(px + r));
    const y0 = Math.max(0, Math.floor(py - r));
    const y1 = Math.min(h - 1, Math.ceil(py + r));
    const targetVal = erase ? 0 : 255;

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - px;
        const dy = y - py;
        if (dx * dx + dy * dy <= rSq) {
          mask[y * w + x] = targetVal;
        }
      }
    }
    setMaskVersion((v) => v + 1);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!productImg) return;
    isPointerDownRef.current = true;
    if (tool === 'move') {
      if (selectedText) {
        dragStartRef.current = { x: e.clientX, y: e.clientY, origX: selectedText.xPct, origY: selectedText.yPct };
      } else {
        dragStartRef.current = { x: e.clientX, y: e.clientY, origX: posX, origY: posY };
      }
    } else if (tool === 'wand') {
      const pt = pointerToProductPx(e.clientX, e.clientY);
      if (pt) {
        pushMaskHistory();
        floodRemoveAt(pt.px, pt.py, wandTolerance);
      }
    } else {
      const pt = pointerToProductPx(e.clientX, e.clientY);
      if (pt) {
        pushMaskHistory();
        paintBrushAt(pt.px, pt.py, tool === 'erase');
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isPointerDownRef.current) return;
    if (tool === 'move' && dragStartRef.current && stageCanvasRef.current) {
      const bounds = stageCanvasRef.current.getBoundingClientRect();
      const dx = ((e.clientX - dragStartRef.current.x) / bounds.width) * 100;
      const dy = ((e.clientY - dragStartRef.current.y) / bounds.height) * 100;
      const nextX = Number(Math.max(5, Math.min(95, dragStartRef.current.origX + dx)).toFixed(1));
      const nextY = Number(Math.max(5, Math.min(95, dragStartRef.current.origY + dy)).toFixed(1));
      if (selectedTextId) {
        updateSelectedText({ xPct: nextX, yPct: nextY });
      } else {
        setPosX(nextX);
        setPosY(nextY);
      }
    } else if (tool === 'erase' || tool === 'restore') {
      const pt = pointerToProductPx(e.clientX, e.clientY);
      if (pt) paintBrushAt(pt.px, pt.py, tool === 'erase');
    }
  };

  const handlePointerUp = () => {
    isPointerDownRef.current = false;
    dragStartRef.current = null;
  };

  const handleDownloadPng = () => {
    const canvas = stageCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${productName}-staged-${aspect.replace(':', 'x')}.png`;
    a.click();
  };

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 bg-zinc-950 text-zinc-100">
      {/* LEFT PANEL: Upload, Cutout Tools & Backdrops */}
      <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-zinc-800 bg-zinc-900/50 p-4 space-y-5 overflow-y-auto">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-amber-400" />
            Product Photo Stager
          </h2>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Stage real woodworking photos onto clean backdrops with <strong>zero AI distortion</strong>.
          </p>
        </div>

        {/* Upload Product Photo */}
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-zinc-700 hover:border-amber-500/70 rounded-xl p-4 text-center cursor-pointer bg-zinc-900/70 transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  loadProductFromUrl(reader.result, f.name.replace(/\.[^.]+$/, ''));
                }
              };
              reader.readAsDataURL(f);
              e.target.value = '';
            }}
          />
          <Upload className="w-6 h-6 text-amber-400 mx-auto mb-1.5" />
          <p className="text-xs font-semibold text-zinc-200">Upload Product Photo</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">or press Ctrl+V to paste</p>
        </div>

        {/* Non-Destructive Cutout Tools */}
        <div className="space-y-2.5 p-3 rounded-xl bg-zinc-900 border border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-zinc-200">1. Background Cutout</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canUndoMask}
                onClick={handleUndoMask}
                className="text-[11px] text-zinc-300 hover:text-amber-300 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
                title="Undo cutout step (Ctrl+Z)"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
              <button
              type="button"
              onClick={handleResetCutout}
              disabled={!productImg}
              className="text-[11px] text-zinc-400 hover:text-white disabled:opacity-30 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
            </div>
          </div>

          <button
            type="button"
            disabled={!productImg || isAiCutting}
            onClick={() => void handleSmartAiCutout()}
            className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-amber-500/20"
          >
            {isAiCutting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isAiCutting ? 'Removing Background...' : 'Smart AI Cutout (Busy Shop Bg)'}
          </button>

          {aiCutStatus && (
            <p className="text-[10px] text-amber-300/90 leading-snug bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1.5">
              {aiCutStatus}
            </p>
          )}

          <button
            type="button"
            disabled={!productImg || isAiCutting}
            onClick={handleAutoRemoveBg}
            className="w-full py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 border border-zinc-700 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Wand2 className="w-3 h-3" />
            Fast Corner Cut (Plain Wall Only)
          </button>

          <div className="grid grid-cols-4 gap-1 text-[10px]">
            {(
              [
                ['move', 'Move', Move],
                ['wand', 'Click Cut', Wand2],
                ['erase', 'Erase', Eraser],
                ['restore', 'Restore', Paintbrush],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`py-1.5 rounded-md border font-medium flex flex-col items-center gap-0.5 transition-colors ${
                  tool === id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <SliderNumber
            label="Wand Color Tolerance"
            value={wandTolerance}
            min={5}
            max={95}
            step={1}
            onChange={setWandTolerance}
          />
          {(tool === 'erase' || tool === 'restore') && (
            <SliderNumber
              label="Brush Size"
              value={brushSize}
              min={6}
              max={90}
              step={2}
              unit="px"
              onChange={setBrushSize}
            />
          )}
        </div>

        {/* Studio Backdrops */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              2. Studio Backdrop
            </span>
            <button
              type="button"
              onClick={() => bgInputRef.current?.click()}
              className="text-[11px] text-amber-400 hover:text-amber-300 underline"
            >
              + Custom Photo
            </button>
            <input
              ref={bgInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    const img = new Image();
                    img.onload = () => {
                      setCustomBgImg(img);
                      setBackdropId('custom');
                    };
                    img.src = reader.result;
                  }
                };
                reader.readAsDataURL(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {BACKDROPS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBackdropId(b.id)}
                className={`py-2 px-2.5 rounded-lg border text-left font-medium transition-colors ${
                  backdropId === b.id
                    ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* CENTER: Live Staged Photo Canvas */}
      <main className="lg:col-span-6 min-w-0 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs">
            {(Object.keys(ASPECT_DIMS) as AspectPreset[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setAspect(k)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  aspect === k ? 'bg-zinc-800 text-amber-400 shadow' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!productImg}
            onClick={handleDownloadPng}
            className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-amber-500/20"
          >
            <Download className="w-4 h-4" />
            Download Staged PNG
          </button>
        </div>

        <div className="flex-1 rounded-xl border border-zinc-800 bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:16px_16px] flex items-center justify-center p-4 overflow-hidden">
          {!productImg ? (
            <div className="text-center space-y-2 max-w-sm">
              <ImageIcon className="w-10 h-10 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">Upload or Paste a Product Photo</p>
              <p className="text-xs text-zinc-500">
                Shoot your sign, ornament, or furniture piece against a plain wall/table, then click{' '}
                <strong>Auto-Remove Outer Background</strong> (or use <strong>Click Cut</strong> to remove holes inside
                ornaments!).
              </p>
            </div>
          ) : (
            <canvas
              ref={stageCanvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className={`max-w-full max-h-[600px] rounded-lg shadow-2xl border border-zinc-700 select-none touch-none ${
                tool === 'move' ? 'cursor-move' : 'cursor-crosshair'
              }`}
            />
          )}
        </div>
      </main>

      {/* RIGHT PANEL: Shadow, Lighting & Watermark */}
      <aside className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-zinc-800 bg-zinc-900/50 p-4 space-y-5 overflow-y-auto">
        <section className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
            <Move className="w-3.5 h-3.5 text-amber-400" />
            Position &amp; Shadow
          </div>
          <SliderNumber label="Product Scale" value={scalePct} min={20} max={130} step={1} unit="%" onChange={setScalePct} />
          <SliderNumber label="Tilt / Rotate" value={rotationDeg} min={-45} max={45} step={1} unit="°" onChange={setRotationDeg} />
          <SliderNumber label="Vertical Perspective (Straighten)" value={perspV} min={-35} max={35} step={1} onChange={setPerspV} />
          <SliderNumber label="Horizontal Perspective (Angle)" value={perspH} min={-35} max={35} step={1} onChange={setPerspH} />
          <SliderNumber label="Drop Shadow Opacity" value={shadowOpacity} min={0} max={85} step={1} unit="%" onChange={setShadowOpacity} />
          <SliderNumber label="Shadow Softness" value={shadowBlur} min={0} max={70} step={2} unit="px" onChange={setShadowBlur} />
          <SliderNumber label="Shadow Drop Distance" value={shadowOffsetY} min={-20} max={60} step={2} unit="px" onChange={setShadowOffsetY} />
        </section>

        <hr className="border-zinc-800" />

        <section className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            Lighting Match
          </div>
          <SliderNumber label="Brightness" value={brightness} min={70} max={135} step={1} unit="%" onChange={setBrightness} />
          <SliderNumber label="Contrast" value={contrast} min={70} max={135} step={1} unit="%" onChange={setContrast} />
          <SliderNumber label="Warmth" value={warmth} min={-30} max={40} step={1} onChange={setWarmth} />
        </section>

        <hr className="border-zinc-800" />

        {/* Text & Price Badges */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-amber-400" />
              Text &amp; Price Badges
            </div>
            <button
              type="button"
              onClick={() => addStagerText('Custom Wood Sign', 'plain', 12)}
              className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold cursor-pointer"
            >
              + Add Text
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 text-[10px]">
            {(
              [
                ['$45', 'pill', 12],
                ['AVAILABLE', 'pill', 12],
                ['CUSTOM', 'pill', 12],
                ['SOLD', 'pill', 12],
              ] as const
            ).map(([label, style, y]) => (
              <button
                key={label}
                type="button"
                onClick={() => addStagerText(label, style, y)}
                className="py-1 px-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-semibold cursor-pointer"
              >
                +{label}
              </button>
            ))}
          </div>

          {textOverlays.length > 0 && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setSelectedTextId(null)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                  !selectedTextId
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Move Product Photo (deselect text)
              </button>
              {textOverlays.map((t) => (
                <div
                  key={t.id}
                  onClick={() => {
                    setSelectedTextId(t.id);
                    setTool('move');
                  }}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    selectedTextId === t.id
                      ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className="truncate font-medium">{t.text || '(empty)'}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteStagerText(t.id);
                    }}
                    className="p-0.5 text-zinc-500 hover:text-red-400"
                    title="Delete text"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {selectedText && (
            <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2.5">
              <p className="text-[10px] text-amber-300 font-medium">Drag on photo to reposition this text</p>
              <textarea
                rows={2}
                value={selectedText.text}
                onChange={(e) => updateSelectedText({ text: e.target.value })}
                placeholder="Type label or price..."
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none resize-y"
              />
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => updateSelectedText({ style: 'plain' })}
                  className={`py-1 rounded-md border font-medium ${
                    selectedText.style === 'plain'
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  Shadow Text
                </button>
                <button
                  type="button"
                  onClick={() => updateSelectedText({ style: 'pill' })}
                  className={`py-1 rounded-md border font-medium ${
                    selectedText.style === 'pill'
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  Badge Pill
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1 text-[10px]">
                {(
                  [
                    ['white', 'White'],
                    ['amber', 'Amber'],
                    ['cream', 'Cream'],
                    ['dark', 'Dark'],
                  ] as const
                ).map(([c, label]) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateSelectedText({ color: c })}
                    className={`py-1 rounded-md border font-medium ${
                      selectedText.color === c
                        ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => updateSelectedText({ font: 'sans' })}
                  className={`py-1 rounded-md border font-medium ${
                    selectedText.font === 'sans'
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  Modern Sans
                </button>
                <button
                  type="button"
                  onClick={() => updateSelectedText({ font: 'serif' })}
                  className={`py-1 rounded-md border font-medium ${
                    selectedText.font === 'serif'
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  Classic Serif
                </button>
              </div>
              <SliderNumber
                label="Text Size"
                value={selectedText.sizePx}
                min={22}
                max={120}
                step={2}
                unit="px"
                onChange={(v) => updateSelectedText({ sizePx: v })}
              />
              <div className="grid grid-cols-3 gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() => updateSelectedText({ xPct: 50, yPct: 12 })}
                  className="py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                >
                  Top
                </button>
                <button
                  type="button"
                  onClick={() => updateSelectedText({ xPct: 50, yPct: 50 })}
                  className="py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                >
                  Center
                </button>
                <button
                  type="button"
                  onClick={() => updateSelectedText({ xPct: 50, yPct: 88 })}
                  className="py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                >
                  Bottom
                </button>
              </div>
            </div>
          )}
        </section>

        <hr className="border-zinc-800" />

        <section className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-200">Corner Watermark</div>
          <div className="grid grid-cols-3 gap-1 text-[11px]">
            {(
              [
                ['logo', 'My Logo'],
                ['text', 'Text'],
                ['none', 'None'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setWatermarkMode(m)}
                className={`py-1.5 rounded-md border font-medium transition-colors ${
                  watermarkMode === m
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {watermarkMode === 'text' && (
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
          )}
        </section>
      </aside>
    </div>
  );
}
