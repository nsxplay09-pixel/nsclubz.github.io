import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = 'ns.x.play.09@gmail.com';
const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,48}@[a-zA-Z0-9]{2,32}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]{3,80}$/;

const UPI_HANDLE_BANKS: Record<string, string> = {
  okaxis: 'Axis Bank (Google Pay)',
  okhdfcbank: 'HDFC Bank (Google Pay)',
  okicici: 'ICICI Bank (Google Pay)',
  oksbi: 'State Bank of India (Google Pay)',
  ybl: 'Yes Bank (PhonePe)',
  ibl: 'ICICI Bank (PhonePe)',
  axl: 'Axis Bank (PhonePe)',
  paytm: 'Paytm Payments / Bank UPI',
  ptyes: 'Yes Bank (Paytm)',
  ptsbi: 'State Bank of India (Paytm)',
  ptaxis: 'Axis Bank (Paytm)',
  pthdfc: 'HDFC Bank (Paytm)',
  fam: 'IDFC First Bank (FamPay)',
  apl: 'Axis Bank (Amazon Pay)',
  rapl: 'RBL Bank (Amazon Pay)',
  sbi: 'State Bank of India',
  hdfcbank: 'HDFC Bank',
  icici: 'ICICI Bank',
  axisbank: 'Axis Bank',
  kotak: 'Kotak Mahindra Bank',
  upi: 'BHIM NPCI Bank Network',
  fbl: 'Federal Bank',
  indus: 'IndusInd Bank',
  yesbank: 'Yes Bank',
  barodampay: 'Bank of Baroda',
  cnrb: 'Canara Bank',
  pnb: 'Punjab National Bank',
  unionbank: 'Union Bank of India',
  idbi: 'IDBI Bank',
  idfcbank: 'IDFC First Bank',
};

function detectUpiBankNameServer(vpa: string): string {
  const handle = vpa.trim().toLowerCase().split('@')[1] || '';
  if (!handle) return 'NPCI UPI Bank Network';
  return UPI_HANDLE_BANKS[handle] || `${handle.toUpperCase()} Bank UPI Network`;
}

function loadFirebaseProjectId(): string | undefined {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      return parsed.projectId;
    }
  } catch {
    // Fallback to default ADC if config missing
  }
  return undefined;
}

const projectId = loadFirebaseProjectId();
const adminApp = getApps().length
  ? getApp()
  : initializeApp(projectId ? { projectId } : undefined);

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ ok: false, error: 'Authentication required. Please sign in again.' });
    return;
  }
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    req.authUser = decoded;
    next();
  } catch {
    res.status(401).json({ ok: false, error: 'Invalid or expired session token. Please sign in again.' });
  }
}

function getGatewayCapabilities() {
  const hasRazorpayPg = Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
  );
  const hasCashfreePg = Boolean(
    process.env.CASHFREE_APP_ID?.trim() && process.env.CASHFREE_SECRET_KEY?.trim()
  );
  const hasRazorpayX = Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() &&
      process.env.RAZORPAY_KEY_SECRET?.trim() &&
      process.env.RAZORPAYX_ACCOUNT_NUMBER?.trim()
  );
  const hasCashfreePayout = Boolean(
    process.env.CASHFREE_PAYOUT_CLIENT_ID?.trim() &&
      process.env.CASHFREE_PAYOUT_CLIENT_SECRET?.trim()
  );

  const depositGateway: 'razorpay' | 'cashfree' | 'manual' = hasRazorpayPg
    ? 'razorpay'
    : hasCashfreePg
      ? 'cashfree'
      : 'manual';

  const payoutGateway: 'cashfree' | 'razorpayx' | 'manual' = hasCashfreePayout
    ? 'cashfree'
    : hasRazorpayX
      ? 'razorpayx'
      : 'manual';

  const cashfreeBase =
    process.env.CASHFREE_ENV === 'sandbox'
      ? 'https://sandbox.cashfree.com/pg'
      : 'https://api.cashfree.com/pg';

  const cashfreePayoutBase =
    process.env.CASHFREE_ENV === 'sandbox'
      ? 'https://payout-gamma.cashfree.com/payout/v1'
      : 'https://payout-api.cashfree.com/payout/v1';

  return {
    hasRazorpayPg,
    hasCashfreePg,
    hasRazorpayX,
    hasCashfreePayout,
    depositGateway,
    payoutGateway,
    cashfreeBase,
    cashfreePayoutBase,
  };
}

