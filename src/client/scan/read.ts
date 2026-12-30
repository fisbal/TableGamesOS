/** Finds a QR code in a picture of the camera. ZXing (MIT) is fetched when somebody scans, never before; Android's own reader helps where the browser has it. */
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url';

interface Detector { detect(x: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

export async function makeReader(): Promise<(v: HTMLVideoElement) => Promise<string>> {
  let own: Detector | null = null;
  const D = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (D) own = await D.getSupportedFormats().then((f) => (f.includes('qr_code') ? new D({ formats: ['qr_code'] }) : null), () => null);
  // from our own site, not from the library's server
  await prepareZXingModule({ overrides: { locateFile: (path: string, dir: string) => (path.endsWith('.wasm') ? wasm : dir + path) }, fireImmediately: true });
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true })!;
  return async (v) => {
    const w = v.videoWidth, h = v.videoHeight;
    if (!w) return '';
    if (own) {
      const found = await own.detect(v).catch(() => (own = null));
      if (found?.length) return found[0]!.rawValue;
    }
    // every pixel counts: a TV across the room is small in the picture
    if (c.width !== w || c.height !== h) (c.width = w), (c.height = h);
    g.drawImage(v, 0, 0);
    return (await readBarcodes(g.getImageData(0, 0, w, h), { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }))[0]?.text ?? '';
  };
}
