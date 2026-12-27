const MAX_CLIENT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface EncodedFilePayload {
  readonly fileName: string;
  readonly mimeType: string;
  readonly dataBase64: string;
}

/**
 * Mengonversi File dari input browser menjadi payload base64 untuk dikirim ke API server.
 */
export function readFileAsBase64(file: File): Promise<EncodedFilePayload> {
  if (file.size > MAX_CLIENT_FILE_BYTES) {
    return Promise.reject(
      new Error('Ukuran file melebihi batas maksimal 10 MB.')
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat Anda.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? (result.split(',')[1] ?? '') : result;
      resolve({
        fileName: file.name,
        mimeType: file.type || '',
        dataBase64: base64,
      });
    };
    reader.readAsDataURL(file);
  });
}

const MAX_IMAGE_DATA_BYTES = 1.2 * 1024 * 1024; // ~1.2 MB
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

/**
 * Mengonversi file gambar (PNG/JPG/WEBP) menjadi Data URL aman untuk logo, banner, atau foto profil.
 */
export function readImageAsDataUrl(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    return Promise.reject(
      new Error('Format gambar harus PNG, JPG, atau WEBP.')
    );
  }
  if (file.size > MAX_IMAGE_DATA_BYTES) {
    return Promise.reject(
      new Error('Ukuran gambar maksimal 1,2 MB agar halaman cepat dimuat.')
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        reject(new Error('Isi file gambar tidak valid.'));
        return;
      }
      resolve(result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Mengompres gambar (PNG/JPG/WEBP) melalui Canvas agar aman disimpan di Firestore
 * dan mematuhi batas ukuran di firestore.rules (logo <= 120 KB, banner <= 350 KB).
 */
export async function readCompressedImageDataUrl(
  file: File,
  options: {
    readonly maxWidth: number;
    readonly maxHeight: number;
    readonly maxDataUrlLength: number;
    readonly preferPng?: boolean;
  }
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Format gambar harus PNG, JPG, atau WEBP.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran file gambar asli maksimal 5 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        reject(new Error('Isi file gambar tidak valid.'));
        return;
      }
      resolve(result);
    };
    reader.readAsDataURL(file);
  });

  if (
    rawDataUrl.length <= options.maxDataUrlLength &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawDataUrl)
  ) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memproses gambar untuk dikompres.'));
    image.src = rawDataUrl;
  });

  let width = img.naturalWidth || options.maxWidth;
  let height = img.naturalHeight || options.maxHeight;
  const scale = Math.min(1, options.maxWidth / width, options.maxHeight / height);
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const qualities = [0.85, 0.72, 0.58, 0.45, 0.35];
  const mimes: string[] = options.preferPng
    ? ['image/webp', 'image/png', 'image/jpeg']
    : ['image/webp', 'image/jpeg'];

  for (let pass = 0; pass < 3; pass += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung kompresi gambar otomatis.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of mimes) {
      for (const quality of qualities) {
        const candidate = canvas.toDataURL(mime, quality);
        if (
          candidate.length <= options.maxDataUrlLength &&
          /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(candidate)
        ) {
          return candidate;
        }
      }
    }

    width = Math.max(120, Math.round(width * 0.75));
    height = Math.max(80, Math.round(height * 0.75));
  }

  throw new Error(
    'Gambar terlalu detail/besar untuk dikompres otomatis. Gunakan gambar dengan ukuran file lebih kecil.'
  );
}

