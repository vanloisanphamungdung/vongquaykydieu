import { useEffect, useState } from 'react';

export const LOTUS_BLUE_SRC = '/assets/aistudio/_nh_3f7aa277.png';
export const LOTUS_PINK_SRC = '/assets/aistudio/_nh-1_1008b7b4.png';

export interface LotusAssetBundle {
  blueCanvas: HTMLCanvasElement;
  pinkCanvas: HTMLCanvasElement;
  blueUrl: string;
  pinkUrl: string;
  wheelPatternCanvases: HTMLCanvasElement[];
  cardPatternUrls: string[];
}

let cachedLotuses: LotusAssetBundle | null = null;
let loadingPromise: Promise<LotusAssetBundle> | null = null;

function removeWhiteBackground(img: HTMLImageElement): {
  canvas: HTMLCanvasElement;
  dataUrl: string;
} {
  const maxDim = 256;
  const scale = Math.min(
    1,
    maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim),
  );
  const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, dataUrl: img.src };
  }

  ctx.drawImage(img, 0, 0, width, height);
  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const minChannel = Math.min(r, g, b);
      const avg = (r + g + b) / 3;

      // Key out white / near-white background pixels with soft edge feathering
      if (minChannel > 242 && avg > 245) {
        data[i + 3] = 0;
      } else if (minChannel > 220 && avg > 230) {
        const factor = (245 - avg) / 15;
        data[i + 3] = Math.round(data[i + 3] * Math.max(0, Math.min(1, factor)));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore pixel access issues if tainted
  }

  return {
    canvas,
    dataUrl: canvas.toDataURL('image/png'),
  };
}

function createSeamlessTile(
  primary: HTMLCanvasElement,
  secondary: HTMLCanvasElement,
  options: {
    size: number;
    angleOffsetRad: number;
    alpha: number;
    tintBg?: string;
    mixBoth?: boolean;
  },
): HTMLCanvasElement {
  const { size, angleOffsetRad, alpha, tintBg, mixBoth = false } = options;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  if (!ctx) return tile;

  if (tintBg) {
    ctx.fillStyle = tintBg;
    ctx.fillRect(0, 0, size, size);
  }

  const drawWrappedStamp = (
    stamp: HTMLCanvasElement,
    cx: number,
    cy: number,
    drawSize: number,
    rot: number,
  ) => {
    const aspect = stamp.height / Math.max(1, stamp.width);
    const w = drawSize;
    const h = drawSize * aspect;
    // Wrap across all 9 toroidal neighbors so edges tile seamlessly
    for (let dx = -size; dx <= size; dx += size) {
      for (let dy = -size; dy <= size; dy += size) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(cx + dx, cy + dy);
        ctx.rotate(rot);
        ctx.drawImage(stamp, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
    }
  };

  const stampSize = size * 0.56;
  drawWrappedStamp(primary, size * 0.25, size * 0.25, stampSize, angleOffsetRad - 0.18);
  drawWrappedStamp(
    mixBoth ? secondary : primary,
    size * 0.75,
    size * 0.75,
    stampSize * 0.94,
    angleOffsetRad + 0.22,
  );
  drawWrappedStamp(
    secondary,
    size * 0.75,
    size * 0.25,
    stampSize * 0.52,
    angleOffsetRad + 0.45,
  );
  drawWrappedStamp(
    primary,
    size * 0.25,
    size * 0.75,
    stampSize * 0.52,
    angleOffsetRad - 0.35,
  );

  return tile;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export async function loadTransparentLotuses(): Promise<LotusAssetBundle> {
  if (cachedLotuses) return cachedLotuses;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const [blueImg, pinkImg] = await Promise.all([
      loadImage(LOTUS_BLUE_SRC),
      loadImage(LOTUS_PINK_SRC),
    ]);

    const blue = removeWhiteBackground(blueImg);
    const pink = removeWhiteBackground(pinkImg);

    // 4 rotating pattern variations for spin wheel slices (vivid motif fill)
    const wheelPatternCanvases = [
      createSeamlessTile(pink.canvas, blue.canvas, {
        size: 84,
        angleOffsetRad: 0,
        alpha: 0.48,
      }),
      createSeamlessTile(blue.canvas, pink.canvas, {
        size: 84,
        angleOffsetRad: 0.35,
        alpha: 0.52,
      }),
      createSeamlessTile(pink.canvas, blue.canvas, {
        size: 84,
        angleOffsetRad: -0.35,
        alpha: 0.48,
        mixBoth: true,
      }),
      createSeamlessTile(blue.canvas, pink.canvas, {
        size: 84,
        angleOffsetRad: 0.65,
        alpha: 0.52,
        mixBoth: true,
      }),
    ];

    // 4 rotating pattern tiles for UI student-name containers
    const cardPatternTiles = [
      createSeamlessTile(pink.canvas, blue.canvas, {
        size: 92,
        angleOffsetRad: 0,
        alpha: 0.34,
        tintBg: 'rgba(253, 242, 248, 0.85)',
      }),
      createSeamlessTile(blue.canvas, pink.canvas, {
        size: 92,
        angleOffsetRad: 0.32,
        alpha: 0.38,
        tintBg: 'rgba(240, 249, 255, 0.88)',
      }),
      createSeamlessTile(pink.canvas, blue.canvas, {
        size: 92,
        angleOffsetRad: -0.32,
        alpha: 0.34,
        tintBg: 'rgba(250, 245, 255, 0.86)',
        mixBoth: true,
      }),
      createSeamlessTile(blue.canvas, pink.canvas, {
        size: 92,
        angleOffsetRad: 0.55,
        alpha: 0.38,
        tintBg: 'rgba(236, 254, 255, 0.88)',
        mixBoth: true,
      }),
    ];

    cachedLotuses = {
      blueCanvas: blue.canvas,
      pinkCanvas: pink.canvas,
      blueUrl: blue.dataUrl,
      pinkUrl: pink.dataUrl,
      wheelPatternCanvases,
      cardPatternUrls: cardPatternTiles.map((c) => c.toDataURL('image/png')),
    };
    return cachedLotuses;
  })();

  return loadingPromise;
}

export function useTransparentLotusUrls(): {
  blueUrl: string;
  pinkUrl: string;
  cardPatternUrls: string[];
} {
  const [urls, setUrls] = useState<{
    blueUrl: string;
    pinkUrl: string;
    cardPatternUrls: string[];
  }>(() =>
    cachedLotuses
      ? {
          blueUrl: cachedLotuses.blueUrl,
          pinkUrl: cachedLotuses.pinkUrl,
          cardPatternUrls: cachedLotuses.cardPatternUrls,
        }
      : {
          blueUrl: LOTUS_BLUE_SRC,
          pinkUrl: LOTUS_PINK_SRC,
          cardPatternUrls: [LOTUS_PINK_SRC, LOTUS_BLUE_SRC],
        },
  );

  useEffect(() => {
    if (cachedLotuses) {
      setUrls({
        blueUrl: cachedLotuses.blueUrl,
        pinkUrl: cachedLotuses.pinkUrl,
        cardPatternUrls: cachedLotuses.cardPatternUrls,
      });
      return;
    }
    let mounted = true;
    loadTransparentLotuses()
      .then((res) => {
        if (mounted) {
          setUrls({
            blueUrl: res.blueUrl,
            pinkUrl: res.pinkUrl,
            cardPatternUrls: res.cardPatternUrls,
          });
        }
      })
      .catch(() => {
        // Keep original URLs if canvas conversion fails
      });
    return () => {
      mounted = false;
    };
  }, []);

  return urls;
}
