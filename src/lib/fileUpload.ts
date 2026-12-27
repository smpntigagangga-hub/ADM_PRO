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
