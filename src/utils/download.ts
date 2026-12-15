function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1000);
}

function parseFilenameFromDisposition(disposition: string | null, fallbackName: string): string {
  if (!disposition) return fallbackName;
  const match = /filename\*?=(?:UTF-8''|"?)([^";\n]+)"?/i.exec(disposition);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1].replace(/['"]/g, '').trim());
    } catch {
      return match[1].replace(/['"]/g, '').trim();
    }
  }
  return fallbackName;
}

function downloadBlobViaXhr(
  url: string
): Promise<{ status: number; blob: Blob; disposition: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'blob';
    xhr.withCredentials = true;
    xhr.onload = () => {
      resolve({
        status: xhr.status,
        blob: xhr.response as Blob,
        disposition: xhr.getResponseHeader('Content-Disposition'),
      });
    };
    xhr.onerror = () => reject(new Error('Network error while downloading file.'));
    xhr.ontimeout = () => reject(new Error('Download request timed out.'));
    xhr.timeout = 120000;
    xhr.send();
  });
}

export async function downloadApiFile(url: string, fallbackFileName: string): Promise<void> {
  let status = 0;
  let blob: Blob | null = null;
  let disposition: string | null = null;

  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    status = res.status;
    disposition = res.headers.get('Content-Disposition');
    blob = await res.blob();
  } catch {
    const xhrRes = await downloadBlobViaXhr(url);
    status = xhrRes.status;
    disposition = xhrRes.disposition;
    blob = xhrRes.blob;
  }

  if (status < 200 || status >= 300 || !blob) {
    let errorDetail = `Download failed (HTTP ${status || 'network'}).`;
    if (blob) {
      try {
        const text = await blob.text();
        const parsed = JSON.parse(text) as { error?: string };
        if (parsed.error) errorDetail = parsed.error;
      } catch {
        // Keep default message
      }
    }
    throw new Error(errorDetail);
  }

  const finalName = parseFilenameFromDisposition(disposition, fallbackFileName);
  triggerBlobDownload(blob, finalName);
}
