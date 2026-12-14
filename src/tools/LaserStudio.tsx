import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Upload,
  Download,
  Sparkles,
  Copy,
  Check,
  Scissors,
  Sliders,
  Layers,
  AlertTriangle,
  KeyRound,
  Image as ImageIcon,
  Wand2,
  RotateCcw,
  ExternalLink,
  HelpCircle,
  Type,
  Shapes,
  Trash2,
  AlignCenterHorizontal,
  AlignCenterVertical,
  Move,
  Undo2,
  Redo2,
  Save,
  FolderOpen,
  FlipHorizontal2,
  ZoomIn,
  ZoomOut,
  Pencil,
  Eraser,
  Lasso,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Loader2,
  Printer,
  Camera,
  FilePlus2,
} from 'lucide-react';
import HelpModal from '../components/HelpModal';
import SliderNumber from '../components/SliderNumber';
import NumericInput from '../components/NumericInput';
import {
  processImageForLaser,
  type LaserSettings,
  type LaserResult,
  type ProcessingMode,
  type DitherAlgo,
  type PhotoMask,
  type CutMode,
  type HoleMode,
} from '../lib/laserEngine';
import {
  prepareClipartLayer,
  type DesignOverlay,
  type OverlayLayer,
  type PathOverlay,
  type ShapeKind,
  type ShapeOverlay,
  type StrokeOverlay,
  type TextOverlay,
} from '../lib/designObjects';
import { runBooleanShapeOp, type BooleanOp } from '../lib/shapeBuilder';
import {
  BUILTIN_FONTS,
  ensureOpentypeFontLoaded,
  getCachedOpentypeFont,
  loadSystemFontLibrary,
  loadUploadedFontFile,
  type FontEntry,
} from '../lib/fontLibrary';
import {
  LASER_STYLE_PRESETS,
  buildLaserPrompt,
  describeTargetSize,
  generateWithGeminiApi,
  convertPhotoToLineArtWithGemini,
} from '../lib/geminiHelper';
import { openTiledRouterPatternPrint, downloadCustomerProofPng } from '../lib/routerPrint';

