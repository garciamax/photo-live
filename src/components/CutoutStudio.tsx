import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Eraser,
  Image as ImageIcon,
  Lasso,
  Loader2,
  Paintbrush,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
  UserCheck,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  DEFAULT_RIG,
  type CharacterBlueprint,
  type JointRig,
  type Point2D,
} from '../types';
import {
  aiSegmentAtPoint,
  aiSegmentPeople,
  autoRemoveOuterBackground,
  buildBlueprintFromCropped,
  magicWandRegion,
} from '../utils/cutout';
import { getSamplePhotos } from '../utils/samplePhotos';

interface CutoutStudioProps {
  open: boolean;
  initialFile?: File | null;
  onInitialFileConsumed?: () => void;
  onClose: () => void;
  onCharacterCreated: (
    bp: CharacterBlueprint,
    options: { setPhotoAsBackground?: string; keepOpen?: boolean }
  ) => void;
}

type CutoutTool = 'ai_click' | 'lasso' | 'wand_keep' | 'wand_erase' | 'brush' | 'eraser';

const JOINT_META: { key: keyof JointRig; label: string; color: string }[] = [
  { key: 'head', label: 'Голова', color: '#f43f5e' },
  { key: 'neck', label: 'Шея', color: '#fb923c' },
  { key: 'hips', label: 'Таз', color: '#facc15' },
  { key: 'leftHand', label: 'Л. рука', color: '#38bdf8' },
  { key: 'rightHand', label: 'П. рука', color: '#818cf8' },
  { key: 'leftFoot', label: 'Л. нога', color: '#34d399' },
  { key: 'rightFoot', label: 'П. нога', color: '#2dd4bf' },
];

