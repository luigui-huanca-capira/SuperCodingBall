export type HairStyle = 'short' | 'long' | 'mohawk';

export interface CharacterCustomization {
  hairStyle: HairStyle;
  hairColor: string;
  shirtColor: string;
  shortsColor: string;
  shoesColor: string;
}

export const DEFAULT_CHARACTER_CUSTOMIZATION: CharacterCustomization = {
  hairStyle: 'short',
  hairColor: '#40251b',
  shirtColor: '#16a6b6',
  shortsColor: '#f4f7fb',
  shoesColor: '#ff8a1f'
};

export const HAIR_STYLES: readonly {id: HairStyle, name: string}[] = [
  {id: 'short', name: 'Original'},
  {id: 'long', name: 'Alternativo'},
  {id: 'mohawk', name: 'Deportivo'}
];

export const PROFILE_COLORS: readonly string[] = [
  '#20242a', '#40251b', '#7b3f00', '#f2c94c', '#ef476f',
  '#8b5cf6', '#2563eb', '#16a6b6', '#22a447', '#f4f7fb', '#ff8a1f'
];

export const OUTFIT_PRESETS = [
  {name: 'Celeste', shirtColor: '#16a6b6', shortsColor: '#f4f7fb', shoesColor: '#ff8a1f'},
  {name: 'Rojo', shirtColor: '#ef476f', shortsColor: '#20242a', shoesColor: '#f4f7fb'},
  {name: 'Azul', shirtColor: '#2563eb', shortsColor: '#f4f7fb', shoesColor: '#ff8a1f'},
  {name: 'Verde', shirtColor: '#22a447', shortsColor: '#20242a', shoesColor: '#f2c94c'},
  {name: 'Violeta', shirtColor: '#8b5cf6', shortsColor: '#f4f7fb', shoesColor: '#20242a'},
  {name: 'Naranja', shirtColor: '#ff8a1f', shortsColor: '#2563eb', shoesColor: '#f4f7fb'}
] as const;

export function recolorCharacterPixels(context: CanvasRenderingContext2D, width: number, height: number,
                                       profile: CharacterCustomization, assetName: string,
                                       referenceImage?: ImageData): void {
  const image = context.getImageData(0, 0, width, height);
  const original = new Uint8ClampedArray(image.data);
  const detectionPixels = referenceImage ? new Uint8ClampedArray(referenceImage.data) : original;
  const colors = {
    hair: hexToRgb(profile.hairColor),
    shirt: hexToRgb(profile.shirtColor),
    shorts: hexToRgb(profile.shortsColor),
    shoes: hexToRgb(profile.shoesColor)
  };
  const character = assetName.startsWith('nova') ? 'nova' : assetName;
  const palettes = CHARACTER_PALETTES[character] ?? CHARACTER_PALETTES['girl1'];
  if (character === 'nova') {
    recolorPalette(image, original, NOVA_SKIN_PALETTE, {r: 210, g: 132, b: 82});
  }
  for (let frameY = 0; frameY < height; frameY += 64) {
    for (let frameX = 0; frameX < width; frameX += 64) {
      recolorConnectedPart(image, original, width, frameX, frameY, character, 'hair', palettes.hair, colors.hair);
      recolorConnectedPart(image, original, width, frameX, frameY, character, 'shirt', palettes.shirt, colors.shirt);
      if (referenceImage) {
        recolorFromReferenceMask(image, original, detectionPixels, width, frameX, frameY,
          CHARACTER_PALETTES['girl1'].shorts, colors.shorts);
        recolorFromReferenceMask(image, original, detectionPixels, width, frameX, frameY,
          CHARACTER_PALETTES['girl1'].shoes, colors.shoes);
      } else {
        recolorConnectedPart(image, original, width, frameX, frameY, character,
          'shorts', palettes.shorts, colors.shorts);
        recolorConnectedPart(image, original, width, frameX, frameY, character,
          'shoes', palettes.shoes, colors.shoes);
      }
    }
  }
  context.putImageData(image, 0, 0);
}

type RgbTuple = readonly [number, number, number];

const CHARACTER_PALETTES: Record<string, {hair: readonly RgbTuple[], shirt: readonly RgbTuple[],
  shorts: readonly RgbTuple[], shoes: readonly RgbTuple[]}> = {
  girl1: {
    hair: [[28, 34, 34], [49, 49, 62], [16, 20, 20], [74, 80, 87]],
    shirt: [[70, 106, 201], [60, 73, 173], [97, 160, 239], [50, 45, 106]],
    shorts: [[130, 23, 28], [171, 30, 30], [101, 17, 23], [65, 43, 41]],
    shoes: [[116, 75, 48], [98, 53, 28], [95, 69, 57], [126, 78, 32]]
  },
  nova: {
    hair: [[71, 10, 87], [97, 14, 117], [72, 11, 88], [93, 14, 113]],
    shirt: [[43, 231, 220], [37, 199, 189], [66, 255, 244], [34, 122, 117]],
    shorts: [[153, 129, 0], [202, 169, 0], [119, 100, 0], [76, 64, 0]],
    shoes: [[137, 115, 0], [116, 97, 0], [76, 63, 0], [93, 78, 0]]
  },
  leo: {
    hair: [[123, 137, 158], [120, 168, 188], [151, 211, 236], [158, 220, 246]],
    shirt: [[62, 178, 80], [46, 109, 56], [72, 207, 94]],
    shorts: [[181, 92, 9], [167, 85, 8], [217, 110, 11], [138, 70, 7]],
    shoes: [[68, 34, 3], [123, 62, 6], [104, 53, 5], [107, 54, 5]]
  }
};

