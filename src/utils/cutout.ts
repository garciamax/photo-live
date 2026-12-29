import {
  DEFAULT_RIG,
  type CharacterBlueprint,
  type JointRig,
  type PartKey,
  type PartTextureData,
  type Point2D,
} from '../types';

/** Color distance squared in RGB space */
function colorDistSq(
  data: Uint8ClampedArray,
  idx: number,
  r: number,
  g: number,
  b: number
): number {
  const dr = data[idx] - r;
  const dg = data[idx + 1] - g;
  const db = data[idx + 2] - b;
  return dr * dr + dg * dg + db * db;
}

/**
 * Flood-fill from a point returning a binary mask (1 = matched region, 0 = outside).
 */
export function magicWandRegion(
  imageData: ImageData,
  startX: number,
  startY: number,
  tolerance: number
): Uint8Array {
  const { width, height, data } = imageData;
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));
  const result = new Uint8Array(width * height);
  const visited = new Uint8Array(width * height);

  const startIdx = (sy * width + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];

  // tolerance 0..100 -> max RGB Euclidean distance ~ 0..220
  const maxDist = tolerance * 2.4;
  const maxDistSq = maxDist * maxDist;

  const stack = new Int32Array(width * height);
  let sp = 0;
  const startPos = sy * width + sx;
  stack[sp++] = startPos;
  visited[startPos] = 1;

  while (sp > 0) {
    const pos = stack[--sp];
    result[pos] = 1;
    const x = pos % width;
    const y = (pos - x) / width;

    const neighbors = [
      x > 0 ? pos - 1 : -1,
      x < width - 1 ? pos + 1 : -1,
      y > 0 ? pos - width : -1,
      y < height - 1 ? pos + width : -1,
    ];

    for (let i = 0; i < 4; i++) {
      const nPos = neighbors[i];
      if (nPos < 0 || visited[nPos]) continue;
      visited[nPos] = 1;
      const nIdx = nPos * 4;
      if (data[nIdx + 3] < 10) continue;
      if (colorDistSq(data, nIdx, sr, sg, sb) <= maxDistSq) {
        stack[sp++] = nPos;
      }
    }
  }
  return result;
}

/**
 * Auto-removes uniform/outer background by seeding flood-fill from edges.
 * Returns foreground alpha mask (0..255).
 */
export function autoRemoveOuterBackground(
  imageData: ImageData,
  tolerance = 32
): Uint8Array {
  const { width, height, data } = imageData;
  const bg = new Uint8Array(width * height);
  const visited = new Uint8Array(width * height);

  const maxDist = tolerance * 2.3;
  const maxDistSq = maxDist * maxDist;

  const stack = new Int32Array(width * height);
  let sp = 0;

  // Seed corners and border samples
  const seeds: number[] = [];
  const stepX = Math.max(1, Math.floor(width / 16));
  const stepY = Math.max(1, Math.floor(height / 16));
  for (let x = 0; x < width; x += stepX) {
    seeds.push(x);
    seeds.push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += stepY) {
    seeds.push(y * width);
    seeds.push(y * width + (width - 1));
  }

  for (const seedPos of seeds) {
    if (visited[seedPos]) continue;
    const sIdx = seedPos * 4;
    const sr = data[sIdx];
    const sg = data[sIdx + 1];
    const sb = data[sIdx + 2];

    stack[sp++] = seedPos;
    visited[seedPos] = 1;

    while (sp > 0) {
      const pos = stack[--sp];
      bg[pos] = 1;
      const x = pos % width;
      const y = (pos - x) / width;

      const neighbors = [
        x > 0 ? pos - 1 : -1,
        x < width - 1 ? pos + 1 : -1,
        y > 0 ? pos - width : -1,
        y < height - 1 ? pos + width : -1,
      ];

      for (let i = 0; i < 4; i++) {
        const nPos = neighbors[i];
        if (nPos < 0 || visited[nPos]) continue;
        const nIdx = nPos * 4;
        if (
          data[nIdx + 3] < 15 ||
          colorDistSq(data, nIdx, sr, sg, sb) <= maxDistSq
        ) {
          visited[nPos] = 1;
          stack[sp++] = nPos;
        }
      }
    }
  }

  const fg = new Uint8Array(width * height);
  for (let i = 0; i < fg.length; i++) {
    fg[i] = bg[i] ? 0 : 255;
  }
  return fg;
}

