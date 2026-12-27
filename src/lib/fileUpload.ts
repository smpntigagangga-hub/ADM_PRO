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
