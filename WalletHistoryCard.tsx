import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Gift, History } from 'lucide-react';
import { WalletTransaction } from '../types/casino';
import { formatCurrency } from '../utils/rng';

type TxFilter = 'all' | 'deposit' | 'withdraw' | 'transfers' | 'welcome_bonus';

interface WalletHistoryCardProps {
  transactions: WalletTransaction[];
  compact?: boolean;
}

export function WalletHistoryCard({ transactions, compact = false }: WalletHistoryCardProps) {
  const [filter, setFilter] = useState<TxFilter>('all');

  const uniqueTransactions = useMemo(() => {
    const seen = new Set<string>();
    const list: WalletTransaction[] = [];
    for (const tx of transactions) {
      if (!tx.id || seen.has(tx.id)) continue;
      seen.add(tx.id);
      list.push(tx);
    }
    return list;
  }, [transactions]);

  const totals = useMemo(() => {
    let deposited = 0;
    let withdrawn = 0;
    let depositCount = 0;
    let withdrawCount = 0;
    let transferCount = 0;
    for (const tx of uniqueTransactions) {
      if (tx.type === 'deposit') {
        depositCount += 1;
        if (tx.status === 'Completed' || tx.status === 'Recorded') {
          deposited += tx.amount;
        }
      } else if (tx.type === 'withdraw') {
        withdrawCount += 1;
        if (tx.status !== 'Rejected') {
          withdrawn += tx.amount;
        }
      } else if (tx.type === 'transfer_in') {
        transferCount += 1;
        deposited += tx.amount;
      } else if (tx.type === 'transfer_out') {
        transferCount += 1;
        withdrawn += tx.amount;
      }
    }
    return { deposited, withdrawn, depositCount, withdrawCount, transferCount };
  }, [uniqueTransactions]);

  const filtered = useMemo(() => {
    if (filter === 'all') return uniqueTransactions;
    if (filter === 'transfers') {
      return uniqueTransactions.filter((tx) => tx.type === 'transfer_in' || tx.type === 'transfer_out');
    }
    return uniqueTransactions.filter((tx) => tx.type === filter);
  }, [uniqueTransactions, filter]);

  const tabs: { id: TxFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: uniqueTransactions.length },
    { id: 'deposit', label: 'Deposits', count: totals.depositCount },
    { id: 'withdraw', label: 'Withdraws', count: totals.withdrawCount },
    { id: 'transfers', label: 'Transfers', count: totals.transferCount },
    {
      id: 'welcome_bonus',
      label: 'Bonus',
      count: uniqueTransactions.filter((t) => t.type === 'welcome_bonus').length,
    },
  ];

  return (
    <div className={compact ? 'space-y-3' : 'club-card rounded-2xl p-5 space-y-4'}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#F95959]" aria-hidden="true" />
          <h3 className={compact ? 'text-xs font-bold text-slate-800' : 'font-display text-base font-bold text-slate-900'}>
            Wallet & Transfer History
          </h3>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-emerald-700 font-bold">
            In: +{formatCurrency(totals.deposited)}
          </span>
          <span className="text-amber-700 font-bold">
            Out: -{formatCurrency(totals.withdrawn)}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-xl">
        {tabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-bold transition-colors truncate ${
                active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-400 py-6 text-center border border-slate-100 rounded-xl">
          {filter === 'deposit'
            ? 'No deposits recorded yet.'
            : filter === 'withdraw'
              ? 'No withdrawals recorded yet.'
              : filter === 'transfers'
                ? 'No instant account-number player transfers yet.'
                : filter === 'welcome_bonus'
                  ? 'No bonus transactions found.'
                  : 'No wallet transactions yet.'}
        </p>
      ) : (
        <div
          className={`border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-y-auto ${
            compact ? 'max-h-56' : 'max-h-96'
          }`}
        >
          {filtered.map((tx) => {
            const isWithdraw = tx.type === 'withdraw';
            const isTransferOut = tx.type === 'transfer_out';
            const isTransferIn = tx.type === 'transfer_in';
            const isOutflow = isWithdraw || isTransferOut;
            const isBonus = tx.type === 'welcome_bonus';
            const isPending = tx.status === 'Pending';
            const isRejected = tx.status === 'Rejected';
            const dateStr = new Date(tx.timestamp).toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
            });
            const timeStr = new Date(tx.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            const titleLabel = isBonus
              ? 'Welcome Bonus'
              : isWithdraw
                ? 'Withdrawal'
                : isTransferOut
                  ? 'Sent to Player'
                  : isTransferIn
                    ? 'Received from Player'
                    : 'Deposit';

            return (
              <div key={tx.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isOutflow
                        ? 'bg-amber-50 text-amber-600'
                        : isBonus
                          ? 'bg-rose-50 text-[#F95959]'
                          : isRejected
                            ? 'bg-rose-50 text-rose-600'
                            : isPending
                              ? 'bg-amber-50 text-amber-600'
                              : 'bg-emerald-50 text-emerald-600'
                    }`}
                  >
                    {isOutflow ? (
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    ) : isBonus ? (
                      <Gift className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">
                      {titleLabel} · {tx.method}
                    </p>
                    <p className="text-slate-500 font-mono truncate text-[11px]">
                      {tx.type === 'deposit' ? `UTR: ${tx.destinationOrRef}` : tx.destinationOrRef}
                    </p>
                    {tx.utr && (
                      <p className="text-emerald-700 font-mono text-[10px] font-bold">
                        Bank UTR: {tx.utr}
                      </p>
                    )}
                    <p className="text-[10px] text-slate-400 font-mono">
                      {dateStr}, {timeStr}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`font-mono font-bold tabular-nums ${
                      isRejected
                        ? 'text-slate-400 line-through'
                        : isPending && !isOutflow
                          ? 'text-amber-600'
                          : isOutflow
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                    }`}
                  >
                    {isOutflow ? '-' : isRejected || (isPending && !isOutflow) ? '' : '+'}
                    {formatCurrency(tx.amount)}
                  </p>
                  <p
                    className={`text-[11px] font-semibold ${
                      isRejected
                        ? 'text-rose-600'
                        : isPending
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                    }`}
                  >
                    {isPending && tx.type === 'deposit'
                      ? 'Pending UTR'
                      : isRejected
                        ? 'Rejected'
                        : tx.status}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
