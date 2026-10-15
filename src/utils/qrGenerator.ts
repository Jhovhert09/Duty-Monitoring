import QRCode from 'qrcode';

export async function generateQRDataUrl(data: string, options?: QRCode.QRCodeToDataURLOptions): Promise<string> {
  try {
    return await QRCode.toDataURL(data, {
      width: options?.width || 360,
      margin: options?.margin ?? 2,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'H',
      ...options,
    });
  } catch (err) {
    console.error('Failed to generate QR data URL', err);
    throw err;
  }
}

export async function generateQRSvgString(data: string): Promise<string> {
  try {
    return await QRCode.toString(data, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Failed to generate QR SVG', err);
    throw err;
  }
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
