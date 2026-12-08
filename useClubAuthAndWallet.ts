import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  AccountLookupResult,
  BetRecord,
  DepositVerificationRequest,
  GatewaySettings,
  GlobalBetRecord,
  P2pOrder,
  PendingBet,
  PlayerTransferResult,
  ServerPaymentConfig,
  UpiVpaVerificationResult,
  UserAccount,
  WalletTransaction,
  WithdrawRequest,
  WithdrawResult,
} from '../types/casino';
import { AwaySettlementNotice, settleClosedPendingBets } from '../utils/liveSettlement';
import {
  ADMIN_EMAIL,
  ALL_PLAYERS_BONUS_TX_ID,
  clampString,
  CLUB_DEFAULT_UPI,
  detectUpiBankName,
  generateAccountNumber,
  isValidAccountNumber,
  isValidEmailFormat,
  isValidUpiId,
  isValidUtrNumber,
  LIMITS,
  makeSafeDocId,
  normalizeAccountNumber,
  normalizePhoneNumber,
  phoneToAuthEmail,
  WELCOME_BONUS_AMOUNT,
} from '../utils/validation';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken().catch(() => '');
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

function tsToMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

function dedupeByKey<T>(items: T[], getKey: (item: T) => string, maxLen?: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = getKey(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
    if (maxLen && out.length >= maxLen) break;
  }
  return out;
}

function prependUniqueByKey<T>(
  prev: T[],
  item: T,
  getKey: (x: T) => string,
  maxLen?: number
): T[] {
  const key = getKey(item);
  const next = [item, ...prev.filter((existing) => getKey(existing) !== key)];
  return maxLen ? next.slice(0, maxLen) : next;
}

async function allocateUniqueAccountNumber(uid: string): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateAccountNumber(i === 0 ? uid : `${uid}-${i}-${Date.now()}`);
    try {
      const snap = await getDoc(doc(db, 'accountDirectory', candidate));
      if (!snap.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return `88${String(Date.now()).slice(-8)}`;
}

function mapFirebaseAuthError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Email/Password). You can enable it there or use Google Sign-In.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email or mobile number already exists. Please sign in instead.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
    return 'Incorrect email/mobile number or password.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing.';
  }
  return msg;
}

