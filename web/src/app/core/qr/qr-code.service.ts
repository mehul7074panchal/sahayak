import { Injectable } from '@angular/core';
import QRCode from 'qrcode';

/** Makes QR images (data URLs) for the UPI demo code and the slip. Generated in the browser, never sent. */
@Injectable({ providedIn: 'root' })
export class QrCodeService {
  toDataUrl(text: string, widthPx = 360): Promise<string> {
    return QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 2, width: widthPx, color: { dark: '#000000', light: '#FFFFFF' } });
  }
}