const BLANK_CANVAS_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"><rect width="1200" height="600" fill="#FFFFFF"/></svg>'
)}`;

const C180_MAX_W = 18;
const C180_MAX_H = 12;

const DEFAULT_SETTINGS: LaserSettings = {
  mode: 'vector',
  threshold: 145,
  brightness: 0,
  contrast: 0,
  gamma: 1.0,
  whitePoint: 255,
  sharpen: 45,
  ditherAlgo: 'stucki',
  ditherDpi: 200,
  photoMask: 'none',
  maskFeather: 16,
  clipPhotoToCut: true,
  ornamentRingWidthIn: 0.25,
  ornamentTwoLayer: true,
  eraserStrokes: [],
  cutoutPolygon: null,
  invert: false,
  despeckle: 0,
  simplify: 0.6,
  smoothness: 2,
  edgeStrength: 55,
  cutMode: 'none',
  cutOffsetIn: 0.2,
  cutOuterOnly: true,
  ornamentTab: false,
  ornamentTabXPct: 50,
  ornamentTabOuterIn: 0.3125,
  cornerRadiusIn: 0.35,
  archRiseIn: 2.5,
  insetBorderIn: 0,
  holeMode: 'none',
  holeDiameterIn: 0.125,
  widthIn: 12,
  heightIn: 6,
  lockAspect: true,
  artScale: 1,
  artXPct: 50,
  artYPct: 50,
  mirrorHorizontal: false,
  textAsOutlines: true,
};

type PreviewTheme = 'illustrator' | 'wood' | 'original';

export default function LaserStudio() {
  const [imageSrc, setImageSrc] = useState<string>(BLANK_CANVAS_URL);
  const [imageName, setImageName] = useState<string>('c180-design');
  const [imgAspect, setImgAspect] = useState<number>(2);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);

  const [settings, setSettings] = useState<LaserSettings>(DEFAULT_SETTINGS);
  const [result, setResult] = useState<LaserResult | null>(null);
  const [previewTheme, setPreviewTheme] = useState<PreviewTheme>('illustrator');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [leftTab, setLeftTab] = useState<'upload' | 'design' | 'ai'>('upload');

  // Artboard interactive tool: Move (drag), Freehand Draw, Photo Background Eraser, or Freehand Cutout Lasso
  const [artboardTool, setArtboardTool] = useState<'move' | 'draw' | 'eraser' | 'cutout'>('move');
  const [drawLayer, setDrawLayer] = useState<'engrave-outline' | 'cut'>('engrave-outline');
  const [drawStrokePt, setDrawStrokePt] = useState<number>(2.5);
  const [eraserRadiusPct, setEraserRadiusPct] = useState<number>(3.5);
  const [livePoints, setLivePoints] = useState<[number, number][]>([]);
  const isPointerDrawingRef = useRef<boolean>(false);
  const livePointsRef = useRef<[number, number][]>([]);

  // De-clutter & Mobile Drawer state
  const [showAdvancedEngrave, setShowAdvancedEngrave] = useState<boolean>(false);
  const [mobilePanel, setMobilePanel] = useState<'none' | 'left' | 'right'>('none');

  // 1-Click AI Subject / People Cutout state (uses @imgly/background-removal)
  const [isAiRemovingBg, setIsAiRemovingBg] = useState<boolean>(false);
  const [isAiLineArt, setIsAiLineArt] = useState<boolean>(false);
  const [aiBgStatus, setAiBgStatus] = useState<string | null>(null);
  const [originalBeforeBgRemove, setOriginalBeforeBgRemove] = useState<string | null>(null);

  // Interactive Design Overlays (Text & Shapes)
  const [overlays, setOverlays] = useState<DesignOverlay[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [checkedShapeIds, setCheckedShapeIds] = useState<string[]>([]);
  const [isDraggingOverlay, setIsDraggingOverlay] = useState<boolean>(false);
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const artboardRef = useRef<HTMLDivElement>(null);
  const canvasFrameRef = useRef<HTMLDivElement>(null);

  // Non-passive wheel listener so Ctrl+Mouse Wheel zooms ONLY the artboard, not the whole browser page
  useEffect(() => {
    const el = canvasFrameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoomPct((z) => Math.max(50, Math.min(400, z + (e.deltaY < 0 ? 20 : -20))));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Undo / Redo history stack for overlays, base artwork position, eraser strokes & cutout lasso
  type HistorySnapshot = {
    overlays: DesignOverlay[];
    artXPct: number;
    artYPct: number;
    artScale: number;
    eraserStrokes: NonNullable<LaserSettings['eraserStrokes']>;
    cutoutPolygon: LaserSettings['cutoutPolygon'];
    cutMode: CutMode;
  };
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);

  const makeSnapshot = useCallback(
    (): HistorySnapshot => ({
      overlays,
      artXPct: settings.artXPct,
      artYPct: settings.artYPct,
      artScale: settings.artScale,
      eraserStrokes: settings.eraserStrokes || [],
      cutoutPolygon: settings.cutoutPolygon ?? null,
      cutMode: settings.cutMode,
    }),
    [
      overlays,
      settings.artXPct,
      settings.artYPct,
      settings.artScale,
      settings.eraserStrokes,
      settings.cutoutPolygon,
      settings.cutMode,
    ]
  );

  const pushHistory = useCallback(() => {
    setPast((prev) => [...prev.slice(-29), makeSnapshot()]);
    setFuture([]);
  }, [makeSnapshot]);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [makeSnapshot(), ...f.slice(0, 29)]);
      setOverlays(last.overlays);
      setSettings((s) => ({
        ...s,
        artXPct: last.artXPct,
        artYPct: last.artYPct,
        artScale: last.artScale,
        eraserStrokes: last.eraserStrokes,
        cutoutPolygon: last.cutoutPolygon,
        cutMode: last.cutMode,
      }));
      return prev.slice(0, -1);
    });
  }, [makeSnapshot]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p.slice(-29), makeSnapshot()]);
      setOverlays(next.overlays);
      setSettings((s) => ({
        ...s,
        artXPct: next.artXPct,
        artYPct: next.artYPct,
        artScale: next.artScale,
        eraserStrokes: next.eraserStrokes,
        cutoutPolygon: next.cutoutPolygon,
        cutMode: next.cutMode,
      }));
      return prev.slice(1);
    });
  }, [makeSnapshot]);

  // AI Prompt Helper state
  const [prompt, setPrompt] = useState<string>(
    'Welcome cabin sign with a mountain range, calm lake, pine trees, and a loon'
  );
  const [stylePreset, setStylePreset] = useState<string>('woodcut');
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('c180_gemini_api_key') || '');
  const [showApiPanel, setShowApiPanel] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [pasteBanner, setPasteBanner] = useState<boolean>(false);
  const [showTipsModal, setShowTipsModal] = useState<boolean>(false);

  // Font Library state (Built-in + Windows Installed Fonts + Uploaded .ttf/.otf)
  const [fonts, setFonts] = useState<FontEntry[]>(BUILTIN_FONTS);
  const [fontSearch, setFontSearch] = useState<string>('');
  const [localFontsLoaded, setLocalFontsLoaded] = useState<boolean>(false);
  const [fontNotice, setFontNotice] = useState<string | null>(null);
  const [fontVersion, setFontVersion] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const clipartInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    origXPct: number;
    origYPct: number;
    isBase: boolean;
  } | null>(null);

  // Load image element whenever imageSrc changes
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width || 1200;
      const h = img.naturalHeight || img.height || 600;
      const aspect = w / h;
      setImgAspect(aspect);
      setLoadedImg(img);
      setSettings((prev) => {
        if (!prev.lockAspect) return prev;
        // Fit cleanly within GCC C180 bed while matching the uploaded photo's aspect ratio
        let newW = prev.widthIn;
        let newH = Number((newW / aspect).toFixed(2));
        if (newH > C180_MAX_H) {
          newH = 10;
          newW = Number((newH * aspect).toFixed(2));
        }
        return {
          ...prev,
          widthIn: Math.max(0.5, Math.min(C180_MAX_W, newW)),
          heightIn: Math.max(0.5, Math.min(C180_MAX_H, newH)),
        };
      });
    };
    img.src = imageSrc;
  }, [imageSrc]);

  // Re-run vectorization & cutline engine whenever image, settings, overlays, or parsed fonts change
  useEffect(() => {
    if (!loadedImg) return;
    const timer = window.setTimeout(() => {
      const res = processImageForLaser(loadedImg, settings, overlays, fonts);
      setResult(res);
    }, 30);
    return () => window.clearTimeout(timer);
  }, [loadedImg, settings, overlays, fonts, fontVersion]);

  const addClipartFromDataUrl = useCallback(
    async (dataUrl: string, name: string) => {
      try {
        const { processedDataUrl, aspect } = await prepareClipartLayer(dataUrl);
        const id = `img-${Date.now()}`;
        const baseSize = Math.min(settings.widthIn, settings.heightIn) * 0.4;
        const wIn = aspect >= 1 ? baseSize : baseSize * aspect;
        const hIn = aspect >= 1 ? baseSize / aspect : baseSize;
        const item: DesignOverlay = {
          id,
          kind: 'image',
          name,
          processedDataUrl,
          xPct: 50,
          yPct: 50,
          widthIn: Number(Math.max(0.5, wIn).toFixed(2)),
          heightIn: Number(Math.max(0.5, hIn).toFixed(2)),
          aspect,
          layer: 'engrave-fill',
        };
        setOverlays((prev) => [...prev, item]);
        setSelectedOverlayId(id);
        setLeftTab('design');
      } catch {
        // Fallback: load as main image if clipart prep fails
        setImageSrc(dataUrl);
      }
    },
    [settings.widthIn, settings.heightIn]
  );

  // Global Ctrl+V clipboard paste listener:
  // - On Design tab: pastes as a new draggable clipart layer (transparent B&W)!
  // - On Photo / AI tab: loads as the main base image (also draggable & resizable!)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              const name = `pasted-art-${Date.now().toString().slice(-4)}`;
              if (leftTab === 'design') {
                void addClipartFromDataUrl(reader.result, name);
              } else {
                setImageSrc(reader.result);
                setImageName(name);
                setSettings((prev) => ({ ...prev, artScale: 1, artXPct: 50, artYPct: 50 }));
                setSelectedOverlayId(null);
              }
              setPasteBanner(true);
              window.setTimeout(() => setPasteBanner(false), 2600);
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [leftTab, addClipartFromDataUrl]);

  // Global Keyboard Shortcuts:
  // - Ctrl+Z / Ctrl+Y: Undo / Redo
  // - Ctrl+A: Select all weldable shapes & outlined text for Shape Builder
  // - Shift+X: Swap Fill <-> Cut Stroke on selected shape/text (Illustrator style!)
  // - Shift+M: Shape Builder Weld on checked shapes (Illustrator style!)
  // - Arrow Keys (+ Shift): Nudge selected element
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

      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Ctrl+A: Select all weldable shapes & outlined text layers (Illustrator Select All)
      if ((e.ctrlKey || e.metaKey) && key === 'a') {
        e.preventDefault();
        const weldableIds = overlays
          .filter(
            (o) =>
              o.kind === 'shape' ||
              o.kind === 'path' ||
              (o.kind === 'text' && Boolean(getCachedOpentypeFont(o.fontId)))
          )
          .map((o) => o.id);
        if (weldableIds.length > 0) {
          setCheckedShapeIds(weldableIds);
          setLeftTab('design');
        }
        return;
      }

      // Shift+X: Swap Fill <-> Cut Stroke on selected shape/text (Illustrator Swap Fill/Stroke)
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && key === 'x') {
        if (!selectedOverlayId) return;
        const curr = overlays.find((o) => o.id === selectedOverlayId);
        if (!curr || curr.kind === 'image') return;
        e.preventDefault();
        pushHistory();
        const nextLayer: OverlayLayer = curr.layer === 'engrave-fill' ? 'cut' : 'engrave-fill';
        setOverlays((prev) =>
          prev.map((o) => (o.id === selectedOverlayId ? ({ ...o, layer: nextLayer } as DesignOverlay) : o))
        );
        return;
      }

      // Shift+M: Trigger Shape Builder Weld on checked shapes (Illustrator Shape Builder)
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && key === 'm') {
        e.preventDefault();
        setLeftTab('design');
        if (checkedShapeIds.length >= 2) {
          handleShapeBuilderOp('weld');
        }
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (selectedOverlayId) {
          setOverlays((prev) =>
            prev.map((o) =>
              o.id === selectedOverlayId
                ? ({
                  ...o,
                  xPct: Number(Math.max(0, Math.min(100, o.xPct + dx)).toFixed(1)),
                  yPct: Number(Math.max(0, Math.min(100, o.yPct + dy)).toFixed(1)),
                } as DesignOverlay)
                : o
            )
          );
        } else {
          setSettings((prev) => ({
            ...prev,
            artXPct: Number(Math.max(0, Math.min(100, prev.artXPct + dx)).toFixed(1)),
            artYPct: Number(Math.max(0, Math.min(100, prev.artYPct + dy)).toFixed(1)),
          }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOverlayId, overlays, checkedShapeIds, handleUndo, handleRedo, pushHistory]);

  const handleFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageSrc(reader.result);
        setImageName(file.name.replace(/\.[^.]+$/, '') || 'laser-art');
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const updateSetting = <K extends keyof LaserSettings>(key: K, val: LaserSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: val }));
  };

  const handleWidthChange = (newW: number) => {
    const safeW = Math.max(0.5, Math.min(24, newW));
    setSettings((prev) => ({
      ...prev,
      widthIn: safeW,
      heightIn: prev.lockAspect ? Number((safeW / imgAspect).toFixed(2)) : prev.heightIn,
    }));
  };

  const handleHeightChange = (newH: number) => {
    const safeH = Math.max(0.5, Math.min(24, newH));
    setSettings((prev) => ({
      ...prev,
      heightIn: safeH,
      widthIn: prev.lockAspect ? Number((safeH * imgAspect).toFixed(2)) : prev.widthIn,
    }));
  };

  const applySizePreset = (w: number, h: number, cutMode?: CutMode) => {
    setSettings((prev) => ({
      ...prev,
      lockAspect: false,
      widthIn: w,
      heightIn: h,
      cutMode: cutMode ?? prev.cutMode,
    }));
  };

  const selectedOverlay = overlays.find((o) => o.id === selectedOverlayId) ?? null;

  const handleLoadSystemFonts = useCallback(async (silent = false) => {
    if (!silent) setFontNotice(null);
    try {
      const systemFonts = await loadSystemFontLibrary();
      setFonts((prev) => {
        const uploaded = prev.filter((f) => f.source === 'uploaded');
        return [...uploaded, ...BUILTIN_FONTS, ...systemFonts];
      });
      setLocalFontsLoaded(true);
      if (!silent) setFontNotice(`Loaded ${systemFonts.length} installed fonts from your computer!`);
    } catch (err) {
      if (!silent) {
        setFontNotice(err instanceof Error ? err.message : 'Could not load system fonts.');
      }
    }
  }, []);

  // Automatically load Windows fonts on startup if permission was already granted
  useEffect(() => {
    if (typeof window.queryLocalFonts === 'function') {
      void handleLoadSystemFonts(true);
    }
  }, [handleLoadSystemFonts]);

  const handleUploadFont = async (file: File) => {
    setFontNotice(null);
    try {
      const entry = await loadUploadedFontFile(file);
      setFonts((prev) => [entry, ...prev]);
      if (selectedOverlay && selectedOverlay.kind === 'text') {
        updateSelectedOverlay({ fontId: entry.id });
      }
      setFontVersion((v) => v + 1);
      setFontNotice(`Added "${entry.label}" — ready for vector outlines!`);
    } catch (err) {
      setFontNotice(err instanceof Error ? err.message : 'Could not load font file.');
    }
  };

  const handleSelectFont = async (fontId: string) => {
    updateSelectedOverlay({ fontId });
    const entry = fonts.find((f) => f.id === fontId);
    if (entry && entry.localHandle) {
      const parsed = await ensureOpentypeFontLoaded(entry);
      if (parsed) setFontVersion((v) => v + 1);
    }
  };

  const filteredFonts = fontSearch.trim()
    ? fonts.filter((f) => f.label.toLowerCase().includes(fontSearch.trim().toLowerCase()))
    : fonts;

  const selectedTextHasOutlines =
    selectedOverlay?.kind === 'text' ? Boolean(getCachedOpentypeFont(selectedOverlay.fontId)) : false;

  const handleDownloadSvg = () => {
    if (!result) return;
    const baseName = (imageName || 'c180-design').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    const wTag = String(settings.widthIn).replace('.', '_');
    const hTag = String(settings.heightIn).replace('.', '_');
    const suggested = `${baseName}-c180-${wTag}x${hTag}in`;
    const chosen = window.prompt('Name your SVG file:', suggested);
    if (chosen === null) return; // Cancelled
    const cleanName =
      chosen
        .trim()
        .replace(/\.svg$/i, '')
        .replace(/[^a-zA-Z0-9_\- ]+/g, '')
        .replace(/\s+/g, '-') || suggested;

    const blob = new Blob([result.illustratorSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cleanName}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveProject = () => {
    const baseName = (imageName || 'c180-project').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    const chosen = window.prompt('Name your project file:', baseName);
    if (chosen === null) return; // Cancelled
    const cleanName =
      chosen
        .trim()
        .replace(/\.c180\.json$/i, '')
        .replace(/\.json$/i, '')
        .replace(/[^a-zA-Z0-9_\- ]+/g, '')
        .replace(/\s+/g, '-') || baseName;
    setImageName(cleanName);

    const project = {
      version: 1,
      imageName: cleanName,
      imageSrc,
      settings,
      overlays,
    };
    const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cleanName}.c180.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadProject = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (parsed.imageSrc) setImageSrc(parsed.imageSrc);
        if (parsed.imageName) setImageName(parsed.imageName);
        if (parsed.settings) setSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
        if (Array.isArray(parsed.overlays)) setOverlays(parsed.overlays);
        setSelectedOverlayId(null);
      } catch {
        // ignore invalid project files
      }
    };
    reader.readAsText(file);
  };

  // Design Overlay helpers
  const addTextOverlay = () => {
    pushHistory();
    if (!localFontsLoaded && typeof window.queryLocalFonts === 'function') {
      void handleLoadSystemFonts(true);
    }
    const id = `txt-${Date.now()}`;
    const item: DesignOverlay = {
      id,
      kind: 'text',
      text: 'WELCOME',
      xPct: 50,
      yPct: 86,
      fontSizeIn: Math.max(0.4, Number((settings.heightIn * 0.14).toFixed(2))),
      fontId: 'serif',
      letterSpacing: 4,
      layer: 'engrave-fill',
    };
    setOverlays((prev) => [...prev, item]);
    setSelectedOverlayId(id);
    setLeftTab('design');
  };

  const addShapeOverlay = (shape: ShapeKind) => {
    pushHistory();
    const id = `shp-${Date.now()}`;
    const isLine = shape === 'divider';
    const autoLock = shape === 'circle' || shape === 'star' || shape === 'heart';
    const item: DesignOverlay = {
      id,
      kind: 'shape',
      shape,
      xPct: 50,
      yPct: isLine ? 76 : 50,
      widthIn: isLine
        ? Number((settings.widthIn * 0.7).toFixed(2))
        : Number((Math.min(settings.widthIn, settings.heightIn) * 0.35).toFixed(2)),
      heightIn: isLine
        ? 0.1
        : Number((Math.min(settings.widthIn, settings.heightIn) * 0.35).toFixed(2)),
      lockRatio: autoLock,
      strokeWidthPt: 3,
      layer: shape === 'rect' || shape === 'rounded-rect' || shape === 'circle' ? 'cut' : 'engrave-fill',
    };
    setOverlays((prev) => [...prev, item]);
    setSelectedOverlayId(id);
    setLeftTab('design');
  };

  const updateSelectedOverlay = (patch: Partial<DesignOverlay>) => {
    if (!selectedOverlayId) return;
    setOverlays((prev) =>
      prev.map((o) => (o.id === selectedOverlayId ? ({ ...o, ...patch } as DesignOverlay) : o))
    );
  };

  const deleteOverlay = (id: string) => {
    pushHistory();
    setOverlays((prev) => prev.filter((o) => o.id !== id));
    setCheckedShapeIds((prev) => prev.filter((cid) => cid !== id));
    if (selectedOverlayId === id) setSelectedOverlayId(null);
  };

  const toggleCheckShape = (id: string) => {
    setCheckedShapeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleShapeBuilderOp = (op: BooleanOp) => {
    const targets = checkedShapeIds
      .map((id) => overlays.find((o) => o.id === id))
      .filter((o): o is ShapeOverlay | PathOverlay | TextOverlay =>
        Boolean(o && (o.kind === 'shape' || o.kind === 'path' || (o.kind === 'text' && getCachedOpentypeFont(o.fontId))))
      );
    if (targets.length < 2) return;

    const merged = runBooleanShapeOp(targets, op, settings.widthIn, settings.heightIn);
    if (!merged) return;

    pushHistory();
    const removeSet = new Set(targets.map((t) => t.id));
    setOverlays((prev) => [...prev.filter((o) => !removeSet.has(o.id)), merged]);
    setCheckedShapeIds([]);
    setSelectedOverlayId(merged.id);
  };

  const handleNewDesign = () => {
    const hasWork =
      imageSrc !== BLANK_CANVAS_URL ||
      overlays.length > 0 ||
      (settings.eraserStrokes?.length ?? 0) > 0 ||
      (settings.cutoutPolygon?.length ?? 0) > 0;
    if (
      hasWork &&
      !window.confirm('Start a new blank design? Current canvas art, overlays, and adjustments will be cleared.')
    ) {
      return;
    }
    setImageSrc(BLANK_CANVAS_URL);
    setImageName('c180-design');
    setOriginalBeforeBgRemove(null);
    setAiBgStatus(null);
    setAiError(null);
    setOverlays([]);
    setSelectedOverlayId(null);
    setCheckedShapeIds([]);
    setArtboardTool('move');
    setLivePoints([]);
    setZoomPct(100);
    setPast([]);
    setFuture([]);
    setSettings(DEFAULT_SETTINGS);
    setLeftTab('upload');
  };

  const handleBlankCanvas = () => {
    pushHistory();
    setImageSrc(BLANK_CANVAS_URL);
    setImageName('carved-sign');
    setOriginalBeforeBgRemove(null);
    setAiBgStatus(null);
    const starterId = `txt-${Date.now()}`;
    setOverlays([
      {
        id: starterId,
        kind: 'text',
        text: 'YOUR SIGN TEXT',
        xPct: 50,
        yPct: 50,
        fontSizeIn: 2.2,
        fontId: 'serif',
        letterSpacing: 3,
        curvePct: 0,
        lineHeight: 1.2,
        textAlign: 'center',
        rotationDeg: 0,
        layer: 'engrave-fill',
      },
    ]);
    setSelectedOverlayId(starterId);
    setSettings((prev) => ({
      ...prev,
      mode: 'vector',
      widthIn: 24,
      heightIn: 10,
      lockAspect: false,
      cutMode: 'none',
      cornerRadiusIn: 0.35,
      insetBorderIn: 0,
      eraserStrokes: [],
      cutoutPolygon: null,
      artScale: 1,
      artXPct: 50,
      artYPct: 50,
    }));
    setPreviewTheme('wood');
    setArtboardTool('move');
    setLeftTab('design');
  };

  const startArtboardDrag = (clientX: number, clientY: number) => {
    pushHistory();
    const active = overlays.find((o) => o.id === selectedOverlayId);
    if (active) {
      dragStartRef.current = {
        clientX,
        clientY,
        origXPct: active.xPct,
        origYPct: active.yPct,
        isBase: false,
      };
    } else {
      dragStartRef.current = {
        clientX,
        clientY,
        origXPct: settings.artXPct,
        origYPct: settings.artYPct,
        isBase: true,
      };
    }
    setIsDraggingOverlay(true);
  };

  const moveArtboardDrag = (clientX: number, clientY: number) => {
    const start = dragStartRef.current;
    if (!start || !artboardRef.current) return;
    const rect = artboardRef.current.getBoundingClientRect();
    const dxPct = ((clientX - start.clientX) / rect.width) * 100;
    const dyPct = ((clientY - start.clientY) / rect.height) * 100;
    let nextX = Number(Math.max(0, Math.min(100, start.origXPct + dxPct)).toFixed(1));
    let nextY = Number(Math.max(0, Math.min(100, start.origYPct + dyPct)).toFixed(1));

    // Gentle snap to exact 50% horizontal / vertical center
    const snappedX = Math.abs(nextX - 50) <= 1.8;
    const snappedY = Math.abs(nextY - 50) <= 1.8;
    if (snappedX) nextX = 50;
    if (snappedY) nextY = 50;
    setSnapGuide({ x: snappedX, y: snappedY });

    if (start.isBase) {
      setSettings((prev) => ({ ...prev, artXPct: nextX, artYPct: nextY }));
    } else {
      updateSelectedOverlay({ xPct: nextX, yPct: nextY });
    }
  };

  const endArtboardDrag = () => {
    dragStartRef.current = null;
    setIsDraggingOverlay(false);
    setSnapGuide({ x: false, y: false });
  };

  // Convert client pointer coordinates to normalized [0..1, 0..1] artboard coordinates
  const getNormalizedArtboardPt = (clientX: number, clientY: number): [number, number] | null => {
    const el = artboardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return [Number(nx.toFixed(4)), Number(ny.toFixed(4))];
  };

  const handleArtboardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture not supported
    }

    if (artboardTool === 'move') {
      startArtboardDrag(e.clientX, e.clientY);
      return;
    }

    const pt = getNormalizedArtboardPt(e.clientX, e.clientY);
    if (!pt) return;
    isPointerDrawingRef.current = true;
    livePointsRef.current = [pt];
    setLivePoints([pt]);
  };

  const handleArtboardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (artboardTool === 'move') {
      if (!isDraggingOverlay) return;
      moveArtboardDrag(e.clientX, e.clientY);
      return;
    }

    if (!isPointerDrawingRef.current) return;
    const pt = getNormalizedArtboardPt(e.clientX, e.clientY);
    if (!pt) return;

    const prev = livePointsRef.current;
    const last = prev[prev.length - 1];
    // Minimum spacing filter (~0.4% of artboard) keeps strokes silky & lightweight
    const dx = pt[0] - last[0];
    const dy = pt[1] - last[1];
    if (dx * dx + dy * dy < 0.000016) return;

    const next = [...prev, pt];
    livePointsRef.current = next;
    setLivePoints(next);
  };

  const finishArtboardDraw = () => {
    if (!isPointerDrawingRef.current) return;
    isPointerDrawingRef.current = false;
    const pts = livePointsRef.current;
    livePointsRef.current = [];
    setLivePoints([]);

    if (artboardTool === 'draw') {
      if (pts.length < 2) return;
      pushHistory();
      const newStroke: StrokeOverlay = {
        id: `stk-${Date.now()}`,
        kind: 'stroke',
        name: drawLayer === 'cut' ? 'Freehand Cut' : 'Freehand Draw',
        points: pts,
        xPct: 50,
        yPct: 50,
        strokeWidthPt: drawStrokePt,
        closed: false,
        layer: drawLayer,
      };
      setOverlays((prev) => [...prev, newStroke]);
      setSelectedOverlayId(newStroke.id);
    } else if (artboardTool === 'eraser') {
      if (pts.length < 1) return;
      pushHistory();
      setSettings((prev) => ({
        ...prev,
        eraserStrokes: [...(prev.eraserStrokes || []), { points: pts, radiusPct: eraserRadiusPct }],
      }));
    } else if (artboardTool === 'cutout') {
      if (pts.length < 5) return;
      pushHistory();
      setSettings((prev) => ({
        ...prev,
        cutoutPolygon: pts,
        cutMode: 'custom-cutout',
        ornamentTab: true,
        cutOffsetIn: Math.min(prev.cutOffsetIn, 0.16),
      }));
      // Switch back to Move so user can inspect or adjust right away
      setArtboardTool('move');
    }
  };

  const handleArtboardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (artboardTool === 'move') {
      endArtboardDrag();
    } else {
      finishArtboardDraw();
    }
  };

  const applyPhotoOrnamentPreset = () => {
    setSettings((prev) => ({
      ...prev,
      mode: 'photo-dither',
      widthIn: 3.5,
      heightIn: 4.0,
      lockAspect: false,
      cutMode: 'ornament-ring',
      clipPhotoToCut: true,
      ornamentTwoLayer: true,
      ornamentRingWidthIn: 0.25,
      cutoutPolygon: null,
      artScale: Math.max(prev.artScale, 1.15),
      artXPct: 50,
      artYPct: 54,
      gamma: prev.gamma === 1.0 ? 1.4 : prev.gamma,
      sharpen: Math.max(prev.sharpen, 50),
    }));
    setSelectedOverlayId(null);
    setArtboardTool('move');
  };

  const applyPeopleCutoutPreset = () => {
    setSettings((prev) => ({
      ...prev,
      mode: 'photo-dither',
      widthIn: 3.5,
      heightIn: 4.25,
      lockAspect: false,
      cutMode: prev.cutoutPolygon && prev.cutoutPolygon.length >= 3 ? 'custom-cutout' : 'none',
      ornamentTab: true,
      cutOffsetIn: 0.15,
      gamma: prev.gamma === 1.0 ? 1.4 : prev.gamma,
      sharpen: Math.max(prev.sharpen, 50),
    }));
    setSelectedOverlayId(null);
    setArtboardTool('cutout');
    setMobilePanel('none');
  };

  // 1-Click AI Auto-Cutout People / Subject (snaps cleanly to people's edges & removes background)
  const handleAiCutoutPeople = async () => {
    if (!loadedImg || imageSrc === BLANK_CANVAS_URL) {
      setAiBgStatus('Upload a photo first on the left (Photo tab).');
      return;
    }
    setIsAiRemovingBg(true);
    setAiBgStatus('Loading AI cutout model (first time ~15s, then cached)...');
    try {
      // Save original photo so user can restore it in 1 click
      if (!originalBeforeBgRemove) {
        setOriginalBeforeBgRemove(imageSrc);
      }
      // Render source image to PNG blob
      const natW = loadedImg.naturalWidth || loadedImg.width || 800;
      const natH = loadedImg.naturalHeight || loadedImg.height || 800;
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const c = document.createElement('canvas');
      c.width = Math.max(16, Math.round(natW * scale));
      c.height = Math.max(16, Math.round(natH * scale));
      const ctx = c.getContext('2d')!;
      ctx.drawImage(loadedImg, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not read photo.');

      const { removeBackground } = await import('@imgly/background-removal');
      const resultBlob = await removeBackground(blob, {
        progress: (key, current, total) => {
          if (total > 0) {
            const pct = Math.min(100, Math.round((current / total) * 100));
            const label = key.includes('fetch') ? 'Downloading AI model' : 'Detecting people edges';
            setAiBgStatus(`${label}... ${pct}%`);
          }
        },
      });

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read AI cutout image.'));
        reader.readAsDataURL(resultBlob);
      });

      pushHistory();
      setImageSrc(dataUrl);
      setSettings((prev) => ({
        ...prev,
        mode: 'photo-dither',
        // If already in Framed Ornament, keep them cleanly inside the frame; otherwise wrap a silhouette cutline + hanging loop!
        cutMode: prev.cutMode === 'ornament-ring' ? 'ornament-ring' : 'contour',
        cutOuterOnly: true,
        ornamentTab: true,
        cutOffsetIn: prev.cutMode === 'ornament-ring' ? prev.cutOffsetIn : 0.15,
        cutoutPolygon: null,
        gamma: prev.gamma === 1.0 ? 1.4 : prev.gamma,
        sharpen: Math.max(prev.sharpen, 50),
      }));
      setArtboardTool('move');
      setAiBgStatus('AI Cutout done! Switch between Framed Ornament or Auto Contour anytime.');
    } catch (err) {
      setAiBgStatus(err instanceof Error ? `Cutout failed: ${err.message}` : 'AI Cutout failed.');
    } finally {
      setIsAiRemovingBg(false);
    }
  };

  const handleAiLineArt = async () => {
    if (isAiLineArt || isAiRemovingBg) return;

    // Free Gemini Chat workflow when no API key is saved: copy proven prompt, open Gemini, and prep Line Art mode
    if (!apiKey.trim()) {
      const lineArtPrompt =
        'Give me clean pure black-and-white ink outlines of the silhouette on a pure white background, preserving faces and adding crisp detail for hair, hats, sunglasses, watches, belts, jewelry, shoes, and clothing folds. Pure black ink on solid white background, no gray shading.';
      try {
        await navigator.clipboard.writeText(lineArtPrompt);
      } catch {
        // ignore clipboard permission fallback
      }
      window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
      setSettings((prev) => ({
        ...prev,
        mode: 'vector',
        threshold: 145,
        contrast: 0,
        despeckle: 0,
        simplify: 0.7,
        smoothness: 2,
        cutMode: prev.cutMode === 'ornament-ring' ? 'ornament-ring' : 'contour',
        cutOuterOnly: true,
        cutOffsetIn: prev.cutMode === 'ornament-ring' ? prev.cutOffsetIn : 0,
      }));
      setAiBgStatus(
        'Line-art prompt copied & Gemini opened! Paste prompt + photo in Gemini → Copy Image → press Ctrl+V right here for smooth B&W Vectors.'
      );
      return;
    }

    if (!imageSrc || imageSrc === BLANK_CANVAS_URL) {
      setAiBgStatus('Upload a photo first to convert it to crisp AI Line Art.');
      return;
    }
    setIsAiLineArt(true);
    setAiBgStatus('Converting photo to crisp black-ink line art with Gemini...');
    try {
      const sourceForAi = originalBeforeBgRemove || imageSrc;
      if (!originalBeforeBgRemove) {
        setOriginalBeforeBgRemove(imageSrc);
      }
      const lineArtUrl = await convertPhotoToLineArtWithGemini(apiKey, sourceForAi);
      pushHistory();
      setImageSrc(lineArtUrl);
      setSettings((prev) => ({
        ...prev,
        mode: 'line-art',
        threshold: 210,
        contrast: 20,
        cutMode: prev.cutMode === 'ornament-ring' ? 'ornament-ring' : 'contour',
        cutOuterOnly: true,
        cutOffsetIn: prev.cutMode === 'ornament-ring' ? prev.cutOffsetIn : 0,
        cutoutPolygon: null,
      }));
      setArtboardTool('move');
      setAiBgStatus('AI Line Art ready! Adjust Line Darkness or Cutout Offset anytime.');
    } catch (err) {
      setAiBgStatus(err instanceof Error ? `AI Line Art failed: ${err.message}` : 'AI Line Art failed.');
    } finally {
      setIsAiLineArt(false);
    }
  };

  const handleRestoreOriginalPhoto = () => {
    if (!originalBeforeBgRemove) return;
    pushHistory();
    setImageSrc(originalBeforeBgRemove);
    setOriginalBeforeBgRemove(null);
    setAiBgStatus(null);
  };

  const handleCopyPrompt = async () => {
    const full = buildLaserPrompt(prompt, stylePreset, settings.widthIn, settings.heightIn);
    await navigator.clipboard.writeText(full);
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 2200);
  };

  const handleSaveApiKey = (val: string) => {
    setApiKey(val);
    if (val.trim()) {
      localStorage.setItem('c180_gemini_api_key', val.trim());
    } else {
      localStorage.removeItem('c180_gemini_api_key');
    }
  };

  const handleGenerateApi = async () => {
    if (!apiKey.trim()) {
      setAiError('Enter your Gemini API key below first, or use the free Copy Prompt workflow.');
      return;
    }
    if (!prompt.trim()) {
      setAiError('Enter a description of the artwork you want to generate.');
      return;
    }
    setAiError(null);
    setIsGenerating(true);
    try {
      const dataUrl = await generateWithGeminiApi(apiKey, prompt, stylePreset, settings.widthIn, settings.heightIn);
      setImageSrc(dataUrl);
      setImageName(
        prompt
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 32) || 'ai-laser-art'
      );
      setSettings((prev) => ({ ...prev, mode: 'vector', invert: false }));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const exceedsBed = settings.widthIn > C180_MAX_W || settings.heightIn > C180_MAX_H;

  return (
    <div className="flex-1 flex flex-col bg-zinc-950 text-zinc-100">
      {/* Sub-Header Toolbar (Slim & mobile-friendly) */}
      <div className="border-b border-zinc-800 bg-zinc-900/70 px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-white">Designer</span>
          <span className="hidden sm:inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-amber-400 border border-zinc-700">
            GCC C180 • 18&quot;×12&quot;
          </span>
          <span className="hidden xl:inline text-xs text-zinc-400">
            <span className="text-red-400 font-medium">Cut: #FF0000 (0.001&quot;)</span> •{' '}
            <span className="text-zinc-200 font-medium">Engrave: #000000</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-zinc-700 overflow-hidden bg-zinc-800">
            <button
              type="button"
              onClick={handleUndo}
              disabled={past.length === 0}
              className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-700 disabled:opacity-30 transition-colors"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-700 disabled:opacity-30 border-l border-zinc-700 transition-colors"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="inline-flex rounded-lg border border-zinc-700 overflow-hidden bg-zinc-800">
            <button
              type="button"
              onClick={handleNewDesign}
              className="px-2 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-700 flex items-center gap-1 transition-colors cursor-pointer"
              title="Start a clean new blank design"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">New</span>
            </button>
            <button
              type="button"
              onClick={handleSaveProject}
              className="hidden sm:flex px-2 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-700 border-l border-zinc-700 items-center gap-1 transition-colors"
              title="Save Project Template (.c180.json)"
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Save</span>
            </button>
            <button
              type="button"
              onClick={() => projectInputRef.current?.click()}
              className="hidden sm:flex px-2 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-700 border-l border-zinc-700 items-center gap-1 transition-colors"
              title="Open Saved Project Template (.c180.json)"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Open</span>
            </button>
            <input
              ref={projectInputRef}
              type="file"
              accept=".json,.c180.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLoadProject(f);
                e.target.value = '';
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowTipsModal(true)}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 flex items-center gap-1 transition-colors cursor-pointer"
            title="GCC C180 & Adobe Illustrator Help Guide"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Help</span>
          </button>
          <button
            type="button"
            onClick={() => setSettings(DEFAULT_SETTINGS)}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center gap-1 transition-colors"
            title="Reset sliders to defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={() =>
              result && openTiledRouterPatternPrint(result.previewSvg, settings.widthIn, settings.heightIn, imageName || 'Router Sign')
            }
            disabled={!result}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 text-sky-200 border border-sky-500/40 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Print 1:1 full-size tiled paper pattern on 8.5×11 sheets for hand-carved router signs"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Print 1:1 Pattern</span>
          </button>
          <button
            type="button"
            onClick={() =>
              result && downloadCustomerProofPng(result.previewSvg, settings.widthIn, settings.heightIn, imageName || 'sign-proof')
            }
            disabled={!result}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-emerald-200 border border-emerald-500/40 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Save a wood-grain Customer Proof PNG with board dimensions to text/email for approval"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Proof PNG</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            disabled={!result}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export SVG</span>
          </button>
        </div>
      </div>

      {/* Mobile Panel Switcher (Artboard stays on top; tap to open Photo/Design or Cut/Size controls) */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 px-3 py-2 bg-zinc-900/90 border-b border-zinc-800">
        <button
          type="button"
          onClick={() => setMobilePanel((p) => (p === 'left' ? 'none' : 'left'))}
          className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            mobilePanel === 'left'
              ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
              : 'bg-zinc-950 border-zinc-800 text-zinc-300'
          }`}
        >
          <Shapes className="w-3.5 h-3.5" />
          Photo, Text &amp; AI
          {mobilePanel === 'left' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel((p) => (p === 'right' ? 'none' : 'right'))}
          className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            mobilePanel === 'right'
              ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
              : 'bg-zinc-950 border-zinc-800 text-zinc-300'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          Ornament, Cut &amp; Size
          {mobilePanel === 'right' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Main 3-Column Studio Workspace (Artboard first on mobile, sidebars collapsible) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* LEFT PANEL: Input & AI Prompt Helper */}
        <aside
          className={`${
            mobilePanel === 'left' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-3 border-b lg:border-b-0 lg:border-r border-zinc-800 bg-zinc-900/50 p-4 flex-col gap-4 overflow-y-auto`}
        >
          <div className="grid grid-cols-3 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
            <button
              type="button"
              onClick={() => setLeftTab('upload')}
              className={`py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${leftTab === 'upload'
                ? 'bg-zinc-800 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Photo
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('design')}
              className={`py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${leftTab === 'design'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              <Shapes className="w-3.5 h-3.5" />
              Design
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('ai')}
              className={`py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${leftTab === 'ai'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Art
            </button>
          </div>

          {leftTab === 'design' ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Add Elements</span>
                  <button
                    type="button"
                    onClick={handleBlankCanvas}
                    className="text-[11px] text-amber-400 hover:text-amber-300 underline"
                  >
                    Blank Sign Canvas
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={addTextOverlay}
                    className="py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Type className="w-3.5 h-3.5" />
                    + Text
                  </button>
                  <button
                    type="button"
                    onClick={() => clipartInputRef.current?.click()}
                    className="py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    + Clipart
                  </button>
                  <input
                    ref={clipartInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          void addClipartFromDataUrl(reader.result, f.name.replace(/\.[^.]+$/, ''));
                        }
                      };
                      reader.readAsDataURL(f);
                      e.target.value = '';
                    }}
                  />
                </div>
                <p className="text-[11px] text-zinc-500">
                  Tip: While on this tab, <strong className="text-zinc-300">Ctrl+V</strong> pastes online clipart as a
                  new draggable layer!
                </p>

                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {(
                    [
                      ['rect', 'Rect'],
                      ['rounded-rect', 'Plaque'],
                      ['circle', 'Circle'],
                      ['star', 'Star'],
                      ['heart', 'Heart'],
                      ['divider', 'Line'],
                    ] as [ShapeKind, string][]
                  ).map(([s, label]) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => addShapeOverlay(s)}
                      className="py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium transition-colors"
                    >
                      + {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Layer List (including Base Artwork so you can select, drag & resize it!) */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Layers ({overlays.length + 1})
                </span>
                <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                  <div
                    onClick={() => setSelectedOverlayId(null)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${selectedOverlayId === null
                        ? 'bg-amber-500/15 border-amber-500/60 text-white'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0 bg-amber-400" />
                      <span className="truncate font-medium">Base Artwork ({imageName})</span>
                    </div>
                    <span className="text-[10px] text-zinc-400">{Math.round(settings.artScale * 100)}%</span>
                  </div>

                  {overlays.map((o) => {
                    const isWeldable =
                      o.kind === 'shape' ||
                      o.kind === 'path' ||
                      (o.kind === 'text' && Boolean(getCachedOpentypeFont(o.fontId)));
                    const isChecked = checkedShapeIds.includes(o.id);
                    return (
                      <div
                        key={o.id}
                        onClick={() => setSelectedOverlayId(o.id)}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${selectedOverlayId === o.id
                            ? 'bg-amber-500/15 border-amber-500/60 text-white'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          {isWeldable && (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleCheckShape(o.id)}
                              className="rounded accent-amber-500 shrink-0"
                              title="Check 2+ shapes or outlined text layers to Weld or Subtract"
                            />
                          )}
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${o.layer === 'cut' ? 'bg-red-500' : 'bg-zinc-200'
                              }`}
                          />
                          <span className="truncate">
                            {o.kind === 'text'
                              ? `"${o.text || 'Text'}"`
                              : o.kind === 'image'
                                ? `Clipart: ${o.name}`
                                : o.kind === 'path' || o.kind === 'stroke'
                                  ? o.name
                                  : `Shape: ${o.shape}`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteOverlay(o.id);
                          }}
                          className="p-1 text-zinc-500 hover:text-red-400"
                          title="Delete element"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Shape Builder (Weld / Subtract / Exclude) when 2+ shapes are checked */}
                <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-amber-300">Shape Builder</span>
                    <span className="text-zinc-500">
                      {checkedShapeIds.length < 2
                        ? 'Check 2+ shapes above'
                        : `${checkedShapeIds.length} shapes selected`}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      disabled={checkedShapeIds.length < 2}
                      onClick={() => handleShapeBuilderOp('weld')}
                      className="py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-35 border border-amber-500/50 text-amber-200 font-semibold transition-colors"
                      title="Fuse checked shapes into one clean outline (removes overlapping lines)"
                    >
                      Weld
                    </button>
                    <button
                      type="button"
                      disabled={checkedShapeIds.length < 2}
                      onClick={() => handleShapeBuilderOp('subtract')}
                      className="py-1.5 rounded-md bg-red-500/15 hover:bg-red-500/25 disabled:opacity-35 border border-red-500/40 text-red-200 font-semibold transition-colors"
                      title="Cut the 2nd+ checked shapes out of the 1st checked shape"
                    >
                      Subtract
                    </button>
                    <button
                      type="button"
                      disabled={checkedShapeIds.length < 2}
                      onClick={() => handleShapeBuilderOp('exclude')}
                      className="py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 border border-zinc-700 text-zinc-200 font-semibold transition-colors"
                      title="Create a hollow ring / cutout where shapes overlap"
                    >
                      Ring / XOR
                    </button>
                  </div>
                </div>
              </div>

              {/* Base Artwork Scale & Position Inspector (when Base Artwork is selected) */}
              {!selectedOverlay && (
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Move className="w-3.5 h-3.5" />
                      Base Artwork (Drag on Artboard)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSettings((prev) => ({ ...prev, artXPct: 50 }))}
                        className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        title="Center Horizontally"
                      >
                        <AlignCenterHorizontal className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettings((prev) => ({ ...prev, artYPct: 50 }))}
                        className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        title="Center Vertically"
                      >
                        <AlignCenterVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <SliderNumber
                    label="Artwork Scale"
                    value={Math.round(settings.artScale * 100)}
                    min={20}
                    max={150}
                    step={2}
                    unit="%"
                    onChange={(pct) => updateSetting('artScale', pct / 100)}
                  />
                </div>
              )}

              {/* Selected Overlay Inspector */}
              {selectedOverlay && (
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Move className="w-3.5 h-3.5" />
                      Edit Selected (Drag on Artboard)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateSelectedOverlay({ xPct: 50 })}
                        className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        title="Center Horizontally"
                      >
                        <AlignCenterHorizontal className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSelectedOverlay({ yPct: 50 })}
                        className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        title="Center Vertically"
                      >
                        <AlignCenterVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Layer Assignment: Engrave Fill / Outline / Cut (for text & shapes) */}
                  {selectedOverlay.kind !== 'image' && (
                    <div className="grid grid-cols-3 gap-1 text-[11px]">
                      {(
                        [
                          ['engrave-fill', 'Engrave Fill'],
                          ['engrave-outline', 'Engrave Line'],
                          ['cut', 'Cut (#FF0000)'],
                        ] as [OverlayLayer, string][]
                      ).map(([ly, label]) => (
                        <button
                          key={ly}
                          type="button"
                          onClick={() => updateSelectedOverlay({ layer: ly })}
                          className={`py-1 px-1.5 rounded-md border font-medium transition-colors ${selectedOverlay.layer === ly
                              ? ly === 'cut'
                                ? 'bg-red-500/20 border-red-500 text-red-300'
                                : 'bg-zinc-700 border-zinc-500 text-white'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                            }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedOverlay.kind === 'image' ? (
                    <div className="space-y-2.5">
                      <SliderNumber
                        label="Clipart Width"
                        value={selectedOverlay.widthIn}
                        min={0.25}
                        max={Math.max(4, settings.widthIn)}
                        step={0.05}
                        decimals={2}
                        unit='"'
                        onChange={(w) =>
                          updateSelectedOverlay({
                            widthIn: w,
                            heightIn: Number((w / selectedOverlay.aspect).toFixed(2)),
                          })
                        }
                      />
                      <SliderNumber
                        label="Rotation"
                        value={selectedOverlay.rotationDeg ?? 0}
                        min={-180}
                        max={180}
                        step={1}
                        unit="°"
                        onChange={(v) => updateSelectedOverlay({ rotationDeg: v })}
                      />
                    </div>
                  ) : selectedOverlay.kind === 'text' ? (
                    <div className="space-y-2.5">
                      <textarea
                        rows={2}
                        value={selectedOverlay.text}
                        onChange={(e) => updateSelectedOverlay({ text: e.target.value })}
                        placeholder="Type sign text (press Enter for multi-line)"
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none resize-y"
                      />

                      {/* Font Library Actions: Load Windows Fonts + Upload Custom .ttf/.otf */}
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => void handleLoadSystemFonts(false)}
                          className="py-1 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-medium transition-colors"
                          title="Load all fonts installed on your Windows PC (Chrome/Edge)"
                        >
                          {localFontsLoaded ? '✓ Windows Fonts' : 'Load PC Fonts'}
                        </button>
                        <button
                          type="button"
                          onClick={() => fontInputRef.current?.click()}
                          className="py-1 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-amber-300 font-medium transition-colors"
                          title="Upload any .ttf, .otf, or .woff font file"
                        >
                          + Upload .ttf/.otf
                        </button>
                        <input
                          ref={fontInputRef}
                          type="file"
                          accept=".ttf,.otf,.woff"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadFont(f);
                            e.target.value = '';
                          }}
                        />
                      </div>

                      {fonts.length > 10 && (
                        <input
                          type="text"
                          value={fontSearch}
                          onChange={(e) => setFontSearch(e.target.value)}
                          placeholder={`Search ${fonts.length} fonts...`}
                          className="w-full rounded-md bg-zinc-950 border border-zinc-800 px-2 py-1 text-[11px] text-zinc-200 focus:border-amber-500 focus:outline-none"
                        />
                      )}

                      <select
                        value={selectedOverlay.fontId}
                        onChange={(e) => void handleSelectFont(e.target.value)}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1.5 text-xs text-zinc-200"
                      >
                        {filteredFonts.slice(0, 250).map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>

                      {fontNotice && <p className="text-[10px] text-emerald-400">{fontNotice}</p>}

                      {/* Convert Text to Vector Outlines Checkbox */}
                      <div className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1">
                        <label className="flex items-center gap-2 text-[11px] text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settings.textAsOutlines}
                            onChange={(e) => updateSetting('textAsOutlines', e.target.checked)}
                            className="rounded accent-amber-500"
                          />
                          Export text as vector outlines (paths)
                        </label>
                        {settings.textAsOutlines && (
                          <p className="text-[10px] text-zinc-400 leading-snug">
                            {selectedTextHasOutlines ? (
                              <span className="text-emerald-400">
                                ✓ True Bezier &lt;path&gt; outlines active — ready to cut/engrave with no font needed!
                              </span>
                            ) : (
                              <span>
                                Click <strong>Load PC Fonts</strong> (or <strong>+ Upload .ttf</strong>) and pick a font
                                to convert to exact Bezier paths, or press <code>Ctrl+Shift+O</code> in Illustrator.
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      <SliderNumber
                        label="Text Height"
                        value={selectedOverlay.fontSizeIn}
                        min={0.15}
                        max={6.0}
                        step={0.05}
                        decimals={2}
                        unit='"'
                        onChange={(v) => updateSelectedOverlay({ fontSizeIn: v })}
                      />
                      <SliderNumber
                        label="Letter Spacing"
                        value={selectedOverlay.letterSpacing}
                        min={0}
                        max={30}
                        step={1}
                        onChange={(v) => updateSelectedOverlay({ letterSpacing: v })}
                      />
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-zinc-400">Arch / Curve Text</span>
                          {(selectedOverlay.curvePct ?? 0) !== 0 && (
                            <button
                              type="button"
                              onClick={() => updateSelectedOverlay({ curvePct: 0 })}
                              className="text-[10px] text-amber-400 hover:text-amber-300 underline"
                            >
                              Straighten
                            </button>
                          )}
                        </div>
                        <SliderNumber
                          label="Curve (-Bottom / +Top)"
                          value={selectedOverlay.curvePct ?? 0}
                          min={-100}
                          max={100}
                          step={2}
                          unit="%"
                          onChange={(v) => updateSelectedOverlay({ curvePct: v })}
                        />
                      </div>
                      {selectedOverlay.text.includes('\n') && (
                        <SliderNumber
                          label="Line Spacing"
                          value={selectedOverlay.lineHeight ?? 1.2}
                          min={0.85}
                          max={2.0}
                          step={0.05}
                          decimals={2}
                          unit="×"
                          onChange={(v) => updateSelectedOverlay({ lineHeight: v })}
                        />
                      )}
                      <SliderNumber
                        label="Rotation"
                        value={selectedOverlay.rotationDeg ?? 0}
                        min={-180}
                        max={180}
                        step={1}
                        unit="°"
                        onChange={(v) => updateSelectedOverlay({ rotationDeg: v })}
                      />
                    </div>
                  ) : selectedOverlay.kind === 'stroke' ? (
                    <div className="space-y-2.5">
                      {selectedOverlay.layer === 'engrave-outline' && (
                        <SliderNumber
                          label="Line Thickness"
                          value={selectedOverlay.strokeWidthPt}
                          min={0.5}
                          max={24}
                          step={0.5}
                          decimals={1}
                          unit="pt"
                          onChange={(v) => updateSelectedOverlay({ strokeWidthPt: v })}
                        />
                      )}
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedOverlay.closed)}
                          onChange={(e) => updateSelectedOverlay({ closed: e.target.checked })}
                          className="rounded accent-amber-500"
                        />
                        Close drawing loop
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {(selectedOverlay.kind === 'path' || selectedOverlay.shape !== 'divider') && (
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedOverlay.lockRatio)}
                              onChange={(e) => {
                                const lock = e.target.checked;
                                // If locking a circle, snap it back to a perfect circle right away!
                                if (lock && selectedOverlay.kind === 'shape' && selectedOverlay.shape === 'circle') {
                                  updateSelectedOverlay({ lockRatio: true, heightIn: selectedOverlay.widthIn });
                                } else {
                                  updateSelectedOverlay({ lockRatio: lock });
                                }
                              }}
                              className="rounded accent-amber-500"
                            />
                            Lock proportions (keep round)
                          </label>
                          {selectedOverlay.widthIn !== selectedOverlay.heightIn && (
                            <button
                              type="button"
                              onClick={() => updateSelectedOverlay({ heightIn: selectedOverlay.widthIn })}
                              className="text-[10px] text-amber-400 hover:text-amber-300 underline"
                              title="Make Height equal Width"
                            >
                              1:1 Square
                            </button>
                          )}
                        </div>
                      )}
                      <SliderNumber
                        label={selectedOverlay.lockRatio && selectedOverlay.kind === 'shape' && selectedOverlay.shape === 'circle' ? 'Diameter' : 'Width'}
                        value={selectedOverlay.widthIn}
                        min={0.1}
                        max={Math.max(4, settings.widthIn)}
                        step={0.05}
                        decimals={2}
                        unit='"'
                        onChange={(v) => {
                          if (selectedOverlay.lockRatio && selectedOverlay.widthIn > 0) {
                            const ratio = selectedOverlay.heightIn / selectedOverlay.widthIn;
                            updateSelectedOverlay({ widthIn: v, heightIn: Number((v * ratio).toFixed(3)) });
                          } else {
                            updateSelectedOverlay({ widthIn: v });
                          }
                        }}
                      />
                      {(selectedOverlay.kind === 'path' || selectedOverlay.shape !== 'divider') && (
                        <SliderNumber
                          label="Height"
                          value={selectedOverlay.heightIn}
                          min={0.1}
                          max={Math.max(4, settings.heightIn)}
                          step={0.05}
                          decimals={2}
                          unit='"'
                          onChange={(v) => {
                            if (selectedOverlay.lockRatio && selectedOverlay.heightIn > 0) {
                              const ratio = selectedOverlay.widthIn / selectedOverlay.heightIn;
                              updateSelectedOverlay({ heightIn: v, widthIn: Number((v * ratio).toFixed(3)) });
                            } else {
                              updateSelectedOverlay({ heightIn: v });
                            }
                          }}
                        />
                      )}
                      {selectedOverlay.layer === 'engrave-outline' && (
                        <SliderNumber
                          label="Line Thickness"
                          value={selectedOverlay.strokeWidthPt}
                          min={0.5}
                          max={24}
                          step={0.5}
                          decimals={1}
                          unit="pt"
                          onChange={(v) => updateSelectedOverlay({ strokeWidthPt: v })}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : leftTab === 'upload' ? (
            <div className="space-y-4">
              {/* Drag & Drop / Paste Zone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-zinc-700 hover:border-amber-500/70 rounded-xl p-6 text-center cursor-pointer bg-zinc-900/60 hover:bg-zinc-900 transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
                <ImageIcon className="w-8 h-8 text-amber-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-zinc-200">Drop a photo or click to upload</p>
                <p className="text-xs text-zinc-400 mt-1">
                  PNG, JPG, WebP, SVG — or press{' '}
                  <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-200 font-mono text-[11px]">
                    Ctrl+V
                  </kbd>{' '}
                  anywhere to paste!
                </p>
              </div>

              {pasteBanner && (
                <div className="text-xs bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 px-3 py-2 rounded-lg">
                  Pasted image from clipboard!
                </div>
              )}

              {/* Quick Photo Engraving Presets */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Quick Start for Uploaded Photos
                </p>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        mode: 'vector',
                        threshold: 145,
                        despeckle: 6,
                        simplify: 1.1,
                      }))
                    }
                    className="text-left p-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
                  >
                    <div className="text-xs font-semibold text-zinc-100">Logo / Clipart → Crisp Vector</div>
                    <div className="text-[11px] text-zinc-400">Clean B&amp;W paths for signs, text &amp; graphics</div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        mode: 'photo-sketch',
                        threshold: 115,
                        contrast: 25,
                        edgeStrength: 60,
                        despeckle: 4,
                      }))
                    }
                    className="text-left p-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
                  >
                    <div className="text-xs font-semibold text-zinc-100">Color Photo → Vector Sketch</div>
                    <div className="text-[11px] text-zinc-400">Extracts edges &amp; shadows into vector paths</div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        mode: 'photo-dither',
                        brightness: 5,
                        contrast: 12,
                        gamma: 1.45,
                        sharpen: 50,
                        ditherAlgo: 'stucki',
                        ditherDpi: 200,
                        invert: false,
                      }))
                    }
                    className="text-left p-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
                  >
                    <div className="text-xs font-semibold text-zinc-100">Color Photo → Laser Dither (Wood)</div>
                    <div className="text-[11px] text-zinc-400">High-DPI Stucki/Atkinson halftone with shadow lift &amp; sharpen</div>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleBlankCanvas}
                className="w-full py-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
              >
                Clear Base Image (Blank Canvas)
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Target Size Selector for AI Prompt (ensures exact aspect ratio & proportions) */}
              <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-200">1. Target Sign / Piece Size</span>
                    <span className="text-[10px] font-mono text-amber-300">
                      {describeTargetSize(settings.widthIn, settings.heightIn).ratioLabel}{' '}
                      {describeTargetSize(settings.widthIn, settings.heightIn).orientation}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Width (in)</label>
                      <NumericInput
                        min={0.5}
                        max={48}
                        decimals={2}
                        value={settings.widthIn}
                        onChange={(v) => setSettings((p) => ({ ...p, widthIn: v, lockAspect: false }))}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-xs font-mono text-zinc-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Height (in)</label>
                      <NumericInput
                        min={0.5}
                        max={48}
                        decimals={2}
                        value={settings.heightIn}
                        onChange={(v) => setSettings((p) => ({ ...p, heightIn: v, lockAspect: false }))}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-xs font-mono text-zinc-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    {(
                      [
                        ['3.5"×3.5" Ornament', 3.5, 3.5],
                        ['12"×6" Sign', 12, 6],
                        ['18"×12" Max C180', 18, 12],
                        ['24"×10" Cabin Sign', 24, 10],
                      ] as const
                    ).map(([label, w, h]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setSettings((p) => ({ ...p, widthIn: w, heightIn: h, lockAspect: false }))}
                        className={`py-1 px-1.5 rounded-md border font-medium transition-colors cursor-pointer ${
                          settings.widthIn === w && settings.heightIn === h
                            ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  2. Describe Your Artwork
                </label>
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. howling wolf inside a pine forest oval badge"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 focus:border-amber-500 focus:outline-none p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Laser Style Preset
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {LASER_STYLE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setStylePreset(p.id)}
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${stylePreset === p.id
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                    >
                      <div className="font-semibold">{p.label}</div>
                      <div className="text-[11px] text-zinc-400">{p.description}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 100% Free Workflow using user's existing Google AI Pro subscription or Recraft free tier */}
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-400">Free Workflow</span>
                  <div className="flex items-center gap-2.5">
                    <a
                      href="https://gemini.google.com"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-zinc-400 hover:text-amber-400 inline-flex items-center gap-0.5"
                    >
                      Gemini <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://www.recraft.ai"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-zinc-400 hover:text-amber-400 inline-flex items-center gap-0.5"
                    >
                      Recraft <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Copy the laser-optimized prompt below, paste it into your Gemini chat, right-click →{' '}
                  <strong className="text-zinc-200">Copy Image</strong>, then press{' '}
                  <strong className="text-zinc-200">Ctrl+V</strong> here!
                </p>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 border border-zinc-700 transition-colors"
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied Laser Prompt!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Optimized Prompt for Gemini
                    </>
                  )}
                </button>
              </div>

              {/* Optional Direct Gemini API Generation */}
              <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowApiPanel((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    Optional: Direct Gemini API Key
                  </span>
                  <span className="text-[11px] text-zinc-500">{showApiPanel ? 'Hide' : 'Configure'}</span>
                </button>

                {showApiPanel && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => handleSaveApiKey(e.target.value)}
                      placeholder="AIza... (saved locally in this browser)"
                      className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleGenerateApi}
                      className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      {isGenerating ? 'Generating...' : 'Generate Directly with API'}
                    </button>
                    {aiError && <p className="text-[11px] text-red-400">{aiError}</p>}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* CENTER PANEL: Live Artboard Preview (Shown first on mobile!) */}
        <main className="order-first lg:order-none lg:col-span-6 min-w-0 p-3 sm:p-4 flex flex-col gap-2.5 bg-zinc-950 min-h-[380px]">
          {/* Artboard Interactive Tool Bar: Move | Draw | Eraser | Cutout (Works with Mouse, Finger & iPad Stylus) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px]">
              {(
                [
                  ['move', 'Move', Move],
                  ['draw', 'Draw', Pencil],
                  ['eraser', 'Eraser', Eraser],
                  ['cutout', 'Cutout', Lasso],
                ] as const
              ).map(([toolId, label, Icon]) => (
                <button
                  key={toolId}
                  type="button"
                  onClick={() => setArtboardTool(toolId)}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    artboardTool === toolId
                      ? toolId === 'cutout'
                        ? 'bg-red-500/20 text-red-300 shadow'
                        : 'bg-amber-500 text-zinc-950 shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* Preview Theme + Zoom */}
            <div className="flex items-center gap-1.5">
              <div className="inline-flex p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px]">
                {(
                  [
                    ['illustrator', 'Artboard'],
                    ['wood', 'Wood'],
                    ['original', 'Orig'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPreviewTheme(id)}
                    className={`px-2 py-1 rounded-md font-medium transition-colors ${
                      previewTheme === id
                        ? 'bg-zinc-800 text-white shadow'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center rounded-lg bg-zinc-900 border border-zinc-800 text-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
                  className="px-1.5 py-1 text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPct(100)}
                  className="px-1.5 py-1 font-mono text-[10px] text-zinc-200 hover:bg-zinc-800 border-x border-zinc-800 min-w-[38px] text-center"
                  title="Reset Zoom to 100%"
                >
                  {zoomPct}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomPct((z) => Math.min(400, z + 25))}
                  className="px-1.5 py-1 text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                  title="Zoom In (or Ctrl + Mouse Wheel)"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Contextual Tool Options Strip (Draw / Eraser / Cutout / Photo Zoom) */}
          {artboardTool === 'draw' && (
            <div className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-lg bg-zinc-900/90 border border-amber-500/30 text-[11px]">
              <span className="text-amber-300 font-semibold">Freehand Draw:</span>
              <div className="inline-flex rounded-md bg-zinc-950 border border-zinc-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setDrawLayer('engrave-outline')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    drawLayer === 'engrave-outline' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                  }`}
                >
                  Engrave (#000)
                </button>
                <button
                  type="button"
                  onClick={() => setDrawLayer('cut')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    drawLayer === 'cut' ? 'bg-red-500/25 text-red-300' : 'text-zinc-400'
                  }`}
                >
                  Cut (#FF0000)
                </button>
              </div>
              {drawLayer === 'engrave-outline' && (
                <label className="flex items-center gap-1.5 text-zinc-300">
                  <span>Thickness</span>
                  <input
                    type="range"
                    min={1}
                    max={14}
                    step={0.5}
                    value={drawStrokePt}
                    onChange={(e) => setDrawStrokePt(Number(e.target.value))}
                    className="w-20"
                  />
                  <span className="font-mono text-zinc-400">{drawStrokePt}pt</span>
                </label>
              )}
              <span className="text-zinc-500 ml-auto hidden sm:inline">Draw with mouse, finger, or Apple Pencil</span>
            </div>
          )}

          {artboardTool === 'eraser' && (
            <div className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-lg bg-zinc-900/90 border border-sky-500/30 text-[11px]">
              <span className="text-sky-300 font-semibold">Background Eraser:</span>
              <label className="flex items-center gap-1.5 text-zinc-300">
                <span>Brush</span>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  value={eraserRadiusPct}
                  onChange={(e) => setEraserRadiusPct(Number(e.target.value))}
                  className="w-20"
                />
                <span className="font-mono text-zinc-400">{eraserRadiusPct}%</span>
              </label>
              {(settings.eraserStrokes?.length || 0) > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        eraserStrokes: (prev.eraserStrokes || []).slice(0, -1),
                      }))
                    }
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700"
                  >
                    Undo Erase
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, eraserStrokes: [] }))}
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-300 border border-zinc-700"
                  >
                    Clear All
                  </button>
                </>
              )}
              <span className="text-zinc-500 ml-auto hidden sm:inline">Brush over dark skies or backgrounds</span>
            </div>
          )}

          {artboardTool === 'cutout' && (
            <div className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-lg bg-zinc-900/90 border border-red-500/40 text-[11px]">
              <span className="text-red-300 font-semibold">Cutout Lasso:</span>
              <span className="text-zinc-300">
                Trace around the people/subject with your mouse or finger — release to auto-cutout with a red offset &amp; hanging loop!
              </span>
              {settings.cutoutPolygon && settings.cutoutPolygon.length >= 3 && (
                <button
                  type="button"
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      cutoutPolygon: null,
                      cutMode: prev.cutMode === 'custom-cutout' ? 'ornament-ring' : prev.cutMode,
                    }))
                  }
                  className="ml-auto px-2 py-0.5 rounded bg-zinc-800 hover:bg-red-500/20 text-red-300 border border-zinc-700"
                >
                  Clear Cutout
                </button>
              )}
            </div>
          )}

          {artboardTool === 'move' && imageSrc !== BLANK_CANVAS_URL && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-zinc-900/60 border border-zinc-800/80 text-[11px] text-zinc-400">
              <span>Drag artboard to pan photo • Zoom photo inside frame:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSettings((p) => ({ ...p, artScale: Number(Math.max(0.25, p.artScale - 0.1).toFixed(2)) }))
                  }
                  className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-bold"
                >
                  −
                </button>
                <span className="font-mono text-zinc-200 min-w-[38px] text-center">
                  {Math.round(settings.artScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSettings((p) => ({ ...p, artScale: Number(Math.min(3.0, p.artScale + 0.1).toFixed(2)) }))
                  }
                  className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-bold"
                >
                  +
                </button>
              </div>
            </div>
          )}

          {exceedsBed && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Current size ({settings.widthIn}&quot; × {settings.heightIn}&quot;) exceeds the GCC C180 bed (
                <strong>18&quot; × 12&quot;</strong>) — great for CNC/large signs or multi-piece tiling.
              </span>
            </div>
          )}

          {/* Canvas Frame (Scrollable when zoomed in, supports Ctrl + Mouse Wheel zoom on artboard only) */}
          <div
            ref={canvasFrameRef}
            className={`flex-1 min-w-0 max-h-[calc(100vh-185px)] rounded-xl border border-zinc-800 bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:16px_16px] flex p-4 overflow-auto relative ${zoomPct > 100 ? 'items-start justify-start' : 'items-center justify-center'
              }`}
          >
            {previewTheme === 'original' ? (
              <img
                src={imageSrc}
                alt="Original input"
                className="max-w-full max-h-[540px] object-contain rounded-lg shadow-2xl bg-white"
              />
            ) : result ? (
              <div
                className="flex flex-col shrink-0 transition-[width] duration-75"
                style={{ width: zoomPct === 100 ? 'min(100%, 780px)' : `${Math.round(7.4 * zoomPct)}px` }}
              >
                {/* Top Physical Inch Ruler */}
                <div className="flex items-end pl-6 pb-1 select-none">
                  <div className="w-full relative h-4 border-b border-zinc-700/80">
                    {Array.from({ length: Math.floor(settings.widthIn) + 1 }).map((_, inch) => {
                      const pct = (inch / settings.widthIn) * 100;
                      if (pct > 100) return null;
                      return (
                        <div
                          key={inch}
                          className="absolute bottom-0 flex flex-col items-center -translate-x-1/2"
                          style={{ left: `${pct}%` }}
                        >
                          <span className="text-[9px] font-mono text-zinc-500 leading-none mb-0.5">{inch}&quot;</span>
                          <div className="w-px h-1.5 bg-zinc-600" />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-stretch">
                  {/* Left Physical Inch Ruler */}
                  <div className="w-6 pr-1 relative border-r border-zinc-700/80 select-none">
                    {Array.from({ length: Math.floor(settings.heightIn) + 1 }).map((_, inch) => {
                      const pct = (inch / settings.heightIn) * 100;
                      if (pct > 100) return null;
                      return (
                        <div
                          key={inch}
                          className="absolute right-0 flex items-center -translate-y-1/2"
                          style={{ top: `${pct}%` }}
                        >
                          <span className="text-[9px] font-mono text-zinc-500 leading-none mr-0.5">{inch}&quot;</span>
                          <div className="h-px w-1.5 bg-zinc-600" />
                        </div>
                      );
                    })}
                  </div>

                  {/* Interactive Artboard (Touch + Mouse + Apple Pencil ready) */}
                  <div
                    ref={artboardRef}
                    onPointerDown={handleArtboardPointerDown}
                    onPointerMove={handleArtboardPointerMove}
                    onPointerUp={handleArtboardPointerUp}
                    onPointerCancel={handleArtboardPointerUp}
                    className={`flex-1 rounded-lg shadow-2xl overflow-hidden border border-zinc-700 transition-colors select-none touch-none relative ${
                      artboardTool === 'move' ? 'cursor-move' : 'cursor-crosshair'
                    }`}
                    style={{
                      aspectRatio: `${settings.widthIn} / ${settings.heightIn}`,
                      background:
                        previewTheme === 'wood'
                          ? 'linear-gradient(180deg, #cf9d68 0%, #bd8650 50%, #b17943 100%)'
                          : '#FFFFFF',
                    }}
                  >
                    <div
                      className={`w-full h-full pointer-events-none ${previewTheme === 'wood' ? 'mix-blend-multiply opacity-85' : ''
                        }`}
                      dangerouslySetInnerHTML={{ __html: result.previewSvg }}
                    />
                    {/* Live 60fps Stroke / Eraser / Cutout Lasso Preview Overlay */}
                    {livePoints.length > 0 && (
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        {artboardTool === 'cutout' ? (
                          <polygon
                            points={livePoints.map(([x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' ')}
                            fill="rgba(239, 68, 68, 0.14)"
                            stroke="#ef4444"
                            strokeWidth="0.6"
                            strokeDasharray="1.8 1.2"
                            strokeLinejoin="round"
                          />
                        ) : (
                          <polyline
                            points={livePoints.map(([x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' ')}
                            fill="none"
                            stroke={
                              artboardTool === 'eraser'
                                ? 'rgba(56, 189, 248, 0.7)'
                                : drawLayer === 'cut'
                                ? '#ef4444'
                                : '#111111'
                            }
                            strokeWidth={
                              artboardTool === 'eraser'
                                ? String(Math.max(1.5, eraserRadiusPct * 2))
                                : String(Math.max(0.45, drawStrokePt * 0.25))
                            }
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                      </svg>
                    )}
                    {/* Center Snap Alignment Guides */}
                    {snapGuide.x && (
                      <div className="absolute inset-y-0 left-1/2 w-px bg-amber-400/90 pointer-events-none shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
                    )}
                    {snapGuide.y && (
                      <div className="absolute inset-x-0 top-1/2 h-px bg-amber-400/90 pointer-events-none shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">Processing preview...</p>
            )}
          </div>

          {/* Footer Spec Note */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 px-1">
            <span>
              Red cutline is thickened on-screen so you can see it; exported SVG uses exact{' '}
              <code className="text-red-400">0.001in (0.072pt)</code> hairline stroke for Illustrator &amp; GCC C180.
            </span>
            <span>Layers: &lt;Engrave&gt; + &lt;Cut&gt;</span>
          </div>
        </main>

        {/* RIGHT PANEL: Engrave, Cutline & Size Controls */}
        <aside
          className={`${
            mobilePanel === 'right' ? 'block' : 'hidden lg:block'
          } lg:col-span-3 border-t lg:border-t-0 lg:border-l border-zinc-800 bg-zinc-900/50 p-4 space-y-5 overflow-y-auto`}
        >
          {/* Quick Photo Ornament & People Cutout Actions */}
          <section className="space-y-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <CircleDot className="w-3.5 h-3.5" />
                Quick Ornament Makers
              </div>
              {originalBeforeBgRemove && (
                <button
                  type="button"
                  onClick={handleRestoreOriginalPhoto}
                  className="text-[10px] text-zinc-300 hover:text-white underline cursor-pointer"
                >
                  Restore Photo
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={isAiRemovingBg || imageSrc === BLANK_CANVAS_URL}
              onClick={() => void handleAiCutoutPeople()}
              className="w-full py-2 px-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-45 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5 shadow-md transition-colors cursor-pointer"
            >
              {isAiRemovingBg ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  AI Detecting People...
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  1-Click AI Cutout People
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleAiLineArt}
              disabled={isAiLineArt || isAiRemovingBg || (Boolean(apiKey.trim()) && imageSrc === BLANK_CANVAS_URL)}
              className="w-full py-2 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-amber-500/50 text-amber-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              title={
                apiKey.trim()
                  ? 'Convert your uploaded photo into crisp black-ink line art on pure white using Gemini'
                  : 'Copy proven line-art prompt, open Gemini chat, and prep Line Art (No Dither) mode for Ctrl+V'
              }
            >
              {isAiLineArt ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Drawing AI Line Art...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {apiKey.trim() ? '1-Click AI Line Art (No Dither)' : 'Copy Line-Art Prompt + Open Gemini'}
                </>
              )}
            </button>
            {aiBgStatus && (
              <p className="text-[10px] text-amber-200/90 leading-snug">{aiBgStatus}</p>
            )}
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={applyPhotoOrnamentPreset}
                className={`py-1.5 px-2 rounded-lg border font-semibold transition-colors cursor-pointer ${
                  settings.cutMode === 'ornament-ring'
                    ? 'bg-amber-500/25 text-amber-200 border-amber-400 shadow'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                }`}
              >
                Framed Ornament
              </button>
              <button
                type="button"
                onClick={applyPeopleCutoutPreset}
                className={`py-1.5 px-2 rounded-lg border font-semibold transition-colors cursor-pointer ${
                  settings.cutMode === 'custom-cutout' || artboardTool === 'cutout'
                    ? 'bg-red-500/25 text-red-200 border-red-500/60 shadow'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                }`}
              >
                Freehand Lasso
              </button>
            </div>
          </section>

          {/* Section 1: Engrave Processing */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-200">
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              1. Engrave Layer (#000000)
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px]">
              {(
                [
                  ['line-art', 'Line Art (No Dither)'],
                  ['photo-dither', 'Photo Dither'],
                  ['vector', 'B&W Vector'],
                  ['photo-sketch', 'Photo Sketch'],
                ] as [ProcessingMode, string][]
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      mode: m,
                      ...(m === 'photo-dither' && prev.gamma === 1.0 ? { gamma: 1.4, sharpen: 50 } : {}),
                      ...(m === 'line-art' && prev.threshold <= 160 ? { threshold: 210 } : {}),
                    }))
                  }
                  className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${settings.mode === m
                    ? 'bg-zinc-800 text-amber-400 shadow'
                    : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {settings.mode === 'line-art' && (
              <div className="space-y-2 p-2.5 rounded-lg bg-zinc-900/90 border border-amber-500/25">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-zinc-300 font-medium">Laser DPI (Crisp 1-Bit)</label>
                  <select
                    value={settings.ditherDpi}
                    onChange={(e) => updateSetting('ditherDpi', Number(e.target.value))}
                    className="bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-200"
                  >
                    <option value={150}>150 DPI (Fast)</option>
                    <option value={200}>200 DPI (Wood)</option>
                    <option value={250}>250 DPI (Fine)</option>
                    <option value={300}>300 DPI (Ultra)</option>
                    <option value={400}>400 DPI (Crisp)</option>
                    <option value={500}>500 DPI (Smooth)</option>
                  </select>
                </div>
                <p className="text-[10px] text-zinc-400 leading-snug">
                  Pure solid black ink on transparent background — zero halftone dots, keeps fine faces, hair &amp; clothing details sharp.
                </p>
              </div>
            )}

            {settings.mode === 'photo-dither' && (
              <div className="space-y-2.5 p-2.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Dither Style</label>
                    <select
                      value={settings.ditherAlgo}
                      onChange={(e) => updateSetting('ditherAlgo', e.target.value as DitherAlgo)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-200"
                    >
                      <option value="stucki">Stucki (Best Wood)</option>
                      <option value="atkinson">Atkinson (Portraits)</option>
                      <option value="jarvis">Jarvis (Smooth)</option>
                      <option value="floyd">Floyd-Steinberg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Laser DPI</label>
                    <select
                      value={settings.ditherDpi}
                      onChange={(e) => updateSetting('ditherDpi', Number(e.target.value))}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-200"
                    >
                      <option value={150}>150 DPI (Fast)</option>
                      <option value={200}>200 DPI (Wood)</option>
                      <option value={250}>250 DPI (Fine)</option>
                      <option value={300}>300 DPI (Ultra)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Brightness</span>
                    <span className="font-mono text-zinc-200">{settings.brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={settings.brightness}
                    onChange={(e) => updateSetting('brightness', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                {/* Collapsible Advanced Photo Tuning (de-clutters default view) */}
                <button
                  type="button"
                  onClick={() => setShowAdvancedEngrave((v) => !v)}
                  className="w-full pt-1.5 border-t border-zinc-800 flex items-center justify-between text-[11px] font-semibold text-zinc-400 hover:text-zinc-200"
                >
                  <span>Advanced Photo Tuning (Gamma, Sharpen, Vignette)</span>
                  {showAdvancedEngrave ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {showAdvancedEngrave && (
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-400">Shadow Lift (Gamma)</span>
                        <span className="font-mono text-amber-300">{settings.gamma.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={2.4}
                        step={0.05}
                        value={settings.gamma}
                        onChange={(e) => updateSetting('gamma', Number(e.target.value))}
                        className="w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-400">Edge Sharpen</span>
                        <span className="font-mono text-zinc-200">{settings.sharpen}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={settings.sharpen}
                        onChange={(e) => updateSetting('sharpen', Number(e.target.value))}
                        className="w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-400">Clean Sky (White Cutoff)</span>
                        <span className="font-mono text-zinc-200">{settings.whitePoint}</span>
                      </div>
                      <input
                        type="range"
                        min={180}
                        max={255}
                        value={settings.whitePoint}
                        onChange={(e) => updateSetting('whitePoint', Number(e.target.value))}
                        className="w-full"
                      />
                    </div>

                    {/* Soft Vignette / Photo Frame Mask */}
                    <div className="pt-1 border-t border-zinc-800 space-y-2">
                      <span className="text-[11px] font-semibold text-zinc-300 block">Soft Vignette Fade</span>
                      <div className="grid grid-cols-4 gap-1 text-[10px]">
                        {(
                          [
                            ['none', 'None'],
                            ['oval', 'Oval'],
                            ['circle', 'Circle'],
                            ['rounded', 'Soft Box'],
                          ] as [PhotoMask, string][]
                        ).map(([pm, label]) => (
                          <button
                            key={pm}
                            type="button"
                            onClick={() => updateSetting('photoMask', pm)}
                            className={`py-1 rounded-md border font-medium transition-colors ${settings.photoMask === pm
                                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                              }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {settings.photoMask !== 'none' && (
                        <div>
                          <div className="flex justify-between text-[11px] mb-0.5">
                            <span className="text-zinc-400">Edge Feather</span>
                            <span className="font-mono text-zinc-200">{settings.maskFeather}%</span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={40}
                            value={settings.maskFeather}
                            onChange={(e) => updateSetting('maskFeather', Number(e.target.value))}
                            className="w-full"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {settings.mode !== 'photo-dither' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">
                    {settings.mode === 'line-art' ? 'Line Darkness (Threshold)' : 'B&W Threshold'}
                  </span>
                  <span className="font-mono text-zinc-200">{settings.threshold}</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={248}
                  value={settings.threshold}
                  onChange={(e) => updateSetting('threshold', Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-zinc-400">Contrast</span>
                <span className="font-mono text-zinc-200">{settings.contrast}</span>
              </div>
              <input
                type="range"
                min={-60}
                max={80}
                value={settings.contrast}
                onChange={(e) => updateSetting('contrast', Number(e.target.value))}
                className="w-full"
              />
            </div>

            {settings.mode === 'photo-sketch' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-zinc-400">Edge Detail</span>
                  <span className="font-mono text-zinc-200">{settings.edgeStrength}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={95}
                  value={settings.edgeStrength}
                  onChange={(e) => updateSetting('edgeStrength', Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}

            {settings.mode !== 'photo-dither' && settings.mode !== 'line-art' && (
              <>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Despeckle (Remove Noise)</span>
                    <span className="font-mono text-zinc-200">{settings.despeckle}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    value={settings.despeckle}
                    onChange={(e) => updateSetting('despeckle', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Path Simplification</span>
                    <span className="font-mono text-zinc-200">{settings.simplify.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={3.5}
                    step={0.1}
                    value={settings.simplify}
                    onChange={(e) => updateSetting('simplify', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Curve Smoothing</span>
                    <span className="font-mono text-zinc-200">{settings.smoothness}×</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={settings.smoothness}
                    onChange={(e) => updateSetting('smoothness', Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={settings.invert}
                onChange={(e) => updateSetting('invert', e.target.checked)}
                className="rounded accent-amber-500"
              />
              Invert Black / White (for dark slate or acrylic)
            </label>
          </section>

          <hr className="border-zinc-800" />

          {/* Section 2: Cut Line (#FF0000 0.001") */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-400">
              <Scissors className="w-3.5 h-3.5" />
              2. Cut Layer (#FF0000 • 0.001&quot;)
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  ['ornament-ring', 'Ornament'],
                  ['custom-cutout', 'Cutout'],
                  ['contour', 'Auto Contour'],
                  ['rounded-rect', 'Plaque'],
                  ['notched-plaque', 'Notched'],
                  ['arch', 'Arch Sign'],
                  ['circle', 'Circle'],
                  ['oval', 'Oval'],
                  ['none', 'No Cut'],
                ] as [CutMode, string][]
              ).map(([cm, label]) => (
                <button
                  key={cm}
                  type="button"
                  onClick={() => {
                    updateSetting('cutMode', cm);
                    if (cm === 'custom-cutout' && (!settings.cutoutPolygon || settings.cutoutPolygon.length < 3)) {
                      setArtboardTool('cutout');
                    }
                  }}
                  className={`py-1.5 px-2 rounded-lg border font-medium transition-colors ${settings.cutMode === cm
                    ? 'bg-red-500/15 border-red-500/60 text-red-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {settings.cutMode === 'ornament-ring' && (
              <div className="space-y-2 p-2.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
                <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.ornamentTwoLayer)}
                    onChange={(e) => updateSetting('ornamentTwoLayer', e.target.checked)}
                    className="rounded accent-red-500"
                  />
                  2-Layer Frame (include inner ring cut)
                </label>
                {settings.ornamentTwoLayer && (
                  <SliderNumber
                    label="Frame Ring Width"
                    value={settings.ornamentRingWidthIn ?? 0.25}
                    min={0.1}
                    max={0.55}
                    step={0.025}
                    decimals={3}
                    unit='"'
                    onChange={(v) => updateSetting('ornamentRingWidthIn', v)}
                  />
                )}
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.clipPhotoToCut)}
                    onChange={(e) => updateSetting('clipPhotoToCut', e.target.checked)}
                    className="rounded accent-amber-500"
                  />
                  Clip photo cleanly inside ornament frame
                </label>
              </div>
            )}

            {settings.cutMode === 'custom-cutout' && (
              <div className="space-y-2 p-2.5 rounded-lg bg-zinc-900/90 border border-zinc-800">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setArtboardTool('cutout');
                      setMobilePanel('none');
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/50 text-red-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Lasso className="w-3.5 h-3.5" />
                    {settings.cutoutPolygon && settings.cutoutPolygon.length >= 3
                      ? 'Re-Trace Around People'
                      : 'Trace Around People'}
                  </button>
                  {settings.cutoutPolygon && settings.cutoutPolygon.length >= 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, cutoutPolygon: null, cutMode: 'ornament-ring' }))
                      }
                      className="py-1.5 px-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.ornamentTab}
                    onChange={(e) => updateSetting('ornamentTab', e.target.checked)}
                    className="rounded accent-red-500"
                  />
                  Fuse Hanging Loop at Top
                </label>
              </div>
            )}

            {(settings.cutMode === 'circle' ||
              settings.cutMode === 'oval' ||
              settings.cutMode === 'rounded-rect') && (
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.clipPhotoToCut)}
                  onChange={(e) => updateSetting('clipPhotoToCut', e.target.checked)}
                  className="rounded accent-amber-500"
                />
                Clip photo inside cut shape
              </label>
            )}

            {settings.cutMode !== 'none' && settings.cutMode !== 'ornament-ring' && (
              <SliderNumber
                label={
                  settings.cutMode === 'contour' || settings.cutMode === 'custom-cutout'
                    ? 'Cutout Offset'
                    : 'Art Margin'
                }
                value={settings.cutOffsetIn}
                min={0}
                max={1.5}
                step={0.025}
                decimals={3}
                unit='"'
                onChange={(v) => updateSetting('cutOffsetIn', v)}
              />
            )}

            {settings.cutMode === 'contour' && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.cutOuterOnly}
                    onChange={(e) => updateSetting('cutOuterOnly', e.target.checked)}
                    className="rounded accent-red-500"
                  />
                  Outer contour only (ignore inner gaps)
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.ornamentTab}
                    onChange={(e) => updateSetting('ornamentTab', e.target.checked)}
                    className="rounded accent-red-500"
                  />
                  Fuse Ornament / Keychain Hanging Tab
                </label>
              </div>
            )}

            {(settings.cutMode === 'contour' || settings.cutMode === 'custom-cutout') && settings.ornamentTab && (
              <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-red-500/25 space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-zinc-300 font-medium">Hanger Position (Left ↔ Right)</span>
                    <button
                      type="button"
                      onClick={() => updateSetting('ornamentTabXPct', 50)}
                      className="font-mono text-amber-300 hover:underline cursor-pointer"
                      title="Reset to balanced center (50%)"
                    >
                      {Math.round(settings.ornamentTabXPct ?? 50)}%
                    </button>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={settings.ornamentTabXPct ?? 50}
                    onChange={(e) => updateSetting('ornamentTabXPct', Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[10px] text-zinc-400 mb-1">Outer Loop Size</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          [0.25, '1/4"'],
                          [0.3125, '5/16"'],
                          [0.375, '3/8"'],
                        ] as [number, string][]
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => updateSetting('ornamentTabOuterIn', val)}
                          className={`py-1 rounded border text-[10px] font-semibold cursor-pointer transition-colors ${
                            Math.abs((settings.ornamentTabOuterIn ?? 0.3125) - val) < 0.01
                              ? 'bg-red-500/20 border-red-500/60 text-red-200'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-400 mb-1">Hole Size</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          [0.125, '1/8"'],
                          [0.15625, '5/32"'],
                          [0.1875, '3/16"'],
                        ] as [number, string][]
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => updateSetting('holeDiameterIn', val)}
                          className={`py-1 rounded border text-[10px] font-semibold cursor-pointer transition-colors ${
                            Math.abs(settings.holeDiameterIn - val) < 0.01
                              ? 'bg-red-500/20 border-red-500/60 text-red-200'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {settings.cutMode === 'arch' && (
              <SliderNumber
                label="Arch Height (Curve Rise)"
                value={settings.archRiseIn ?? Number(Math.min(settings.widthIn * 0.5, settings.heightIn * 0.45).toFixed(2))}
                min={0.25}
                max={Number(Math.max(1, settings.heightIn * 0.85).toFixed(2))}
                step={0.1}
                decimals={2}
                unit='"'
                onChange={(v) => updateSetting('archRiseIn', v)}
              />
            )}

            {(settings.cutMode === 'rounded-rect' || settings.cutMode === 'notched-plaque') && (
              <SliderNumber
                label={settings.cutMode === 'notched-plaque' ? 'Corner Notch Size' : 'Corner Radius'}
                value={settings.cornerRadiusIn}
                min={0}
                max={2.5}
                step={0.05}
                decimals={2}
                unit='"'
                onChange={(v) => updateSetting('cornerRadiusIn', v)}
              />
            )}

            {(settings.cutMode === 'rounded-rect' ||
              settings.cutMode === 'notched-plaque' ||
              settings.cutMode === 'arch' ||
              settings.cutMode === 'circle' ||
              settings.cutMode === 'oval' ||
              settings.cutMode === 'none') && (
              <SliderNumber
                label="Inset Carved Border (0 = off)"
                value={settings.insetBorderIn ?? 0}
                min={0}
                max={1.25}
                step={0.05}
                decimals={2}
                unit='"'
                onChange={(v) => updateSetting('insetBorderIn', v)}
              />
            )}

            {/* Hanging Holes */}
            <div className="space-y-1.5 pt-1">
              <span className="text-xs text-zinc-400 block">Hanging Holes (Cut Layer)</span>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(
                  [
                    ['none', 'None'],
                    ['top-center', 'Top Center'],
                    ['top-corners', '2 Corners'],
                  ] as [HoleMode, string][]
                ).map(([hm, label]) => (
                  <button
                    key={hm}
                    type="button"
                    onClick={() => updateSetting('holeMode', hm)}
                    className={`py-1.5 rounded-lg border font-medium transition-colors ${settings.holeMode === hm
                      ? 'bg-red-500/15 border-red-500/60 text-red-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {settings.holeMode !== 'none' && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-zinc-400">Hole Diameter</span>
                  <select
                    value={settings.holeDiameterIn}
                    onChange={(e) => updateSetting('holeDiameterIn', Number(e.target.value))}
                    className="bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-xs text-zinc-200"
                  >
                    <option value={0.125}>1/8&quot; (0.125&quot;)</option>
                    <option value={0.1875}>3/16&quot; (0.1875&quot;)</option>
                    <option value={0.25}>1/4&quot; (0.250&quot;)</option>
                  </select>
                </div>
              )}
            </div>
          </section>

          <hr className="border-zinc-800" />

          {/* Section 3: Physical Size for GCC C180 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-200">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              3. Physical Size (Inches)
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Width (in)</label>
                <NumericInput
                  min={0.5}
                  max={48}
                  decimals={2}
                  value={settings.widthIn}
                  onChange={handleWidthChange}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs font-mono text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Height (in)</label>
                <NumericInput
                  min={0.5}
                  max={48}
                  decimals={2}
                  value={settings.heightIn}
                  onChange={handleHeightChange}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs font-mono text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.lockAspect}
                onChange={(e) => updateSetting('lockAspect', e.target.checked)}
                className="rounded accent-amber-500"
              />
              Lock aspect ratio
            </label>

            <button
              type="button"
              onClick={() => updateSetting('mirrorHorizontal', !settings.mirrorHorizontal)}
              className={`w-full py-1.5 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${settings.mirrorHorizontal
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                }`}
              title="Flip entire design horizontally for reverse-engraving clear cast acrylic"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              {settings.mirrorHorizontal ? 'Mirrored ON (Reverse Acrylic)' : 'Mirror Horizontal (Acrylic)'}
            </button>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={applyPhotoOrnamentPreset}
                className="py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
              >
                3.5&quot; Ornament
              </button>
              <button
                type="button"
                onClick={() => applySizePreset(12, 12, 'circle')}
                className="py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
              >
                12&quot; Door Hanger
              </button>
              <button
                type="button"
                onClick={() => applySizePreset(18, 12, 'rounded-rect')}
                className="py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
              >
                18&quot;×12&quot; Max C180
              </button>
              <button
                type="button"
                onClick={handleBlankCanvas}
                className="py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold"
              >
                24&quot;×10&quot; Cabin Sign
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* GCC C180 & Adobe Illustrator 3-Tab Help Guide Modal */}
      {showTipsModal && <HelpModal onClose={() => setShowTipsModal(false)} />}
    </div>
  );
}
