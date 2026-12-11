import type { jsPDF } from 'jspdf';

type FontStyle = 'normal' | 'medium' | 'semibold' | 'bold';

interface FontSpec {
  vfsName: string;
  style: FontStyle;
  loadUrl: () => Promise<{ default: string }>;
}

interface LoadedFont {
  vfsName: string;
  style: FontStyle;
  base64: string;
}

const FONT_FAMILY = 'PlusJakartaSans';

const FONT_SPECS: readonly FontSpec[] = [
  {
    vfsName: 'PlusJakartaSans-Regular.ttf',
    style: 'normal',
    loadUrl: () => import('../assets/fonts/pdf/PlusJakartaSans-Regular.ttf?url'),
  },
  {
    vfsName: 'PlusJakartaSans-Medium.ttf',
    style: 'medium',
    loadUrl: () => import('../assets/fonts/pdf/PlusJakartaSans-Medium.ttf?url'),
  },
  {
    vfsName: 'PlusJakartaSans-SemiBold.ttf',
    style: 'semibold',
    loadUrl: () => import('../assets/fonts/pdf/PlusJakartaSans-SemiBold.ttf?url'),
  },
  {
    vfsName: 'PlusJakartaSans-Bold.ttf',
    style: 'bold',
    loadUrl: () => import('../assets/fonts/pdf/PlusJakartaSans-Bold.ttf?url'),
  },
];

let fontsLoadPromise: Promise<LoadedFont[]> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x2000;
  const chunks: string[] = [];

  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }

  return btoa(chunks.join(''));
}

async function fetchFontBase64(spec: FontSpec): Promise<LoadedFont> {
  const { default: url } = await spec.loadUrl();
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load font ${spec.vfsName}: ${response.status} ${response.statusText}`);
  }
  const buffer = await response.arrayBuffer();
  return {
    vfsName: spec.vfsName,
    style: spec.style,
    base64: arrayBufferToBase64(buffer),
  };
}

function loadAllFonts(): Promise<LoadedFont[]> {
  if (!fontsLoadPromise) {
    fontsLoadPromise = Promise.all(FONT_SPECS.map(fetchFontBase64)).catch((err) => {
      fontsLoadPromise = null;
      throw err;
    });
  }
  return fontsLoadPromise;
}

/**
 * Lazy-loads the Plus Jakarta Sans TTFs (cached at module level) and registers
 * 'normal', 'medium', 'semibold', and 'bold' styles on the given jsPDF instance.
 */
export async function registerPlusJakartaSans(doc: jsPDF): Promise<void> {
  const fonts = await loadAllFonts();
  for (const font of fonts) {
    doc.addFileToVFS(font.vfsName, font.base64);
    doc.addFont(font.vfsName, FONT_FAMILY, font.style);
  }
}
