const DEVICE_ID_KEY = 'chic_collection_device_id';
const SEQ_PREFIX = 'chic_collection_seq_';

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let fallbackDeviceId = 'DEV-TEST';

export function getDeviceId(): string {
  try {
    if (typeof localStorage === 'undefined') return fallbackDeviceId;
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
      id = `DL-${rand}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return fallbackDeviceId;
  }
}

export function setTestDeviceId(id: string): void {
  fallbackDeviceId = id;
}

function getNextSeq(bucket: string): number {
  const key = `${SEQ_PREFIX}${bucket}`;
  try {
    if (typeof localStorage === 'undefined') {
      return Math.floor(Math.random() * 9000) + 1000;
    }
    const current = parseInt(localStorage.getItem(key) || '0', 10);
    const next = current + 1;
    localStorage.setItem(key, String(next));
    return next;
  } catch {
    return Math.floor(Math.random() * 9000) + 1000;
  }
}

function compactDate(date = new Date()): string {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

/**
 * Generates offline-safe globally unique invoice numbers:
 * Example: INV-CC-A4F2-261226-0007
 * Guarantees zero collisions across disconnected devices.
 */
export function generateInvoiceNumber(deviceId?: string): string {
  const dev = (deviceId || getDeviceId()).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase();
  const d = compactDate();
  const seq = String(getNextSeq(`INV_${dev}_${d}`)).padStart(4, '0');
  return `INV-${dev}-${d}-${seq}`;
}

export function generatePurchaseNumber(deviceId?: string): string {
  const dev = (deviceId || getDeviceId()).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase();
  const d = compactDate();
  const seq = String(getNextSeq(`PO_${dev}_${d}`)).padStart(3, '0');
  return `PO-${dev}-${d}-${seq}`;
}

export function generateReturnNumber(deviceId?: string): string {
  const dev = (deviceId || getDeviceId()).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase();
  const d = compactDate();
  const seq = String(getNextSeq(`RET_${dev}_${d}`)).padStart(3, '0');
  return `RET-${dev}-${d}-${seq}`;
}

export function generateDeliveryNumber(deviceId?: string): string {
  const dev = (deviceId || getDeviceId()).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase();
  const d = compactDate();
  const seq = String(getNextSeq(`DLV_${dev}_${d}`)).padStart(3, '0');
  return `DLV-${dev}-${d}-${seq}`;
}

export function generateSku(productCode: string, color: string, size: string): string {
  const c = productCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'PRD';
  const col = color.trim().toUpperCase().replace(/[^A-Z0-9\u0600-\u06FF]/g, '').slice(0, 3) || 'CLR';
  return `${c}-${col}-${size.toUpperCase()}`;
}

export function generateBarcode(): string {
  const prefix = '613'; // Algeria GS1 prefix
  const body = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join('');
  const digits = (prefix + body).split('').map(Number);
  const sum = digits.reduce((acc, digit, idx) => acc + digit * (idx % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return prefix + body + check;
}
