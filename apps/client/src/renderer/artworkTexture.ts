import { ImageSource, Texture } from 'pixi.js';

const atlasPages = new Map<string, Promise<Texture>>();

async function fetchAtlasPage(url: string, timeoutMs: number): Promise<Texture> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Atlas page unavailable (${response.status}): ${url}`);
  const blob = await response.blob();
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return new Texture({ source: new ImageSource({ resource: bitmap, scaleMode: 'linear' }) });
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    return new Texture({ source: new ImageSource({ resource: image, scaleMode: 'linear' }) });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function loadArtworkTexture(url: string, timeoutMs: number): Promise<Texture> {
  let pending = atlasPages.get(url);
  if (!pending) {
    // Own the fetch lifetime so a failed image cannot leave a pending Pixi worker load behind.
    let timer: ReturnType<typeof setTimeout>;
    // Include decode in the deadline. Aborting fetch alone cannot stop a stalled bitmap decode.
    pending = Promise.race([
      fetchAtlasPage(url, timeoutMs),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Artwork decode timed out: ' + url)), timeoutMs);
      }),
    ]).finally(() => clearTimeout(timer)).catch(error => {
      if (atlasPages.get(url) === pending) atlasPages.delete(url);
      throw error;
    });
    atlasPages.set(url, pending);
  }
  return pending;
}
