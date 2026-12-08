// Constants mirrored verbatim from firebase-blueprint.json & firestore.rules
export const CLUB_DEFAULT_UPI = '7806653104@fam';
export const ADMIN_EMAIL = 'ns.x.play.09@gmail.com';
export const WELCOME_BONUS_AMOUNT = 18;
export const ALL_PLAYERS_BONUS_TX_ID = 'BONUS-18-ALL';

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const PHONE_PATTERN = /^[0-9]{10,15}$/;
export const ACCOUNT_NUMBER_PATTERN = /^[0-9]{10,12}$/;
export const UPI_PATTERN = /^[a-zA-Z0-9.\-_]{2,48}@[a-zA-Z0-9]{2,32}$/;
export const UTR_PATTERN = /^[0-9]{12}$/;

export const LIMITS = {
  idMax: 128,
  displayNameMin: 2,
  displayNameMax: 60,
  phoneMin: 10,
  phoneMax: 15,
  accountNumberMin: 10,
  accountNumberMax: 12,
  transferNoteMax: 120,
  emailMax: 120,
  upiMax: 80,
  bankMax: 80,
  utrMax: 100,
  lastDailyBonusMax: 32,
  methodMin: 2,
  methodMax: 60,
  destOrRefMin: 2,
  destOrRefMax: 120,
  qrOrderRefMin: 4,
  qrOrderRefMax: 60,
  reviewNoteMax: 160,
  gameMin: 2,
  gameMax: 60,
  summaryMin: 1,
  summaryMax: 240,
  periodMax: 40,
  selectionMax: 60,
  maxBalance: 1e15,
  maxTxAmount: 1e12,
} as const;

export function normalizePhoneNumber(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!PHONE_PATTERN.test(digits)) return '';
  return digits;
}

export function phoneToAuthEmail(normalizedPhone: string): string {
  return `${normalizedPhone}@phone.nsclub.app`;
}

export function isValidUpiId(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= LIMITS.upiMax && UPI_PATTERN.test(trimmed);
}

export function extractUpiFromInput(value: string): string {
  const trimmed = value.trim();
  if (trimmed.toLowerCase().startsWith('upi://')) {
    try {
      const url = new URL(trimmed);
      const pa = url.searchParams.get('pa')?.trim() || '';
      if (isValidUpiId(pa)) return pa;
    } catch {
      // Ignore malformed URI
    }
  }
  return trimmed;
}

export function isValidUtrNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!UTR_PATTERN.test(trimmed)) return false;
  if (/^(\d)\1{11}$/.test(trimmed)) return false;
  if (trimmed === '123456789012' || trimmed === '987654321098') return false;
  return true;
}

export function isValidEmailFormat(value: string): boolean {
  const trimmed = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= LIMITS.emailMax;
}

export function clampString(value: string, maxLen: number, fallback = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function makeSafeDocId(prefix: string): string {
  const raw = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, LIMITS.idMax);
}

export function normalizeAccountNumber(input: string): string {
  return input.replace(/\D/g, '').slice(0, LIMITS.accountNumberMax);
}

export function isValidAccountNumber(value: string): boolean {
  const trimmed = value.trim();
  return ACCOUNT_NUMBER_PATTERN.test(trimmed);
}

export function generateAccountNumber(seedUid?: string): string {
  let hash = 0;
  if (seedUid) {
    for (let i = 0; i < seedUid.length; i++) {
      hash = (hash * 31 + seedUid.charCodeAt(i)) % 100000000;
    }
  } else {
    hash = Math.floor(Math.random() * 100000000);
  }
  const randSuffix = Math.floor(Math.random() * 90 + 10);
  const body = String((hash + randSuffix * 13) % 100000000).padStart(8, '0');
  return `88${body}`;
}

const CLIENT_UPI_HANDLE_BANKS: Record<string, string> = {
  okaxis: 'Axis Bank (GPay)',
  okhdfcbank: 'HDFC Bank (GPay)',
  okicici: 'ICICI Bank (GPay)',
  oksbi: 'State Bank of India (GPay)',
  ybl: 'Yes Bank (PhonePe)',
  ibl: 'ICICI Bank (PhonePe)',
  axl: 'Axis Bank (PhonePe)',
  paytm: 'Paytm UPI Bank',
  ptyes: 'Yes Bank (Paytm)',
  ptsbi: 'SBI (Paytm)',
  ptaxis: 'Axis Bank (Paytm)',
  pthdfc: 'HDFC Bank (Paytm)',
  fam: 'IDFC First (FamPay)',
  apl: 'Axis Bank (Amazon Pay)',
  sbi: 'State Bank of India',
  hdfcbank: 'HDFC Bank',
  icici: 'ICICI Bank',
  axisbank: 'Axis Bank',
  kotak: 'Kotak Mahindra Bank',
  upi: 'BHIM NPCI UPI',
};

export function detectUpiBankName(upiId: string): string {
  const clean = extractUpiFromInput(upiId);
  if (!isValidUpiId(clean)) return '';
  const handle = clean.toLowerCase().split('@')[1] || '';
  if (!handle) return '';
  return CLIENT_UPI_HANDLE_BANKS[handle] || `${handle.toUpperCase()} Bank UPI`;
}

export function resolveWithdrawUpi(
  accountUpi: string,
  _hasDeposited: boolean,
  _defaultUpi = CLUB_DEFAULT_UPI
): string {
  const cleanOwnUpi = accountUpi.trim();
  if (isValidUpiId(cleanOwnUpi)) {
    return cleanOwnUpi;
  }
  return '';
}

function buildUpiQuery(
  upiId: string,
  amount: number,
  note: string,
  orderRef?: string
): string {
  const params = new URLSearchParams({
    pa: upiId,
    pn: 'NS CLUB',
    am: Math.max(1, amount).toFixed(2),
    cu: 'INR',
    tn: note.slice(0, 50),
  });
  if (orderRef) {
    params.set('tr', orderRef.slice(0, 35));
  }
  return params.toString();
}

export function buildUpiPaymentLink(
  upiId: string,
  amount: number,
  note: string,
  orderRef?: string
): string {
  return `upi://pay?${buildUpiQuery(upiId, amount, note, orderRef)}`;
}

export function buildPhonePeLink(
  upiId: string,
  amount: number,
  note: string,
  orderRef?: string
): string {
  return `phonepe://pay?${buildUpiQuery(upiId, amount, note, orderRef)}`;
}

export function buildPaytmLink(
  upiId: string,
  amount: number,
  note: string,
  orderRef?: string
): string {
  return `paytmmp://pay?${buildUpiQuery(upiId, amount, note, orderRef)}`;
}

export function buildGPayLink(
  upiId: string,
  amount: number,
  note: string,
  orderRef?: string
): string {
  return `tez://upi/pay?${buildUpiQuery(upiId, amount, note, orderRef)}`;
}

export function maskPlayerName(name: string): string {
  const clean = (name || 'Player').trim();
  if (clean.length <= 3) return 'Mem***' + clean.slice(-1);
  return `${clean.slice(0, 3)}***${clean.slice(-3).toUpperCase()}`;
}


