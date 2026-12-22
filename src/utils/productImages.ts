import { InventoryItem } from '../types/pos';
import imgEdibleOil from '../assets/images/prod_edible_oil_1797429664201.jpg';
import imgDairyMilk from '../assets/images/prod_dairy_milk_1797429663959.jpg';
import imgGrainsPulses from '../assets/images/prod_grains_pulses_1797429665544.jpg';
import imgTeaBeverage from '../assets/images/prod_tea_beverage_1797429663775.jpg';
import imgSnacksBiscuits from '../assets/images/prod_snacks_biscuits_1797429662597.jpg';
import imgSpicesHomecare from '../assets/images/prod_spices_homecare_1797429666043.jpg';

export function getProductImage(
  item: Pick<InventoryItem, 'category' | 'name' | 'imageUrl'>,
): string {
  if (item.imageUrl) return item.imageUrl;
  const hay = `${item.category} ${item.name}`.toLowerCase();
  if (hay.includes('oil') || hay.includes('ghee')) return imgEdibleOil;
  if (hay.includes('dairy') || hay.includes('milk') || hay.includes('butter') || hay.includes('curd')) {
    return imgDairyMilk;
  }
  if (hay.includes('tea') || hay.includes('coffee') || hay.includes('beverage') || hay.includes('drink')) {
    return imgTeaBeverage;
  }
  if (hay.includes('snack') || hay.includes('biscuit') || hay.includes('noodle') || hay.includes('maggi')) {
    return imgSnacksBiscuits;
  }
  if (
    hay.includes('masala') ||
    hay.includes('spice') ||
    hay.includes('ketchup') ||
    hay.includes('condiment') ||
    hay.includes('care') ||
    hay.includes('surf') ||
    hay.includes('colgate')
  ) {
    return imgSpicesHomecare;
  }
  return imgGrainsPulses;
}

export function compressProductImageFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function extractImageFromClipboardData(dt: DataTransfer | null | undefined): Blob | null {
  if (!dt) return null;
  if (dt.items) {
    for (let i = 0; i < dt.items.length; i++) {
      const item = dt.items[i];
      if (item.type && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) return blob;
      }
    }
  }
  if (dt.files) {
    for (let i = 0; i < dt.files.length; i++) {
      const file = dt.files[i];
      if (file.type && file.type.startsWith('image/')) {
        return file;
      }
    }
  }
  return null;
}

export function extractImageUrlFromTextOrHtml(text: string): string | null {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  const imgSrcMatch = trimmed.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgSrcMatch?.[1]) {
    const src = imgSrcMatch[1].trim();
    if (src.startsWith('data:image/') || /^https?:\/\//i.test(src)) {
      return src;
    }
  }
  return null;
}

export async function readImageFromNavigatorClipboard(): Promise<{
  imageUrl?: string;
  hint?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return { hint: 'Press Ctrl+V (or Cmd+V) here to paste your copied image.' };
  }

  try {
    if (typeof navigator.clipboard.read === 'function') {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const compressed = await compressProductImageFile(blob);
          return { imageUrl: compressed };
        }
      }
      for (const item of clipboardItems) {
        if (item.types.includes('text/html')) {
          const htmlBlob = await item.getType('text/html');
          const html = await htmlBlob.text();
          const url = extractImageUrlFromTextOrHtml(html);
          if (url) return { imageUrl: url };
        }
        if (item.types.includes('text/plain')) {
          const textBlob = await item.getType('text/plain');
          const text = await textBlob.text();
          const url = extractImageUrlFromTextOrHtml(text);
          if (url) return { imageUrl: url };
        }
      }
      return { hint: 'No image found on clipboard. Copy an image first, then paste.' };
    }
  } catch {
    // Permission denied or unsupported -> try readText fallback or Ctrl+V hint
  }

  try {
    if (typeof navigator.clipboard.readText === 'function') {
      const text = await navigator.clipboard.readText();
      const url = extractImageUrlFromTextOrHtml(text);
      if (url) return { imageUrl: url };
    }
  } catch {
    // ignore
  }

  return { hint: 'Press Ctrl+V (or Cmd+V) anywhere in this box to paste the copied image.' };
}