// --- Optional AI Segmentation via MediaPipe Tasks Vision (lazy-loaded) ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedInteractiveSeg: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedSelfieSeg: any = null;

async function getVisionFileset() {
  const vision = await import('@mediapipe/tasks-vision');
  const fileset = await vision.FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
  );
  return { vision, fileset };
}

/**
 * Click anywhere on a person or object in a photo -> AI returns a pixel mask for THAT exact subject!
 */
export async function aiSegmentAtPoint(
  sourceCanvas: HTMLCanvasElement,
  normX: number,
  normY: number
): Promise<Uint8Array> {
  if (!cachedInteractiveSeg) {
    const { vision, fileset } = await getVisionFileset();
    cachedInteractiveSeg = await vision.InteractiveSegmenter.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite',
        delegate: 'GPU',
      },
      outputCategoryMask: true,
      outputConfidenceMasks: false,
    });
  }

  return new Promise((resolve, reject) => {
    try {
      cachedInteractiveSeg.segment(
        sourceCanvas,
        {
          keypoint: {
            x: Math.max(0.001, Math.min(0.999, normX)),
            y: Math.max(0.001, Math.min(0.999, normY)),
          },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (result: any) => {
          const catMask = result.categoryMask;
          if (!catMask) {
            reject(new Error('No mask returned'));
            return;
          }
          const raw: Uint8Array = catMask.getAsUint8Array();
          const mw = catMask.width;
          const mh = catMask.height;
          const w = sourceCanvas.width;
          const h = sourceCanvas.height;
          const out = new Uint8Array(w * h);

          // Sample clicked pixel category so we always pick the clicked class
          const cx = Math.min(mw - 1, Math.max(0, Math.floor(normX * mw)));
          const cy = Math.min(mh - 1, Math.max(0, Math.floor(normY * mh)));
          const targetCat = raw[cy * mw + cx] || 1;

          for (let y = 0; y < h; y++) {
            const sy = Math.min(mh - 1, Math.floor((y / h) * mh));
            for (let x = 0; x < w; x++) {
              const sx = Math.min(mw - 1, Math.floor((x / w) * mw));
              out[y * w + x] = raw[sy * mw + sx] === targetCat ? 255 : 0;
            }
          }
          catMask.close?.();
          resolve(out);
        }
      );
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Auto-segments people from the photo using MediaPipe Selfie Segmenter.
 */
export async function aiSegmentPeople(
  sourceCanvas: HTMLCanvasElement
): Promise<Uint8Array> {
  if (!cachedSelfieSeg) {
    const { vision, fileset } = await getVisionFileset();
    cachedSelfieSeg = await vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
        delegate: 'GPU',
      },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  }

  return new Promise((resolve, reject) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cachedSelfieSeg.segment(sourceCanvas, (result: any) => {
        const masks = result.confidenceMasks;
        if (!masks || masks.length === 0) {
          reject(new Error('No confidence mask'));
          return;
        }
        // Index 0 in selfie_segmenter is person confidence (or index 1 if 2 classes)
        const maskObj = masks.length > 1 ? masks[1] : masks[0];
        const raw: Float32Array = maskObj.getAsFloat32Array();
        const mw = maskObj.width;
        const mh = maskObj.height;
        const w = sourceCanvas.width;
        const h = sourceCanvas.height;
        const out = new Uint8Array(w * h);

        for (let y = 0; y < h; y++) {
          const sy = Math.min(mh - 1, Math.floor((y / h) * mh));
          for (let x = 0; x < w; x++) {
            const sx = Math.min(mw - 1, Math.floor((x / w) * mw));
            const conf = raw[sy * mw + sx];
            out[y * w + x] = conf > 0.45 ? Math.min(255, Math.round(conf * 255)) : 0;
          }
        }
        masks.forEach((m: { close?: () => void }) => m.close?.());
        resolve(out);
      });
    } catch (err) {
      reject(err);
    }
  });
}

/** Distance from point (px,py) to line segment (ax,ay)-(bx,by) */
function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  let t = lenSq > 1e-6 ? (wx * vx + wy * vy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

/**
 * Splits a cropped character canvas into 6 softly-overlapping articulated body-part textures
 * based on the JointRig skeleton so Matter.js ragdoll limbs bend cleanly with zero gaps.
 */
function splitIntoRagdollParts(
  croppedCanvas: HTMLCanvasElement,
  rig: JointRig
): Record<PartKey, PartTextureData> {
  const w = croppedCanvas.width;
  const h = croppedCanvas.height;
  const srcCtx = croppedCanvas.getContext('2d')!;
  const srcImg = srcCtx.getImageData(0, 0, w, h);
  const srcData = srcImg.data;

  const p = (pt: Point2D) => ({ x: pt.x * w, y: pt.y * h });
  const head = p(rig.head);
  const neck = p(rig.neck);
  const hips = p(rig.hips);
  const lHand = p(rig.leftHand);
  const rHand = p(rig.rightHand);
  const lFoot = p(rig.leftFoot);
  const rFoot = p(rig.rightFoot);

  // Approximate shoulder & hip joint anchors
  const torsoW = Math.max(w * 0.14, Math.hypot(rHand.x - lHand.x, rHand.y - lHand.y) * 0.22);
  const lShoulder = { x: neck.x - torsoW * 0.72, y: neck.y + (hips.y - neck.y) * 0.14 };
  const rShoulder = { x: neck.x + torsoW * 0.72, y: neck.y + (hips.y - neck.y) * 0.14 };
  const lHip = { x: hips.x - torsoW * 0.45, y: hips.y };
  const rHip = { x: hips.x + torsoW * 0.45, y: hips.y };

  // Part segments & radii for soft distance classification
  const scaleRef = Math.max(w, h);
  const headTop = { x: head.x, y: Math.max(0, head.y - h * 0.12) };

  const partKeys: PartKey[] = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
  const partBuffers: Record<PartKey, Uint8ClampedArray> = {
    head: new Uint8ClampedArray(w * h * 4),
    torso: new Uint8ClampedArray(w * h * 4),
    leftArm: new Uint8ClampedArray(w * h * 4),
    rightArm: new Uint8ClampedArray(w * h * 4),
    leftLeg: new Uint8ClampedArray(w * h * 4),
    rightLeg: new Uint8ClampedArray(w * h * 4),
  };

  // Softness determines how much parts gently overlap at joints to avoid cracking
  const overlapBand = Math.max(4, scaleRef * 0.045);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const alpha = srcData[idx + 3];
      if (alpha < 4) continue;

      // Distance from each bone capsule (weighted slightly by anatomical thickness)
      const dHead = distToSegment(x, y, headTop.x, headTop.y, neck.x, neck.y) * 0.92;
      const dTorso = distToSegment(x, y, neck.x, neck.y, hips.x, hips.y) * 0.72;
      const dLArm = distToSegment(x, y, lShoulder.x, lShoulder.y, lHand.x, lHand.y) * 1.05;
      const dRArm = distToSegment(x, y, rShoulder.x, rShoulder.y, rHand.x, rHand.y) * 1.05;
      const dLLeg = distToSegment(x, y, lHip.x, lHip.y, lFoot.x, lFoot.y) * 0.98;
      const dRLeg = distToSegment(x, y, rHip.x, rHip.y, rFoot.x, rFoot.y) * 0.98;

      const dists: Record<PartKey, number> = {
        head: dHead,
        torso: dTorso,
        leftArm: dLArm,
        rightArm: dRArm,
        leftLeg: dLLeg,
        rightLeg: dRLeg,
      };

      // Find minimum distance
      let minD = Infinity;
      for (const k of partKeys) {
        if (dists[k] < minD) minD = dists[k];
      }

      // Assign pixel to primary part + soft feather to neighbors within overlapBand
      for (const k of partKeys) {
        const diff = dists[k] - minD;
        if (diff <= overlapBand) {
          const weight = diff <= overlapBand * 0.25 ? 1 : 1 - (diff - overlapBand * 0.25) / (overlapBand * 0.75);
          const out = partBuffers[k];
          out[idx] = srcData[idx];
          out[idx + 1] = srcData[idx + 1];
          out[idx + 2] = srcData[idx + 2];
          out[idx + 3] = Math.round(alpha * Math.max(0, Math.min(1, weight)));
        }
      }
    }
  }

  // Midpoints of each part (normalized 0..1 inside the full cutout)
  const anchors: Record<PartKey, Point2D> = {
    head: { x: head.x / w, y: head.y / h },
    torso: { x: (neck.x + hips.x) / (2 * w), y: (neck.y + hips.y) / (2 * h) },
    leftArm: { x: (lShoulder.x + lHand.x) / (2 * w), y: (lShoulder.y + lHand.y) / (2 * h) },
    rightArm: { x: (rShoulder.x + rHand.x) / (2 * w), y: (rShoulder.y + rHand.y) / (2 * h) },
    leftLeg: { x: (lHip.x + lFoot.x) / (2 * w), y: (lHip.y + lFoot.y) / (2 * h) },
    rightLeg: { x: (rHip.x + rFoot.x) / (2 * w), y: (rHip.y + rFoot.y) / (2 * h) },
  };

  const parts = {} as Record<PartKey, PartTextureData>;

  for (const k of partKeys) {
    const buf = partBuffers[k];
    // Find tight bounding box of this part
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let found = false;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (buf[(y * w + x) * 4 + 3] > 6) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          found = true;
        }
      }
    }

    if (!found) {
      // Fallback tiny transparent canvas
      const empty = document.createElement('canvas');
      empty.width = 4;
      empty.height = 4;
      parts[k] = {
        dataUrl: empty.toDataURL('image/png'),
        width: 4 / h,
        height: 4 / h,
        pivotX: 0.5,
        pivotY: 0.5,
        anchorX: anchors[k].x,
        anchorY: anchors[k].y,
      };
      continue;
    }

    const pad = 2;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad);
    maxY = Math.min(h - 1, maxY + pad);

    const pw = Math.max(2, maxX - minX + 1);
    const ph = Math.max(2, maxY - minY + 1);

    const partCanvas = document.createElement('canvas');
    partCanvas.width = pw;
    partCanvas.height = ph;
    const pCtx = partCanvas.getContext('2d')!;
    const pImg = pCtx.createImageData(pw, ph);

    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const sIdx = ((minY + y) * w + (minX + x)) * 4;
        const dIdx = (y * pw + x) * 4;
        pImg.data[dIdx] = buf[sIdx];
        pImg.data[dIdx + 1] = buf[sIdx + 1];
        pImg.data[dIdx + 2] = buf[sIdx + 2];
        pImg.data[dIdx + 3] = buf[sIdx + 3];
      }
    }
    pCtx.putImageData(pImg, 0, 0);

    const anchorPxX = anchors[k].x * w;
    const anchorPxY = anchors[k].y * h;

    parts[k] = {
      dataUrl: partCanvas.toDataURL('image/png'),
      width: pw / h,
      height: ph / h,
      pivotX: (anchorPxX - minX) / pw,
      pivotY: (anchorPxY - minY) / ph,
      anchorX: anchors[k].x,
      anchorY: anchors[k].y,
    };
  }

  return parts;
}