export function useClubAuthAndWallet() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [needsAccountSetup, setNeedsAccountSetup] = useState(false);
  const [isLegacyPhoneUpgrade, setIsLegacyPhoneUpgrade] = useState(false);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositVerificationRequest[]>([]);
  const [withdrawRequests, setWithdrawRequests] = useState<WithdrawRequest[]>([]);
  const [p2pOrders, setP2pOrders] = useState<P2pOrder[]>([]);
  const [gatewaySettings, setGatewaySettings] = useState<GatewaySettings>({
    autoSettle: true,
    provider: 'cashfree',
    merchantUpi: CLUB_DEFAULT_UPI,
  });
  const [serverPaymentConfig, setServerPaymentConfig] = useState<ServerPaymentConfig>({
    merchantUpi: CLUB_DEFAULT_UPI,
    depositGateway: 'manual',
    payoutGateway: 'manual',
  });
  const [history, setHistory] = useState<BetRecord[]>([]);
  const [globalHistory, setGlobalHistory] = useState<GlobalBetRecord[]>([]);
  const [activePendingBets, setActivePendingBets] = useState<PendingBet[]>([]);
  const [awayNotices, setAwayNotices] = useState<AwaySettlementNotice[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/payments/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.ok) return;
        setServerPaymentConfig({
          merchantUpi: String(data.merchantUpi || CLUB_DEFAULT_UPI),
          depositGateway:
            data.depositGateway === 'razorpay' || data.depositGateway === 'cashfree'
              ? data.depositGateway
              : 'manual',
          payoutGateway:
            data.payoutGateway === 'cashfree' || data.payoutGateway === 'razorpayx'
              ? data.payoutGateway
              : 'manual',
          razorpayKeyId: data.razorpayKeyId ? String(data.razorpayKeyId) : undefined,
          cashfreeEnv: data.cashfreeEnv === 'sandbox' ? 'sandbox' : 'production',
        });
      })
      .catch(() => {
        // Keep manual fallback config
      });
    return () => {
      active = false;
    };
  }, []);

  const isAdmin = Boolean(
    firebaseUser?.email?.toLowerCase() === ADMIN_EMAIL && firebaseUser?.emailVerified
  );

  const balanceRef = useRef<number>(0);
  const uidRef = useRef<string | null>(null);
  const displayNameRef = useRef<string>('Player');
  const pendingBalanceTimerRef = useRef<number | null>(null);
  const lastSyncedBalanceRef = useRef<number | null>(null);
  const accountReadyForSyncRef = useRef<boolean>(false);

  const flushPendingBalance = useCallback(async () => {
    if (pendingBalanceTimerRef.current !== null) {
      window.clearTimeout(pendingBalanceTimerRef.current);
      pendingBalanceTimerRef.current = null;
    }
    const uid = uidRef.current;
    if (!uid || !accountReadyForSyncRef.current || lastSyncedBalanceRef.current === null) return;
    const rounded = Math.max(0, Math.min(LIMITS.maxBalance, Number(balanceRef.current.toFixed(2))));
    if (lastSyncedBalanceRef.current === rounded) return;
    lastSyncedBalanceRef.current = rounded;
    try {
      await updateDoc(doc(db, 'users', uid), {
        balance: rounded,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }, []);

  const scheduleBalanceSync = useCallback((nextBalance: number) => {
    const uid = uidRef.current;
    if (!uid || !accountReadyForSyncRef.current) return;
    if (pendingBalanceTimerRef.current !== null) {
      window.clearTimeout(pendingBalanceTimerRef.current);
    }
    pendingBalanceTimerRef.current = window.setTimeout(async () => {
      pendingBalanceTimerRef.current = null;
      if (!accountReadyForSyncRef.current) return;
      const rounded = Math.max(0, Math.min(LIMITS.maxBalance, Number(nextBalance.toFixed(2))));
      if (lastSyncedBalanceRef.current === rounded) return;
      lastSyncedBalanceRef.current = rounded;
      try {
        await updateDoc(doc(db, 'users', uid), {
          balance: rounded,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    }, 900);
  }, []);

  const loadAccountData = useCallback(async (user: User) => {
    setLoadingAccount(true);
    setAuthError(null);
    const userPath = `users/${user.uid}`;
    accountReadyForSyncRef.current = false;
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists()) {
        setAccount(null);
        balanceRef.current = 0;
        lastSyncedBalanceRef.current = null;
        setTransactions([]);
        setHistory([]);
        setActivePendingBets([]);
        setIsLegacyPhoneUpgrade(false);
        setNeedsAccountSetup(true);
        return;
      }

      const data = snap.data();
      if (!data.phone) {
        // Legacy account missing unique mobile number — upgrade once while preserving existing balance
        const legacyBal = Number(data.balance ?? WELCOME_BONUS_AMOUNT);
        balanceRef.current = legacyBal;
        lastSyncedBalanceRef.current = legacyBal;
        setAccount({
          uid: String(data.uid || user.uid),
          displayName: String(data.displayName || user.displayName || 'NS Player'),
          phone: '',
          email: String(data.email || user.email || ''),
          upiId: String(data.upiId || ''),
          bankAccount: String(data.bankAccount || ''),
          cryptoWallet: String(data.cryptoWallet || ''),
          country: String(data.country || 'India (INR ₹)'),
          balance: legacyBal,
          hasDeposited: Boolean(data.hasDeposited),
          welcomeBonusClaimed: Boolean(data.welcomeBonusClaimed),
          lastDailyBonusDate: String(data.lastDailyBonusDate || ''),
          oldPlayerBonusClaimed: Boolean(data.oldPlayerBonusClaimed),
        });
        setIsLegacyPhoneUpgrade(true);
        setNeedsAccountSetup(true);
        return;
      }

      let currentBalance = Number(data.balance ?? 0);
      let assignedAccountNumber = data.accountNumber ? String(data.accountNumber) : '';
      const loaded: UserAccount = {
        uid: String(data.uid || user.uid),
        accountNumber: assignedAccountNumber || undefined,
        displayName: String(data.displayName || user.displayName || 'NS Player'),
        phone: String(data.phone || ''),
        email: String(data.email || user.email || ''),
        upiId: String(data.upiId || ''),
        bankAccount: String(data.bankAccount || ''),
        cryptoWallet: String(data.cryptoWallet || ''),
        country: String(data.country || 'India (INR ₹)'),
        balance: currentBalance,
        hasDeposited: Boolean(data.hasDeposited),
        welcomeBonusClaimed: Boolean(data.welcomeBonusClaimed),
        lastDailyBonusDate: String(data.lastDailyBonusDate || ''),
        oldPlayerBonusClaimed: Boolean(data.oldPlayerBonusClaimed),
      };

      // Seamless backfill: assign a unique 10-digit NS CLUB account number to existing accounts
      if (!assignedAccountNumber) {
        try {
          assignedAccountNumber = await allocateUniqueAccountNumber(user.uid);
          const safePlayerName = clampString(loaded.displayName, LIMITS.displayNameMax, 'NS Player');
          const acctBatch = writeBatch(db);
          acctBatch.update(doc(db, 'users', user.uid), {
            accountNumber: assignedAccountNumber,
            updatedAt: serverTimestamp(),
          });
          acctBatch.set(doc(db, 'accountDirectory', assignedAccountNumber), {
            accountNumber: assignedAccountNumber,
            uid: user.uid,
            displayName: safePlayerName,
            createdAt: serverTimestamp(),
          });
          await acctBatch.commit();
          loaded.accountNumber = assignedAccountNumber;
        } catch {
          // Non-fatal if concurrent session assigned it
        }
      }

      setIsLegacyPhoneUpgrade(false);
      setNeedsAccountSetup(false);
      displayNameRef.current = loaded.displayName;

      // Load transactions
      const txPath = `users/${user.uid}/transactions`;
      let loadedTx: WalletTransaction[] = [];
      try {
        const txSnap = await getDocs(
          query(collection(db, 'users', user.uid, 'transactions'), orderBy('createdAt', 'desc'), limit(40))
        );
        loadedTx = txSnap.docs.map((d) => {
          const item = d.data();
          return {
            id: d.id,
            type: (item.type as WalletTransaction['type']) || 'deposit',
            amount: Number(item.amount ?? 0),
            method: String(item.method || 'UPI'),
            destinationOrRef: String(item.destinationOrRef || ''),
            status: (item.status as WalletTransaction['status']) || 'Recorded',
            utr: item.utr ? String(item.utr) : undefined,
            p2pOrderId: item.p2pOrderId ? String(item.p2pOrderId) : undefined,
            transferId: item.transferId ? String(item.transferId) : undefined,
            timestamp: tsToMillis(item.createdAt),
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, txPath);
      }

      // Grant one-time ₹18 bonus only to legacy players who have never received any welcome bonus yet
      const bonusRef = doc(db, 'users', user.uid, 'transactions', ALL_PLAYERS_BONUS_TX_ID);
      const alreadyGotWelcome =
        loaded.welcomeBonusClaimed ||
        loadedTx.some(
          (t) =>
            t.type === 'welcome_bonus' ||
            t.id === 'BONUS-5000-ALL' ||
            t.id === ALL_PLAYERS_BONUS_TX_ID
        );
      if (!alreadyGotWelcome) {
        try {
          const bonusSnap = await getDoc(bonusRef);
          if (!bonusSnap.exists()) {
            const nextBal = Math.min(
              LIMITS.maxBalance,
              Number((currentBalance + WELCOME_BONUS_AMOUNT).toFixed(2))
            );
            const bonusDest = clampString(
              loaded.upiId || CLUB_DEFAULT_UPI,
              LIMITS.destOrRefMax,
              CLUB_DEFAULT_UPI
            );
            const bonusBatch = writeBatch(db);
            bonusBatch.update(doc(db, 'users', user.uid), {
              balance: nextBal,
              updatedAt: serverTimestamp(),
            });
            bonusBatch.set(bonusRef, {
              txId: ALL_PLAYERS_BONUS_TX_ID,
              uid: user.uid,
              type: 'welcome_bonus',
              amount: WELCOME_BONUS_AMOUNT,
              method: 'All-Player ₹18 Bonus',
              destinationOrRef: bonusDest,
              status: 'Completed',
              createdAt: serverTimestamp(),
            });
            await bonusBatch.commit();
            currentBalance = nextBal;
            loadedTx = [
              {
                id: ALL_PLAYERS_BONUS_TX_ID,
                type: 'welcome_bonus' as const,
                amount: WELCOME_BONUS_AMOUNT,
                method: 'All-Player ₹18 Bonus',
                destinationOrRef: bonusDest,
                status: 'Completed' as const,
                timestamp: Date.now(),
              },
              ...loadedTx,
            ].slice(0, 40);
          }
        } catch {
          // Non-fatal if bonus already settled or rules block duplicate claim
        }
      }
      setTransactions(dedupeByKey(loadedTx, (t) => t.id, 40));

      // Load bet history
      const betsPath = `users/${user.uid}/bets`;
      let loadedBets: BetRecord[] = [];
      try {
        const betsSnap = await getDocs(
          query(collection(db, 'users', user.uid, 'bets'), orderBy('createdAt', 'desc'), limit(60))
        );
        loadedBets = betsSnap.docs.map((d) => {
          const item = d.data();
          return {
            id: d.id,
            game: String(item.game || 'Game'),
            wager: Number(item.wager ?? 0),
            payout: Number(item.payout ?? 0),
            net: Number(item.net ?? 0),
            summary: String(item.summary || ''),
            timestamp: tsToMillis(item.createdAt),
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, betsPath);
      }

      // Load and reconcile pending bets placed before user closed game/app
      const pendingPath = `users/${user.uid}/pendingBets`;
      try {
        const pendingSnap = await getDocs(
          query(collection(db, 'users', user.uid, 'pendingBets'), limit(40))
        );
        const allPending: PendingBet[] = pendingSnap.docs.map((d) => {
          const item = d.data();
          return {
            id: d.id,
            gameKey: item.gameKey,
            period: String(item.period || ''),
            selection: String(item.selection || ''),
            stake: Number(item.stake ?? 0),
            settleAt: Number(item.settleAt ?? 0),
            autoCashoutAt: Number(item.autoCashoutAt ?? 0),
          };
        });

        const now = Date.now();
        const expired = allPending.filter((b) => b.settleAt <= now);
        const stillLive = allPending.filter((b) => b.settleAt > now);

        if (expired.length > 0) {
          const settled = settleClosedPendingBets(expired);
          const nextBal = Math.min(
            LIMITS.maxBalance,
            Number((currentBalance + settled.totalPayout).toFixed(2))
          );

          const batch = writeBatch(db);
          if (settled.totalPayout > 0) {
            batch.update(doc(db, 'users', user.uid), {
              balance: nextBal,
              updatedAt: serverTimestamp(),
            });
            currentBalance = nextBal;
          }

          const newBetRecords: BetRecord[] = [];
          const playerName = clampString(loaded.displayName, LIMITS.displayNameMax, 'Player');
          for (const rec of settled.betRecords) {
            const betId = makeSafeDocId('BET');
            const safeGame = clampString(rec.game, LIMITS.gameMax, 'Club Game');
            const safeSummary = clampString(rec.summary, LIMITS.summaryMax, 'Settled round');
            batch.set(doc(db, 'users', user.uid, 'bets', betId), {
              betId,
              uid: user.uid,
              game: safeGame,
              wager: rec.wager,
              payout: rec.payout,
              net: rec.net,
              summary: safeSummary,
              createdAt: serverTimestamp(),
            });
            batch.set(doc(db, 'globalGameHistory', betId), {
              betId,
              uid: user.uid,
              playerName,
              game: safeGame,
              wager: rec.wager,
              payout: rec.payout,
              net: rec.net,
              summary: safeSummary,
              createdAt: serverTimestamp(),
            });
            newBetRecords.push({
              id: betId,
              ...rec,
              timestamp: Date.now(),
            });
          }

          for (const expiredId of settled.settledIds) {
            batch.delete(doc(db, 'users', user.uid, 'pendingBets', expiredId));
          }

          await batch.commit();
          loadedBets = [...newBetRecords, ...loadedBets].slice(0, 60);
          setAwayNotices(settled.notices);
        }

        setActivePendingBets(stillLive);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, pendingPath);
      }

      // Load deposit UTR verification requests
      const userIsAdmin =
        user.email?.toLowerCase() === ADMIN_EMAIL && user.emailVerified;
      try {
        const reqQuery = userIsAdmin
          ? query(collection(db, 'depositRequests'), orderBy('createdAt', 'desc'), limit(50))
          : query(collection(db, 'depositRequests'), where('uid', '==', user.uid), limit(30));
        const reqSnap = await getDocs(reqQuery);
        const loadedReqs: DepositVerificationRequest[] = reqSnap.docs
          .map((d) => {
            const item = d.data();
            return {
              reqId: String(item.reqId || d.id),
              uid: String(item.uid || ''),
              displayName: String(item.displayName || 'Player'),
              phone: String(item.phone || ''),
              amount: Number(item.amount ?? 0),
              utr: String(item.utr || ''),
              qrUpi: String(item.qrUpi || CLUB_DEFAULT_UPI),
              qrOrderRef: String(item.qrOrderRef || ''),
              senderUpi: String(item.senderUpi || ''),
              method: String(item.method || 'UPI QR Instant'),
              txId: String(item.txId || ''),
              status: (item.status as DepositVerificationRequest['status']) || 'Pending',
              reviewNote: String(item.reviewNote || ''),
              timestamp: tsToMillis(item.createdAt),
            };
          })
          .sort((a, b) => b.timestamp - a.timestamp);
        setDepositRequests(dedupeByKey(loadedReqs, (r) => r.reqId));
      } catch {
        setDepositRequests([]);
      }

      // Load withdrawal payout requests
      try {
        const wdrQuery = userIsAdmin
          ? query(collection(db, 'withdrawRequests'), orderBy('createdAt', 'desc'), limit(50))
          : query(collection(db, 'withdrawRequests'), where('uid', '==', user.uid), limit(30));
        const wdrSnap = await getDocs(wdrQuery);
        const loadedWdr: WithdrawRequest[] = wdrSnap.docs
          .map((d) => {
            const item = d.data();
            return {
              reqId: String(item.reqId || d.id),
              uid: String(item.uid || ''),
              displayName: String(item.displayName || 'Player'),
              phone: String(item.phone || ''),
              amount: Number(item.amount ?? 0),
              method: String(item.method || 'UPI Transfer'),
              destination: String(item.destination || ''),
              txId: String(item.txId || ''),
              status: (item.status as WithdrawRequest['status']) || 'Pending',
              utr: item.utr ? String(item.utr) : undefined,
              adminNote: item.adminNote ? String(item.adminNote) : undefined,
              timestamp: tsToMillis(item.createdAt),
            };
          })
          .sort((a, b) => b.timestamp - a.timestamp);
        setWithdrawRequests(dedupeByKey(loadedWdr, (w) => w.reqId));
      } catch {
        setWithdrawRequests([]);
      }

      // Load P2P UPI Match Orders (Open pool + seller/buyer orders)
      try {
        const p2pSnaps = await Promise.all([
          getDocs(query(collection(db, 'p2pOrders'), where('status', '==', 'Open'), limit(40))),
          getDocs(query(collection(db, 'p2pOrders'), where('sellerUid', '==', user.uid), limit(30))),
          getDocs(query(collection(db, 'p2pOrders'), where('buyerUid', '==', user.uid), limit(30))),
          userIsAdmin
            ? getDocs(query(collection(db, 'p2pOrders'), orderBy('createdAt', 'desc'), limit(50)))
            : Promise.resolve(null),
        ]);
        const p2pMap = new Map<string, P2pOrder>();
        for (const snapPart of p2pSnaps) {
          if (!snapPart) continue;
          for (const d of snapPart.docs) {
            const item = d.data();
            p2pMap.set(d.id, {
              orderId: String(item.orderId || d.id),
              sellerUid: String(item.sellerUid || ''),
              sellerName: String(item.sellerName || 'Player'),
              sellerUpi: String(item.sellerUpi || ''),
              amount: Number(item.amount ?? 0),
              txId: String(item.txId || ''),
              status: (item.status as P2pOrder['status']) || 'Open',
              buyerUid: String(item.buyerUid || ''),
              buyerName: String(item.buyerName || ''),
              buyerUtr: String(item.buyerUtr || ''),
              buyerTxId: String(item.buyerTxId || ''),
              buyerUpi: String(item.buyerUpi || ''),
              timestamp: tsToMillis(item.createdAt),
            });
          }
        }
        setP2pOrders(Array.from(p2pMap.values()).sort((a, b) => b.timestamp - a.timestamp));
      } catch {
        setP2pOrders([]);
      }

      // Load gateway config
      try {
        const gwSnap = await getDoc(doc(db, 'gatewaySettings', 'main'));
        if (gwSnap.exists()) {
          const data = gwSnap.data();
          const prov = data.provider;
          setGatewaySettings({
            autoSettle: data.autoSettle ?? true,
            provider: prov === 'razorpayx' || prov === 'manual' ? prov : 'cashfree',
            merchantId: data.merchantId ? String(data.merchantId) : undefined,
            merchantUpi: data.merchantUpi ? String(data.merchantUpi) : CLUB_DEFAULT_UPI,
          });
        }
      } catch {
        // Keep default active
      }

      balanceRef.current = currentBalance;
      lastSyncedBalanceRef.current = currentBalance;
      accountReadyForSyncRef.current = true;
      setAccount({ ...loaded, balance: currentBalance });
      setHistory(loadedBets);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('{')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, userPath);
    } finally {
      setLoadingAccount(false);
    }
  }, []);

  const refreshP2pOrders = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    const userIsAdmin =
      user.email?.toLowerCase() === ADMIN_EMAIL && user.emailVerified;
    try {
      const p2pSnaps = await Promise.all([
        getDocs(query(collection(db, 'p2pOrders'), where('status', '==', 'Open'), limit(40))),
        getDocs(query(collection(db, 'p2pOrders'), where('sellerUid', '==', user.uid), limit(30))),
        getDocs(query(collection(db, 'p2pOrders'), where('buyerUid', '==', user.uid), limit(30))),
        userIsAdmin
          ? getDocs(query(collection(db, 'p2pOrders'), orderBy('createdAt', 'desc'), limit(50)))
          : Promise.resolve(null),
      ]);
      const p2pMap = new Map<string, P2pOrder>();
      for (const snapPart of p2pSnaps) {
        if (!snapPart) continue;
        for (const d of snapPart.docs) {
          const item = d.data();
          p2pMap.set(d.id, {
            orderId: String(item.orderId || d.id),
            sellerUid: String(item.sellerUid || ''),
            sellerName: String(item.sellerName || 'Player'),
            sellerUpi: String(item.sellerUpi || ''),
            amount: Number(item.amount ?? 0),
            txId: String(item.txId || ''),
            status: (item.status as P2pOrder['status']) || 'Open',
            buyerUid: String(item.buyerUid || ''),
            buyerName: String(item.buyerName || ''),
            buyerUtr: String(item.buyerUtr || ''),
            buyerTxId: String(item.buyerTxId || ''),
            buyerUpi: String(item.buyerUpi || ''),
            timestamp: tsToMillis(item.createdAt),
          });
        }
      }
      setP2pOrders(Array.from(p2pMap.values()).sort((a, b) => b.timestamp - a.timestamp));
    } catch {
      // Keep current P2P orders list on transient error
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      uidRef.current = user?.uid ?? null;
      setAuthReady(true);

      if (!user) {
        accountReadyForSyncRef.current = false;
        displayNameRef.current = 'Player';
        setAccount(null);
        setNeedsAccountSetup(false);
        setIsLegacyPhoneUpgrade(false);
        setTransactions([]);
        setDepositRequests([]);
        setWithdrawRequests([]);
        setP2pOrders([]);
        setHistory([]);
        setGlobalHistory([]);
        setActivePendingBets([]);
        setAwayNotices([]);
        balanceRef.current = 0;
        lastSyncedBalanceRef.current = null;
        return;
      }

      void loadAccountData(user);
    });

    return () => {
      unsubscribe();
      if (pendingBalanceTimerRef.current !== null) {
        window.clearTimeout(pendingBalanceTimerRef.current);
      }
    };
  }, [loadAccountData]);

  // Real-time shared game history across ALL accounts created in the app
  useEffect(() => {
    if (!firebaseUser) {
      setGlobalHistory([]);
      return;
    }

    const q = query(collection(db, 'globalGameHistory'), orderBy('createdAt', 'desc'), limit(60));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const rows: GlobalBetRecord[] = snap.docs.map((d) => {
          const item = d.data();
          return {
            id: d.id,
            playerName: String(item.playerName || 'Player'),
            game: String(item.game || 'Game'),
            wager: Number(item.wager ?? 0),
            payout: Number(item.payout ?? 0),
            net: Number(item.net ?? 0),
            summary: String(item.summary || ''),
            timestamp: tsToMillis(item.createdAt),
          };
        });
        setGlobalHistory(rows);
      },
      () => {
        // Ignore transient permission or listener cleanup errors on sign-out
      }
    );

    return () => unsubscribe();
  }, [firebaseUser]);

  // Real-time balance & wallet transaction sync (so incoming player transfers update live)
  useEffect(() => {
    if (!firebaseUser || needsAccountSetup) return;

    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const serverBal = Number(data.balance ?? 0);
        const serverAcct = data.accountNumber ? String(data.accountNumber) : undefined;
        if (pendingBalanceTimerRef.current === null && serverBal !== lastSyncedBalanceRef.current) {
          balanceRef.current = serverBal;
          lastSyncedBalanceRef.current = serverBal;
          setAccount((prev) =>
            prev
              ? {
                  ...prev,
                  balance: serverBal,
                  accountNumber: serverAcct || prev.accountNumber,
                  hasDeposited: Boolean(data.hasDeposited),
                }
              : prev
          );
        } else if (serverAcct) {
          setAccount((prev) => (prev && !prev.accountNumber ? { ...prev, accountNumber: serverAcct } : prev));
        }
      },
      () => {
        // Ignore transient cleanup errors on sign-out
      }
    );

    const txQ = query(
      collection(db, 'users', firebaseUser.uid, 'transactions'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsubTx = onSnapshot(
      txQ,
      (snap) => {
        const liveTx: WalletTransaction[] = snap.docs.map((d) => {
          const item = d.data();
          return {
            id: d.id,
            type: (item.type as WalletTransaction['type']) || 'deposit',
            amount: Number(item.amount ?? 0),
            method: String(item.method || 'UPI'),
            destinationOrRef: String(item.destinationOrRef || ''),
            status: (item.status as WalletTransaction['status']) || 'Recorded',
            utr: item.utr ? String(item.utr) : undefined,
            p2pOrderId: item.p2pOrderId ? String(item.p2pOrderId) : undefined,
            transferId: item.transferId ? String(item.transferId) : undefined,
            timestamp: tsToMillis(item.createdAt),
          };
        });
        setTransactions(dedupeByKey(liveTx, (t) => t.id, 40));
      },
      () => {
        // Ignore transient cleanup errors on sign-out
      }
    );

    return () => {
      unsubUser();
      unsubTx();
    };
  }, [firebaseUser, needsAccountSetup]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error));
    }
  }, []);

  const signInWithCredentials = useCallback(
    async (identifier: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      setAuthError(null);
      const trimmed = identifier.trim();
      if (!trimmed) return { ok: false, error: 'Enter your email or mobile number.' };
      if (!password) return { ok: false, error: 'Enter your password.' };

      let loginEmail = '';
      if (trimmed.includes('@')) {
        if (!isValidEmailFormat(trimmed)) {
          return { ok: false, error: 'Enter a valid email address.' };
        }
        loginEmail = trimmed.toLowerCase();
      } else {
        const phone = normalizePhoneNumber(trimmed);
        if (!phone) {
          return { ok: false, error: 'Enter a valid 10-digit mobile number or email.' };
        }
        loginEmail = phoneToAuthEmail(phone);
      }

      try {
        await signInWithEmailAndPassword(auth, loginEmail, password);
        return { ok: true };
      } catch (error) {
        const msg = mapFirebaseAuthError(error);
        setAuthError(msg);
        return { ok: false, error: msg };
      }
    },
    []
  );

  const forgotPassword = useCallback(
    async (identifier: string): Promise<{ ok: boolean; error?: string; message?: string }> => {
      setAuthError(null);
      const trimmed = identifier.trim();
      if (!trimmed) {
        return { ok: false, error: 'Please enter your registered email or mobile number first.' };
      }

      let resetEmail = '';
      if (trimmed.includes('@')) {
        if (!isValidEmailFormat(trimmed)) {
          return { ok: false, error: 'Enter a valid email address.' };
        }
        resetEmail = trimmed.toLowerCase();
      } else {
        const phone = normalizePhoneNumber(trimmed);
        if (!phone) {
          return { ok: false, error: 'Enter a valid 10-digit mobile number or email.' };
        }
        resetEmail = phoneToAuthEmail(phone);
      }

      try {
        await sendPasswordResetEmail(auth, resetEmail);
        return { ok: true, message: 'Password reset instructions sent to your recovery email/phone address.' };
      } catch (error) {
        const msg = mapFirebaseAuthError(error);
        return { ok: false, error: msg };
      }
    },
    []
  );

  const registerWithCredentials = useCallback(
    async (params: {
      displayName: string;
      phoneInput: string;
      emailInput: string;
      password: string;
      upiInput: string;
      loginType: 'phone' | 'email';
    }): Promise<{ ok: boolean; error?: string }> => {
      setAuthError(null);
      const cleanName = clampString(params.displayName, LIMITS.displayNameMax);
      if (cleanName.length < LIMITS.displayNameMin) {
        return { ok: false, error: 'Enter a player name (at least 2 characters).' };
      }

      const phone = normalizePhoneNumber(params.phoneInput);
      if (!phone) {
        return { ok: false, error: 'Enter a valid 10-digit mobile number (1 account per number).' };
      }

      const cleanEmail = params.emailInput.trim().toLowerCase();
      if (params.loginType === 'email' && !isValidEmailFormat(cleanEmail)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      if (cleanEmail && !isValidEmailFormat(cleanEmail)) {
        return { ok: false, error: 'Enter a valid email address or leave blank.' };
      }

      if (params.password.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters.' };
      }

      const cleanUpi = params.upiInput.trim();
      if (cleanUpi && !isValidUpiId(cleanUpi)) {
        return { ok: false, error: 'Enter a valid UPI ID (e.g. name@okaxis) or leave blank.' };
      }

      const authEmail = params.loginType === 'email' ? cleanEmail : phoneToAuthEmail(phone);

      let createdUser: User | null = null;
      try {
        const cred = await createUserWithEmailAndPassword(auth, authEmail, params.password);
        createdUser = cred.user;
      } catch (error) {
        const msg = mapFirebaseAuthError(error);
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      // Verify mobile number uniqueness before committing
      try {
        const existingPhone = await getDoc(doc(db, 'phoneRegistry', phone));
        if (existingPhone.exists()) {
          await createdUser.delete().catch(() => {});
          await signOut(auth).catch(() => {});
          return {
            ok: false,
            error: 'This mobile number already has an account. Only 1 account is allowed per mobile number.',
          };
        }

        const uid = createdUser.uid;
        const accountNumber = await allocateUniqueAccountNumber(uid);
        const welcomeTxId = ALL_PLAYERS_BONUS_TX_ID;
        const batch = writeBatch(db);

        batch.set(doc(db, 'phoneRegistry', phone), {
          phone,
          uid,
          createdAt: serverTimestamp(),
        });

        batch.set(doc(db, 'accountDirectory', accountNumber), {
          accountNumber,
          uid,
          displayName: cleanName,
          createdAt: serverTimestamp(),
        });

        batch.set(doc(db, 'users', uid), {
          uid,
          accountNumber,
          displayName: cleanName,
          phone,
          email: cleanEmail,
          upiId: cleanUpi,
          bankAccount: '',
          balance: WELCOME_BONUS_AMOUNT,
          hasDeposited: false,
          welcomeBonusClaimed: true,
          lastDailyBonusDate: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'users', uid, 'transactions', welcomeTxId), {
          txId: welcomeTxId,
          uid,
          type: 'welcome_bonus',
          amount: WELCOME_BONUS_AMOUNT,
          method: 'All-Player ₹18 Bonus',
          destinationOrRef: cleanUpi || CLUB_DEFAULT_UPI,
          status: 'Completed',
          createdAt: serverTimestamp(),
        });

        await batch.commit();

        const newAccount: UserAccount = {
          uid,
          accountNumber,
          displayName: cleanName,
          phone,
          email: cleanEmail,
          upiId: cleanUpi,
          bankAccount: '',
          balance: WELCOME_BONUS_AMOUNT,
          hasDeposited: false,
          welcomeBonusClaimed: true,
          lastDailyBonusDate: '',
        };
        displayNameRef.current = cleanName;
        balanceRef.current = WELCOME_BONUS_AMOUNT;
        lastSyncedBalanceRef.current = WELCOME_BONUS_AMOUNT;
        accountReadyForSyncRef.current = true;
        setAccount(newAccount);
        setNeedsAccountSetup(false);
        setIsLegacyPhoneUpgrade(false);
        setTransactions([
          {
            id: welcomeTxId,
            type: 'welcome_bonus',
            amount: WELCOME_BONUS_AMOUNT,
            method: 'All-Player ₹18 Bonus',
            destinationOrRef: cleanUpi || CLUB_DEFAULT_UPI,
            status: 'Completed',
            timestamp: Date.now(),
          },
        ]);
        return { ok: true };
      } catch (error) {
        await createdUser.delete().catch(() => {});
        await signOut(auth).catch(() => {});
        const msg = error instanceof Error ? error.message : 'Unable to register account.';
        return { ok: false, error: msg };
      }
    },
    []
  );

  const completeAccountSetup = useCallback(
    async (
      displayNameInput: string,
      phoneInput: string,
      upiInput: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const user = auth.currentUser;
      if (!user) {
        return { ok: false, error: 'Please sign in first.' };
      }
      const cleanName = clampString(displayNameInput, LIMITS.displayNameMax);
      if (cleanName.length < LIMITS.displayNameMin) {
        return { ok: false, error: 'Enter a club username (at least 2 characters).' };
      }

      const phone = normalizePhoneNumber(phoneInput);
      if (!phone) {
        return { ok: false, error: 'Enter a valid 10-digit mobile number (1 account per number).' };
      }

      const cleanUpi = upiInput.trim();
      if (cleanUpi && !isValidUpiId(cleanUpi)) {
        return { ok: false, error: 'Enter a valid UPI ID (e.g. name@upi) or leave blank.' };
      }

      const existingPhone = await getDoc(doc(db, 'phoneRegistry', phone));
      if (existingPhone.exists() && existingPhone.data().uid !== user.uid) {
        return {
          ok: false,
          error: 'This mobile number is already registered to another account.',
        };
      }

      const uid = user.uid;
      const cleanEmail = clampString(user.email || '', LIMITS.emailMax);
      const batch = writeBatch(db);

      if (!existingPhone.exists()) {
        batch.set(doc(db, 'phoneRegistry', phone), {
          phone,
          uid,
          createdAt: serverTimestamp(),
        });
      }

      if (isLegacyPhoneUpgrade && account) {
        batch.update(doc(db, 'users', uid), {
          displayName: cleanName,
          phone,
          email: cleanEmail,
          upiId: cleanUpi,
          bankAccount: account.bankAccount || '',
          updatedAt: serverTimestamp(),
        });
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
        }
        await loadAccountData(user);
        return { ok: true };
      }

      const welcomeTxId = ALL_PLAYERS_BONUS_TX_ID;
      const accountNumber = await allocateUniqueAccountNumber(uid);

      batch.set(doc(db, 'accountDirectory', accountNumber), {
        accountNumber,
        uid,
        displayName: cleanName,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'users', uid), {
        uid,
        accountNumber,
        displayName: cleanName,
        phone,
        email: cleanEmail,
        upiId: cleanUpi,
        bankAccount: '',
        balance: WELCOME_BONUS_AMOUNT,
        hasDeposited: false,
        welcomeBonusClaimed: true,
        lastDailyBonusDate: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'users', uid, 'transactions', welcomeTxId), {
        txId: welcomeTxId,
        uid,
        type: 'welcome_bonus',
        amount: WELCOME_BONUS_AMOUNT,
        method: 'All-Player ₹18 Bonus',
        destinationOrRef: cleanUpi || CLUB_DEFAULT_UPI,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      }

      const newAccount: UserAccount = {
        uid,
        accountNumber,
        displayName: cleanName,
        phone,
        email: cleanEmail,
        upiId: cleanUpi,
        bankAccount: '',
        balance: WELCOME_BONUS_AMOUNT,
        hasDeposited: false,
        welcomeBonusClaimed: true,
        lastDailyBonusDate: '',
      };

      displayNameRef.current = cleanName;
      balanceRef.current = WELCOME_BONUS_AMOUNT;
      lastSyncedBalanceRef.current = WELCOME_BONUS_AMOUNT;
      accountReadyForSyncRef.current = true;
      setAccount(newAccount);
      setNeedsAccountSetup(false);
      setIsLegacyPhoneUpgrade(false);
      setTransactions([
        {
          id: welcomeTxId,
          type: 'welcome_bonus',
          amount: WELCOME_BONUS_AMOUNT,
          method: 'All-Player ₹18 Bonus',
          destinationOrRef: cleanUpi || CLUB_DEFAULT_UPI,
          status: 'Completed',
          timestamp: Date.now(),
        },
      ]);
      return { ok: true };
    },
    [account, isLegacyPhoneUpgrade, loadAccountData]
  );

  const savePendingBet = useCallback((bet: PendingBet) => {
    const uid = uidRef.current;
    if (!uid) return;
    void setDoc(doc(db, 'users', uid, 'pendingBets', bet.id), {
      betId: bet.id,
      uid,
      gameKey: bet.gameKey,
      period: clampString(bet.period, LIMITS.periodMax, '1'),
      selection: clampString(bet.selection, LIMITS.selectionMax, 'Bet'),
      stake: Number(bet.stake.toFixed(2)),
      settleAt: bet.settleAt,
      autoCashoutAt: Number((bet.autoCashoutAt || 0).toFixed(2)),
      createdAt: serverTimestamp(),
    }).catch((error) => {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}/pendingBets/${bet.id}`);
    });
  }, []);

  const removePendingBets = useCallback((betIds: string[]) => {
    const uid = uidRef.current;
    if (!uid || betIds.length === 0) return;
    for (const betId of betIds) {
      void deleteDoc(doc(db, 'users', uid, 'pendingBets', betId)).catch(() => {});
    }
  }, []);

  const placeBetSync = useCallback(
    (amount: number): boolean => {
      if (!uidRef.current || amount <= 0 || balanceRef.current < amount) return false;
      const next = Number((balanceRef.current - amount).toFixed(2));
      balanceRef.current = next;
      setAccount((prev) => (prev ? { ...prev, balance: next } : prev));
      scheduleBalanceSync(next);
      return true;
    },
    [scheduleBalanceSync]
  );

  const payoutSync = useCallback(
    (amount: number) => {
      if (!uidRef.current || amount <= 0) return;
      const next = Math.min(LIMITS.maxBalance, Number((balanceRef.current + amount).toFixed(2)));
      balanceRef.current = next;
      setAccount((prev) => (prev ? { ...prev, balance: next } : prev));
      scheduleBalanceSync(next);
    },
    [scheduleBalanceSync]
  );

  const recordBet = useCallback((record: Omit<BetRecord, 'id' | 'timestamp'>) => {
    const uid = uidRef.current;
    const betId = makeSafeDocId('BET');
    const now = Date.now();
    const safeGame = clampString(record.game, LIMITS.gameMax, 'Club Game');
    const safeSummary = clampString(record.summary, LIMITS.summaryMax, 'Settled round');
    const safePlayerName = clampString(displayNameRef.current, LIMITS.displayNameMax, 'Player');

    const entry: BetRecord = {
      id: betId,
      game: safeGame,
      wager: Math.max(0, Number(record.wager.toFixed(2))),
      payout: Math.max(0, Number(record.payout.toFixed(2))),
      net: Number(record.net.toFixed(2)),
      summary: safeSummary,
      timestamp: now,
    };

    setHistory((prev) => prependUniqueByKey(prev, entry, (b) => b.id, 60));

    if (!uid) return;
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'bets', betId), {
      betId,
      uid,
      game: entry.game,
      wager: entry.wager,
      payout: entry.payout,
      net: entry.net,
      summary: entry.summary,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'globalGameHistory', betId), {
      betId,
      uid,
      playerName: safePlayerName,
      game: entry.game,
      wager: entry.wager,
      payout: entry.payout,
      net: entry.net,
      summary: entry.summary,
      createdAt: serverTimestamp(),
    });
    void batch.commit().catch((error) => {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}/bets/${betId}`);
    });
  }, []);

  const depositFunds = useCallback(
    async (
      amount: number,
      method: string,
      utrInput: string,
      qrOrderRef: string,
      ownUpiInput?: string,
      receiverDest?: string
    ): Promise<{ ok: boolean; status: 'credited' | 'pending' | 'rejected'; message: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) {
        return { ok: false, status: 'rejected', message: 'Please sign in first.' };
      }

      const cleanAmount = Number(amount.toFixed(2));
      if (!Number.isFinite(cleanAmount) || cleanAmount < 10) {
        return { ok: false, status: 'rejected', message: 'Minimum deposit amount is ₹10.00.' };
      }

      const cleanUtr = utrInput.trim();
      if (!isValidUtrNumber(cleanUtr)) {
        return {
          ok: false,
          status: 'rejected',
          message: 'Enter a valid 12-digit numeric UTR number from your UPI app payment receipt.',
        };
      }

      const cleanOwnUpi = ownUpiInput?.trim() || '';
      if (cleanOwnUpi && !isValidUpiId(cleanOwnUpi)) {
        return {
          ok: false,
          status: 'rejected',
          message: 'Invalid personal UPI ID format (example: name@okaxis).',
        };
      }

      const clubReceivingUpi = clampString(
        receiverDest || gatewaySettings.merchantUpi || serverPaymentConfig.merchantUpi || CLUB_DEFAULT_UPI,
        LIMITS.destOrRefMax,
        CLUB_DEFAULT_UPI
      );

      // Server format validation check
      try {
        const headers = await getAuthHeaders();
        await fetch('/api/payments/verify-tx', {
          method: 'POST',
          headers,
          body: JSON.stringify({ ref: cleanUtr, method }),
        });
      } catch {
        // Fallback to direct Firestore ledger check
      }

      // 1. Check anti-replay registry: same UTR can never be claimed twice
      try {
        const usedSnap = await getDoc(doc(db, 'utrRegistry', cleanUtr));
        if (usedSnap.exists()) {
          return {
            ok: false,
            status: 'rejected',
            message: `UTR ${cleanUtr} has already been used. Balance was NOT increased.`,
          };
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `utrRegistry/${cleanUtr}`);
      }

      // Prevent duplicate pending submission for the same UTR
      if (depositRequests.some((r) => r.utr === cleanUtr && r.status === 'Pending')) {
        return {
          ok: false,
          status: 'pending',
          message: `UTR ${cleanUtr} is already pending verification on ${clubReceivingUpi}. Money is NOT added until verified.`,
        };
      }

      // 2. Check verifiedUtrLedger for a real deposit received on the club QR
      let verifiedSnap;
      try {
        verifiedSnap = await getDoc(doc(db, 'verifiedUtrLedger', cleanUtr));
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `verifiedUtrLedger/${cleanUtr}`);
      }

      const safeMethod = clampString(method, LIMITS.methodMax, 'UPI QR Instant');
      const safeOrderRef = clampString(qrOrderRef, LIMITS.qrOrderRefMax, `NSQR-${Date.now()}`);
      const txId = makeSafeDocId('DEP');

      if (verifiedSnap && verifiedSnap.exists()) {
        const receipt = verifiedSnap.data();
        if (receipt.claimed) {
          return {
            ok: false,
            status: 'rejected',
            message: `UTR ${cleanUtr} was already claimed. Balance was NOT increased.`,
          };
        }
        const verifiedAmt = Number(receipt.amount ?? 0);
        if (Math.abs(verifiedAmt - cleanAmount) >= 0.01) {
          return {
            ok: false,
            status: 'rejected',
            message: `Amount mismatch: QR receipt for UTR ${cleanUtr} is ₹${verifiedAmt.toFixed(2)}, not ₹${cleanAmount.toFixed(2)}.`,
          };
        }

        if (pendingBalanceTimerRef.current !== null) {
          window.clearTimeout(pendingBalanceTimerRef.current);
          pendingBalanceTimerRef.current = null;
        }
        const nextUpi = cleanOwnUpi && isValidUpiId(cleanOwnUpi) ? cleanOwnUpi : account.upiId;
        const nextBalance = Math.min(LIMITS.maxBalance, Number((balanceRef.current + verifiedAmt).toFixed(2)));

        const batch = writeBatch(db);
        batch.set(doc(db, 'utrRegistry', cleanUtr), {
          utr: cleanUtr,
          uid,
          amount: verifiedAmt,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'verifiedUtrLedger', cleanUtr), {
          claimed: true,
          claimedByUid: uid,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', uid), {
          balance: nextBalance,
          hasDeposited: true,
          upiId: nextUpi,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'transactions', txId), {
          txId,
          uid,
          type: 'deposit',
          amount: verifiedAmt,
          method: safeMethod,
          destinationOrRef: cleanUtr,
          status: 'Completed',
          createdAt: serverTimestamp(),
        });

        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `verifiedUtrLedger/${cleanUtr}`);
        }

        balanceRef.current = nextBalance;
        lastSyncedBalanceRef.current = nextBalance;
        setAccount((prev) =>
          prev
            ? {
                ...prev,
                balance: nextBalance,
                hasDeposited: true,
                upiId: nextUpi,
              }
            : prev
        );
        setTransactions((prev) =>
          prependUniqueByKey(
            prev,
            {
              id: txId,
              type: 'deposit' as const,
              amount: verifiedAmt,
              method: safeMethod,
              destinationOrRef: cleanUtr,
              status: 'Completed' as const,
              timestamp: Date.now(),
            },
            (t) => t.id,
            40
          )
        );
        return {
          ok: true,
          status: 'credited',
          message: `Verified UTR ${cleanUtr} on UPI QR! ₹${verifiedAmt.toFixed(2)} added to your game balance.`,
        };
      }

      // 3. No verified receipt found yet -> Queue as Pending without inflating balance
      const reqId = makeSafeDocId('DREQ');
      const reviewNote = `Awaiting verification on ${clubReceivingUpi} (QR ${safeOrderRef})`;
      const batch = writeBatch(db);
      batch.set(doc(db, 'depositRequests', reqId), {
        reqId,
        uid,
        displayName: clampString(account.displayName, LIMITS.displayNameMax, 'Player'),
        phone: account.phone,
        amount: cleanAmount,
        utr: cleanUtr,
        qrUpi: clubReceivingUpi,
        qrOrderRef: safeOrderRef,
        senderUpi: cleanOwnUpi,
        method: safeMethod,
        txId,
        status: 'Pending',
        reviewNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'transactions', txId), {
        txId,
        uid,
        type: 'deposit',
        amount: cleanAmount,
        method: safeMethod,
        destinationOrRef: cleanUtr,
        status: 'Pending',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `depositRequests/${reqId}`);
      }

      const newReq: DepositVerificationRequest = {
        reqId,
        uid,
        displayName: account.displayName,
        phone: account.phone,
        amount: cleanAmount,
        utr: cleanUtr,
        qrUpi: clubReceivingUpi,
        qrOrderRef: safeOrderRef,
        senderUpi: cleanOwnUpi,
        method: safeMethod,
        txId,
        status: 'Pending',
        reviewNote,
        timestamp: Date.now(),
      };
      setDepositRequests((prev) => prependUniqueByKey(prev, newReq, (r) => r.reqId));
      setTransactions((prev) =>
        prependUniqueByKey(
          prev,
          {
            id: txId,
            type: 'deposit' as const,
            amount: cleanAmount,
            method: safeMethod,
            destinationOrRef: cleanUtr,
            status: 'Pending' as const,
            timestamp: Date.now(),
          },
          (t) => t.id,
          40
        )
      );

      return {
        ok: false,
        status: 'pending',
        message: `No verified deposit found yet for UTR ${cleanUtr} on QR (${clubReceivingUpi}). Saved as Pending until verified.`,
      };
    },
    [account, depositRequests, gatewaySettings.merchantUpi, serverPaymentConfig.merchantUpi]
  );

  const createLiveGatewayOrder = useCallback(
    async (
      amount: number,
      qrOrderRef: string,
      mode: 'auto' | 'club_qr' = 'auto'
    ): Promise<{
      ok: boolean;
      gateway?: 'razorpay' | 'cashfree' | 'manual';
      orderId?: string;
      razorpayKeyId?: string;
      amountPaise?: number;
      paymentSessionId?: string;
      cfPayData?: Record<string, unknown>;
      merchantUpi?: string;
      error?: string;
    }> => {
      if (!account) return { ok: false, error: 'Please sign in first.' };
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/payments/create-order', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            amountInr: Number(amount.toFixed(2)),
            qrOrderRef,
            merchantUpi: gatewaySettings.merchantUpi || serverPaymentConfig.merchantUpi || CLUB_DEFAULT_UPI,
            customerPhone: account.phone,
            customerName: account.displayName,
            mode,
          }),
        });
        const json = await resp.json();
        if (!resp.ok || !json.ok) {
          return { ok: false, error: json.error || 'Could not create payment order.' };
        }
        return json;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error creating order.',
        };
      }
    },
    [account, gatewaySettings.merchantUpi, serverPaymentConfig.merchantUpi]
  );

  const verifyGatewayDeposit = useCallback(
    async (params: {
      gateway: 'razorpay' | 'cashfree';
      qrOrderRef: string;
      orderId: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
      ownUpi?: string;
    }): Promise<{ ok: boolean; status: 'credited' | 'pending' | 'rejected'; message: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) {
        return { ok: false, status: 'rejected', message: 'Please sign in first.' };
      }

      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/payments/verify-gateway', {
          method: 'POST',
          headers,
          body: JSON.stringify(params),
        });
        const payload = (await resp.json()) as {
          ok?: boolean;
          verified?: boolean;
          gateway?: string;
          paymentId?: string;
          orderId?: string;
          amountInr?: number;
          bankRef?: string;
          payerVpa?: string;
          error?: string;
        };

        if (!resp.ok || !payload.ok || !payload.verified) {
          return {
            ok: false,
            status: 'rejected',
            message: payload.error || 'Payment not verified by gateway yet.',
          };
        }

        const verifiedAmt = Number(payload.amountInr ?? 0);
        if (!Number.isFinite(verifiedAmt) || verifiedAmt < 10) {
          return { ok: false, status: 'rejected', message: 'Verified amount below minimum ₹10.' };
        }

        const cleanRef = clampString(
          String(payload.bankRef || payload.paymentId || params.orderId).replace(/[^a-zA-Z0-9_:\-]/g, ''),
          100,
          `GW-${Date.now()}`
        );

        const usedSnap = await getDoc(doc(db, 'utrRegistry', cleanRef));
        if (usedSnap.exists()) {
          return {
            ok: false,
            status: 'rejected',
            message: `Payment ref ${cleanRef} was already credited.`,
          };
        }

        const cleanOwnUpi =
          params.ownUpi && isValidUpiId(params.ownUpi)
            ? params.ownUpi.trim()
            : payload.payerVpa && isValidUpiId(payload.payerVpa)
              ? payload.payerVpa
              : account.upiId;

        const clubReceivingUpi = clampString(
          gatewaySettings.merchantUpi || serverPaymentConfig.merchantUpi || CLUB_DEFAULT_UPI,
          LIMITS.destOrRefMax,
          CLUB_DEFAULT_UPI
        );
        const safeMethod = clampString(
          `${params.gateway === 'razorpay' ? 'Razorpay' : 'Cashfree'} UPI`,
          LIMITS.methodMax,
          'Gateway UPI'
        );
        const safeOrderRef = clampString(params.qrOrderRef, LIMITS.qrOrderRefMax, params.orderId);
        const txId = makeSafeDocId('DEP');

        const verifiedLedgerSnap = await getDoc(doc(db, 'verifiedUtrLedger', cleanRef)).catch(() => null);
        const canSelfCredit = isAdmin || (verifiedLedgerSnap?.exists() && verifiedLedgerSnap.data()?.claimed === false);

        if (canSelfCredit) {
          const nextBalance = Math.min(LIMITS.maxBalance, Number((balanceRef.current + verifiedAmt).toFixed(2)));
          const batch = writeBatch(db);
          if (isAdmin && !verifiedLedgerSnap?.exists()) {
            batch.set(doc(db, 'verifiedUtrLedger', cleanRef), {
              utr: cleanRef,
              amount: verifiedAmt,
              receiverUpi: clubReceivingUpi,
              qrOrderRef: safeOrderRef,
              claimed: true,
              claimedByUid: uid,
              recordedByUid: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (verifiedLedgerSnap?.exists()) {
            batch.update(doc(db, 'verifiedUtrLedger', cleanRef), {
              claimed: true,
              claimedByUid: uid,
              updatedAt: serverTimestamp(),
            });
          }
          batch.set(doc(db, 'utrRegistry', cleanRef), {
            utr: cleanRef,
            uid,
            amount: verifiedAmt,
            createdAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', uid), {
            balance: nextBalance,
            hasDeposited: true,
            upiId: cleanOwnUpi,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users', uid, 'transactions', txId), {
            txId,
            uid,
            type: 'deposit',
            amount: verifiedAmt,
            method: safeMethod,
            destinationOrRef: cleanRef,
            status: 'Completed',
            createdAt: serverTimestamp(),
          });
          await batch.commit();

          balanceRef.current = nextBalance;
          lastSyncedBalanceRef.current = nextBalance;
          setAccount((prev) =>
            prev ? { ...prev, balance: nextBalance, hasDeposited: true, upiId: cleanOwnUpi } : prev
          );
          setTransactions((prev) =>
            prependUniqueByKey(
              prev,
              {
                id: txId,
                type: 'deposit' as const,
                amount: verifiedAmt,
                method: safeMethod,
                destinationOrRef: cleanRef,
                status: 'Completed' as const,
                timestamp: Date.now(),
              },
              (t) => t.id,
              40
            )
          );
          return {
            ok: true,
            status: 'credited',
            message: `Gateway verified real ₹${verifiedAmt.toFixed(2)} (Ref: ${cleanRef}) and credited your wallet!`,
          };
        }

        // Queue gateway-verified deposit in depositRequests so admin approval completes with audit trail
        const reqId = makeSafeDocId('DREQ');
        const reviewNote = clampString(
          `Gateway Verified (${params.gateway}) · ID ${payload.paymentId || ''} · Ref ${cleanRef}`,
          LIMITS.reviewNoteMax,
          'Gateway verified deposit'
        );
        const batch = writeBatch(db);
        batch.set(doc(db, 'depositRequests', reqId), {
          reqId,
          uid,
          displayName: clampString(account.displayName, LIMITS.displayNameMax, 'Player'),
          phone: account.phone,
          amount: verifiedAmt,
          utr: cleanRef,
          qrUpi: clubReceivingUpi,
          qrOrderRef: safeOrderRef,
          senderUpi: cleanOwnUpi,
          method: safeMethod,
          txId,
          status: 'Pending',
          reviewNote,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'transactions', txId), {
          txId,
          uid,
          type: 'deposit',
          amount: verifiedAmt,
          method: safeMethod,
          destinationOrRef: cleanRef,
          status: 'Pending',
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        setDepositRequests((prev) =>
          prependUniqueByKey(
            prev,
            {
              reqId,
              uid,
              displayName: account.displayName,
              phone: account.phone,
              amount: verifiedAmt,
              utr: cleanRef,
              qrUpi: clubReceivingUpi,
              qrOrderRef: safeOrderRef,
              senderUpi: cleanOwnUpi,
              method: safeMethod,
              txId,
              status: 'Pending',
              reviewNote,
              timestamp: Date.now(),
            },
            (r) => r.reqId
          )
        );
        setTransactions((prev) =>
          prependUniqueByKey(
            prev,
            {
              id: txId,
              type: 'deposit' as const,
              amount: verifiedAmt,
              method: safeMethod,
              destinationOrRef: cleanRef,
              status: 'Pending' as const,
              timestamp: Date.now(),
            },
            (t) => t.id,
            40
          )
        );
        return {
          ok: true,
          status: 'pending',
          message: `Gateway payment ₹${verifiedAmt.toFixed(2)} verified (Ref: ${cleanRef})! Queued in Admin Desk for credit release.`,
        };
      } catch (err) {
        return {
          ok: false,
          status: 'rejected',
          message: err instanceof Error ? err.message : 'Unable to verify gateway payment.',
        };
      }
    },
    [account, gatewaySettings.merchantUpi, isAdmin, serverPaymentConfig.merchantUpi]
  );

  const adminApproveDepositRequest = useCallback(
    async (req: DepositVerificationRequest): Promise<{ ok: boolean; error?: string }> => {
      const adminUid = uidRef.current;
      if (!adminUid || !isAdmin) {
        return { ok: false, error: 'Admin verification privileges required.' };
      }

      try {
        const usedSnap = await getDoc(doc(db, 'utrRegistry', req.utr));
        if (usedSnap.exists()) {
          return { ok: false, error: `UTR ${req.utr} was already credited.` };
        }
        const targetSnap = await getDoc(doc(db, 'users', req.uid));
        if (!targetSnap.exists()) {
          return { ok: false, error: 'Target player account not found.' };
        }
        const targetData = targetSnap.data();
        const currentBal = Number(targetData.balance ?? 0);
        const nextBal = Math.min(LIMITS.maxBalance, Number((currentBal + req.amount).toFixed(2)));
        const existingUpi = String(targetData.upiId || '');
        const nextUpi = existingUpi || (isValidUpiId(req.senderUpi) ? req.senderUpi : '');

        const batch = writeBatch(db);
        batch.set(doc(db, 'verifiedUtrLedger', req.utr), {
          utr: req.utr,
          amount: req.amount,
          receiverUpi: req.qrUpi || CLUB_DEFAULT_UPI,
          qrOrderRef: req.qrOrderRef,
          claimed: true,
          claimedByUid: req.uid,
          recordedByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'utrRegistry', req.utr), {
          utr: req.utr,
          uid: req.uid,
          amount: req.amount,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'depositRequests', req.reqId), {
          status: 'Completed',
          reviewNote: `Verified on ${req.qrUpi || CLUB_DEFAULT_UPI} & credited`,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', req.uid), {
          balance: nextBal,
          hasDeposited: true,
          upiId: nextUpi,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', req.uid, 'transactions', req.txId), {
          status: 'Completed',
        });

        await batch.commit();

        setDepositRequests((prev) =>
          prev.map((r) =>
            r.reqId === req.reqId
              ? { ...r, status: 'Completed', reviewNote: `Verified on ${CLUB_DEFAULT_UPI} & credited` }
              : r
          )
        );
        if (req.uid === adminUid) {
          balanceRef.current = nextBal;
          lastSyncedBalanceRef.current = nextBal;
          setAccount((prev) =>
            prev ? { ...prev, balance: nextBal, hasDeposited: true, upiId: nextUpi } : prev
          );
          setTransactions((prev) =>
            prev.map((t) => (t.id === req.txId ? { ...t, status: 'Completed' } : t))
          );
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to verify & credit UTR.';
        return { ok: false, error: msg };
      }
    },
    [isAdmin]
  );

  const adminRejectDepositRequest = useCallback(
    async (req: DepositVerificationRequest, reason = 'No deposit found with this UTR on QR'): Promise<{ ok: boolean; error?: string }> => {
      const adminUid = uidRef.current;
      if (!adminUid || !isAdmin) {
        return { ok: false, error: 'Admin verification privileges required.' };
      }
      try {
        const note = clampString(reason, LIMITS.reviewNoteMax, 'No deposit found with this UTR on QR');
        const batch = writeBatch(db);
        batch.update(doc(db, 'depositRequests', req.reqId), {
          status: 'Rejected',
          reviewNote: note,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', req.uid, 'transactions', req.txId), {
          status: 'Rejected',
        });
        await batch.commit();

        setDepositRequests((prev) =>
          prev.map((r) => (r.reqId === req.reqId ? { ...r, status: 'Rejected', reviewNote: note } : r))
        );
        if (req.uid === adminUid) {
          setTransactions((prev) =>
            prev.map((t) => (t.id === req.txId ? { ...t, status: 'Rejected' } : t))
          );
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to reject deposit request.';
        return { ok: false, error: msg };
      }
    },
    [isAdmin]
  );

  const adminRecordVerifiedUtr = useCallback(
    async (utrInput: string, amount: number, qrOrderRef = ''): Promise<{ ok: boolean; error?: string }> => {
      const adminUid = uidRef.current;
      if (!adminUid || !isAdmin) {
        return { ok: false, error: 'Admin privileges required.' };
      }
      const cleanUtr = utrInput.trim();
      if (!isValidUtrNumber(cleanUtr)) {
        return { ok: false, error: 'Enter a valid 12-digit UTR number.' };
      }
      const cleanAmt = Number(amount.toFixed(2));
      if (!Number.isFinite(cleanAmt) || cleanAmt < 10) {
        return { ok: false, error: 'Minimum amount is ₹10.' };
      }
      try {
        const existingUtr = await getDoc(doc(db, 'verifiedUtrLedger', cleanUtr));
        if (existingUtr.exists()) {
          return { ok: false, error: `UTR ${cleanUtr} is already logged.` };
        }
        await setDoc(doc(db, 'verifiedUtrLedger', cleanUtr), {
          utr: cleanUtr,
          amount: cleanAmt,
          receiverUpi: gatewaySettings.merchantUpi || CLUB_DEFAULT_UPI,
          qrOrderRef: clampString(qrOrderRef, LIMITS.qrOrderRefMax),
          claimed: false,
          claimedByUid: '',
          recordedByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to save verified UTR receipt.';
        return { ok: false, error: msg };
      }
    },
    [isAdmin, gatewaySettings.merchantUpi]
  );

  const withdrawFunds = useCallback(
    async (amount: number, method: string, destination: string): Promise<WithdrawResult> => {
      const uid = uidRef.current;
      if (!uid || !account || amount < 100 || balanceRef.current < amount) {
        return { ok: false, status: 'Rejected', message: 'Invalid withdrawal amount or insufficient balance.' };
      }
      if (pendingBalanceTimerRef.current !== null) {
        window.clearTimeout(pendingBalanceTimerRef.current);
        pendingBalanceTimerRef.current = null;
      }

      const cleanAmt = Number(amount.toFixed(2));
      const nextBalance = Math.max(0, Number((balanceRef.current - cleanAmt).toFixed(2)));
      const txId = makeSafeDocId('WDR');
      const reqId = makeSafeDocId('WREQ');
      const safeMethod = clampString(method, LIMITS.methodMax, 'UPI Transfer');
      const safeDest = clampString(destination, LIMITS.destOrRefMax, CLUB_DEFAULT_UPI);

      let nextUpi = account.upiId;
      if (isValidUpiId(safeDest) && safeDest !== CLUB_DEFAULT_UPI) {
        nextUpi = safeDest;
      }

      const useAutomatedPayout =
        gatewaySettings.autoSettle && serverPaymentConfig.payoutGateway !== 'manual';

      let initialStatus: 'Completed' | 'Pending' = 'Pending';
      let receiptUtr: string | undefined;
      let dispatchedViaGateway = false;
      const bankLabel = detectUpiBankName(safeDest) || 'Bank UPI';
      let dispatchNote =
        `Queued for real UPI bank transfer to ${safeDest} (${bankLabel})`;

      if (useAutomatedPayout) {
        try {
          const headers = await getAuthHeaders();
          const resp = await fetch('/api/payouts/dispatch', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              amountInr: cleanAmt,
              method: safeMethod,
              destination: safeDest,
              provider: gatewaySettings.provider,
              reqId,
              customerName: account.displayName,
              customerPhone: account.phone,
            }),
          });
          const payload = (await resp.json()) as {
            ok?: boolean;
            mode?: string;
            status?: 'Completed' | 'Pending';
            payoutId?: string;
            receiptRef?: string;
            bankName?: string;
            message?: string;
            error?: string;
          };

          if (!resp.ok || !payload.ok) {
            return {
              ok: false,
              status: 'Rejected',
              message: payload.error || 'Real payout gateway rejected transfer. Balance was NOT deducted.',
            };
          }

          if (payload.mode && payload.mode !== 'manual') {
            dispatchedViaGateway = true;
            initialStatus = payload.status === 'Completed' && payload.receiptRef ? 'Completed' : 'Pending';
            receiptUtr = payload.receiptRef || payload.payoutId;
            dispatchNote = clampString(
              payload.payoutId
                ? `Gateway Ref: ${payload.payoutId} | ${payload.mode} -> ${safeDest} (${payload.bankName || bankLabel})`
                : payload.message || `Sent via ${payload.mode} to ${safeDest}`,
              LIMITS.reviewNoteMax,
              'Gateway payout initiated'
            );
          } else if (payload.message) {
            dispatchNote = clampString(payload.message, LIMITS.reviewNoteMax, dispatchNote);
          }
        } catch (err) {
          return {
            ok: false,
            status: 'Rejected',
            message:
              err instanceof Error
                ? err.message
                : 'Could not reach payout gateway server. Balance was NOT deducted.',
          };
        }
      }

      const batch = writeBatch(db);
      const sellerDisplayName = clampString(account.displayName, LIMITS.displayNameMax, 'Player');
      const shouldOpenP2p = !dispatchedViaGateway && initialStatus === 'Pending' && isValidUpiId(safeDest);
      const finalDispatchNote = shouldOpenP2p
        ? `Direct Bank UPI (${bankLabel}) · P2P Match / Admin Payout`
        : dispatchNote;

      batch.update(doc(db, 'users', uid), {
        balance: nextBalance,
        upiId: nextUpi,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'transactions', txId), {
        txId,
        uid,
        type: 'withdraw',
        amount: cleanAmt,
        method: shouldOpenP2p ? 'P2P UPI Withdrawal' : safeMethod,
        destinationOrRef: safeDest,
        status: initialStatus,
        ...(receiptUtr ? { utr: receiptUtr } : {}),
        ...(shouldOpenP2p ? { p2pOrderId: reqId } : {}),
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'withdrawRequests', reqId), {
        reqId,
        uid,
        displayName: sellerDisplayName,
        phone: account.phone || '9999999999',
        amount: cleanAmt,
        method: shouldOpenP2p ? 'P2P UPI Match' : safeMethod,
        destination: safeDest,
        txId,
        status: initialStatus,
        ...(receiptUtr ? { utr: receiptUtr } : {}),
        adminNote: finalDispatchNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (shouldOpenP2p) {
        batch.set(doc(db, 'p2pOrders', reqId), {
          orderId: reqId,
          sellerUid: uid,
          sellerName: sellerDisplayName,
          sellerUpi: safeDest,
          amount: cleanAmt,
          txId,
          status: 'Open',
          buyerUid: '',
          buyerName: '',
          buyerUtr: '',
          buyerTxId: '',
          buyerUpi: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
        return { ok: false, status: 'Rejected', message: 'Failed to save withdrawal record.' };
      }

      balanceRef.current = nextBalance;
      lastSyncedBalanceRef.current = nextBalance;
      setAccount((prev) =>
        prev
          ? {
              ...prev,
              balance: nextBalance,
              upiId: nextUpi,
            }
          : prev
      );
      setTransactions((prev) =>
        prependUniqueByKey(
          prev,
          {
            id: txId,
            type: 'withdraw' as const,
            amount: cleanAmt,
            method: shouldOpenP2p ? 'P2P UPI Withdrawal' : safeMethod,
            destinationOrRef: safeDest,
            status: initialStatus,
            utr: receiptUtr,
            p2pOrderId: shouldOpenP2p ? reqId : undefined,
            timestamp: Date.now(),
          },
          (t) => t.id,
          40
        )
      );

      setWithdrawRequests((prev) =>
        prependUniqueByKey(
          prev,
          {
            reqId,
            uid,
            displayName: account.displayName,
            phone: account.phone,
            amount: cleanAmt,
            method: shouldOpenP2p ? 'P2P UPI Match' : safeMethod,
            destination: safeDest,
            txId,
            status: initialStatus,
            utr: receiptUtr,
            adminNote: finalDispatchNote,
            timestamp: Date.now(),
          },
          (w) => w.reqId,
          50
        )
      );

      if (shouldOpenP2p) {
        setP2pOrders((prev) =>
          prependUniqueByKey(
            prev,
            {
              orderId: reqId,
              sellerUid: uid,
              sellerName: sellerDisplayName,
              sellerUpi: safeDest,
              amount: cleanAmt,
              txId,
              status: 'Open',
              buyerUid: '',
              buyerName: '',
              buyerUtr: '',
              buyerTxId: '',
              buyerUpi: '',
              timestamp: Date.now(),
            },
            (o) => o.orderId
          )
        );
      }

      return {
        ok: true,
        status: initialStatus,
        utr: receiptUtr,
        message:
          initialStatus === 'Completed'
            ? `Real UPI payout of ₹${cleanAmt.toFixed(2)} sent to ${safeDest} (UTR: ${receiptUtr}).`
            : useAutomatedPayout
              ? `Payout initiated via ${serverPaymentConfig.payoutGateway.toUpperCase()} to ${safeDest} (Status: Pending bank UTR).`
              : shouldOpenP2p
                ? `Listed ₹${cleanAmt.toFixed(2)} on P2P UPI Pool for ${safeDest}! Confirm receipt once a player pays your UPI.`
                : `Withdrawal of ₹${cleanAmt.toFixed(2)} to ${safeDest} queued as Pending.`,
      };
    },
    [account, gatewaySettings.autoSettle, gatewaySettings.provider, serverPaymentConfig.payoutGateway]
  );

  const submitP2pDeposit = useCallback(
    async (
      order: P2pOrder,
      utrInput: string,
      ownUpiInput?: string
    ): Promise<{ ok: boolean; status: 'credited' | 'pending' | 'rejected'; message: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) {
        return { ok: false, status: 'rejected', message: 'Please sign in first.' };
      }
      if (order.sellerUid === uid) {
        return { ok: false, status: 'rejected', message: 'You cannot match your own P2P withdrawal order.' };
      }
      if (order.status !== 'Open') {
        return { ok: false, status: 'rejected', message: 'This P2P order was already matched by another player.' };
      }
      const cleanUtr = utrInput.trim();
      if (!isValidUtrNumber(cleanUtr)) {
        return {
          ok: false,
          status: 'rejected',
          message: 'Enter a valid 12-digit numeric UTR after paying the seller UPI.',
        };
      }
      const cleanOwnUpi = ownUpiInput?.trim() || account.upiId || '';
      if (cleanOwnUpi && !isValidUpiId(cleanOwnUpi)) {
        return { ok: false, status: 'rejected', message: 'Invalid personal UPI ID format (example: name@okaxis).' };
      }

      try {
        const usedSnap = await getDoc(doc(db, 'utrRegistry', cleanUtr));
        if (usedSnap.exists()) {
          return { ok: false, status: 'rejected', message: `UTR ${cleanUtr} has already been used.` };
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `utrRegistry/${cleanUtr}`);
      }

      const buyerTxId = makeSafeDocId('P2PDEP');
      const buyerDisplayName = clampString(account.displayName, LIMITS.displayNameMax, 'Player');
      const batch = writeBatch(db);
      batch.update(doc(db, 'p2pOrders', order.orderId), {
        status: 'Paid',
        buyerUid: uid,
        buyerName: buyerDisplayName,
        buyerUtr: cleanUtr,
        buyerTxId,
        buyerUpi: cleanOwnUpi,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'transactions', buyerTxId), {
        txId: buyerTxId,
        uid,
        type: 'deposit',
        amount: order.amount,
        method: 'P2P UPI Match',
        destinationOrRef: cleanUtr,
        status: 'Pending',
        p2pOrderId: order.orderId,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to lock P2P order (may already be claimed).';
        return { ok: false, status: 'rejected', message: msg };
      }

      setP2pOrders((prev) =>
        prev.map((o) =>
          o.orderId === order.orderId
            ? {
                ...o,
                status: 'Paid',
                buyerUid: uid,
                buyerName: buyerDisplayName,
                buyerUtr: cleanUtr,
                buyerTxId,
                buyerUpi: cleanOwnUpi,
              }
            : o
        )
      );
      setTransactions((prev) =>
        prependUniqueByKey(
          prev,
          {
            id: buyerTxId,
            type: 'deposit' as const,
            amount: order.amount,
            method: 'P2P UPI Match',
            destinationOrRef: cleanUtr,
            status: 'Pending' as const,
            p2pOrderId: order.orderId,
            timestamp: Date.now(),
          },
          (t) => t.id,
          40
        )
      );

      return {
        ok: true,
        status: 'pending',
        message: `UTR ${cleanUtr} sent to ${order.sellerName} (${order.sellerUpi})! Chips credit automatically once ${order.sellerName} confirms receipt.`,
      };
    },
    [account]
  );

  const confirmP2pReceipt = useCallback(
    async (order: P2pOrder): Promise<{ ok: boolean; error?: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) return { ok: false, error: 'Please sign in first.' };
      if (order.sellerUid !== uid && !isAdmin) {
        return { ok: false, error: 'Only the receiving seller or Admin can confirm receipt.' };
      }
      if (order.status !== 'Paid' || !order.buyerUid || !order.buyerUtr || !order.buyerTxId) {
        return { ok: false, error: 'This P2P order does not have a pending buyer payment claim.' };
      }

      try {
        const usedSnap = await getDoc(doc(db, 'utrRegistry', order.buyerUtr));
        if (usedSnap.exists()) {
          return { ok: false, error: `UTR ${order.buyerUtr} has already been credited.` };
        }

        const note = clampString(
          `P2P confirmed (${order.buyerName || 'Player'} · UTR ${order.buyerUtr})`,
          LIMITS.reviewNoteMax,
          'P2P UPI confirmed'
        );

        const batch = writeBatch(db);
        batch.set(doc(db, 'utrRegistry', order.buyerUtr), {
          utr: order.buyerUtr,
          uid: order.buyerUid,
          amount: order.amount,
          p2pOrderId: order.orderId,
          createdAt: serverTimestamp(),
        });
        batch.update(doc(db, 'p2pOrders', order.orderId), {
          status: 'Completed',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'withdrawRequests', order.orderId), {
          status: 'Completed',
          utr: order.buyerUtr,
          adminNote: note,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', order.sellerUid, 'transactions', order.txId), {
          status: 'Completed',
          utr: order.buyerUtr,
        });
        batch.update(doc(db, 'users', order.buyerUid, 'transactions', order.buyerTxId), {
          status: 'Completed',
          p2pOrderId: order.orderId,
        });
        batch.update(doc(db, 'users', order.buyerUid), {
          balance: increment(order.amount),
          hasDeposited: true,
          lastP2pOrderId: order.orderId,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();

        setP2pOrders((prev) =>
          prev.map((o) => (o.orderId === order.orderId ? { ...o, status: 'Completed' } : o))
        );
        setWithdrawRequests((prev) =>
          prev.map((w) =>
            w.reqId === order.orderId
              ? { ...w, status: 'Completed', utr: order.buyerUtr, adminNote: note }
              : w
          )
        );
        if (order.sellerUid === uid) {
          setTransactions((prev) =>
            prev.map((t) =>
              t.id === order.txId ? { ...t, status: 'Completed', utr: order.buyerUtr } : t
            )
          );
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to confirm P2P payment receipt.';
        return { ok: false, error: msg };
      }
    },
    [account, isAdmin]
  );

  const rejectP2pClaim = useCallback(
    async (order: P2pOrder): Promise<{ ok: boolean; error?: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) return { ok: false, error: 'Please sign in first.' };
      if (order.sellerUid !== uid && !isAdmin) {
        return { ok: false, error: 'Only the seller or Admin can reopen an unreceived claim.' };
      }
      if (order.status !== 'Paid' || !order.buyerUid || !order.buyerTxId) {
        return { ok: false, error: 'No pending payment claim to reject.' };
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'p2pOrders', order.orderId), {
          status: 'Open',
          buyerUid: '',
          buyerName: '',
          buyerUtr: '',
          buyerTxId: '',
          buyerUpi: '',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', order.buyerUid, 'transactions', order.buyerTxId), {
          status: 'Rejected',
          p2pOrderId: order.orderId,
        });
        await batch.commit();

        setP2pOrders((prev) =>
          prev.map((o) =>
            o.orderId === order.orderId
              ? {
                  ...o,
                  status: 'Open',
                  buyerUid: '',
                  buyerName: '',
                  buyerUtr: '',
                  buyerTxId: '',
                  buyerUpi: '',
                }
              : o
          )
        );
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to reopen P2P order.';
        return { ok: false, error: msg };
      }
    },
    [account, isAdmin]
  );

  const cancelP2pOrder = useCallback(
    async (order: P2pOrder): Promise<{ ok: boolean; error?: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) return { ok: false, error: 'Please sign in first.' };
      if (order.sellerUid !== uid && !isAdmin) {
        return { ok: false, error: 'Only the seller or Admin can cancel this P2P withdrawal.' };
      }
      if (order.status !== 'Open') {
        return { ok: false, error: 'Only unmatched Open orders can be cancelled & refunded.' };
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'p2pOrders', order.orderId), {
          status: 'Cancelled',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'withdrawRequests', order.orderId), {
          status: 'Rejected',
          adminNote: 'P2P order cancelled - chips refunded to wallet',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', order.sellerUid, 'transactions', order.txId), {
          status: 'Rejected',
        });
        batch.update(doc(db, 'users', order.sellerUid), {
          balance: increment(order.amount),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        setP2pOrders((prev) =>
          prev.map((o) => (o.orderId === order.orderId ? { ...o, status: 'Cancelled' } : o))
        );
        setWithdrawRequests((prev) =>
          prev.map((w) =>
            w.reqId === order.orderId
              ? { ...w, status: 'Rejected', adminNote: 'P2P order cancelled - chips refunded to wallet' }
              : w
          )
        );
        if (order.sellerUid === uid) {
          const nextBal = Math.min(LIMITS.maxBalance, Number((balanceRef.current + order.amount).toFixed(2)));
          balanceRef.current = nextBal;
          lastSyncedBalanceRef.current = nextBal;
          setAccount((prev) => (prev ? { ...prev, balance: nextBal } : prev));
          setTransactions((prev) =>
            prev.map((t) => (t.id === order.txId ? { ...t, status: 'Rejected' } : t))
          );
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to cancel P2P order.';
        return { ok: false, error: msg };
      }
    },
    [account, isAdmin]
  );

  const adminApproveWithdrawalRequest = useCallback(
    async (req: WithdrawRequest, customUtr?: string): Promise<{ ok: boolean; error?: string }> => {
      const adminUid = uidRef.current;
      if (!adminUid || !isAdmin) {
        return { ok: false, error: 'Admin verification privileges required.' };
      }

      const trimmedUtr = customUtr?.trim() || '';
      let finalUtr = '';
      let finalStatus: 'Completed' | 'Pending' = 'Completed';
      let note = `Transferred to ${req.destination}`;

      if (trimmedUtr) {
        if (!isValidUtrNumber(trimmedUtr)) {
          return {
            ok: false,
            error: 'Enter the valid 12-digit numeric UTR from your UPI transfer receipt.',
          };
        }
        finalUtr = trimmedUtr;
      } else if (serverPaymentConfig.payoutGateway !== 'manual') {
        try {
          const headers = await getAuthHeaders();
          const resp = await fetch('/api/payouts/dispatch', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              amountInr: Number(req.amount.toFixed(2)),
              method: req.method,
              destination: req.destination,
              provider: serverPaymentConfig.payoutGateway,
              reqId: req.reqId,
              customerName: req.displayName,
              customerPhone: req.phone,
            }),
          });
          const payload = (await resp.json()) as {
            ok?: boolean;
            mode?: string;
            status?: 'Completed' | 'Pending';
            payoutId?: string;
            receiptRef?: string;
            error?: string;
          };
          if (!resp.ok || !payload.ok) {
            return { ok: false, error: payload.error || 'Gateway payout failed.' };
          }
          if (payload.mode === 'manual') {
            return {
              ok: false,
              error: `No live payout gateway keys configured. First pay ₹${req.amount.toFixed(2)} to ${req.destination} via UPI, then enter the real 12-digit UTR.`,
            };
          }
          finalStatus = payload.status === 'Completed' && payload.receiptRef ? 'Completed' : 'Pending';
          finalUtr = payload.receiptRef || payload.payoutId || '';
          note = clampString(
            payload.payoutId
              ? `Gateway Ref: ${payload.payoutId} | ${payload.mode} -> ${req.destination}`
              : `Transferred via ${payload.mode} to ${req.destination}`,
            LIMITS.reviewNoteMax,
            note
          );
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Unable to reach payout gateway.',
          };
        }
      } else {
        return {
          ok: false,
          error: `First transfer ₹${req.amount.toFixed(2)} to ${req.destination} using your UPI app, then enter the real 12-digit UTR to confirm.`,
        };
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'withdrawRequests', req.reqId), {
          status: finalStatus,
          ...(finalUtr ? { utr: finalUtr } : {}),
          adminNote: note,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', req.uid, 'transactions', req.txId), {
          status: finalStatus,
          ...(finalUtr ? { utr: finalUtr } : {}),
        });

        await batch.commit();

        setWithdrawRequests((prev) =>
          prev.map((r) =>
            r.reqId === req.reqId
              ? { ...r, status: finalStatus, ...(finalUtr ? { utr: finalUtr } : {}), adminNote: note }
              : r
          )
        );
        if (req.uid === adminUid) {
          setTransactions((prev) =>
            prev.map((t) =>
              t.id === req.txId ? { ...t, status: finalStatus, ...(finalUtr ? { utr: finalUtr } : {}) } : t
            )
          );
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to update withdrawal.';
        return { ok: false, error: msg };
      }
    },
    [isAdmin, serverPaymentConfig.payoutGateway]
  );

  const adminRejectWithdrawalRequest = useCallback(
    async (req: WithdrawRequest, reason = 'Withdrawal rejected - funds refunded'): Promise<{ ok: boolean; error?: string }> => {
      const adminUid = uidRef.current;
      if (!adminUid || !isAdmin) {
        return { ok: false, error: 'Admin verification privileges required.' };
      }
      try {
        const note = clampString(reason, LIMITS.reviewNoteMax, 'Withdrawal rejected - funds refunded');
        const targetSnap = await getDoc(doc(db, 'users', req.uid));
        const targetData = targetSnap.data();
        const curBal = Number(targetData?.balance ?? 0);
        const nextBal = Math.min(LIMITS.maxBalance, Number((curBal + req.amount).toFixed(2)));

        const batch = writeBatch(db);
        batch.update(doc(db, 'withdrawRequests', req.reqId), {
          status: 'Rejected',
          adminNote: note,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', req.uid, 'transactions', req.txId), {
          status: 'Rejected',
        });
        batch.update(doc(db, 'users', req.uid), {
          balance: nextBal,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        setWithdrawRequests((prev) =>
          prev.map((r) => (r.reqId === req.reqId ? { ...r, status: 'Rejected', adminNote: note } : r))
        );
        if (req.uid === adminUid) {
          balanceRef.current = nextBal;
          lastSyncedBalanceRef.current = nextBal;
          setAccount((prev) => (prev ? { ...prev, balance: nextBal } : prev));
          setTransactions((prev) =>
            prev.map((t) => (t.id === req.txId ? { ...t, status: 'Rejected' } : t))
          );
        }
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to reject & refund.';
        return { ok: false, error: msg };
      }
    },
    [isAdmin]
  );

  const verifyWithdrawUpi = useCallback(
    async (vpaInput: string): Promise<UpiVpaVerificationResult> => {
      const clean = vpaInput.trim();
      if (!clean) {
        return { ok: false, valid: false, error: 'Enter a UPI ID first.' };
      }
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/payouts/verify-vpa', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vpa: clean,
            name: account?.displayName || 'Player',
          }),
        });
        const payload = (await resp.json()) as UpiVpaVerificationResult;
        if (!resp.ok || !payload.ok) {
          return {
            ok: false,
            valid: false,
            error: payload.error || 'Could not verify UPI ID.',
          };
        }
        return payload;
      } catch (err) {
        return {
          ok: false,
          valid: false,
          error: err instanceof Error ? err.message : 'Unable to reach UPI verification service.',
        };
      }
    },
    [account?.displayName]
  );

  const checkBankPayoutStatus = useCallback(
    async (
      req: WithdrawRequest
    ): Promise<{ ok: boolean; status?: 'Completed' | 'Pending' | 'Rejected'; utr?: string; message: string }> => {
      const note = req.adminNote || '';
      const modeMatch = note.match(/\|\s*(cashfree|razorpayx)\s*->/i);
      const refMatch = note.match(/Gateway Ref:\s*([a-zA-Z0-9_\-]+)/i);
      const mode = modeMatch?.[1]?.toLowerCase() || (serverPaymentConfig.payoutGateway !== 'manual' ? serverPaymentConfig.payoutGateway : '');
      const payoutId = refMatch?.[1] || req.utr || req.reqId;

      if (!mode || mode === 'manual') {
        return {
          ok: false,
          status: req.status,
          message: 'This payout is waiting for P2P match confirmation or manual UPI settlement.',
        };
      }

      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/payouts/status', {
          method: 'POST',
          headers,
          body: JSON.stringify({ mode, payoutId }),
        });
        const payload = (await resp.json()) as {
          ok?: boolean;
          status?: 'Completed' | 'Pending' | 'Rejected';
          utr?: string;
          reason?: string;
          error?: string;
        };
        if (!resp.ok || !payload.ok || !payload.status) {
          return {
            ok: false,
            message: payload.error || 'Could not fetch live bank status.',
          };
        }

        if (payload.status !== req.status && req.status === 'Pending') {
          const batch = writeBatch(db);
          const nextUtr = payload.utr || req.utr;
          const nextNote = clampString(
            payload.status === 'Completed'
              ? `Bank Settled via ${mode.toUpperCase()} (${req.destination})`
              : payload.reason || `Reversed by bank via ${mode.toUpperCase()} - refunded`,
            LIMITS.reviewNoteMax,
            req.adminNote || ''
          );
          batch.update(doc(db, 'withdrawRequests', req.reqId), {
            status: payload.status,
            ...(nextUtr ? { utr: nextUtr } : {}),
            adminNote: nextNote,
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', req.uid, 'transactions', req.txId), {
            status: payload.status,
            ...(nextUtr ? { utr: nextUtr } : {}),
          });

          if (payload.status === 'Rejected') {
            batch.update(doc(db, 'users', req.uid), {
              balance: increment(req.amount),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();

          setWithdrawRequests((prev) =>
            prev.map((w) =>
              w.reqId === req.reqId
                ? { ...w, status: payload.status!, ...(nextUtr ? { utr: nextUtr } : {}), adminNote: nextNote }
                : w
            )
          );
          if (req.uid === uidRef.current) {
            setTransactions((prev) =>
              prev.map((t) =>
                t.id === req.txId ? { ...t, status: payload.status!, ...(nextUtr ? { utr: nextUtr } : {}) } : t
              )
            );
            if (payload.status === 'Rejected') {
              const nextBal = Math.min(LIMITS.maxBalance, Number((balanceRef.current + req.amount).toFixed(2)));
              balanceRef.current = nextBal;
              lastSyncedBalanceRef.current = nextBal;
              setAccount((prev) => (prev ? { ...prev, balance: nextBal } : prev));
            }
          }
        }

        return {
          ok: true,
          status: payload.status,
          utr: payload.utr,
          message:
            payload.status === 'Completed'
              ? `Bank settled ₹${req.amount.toFixed(2)} to ${req.destination}${payload.utr ? ` (UTR: ${payload.utr})` : ''}!`
              : payload.status === 'Rejected'
                ? `Bank reversed transfer — ₹${req.amount.toFixed(2)} refunded to your wallet.`
                : `Transfer is still processing at bank (${payoutId}). Check again shortly.`,
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Unable to check bank status.',
        };
      }
    },
    [serverPaymentConfig.payoutGateway]
  );

  const updateGatewayConfig = useCallback(
    async (next: Partial<GatewaySettings>): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdmin) {
        return { ok: false, error: 'Admin privileges required to update gateway settings.' };
      }
      try {
        const merged: GatewaySettings = {
          ...gatewaySettings,
          ...next,
        };
        await setDoc(
          doc(db, 'gatewaySettings', 'main'),
          {
            autoSettle: merged.autoSettle,
            provider: merged.provider,
            ...(merged.merchantId ? { merchantId: merged.merchantId } : {}),
            ...(merged.merchantUpi ? { merchantUpi: merged.merchantUpi } : {}),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setGatewaySettings(merged);
        return { ok: true };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to update gateway config.';
        return { ok: false, error: msg };
      }
    },
    [isAdmin, gatewaySettings]
  );

  const updateProfileSettings = useCallback(
    async (
      displayNameInput: string,
      upiInput: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const uid = uidRef.current;
      if (!uid || !account) return { ok: false, error: 'Not signed in.' };

      const cleanName = clampString(displayNameInput, LIMITS.displayNameMax);
      if (cleanName.length < LIMITS.displayNameMin) {
        return { ok: false, error: 'Display name must be at least 2 characters.' };
      }

      const cleanUpi = upiInput.trim();
      if (cleanUpi && !isValidUpiId(cleanUpi)) {
        return { ok: false, error: 'Invalid UPI ID format (example: name@upi).' };
      }

      try {
        const profBatch = writeBatch(db);
        profBatch.update(doc(db, 'users', uid), {
          displayName: cleanName,
          upiId: cleanUpi,
          updatedAt: serverTimestamp(),
        });
        if (account.accountNumber) {
          profBatch.update(doc(db, 'accountDirectory', account.accountNumber), {
            displayName: cleanName,
          });
        }
        await profBatch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }

      displayNameRef.current = cleanName;
      setAccount((prev) =>
        prev
          ? {
              ...prev,
              displayName: cleanName,
              upiId: cleanUpi,
            }
          : prev
      );
      return { ok: true };
    },
    [account]
  );

  const lookupPlayerByAccountNumber = useCallback(
    async (acctInput: string): Promise<AccountLookupResult> => {
      const cleanAcct = normalizeAccountNumber(acctInput);
      if (!isValidAccountNumber(cleanAcct)) {
        return { ok: false, error: 'Enter a valid 10-digit NS CLUB account number.' };
      }
      try {
        const snap = await getDoc(doc(db, 'accountDirectory', cleanAcct));
        if (!snap.exists()) {
          return { ok: false, error: `Account number ${cleanAcct} not found.` };
        }
        const data = snap.data();
        const foundUid = String(data.uid || '');
        if (foundUid === uidRef.current) {
          return { ok: false, error: 'You cannot transfer to your own account number.' };
        }
        return {
          ok: true,
          uid: foundUid,
          accountNumber: String(data.accountNumber || cleanAcct),
          displayName: String(data.displayName || 'NS Player'),
        };
      } catch {
        return { ok: false, error: 'Unable to verify account number right now.' };
      }
    },
    []
  );

  const transferToAccountNumber = useCallback(
    async (
      recipientAcctInput: string,
      amount: number,
      noteInput = ''
    ): Promise<PlayerTransferResult> => {
      const fromUid = uidRef.current;
      if (!fromUid || !account) {
        return { ok: false, message: 'Please sign in first.' };
      }
      const fromAcct = account.accountNumber || '';
      if (!isValidAccountNumber(fromAcct)) {
        return { ok: false, message: 'Your account number is initializing. Please retry in a second.' };
      }
      const toAcct = normalizeAccountNumber(recipientAcctInput);
      if (!isValidAccountNumber(toAcct)) {
        return { ok: false, message: 'Enter a valid 10-digit recipient NS CLUB account number.' };
      }
      if (toAcct === fromAcct) {
        return { ok: false, message: 'You cannot send money to your own account number.' };
      }

      const cleanAmount = Number(amount.toFixed(2));
      if (!Number.isFinite(cleanAmount) || cleanAmount < 10) {
        return { ok: false, message: 'Minimum player transfer amount is ₹10.00.' };
      }
      if (cleanAmount > balanceRef.current) {
        return { ok: false, message: 'Insufficient balance for this player transfer.' };
      }

      // Ensure pending local game balance updates are committed before atomic transfer
      await flushPendingBalance();

      let toUid = '';
      let toName = 'Player';
      try {
        const dirSnap = await getDoc(doc(db, 'accountDirectory', toAcct));
        if (!dirSnap.exists()) {
          return {
            ok: false,
            message: `No player found with account number ${toAcct}. Ask them to check Account / Wallet for their 10-digit number.`,
          };
        }
        const dirData = dirSnap.data();
        toUid = String(dirData.uid || '');
        toName = clampString(String(dirData.displayName || 'Player'), LIMITS.displayNameMax, 'Player');
      } catch {
        return { ok: false, message: 'Unable to look up recipient account number.' };
      }

      if (!toUid || toUid === fromUid) {
        return { ok: false, message: 'You cannot transfer funds to yourself.' };
      }

      const fromName = clampString(account.displayName, LIMITS.displayNameMax, 'Player');
      const cleanNote = clampString(noteInput, LIMITS.transferNoteMax, '');
      const transferId = makeSafeDocId('PAY');
      const outTxId = makeSafeDocId('TXOUT');
      const inTxId = makeSafeDocId('TXIN');

      try {
        let nextSenderBal = 0;
        await runTransaction(db, async (tx) => {
          const senderRef = doc(db, 'users', fromUid);
          const recipientRef = doc(db, 'users', toUid);
          const senderSnap = await tx.get(senderRef);
          if (!senderSnap.exists()) throw new Error('Sender account missing.');

          const senderCurBal = Number(senderSnap.data().balance ?? 0);
          if (senderCurBal < cleanAmount) {
            throw new Error(`Insufficient balance (Available ₹${senderCurBal.toFixed(2)}).`);
          }

          nextSenderBal = Number((senderCurBal - cleanAmount).toFixed(2));

          tx.set(doc(db, 'playerTransfers', transferId), {
            transferId,
            fromUid,
            fromName,
            fromAccountNumber: fromAcct,
            toUid,
            toName,
            toAccountNumber: toAcct,
            amount: cleanAmount,
            note: cleanNote,
            createdAt: serverTimestamp(),
          });

          tx.update(senderRef, {
            balance: nextSenderBal,
            lastTransferId: transferId,
            updatedAt: serverTimestamp(),
          });

          tx.update(recipientRef, {
            balance: increment(cleanAmount),
            lastTransferId: transferId,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'users', fromUid, 'transactions', outTxId), {
            txId: outTxId,
            uid: fromUid,
            type: 'transfer_out',
            amount: cleanAmount,
            method: 'Instant Account Transfer',
            destinationOrRef: clampString(
              cleanNote ? `${toName} · A/C ${toAcct} (${cleanNote})` : `${toName} · A/C ${toAcct}`,
              LIMITS.destOrRefMax,
              `A/C ${toAcct}`
            ),
            status: 'Completed',
            transferId,
            createdAt: serverTimestamp(),
          });

          tx.set(doc(db, 'users', toUid, 'transactions', inTxId), {
            txId: inTxId,
            uid: toUid,
            type: 'transfer_in',
            amount: cleanAmount,
            method: 'Instant Account Transfer',
            destinationOrRef: clampString(
              cleanNote ? `From ${fromName} · A/C ${fromAcct} (${cleanNote})` : `From ${fromName} · A/C ${fromAcct}`,
              LIMITS.destOrRefMax,
              `From A/C ${fromAcct}`
            ),
            status: 'Completed',
            transferId,
            createdAt: serverTimestamp(),
          });
        });

        balanceRef.current = nextSenderBal;
        lastSyncedBalanceRef.current = nextSenderBal;
        setAccount((prev) => (prev ? { ...prev, balance: nextSenderBal } : prev));
        return {
          ok: true,
          transferId,
          recipientName: toName,
          recipientAccountNumber: toAcct,
          amount: cleanAmount,
          message: `₹${cleanAmount.toFixed(2)} sent instantly to ${toName} (A/C ${toAcct}) — no UTR needed!`,
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Instant transfer failed. Please try again.';
        return { ok: false, message: msg };
      }
    },
    [account, flushPendingBalance]
  );

  const clearBetHistory = useCallback(async () => {
    const uid = uidRef.current;
    const current = history;
    setHistory([]);
    if (!uid || current.length === 0) return;

    const batch = writeBatch(db);
    for (const item of current.slice(0, 50)) {
      batch.delete(doc(db, 'users', uid, 'bets', item.id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}/bets`);
    }
  }, [history]);

  const signOutAccount = useCallback(async () => {
    await flushPendingBalance();
    accountReadyForSyncRef.current = false;
    await signOut(auth);
  }, [flushPendingBalance]);

  const dismissAwayNotices = useCallback(() => {
    setAwayNotices([]);
  }, []);

  const claimOldPlayerBonus = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const user = firebaseUser;
    const acc = account;
    if (!user || !acc) return { ok: false, message: 'Not signed in.' };
    if (acc.oldPlayerBonusClaimed) {
      return { ok: false, message: 'You have already claimed the ₹50 Old Player Rebet Bonus.' };
    }
    const totalWager = history.reduce((sum, h) => sum + h.wager, 0);
    if (totalWager < 500) {
      return { ok: false, message: `Requirement not met: Total wagers are ₹${totalWager.toFixed(2)}. Complete at least ₹500 in bets to unlock the ₹50 bonus.` };
    }

    const nextBal = Math.min(LIMITS.maxBalance, Number((acc.balance + 50).toFixed(2)));
    const txId = makeSafeDocId('BONUS50');
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      balance: nextBal,
      oldPlayerBonusClaimed: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'transactions', txId), {
      txId,
      uid: user.uid,
      type: 'welcome_bonus',
      amount: 50,
      method: 'Old Player Rebet Bonus',
      destinationOrRef: '₹50 Bonus (>= ₹500 Wagered)',
      status: 'Completed',
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setAccount({ ...acc, balance: nextBal, oldPlayerBonusClaimed: true });
      balanceRef.current = nextBal;
      lastSyncedBalanceRef.current = nextBal;
      return { ok: true, message: 'Successfully claimed ₹50 Old Player Rebet Bonus!' };
    } catch (error) {
      return { ok: false, message: 'Failed to claim bonus. Please try again.' };
    }
  }, [firebaseUser, account, history]);

  return {
    authReady,
    firebaseUser,
    isAdmin,
    account,
    needsAccountSetup,
    isLegacyPhoneUpgrade,
    loadingAccount,
    authError,
    transactions,
    depositRequests,
    withdrawRequests,
    p2pOrders,
    gatewaySettings,
    serverPaymentConfig,
    history,
    globalHistory,
    activePendingBets,
    awayNotices,
    dismissAwayNotices,
    refreshP2pOrders,
    signInWithGoogle,
    signInWithCredentials,
    registerWithCredentials,
    completeAccountSetup,
    savePendingBet,
    removePendingBets,
    placeBetSync,
    payoutSync,
    recordBet,
    depositFunds,
    createLiveGatewayOrder,
    verifyGatewayDeposit,
    adminApproveDepositRequest,
    adminRejectDepositRequest,
    adminRecordVerifiedUtr,
    withdrawFunds,
    submitP2pDeposit,
    confirmP2pReceipt,
    rejectP2pClaim,
    cancelP2pOrder,
    adminApproveWithdrawalRequest,
    adminRejectWithdrawalRequest,
    updateGatewayConfig,
    updateProfileSettings,
    lookupPlayerByAccountNumber,
    transferToAccountNumber,
    verifyWithdrawUpi,
    checkBankPayoutStatus,
    clearBetHistory,
    signOutAccount,
    claimOldPlayerBonus,
    forgotPassword,
  };
}