export const CutoutStudio: React.FC<CutoutStudioProps> = ({
  open,
  initialFile,
  onInitialFileConsumed,
  onClose,
  onCharacterCreated,
}) => {
  const [step, setStep] = useState<'pick' | 'cut' | 'rig'>('pick');
  const [tool, setTool] = useState<CutoutTool>('lasso');
  const [brushSize, setBrushSize] = useState(26);
  const [tolerance, setTolerance] = useState(32);
  const [feather, setFeather] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  // Camera capture
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Source & Mask offscreen canvases
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceDataUrlRef = useRef<string>('');
  const undoStackRef = useRef<ImageData[]>([]);

  // Display canvas (Step 1)
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lassoPointsRef = useRef<Point2D[]>([]);
  const lastBrushPtRef = useRef<Point2D | null>(null);

  // Step 2 (Rigging)
  const croppedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [croppedPreviewUrl, setCroppedPreviewUrl] = useState<string>('');
  const [croppedSize, setCroppedSize] = useState<{ w: number; h: number }>({ w: 200, h: 250 });
  const [sourceNormPos, setSourceNormPos] = useState<Point2D>({ x: 0.5, y: 0.5 });
  const [charMode, setCharMode] = useState<'ragdoll' | 'whole'>('ragdoll');
  const [charName, setCharName] = useState('Персонаж');
  const [usePhotoBg, setUsePhotoBg] = useState(false);
  const [rig, setRig] = useState<JointRig>(DEFAULT_RIG);
  const draggingJointRef = useRef<keyof JointRig | null>(null);
  const rigContainerRef = useRef<HTMLDivElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [step, open]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
  }, [open, stopCamera]);

  const checkHasSelection = useCallback(() => {
    const mask = maskCanvasRef.current;
    if (!mask) {
      setHasSelection(false);
      return;
    }
    const ctx = mask.getContext('2d', { willReadFrequently: true })!;
    const data = ctx.getImageData(0, 0, mask.width, mask.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 30) {
        count++;
        if (count > 8) break;
      }
    }
    setHasSelection(count > 8);
  }, []);

  const pushUndo = useCallback(() => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const ctx = mask.getContext('2d', { willReadFrequently: true })!;
    undoStackRef.current.push(ctx.getImageData(0, 0, mask.width, mask.height));
    if (undoStackRef.current.length > 15) undoStackRef.current.shift();
    setCanUndo(undoStackRef.current.length > 0);
  }, []);

  const renderCutPreview = useCallback(() => {
    const disp = displayCanvasRef.current;
    const src = sourceCanvasRef.current;
    const mask = maskCanvasRef.current;
    if (!disp || !src || !mask) return;

    if (disp.width !== src.width || disp.height !== src.height) {
      disp.width = src.width;
      disp.height = src.height;
    }

    const ctx = disp.getContext('2d')!;
    ctx.clearRect(0, 0, disp.width, disp.height);

    // Draw dimmed original photo
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.drawImage(src, 0, 0);
    ctx.restore();

    // Draw masked (selected) full-brightness subject
    const temp = document.createElement('canvas');
    temp.width = src.width;
    temp.height = src.height;
    const tCtx = temp.getContext('2d')!;
    tCtx.drawImage(src, 0, 0);
    tCtx.globalCompositeOperation = 'destination-in';
    tCtx.drawImage(mask, 0, 0);
    ctx.drawImage(temp, 0, 0);

    // Draw subtle cyan outline glow around selection mask
    const outline = document.createElement('canvas');
    outline.width = src.width;
    outline.height = src.height;
    const oCtx = outline.getContext('2d')!;
    oCtx.drawImage(mask, 0, 0);
    oCtx.globalCompositeOperation = 'source-in';
    oCtx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    oCtx.fillRect(0, 0, outline.width, outline.height);
    ctx.drawImage(outline, 0, 0);

    // Draw active lasso stroke
    if (lassoPointsRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(2, src.width / 260);
      ctx.setLineDash([8, 5]);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.beginPath();
      lassoPointsRef.current.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  const loadImageElement = useCallback(
    (img: HTMLImageElement) => {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const w = Math.max(32, Math.round((img.naturalWidth || img.width) * scale));
      const h = Math.max(32, Math.round((img.naturalHeight || img.height) * scale));

      const src = document.createElement('canvas');
      src.width = w;
      src.height = h;
      const sCtx = src.getContext('2d', { willReadFrequently: true })!;
      sCtx.drawImage(img, 0, 0, w, h);
      sourceCanvasRef.current = src;
      sourceDataUrlRef.current = src.toDataURL('image/jpeg', 0.88);

      const mask = document.createElement('canvas');
      mask.width = w;
      mask.height = h;
      mask.getContext('2d', { willReadFrequently: true });
      maskCanvasRef.current = mask;

      undoStackRef.current = [];
      setCanUndo(false);
      setHasSelection(false);
      setStatusMsg('Обведи персонажа лассо, кликни ИИ-выделением или убери фон!');
      setStep('cut');
      setTimeout(() => renderCutPreview(), 30);
    },
    [renderCutPreview]
  );

  const loadImageFromUrl = useCallback(
    (url: string) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => loadImageElement(img);
      img.onerror = () => setStatusMsg('Не удалось загрузить изображение.');
      img.src = url;
    },
    [loadImageElement]
  );

  const handleFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          loadImageFromUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [loadImageFromUrl]
  );

  // Paste from clipboard (Ctrl+V / Cmd+V)
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) handleFile(f);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, handleFile]);

  // Load dropped file if provided externally
  useEffect(() => {
    if (open && initialFile) {
      handleFile(initialFile);
      onInitialFileConsumed?.();
    }
  }, [open, initialFile, handleFile, onInitialFileConsumed]);

  // Re-render canvas when entering cut step
  useEffect(() => {
    if (step === 'cut') {
      renderCutPreview();
    }
  }, [step, renderCutPreview]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setStatusMsg('Нет доступа к камере. Попробуй загрузить фото с диска.');
    }
  };

  const captureCamera = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(v, 0, 0);
    stopCamera();
    loadImageFromUrl(c.toDataURL('image/png'));
  };

  const applyMaskArray = useCallback(
    (alphaArr: Uint8Array, mode: 'replace' | 'add' | 'subtract' = 'replace') => {
      const mask = maskCanvasRef.current;
      if (!mask) return;
      pushUndo();
      const ctx = mask.getContext('2d', { willReadFrequently: true })!;
      const img = ctx.getImageData(0, 0, mask.width, mask.height);
      const d = img.data;
      for (let i = 0; i < alphaArr.length; i++) {
        const a = alphaArr[i];
        const idx = i * 4;
        if (mode === 'replace') {
          d[idx] = 255;
          d[idx + 1] = 255;
          d[idx + 2] = 255;
          d[idx + 3] = a;
        } else if (mode === 'add') {
          if (a > 0) {
            d[idx] = 255;
            d[idx + 1] = 255;
            d[idx + 2] = 255;
            d[idx + 3] = Math.max(d[idx + 3], a);
          }
        } else if (mode === 'subtract') {
          if (a > 0) {
            d[idx + 3] = 0;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
      renderCutPreview();
      checkHasSelection();
    },
    [pushUndo, renderCutPreview, checkHasSelection]
  );

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point2D => {
    const disp = displayCanvasRef.current!;
    const rect = disp.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * disp.width,
      y: ((e.clientY - rect.top) / rect.height) * disp.height,
    };
  };

  const handlePointerDown = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    const src = sourceCanvasRef.current;
    const mask = maskCanvasRef.current;
    if (!src || !mask || aiBusy) return;

    const pt = getCanvasPoint(e);

    if (tool === 'ai_click') {
      setAiBusy(true);
      setStatusMsg('ИИ выделяет персонажа по твоему клику...');
      try {
        const arr = await aiSegmentAtPoint(src, pt.x / src.width, pt.y / src.height);
        applyMaskArray(arr, e.shiftKey ? 'add' : 'replace');
        setStatusMsg('Готово! Подправь кистью/ластиком или нажми «Далее».');
      } catch {
        // Fallback to magic wand when offline or WebGL unavailable
        const srcCtx = src.getContext('2d')!;
        const imgData = srcCtx.getImageData(0, 0, src.width, src.height);
        const reg = magicWandRegion(imgData, pt.x, pt.y, tolerance + 8);
        const arr = new Uint8Array(reg.length);
        for (let i = 0; i < reg.length; i++) arr[i] = reg[i] ? 255 : 0;
        applyMaskArray(arr, e.shiftKey ? 'add' : 'replace');
        setStatusMsg('ИИ недоступен офлайн — сработала умная палочка. Можешь также обвести лассо!');
      } finally {
        setAiBusy(false);
      }
      return;
    }

    if (tool === 'wand_keep' || tool === 'wand_erase') {
      const srcCtx = src.getContext('2d')!;
      const imgData = srcCtx.getImageData(0, 0, src.width, src.height);
      const reg = magicWandRegion(imgData, pt.x, pt.y, tolerance);
      const arr = new Uint8Array(reg.length);
      for (let i = 0; i < reg.length; i++) arr[i] = reg[i] ? 255 : 0;
      if (tool === 'wand_keep') {
        applyMaskArray(arr, e.shiftKey ? 'add' : 'add');
        setStatusMsg('Область добавлена к выделению!');
      } else {
        // If mask is empty, first fill all then subtract clicked background!
        if (!hasSelection) {
          const mCtx = mask.getContext('2d')!;
          pushUndo();
          mCtx.fillStyle = '#ffffff';
          mCtx.fillRect(0, 0, mask.width, mask.height);
        }
        applyMaskArray(arr, 'subtract');
        setStatusMsg('Фон удалён! Кликни по оставшимся кускам фона или жми «Далее».');
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;

    if (tool === 'lasso') {
      lassoPointsRef.current = [pt];
      renderCutPreview();
    } else if (tool === 'brush' || tool === 'eraser') {
      pushUndo();
      lastBrushPtRef.current = pt;
      const mCtx = mask.getContext('2d')!;
      mCtx.save();
      mCtx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      mCtx.fillStyle = '#ffffff';
      mCtx.beginPath();
      mCtx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      mCtx.fill();
      mCtx.restore();
      renderCutPreview();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const mask = maskCanvasRef.current;
    if (!mask) return;
    const pt = getCanvasPoint(e);

    if (tool === 'lasso') {
      const pts = lassoPointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 4) {
        pts.push(pt);
        renderCutPreview();
      }
    } else if (tool === 'brush' || tool === 'eraser') {
      const mCtx = mask.getContext('2d')!;
      mCtx.save();
      mCtx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      mCtx.strokeStyle = '#ffffff';
      mCtx.lineWidth = brushSize;
      mCtx.lineCap = 'round';
      mCtx.lineJoin = 'round';
      mCtx.beginPath();
      const prev = lastBrushPtRef.current ?? pt;
      mCtx.moveTo(prev.x, prev.y);
      mCtx.lineTo(pt.x, pt.y);
      mCtx.stroke();
      mCtx.restore();
      lastBrushPtRef.current = pt;
      renderCutPreview();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const mask = maskCanvasRef.current;
    if (!mask) return;

    if (tool === 'lasso' && lassoPointsRef.current.length > 2) {
      pushUndo();
      const mCtx = mask.getContext('2d')!;
      if (!e.shiftKey) {
        mCtx.clearRect(0, 0, mask.width, mask.height);
      }
      mCtx.save();
      mCtx.fillStyle = '#ffffff';
      mCtx.beginPath();
      lassoPointsRef.current.forEach((p, idx) => {
        if (idx === 0) mCtx.moveTo(p.x, p.y);
        else mCtx.lineTo(p.x, p.y);
      });
      mCtx.closePath();
      mCtx.fill();
      mCtx.restore();
      lassoPointsRef.current = [];
      setStatusMsg('Отлично! Можно подправить ластиком или нажать «Далее» (Shift+лассо добавляет).');
    } else {
      lassoPointsRef.current = [];
    }

    lastBrushPtRef.current = null;
    renderCutPreview();
    checkHasSelection();
  };

  const handleUndo = () => {
    const mask = maskCanvasRef.current;
    if (!mask || undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current.pop()!;
    mask.getContext('2d')!.putImageData(prev, 0, 0);
    setCanUndo(undoStackRef.current.length > 0);
    renderCutPreview();
    checkHasSelection();
  };

  const handleClearMask = () => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    pushUndo();
    mask.getContext('2d')!.clearRect(0, 0, mask.width, mask.height);
    renderCutPreview();
    checkHasSelection();
  };

  const handleSelectAll = () => {
    const mask = maskCanvasRef.current;
    if (!mask) return;
    pushUndo();
    const ctx = mask.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, mask.width, mask.height);
    renderCutPreview();
    checkHasSelection();
  };

  const handleAutoBgRemove = () => {
    const src = sourceCanvasRef.current;
    if (!src) return;
    const imgData = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
    const fg = autoRemoveOuterBackground(imgData, tolerance);
    applyMaskArray(fg, 'replace');
    setStatusMsg('Внешний фон убран! При необходимости подотри лишнее ластиком.');
  };

  const handleAiFindPeople = async () => {
    const src = sourceCanvasRef.current;
    if (!src || aiBusy) return;
    setAiBusy(true);
    setStatusMsg('ИИ ищет людей на фотографии...');
    try {
      const fg = await aiSegmentPeople(src);
      applyMaskArray(fg, 'replace');
      setStatusMsg('Люди найдены! Если на фото их несколько, ластиком оставь одного или обведи лассо.');
    } catch {
      handleAutoBgRemove();
      setStatusMsg('ИИ недоступен офлайн — применено авто-удаление фона.');
    } finally {
      setAiBusy(false);
    }
  };

  const proceedToRig = () => {
    const src = sourceCanvasRef.current;
    const mask = maskCanvasRef.current;
    if (!src || !mask) return;

    const sw = src.width;
    const sh = src.height;
    const comp = document.createElement('canvas');
    comp.width = sw;
    comp.height = sh;
    const cCtx = comp.getContext('2d', { willReadFrequently: true })!;
    cCtx.drawImage(src, 0, 0);
    cCtx.globalCompositeOperation = 'destination-in';
    if (feather) cCtx.filter = 'blur(1px)';
    cCtx.drawImage(mask, 0, 0);
    cCtx.filter = 'none';
    cCtx.globalCompositeOperation = 'source-over';

    const data = cCtx.getImageData(0, 0, sw, sh).data;
    let minX = sw;
    let minY = sh;
    let maxX = 0;
    let maxY = 0;
    let count = 0;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (data[(y * sw + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          count++;
        }
      }
    }
    if (count < 25) {
      setStatusMsg('Сначала выдели персонажа на фото!');
      return;
    }

    const pad = 4;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(sw - 1, maxX + pad);
    maxY = Math.min(sh - 1, maxY + pad);

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(cropW, cropH));
    const outW = Math.max(20, Math.round(cropW * scale));
    const outH = Math.max(20, Math.round(cropH * scale));

    const cropped = document.createElement('canvas');
    cropped.width = outW;
    cropped.height = outH;
    const oCtx = cropped.getContext('2d')!;
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    oCtx.drawImage(comp, minX, minY, cropW, cropH, 0, 0, outW, outH);

    croppedCanvasRef.current = cropped;
    setCroppedPreviewUrl(cropped.toDataURL('image/png'));
    setCroppedSize({ w: outW, h: outH });
    setSourceNormPos({
      x: (minX + cropW / 2) / sw,
      y: (minY + cropH / 2) / sh,
    });
    setRig({ ...DEFAULT_RIG });
    setCharName(`Герой #${Math.floor(Math.random() * 90 + 10)}`);
    // Auto-suggest whole mode if very wide/square, ragdoll if tall/human-like
    setCharMode(outH / outW > 0.85 ? 'ragdoll' : 'whole');
    setStep('rig');
  };

  const handleRigPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const key = draggingJointRef.current;
    const box = rigContainerRef.current;
    if (!key || !box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
    setRig((prev) => ({ ...prev, [key]: { x: nx, y: ny } }));
  };

  const finalizeCharacter = (cutAnother: boolean) => {
    const cropped = croppedCanvasRef.current;
    if (!cropped) return;

    const bp = buildBlueprintFromCropped(cropped, {
      name: charName,
      mode: charMode,
      joints: rig,
      sourceNormPos,
    });

    onCharacterCreated(bp, {
      setPhotoAsBackground: usePhotoBg ? sourceDataUrlRef.current : undefined,
      keepOpen: cutAnother,
    });

    if (cutAnother) {
      // Clear mask and return to cut step with the SAME photo loaded!
      const mask = maskCanvasRef.current;
      if (mask) {
        mask.getContext('2d')!.clearRect(0, 0, mask.width, mask.height);
      }
      undoStackRef.current = [];
      setCanUndo(false);
      setHasSelection(false);
      setStatusMsg(`«${bp.name}» добавлен! Вырежи следующего персонажа с этого фото.`);
      setStep('cut');
    } else {
      onClose();
    }
  };

  if (!open) return null;

  const samples = getSamplePhotos();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-2 sm:p-5">
      <div className="relative flex flex-col w-full max-w-5xl max-h-[95dvh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 py-3 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-bold text-white leading-tight truncate">
                Студия персонажей из фото
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 leading-snug line-clamp-2">
                {step === 'pick' && 'Загрузи фото, сними с камеры или выбери пример'}
                {step === 'cut' && 'Шаг 1/2: Выдели персонажа на фото'}
                {step === 'rig' && 'Шаг 2/2: Расставь суставы и оживи героя'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {step !== 'pick' && (
              <button
                onClick={() => setStep('pick')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition cursor-pointer whitespace-nowrap"
              >
                Другое
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer"
              title="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-3 sm:p-5">
          {/* STEP 0: PICK / UPLOAD PHOTO */}
          {step === 'pick' && (
            <div className="flex flex-col gap-6">
              {cameraOpen ? (
                <div className="flex flex-col items-center gap-4 bg-slate-950 rounded-2xl p-4 border border-slate-800">
                  <video
                    ref={videoRef}
                    className="w-full max-w-xl rounded-xl bg-black aspect-video object-cover"
                    playsInline
                    muted
                  />
                  <div className="flex gap-3">
                    <button
                      onClick={captureCamera}
                      className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold rounded-xl flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" /> Сделать фото
                    </button>
                    <button
                      onClick={stopCamera}
                      className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl cursor-pointer"
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files[0];
                    if (file) handleFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="group border-2 border-dashed border-slate-700 hover:border-cyan-400 bg-slate-800/40 hover:bg-slate-800/70 rounded-2xl p-8 sm:p-10 flex flex-col items-center justify-center text-center cursor-pointer transition"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFile(f);
                      e.target.value = '';
                    }}
                  />
                  <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center mb-4 group-hover:scale-110 transition">
                    <Upload className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-semibold text-white mb-1">
                    Перетащи фото сюда или нажми для выбора
                  </h3>
                  <p className="text-sm text-slate-400 mb-4 max-w-md">
                    Подходят фото с друзьями, мемы, картинки из игр, коты — можно вырезать любого и сразу оживить! Также работает вставка <kbd className="px-1.5 py-0.5 bg-slate-700 rounded text-xs text-slate-200">Ctrl+V</kbd>.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <span className="px-4 py-2 bg-cyan-500 text-slate-950 font-semibold rounded-xl text-sm flex items-center gap-2">
                      <ImageIcon className="w-4 h-4" /> Выбрать файл
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startCamera();
                      }}
                      className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white font-medium rounded-xl text-sm flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" /> Сделать снимок с камеры
                    </button>
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                  Или потренируйся на готовых фото-сценах
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {samples.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => loadImageFromUrl(s.dataUrl)}
                      className="group text-left bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-400/70 rounded-xl overflow-hidden transition cursor-pointer"
                    >
                      <div className="aspect-[16/10] overflow-hidden bg-slate-950">
                        <img
                          src={s.dataUrl}
                          alt={s.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      </div>
                      <div className="p-3">
                        <div className="font-semibold text-sm text-white">{s.title}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{s.subtitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 1: CUT OUT CHARACTER */}
          {step === 'cut' && (
            <div className="flex flex-col lg:flex-row gap-3.5 lg:gap-5">
              {/* Tool sidebar (below canvas on mobile, left sidebar on desktop) */}
              <div className="order-2 lg:order-1 lg:w-64 shrink-0 flex flex-col gap-3">
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-2.5 lg:p-3 flex flex-col gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Инструмент выделения
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
                    {(
                      [
                        {
                          id: 'lasso',
                          label: 'Лассо',
                          desktopLabel: 'Лассо (обвести)',
                          icon: Lasso,
                          hint: 'Обведи нужного человека на фото',
                        },
                        {
                          id: 'ai_click',
                          label: 'ИИ-клик',
                          desktopLabel: 'ИИ-клик по герою',
                          icon: Sparkles,
                          hint: 'Кликни по человеку — ИИ выделит его',
                        },
                        {
                          id: 'wand_erase',
                          label: 'Убрать фон',
                          desktopLabel: 'Палочка: убрать фон',
                          icon: Wand2,
                          hint: 'Кликни по фону, чтобы стереть его',
                        },
                        {
                          id: 'wand_keep',
                          label: 'Палочка +',
                          desktopLabel: 'Палочка: добавить',
                          icon: UserCheck,
                          hint: 'Кликни по области, чтобы добавить',
                        },
                        {
                          id: 'brush',
                          label: 'Кисть +',
                          desktopLabel: 'Кисть (добавить)',
                          icon: Paintbrush,
                          hint: 'Закрась пропущенные детали',
                        },
                        {
                          id: 'eraser',
                          label: 'Ластик',
                          desktopLabel: 'Ластик (стереть)',
                          icon: Eraser,
                          hint: 'Сотри лишние куски фона',
                        },
                      ] as const
                    ).map((t) => {
                      const Icon = t.icon;
                      const active = tool === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => setTool(t.id)}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-xs lg:text-sm transition cursor-pointer ${
                            active
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/60 font-semibold'
                              : 'bg-slate-900/50 text-slate-300 border border-transparent hover:bg-slate-700/60'
                          }`}
                          title={t.hint}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate lg:hidden">{t.label}</span>
                          <span className="truncate hidden lg:inline">{t.desktopLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sliders */}
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3 flex flex-col gap-3">
                  {(tool === 'brush' || tool === 'eraser') && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-300 mb-1">
                        <span>Размер кисти</span>
                        <span>{brushSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={80}
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  )}

                  {(tool === 'wand_erase' || tool === 'wand_keep' || tool === 'ai_click') && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-300 mb-1">
                        <span>Чувствительность фона</span>
                        <span>{tolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={75}
                        value={tolerance}
                        onChange={(e) => setTolerance(Number(e.target.value))}
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={feather}
                      onChange={(e) => setFeather(e.target.checked)}
                      className="accent-cyan-400 rounded"
                    />
                    Сглаживать края вырезки
                  </label>
                </div>

                {/* Quick Actions */}
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3 flex flex-col gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Быстро в 1 клик
                  </div>
                  <button
                    onClick={handleAiFindPeople}
                    disabled={aiBusy}
                    className="w-full px-3 py-2 bg-indigo-600/80 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    {aiBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Users className="w-4 h-4" />
                    )}
                    ИИ: найти людей
                  </button>
                  <button
                    onClick={handleAutoBgRemove}
                    className="w-full px-3 py-2 bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-medium rounded-lg transition cursor-pointer"
                  >
                    🧹 Убрать внешний фон
                  </button>
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      onClick={handleUndo}
                      disabled={!canUndo}
                      className="px-2 py-1.5 bg-slate-900/70 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-xs rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                      title="Отменить"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={handleSelectAll}
                      className="px-2 py-1.5 bg-slate-900/70 hover:bg-slate-700 text-slate-200 text-xs rounded-lg cursor-pointer"
                      title="Выделить всё фото"
                    >
                      Всё
                    </button>
                    <button
                      onClick={handleClearMask}
                      className="px-2 py-1.5 bg-slate-900/70 hover:bg-slate-700 text-slate-200 text-xs rounded-lg flex items-center justify-center cursor-pointer"
                      title="Сбросить выделение"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Main interactive canvas (shown first on mobile!) */}
              <div className="order-1 lg:order-2 flex-1 flex flex-col gap-2.5 lg:gap-3 min-w-0">
                <div className="relative flex-1 min-h-[220px] sm:min-h-[300px] max-h-[45dvh] lg:max-h-[60vh] checkerboard rounded-2xl border border-slate-700/80 overflow-hidden flex items-center justify-center p-2">
                  <canvas
                    ref={displayCanvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    className="max-w-full max-h-[42dvh] lg:max-h-[56vh] object-contain cursor-crosshair rounded-lg shadow-xl touch-none"
                  />
                  {aiBusy && (
                    <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-cyan-300">
                      <Loader2 className="w-9 h-9 animate-spin" />
                      <span className="text-sm font-medium">ИИ анализирует фото...</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-800/50 border border-slate-700/50 rounded-xl px-3 py-2">
                  <div className="text-[11px] sm:text-xs text-slate-300 flex-1 min-w-[160px]">
                    {statusMsg || 'Выдели персонажа на фото и нажми «Далее».'}
                  </div>
                  <button
                    onClick={proceedToRig}
                    disabled={!hasSelection || aiBusy}
                    className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs sm:text-sm rounded-xl shadow-lg flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    Далее: Оживить персонажа →
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: RIG & SPAWN */}
          {step === 'rig' && (
            <div className="flex flex-col md:flex-row gap-4 sm:gap-6 items-start">
              {/* Interactive Skeleton Preview */}
              <div className="flex-1 w-full flex flex-col items-center gap-2.5">
                <div className="w-full checkerboard rounded-2xl border border-slate-700/80 p-4 flex items-center justify-center min-h-[220px] sm:min-h-[300px]">
                  <div
                    ref={rigContainerRef}
                    onPointerMove={handleRigPointerMove}
                    onPointerUp={() => {
                      draggingJointRef.current = null;
                    }}
                    onPointerCancel={() => {
                      draggingJointRef.current = null;
                    }}
                    onPointerLeave={() => {
                      draggingJointRef.current = null;
                    }}
                    className="relative select-none touch-none max-w-full"
                    style={{
                      width: `${Math.min(260, Math.max(140, (croppedSize.w / croppedSize.h) * 240))}px`,
                      aspectRatio: `${croppedSize.w} / ${croppedSize.h}`,
                    }}
                  >
                    <img
                      src={croppedPreviewUrl}
                      alt="Вырезанный персонаж"
                      draggable={false}
                      className="w-full h-full object-contain pointer-events-none drop-shadow-[0_8px_18px_rgba(0,0,0,0.65)]"
                    />

                    {/* Draggable Skeleton Overlay in Ragdoll mode */}
                    {charMode === 'ragdoll' && (
                      <>
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          {/* Bones */}
                          {[
                            ['head', 'neck'],
                            ['neck', 'hips'],
                            ['neck', 'leftHand'],
                            ['neck', 'rightHand'],
                            ['hips', 'leftFoot'],
                            ['hips', 'rightFoot'],
                          ].map(([a, b]) => {
                            const pa = rig[a as keyof JointRig];
                            const pb = rig[b as keyof JointRig];
                            return (
                              <line
                                key={`${a}-${b}`}
                                x1={pa.x * 100}
                                y1={pa.y * 100}
                                x2={pb.x * 100}
                                y2={pb.y * 100}
                                stroke="rgba(56, 189, 248, 0.85)"
                                strokeWidth="1.8"
                                strokeDasharray="3 2"
                              />
                            );
                          })}
                        </svg>

                        {JOINT_META.map((j) => {
                          const pt = rig[j.key];
                          return (
                            <div
                              key={j.key}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                e.currentTarget.setPointerCapture(e.pointerId);
                                draggingJointRef.current = j.key;
                              }}
                              onPointerMove={(e) => {
                                if (draggingJointRef.current === j.key) {
                                  handleRigPointerMove(e);
                                }
                              }}
                              onPointerUp={() => {
                                draggingJointRef.current = null;
                              }}
                              style={{
                                left: `${pt.x * 100}%`,
                                top: `${pt.y * 100}%`,
                              }}
                              className="group absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
                              title={j.label}
                            >
                              <span
                                style={{ backgroundColor: j.color }}
                                className="w-5 h-5 rounded-full border-2 border-white shadow-md group-hover:scale-125 transition-transform"
                              />
                              <span className="pointer-events-none absolute left-1/2 -top-4 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-slate-950/90 text-[10px] text-white opacity-90 group-hover:opacity-100">
                                {j.label}
                              </span>
                            </div>
                          );
                        })}
                      </>
                    )}
                  </div>
                </div>
                {charMode === 'ragdoll' && (
                  <p className="text-xs text-slate-400 text-center">
                    Перетащи цветные точки на голову, руки и ноги персонажа — так он будет реалистично шевелить ими в песочнице!
                  </p>
                )}
              </div>

              {/* Config Panel */}
              <div className="w-full md:w-80 shrink-0 flex flex-col gap-4 bg-slate-800/50 border border-slate-700/60 rounded-2xl p-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Имя персонажа
                  </label>
                  <input
                    type="text"
                    value={charName}
                    onChange={(e) => setCharName(e.target.value)}
                    placeholder="Например: Саша, Кот, Босс..."
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Тип физики
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setCharMode('ragdoll')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        charMode === 'ragdoll'
                          ? 'bg-cyan-500/20 border-cyan-400 text-white'
                          : 'bg-slate-900/60 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="text-lg mb-0.5">🕺</div>
                      <div className="text-xs font-bold">Живой человечек</div>
                      <div className="text-[11px] opacity-75">Руки и ноги гнутся, ходит и танцует</div>
                    </button>
                    <button
                      onClick={() => setCharMode('whole')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        charMode === 'whole'
                          ? 'bg-cyan-500/20 border-cyan-400 text-white'
                          : 'bg-slate-900/60 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="text-lg mb-0.5">🧸</div>
                      <div className="text-xs font-bold">Цельный объект</div>
                      <div className="text-[11px] opacity-75">Для котов, голов, мемов и предметов</div>
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-900/60 border border-slate-700/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={usePhotoBg}
                    onChange={(e) => setUsePhotoBg(e.target.checked)}
                    className="mt-0.5 accent-cyan-400"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Оживить прямо на этом фото
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Поставит исходную картинку как фон песочницы
                    </div>
                  </div>
                </label>

                <div className="flex flex-col gap-2 pt-2">
                  <button
                    onClick={() => finalizeCharacter(false)}
                    className="w-full py-3 bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-sm rounded-xl shadow-lg flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Добавить в песочницу!
                  </button>
                  <button
                    onClick={() => finalizeCharacter(true)}
                    className="w-full py-2.5 bg-slate-700 hover:bg-slate-600 text-white font-medium text-xs rounded-xl transition cursor-pointer"
                  >
                    ➕ Добавить и вырезать ещё одного с этого фото
                  </button>
                  <button
                    onClick={() => setStep('cut')}
                    className="w-full py-2 text-slate-400 hover:text-white text-xs transition cursor-pointer"
                  >
                    ← Назад к выделению
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
