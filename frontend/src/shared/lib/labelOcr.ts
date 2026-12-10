export interface BarcodeCornerPoint {
  x: number;
  y: number;
}

export interface BarcodeScanCapture {
  /** Base64 PNG of the label area around the barcode, pre-rotated along the barcode axis */
  uprightDataUrl: string;
  /** Same crop rotated 180 degrees (handles barcodes scanned upside-down) */
  flippedDataUrl: string;
}

export interface LabelOcrCandidate {
  id: string;
  /** All recognizable printed codes for this candidate (e.g. ["CGJ-4002", "CGJ-4002PK"] or ["HTJM-002", "HTJM-1002"]) */
  tokens: string[];
}

export interface LabelOcrResult {
  matchedCandidateId: string | null;
  matchedToken: string | null;
  detectedColorNumber: number | null;
  rawText: string;
  durationMs: number;
}

/**
 * Captures a tight, auto-deskewed crop of the label surrounding a detected barcode.
 * Works whether the physical sticker is horizontal (0°), vertical (90°/-90°), or upside-down (180°).
 */
export function captureLabelAroundBarcode(
  video: HTMLVideoElement,
  barcodeCornersInVideo?: {
    topLeft: BarcodeCornerPoint;
    topRight: BarcodeCornerPoint;
    bottomRight: BarcodeCornerPoint;
    bottomLeft: BarcodeCornerPoint;
  }
): BarcodeScanCapture | null {
  try {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    let cx = vw / 2;
    let cy = vh / 2;
    let angleRad = 0;
    let barW = Math.round(vw * 0.6);
    let barH = Math.round(vh * 0.25);

    if (barcodeCornersInVideo) {
      const { topLeft, topRight, bottomRight, bottomLeft } = barcodeCornersInVideo;
      cx = (topLeft.x + topRight.x + bottomRight.x + bottomLeft.x) / 4;
      cy = (topLeft.y + topRight.y + bottomRight.y + bottomLeft.y) / 4;
      const dx = topRight.x - topLeft.x;
      const dy = topRight.y - topLeft.y;
      angleRad = Math.atan2(dy, dx);
      barW = Math.max(80, Math.hypot(dx, dy));
      barH = Math.max(40, Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y));
    }

    // Expand crop around barcode so printed SKU above/below bars (e.g. "CGJ-3644", "RZJY-17(221#)") is fully inside
    const outW = Math.min(720, Math.max(320, Math.round(barW * 1.85)));
    const outH = Math.min(540, Math.max(240, Math.round(Math.max(barH * 3.4, barW * 0.95))));

    const renderRotated = (extraAngle: number): string => {
      const c = document.createElement('canvas');
      c.width = outW;
      c.height = outH;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return '';

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);

      ctx.save();
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate(-angleRad + extraAngle);
      ctx.drawImage(video, -cx, -cy, vw, vh);
      ctx.restore();

      // Lightweight high-contrast grayscale pass for crisp printed text under plastic wrap
      const img = ctx.getImageData(0, 0, outW, outH);
      const d = img.data;
      let minL = 255;
      let maxL = 0;
      for (let i = 0; i < d.length; i += 4) {
        const lum = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        if (lum < minL) minL = lum;
        if (lum > maxL) maxL = lum;
      }
      const span = Math.max(30, maxL - minL);
      const scale = 255 / span;
      for (let i = 0; i < d.length; i += 4) {
        const lum = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        let v = Math.round((lum - minL) * scale);
        // Mild S-curve contrast boost
        v = v < 128 ? Math.max(0, Math.round(v * 0.85)) : Math.min(255, Math.round(128 + (v - 128) * 1.25));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      }
      ctx.putImageData(img, 0, 0);
      return c.toDataURL('image/png');
    };

    const uprightDataUrl = renderRotated(0);
    const flippedDataUrl = renderRotated(Math.PI);
    if (!uprightDataUrl) return null;

    return { uprightDataUrl, flippedDataUrl };
  } catch {
    return null;
  }
}

// Singleton lazy-loaded Tesseract.js worker (only initialized when a shared EAN is scanned!)
let workerPromise: Promise<import('tesseract.js').Worker> | null = null;

async function getOcrWorker(): Promise<import('tesseract.js').Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, PSM } = await import('tesseract.js');
      const worker = await createWorker('eng', 1, {
        logger: () => {
          // Silent background progress
        },
      });
      await worker.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-#()/. ',
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

const normalizeCodeToken = (raw: string): string =>
  raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

/**
 * Generates OCR-confusion-tolerant variants (0<->O, 1<->I/L, 5<->S, 8<->B, 6<->G).
 */
const normalizeOcrConfusable = (raw: string): string =>
  normalizeCodeToken(raw)
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8')
    .replace(/G/g, '6');

const levenshteinDistance = (a: string, b: string): number => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
};