const NOVA_SKIN_PALETTE: readonly RgbTuple[] = [
  [184, 155, 0], [139, 117, 0], [112, 94, 0], [217, 182, 0]
];

function matchesPalette(r: number, g: number, b: number, palette: readonly RgbTuple[]): boolean {
  return palette.some(([red, green, blue]) => {
    const distance = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
    return distance <= 700;
  });
}

function recolorPalette(image: ImageData, original: Uint8ClampedArray, palette: readonly RgbTuple[],
                        target: {r: number, g: number, b: number}): void {
  for (let pixel = 0; pixel < original.length; pixel += 4) {
    if (!matchesPalette(original[pixel], original[pixel + 1], original[pixel + 2], palette)) continue;
    const light = Math.max(0.32, Math.max(original[pixel], original[pixel + 1], original[pixel + 2]) / 217);
    image.data[pixel] = Math.min(255, Math.round(target.r * light));
    image.data[pixel + 1] = Math.min(255, Math.round(target.g * light));
    image.data[pixel + 2] = Math.min(255, Math.round(target.b * light));
  }
}

function recolorFromReferenceMask(image: ImageData, original: Uint8ClampedArray,
                                  reference: Uint8ClampedArray, width: number,
                                  frameX: number, frameY: number, palette: readonly RgbTuple[],
                                  target: {r: number, g: number, b: number}): void {
  for (let localY = 0; localY < 64; localY++) {
    for (let localX = 0; localX < 64; localX++) {
      const x = frameX + localX;
      const y = frameY + localY;
      if (x >= image.width || y >= image.height) continue;
      const pixel = (y * width + x) * 4;
      if (original[pixel + 3] === 0
        || !matchesPalette(reference[pixel], reference[pixel + 1], reference[pixel + 2], palette)) continue;
      const light = Math.max(0.3, Math.max(original[pixel], original[pixel + 1], original[pixel + 2]) / 255);
      image.data[pixel] = Math.round(target.r * light);
      image.data[pixel + 1] = Math.round(target.g * light);
      image.data[pixel + 2] = Math.round(target.b * light);
    }
  }
}

type CharacterPart = 'hair' | 'shirt' | 'shorts' | 'shoes';

function recolorConnectedPart(image: ImageData, original: Uint8ClampedArray, imageWidth: number,
                              frameX: number, frameY: number, character: string,
                              part: CharacterPart, palette: readonly RgbTuple[],
                              target: {r: number, g: number, b: number}): void {
  const visited = new Uint8Array(64 * 64);
  for (let localY = 0; localY < 64; localY++) {
    for (let localX = 0; localX < 64; localX++) {
      const localIndex = localY * 64 + localX;
      if (visited[localIndex] || !isPalettePixel(image, original, imageWidth, frameX + localX, frameY + localY, palette)) continue;
      const queue = [localIndex];
      const component: number[] = [];
      visited[localIndex] = 1;
      let touchesAnchor = false;
      while (queue.length) {
        const current = queue.pop()!;
        component.push(current);
        const x = current % 64;
        const y = Math.floor(current / 64);
        touchesAnchor ||= isPartAnchor(part, x, y);
        for (const [nextX, nextY] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nextX < 0 || nextX >= 64 || nextY < 0 || nextY >= 64) continue;
          const next = nextY * 64 + nextX;
          if (visited[next] || !isPalettePixel(image, original, imageWidth, frameX + nextX, frameY + nextY, palette)) continue;
          visited[next] = 1;
          queue.push(next);
        }
      }
      if (!touchesAnchor) continue;
      for (const point of component) {
        const localX = point % 64;
        const localY = Math.floor(point / 64);
        if (!canRecolorPartPixel(character, part, localX, localY)) continue;
        const x = frameX + localX;
        const y = frameY + localY;
        const pixel = (y * imageWidth + x) * 4;
        const light = Math.max(0.28, Math.max(image.data[pixel], image.data[pixel + 1], image.data[pixel + 2]) / 255);
        image.data[pixel] = Math.round(target.r * light);
        image.data[pixel + 1] = Math.round(target.g * light);
        image.data[pixel + 2] = Math.round(target.b * light);
      }
    }
  }
}

function canRecolorPartPixel(character: string, part: CharacterPart, x: number, y: number): boolean {
  if (character !== 'nova') return true;
  if (part === 'shorts') return x >= 18 && x <= 46 && y >= 35 && y <= 44;
  if (part === 'shoes') return x >= 14 && x <= 50 && y >= 51;
  return true;
}

function isPalettePixel(image: ImageData, original: Uint8ClampedArray, width: number, x: number, y: number,
                        palette: readonly RgbTuple[]): boolean {
  if (x >= image.width || y >= image.height) return false;
  const pixel = (y * width + x) * 4;
  return original[pixel + 3] > 0
    && matchesPalette(original[pixel], original[pixel + 1], original[pixel + 2], palette);
}

function isPartAnchor(part: CharacterPart, x: number, y: number): boolean {
  if (part === 'hair') return x >= 10 && x <= 54 && y <= 31;
  if (part === 'shirt') return x >= 18 && x <= 46 && y >= 22 && y <= 44;
  if (part === 'shorts') return x >= 20 && x <= 44 && y >= 34 && y <= 53;
  return x >= 12 && x <= 52 && y >= 46;
}

function hexToRgb(hex: string): {r: number, g: number, b: number} {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return {r: value >> 16, g: (value >> 8) & 255, b: value & 255};
}
