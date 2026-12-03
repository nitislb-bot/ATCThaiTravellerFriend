export interface CompressedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  fileName: string;
}

/**
 * Compresses and resizes a user-selected or camera-captured image on-device
 * using HTML5 Canvas so it fits safely inside Firestore's document size limit
 * while preserving clean visual quality for showcase albums.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDataUrlLength = 380000
): Promise<CompressedImageResult> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP)');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้ กรุณาลองไฟล์อื่น'));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;

    const renderScaledJpeg = (
      maxSide: number,
      quality: number
    ): { dataUrl: string; width: number; height: number } => {
      const ratio = Math.min(1, maxSide / Math.max(naturalW, naturalH));
      const targetW = Math.max(1, Math.round(naturalW * ratio));
      const targetH = Math.max(1, Math.round(naturalH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('เบราว์เซอร์ไม่รองรับการย่อขนาดรูปภาพ');
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return {
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        width: targetW,
        height: targetH,
      };
    };

    const compressionSteps: [number, number][] = [
      [1280, 0.8],
      [1080, 0.72],
      [900, 0.62],
      [760, 0.52],
      [600, 0.45],
      [480, 0.4],
    ];

    let bestResult = renderScaledJpeg(1280, 0.8);
    for (const [maxSide, quality] of compressionSteps) {
      bestResult = renderScaledJpeg(maxSide, quality);
      if (bestResult.dataUrl.length <= maxDataUrlLength) {
        break;
      }
    }

    if (!bestResult.dataUrl || bestResult.dataUrl.length > 440000) {
      throw new Error('ไฟล์รูปภาพมีความละเอียดสูงเกินไป กรุณาเลือกรูปภาพที่มีขนาดเล็กลง');
    }

    const sanitizedName = (file.name || 'uploaded-photo.jpg')
      .replace(/\.[^/.]+$/, '')
      .trim()
      .slice(0, 120);

    return {
      dataUrl: bestResult.dataUrl,
      width: bestResult.width,
      height: bestResult.height,
      fileName: sanitizedName || 'ภาพถ่ายเพิ่มเติม',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