function matchTextAgainstCandidates(
  rawText: string,
  candidates: LabelOcrCandidate[]
): { candidateId: string; token: string; score: number } | null {
  const compactRaw = normalizeCodeToken(rawText);
  const confusableRaw = normalizeOcrConfusable(rawText);
  if (compactRaw.length < 3) return null;

  // Extract word-like alphanumeric chunks from OCR output
  const chunks = rawText
    .toUpperCase()
    .split(/[^A-Z0-9-]+/)
    .map((c) => c.trim())
    .filter((c) => c.length >= 3);

  let best: { candidateId: string; token: string; score: number } | null = null;
  let secondBestScore = 0;

  for (const cand of candidates) {
    let candBestScore = 0;
    let candBestToken = cand.tokens[0] || '';

    for (const rawTok of cand.tokens) {
      const normTok = normalizeCodeToken(rawTok);
      const confTok = normalizeOcrConfusable(rawTok);
      if (normTok.length < 3) continue;

      let score = 0;
      if (compactRaw.includes(normTok)) {
        // Exact substring match! Longer tokens (e.g. CGJ4002PK vs CGJ4002) get higher priority
        score = 100 + normTok.length;
      } else if (confusableRaw.includes(confTok)) {
        score = 90 + normTok.length;
      } else {
        // Check sliding/chunk fuzzy match (allow 1 char error on tokens >= 6 chars)
        const maxDist = normTok.length >= 7 ? 1 : 0;
        if (maxDist > 0) {
          for (const chunk of chunks) {
            const cConf = normalizeOcrConfusable(chunk);
            if (Math.abs(cConf.length - confTok.length) > maxDist) continue;
            const dist = levenshteinDistance(cConf, confTok);
            if (dist <= maxDist) {
              score = Math.max(score, 80 - dist * 10 + normTok.length);
            }
          }
        }
      }

      if (score > candBestScore) {
        candBestScore = score;
        candBestToken = rawTok;
      }
    }

    if (candBestScore > 0) {
      if (!best || candBestScore > best.score) {
        if (best) secondBestScore = Math.max(secondBestScore, best.score);
        best = { candidateId: cand.id, token: candBestToken, score: candBestScore };
      } else {
        secondBestScore = Math.max(secondBestScore, candBestScore);
      }
    }
  }

  // Require clear winner (avoid ambiguous ties)
  if (best && best.score >= 82 && best.score > secondBestScore) {
    return best;
  }
  return null;
}

/**
 * Extracts printed color number such as "(221#)", "221#", or "#221" from label text.
 */
function extractColorNumberFromOcr(rawText: string): number | null {
  const match =
    rawText.match(/\(\s*(\d{1,3})\s*#\s*\)/) ||
    rawText.match(/\b(\d{1,3})\s*#/) ||
    rawText.match(/#\s*(\d{1,3})\b/);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  if (Number.isFinite(n) && n >= 1 && n <= 400) return n;
  return null;
}

/**
 * Runs fast local OCR on the captured barcode label area to disambiguate shared EANs
 * (e.g. CGJ-3644 vs CGJ-4002PK, HTJM-1001 vs HTJM-1002, or RZJY-17(221#) vs RZJY-24).
 */
export async function resolveLabelCodeWithOcr(
  capture: BarcodeScanCapture,
  candidates: LabelOcrCandidate[],
  timeoutMs = 2600
): Promise<LabelOcrResult> {
  const startedAt = performance.now();

  const runJob = async (): Promise<LabelOcrResult> => {
    const worker = await getOcrWorker();

    // Pass 1: upright orientation
    const res1 = await worker.recognize(capture.uprightDataUrl);
    const text1 = res1?.data?.text || '';
    const match1 = matchTextAgainstCandidates(text1, candidates);
    const color1 = extractColorNumberFromOcr(text1);

    if (match1) {
      return {
        matchedCandidateId: match1.candidateId,
        matchedToken: match1.token,
        detectedColorNumber: color1,
        rawText: text1,
        durationMs: Math.round(performance.now() - startedAt),
      };
    }

    // Pass 2: 180-degree flipped orientation (when barcode was scanned upside-down)
    const res2 = await worker.recognize(capture.flippedDataUrl);
    const text2 = res2?.data?.text || '';
    const match2 = matchTextAgainstCandidates(text2, candidates);
    const color2 = extractColorNumberFromOcr(text2);

    return {
      matchedCandidateId: match2?.candidateId || null,
      matchedToken: match2?.token || null,
      detectedColorNumber: color2 ?? color1,
      rawText: `${text1}\n${text2}`.trim(),
      durationMs: Math.round(performance.now() - startedAt),
    };
  };

  try {
    const timeoutPromise = new Promise<LabelOcrResult>((resolve) => {
      setTimeout(() => {
        resolve({
          matchedCandidateId: null,
          matchedToken: null,
          detectedColorNumber: null,
          rawText: '',
          durationMs: timeoutMs,
        });
      }, timeoutMs);
    });

    return await Promise.race([runJob(), timeoutPromise]);
  } catch {
    return {
      matchedCandidateId: null,
      matchedToken: null,
      detectedColorNumber: null,
      rawText: '',
      durationMs: Math.round(performance.now() - startedAt),
    };
  }
}