/**
 * Builds a complete CharacterBlueprint from a source image canvas and an alpha mask canvas (white/opaque = keep).
 */
export function buildCharacterBlueprint(
  sourceCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  options: {
    name: string;
    mode: 'ragdoll' | 'whole';
    joints?: JointRig;
    feather?: boolean;
    isBuiltIn?: boolean;
  }
): CharacterBlueprint | null {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const comp = document.createElement('canvas');
  comp.width = sw;
  comp.height = sh;
  const cCtx = comp.getContext('2d')!;
  cCtx.drawImage(sourceCanvas, 0, 0);
  cCtx.globalCompositeOperation = 'destination-in';
  if (options.feather) {
    cCtx.filter = 'blur(1px)';
  }
  cCtx.drawImage(maskCanvas, 0, 0, sw, sh);
  cCtx.filter = 'none';
  cCtx.globalCompositeOperation = 'source-over';

  const imgData = cCtx.getImageData(0, 0, sw, sh);
  const { data } = imgData;

  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  let opaqueCount = 0;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (data[(y * sw + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        opaqueCount++;
      }
    }
  }

  if (opaqueCount < 25 || maxX <= minX || maxY <= minY) {
    return null;
  }

  const pad = 4;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(sw - 1, maxX + pad);
  maxY = Math.min(sh - 1, maxY + pad);

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  // Resize down to max 320px for smooth 60fps canvas rendering and lightweight storage
  const maxDim = 320;
  const scale = Math.min(1, maxDim / Math.max(cropW, cropH));
  const outW = Math.max(16, Math.round(cropW * scale));
  const outH = Math.max(16, Math.round(cropH * scale));

  const cropped = document.createElement('canvas');
  cropped.width = outW;
  cropped.height = outH;
  const outCtx = cropped.getContext('2d')!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(comp, minX, minY, cropW, cropH, 0, 0, outW, outH);

  const rig = options.joints ?? DEFAULT_RIG;
  const parts = options.mode === 'ragdoll' ? splitIntoRagdollParts(cropped, rig) : undefined;

  const sourceNormPos: Point2D = {
    x: (minX + cropW / 2) / sw,
    y: (minY + cropH / 2) / sh,
  };

  return {
    id: `char_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: options.name.trim() || 'Персонаж',
    mode: options.mode,
    imageDataUrl: cropped.toDataURL('image/png'),
    width: outW,
    height: outH,
    joints: options.mode === 'ragdoll' ? rig : undefined,
    parts,
    sourceNormPos,
    createdAt: Date.now(),
    isBuiltIn: options.isBuiltIn,
  };
}

/**
 * Helper: rebuilds just the parts for an already-cropped transparent canvas (used in Step 2 of Cutout Studio when user tweaks joints!).
 */
export function buildBlueprintFromCropped(
  croppedCanvas: HTMLCanvasElement,
  options: {
    name: string;
    mode: 'ragdoll' | 'whole';
    joints: JointRig;
    sourceNormPos?: Point2D;
    isBuiltIn?: boolean;
  }
): CharacterBlueprint {
  const parts =
    options.mode === 'ragdoll'
      ? splitIntoRagdollParts(croppedCanvas, options.joints)
      : undefined;

  return {
    id: `char_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: options.name.trim() || 'Персонаж',
    mode: options.mode,
    imageDataUrl: croppedCanvas.toDataURL('image/png'),
    width: croppedCanvas.width,
    height: croppedCanvas.height,
    joints: options.mode === 'ragdoll' ? options.joints : undefined,
    parts,
    sourceNormPos: options.sourceNormPos,
    createdAt: Date.now(),
    isBuiltIn: options.isBuiltIn,
  };
}
