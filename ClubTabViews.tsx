import { FormEvent, useEffect, useState } from 'react';
import { Check, Copy, Gift, LogOut, Save, Volume2, VolumeX } from 'lucide-react';
import { BetRecord, GameId, UserAccount, WalletTransaction } from '../types/casino';
import { AwaySettlementNotice } from '../utils/liveSettlement';
import { formatCurrency } from '../utils/rng';
import { WELCOME_BONUS_AMOUNT } from '../utils/validation';
import { WalletHistoryCard } from './WalletHistoryCard';

/* =========================================================
   ACTIVITY TAB (Welcome Bonus Status & Personal History)
   ========================================================= */
export function ActivityView({
  account,
  history,
  awayNotices,
  onOpenCashier,
  onPlayGame,
}: {
  account: UserAccount;
  history: BetRecord[];
  awayNotices: AwaySettlementNotice[];
  onOpenCashier: (mode: 'deposit' | 'withdraw' | 'transfer') => void;
  onPlayGame: (id: GameId) => void;
}) {
  const totalRounds = history.length;

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-white/85">NS CLUB Account Rewards</p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-0.5">
            Activity & Welcome Bonus
          </h1>
          <p className="text-xs text-white/90 mt-1">
            ₹{WELCOME_BONUS_AMOUNT}.00 Welcome Bonus credited to {account.displayName}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenCashier('deposit')}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-[#F23D3D] text-sm font-bold shadow whitespace-nowrap shrink-0 hover:bg-rose-50"
        >
          <Gift className="w-4 h-4" aria-hidden="true" />
          <span>Deposit to Game</span>
        </button>
      </div>

      {awayNotices.length > 0 && (
        <section className="club-card rounded-2xl p-5 space-y-2 border-emerald-200 bg-emerald-50/60">
          <h2 className="font-display text-sm font-extrabold text-emerald-900">
            Settled Automatically While You Were Away
          </h2>
          <div className="space-y-1.5">
            {awayNotices.map((n) => (
              <p
                key={n.id}
                className={`text-xs font-semibold ${
                  n.tone === 'win' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {n.game}: {n.text}
              </p>
            ))}
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="club-card rounded-2xl p-5 space-y-3">
          <p className="text-xs font-bold text-[#F95959]">Battle Royale FPS</p>
          <h2 className="font-display font-bold text-slate-900">Free Fire: Bermuda Drop</h2>
          <p className="text-xs text-slate-500">Eliminate squads inside the shrinking zone for up to 20x payout.</p>
          <button
            type="button"
            onClick={() => onPlayGame('action_freefire')}
            className="text-xs font-bold text-[#F95959] hover:underline"
          >
            Drop into Bermuda →
          </button>
        </div>

        <div className="club-card rounded-2xl p-5 space-y-3">
          <p className="text-xs font-bold text-[#F95959]">Crash Flight</p>
          <h2 className="font-display font-bold text-slate-900">Fly Aviator</h2>
          <p className="text-xs text-slate-500">Set auto-cashout or ride the sky curve past 10x.</p>
          <button
            type="button"
            onClick={() => onPlayGame('aviator')}
            className="text-xs font-bold text-[#F95959] hover:underline"
          >
            Launch Aviator →
          </button>
        </div>

        <div className="club-card rounded-2xl p-5 space-y-3">
          <p className="text-xs font-bold text-[#F95959]">Session Progress</p>
          <h2 className="font-display font-bold text-slate-900 font-mono tabular-nums">
            {totalRounds} Rounds Played
          </h2>
          <p className="text-xs text-slate-500">Fair odds balance every round automatically across your session.</p>
          <button
            type="button"
            onClick={() => onPlayGame('puzzle_candycrush')}
            className="text-xs font-bold text-[#F95959] hover:underline"
          >
            Play Candy Crush →
          </button>
        </div>
      </section>

      <section className="club-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-display text-lg font-bold text-slate-900">Your Betting Activity</h2>
        </div>
        {history.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400">
            No wagers placed yet. Launch any game from the Lobby to track your activity.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.slice(0, 20).map((item) => (
              <div key={item.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{item.game}</p>
                  <p className="text-slate-500 truncate">{item.summary}</p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <p className={item.net >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-semibold'}>
                    {item.net >= 0 ? `+${formatCurrency(item.net)}` : formatCurrency(item.net)}
                  </p>
                  <p className="text-slate-400">Stake {formatCurrency(item.wager)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* =========================================================
   PROMOTION TAB (Invite Friends & Referral Milestones)
   ========================================================= */
export function PromotionView({
  uid,
  account,
  history,
  onClaimBonus,
  onOpenCashier,
}: {
  uid: string;
  account: UserAccount;
  history: BetRecord[];
  onClaimBonus: () => Promise<{ ok: boolean; message: string }>;
  onOpenCashier: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const referralCode = `NS-${uid.slice(0, 8).toUpperCase()}`;

  const totalWager = history.reduce((sum, h) => sum + h.wager, 0);

  const copyCode = () => {
    navigator.clipboard?.writeText(referralCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleClaim = async () => {
    setClaiming(true);
    setClaimMsg(null);
    const res = await onClaimBonus();
    setClaiming(false);
    setClaimMsg({ text: res.message, tone: res.ok ? 'ok' : 'err' });
  };

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <section className="rounded-2xl bg-gradient-to-br from-[#2B090C] via-[#6D0D13] to-[#B91C1C] text-white p-7 shadow-lg space-y-4">
        <p className="text-xs font-bold text-amber-300">Agency & Invite Program</p>
        <h1 className="font-display text-3xl font-extrabold">
          Invite Friends to NS CLUB
        </h1>
        <p className="text-sm text-white/85 max-w-xl">
          Every verified friend who creates an account receives a ₹{WELCOME_BONUS_AMOUNT} welcome bonus automatically.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <div className="px-4 py-2.5 rounded-xl bg-black/35 border border-white/20 font-mono text-sm font-bold">
            {referralCode}
          </div>
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold hover:bg-amber-300 transition-colors"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied Code' : 'Copy Invite Code'}</span>
          </button>
        </div>
      </section>

      <section className="club-card rounded-2xl p-6 space-y-4 border-amber-200 bg-amber-50/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-extrabold">
              Old Player Perk
            </span>
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              ₹50 Old Player Rebet Bonus
            </h2>
            <p className="text-xs text-slate-600 max-w-lg">
              Requirement: Complete at least <span className="font-bold text-slate-900">₹500</span> in total wagers across club games. Your current total wagers: <span className="font-mono font-bold text-amber-700">{formatCurrency(totalWager)}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={claiming || Boolean(account.oldPlayerBonusClaimed)}
            onClick={() => void handleClaim()}
            className="px-6 py-3 rounded-xl bg-amber-600 text-white text-xs font-extrabold shadow hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {account.oldPlayerBonusClaimed
              ? 'Bonus Claimed ✓'
              : claiming
                ? 'Claiming...'
                : totalWager >= 500
                  ? 'Claim ₹50 Bonus'
                  : `Need ₹${Math.max(0, 500 - totalWager).toFixed(2)} More Bets`}
          </button>
        </div>
        {claimMsg && (
          <p className={`text-xs font-bold rounded-lg px-3 py-2 ${claimMsg.tone === 'ok' ? 'text-emerald-800 bg-emerald-100' : 'text-rose-800 bg-rose-100'}`}>
            {claimMsg.text}
          </p>
        )}
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { tier: 'New Member', target: 'Unique Mobile / Email', reward: `₹${WELCOME_BONUS_AMOUNT} Welcome Bonus` },
          { tier: 'Personal Payouts', target: 'Save Own UPI / Bank', reward: 'Withdraw to Own Account' },
          { tier: 'Always Settled', target: 'Active Timed Bets', reward: 'Results Even When Closed' },
        ].map((m) => (
          <div key={m.tier} className="club-card rounded-2xl p-5 space-y-2">
            <p className="text-xs font-bold text-[#F95959]">{m.tier}</p>
            <h2 className="font-display text-lg font-bold text-slate-900">{m.reward}</h2>
            <p className="text-xs text-slate-500">Requirement: {m.target}</p>
          </div>
        ))}
      </section>

      <div className="club-card rounded-2xl p-5 flex items-center justify-between gap-4">
        <div>
          <p className="font-display font-bold text-slate-900">Manage Deposits & Withdrawals</p>
          <p className="text-xs text-slate-500">Deposit to the game or withdraw to your personal account in Wallet.</p>
        </div>
        <button
          type="button"
          onClick={onOpenCashier}
          className="px-5 py-2.5 rounded-xl bg-[#F95959] text-white text-xs font-bold whitespace-nowrap shrink-0"
        >
          Open Wallet
        </button>
      </div>
    </div>
  );
}

/* =========================================================
   ACCOUNT TAB (Server Profile, Personal UPI/Bank, Stats & Sign Out)
   ========================================================= */
export function AccountView({
  account,
  transactions,
  history,
  soundMuted,
  onToggleSound,
  onOpenCashier,
  onUpdateProfile,
  onSignOut,
}: {
  account: UserAccount;
  transactions: WalletTransaction[];
  history: BetRecord[];
  soundMuted: boolean;
  onToggleSound: () => void;
  onOpenCashier: (mode: 'deposit' | 'withdraw' | 'transfer' | 'records') => void;
  onUpdateProfile: (
    displayName: string,
    upiId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
}) {
  const [nameInput, setNameInput] = useState(account.displayName);
  const [upiInput, setUpiInput] = useState(account.upiId);
  const [saving, setSaving] = useState(false);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  useEffect(() => {
    setNameInput(account.displayName);
    setUpiInput(account.upiId);
  }, [account.displayName, account.upiId]);

  const totalWagered = history.reduce((s, r) => s + r.wager, 0);
  const netProfit = history.reduce((s, r) => s + r.net, 0);
  const vipLevel = Math.min(10, 1 + Math.floor(totalWagered / 2500));

  const copyAccountNumber = () => {
    if (!account.accountNumber) return;
    navigator.clipboard?.writeText(account.accountNumber).catch(() => {});
    setCopiedAcct(true);
    window.setTimeout(() => setCopiedAcct(false), 1800);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await onUpdateProfile(nameInput, upiInput);
      if (res.ok) {
        setSaveMsg({ text: 'Personal account & UPI payout details saved.', tone: 'ok' });
      } else {
        setSaveMsg({ text: res.error || 'Unable to save profile.', tone: 'err' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <section className="rounded-2xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs text-white/85">
            {account.displayName} · Mobile {account.phone}
            {account.email ? ` · ${account.email}` : ''}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
            VIP Level {vipLevel}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/95 font-mono">
            <span>A/C No: <strong>{account.accountNumber || 'Generating...'}</strong></span>
            {account.accountNumber && (
              <button
                type="button"
                onClick={copyAccountNumber}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[11px] font-bold"
              >
                {copiedAcct ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedAcct ? 'Copied' : 'Copy A/C'}</span>
              </button>
            )}
            <span>· Volume: {formatCurrency(totalWagered)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCashier('transfer')}
            className="px-3.5 py-2.5 rounded-xl bg-emerald-400 text-slate-950 text-xs font-extrabold hover:bg-emerald-300"
          >
            Pay Player
          </button>
          <button
            type="button"
            onClick={() => onOpenCashier('records')}
            className="px-3.5 py-2.5 rounded-xl bg-white/15 text-white text-xs font-extrabold hover:bg-white/25"
          >
            History
          </button>
          <button
            type="button"
            onClick={() => onOpenCashier('withdraw')}
            className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold"
          >
            Withdraw
          </button>
          <button
            type="button"
            onClick={() => onOpenCashier('deposit')}
            className="px-4 py-2.5 rounded-xl bg-white text-slate-900 text-xs font-extrabold"
          >
            Deposit
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="club-card rounded-2xl p-5">
          <p className="text-xs text-slate-500">Wallet Balance</p>
          <p className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
            {formatCurrency(account.balance)}
          </p>
        </div>
        <div className="club-card rounded-2xl p-5">
          <p className="text-xs text-slate-500">Total Wagered</p>
          <p className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
            {formatCurrency(totalWagered)}
          </p>
        </div>
        <div className="club-card rounded-2xl p-5">
          <p className="text-xs text-slate-500">Session Net P&L</p>
          <p
            className={`font-mono text-2xl font-extrabold tabular-nums mt-1 ${
              netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {netProfit >= 0 ? `+${formatCurrency(netProfit)}` : formatCurrency(netProfit)}
          </p>
        </div>
      </section>

      {/* Personal UPI & Profile Form */}
      <form onSubmit={handleSaveProfile} className="club-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Personal Account & UPI Withdrawal Settings
          </h2>
          <p className="text-xs text-slate-500">
            Mobile {account.phone} is uniquely locked to this account. Save your personal UPI ID for instant UPI/QR withdrawals.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="acct-name" className="block text-xs font-semibold text-slate-600 mb-1">
              Player Name
            </label>
            <input
              id="acct-name"
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#F95959]"
            />
          </div>
          <div>
            <label htmlFor="acct-upi" className="block text-xs font-semibold text-slate-600 mb-1">
              Personal UPI ID
            </label>
            <input
              id="acct-upi"
              type="text"
              maxLength={80}
              value={upiInput}
              onChange={(e) => setUpiInput(e.target.value)}
              placeholder="yourname@okaxis / number@ybl"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-sm text-slate-900 focus:outline-none focus:border-[#F95959]"
            />
          </div>
        </div>

        {saveMsg && (
          <p
            className={`text-xs font-semibold px-3.5 py-2 rounded-xl border ${
              saveMsg.tone === 'ok'
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                : 'text-rose-800 bg-rose-50 border-rose-200'
            }`}
          >
            {saveMsg.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F95959] text-white text-xs font-bold hover:brightness-105 disabled:opacity-60"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Personal Details'}</span>
        </button>
      </form>

      {/* Deposit & Withdraw History */}
      <WalletHistoryCard transactions={transactions} />

      <section className="club-card rounded-2xl divide-y divide-slate-100">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-sm text-slate-900">Table Sound Effects</p>
            <p className="text-xs text-slate-500">Synthesized chips, wheel ticks, and win chimes</p>
          </div>
          <button
            type="button"
            onClick={onToggleSound}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold hover:bg-slate-200"
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span>{soundMuted ? 'Muted' : 'Enabled'}</span>
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-sm text-slate-900">Sign Out</p>
            <p className="text-xs text-slate-500">Your balance, pending bets, and personal account stay saved on the server</p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-50 text-[#F95959] border border-rose-200 text-xs font-bold hover:bg-[#F95959] hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>
    </div>
  );
}
