import { Platform } from 'react-native';

export function pickPhoto(onPick: (dataUrl: string) => void, onError: (message: string) => void) {
  pickPhotos({ multiple: false }, (urls) => urls[0] && onPick(urls[0]), onError);
}

export function pickPhotos(
  options: { capture?: boolean; multiple?: boolean },
  onPick: (dataUrls: string[]) => void,
  onError: (message: string) => void,
) {
  if (Platform.OS !== 'web' || !('document' in globalThis)) {
    onError('Use the photo library on this device, or add the picture from the browser demo.');
    return;
  }
  const doc = globalThis.document;
  const input = doc.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  if (options.capture) input.setAttribute('capture', 'environment');
  if (options.multiple) input.multiple = true;
  input.onchange = () => {
    const files = [...(input.files ?? [])].slice(0, 4);
    if (!files.length) return;
    const urls: string[] = [];
    let left = files.length;
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new globalThis.Image();
        img.onload = () => {
          const max = 900;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = doc.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          urls.push(canvas.toDataURL('image/jpeg', 0.65));
          left -= 1;
          if (left === 0) onPick(urls);
        };
        img.onerror = () => onError('That file is not an image.');
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };
  input.click();
}