function buildDirectUpiLinks(merchantUpi: string, amountInr: number, qrOrderRef: string) {
  const note = `NSCLUB-${qrOrderRef}`.slice(0, 45);
  const upiParams = new URLSearchParams({
    pa: merchantUpi,
    pn: 'NS CLUB',
    am: amountInr.toFixed(2),
    cu: 'INR',
    tn: note,
    tr: qrOrderRef.slice(0, 35),
  });
  return {
    upi: `upi://pay?${upiParams.toString()}`,
    phonepe: `phonepe://pay?${upiParams.toString()}`,
    paytm: `paytmmp://pay?${upiParams.toString()}`,
    gpay: `tez://upi/pay?${upiParams.toString()}`,
  };
}

function razorpayAuthHeader(): string {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

async function getCashfreePayoutToken(payoutBase: string): Promise<string> {
  const clientId = process.env.CASHFREE_PAYOUT_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.CASHFREE_PAYOUT_CLIENT_SECRET?.trim() || '';
  const resp = await fetch(`${payoutBase}/authorize`, {
    method: 'POST',
    headers: {
      'X-Client-Id': clientId,
      'X-Client-Secret': clientSecret,
      'Content-Type': 'application/json',
    },
  });
  const data = (await resp.json()) as {
    status?: string;
    message?: string;
    data?: { token?: string };
  };
  if (!resp.ok || data.status !== 'SUCCESS' || !data.data?.token) {
    throw new Error(data.message || 'Cashfree Payouts authentication failed.');
  }
  return data.data.token;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ns-club-upi-gateway', timestamp: Date.now() });
  });

  app.get('/api/payments/config', (_req, res) => {
    const caps = getGatewayCapabilities();
    res.json({
      ok: true,
      merchantUpi: process.env.CLUB_MERCHANT_UPI || '7806653104@fam',
      depositGateway: caps.depositGateway,
      payoutGateway: caps.payoutGateway,
      razorpayKeyId: caps.hasRazorpayPg ? process.env.RAZORPAY_KEY_ID?.trim() : undefined,
      cashfreeEnv: process.env.CASHFREE_ENV === 'sandbox' ? 'sandbox' : 'production',
      channels: ['UPI QR', 'UPI ID / App'],
    });
  });

  app.post('/api/payments/create-order', requireAuth, async (req: AuthenticatedRequest, res) => {
    const amountInr = Number(req.body?.amountInr ?? 0);
    const rawOrderRef = String(req.body?.qrOrderRef || `NSQR${Date.now().toString().slice(-6)}`);
    const qrOrderRef = SAFE_ID_REGEX.test(rawOrderRef)
      ? rawOrderRef
      : `NSQR${Date.now().toString().slice(-6)}`;
    const rawUpi = String(
      req.body?.merchantUpi || process.env.CLUB_MERCHANT_UPI || '7806653104@fam'
    ).trim();
    const merchantUpi = UPI_REGEX.test(rawUpi) ? rawUpi : '7806653104@fam';
    const preferredMode = String(req.body?.mode || 'auto');

    if (!Number.isFinite(amountInr) || amountInr < 10) {
      res.status(400).json({ ok: false, error: 'Minimum deposit amount is ₹10.' });
      return;
    }

    const paymentLinks = buildDirectUpiLinks(merchantUpi, amountInr, qrOrderRef);
    const caps = getGatewayCapabilities();

    if (preferredMode !== 'club_qr' && caps.depositGateway === 'razorpay') {
      try {
        const orderResp = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: razorpayAuthHeader(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Math.round(amountInr * 100),
            currency: 'INR',
            receipt: qrOrderRef.slice(0, 40),
            notes: {
              uid: req.authUser?.uid || '',
              qrOrderRef,
            },
          }),
        });
        const orderJson = (await orderResp.json()) as {
          id?: string;
          amount?: number;
          currency?: string;
          error?: { description?: string };
        };
        if (!orderResp.ok || !orderJson.id) {
          res.status(502).json({
            ok: false,
            error: orderJson.error?.description || 'Failed to create Razorpay UPI order.',
          });
          return;
        }
        res.json({
          ok: true,
          gateway: 'razorpay',
          orderId: orderJson.id,
          razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim(),
          amountPaise: orderJson.amount,
          qrOrderRef,
          amountInr,
          merchantUpi,
          paymentLinks,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Razorpay API unavailable.';
        res.status(502).json({ ok: false, error: msg });
        return;
      }
    }

    if (preferredMode !== 'club_qr' && caps.depositGateway === 'cashfree') {
      try {
        const cfOrderId = `NS_${qrOrderRef}_${Date.now().toString().slice(-4)}`.slice(0, 45);
        const cfResp = await fetch(`${caps.cashfreeBase}/orders`, {
          method: 'POST',
          headers: {
            'x-client-id': process.env.CASHFREE_APP_ID?.trim() || '',
            'x-client-secret': process.env.CASHFREE_SECRET_KEY?.trim() || '',
            'x-api-version': '2023-08-01',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            order_id: cfOrderId,
            order_amount: Number(amountInr.toFixed(2)),
            order_currency: 'INR',
            customer_details: {
              customer_id: (req.authUser?.uid || 'player').slice(0, 45),
              customer_phone: String(req.body?.customerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999',
              customer_email: req.authUser?.email || 'player@nsclub.app',
              customer_name: String(req.body?.customerName || 'NS Player').slice(0, 60),
            },
            order_note: `NS CLUB Deposit ${qrOrderRef}`,
          }),
        });
        const cfJson = (await cfResp.json()) as {
          order_id?: string;
          payment_session_id?: string;
          message?: string;
        };
        if (!cfResp.ok || !cfJson.payment_session_id) {
          res.status(502).json({
            ok: false,
            error: cfJson.message || 'Failed to create Cashfree UPI order.',
          });
          return;
        }

        // Request UPI QR / intent session payload from Cashfree PG
        let cfUpiPayload: Record<string, unknown> | undefined;
        try {
          const payResp = await fetch(`${caps.cashfreeBase}/orders/sessions`, {
            method: 'POST',
            headers: {
              'x-api-version': '2023-08-01',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              payment_session_id: cfJson.payment_session_id,
              payment_method: {
                upi: {
                  channel: 'qrcode',
                },
              },
            }),
          });
          if (payResp.ok) {
            cfUpiPayload = (await payResp.json()) as Record<string, unknown>;
          }
        } catch {
          // Non-fatal; return session ID + fallback links
        }

        res.json({
          ok: true,
          gateway: 'cashfree',
          orderId: cfJson.order_id || cfOrderId,
          paymentSessionId: cfJson.payment_session_id,
          cfPayData: cfUpiPayload,
          qrOrderRef,
          amountInr,
          merchantUpi,
          paymentLinks,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cashfree API unavailable.';
        res.status(502).json({ ok: false, error: msg });
        return;
      }
    }

    res.json({
      ok: true,
      gateway: 'manual',
      orderId: `NSORD-${qrOrderRef}`,
      qrOrderRef,
      amountInr,
      merchantUpi,
      paymentLinks,
    });
  });

  app.post('/api/payments/verify-gateway', requireAuth, async (req: AuthenticatedRequest, res) => {
    const gateway = String(req.body?.gateway || '').trim();
    const caps = getGatewayCapabilities();

    if (gateway === 'razorpay') {
      if (!caps.hasRazorpayPg) {
        res.status(400).json({ ok: false, verified: false, error: 'Razorpay is not configured on server.' });
        return;
      }
      const razorpayOrderId = String(req.body?.razorpayOrderId || '').trim();
      const razorpayPaymentId = String(req.body?.razorpayPaymentId || '').trim();
      const razorpaySignature = String(req.body?.razorpaySignature || '').trim();
      if (!SAFE_ID_REGEX.test(razorpayOrderId) || !SAFE_ID_REGEX.test(razorpayPaymentId) || !razorpaySignature) {
        res.status(400).json({ ok: false, verified: false, error: 'Missing Razorpay payment verification fields.' });
        return;
      }

      const secret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
      const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

      const sigBuf = Buffer.from(razorpaySignature, 'utf8');
      const expBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        res.status(400).json({ ok: false, verified: false, error: 'Invalid Razorpay signature.' });
        return;
      }

      try {
        const payResp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
          headers: { Authorization: razorpayAuthHeader() },
        });
        const payJson = (await payResp.json()) as {
          id?: string;
          order_id?: string;
          amount?: number;
          status?: string;
          method?: string;
          vpa?: string;
          acquirer_data?: { rrn?: string; upi_transaction_id?: string };
          error?: { description?: string };
        };
        if (!payResp.ok || !payJson.id) {
          res.status(502).json({
            ok: false,
            verified: false,
            error: payJson.error?.description || 'Could not confirm payment with Razorpay.',
          });
          return;
        }
        if (payJson.order_id !== razorpayOrderId) {
          res.status(400).json({ ok: false, verified: false, error: 'Payment order ID mismatch.' });
          return;
        }
        if (payJson.status !== 'captured') {
          res.status(400).json({
            ok: false,
            verified: false,
            error: `Razorpay payment status is "${payJson.status}", not captured yet.`,
          });
          return;
        }

        const rrn = payJson.acquirer_data?.rrn || '';
        const bankRef = /^[0-9]{12}$/.test(rrn)
          ? rrn
          : payJson.acquirer_data?.upi_transaction_id || razorpayPaymentId;

        res.json({
          ok: true,
          verified: true,
          gateway: 'razorpay',
          paymentId: payJson.id,
          orderId: payJson.order_id,
          amountInr: Number(((payJson.amount || 0) / 100).toFixed(2)),
          bankRef,
          payerVpa: payJson.vpa || '',
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Razorpay verification failed.';
        res.status(502).json({ ok: false, verified: false, error: msg });
        return;
      }
    }

    if (gateway === 'cashfree') {
      if (!caps.hasCashfreePg) {
        res.status(400).json({ ok: false, verified: false, error: 'Cashfree PG is not configured on server.' });
        return;
      }
      const orderId = String(req.body?.orderId || '').trim();
      if (!SAFE_ID_REGEX.test(orderId)) {
        res.status(400).json({ ok: false, verified: false, error: 'Invalid Cashfree order ID.' });
        return;
      }

      try {
        const cfResp = await fetch(`${caps.cashfreeBase}/orders/${encodeURIComponent(orderId)}/payments`, {
          headers: {
            'x-client-id': process.env.CASHFREE_APP_ID?.trim() || '',
            'x-client-secret': process.env.CASHFREE_SECRET_KEY?.trim() || '',
            'x-api-version': '2023-08-01',
          },
        });
        const payments = (await cfResp.json()) as Array<{
          cf_payment_id?: string | number;
          payment_status?: string;
          payment_amount?: number;
          bank_reference?: string;
          payment_method?: { upi?: { upi_id?: string } };
        }>;
        if (!cfResp.ok || !Array.isArray(payments)) {
          res.status(502).json({ ok: false, verified: false, error: 'Unable to check Cashfree payment status.' });
          return;
        }

        const successPay = payments.find((p) => p.payment_status === 'SUCCESS');
        if (!successPay) {
          res.json({
            ok: true,
            verified: false,
            error: 'Payment not completed on Cashfree yet. Complete the UPI payment first.',
          });
          return;
        }

        const bankRef = String(successPay.bank_reference || successPay.cf_payment_id || orderId);
        res.json({
          ok: true,
          verified: true,
          gateway: 'cashfree',
          paymentId: String(successPay.cf_payment_id || orderId),
          orderId,
          amountInr: Number(successPay.payment_amount || 0),
          bankRef,
          payerVpa: successPay.payment_method?.upi?.upi_id || '',
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cashfree status check failed.';
        res.status(502).json({ ok: false, verified: false, error: msg });
        return;
      }
    }

    res.status(400).json({ ok: false, verified: false, error: 'Unsupported gateway.' });
  });

  app.post('/api/payments/verify-tx', requireAuth, (req: AuthenticatedRequest, res) => {
    const ref = String(req.body?.ref || '').trim();
    if (!/^[0-9]{12}$/.test(ref)) {
      res.status(400).json({
        ok: false,
        verified: false,
        message: 'Enter a valid 12-digit numeric UPI UTR number.',
      });
      return;
    }

    res.json({
      ok: true,
      verified: false,
      verificationSource: 'upi_ledger_check',
      ref,
      message: '12-digit UTR format valid. Checking official club UPI QR ledger.',
    });
  });

  app.post('/api/payouts/verify-vpa', requireAuth, async (req: AuthenticatedRequest, res) => {
    const rawInput = String(req.body?.vpa || '').trim();
    let cleanVpa = rawInput;
    if (rawInput.toLowerCase().startsWith('upi://')) {
      try {
        const parsed = new URL(rawInput);
        cleanVpa = parsed.searchParams.get('pa')?.trim() || '';
      } catch {
        cleanVpa = '';
      }
    }

    if (!UPI_REGEX.test(cleanVpa)) {
      res.status(400).json({
        ok: false,
        valid: false,
        error: 'Enter a valid UPI ID (e.g. name@okaxis, number@ybl, name@oksbi).',
      });
      return;
    }

    const bankName = detectUpiBankNameServer(cleanVpa);
    const caps = getGatewayCapabilities();
    const customerName = String(req.body?.name || req.authUser?.name || 'Player').slice(0, 60);

    if (caps.hasCashfreePayout) {
      try {
        const token = await getCashfreePayoutToken(caps.cashfreePayoutBase);
        const vpaResp = await fetch(
          `${caps.cashfreePayoutBase}/validation/upiDetails?vpa=${encodeURIComponent(cleanVpa)}&name=${encodeURIComponent(customerName)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        const vpaJson = (await cfRespSafeJson(vpaResp)) as {
          status?: string;
          message?: string;
          data?: { accountExists?: string; nameAtBank?: string; vpa?: string };
        };
        if (vpaResp.ok && vpaJson.status === 'SUCCESS') {
          const exists = vpaJson.data?.accountExists !== 'NO';
          if (!exists) {
            res.json({
              ok: true,
              valid: false,
              vpa: cleanVpa,
              bankName,
              verificationSource: 'cashfree_vpa',
              message: `UPI ID ${cleanVpa} was not found at ${bankName}. Please check the handle.`,
            });
            return;
          }
          res.json({
            ok: true,
            valid: true,
            vpa: cleanVpa,
            bankName,
            holderName: vpaJson.data?.nameAtBank || undefined,
            verificationSource: 'cashfree_vpa',
            message: vpaJson.data?.nameAtBank
              ? `Verified bank account: ${vpaJson.data.nameAtBank} (${bankName})`
              : `Verified active UPI ID on ${bankName}`,
          });
          return;
        }
      } catch {
        // Fall through to handle verification if live VPA lookup unavailable
      }
    }

    res.json({
      ok: true,
      valid: true,
      vpa: cleanVpa,
      bankName,
      verificationSource: 'handle_verified',
      message: `UPI ID format verified · Routed via ${bankName}`,
    });
  });

  app.post('/api/payouts/dispatch', requireAuth, async (req: AuthenticatedRequest, res) => {
    const amountInr = Number(req.body?.amountInr ?? 0);
    const method = String(req.body?.method || 'Direct Bank UPI Transfer');
    const destination = String(req.body?.destination || '').trim();
    const requestedProvider = String(req.body?.provider || '').trim();
    const customerName = String(req.body?.customerName || req.authUser?.name || 'NS Player').slice(0, 60);
    const customerPhone = String(req.body?.customerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999';
    const reqId = String(req.body?.reqId || `WDR_${Date.now()}`).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40);

    if (!Number.isFinite(amountInr) || amountInr < 100) {
      res.status(400).json({ ok: false, error: 'Minimum UPI bank transfer is ₹100.' });
      return;
    }
    if (!UPI_REGEX.test(destination)) {
      res.status(400).json({ ok: false, error: 'Valid receiving UPI ID is required.' });
      return;
    }

    const caps = getGatewayCapabilities();
    const bankName = detectUpiBankNameServer(destination);
    const activeGateway: 'cashfree' | 'razorpayx' | 'manual' =
      requestedProvider === 'razorpayx' && caps.hasRazorpayX
        ? 'razorpayx'
        : requestedProvider === 'cashfree' && caps.hasCashfreePayout
          ? 'cashfree'
          : caps.payoutGateway;

    // 1. Live Cashfree Payouts V1 Direct UPI Transfer
    if (activeGateway === 'cashfree' && caps.hasCashfreePayout) {
      try {
        const token = await getCashfreePayoutToken(caps.cashfreePayoutBase);
        const transferResp = await fetch(`${caps.cashfreePayoutBase}/directTransfer`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountInr.toFixed(2),
            transferId: reqId,
            transferMode: 'upi',
            remarks: `NS CLUB Bank UPI ${reqId}`.slice(0, 70),
            beneDetails: {
              beneId: `BENE_${(req.authUser?.uid || 'USR').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`,
              name: customerName,
              email: req.authUser?.email || 'player@nsclub.app',
              phone: customerPhone,
              vpa: destination,
              address1: 'India',
            },
          }),
        });
        const cfJson = (await cfRespSafeJson(transferResp)) as {
          status?: string;
          subCode?: string;
          message?: string;
          data?: { referenceId?: string; utr?: string; acknowledged?: number };
        };

        if (!transferResp.ok || cfJson.status === 'ERROR') {
          res.status(502).json({
            ok: false,
            error: cfJson.message || 'Cashfree UPI payout failed. Check Cashfree merchant balance and keys.',
          });
          return;
        }

        const realUtr = cfJson.data?.utr?.trim() || '';
        const refId = cfJson.data?.referenceId ? String(cfJson.data.referenceId) : reqId;
        const settled = cfJson.status === 'SUCCESS' && Boolean(realUtr);

        res.json({
          ok: true,
          mode: 'cashfree',
          status: settled ? 'Completed' : 'Pending',
          provider: 'cashfree',
          method,
          payoutId: refId,
          receiptRef: realUtr || undefined,
          sourceAccount: 'Cashfree Merchant Payouts (UPI)',
          bankName,
          destination,
          amountInr,
          dispatchedAt: Date.now(),
          message: settled
            ? `Real ₹${amountInr.toFixed(2)} sent to ${destination} (${bankName}, UTR: ${realUtr}).`
            : `Cashfree UPI payout queued to ${bankName} (Ref: ${refId}). Bank UTR will appear once settled.`,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cashfree payout failed.';
        res.status(502).json({ ok: false, error: msg });
        return;
      }
    }

    // 2. Live RazorpayX Composite UPI Payout
    if (activeGateway === 'razorpayx' && caps.hasRazorpayX) {
      try {
        const accountNumber = process.env.RAZORPAYX_ACCOUNT_NUMBER?.trim() || '';
        const rpResp = await fetch('https://api.razorpay.com/v1/payouts', {
          method: 'POST',
          headers: {
            Authorization: razorpayAuthHeader(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            account_number: accountNumber,
            amount: Math.round(amountInr * 100),
            currency: 'INR',
            mode: 'UPI',
            purpose: 'payout',
            queue_if_low_balance: false,
            reference_id: reqId,
            narration: 'NS CLUB Withdrawal',
            fund_account: {
              account_type: 'vpa',
              vpa: {
                address: destination,
              },
              contact: {
                name: customerName,
                email: req.authUser?.email || 'player@nsclub.app',
                contact: customerPhone,
                type: 'customer',
                reference_id: (req.authUser?.uid || 'USR').slice(0, 40),
              },
            },
          }),
        });
        const rpJson = (await rpResp.json()) as {
          id?: string;
          status?: string;
          utr?: string | null;
          error?: { description?: string };
        };
        if (!rpResp.ok || !rpJson.id) {
          res.status(502).json({
            ok: false,
            error: rpJson.error?.description || 'RazorpayX UPI payout failed. Check RazorpayX balance & keys.',
          });
          return;
        }

        const realUtr = rpJson.utr?.trim() || '';
        const settled = rpJson.status === 'processed' && Boolean(realUtr);

        res.json({
          ok: true,
          mode: 'razorpayx',
          status: settled ? 'Completed' : 'Pending',
          provider: 'razorpayx',
          method,
          payoutId: rpJson.id,
          receiptRef: realUtr || undefined,
          sourceAccount: 'RazorpayX Merchant Account (UPI)',
          bankName,
          destination,
          amountInr,
          dispatchedAt: Date.now(),
          message: settled
            ? `Real ₹${amountInr.toFixed(2)} sent to ${destination} (${bankName}, UTR: ${realUtr}).`
            : `RazorpayX payout initiated to ${bankName} (${rpJson.status}, ID: ${rpJson.id}).`,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'RazorpayX payout failed.';
        res.status(502).json({ ok: false, error: msg });
        return;
      }
    }

    // 3. No automated payout gateway API credentials configured:
    // NEVER fabricate a fake UTR or fake 'Completed' status. Keep Pending for real Admin UPI payout.
    res.json({
      ok: true,
      mode: 'manual',
      status: 'Pending',
      provider: 'manual',
      method,
      bankName,
      destination,
      amountInr,
      message:
        `Automated bank payout gateway keys are not configured on server. Saved as Pending for direct real UPI payout to ${destination} (${bankName}).`,
    });
  });

  app.post('/api/payouts/status', requireAuth, async (req: AuthenticatedRequest, res) => {
    const caps = getGatewayCapabilities();
    const mode = String(req.body?.mode || caps.payoutGateway || '').trim();
    const payoutId = String(req.body?.payoutId || '').trim();
    if (!payoutId || !SAFE_ID_REGEX.test(payoutId)) {
      res.status(400).json({ ok: false, error: 'Valid payout reference ID is required.' });
      return;
    }

    if (mode === 'razorpayx' && caps.hasRazorpayX) {
      try {
        const resp = await fetch(`https://api.razorpay.com/v1/payouts/${encodeURIComponent(payoutId)}`, {
          headers: { Authorization: razorpayAuthHeader() },
        });
        const data = (await resp.json()) as {
          id?: string;
          status?: string;
          utr?: string | null;
          failure_reason?: string;
        };
        if (!resp.ok || !data.id) {
          res.status(502).json({ ok: false, error: 'Could not fetch RazorpayX payout status.' });
          return;
        }
        const status =
          data.status === 'processed'
            ? 'Completed'
            : data.status === 'rejected' || data.status === 'reversed' || data.status === 'cancelled'
              ? 'Rejected'
              : 'Pending';
        res.json({
          ok: true,
          status,
          utr: data.utr || undefined,
          reason: data.failure_reason || undefined,
        });
        return;
      } catch (err) {
        res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Status check failed.' });
        return;
      }
    }

    if (mode === 'cashfree' && caps.hasCashfreePayout) {
      try {
        const token = await getCashfreePayoutToken(caps.cashfreePayoutBase);
        const resp = await fetch(
          `${caps.cashfreePayoutBase}/getTransferStatus?transferId=${encodeURIComponent(payoutId)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = (await cfRespSafeJson(resp)) as {
          status?: string;
          data?: { transfer?: { status?: string; utr?: string; reason?: string } };
        };
        const trStatus = data.data?.transfer?.status || '';
        const status =
          trStatus === 'SUCCESS'
            ? 'Completed'
            : trStatus === 'FAILED' || trStatus === 'REVERSED'
              ? 'Rejected'
              : 'Pending';
        res.json({
          ok: true,
          status,
          utr: data.data?.transfer?.utr || undefined,
          reason: data.data?.transfer?.reason || undefined,
        });
        return;
      } catch (err) {
        res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Status check failed.' });
        return;
      }
    }

    res.status(400).json({ ok: false, error: 'Gateway payout status not available in manual mode.' });
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NS CLUB Real UPI & QR Server listening on port ${PORT} (${ADMIN_EMAIL})`);
  });
}

async function cfRespSafeJson(resp: globalThis.Response): Promise<unknown> {
  try {
    return await resp.json();
  } catch {
    return {};
  }
}

void startServer();
