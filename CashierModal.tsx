import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Landmark,
  QrCode,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AccountLookupResult,
  BetRecord,
  DepositVerificationRequest,
  GatewaySettings,
  GlobalBetRecord,
  P2pOrder,
  PlayerTransferResult,
  ServerPaymentConfig,
  UpiVpaVerificationResult,
  UserAccount,
  WalletTransaction,
  WithdrawRequest,
  WithdrawResult,
} from '../types/casino';
import { formatCurrency } from '../utils/rng';
import { maskPlayerName } from '../utils/validation';
import {
  buildGPayLink,
  buildPaytmLink,
  buildPhonePeLink,
  buildUpiPaymentLink,
  CLUB_DEFAULT_UPI,
  detectUpiBankName,
  extractUpiFromInput,
  isValidAccountNumber,
  isValidUpiId,
  isValidUtrNumber,
  normalizeAccountNumber,
  resolveWithdrawUpi,
} from '../utils/validation';
import { WalletHistoryCard } from './WalletHistoryCard';

interface CashierModalProps {
  open: boolean;
  initialMode?: 'deposit' | 'withdraw' | 'transfer' | 'records';
  onClose: () => void;
  account: UserAccount;
  isAdmin?: boolean;
  depositRequests?: DepositVerificationRequest[];
  withdrawRequests?: WithdrawRequest[];
  p2pOrders?: P2pOrder[];
  onRefreshP2pOrders?: () => Promise<void>;
  gatewaySettings?: GatewaySettings;
  serverPaymentConfig?: ServerPaymentConfig;
  onDepositChips: (
    amount: number,
    method: string,
    utr: string,
    qrOrderRef: string,
    ownUpi?: string,
    receiverDest?: string
  ) => Promise<{ ok: boolean; status: 'credited' | 'pending' | 'rejected'; message: string }>;
  onSubmitP2pDeposit?: (
    order: P2pOrder,
    utr: string,
    ownUpi?: string
  ) => Promise<{ ok: boolean; status: 'credited' | 'pending' | 'rejected'; message: string }>;
  onConfirmP2pReceipt?: (order: P2pOrder) => Promise<{ ok: boolean; error?: string }>;
  onRejectP2pClaim?: (order: P2pOrder) => Promise<{ ok: boolean; error?: string }>;
  onCancelP2pOrder?: (order: P2pOrder) => Promise<{ ok: boolean; error?: string }>;
  onCreateGatewayOrder?: (
    amount: number,
    qrOrderRef: string,
    mode?: 'auto' | 'club_qr'
  ) => Promise<{
    ok: boolean;
    gateway?: 'razorpay' | 'cashfree' | 'manual';
    orderId?: string;
    razorpayKeyId?: string;
    amountPaise?: number;
    paymentSessionId?: string;
    cfPayData?: Record<string, unknown>;
    merchantUpi?: string;
    error?: string;
  }>;
  onVerifyGatewayDeposit?: (params: {
    gateway: 'razorpay' | 'cashfree';
    qrOrderRef: string;
    orderId: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    ownUpi?: string;
  }) => Promise<{ ok: boolean; status: 'credited' | 'pending' | 'rejected'; message: string }>;
  onAdminApproveRequest?: (req: DepositVerificationRequest) => Promise<{ ok: boolean; error?: string }>;
  onAdminRejectRequest?: (req: DepositVerificationRequest) => Promise<{ ok: boolean; error?: string }>;
  onAdminRecordUtr?: (utr: string, amount: number, qrOrderRef?: string) => Promise<{ ok: boolean; error?: string }>;
  onAdminApproveWithdrawal?: (req: WithdrawRequest, customUtr?: string) => Promise<{ ok: boolean; error?: string }>;
  onAdminRejectWithdrawal?: (req: WithdrawRequest, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateGatewayConfig?: (next: Partial<GatewaySettings>) => Promise<{ ok: boolean; error?: string }>;
  onWithdrawChips: (amount: number, method: string, destination: string) => Promise<WithdrawResult>;
  onVerifyWithdrawUpi?: (vpa: string) => Promise<UpiVpaVerificationResult>;
  onCheckBankPayoutStatus?: (
    req: WithdrawRequest
  ) => Promise<{ ok: boolean; status?: 'Completed' | 'Pending' | 'Rejected'; utr?: string; message: string }>;
  onLookupAccountNumber?: (acctInput: string) => Promise<AccountLookupResult>;
  onTransferToPlayer?: (
    recipientAcctInput: string,
    amount: number,
    noteInput?: string
  ) => Promise<PlayerTransferResult>;
  transactions: WalletTransaction[];
  history: BetRecord[];
  globalHistory?: GlobalBetRecord[];
  onClearHistory: () => Promise<void>;
  soundMuted: boolean;
  onToggleSound: () => void;
}

type DepositChannel = 'UPI QR' | 'PhonePe' | 'Paytm / GPay';
type WithdrawChannel = 'UPI ID Transfer' | 'UPI QR Payout';

const DEPOSIT_CHANNELS: DepositChannel[] = ['UPI QR', 'PhonePe', 'Paytm / GPay'];
const WITHDRAW_CHANNELS: WithdrawChannel[] = ['UPI ID Transfer', 'UPI QR Payout'];

function createQrOrderRef(): string {
  return `NSQR${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CashierModal({
  open,
  initialMode = 'deposit',
  onClose,
  account,
  isAdmin = false,
  depositRequests = [],
  withdrawRequests = [],
  p2pOrders = [],
  onRefreshP2pOrders,
  gatewaySettings = { autoSettle: true, provider: 'cashfree' },
  serverPaymentConfig = {
    merchantUpi: CLUB_DEFAULT_UPI,
    depositGateway: 'manual',
    payoutGateway: 'manual',
  },
  onDepositChips,
  onSubmitP2pDeposit,
  onConfirmP2pReceipt,
  onRejectP2pClaim,
  onCancelP2pOrder,
  onCreateGatewayOrder,
  onVerifyGatewayDeposit,
  onAdminApproveRequest,
  onAdminRejectRequest,
  onAdminRecordUtr,
  onAdminApproveWithdrawal,
  onAdminRejectWithdrawal,
  onUpdateGatewayConfig,
  onWithdrawChips,
  onVerifyWithdrawUpi,
  onCheckBankPayoutStatus,
  onLookupAccountNumber,
  onTransferToPlayer,
  transactions,
  history,
  globalHistory = [],
  onClearHistory,
  soundMuted,
  onToggleSound,
}: CashierModalProps) {
  const [mode, setMode] = useState<'deposit' | 'withdraw' | 'transfer' | 'records' | 'verify'>(initialMode);
  const [adminTab, setAdminTab] = useState<'withdrawals' | 'deposits' | 'p2p' | 'gateway'>('withdrawals');
  const [recordsScope, setRecordsScope] = useState<'global' | 'mine'>('global');

  const [depositAmount, setDepositAmount] = useState<number>(500);
  const [depositChannel, setDepositChannel] = useState<DepositChannel>('UPI QR');
  const [depositOwnUpi, setDepositOwnUpi] = useState<string>(account.upiId || '');
  const [depositUtr, setDepositUtr] = useState<string>('');
  const [selectedP2pOrder, setSelectedP2pOrder] = useState<P2pOrder | null>(null);
  const [qrOrderRef, setQrOrderRef] = useState<string>(() => createQrOrderRef());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [activeCfOrderId, setActiveCfOrderId] = useState<string>('');

  const [withdrawAmount, setWithdrawAmount] = useState<number>(100);
  const [withdrawChannel, setWithdrawChannel] = useState<WithdrawChannel>('UPI ID Transfer');
  const [withdrawDest, setWithdrawDest] = useState<string>(
    resolveWithdrawUpi(
      account.upiId,
      account.hasDeposited,
      gatewaySettings.merchantUpi || serverPaymentConfig.merchantUpi || CLUB_DEFAULT_UPI
    )
  );
  const [withdrawQrDataUrl, setWithdrawQrDataUrl] = useState<string>('');
  const [verifyingWithdrawUpi, setVerifyingWithdrawUpi] = useState<boolean>(false);
  const [verifiedUpiInfo, setVerifiedUpiInfo] = useState<UpiVpaVerificationResult | null>(null);
  const [checkingReqId, setCheckingReqId] = useState<string | null>(null);

  const [transferAcctInput, setTransferAcctInput] = useState<string>('');
  const [transferAmount, setTransferAmount] = useState<number>(100);
  const [transferNote, setTransferNote] = useState<string>('');
  const [verifiedRecipient, setVerifiedRecipient] = useState<{
    accountNumber: string;
    displayName: string;
  } | null>(null);
  const [verifyingAcct, setVerifyingAcct] = useState<boolean>(false);
  const [copiedOwnAcct, setCopiedOwnAcct] = useState<boolean>(false);

  const [adminUtrInput, setAdminUtrInput] = useState('');
  const [adminAmtInput, setAdminAmtInput] = useState('500');
  const [manualUtrInput, setManualUtrInput] = useState<{ [reqId: string]: string }>({});

  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' | 'warn' } | null>(null);

  const activeMerchantUpi =
    gatewaySettings.merchantUpi || serverPaymentConfig.merchantUpi || CLUB_DEFAULT_UPI;
  const targetReceiverUpi = selectedP2pOrder ? selectedP2pOrder.sellerUpi : activeMerchantUpi;
  const targetAmount = selectedP2pOrder ? selectedP2pOrder.amount : Math.max(10, depositAmount || 10);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setNotice(null);
    setDepositOwnUpi(account.upiId || '');
    setDepositUtr('');
    setSelectedP2pOrder(null);
    setQrOrderRef(createQrOrderRef());
    setTransferAcctInput('');
    setTransferNote('');
    setVerifiedRecipient(null);
    setVerifiedUpiInfo(null);
    setCheckingReqId(null);
    setWithdrawDest(resolveWithdrawUpi(account.upiId, account.hasDeposited, activeMerchantUpi));
    if (onRefreshP2pOrders) {
      void onRefreshP2pOrders();
    }
  }, [initialMode, open, account.upiId, account.hasDeposited, activeMerchantUpi, onRefreshP2pOrders]);

  const upiPayHref = useMemo(() => {
    const note = selectedP2pOrder
      ? `NSCLUB-P2P-${selectedP2pOrder.orderId.slice(-6)}`
      : `NSCLUB-${qrOrderRef}`;
    const ref = selectedP2pOrder ? selectedP2pOrder.orderId : qrOrderRef;
    if (depositChannel === 'PhonePe') return buildPhonePeLink(targetReceiverUpi, targetAmount, note, ref);
    if (depositChannel === 'Paytm / GPay') return buildPaytmLink(targetReceiverUpi, targetAmount, note, ref);
    return buildUpiPaymentLink(targetReceiverUpi, targetAmount, note, ref);
  }, [depositChannel, targetReceiverUpi, targetAmount, qrOrderRef, selectedP2pOrder]);

  const gpayPayHref = useMemo(
    () =>
      buildGPayLink(
        targetReceiverUpi,
        targetAmount,
        selectedP2pOrder
          ? `NSCLUB-P2P-${selectedP2pOrder.orderId.slice(-6)}`
          : `NSCLUB-${qrOrderRef}`,
        selectedP2pOrder ? selectedP2pOrder.orderId : qrOrderRef
      ),
    [targetReceiverUpi, targetAmount, qrOrderRef, selectedP2pOrder]
  );

  useEffect(() => {
    if (!open || mode !== 'deposit') return;
    let active = true;
    QRCode.toDataURL(upiPayHref, {
      width: 196,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, mode, upiPayHref]);

  const cleanWithdrawUpiPreview = useMemo(
    () => extractUpiFromInput(withdrawDest),
    [withdrawDest]
  );

  useEffect(() => {
    if (!open || mode !== 'withdraw' || withdrawChannel !== 'UPI QR Payout') {
      setWithdrawQrDataUrl('');
      return;
    }
    if (!isValidUpiId(cleanWithdrawUpiPreview)) {
      setWithdrawQrDataUrl('');
      return;
    }
    let active = true;
    const payoutUri = buildUpiPaymentLink(
      cleanWithdrawUpiPreview,
      Math.max(100, withdrawAmount || 100),
      `NSCLUB-PAYOUT`
    );
    QRCode.toDataURL(payoutUri, {
      width: 148,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setWithdrawQrDataUrl(url);
      })
      .catch(() => {
        if (active) setWithdrawQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, mode, withdrawChannel, cleanWithdrawUpiPreview, withdrawAmount]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const openP2pPool = p2pOrders.filter((o) => o.status === 'Open' && o.sellerUid !== account.uid);
  const mySellerP2pOrders = p2pOrders.filter((o) => o.sellerUid === account.uid);
  const myBankWithdrawals = withdrawRequests.filter((w) => w.uid === account.uid);
  const myBuyerPendingP2p = p2pOrders.filter((o) => o.buyerUid === account.uid && o.status === 'Paid');
  const paidP2pAttentionCount = p2pOrders.filter((o) => o.status === 'Paid').length;

  const detectedWithdrawBank = isValidUpiId(cleanWithdrawUpiPreview)
    ? detectUpiBankName(cleanWithdrawUpiPreview)
    : '';

  const pendingDepositCount = depositRequests.filter((r) => r.status === 'Pending').length;
  const pendingWithdrawCount = withdrawRequests.filter((r) => r.status === 'Pending').length;
  const pendingTotalCount = pendingDepositCount + pendingWithdrawCount + paidP2pAttentionCount;

  const copyClubUpi = () => {
    navigator.clipboard?.writeText(targetReceiverUpi).catch(() => {});
    setCopiedUpi(true);
    window.setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleDepositSubmit = async () => {
    const cleanUtr = depositUtr.trim();
    if (!isValidUtrNumber(cleanUtr)) {
      setNotice({
        text: 'Enter a valid 12-digit numeric UTR from your UPI payment receipt. Balance will NOT increase without a real matching UTR.',
        tone: 'err',
      });
      return;
    }
    const cleanOwnUpi = depositOwnUpi.trim();
    if (cleanOwnUpi && !isValidUpiId(cleanOwnUpi)) {
      setNotice({ text: 'Enter a valid personal UPI ID (e.g. name@upi) or leave blank.', tone: 'err' });
      return;
    }

    if (selectedP2pOrder && onSubmitP2pDeposit) {
      setSubmitting(true);
      setNotice(null);
      try {
        const res = await onSubmitP2pDeposit(selectedP2pOrder, cleanUtr, cleanOwnUpi);
        if (res.ok) {
          setNotice({ text: res.message, tone: 'ok' });
          setDepositUtr('');
          setSelectedP2pOrder(null);
        } else {
          setNotice({ text: res.message, tone: 'err' });
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!Number.isFinite(depositAmount) || depositAmount < 10) {
      setNotice({ text: 'Minimum deposit is ₹10.00.', tone: 'err' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await onDepositChips(
        depositAmount,
        depositChannel,
        cleanUtr,
        qrOrderRef,
        cleanOwnUpi,
        activeMerchantUpi
      );
      if (res.status === 'credited') {
        setNotice({ text: res.message, tone: 'ok' });
        setDepositUtr('');
        setQrOrderRef(createQrOrderRef());
      } else if (res.status === 'pending') {
        setNotice({ text: res.message, tone: 'warn' });
        setDepositUtr('');
      } else {
        setNotice({ text: res.message, tone: 'err' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLiveGatewayDeposit = async () => {
    if (!onCreateGatewayOrder || !onVerifyGatewayDeposit) return;
    if (!Number.isFinite(depositAmount) || depositAmount < 10) {
      setNotice({ text: 'Minimum deposit is ₹10.00.', tone: 'err' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const orderRes = await onCreateGatewayOrder(depositAmount, qrOrderRef, 'auto');
      if (!orderRes.ok || !orderRes.orderId) {
        setNotice({ text: orderRes.error || 'Could not start live gateway checkout.', tone: 'err' });
        return;
      }

      if (orderRes.gateway === 'razorpay' && orderRes.razorpayKeyId) {
        const loaded = await loadRazorpayCheckoutScript();
        if (!loaded) {
          setNotice({ text: 'Could not load Razorpay Checkout script. Use Club UPI QR below.', tone: 'err' });
          return;
        }

        const RazorpayCtor = (
          window as unknown as {
            Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
          }
        ).Razorpay;

        const rzp = new RazorpayCtor({
          key: orderRes.razorpayKeyId,
          amount: orderRes.amountPaise,
          currency: 'INR',
          name: 'NS CLUB',
          description: `Wallet Deposit ${qrOrderRef}`,
          order_id: orderRes.orderId,
          prefill: {
            name: account.displayName,
            contact: account.phone,
            email: account.email || undefined,
          },
          config: {
            display: {
              blocks: {
                upi: {
                  name: 'Pay via UPI / QR',
                  instruments: [{ method: 'upi' }],
                },
              },
              sequence: ['block.upi'],
              preferences: { show_default_blocks: false },
            },
          },
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            setSubmitting(true);
            const verified = await onVerifyGatewayDeposit({
              gateway: 'razorpay',
              qrOrderRef,
              orderId: orderRes.orderId!,
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
              ownUpi: depositOwnUpi.trim(),
            });
            setSubmitting(false);
            setNotice({
              text: verified.message,
              tone: verified.status === 'credited' ? 'ok' : verified.status === 'pending' ? 'warn' : 'err',
            });
            if (verified.ok) setQrOrderRef(createQrOrderRef());
          },
          modal: {
            ondismiss: () => setSubmitting(false),
          },
        });
        rzp.open();
        return;
      }

      if (orderRes.gateway === 'cashfree') {
        setActiveCfOrderId(orderRes.orderId);
        const cfPayload = orderRes.cfPayData?.data as
          | { payload?: { default?: string; qrcode?: string } }
          | undefined;
        const qrLink = cfPayload?.payload?.default;
        if (qrLink) {
          QRCode.toDataURL(qrLink, {
            width: 196,
            margin: 1,
            color: { dark: '#0F172A', light: '#FFFFFF' },
          })
            .then((url) => setQrDataUrl(url))
            .catch(() => {});
        }
        setNotice({
          text: `Cashfree UPI Order ${orderRes.orderId} ready! Scan & pay, then click "Verify Cashfree Payment".`,
          tone: 'warn',
        });
        return;
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyWithdrawUpi = async () => {
    const candidate = extractUpiFromInput(withdrawDest) || withdrawDest.trim();
    if (!candidate || !isValidUpiId(candidate)) {
      setNotice({
        text: 'Enter a valid personal UPI ID (e.g. name@okaxis or 98xxxx@ybl) to verify your bank link.',
        tone: 'err',
      });
      return;
    }
    setWithdrawDest(candidate);

    if (!onVerifyWithdrawUpi) {
      const bankName = detectUpiBankName(candidate);
      setVerifiedUpiInfo({
        ok: true,
        valid: true,
        vpa: candidate,
        bankName,
        verificationSource: 'handle',
        message: `${candidate} format verified (${bankName}). Ready for bank transfer.`,
      });
      return;
    }

    setVerifyingWithdrawUpi(true);
    setNotice(null);
    try {
      const res = await onVerifyWithdrawUpi(candidate);
      setVerifiedUpiInfo(res);
      setNotice({
        text: res.message || res.error || (res.ok ? 'Bank UPI verified.' : 'Unable to verify UPI ID.'),
        tone: res.ok ? 'ok' : 'err',
      });
    } finally {
      setVerifyingWithdrawUpi(false);
    }
  };

  const handleCheckBankStatus = async (req: WithdrawRequest) => {
    if (!onCheckBankPayoutStatus) return;
    setCheckingReqId(req.reqId);
    setNotice(null);
    try {
      const res = await onCheckBankPayoutStatus(req);
      setNotice({
        text: res.message,
        tone: !res.ok || res.status === 'Rejected' ? 'err' : res.status === 'Completed' ? 'ok' : 'warn',
      });
    } finally {
      setCheckingReqId(null);
    }
  };

  const handleWithdrawSubmit = async () => {
    if (!Number.isFinite(withdrawAmount) || withdrawAmount < 100) {
      setNotice({ text: 'Minimum bank transfer via UPI is ₹100.00.', tone: 'err' });
      return;
    }
    if (withdrawAmount > account.balance) {
      setNotice({ text: 'Insufficient wallet balance for this bank transfer.', tone: 'err' });
      return;
    }

    const parsedDest = extractUpiFromInput(withdrawDest);
    const targetDest = parsedDest || account.upiId || '';

    if (!targetDest || !isValidUpiId(targetDest)) {
      setNotice({
        text: 'Enter your personal bank-linked UPI ID (e.g. name@okaxis) or paste a valid UPI QR link.',
        tone: 'err',
      });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await onWithdrawChips(withdrawAmount, withdrawChannel, targetDest);
      setNotice({
        text: res.message,
        tone: !res.ok ? 'err' : res.status === 'Completed' ? 'ok' : 'warn',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminRecordUtr = async () => {
    if (!onAdminRecordUtr) return;
    const amt = Number(adminAmtInput);
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await onAdminRecordUtr(adminUtrInput, amt, qrOrderRef);
      if (res.ok) {
        setNotice({
          text: `Verified UTR ${adminUtrInput.trim()} (₹${amt.toFixed(2)}) logged on ${activeMerchantUpi}. Player can claim it now.`,
          tone: 'ok',
        });
        setAdminUtrInput('');
      } else {
        setNotice({ text: res.error || 'Could not log UTR.', tone: 'err' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupAccount = async (rawInput: string) => {
    if (!onLookupAccountNumber) return;
    const clean = normalizeAccountNumber(rawInput);
    if (!isValidAccountNumber(clean)) {
      setVerifiedRecipient(null);
      return;
    }
    setVerifyingAcct(true);
    try {
      const res = await onLookupAccountNumber(clean);
      if (res.ok && res.displayName && res.accountNumber) {
        setVerifiedRecipient({
          accountNumber: res.accountNumber,
          displayName: res.displayName,
        });
        setNotice(null);
      } else {
        setVerifiedRecipient(null);
        setNotice({ text: res.error || 'Account number not found.', tone: 'err' });
      }
    } finally {
      setVerifyingAcct(false);
    }
  };

  const handleInstantTransferSubmit = async () => {
    if (!onTransferToPlayer) return;
    const cleanAcct = normalizeAccountNumber(transferAcctInput);
    if (!isValidAccountNumber(cleanAcct)) {
      setNotice({ text: 'Enter a valid 10-digit player account number.', tone: 'err' });
      return;
    }
    if (!Number.isFinite(transferAmount) || transferAmount < 10) {
      setNotice({ text: 'Minimum transfer amount is ₹10.00.', tone: 'err' });
      return;
    }
    if (transferAmount > account.balance) {
      setNotice({ text: 'Insufficient wallet balance for this transfer.', tone: 'err' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await onTransferToPlayer(cleanAcct, transferAmount, transferNote);
      if (res.ok) {
        setNotice({ text: res.message, tone: 'ok' });
        setTransferAcctInput('');
        setTransferNote('');
        setVerifiedRecipient(null);
      } else {
        setNotice({ text: res.message, tone: 'err' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const copyOwnAccountNumber = () => {
    if (!account.accountNumber) return;
    navigator.clipboard?.writeText(account.accountNumber).catch(() => {});
    setCopiedOwnAcct(true);
    window.setTimeout(() => setCopiedOwnAcct(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white">
          <div>
            <h2 id="wallet-title" className="font-display text-xl font-bold">
              NS CLUB Wallet & Instant Transfers
            </h2>
            <p className="text-xs text-white/85">
              {account.displayName} · A/C {account.accountNumber || 'Allocating...'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Wallet"
            className="p-2 rounded-lg text-white/90 hover:text-white hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Balance Header + Account Number */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Available Game Balance</p>
              <p className="font-mono text-3xl font-extrabold tabular-nums text-slate-900 mt-0.5">
                {formatCurrency(account.balance)}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-1">
                <span>
                  My A/C No:{' '}
                  <strong className="font-mono text-slate-800">
                    {account.accountNumber || 'Generating...'}
                  </strong>
                </span>
                {account.accountNumber && (
                  <button
                    type="button"
                    onClick={copyOwnAccountNumber}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                  >
                    {copiedOwnAcct ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedOwnAcct ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
                <span>
                  · UPI:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {account.upiId || 'Not set'}
                  </span>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              {soundMuted ? (
                <>
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                  <span>Audio Off</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                  <span>Audio On</span>
                </>
              )}
            </button>
          </div>

          {/* Mode Tabs */}
          <div className={`grid gap-1 p-1 bg-slate-100 rounded-xl ${isAdmin ? 'grid-cols-5' : 'grid-cols-4'}`}>
            <button
              type="button"
              onClick={() => {
                setMode('deposit');
                setNotice(null);
              }}
              className={`py-2 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'deposit'
                  ? 'bg-white text-[#F95959] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Deposit QR
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('transfer');
                setNotice(null);
              }}
              className={`py-2 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'transfer'
                  ? 'bg-white text-emerald-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pay Player
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('withdraw');
                setNotice(null);
              }}
              className={`py-2 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'withdraw'
                  ? 'bg-white text-amber-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bank UPI
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('records');
                setNotice(null);
              }}
              className={`py-2 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'records'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              History ({transactions.length})
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMode('verify');
                  setNotice(null);
                }}
                className={`py-2 text-[11px] sm:text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'verify'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Admin {pendingTotalCount > 0 ? `(${pendingTotalCount})` : ''}
              </button>
            )}
          </div>

          {mode === 'transfer' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-emerald-950">
                      Instant Account-Number Payment (Zero UTR)
                    </p>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      Send chips directly from your wallet to another player&apos;s 10-digit NS CLUB account number. No UTR needed — arrives live in seconds!
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-xs">
                  <span className="text-emerald-900">Your Receiving A/C Number:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-emerald-950">
                      {account.accountNumber || 'Allocating...'}
                    </span>
                    {account.accountNumber && (
                      <button
                        type="button"
                        onClick={copyOwnAccountNumber}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-300 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        {copiedOwnAcct ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedOwnAcct ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pay-player-acct" className="block text-xs font-semibold text-slate-700">
                  Recipient 10-Digit NS CLUB Account Number
                </label>
                <div className="flex gap-2">
                  <input
                    id="pay-player-acct"
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={transferAcctInput}
                    onChange={(e) => {
                      const clean = normalizeAccountNumber(e.target.value);
                      setTransferAcctInput(clean);
                      setVerifiedRecipient(null);
                      if (clean.length === 10) {
                        void handleLookupAccount(clean);
                      }
                    }}
                    placeholder="e.g. 8814920381"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={verifyingAcct || !isValidAccountNumber(normalizeAccountNumber(transferAcctInput))}
                    onClick={() => void handleLookupAccount(transferAcctInput)}
                    className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
                  >
                    {verifyingAcct ? 'Checking...' : 'Check Name'}
                  </button>
                </div>

                {verifiedRecipient && (
                  <p className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Verified Player: {verifiedRecipient.displayName} (A/C {verifiedRecipient.accountNumber})
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="pay-player-amt" className="block text-xs font-semibold text-slate-700">
                  Transfer Amount (₹10 min · Available {formatCurrency(account.balance)})
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[50, 100, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTransferAmount(amt)}
                      className={`py-2 rounded-xl font-mono text-xs font-bold border transition-colors ${
                        transferAmount === amt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
                <input
                  id="pay-player-amt"
                  type="number"
                  min={10}
                  max={Math.max(10, account.balance)}
                  value={transferAmount || ''}
                  onChange={(e) => setTransferAmount(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label htmlFor="pay-player-note" className="block text-xs font-semibold text-slate-700 mb-1">
                  Note (Optional)
                </label>
                <input
                  id="pay-player-note"
                  type="text"
                  maxLength={120}
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Squad split, gift, friendly match..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleInstantTransferSubmit()}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-sm font-extrabold shadow hover:brightness-105 disabled:opacity-55 inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? 'Sending Instant Payment...'
                    : `Send ${formatCurrency(transferAmount || 0)} Instantly (No UTR)`}
                </span>
              </button>
            </div>
          )}

          {mode === 'deposit' && (
            <div className="space-y-4">
              {/* P2P Player-to-Player UPI Matching Pool */}
              <div className="rounded-xl bg-gradient-to-br from-indigo-50 to-sky-50 border border-indigo-200 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-indigo-950">
                      P2P Player-to-Player UPI Match ({openP2pPool.length} Live)
                    </p>
                    <p className="text-[11px] text-indigo-700">
                      Pay a withdrawing player&apos;s UPI directly — they confirm receipt to release chips!
                    </p>
                  </div>
                  {onRefreshP2pOrders && (
                    <button
                      type="button"
                      onClick={() => void onRefreshP2pOrders()}
                      title="Refresh P2P Pool"
                      className="p-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {openP2pPool.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                    {openP2pPool.map((ord) => {
                      const active = selectedP2pOrder?.orderId === ord.orderId;
                      return (
                        <button
                          key={ord.orderId}
                          type="button"
                          onClick={() => {
                            if (active) {
                              setSelectedP2pOrder(null);
                            } else {
                              setSelectedP2pOrder(ord);
                              setDepositAmount(ord.amount);
                              setNotice(null);
                            }
                          }}
                          className={`p-2.5 rounded-lg border text-left transition-all ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                              : 'bg-white text-slate-900 border-indigo-200 hover:border-indigo-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-extrabold">
                              {formatCurrency(ord.amount)}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                active ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-700'
                              }`}
                            >
                              {active ? 'Selected' : 'Pay Player'}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] truncate mt-0.5 ${
                              active ? 'text-indigo-100' : 'text-slate-600'
                            }`}
                          >
                            {ord.sellerName} · <span className="font-mono">{ord.sellerUpi}</span>
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-indigo-800 bg-white/70 rounded-lg px-3 py-2 border border-indigo-100">
                    No open player withdrawal orders right now — pay via Club UPI QR below or wait for a withdrawing player.
                  </p>
                )}

                {myBuyerPendingP2p.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-indigo-200/70">
                    {myBuyerPendingP2p.map((ord) => (
                      <p key={ord.orderId} className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Awaiting confirmation from {ord.sellerName} for {formatCurrency(ord.amount)} (UTR {ord.buyerUtr})
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {selectedP2pOrder ? (
                <div className="rounded-xl bg-indigo-600 text-white px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span>
                    <strong>P2P Match Active:</strong> Send exact{' '}
                    <span className="font-mono font-bold">{formatCurrency(selectedP2pOrder.amount)}</span> to{' '}
                    <span className="font-mono font-bold">{selectedP2pOrder.sellerUpi}</span> ({selectedP2pOrder.sellerName})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedP2pOrder(null)}
                    className="px-2 py-1 rounded bg-white/20 hover:bg-white/30 text-[11px] font-bold shrink-0"
                  >
                    Use Club QR
                  </button>
                </div>
              ) : serverPaymentConfig.depositGateway !== 'manual' ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs text-emerald-900">
                    <p className="font-bold">
                      Live {serverPaymentConfig.depositGateway === 'razorpay' ? 'Razorpay' : 'Cashfree'} UPI Gateway Active
                    </p>
                    <p className="text-[11px] text-emerald-700">
                      Real INR payments settle to the merchant bank account and verify automatically via API.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleLiveGatewayDeposit()}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Pay ₹{depositAmount || 0} via {serverPaymentConfig.depositGateway === 'razorpay' ? 'Razorpay' : 'Cashfree'}
                    </button>
                    {activeCfOrderId && serverPaymentConfig.depositGateway === 'cashfree' && onVerifyGatewayDeposit && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setSubmitting(true);
                          void onVerifyGatewayDeposit({
                            gateway: 'cashfree',
                            qrOrderRef,
                            orderId: activeCfOrderId,
                            ownUpi: depositOwnUpi.trim(),
                          }).then((r) => {
                            setSubmitting(false);
                            setNotice({
                              text: r.message,
                              tone: r.status === 'credited' ? 'ok' : r.status === 'pending' ? 'warn' : 'err',
                            });
                            if (r.ok) {
                              setActiveCfOrderId('');
                              setQrOrderRef(createQrOrderRef());
                            }
                          });
                        }}
                        className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50"
                      >
                        Verify Cashfree Payment
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-900">
                  <span className="font-bold">Direct Club UPI QR Mode:</span> Money paid to{' '}
                  <span className="font-mono font-bold">{activeMerchantUpi}</span> settles into the club bank account. Enter your real 12-digit UTR below so it can be verified & credited.
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {DEPOSIT_CHANNELS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDepositChannel(m)}
                    className={`py-2 px-2 rounded-xl border text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                      depositChannel === m
                        ? 'bg-rose-50 border-[#F95959] text-[#F95959]'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {m === 'UPI QR' ? <QrCode className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
                    <span>{m}</span>
                  </button>
                ))}
              </div>

              {/* Quick Preset Amounts (disabled when paying a fixed P2P order) */}
              {!selectedP2pOrder && (
                <div className="grid grid-cols-4 gap-2">
                  {[100, 500, 1000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setDepositAmount(amt)}
                      className={`py-2 rounded-xl font-mono text-xs font-bold border transition-colors ${
                        depositAmount === amt
                          ? 'bg-[#F95959] text-white border-[#F95959]'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              )}

              {/* Live Scannable App UPI QR Card */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-36 h-36 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0 shadow-xs">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`UPI Payment QR for ${targetReceiverUpi}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <QrCode className="w-14 h-14 text-slate-400" aria-hidden="true" />
                  )}
                </div>

                <div className="flex-1 space-y-2 text-center sm:text-left min-w-0">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">
                      {selectedP2pOrder
                        ? `Pay Exact Amount to ${selectedP2pOrder.sellerName}'s UPI QR`
                        : 'Scan & Pay Exact Amount to Official UPI QR'}
                    </p>
                    <p className="font-mono text-sm font-extrabold text-slate-900 truncate">
                      {targetReceiverUpi}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Ref: <span className="font-bold text-slate-700">{selectedP2pOrder ? selectedP2pOrder.orderId : qrOrderRef}</span> · Amount{' '}
                      <span className="font-bold text-[#F95959]">{formatCurrency(targetAmount)}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={copyClubUpi}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-[#F95959]"
                    >
                      {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUpi ? 'Copied' : 'Copy UPI'}</span>
                    </button>
                    <a
                      href={upiPayHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F95959] text-white text-xs font-bold hover:brightness-105"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {depositChannel === 'PhonePe'
                          ? 'Open PhonePe'
                          : depositChannel === 'Paytm / GPay'
                            ? 'Open Paytm'
                            : 'Open UPI App'}
                      </span>
                    </a>
                    {depositChannel === 'Paytm / GPay' && (
                      <a
                        href={gpayPayHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold hover:bg-slate-900"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open GPay</span>
                      </a>
                    )}
                    {!selectedP2pOrder && (
                      <button
                        type="button"
                        onClick={() => setQrOrderRef(createQrOrderRef())}
                        title="Generate New QR Order Ref"
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-900"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="deposit-amt" className="block text-xs font-medium text-slate-600 mb-1">
                    {selectedP2pOrder ? 'Fixed P2P Order Amount (₹)' : 'Paid Amount on QR (₹)'}
                  </label>
                  <input
                    id="deposit-amt"
                    type="number"
                    min={10}
                    disabled={Boolean(selectedP2pOrder)}
                    value={selectedP2pOrder ? selectedP2pOrder.amount : depositAmount || ''}
                    onChange={(e) => setDepositAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-[#F95959] disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="deposit-ref" className="block text-xs font-medium text-slate-600 mb-1">
                    12-Digit UTR / UPI Ref No. (Required)
                  </label>
                  <input
                    id="deposit-ref"
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={depositUtr}
                    onChange={(e) => setDepositUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="Enter 12-digit UTR after paying"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-[#F95959]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="deposit-own-upi" className="block text-xs font-medium text-slate-600 mb-1">
                  Your Personal UPI ID (Saved to your account for withdrawals)
                </label>
                <input
                  id="deposit-own-upi"
                  type="text"
                  value={depositOwnUpi}
                  onChange={(e) => setDepositOwnUpi(e.target.value)}
                  placeholder="yourname@okaxis / yournumber@fam"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
                />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDepositSubmit()}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-bold shadow hover:brightness-105 disabled:opacity-60"
              >
                {submitting
                  ? 'Submitting UTR...'
                  : selectedP2pOrder
                    ? `I Paid ${formatCurrency(selectedP2pOrder.amount)} · Send UTR to ${selectedP2pOrder.sellerName}`
                    : `Verify UTR & Check Deposit · ${formatCurrency(depositAmount || 0)}`}
              </button>

              <p className="text-[11px] text-slate-500">
                {selectedP2pOrder
                  ? `Once ${selectedP2pOrder.sellerName} confirms receiving ${formatCurrency(selectedP2pOrder.amount)} on ${selectedP2pOrder.sellerUpi}, chips credit automatically.`
                  : `Strict UTR verification enabled: money is added ONLY if a matching 12-digit UTR & amount is verified on ${activeMerchantUpi}.`}
              </p>
            </div>
          )}

          {mode === 'withdraw' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-gradient-to-br from-amber-50 via-orange-50 to-white border border-amber-200 p-3.5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
                  <Landmark className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-extrabold text-amber-950">
                    Direct Transfer: Game Wallet → Real Bank Account via UPI ID
                  </p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Enter your UPI ID linked to SBI, HDFC, ICICI, Axis, Kotak, GPay, PhonePe, Paytm, or BHIM. Verify your bank link and transfer game money directly.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {WITHDRAW_CHANNELS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setWithdrawChannel(ch)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                      withdrawChannel === ch
                        ? 'bg-amber-50 border-amber-500 text-amber-700'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {ch === 'UPI QR Payout' ? <QrCode className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
                    <span>{ch}</span>
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <label htmlFor="withdraw-dest" className="block text-xs font-semibold text-slate-700">
                  {withdrawChannel === 'UPI QR Payout'
                    ? 'Your Bank-Linked UPI ID or UPI QR Link (upi://pay?pa=...)'
                    : 'Your Bank-Linked Personal UPI ID'}
                </label>
                <div className="flex gap-2">
                  <input
                    id="withdraw-dest"
                    type="text"
                    value={withdrawDest}
                    onChange={(e) => {
                      setWithdrawDest(e.target.value);
                      setVerifiedUpiInfo(null);
                    }}
                    placeholder={
                      withdrawChannel === 'UPI QR Payout'
                        ? 'yourname@okaxis or upi://pay?pa=...'
                        : 'yourname@okaxis / 98xxxx@ybl'
                    }
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    disabled={verifyingWithdrawUpi}
                    onClick={() => void handleVerifyWithdrawUpi()}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60 shrink-0 whitespace-nowrap"
                  >
                    {verifyingWithdrawUpi ? 'Checking...' : 'Verify Bank'}
                  </button>
                </div>

                {verifiedUpiInfo?.ok ? (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold truncate">
                        {verifiedUpiInfo.holderName
                          ? `${verifiedUpiInfo.holderName} · ${verifiedUpiInfo.bankName || 'Bank Account'}`
                          : `${verifiedUpiInfo.bankName || 'Bank Account'} Linked`}
                      </p>
                      <p className="text-[11px] font-mono text-emerald-700 truncate">
                        {verifiedUpiInfo.vpa}{' '}
                        {verifiedUpiInfo.verificationSource === 'cashfree'
                          ? '· Live Bank Name Verified'
                          : '· Handle Validated'}
                      </p>
                    </div>
                  </div>
                ) : detectedWithdrawBank ? (
                  <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 shrink-0" />
                    <span>Detected Bank Network: {detectedWithdrawBank}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Double-check your UPI ID before confirming — payouts settle directly to the bank linked to this UPI.
                  </p>
                )}
              </div>

              {withdrawChannel === 'UPI QR Payout' && withdrawQrDataUrl && (
                <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3 flex items-center gap-4">
                  <img
                    src={withdrawQrDataUrl}
                    alt={`Payout QR for ${cleanWithdrawUpiPreview}`}
                    className="w-24 h-24 rounded-lg bg-white p-1.5 border border-amber-200 shrink-0"
                  />
                  <div className="min-w-0 space-y-1 text-xs">
                    <p className="font-bold text-amber-950">Receiver Bank UPI QR Preview</p>
                    <p className="font-mono text-[11px] text-amber-800 truncate">{cleanWithdrawUpiPreview}</p>
                    {detectedWithdrawBank && (
                      <p className="text-[11px] font-semibold text-amber-900">{detectedWithdrawBank}</p>
                    )}
                    <p className="text-[11px] text-amber-700">
                      Bank Credit: <span className="font-mono font-bold">{formatCurrency(withdrawAmount)}</span>
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label htmlFor="withdraw-amt" className="block text-xs font-semibold text-slate-700">
                  Bank Transfer Amount (Min ₹100 · Available {formatCurrency(account.balance)})
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[100, 500, 1000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setWithdrawAmount(amt)}
                      className={`py-2 rounded-xl font-mono text-xs font-bold border transition-colors ${
                        withdrawAmount === amt
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-amber-300'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    id="withdraw-amt"
                    type="number"
                    min={100}
                    max={Math.max(100, account.balance)}
                    value={withdrawAmount || ''}
                    onChange={(e) => setWithdrawAmount(Math.max(0, Number(e.target.value)))}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setWithdrawAmount(Math.floor(account.balance))}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 hover:bg-slate-200"
                  >
                    All
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-[11px] text-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Wallet Debit</span>
                  <span className="font-mono font-bold text-slate-900">{formatCurrency(withdrawAmount || 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Destination Bank</span>
                  <span className="font-semibold text-slate-900">
                    {verifiedUpiInfo?.ok ? verifiedUpiInfo.bankName : detectedWithdrawBank || 'Bank Linked to UPI'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Settlement Rail</span>
                  <span className="font-bold text-emerald-700">
                    {serverPaymentConfig.payoutGateway !== 'manual'
                      ? `Live ${serverPaymentConfig.payoutGateway === 'cashfree' ? 'Cashfree' : 'RazorpayX'} Direct Bank UPI`
                      : 'P2P Direct Bank UPI Match'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleWithdrawSubmit()}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FFA43B] to-[#FF7B1C] text-white text-sm font-extrabold shadow hover:brightness-105 disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                <Landmark className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? 'Initiating Bank Transfer...'
                    : `Transfer to Bank via UPI · ${formatCurrency(withdrawAmount || 0)}`}
                </span>
              </button>

              {myBankWithdrawals.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <h3 className="text-xs font-extrabold text-slate-900">
                    My Bank UPI Transfers ({myBankWithdrawals.length})
                  </h3>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {myBankWithdrawals.map((req) => {
                      const hasGatewayRef = Boolean(req.adminNote?.includes('Gateway Ref:'));
                      const reqBank = detectUpiBankName(req.destination);
                      return (
                        <div
                          key={req.reqId}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono font-extrabold text-slate-900 truncate">
                                {formatCurrency(req.amount)} → {req.destination}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {reqBank} · {req.reqId}
                              </p>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                req.status === 'Completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : req.status === 'Rejected'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>

                          {req.utr && (
                            <p className="text-[11px] font-mono text-emerald-700 font-semibold">
                              Bank UTR / Ref: {req.utr}
                            </p>
                          )}

                          {req.adminNote && (
                            <p className="text-[11px] text-slate-600 break-words">{req.adminNote}</p>
                          )}

                          {req.status === 'Pending' && hasGatewayRef && onCheckBankPayoutStatus && (
                            <div className="pt-1">
                              <button
                                type="button"
                                disabled={checkingReqId === req.reqId}
                                onClick={() => void handleCheckBankStatus(req)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${checkingReqId === req.reqId ? 'animate-spin' : ''}`}
                                />
                                <span>
                                  {checkingReqId === req.reqId ? 'Checking Bank...' : 'Check Bank Status'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {mySellerP2pOrders.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-slate-900">
                      My P2P Withdrawals & Incoming UPI Claims ({mySellerP2pOrders.length})
                    </h3>
                    {onRefreshP2pOrders && (
                      <button
                        type="button"
                        onClick={() => void onRefreshP2pOrders()}
                        className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    )}
                  </div>
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {mySellerP2pOrders.map((ord) => (
                      <div
                        key={ord.orderId}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-mono font-extrabold text-slate-900">
                              {formatCurrency(ord.amount)} → {ord.sellerUpi}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono">ID: {ord.orderId}</p>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              ord.status === 'Completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : ord.status === 'Paid'
                                  ? 'bg-amber-100 text-amber-800 animate-pulse'
                                  : ord.status === 'Open'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {ord.status}
                          </span>
                        </div>

                        {ord.status === 'Paid' && (
                          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 space-y-2">
                            <p className="text-[11px] text-amber-950">
                              <strong>{ord.buyerName}</strong> claims paying{' '}
                              <span className="font-mono font-bold">{formatCurrency(ord.amount)}</span> · UTR:{' '}
                              <span className="font-mono font-extrabold">{ord.buyerUtr}</span>
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  if (!onConfirmP2pReceipt) return;
                                  setSubmitting(true);
                                  void onConfirmP2pReceipt(ord).then((r) => {
                                    setSubmitting(false);
                                    setNotice(
                                      r.ok
                                        ? { text: `Confirmed receipt! Released ${formatCurrency(ord.amount)} to ${ord.buyerName}.`, tone: 'ok' }
                                        : { text: r.error || 'Could not confirm receipt.', tone: 'err' }
                                    );
                                  });
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 disabled:opacity-50"
                              >
                                I Received Money · Confirm & Release
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  if (!onRejectP2pClaim) return;
                                  setSubmitting(true);
                                  void onRejectP2pClaim(ord).then((r) => {
                                    setSubmitting(false);
                                    setNotice(
                                      r.ok
                                        ? { text: 'Claim rejected and P2P order reopened for new match.', tone: 'warn' }
                                        : { text: r.error || 'Could not reject claim.', tone: 'err' }
                                    );
                                  });
                                }}
                                className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100 disabled:opacity-50"
                              >
                                Not Received · Reopen
                              </button>
                            </div>
                          </div>
                        )}

                        {ord.status === 'Open' && (
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-600">
                              Waiting for a depositor in the P2P pool...
                            </span>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => {
                                if (!onCancelP2pOrder) return;
                                setSubmitting(true);
                                void onCancelP2pOrder(ord).then((r) => {
                                  setSubmitting(false);
                                  setNotice(
                                    r.ok
                                      ? { text: `Cancelled P2P order and refunded ${formatCurrency(ord.amount)} to your wallet.`, tone: 'warn' }
                                      : { text: r.error || 'Could not cancel order.', tone: 'err' }
                                  );
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100"
                            >
                              Cancel & Refund
                            </button>
                          </div>
                        )}

                        {ord.status === 'Completed' && ord.buyerUtr && (
                          <p className="text-[11px] font-mono text-emerald-700">
                            Settled via P2P UTR {ord.buyerUtr} from {ord.buyerName}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'records' && (
            <div className="space-y-4">
              <WalletHistoryCard transactions={transactions} compact />

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setRecordsScope('global')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                        recordsScope === 'global'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      All Accounts ({globalHistory.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecordsScope('mine')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                        recordsScope === 'mine'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      My Bets ({history.length})
                    </button>
                  </div>
                  {recordsScope === 'mine' && history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void onClearHistory()}
                      className="text-xs font-medium text-slate-500 hover:text-[#F95959]"
                    >
                      Clear My Bets
                    </button>
                  )}
                </div>

                {recordsScope === 'global' ? (
                  globalHistory.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center border border-slate-100 rounded-xl">
                      No shared club game rounds recorded yet.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
                      {globalHistory.slice(0, 30).map((entry) => (
                        <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">
                              {entry.game}{' '}
                              <span className="font-normal text-slate-500">· {maskPlayerName(entry.playerName || 'Player')}</span>
                            </p>
                            <p className="text-slate-500 truncate">{entry.summary}</p>
                          </div>
                          <span
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              entry.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {entry.net >= 0 ? `+${formatCurrency(entry.net)}` : formatCurrency(entry.net)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                ) : history.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center border border-slate-100 rounded-xl">
                    No game rounds recorded yet.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {history.slice(0, 20).map((entry) => (
                      <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{entry.game}</p>
                          <p className="text-slate-500 truncate">{entry.summary}</p>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            entry.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {entry.net >= 0 ? `+${formatCurrency(entry.net)}` : formatCurrency(entry.net)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === 'verify' && isAdmin && (
            <div className="space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAdminTab('withdrawals')}
                  className={`flex-1 py-1.5 px-3 text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                    adminTab === 'withdrawals'
                      ? 'bg-white text-amber-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  <span>Withdrawals</span>
                  {pendingWithdrawCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px]">
                      {pendingWithdrawCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('deposits')}
                  className={`flex-1 py-1.5 px-3 text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                    adminTab === 'deposits'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  <span>Deposit UTRs</span>
                  {pendingDepositCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full bg-emerald-500 text-white text-[10px]">
                      {pendingDepositCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('p2p')}
                  className={`flex-1 py-1.5 px-3 text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                    adminTab === 'p2p'
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>P2P Desk</span>
                  {paidP2pAttentionCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px]">
                      {paidP2pAttentionCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('gateway')}
                  className={`flex-1 py-1.5 px-3 text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                    adminTab === 'gateway'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>UPI Gateway</span>
                </button>
              </div>

              {adminTab === 'withdrawals' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-800">
                      UPI Withdrawal Payouts ({withdrawRequests.length})
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      {pendingWithdrawCount} Pending Payout{pendingWithdrawCount === 1 ? '' : 's'}
                    </span>
                  </div>

                  {withdrawRequests.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center border border-slate-100 rounded-xl">
                      No player withdrawal requests yet.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {withdrawRequests.map((req) => (
                        <div key={req.reqId} className="p-3 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900">
                                {req.displayName} ({req.phone}) ·{' '}
                                <span className="font-mono text-amber-600 font-extrabold">
                                  {formatCurrency(req.amount)}
                                </span>
                              </p>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 mt-0.5">
                                <span className="font-semibold text-slate-700">{req.method}:</span>
                                <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                                  {req.destination}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(req.destination).catch(() => {});
                                    setNotice({ text: `Copied ${req.destination}`, tone: 'ok' });
                                  }}
                                  className="text-slate-400 hover:text-slate-700"
                                  title="Copy UPI destination"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                              {req.utr && (
                                <p className="text-[10px] text-emerald-700 font-mono mt-0.5">
                                  UPI UTR: {req.utr} · {req.adminNote || 'Transferred'}
                                </p>
                              )}
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                req.status === 'Completed'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : req.status === 'Pending'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>

                          {req.status === 'Pending' && (
                            <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                              {serverPaymentConfig.payoutGateway !== 'manual' ? (
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    if (!onAdminApproveWithdrawal) return;
                                    setSubmitting(true);
                                    void onAdminApproveWithdrawal(req).then((r) => {
                                      setSubmitting(false);
                                      setNotice(
                                        r.ok
                                          ? { text: `Live gateway payout sent to ${req.destination}.`, tone: 'ok' }
                                          : { text: r.error || 'Failed to dispatch payout.', tone: 'err' }
                                      );
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <Zap className="w-3 h-3" />
                                  <span>Dispatch {serverPaymentConfig.payoutGateway.toUpperCase()}</span>
                                </button>
                              ) : (
                                <a
                                  href={buildUpiPaymentLink(
                                    extractUpiFromInput(req.destination),
                                    req.amount,
                                    `NSCLUB-WDR-${req.reqId.slice(-6)}`
                                  )}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Pay Player via UPI</span>
                                </a>
                              )}

                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="text"
                                  maxLength={12}
                                  placeholder="Real 12-digit UTR"
                                  value={manualUtrInput[req.reqId] || ''}
                                  onChange={(e) =>
                                    setManualUtrInput((prev) => ({
                                      ...prev,
                                      [req.reqId]: e.target.value.replace(/\D/g, '').slice(0, 12),
                                    }))
                                  }
                                  className="w-28 px-2 py-1 rounded bg-slate-50 border border-slate-200 font-mono text-[10px] text-slate-800"
                                />
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    if (!onAdminApproveWithdrawal) return;
                                    setSubmitting(true);
                                    void onAdminApproveWithdrawal(req, manualUtrInput[req.reqId]).then((r) => {
                                      setSubmitting(false);
                                      setNotice(
                                        r.ok
                                          ? { text: `Marked paid to ${req.destination} with real UTR.`, tone: 'ok' }
                                          : { text: r.error || 'Enter a valid 12-digit UTR first.', tone: 'err' }
                                      );
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-semibold hover:bg-slate-200"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Confirm Real UTR</span>
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  if (!onAdminRejectWithdrawal) return;
                                  setSubmitting(true);
                                  void onAdminRejectWithdrawal(req, 'Rejected by admin - refunded to wallet').then((r) => {
                                    setSubmitting(false);
                                    setNotice(
                                      r.ok
                                        ? { text: `Refunded ${formatCurrency(req.amount)} back to player.`, tone: 'warn' }
                                        : { text: r.error || 'Failed to refund.', tone: 'err' }
                                    );
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold hover:bg-rose-100"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Reject & Refund</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {adminTab === 'deposits' && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-emerald-900">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <h3 className="text-xs font-extrabold">
                        Log Verified UPI Payment Received on {activeMerchantUpi}
                      </h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        value={adminUtrInput}
                        onChange={(e) => setAdminUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
                        placeholder="12-digit UTR"
                        className="px-3 py-2 rounded-lg bg-white border border-emerald-200 font-mono text-xs font-bold text-slate-900"
                      />
                      <input
                        type="number"
                        min={10}
                        value={adminAmtInput}
                        onChange={(e) => setAdminAmtInput(e.target.value)}
                        placeholder="Amount ₹"
                        className="px-3 py-2 rounded-lg bg-white border border-emerald-200 font-mono text-xs font-bold text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleAdminRecordUtr()}
                        className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Save Verified UTR
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-700">
                      Player UTR Verification Queue ({depositRequests.length})
                    </h3>
                    {depositRequests.length === 0 ? (
                      <p className="text-xs text-slate-400 py-5 text-center border border-slate-100 rounded-xl">
                        No UTR deposit verification claims yet.
                      </p>
                    ) : (
                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto">
                        {depositRequests.map((req) => (
                          <div key={req.reqId} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900">
                                {req.displayName} ({req.phone}) ·{' '}
                                <span className="font-mono text-[#F95959]">{formatCurrency(req.amount)}</span>
                              </p>
                              <p className="font-mono text-[11px] text-slate-600">
                                UTR: <span className="font-bold">{req.utr}</span> · {req.qrOrderRef}
                              </p>
                              <p className="text-[10px] text-slate-400">{req.reviewNote}</p>
                            </div>
                            {req.status === 'Pending' ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    if (!onAdminApproveRequest) return;
                                    setSubmitting(true);
                                    void onAdminApproveRequest(req).then((r) => {
                                      setSubmitting(false);
                                      setNotice(
                                        r.ok
                                          ? { text: `Verified UTR ${req.utr} and credited ${formatCurrency(req.amount)}.`, tone: 'ok' }
                                          : { text: r.error || 'Failed to approve.', tone: 'err' }
                                      );
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Verify & Credit</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    if (!onAdminRejectRequest) return;
                                    setSubmitting(true);
                                    void onAdminRejectRequest(req).then((r) => {
                                      setSubmitting(false);
                                      setNotice(
                                        r.ok
                                          ? { text: `Rejected UTR ${req.utr}. Balance not added.`, tone: 'warn' }
                                          : { text: r.error || 'Failed to reject.', tone: 'err' }
                                      );
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Reject</span>
                                </button>
                              </div>
                            ) : (
                              <span
                                className={`text-[11px] font-bold shrink-0 ${
                                  req.status === 'Completed' ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {req.status}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {adminTab === 'p2p' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-800">
                      P2P Player-to-Player Match Desk ({p2pOrders.length})
                    </h3>
                    {onRefreshP2pOrders && (
                      <button
                        type="button"
                        onClick={() => void onRefreshP2pOrders()}
                        className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    )}
                  </div>

                  {p2pOrders.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center border border-slate-100 rounded-xl">
                      No P2P UPI orders created yet.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {p2pOrders.map((ord) => (
                        <div key={ord.orderId} className="p-3 space-y-1.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-slate-900">
                                Seller: {ord.sellerName} (<span className="font-mono">{ord.sellerUpi}</span>) ·{' '}
                                <span className="font-mono text-indigo-700">{formatCurrency(ord.amount)}</span>
                              </p>
                              {ord.buyerName && (
                                <p className="text-[11px] font-mono text-slate-600">
                                  Buyer: {ord.buyerName} · UTR: <span className="font-bold">{ord.buyerUtr}</span>
                                </p>
                              )}
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                ord.status === 'Completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ord.status === 'Paid'
                                    ? 'bg-amber-100 text-amber-800'
                                    : ord.status === 'Open'
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {ord.status}
                            </span>
                          </div>

                          {ord.status === 'Paid' && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  if (!onConfirmP2pReceipt) return;
                                  setSubmitting(true);
                                  void onConfirmP2pReceipt(ord).then((r) => {
                                    setSubmitting(false);
                                    setNotice(
                                      r.ok
                                        ? { text: `Released P2P order ${ord.orderId} to ${ord.buyerName}.`, tone: 'ok' }
                                        : { text: r.error || 'Failed to release.', tone: 'err' }
                                    );
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700"
                              >
                                Confirm & Release
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  if (!onRejectP2pClaim) return;
                                  setSubmitting(true);
                                  void onRejectP2pClaim(ord).then((r) => {
                                    setSubmitting(false);
                                    setNotice(
                                      r.ok
                                        ? { text: `Reopened P2P order ${ord.orderId}.`, tone: 'warn' }
                                        : { text: r.error || 'Failed to reopen.', tone: 'err' }
                                    );
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100"
                              >
                                Reopen Order
                              </button>
                            </div>
                          )}

                          {ord.status === 'Open' && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => {
                                if (!onCancelP2pOrder) return;
                                setSubmitting(true);
                                void onCancelP2pOrder(ord).then((r) => {
                                  setSubmitting(false);
                                  setNotice(
                                    r.ok
                                      ? { text: `Cancelled & refunded ${formatCurrency(ord.amount)} to ${ord.sellerName}.`, tone: 'warn' }
                                      : { text: r.error || 'Failed to cancel.', tone: 'err' }
                                  );
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold hover:bg-rose-100"
                            >
                              Cancel & Refund Seller
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {adminTab === 'gateway' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <p className="text-[10px] text-slate-500">Server Deposit API</p>
                        <p className="font-bold text-slate-900 mt-0.5 uppercase">
                          {serverPaymentConfig.depositGateway === 'manual'
                            ? 'Club UPI QR (Manual UTR)'
                            : `${serverPaymentConfig.depositGateway} Live`}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <p className="text-[10px] text-slate-500">Server Payout API</p>
                        <p className="font-bold text-slate-900 mt-0.5 uppercase">
                          {serverPaymentConfig.payoutGateway === 'manual'
                            ? 'Admin UPI App (Manual)'
                            : `${serverPaymentConfig.payoutGateway} Live`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                      <div>
                        <p className="font-bold text-xs text-slate-900">Automated Instant UPI Payout Mode</p>
                        <p className="text-[11px] text-slate-500">
                          Requires RazorpayX or Cashfree Payout keys in server environment secrets.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!onUpdateGatewayConfig) return;
                          void onUpdateGatewayConfig({ autoSettle: !gatewaySettings?.autoSettle }).then((r) => {
                            setNotice(
                              r.ok
                                ? { text: `Instant Auto-Settle turned ${!gatewaySettings?.autoSettle ? 'ON' : 'OFF'}.`, tone: 'ok' }
                                : { text: r.error || 'Failed to update.', tone: 'err' }
                            );
                          });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          gatewaySettings?.autoSettle
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {gatewaySettings?.autoSettle ? 'Active (If Keys Set)' : 'Manual Review'}
                      </button>
                    </div>

                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        UPI Payout Gateway Provider
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['cashfree', 'razorpayx', 'manual'] as const).map((prov) => (
                          <button
                            key={prov}
                            type="button"
                            onClick={() => {
                              if (!onUpdateGatewayConfig) return;
                              void onUpdateGatewayConfig({ provider: prov });
                            }}
                            className={`py-2 px-2.5 rounded-lg text-xs font-bold text-center border transition-all ${
                              gatewaySettings?.provider === prov
                                ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {prov === 'cashfree' ? 'Cashfree UPI' : prov === 'razorpayx' ? 'RazorpayX UPI' : 'Manual UPI'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Official Club Receiving UPI ID
                        </label>
                        <input
                          type="text"
                          value={gatewaySettings?.merchantUpi || ''}
                          placeholder={serverPaymentConfig.merchantUpi || CLUB_DEFAULT_UPI}
                          onChange={(e) => {
                            if (!onUpdateGatewayConfig) return;
                            void onUpdateGatewayConfig({ merchantUpi: e.target.value });
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Merchant Account / Client ID
                        </label>
                        <input
                          type="text"
                          placeholder="CF_PAYOUT_MERCHANT_ID"
                          value={gatewaySettings?.merchantId || ''}
                          onChange={(e) => {
                            if (!onUpdateGatewayConfig) return;
                            void onUpdateGatewayConfig({ merchantId: e.target.value });
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 font-mono text-xs text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {notice && (
            <p
              className={`text-xs font-semibold rounded-xl px-3.5 py-2.5 border ${
                notice.tone === 'ok'
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                  : notice.tone === 'warn'
                    ? 'text-amber-900 bg-amber-50 border-amber-200'
                    : 'text-rose-800 bg-rose-50 border-rose-200'
              }`}
            >
              {notice.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
