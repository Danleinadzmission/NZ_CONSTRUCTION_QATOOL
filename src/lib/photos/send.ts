// Runs in the browser: posts one photo's files to our upload route, reporting
// progress. Uses XMLHttpRequest (not fetch) because fetch can't report upload progress.

export type SendResult = { status: number; message: string | null };

export function sendPhoto(endpoint: string, form: FormData, onProgress?: (percent: number) => void): Promise<SendResult> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let message: string | null = null;
      try {
        message = JSON.parse(xhr.responseText).error ?? null;
      } catch {
        /* not JSON */
      }
      resolve({ status: xhr.status, message });
    };
    xhr.onerror = () => resolve({ status: 0, message: null });
    xhr.ontimeout = () => resolve({ status: 0, message: null });
    xhr.send(form);
  });
}
