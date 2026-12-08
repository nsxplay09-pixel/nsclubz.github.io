import { type ReactNode, type RefObject, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Crown,
  Dices,
  Fish,
  Gamepad2,
  Home,
  Mail,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Spade,
  Star,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import {
  ALL_CLUB_GAMES,
  BetRecord,
  BottomTab,
  GameId,
  GameProvider,
  GlobalBetRecord,
  HERO_INVITE_BANNER_URL,
  LobbyCategory,
  LobbyGameTile,
} from '../types/casino';
import { AwaySettlementNotice } from '../utils/liveSettlement';
import { formatCurrency } from '../utils/rng';
import { maskPlayerName, WELCOME_BONUS_AMOUNT } from '../utils/validation';
import { buildMaskedClubWinners, TicketIconBadge } from './GameHistoryStrip';

interface ClubLobbyProps {
  balance: number;
  history: BetRecord[];
  globalHistory?: GlobalBetRecord[];
  awayNotices?: AwaySettlementNotice[];
  onDismissAwayNotices?: () => void;
  onPlayGame: (id: GameId) => void;
  onOpenCashier: (mode: 'deposit' | 'withdraw' | 'transfer' | 'records') => void;
  onSelectTab: (tab: BottomTab) => void;
}

type HubSectionTab = 'lobby' | 'mini' | 'slots' | 'card' | 'fishing' | 'sports' | 'action';
type ProviderFilter = 'ALL' | GameProvider;

const PROVIDER_FILTERS: ProviderFilter[] = ['ALL', 'JILI', 'CQ9', 'JDB', 'PG', 'TB GAME', 'NS CLUB'];

const HUB_CATEGORY_TABS: {
  id: HubSectionTab;
  label: string;
  mappedCategories: LobbyCategory[];
}[] = [
  { id: 'lobby', label: 'Lobby', mappedCategories: ['all'] },
  { id: 'mini', label: 'Mini game', mappedCategories: ['mini', 'crash', 'bonus'] },
  { id: 'slots', label: 'Slots', mappedCategories: ['slots', 'puzzle'] },
  { id: 'card', label: 'Card', mappedCategories: ['classic', 'strategy'] },
  { id: 'fishing', label: 'Fishing', mappedCategories: ['fishing'] },
  { id: 'sports', label: 'Sports', mappedCategories: ['sports'] },
  { id: 'action', label: 'Action', mappedCategories: ['fps', 'action', 'runner'] },
];

function renderHubTabIcon(id: HubSectionTab, active: boolean) {
  const cls = `w-4 h-4 shrink-0 ${active ? 'text-[#F95959]' : 'text-slate-500'}`;
  switch (id) {
    case 'lobby':
      return <Home className={cls} aria-hidden="true" />;
    case 'mini':
      return <Gamepad2 className={cls} aria-hidden="true" />;
    case 'slots':
      return <Dices className={cls} aria-hidden="true" />;
    case 'card':
      return <Spade className={cls} aria-hidden="true" />;
    case 'fishing':
      return <Fish className={cls} aria-hidden="true" />;
    case 'sports':
      return <Trophy className={cls} aria-hidden="true" />;
    case 'action':
      return <Sparkles className={cls} aria-hidden="true" />;
  }
}

function PortraitGameCard({
  tile,
  badgeText,
  stakeHint,
  onClick,
}: {
  tile: LobbyGameTile;
  badgeText?: string;
  stakeHint?: string;
  onClick: (id: GameId) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showPhoto = Boolean(tile.photoUrl) && !imgFailed;

  return (
    <div className="shrink-0 w-[132px] sm:w-[164px] lg:w-auto flex flex-col">
      <button
        type="button"
        onClick={() => onClick(tile.id)}
        className={`group relative rounded-2xl overflow-hidden text-left text-white shadow-sm hover:shadow-xl transition-all duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F95959] aspect-[3/4] w-full ${tile.gradient}`}
      >
        {showPhoto ? (
          <img
            src={tile.photoUrl}
            alt={tile.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center pb-6 text-6xl opacity-75 select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)] group-hover:scale-110 transition-transform duration-300"
          >
            {tile.symbol}
          </div>
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/10"
        />

        {badgeText && (
          <span className="absolute top-0 left-0 z-10 px-2 py-0.5 rounded-br-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white font-mono text-[10px] font-extrabold shadow-sm">
            {badgeText}
          </span>
        )}

        {tile.provider && (
          <span className="absolute top-0 right-0 z-10 px-2 py-0.5 rounded-bl-xl bg-black/55 backdrop-blur-xs text-[9px] font-extrabold tracking-wider text-amber-300 uppercase">
            {tile.provider}
          </span>
        )}

        <div className="relative z-10 h-full p-2.5 sm:p-3 flex flex-col justify-end">
          <p className="font-display text-sm sm:text-[15px] font-extrabold leading-tight uppercase tracking-tight drop-shadow-sm line-clamp-2">
            {tile.title}
          </p>
          <div className="mt-1 pt-1 border-t border-white/15 flex items-center justify-between gap-1 text-[10px] font-mono">
            <span className="font-bold text-amber-300 truncate">{tile.maxWinLabel}</span>
            {tile.rtp && (
              <span className="text-emerald-300 font-bold shrink-0">RTP {tile.rtp}</span>
            )}
          </div>
        </div>
      </button>

      {stakeHint && (
        <div className="px-1 pt-1.5">
          <p className="text-xs font-semibold text-slate-800 truncate">{tile.title}</p>
          <p className="text-[11px] font-mono font-bold text-[#F95959] tabular-nums">{stakeHint}</p>
        </div>
      )}
    </div>
  );
}

function CarouselHeader({
  icon,
  title,
  onDetail,
  scrollRef,
}: {
  icon: ReactNode;
  title: string;
  onDetail?: () => void;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const scrollByAmount = (dir: -1 | 1) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
        {icon}
        <span>{title}</span>
      </h2>

      <div className="flex items-center gap-1.5">
        {onDetail && (
          <button
            type="button"
            onClick={onDetail}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:border-[#F95959] hover:text-[#F95959] transition-colors"
          >
            Detail
          </button>
        )}
        <button
          type="button"
          onClick={() => scrollByAmount(-1)}
          aria-label={`Scroll ${title} left`}
          className="min-h-[36px] min-w-[36px] rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => scrollByAmount(1)}
          aria-label={`Scroll ${title} right`}
          className="min-h-[36px] min-w-[36px] rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function ClubLobby({
  balance,
  history,
  globalHistory = [],
  awayNotices = [],
  onDismissAwayNotices,
  onPlayGame,
  onOpenCashier,
  onSelectTab,
}: ClubLobbyProps) {
  const [hubTab, setHubTab] = useState<HubSectionTab>('lobby');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllGames, setShowAllGames] = useState(false);
  const [refreshSpin, setRefreshSpin] = useState(false);

  const recommendedRef = useRef<HTMLDivElement | null>(null);
  const miniGameRef = useRef<HTMLDivElement | null>(null);
  const slotsRef = useRef<HTMLDivElement | null>(null);
  const rummyRef = useRef<HTMLDivElement | null>(null);
  const fishingRef = useRef<HTMLDivElement | null>(null);
  const fullCatalogRef = useRef<HTMLDivElement | null>(null);

  const findTile = (id: GameId) =>
    ALL_CLUB_GAMES.find((g) => g.id === id) || ALL_CLUB_GAMES[0];

  const recommendedTiles = useMemo(
    () => [
      findTile('chicken_road_2'),
      findTile('money_coming'),
      findTile('fortune_gems_2'),
      findTile('super_ace'),
      findTile('plinko_3000'),
      findTile('jackpot_fishing'),
    ],
    []
  );

  const miniGameTiles = useMemo(
    () => [
      findTile('frog_road'),
      findTile('plinko'),
      findTile('tower'),
      findTile('fruit_towers'),
      findTile('classic_mines'),
      findTile('hilo'),
    ],
    []
  );

  const slotHighlightTiles = useMemo(
    () => [
      findTile('money_coming'),
      findTile('fortune_gems_2'),
      findTile('super_ace'),
      findTile('bonus_wheel'),
      findTile('bonus_chest'),
      findTile('puzzle_candycrush'),
    ],
    []
  );

  const rummyCardTiles = useMemo(
    () => [
      findTile('andar_bahar'),
      findTile('dragon_tiger'),
      findTile('cricket_boom'),
      findTile('goal_penalty'),
      findTile('classic_blackjack'),
      findTile('classic_roulette'),
    ],
    []
  );

  const filteredCatalogGames = useMemo(() => {
    const activeConfig = HUB_CATEGORY_TABS.find((t) => t.id === hubTab);
    const q = searchQuery.trim().toLowerCase();

    return ALL_CLUB_GAMES.filter((g) => {
      const catMatch =
        !activeConfig ||
        activeConfig.mappedCategories.includes('all') ||
        activeConfig.mappedCategories.includes(g.category);
      const provMatch = providerFilter === 'ALL' || g.provider === providerFilter;
      const queryMatch =
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.categoryLabel.toLowerCase().includes(q) ||
        (g.provider && g.provider.toLowerCase().includes(q));
      return catMatch && provMatch && queryMatch;
    });
  }, [hubTab, providerFilter, searchQuery]);

  const visibleCatalogGames =
    showAllGames || searchQuery.trim().length > 0 || providerFilter !== 'ALL' || hubTab !== 'lobby'
      ? filteredCatalogGames
      : filteredCatalogGames.slice(0, 18);

  const displayFeedRows = useMemo(() => {
    const sharedFeed: (BetRecord & { playerName?: string })[] =
      globalHistory.length > 0 ? globalHistory : history;

    const liveWins = sharedFeed
      .filter((r) => r.payout > 0)
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        game: r.game,
        maskedUser: maskPlayerName(r.playerName || 'Member'),
        payout: r.payout,
      }));

    if (liveWins.length >= 10) return liveWins;

    const fallback = buildMaskedClubWinners(
      ['WinGo 30 sec', 'Aviator', 'Jackpot Fishing 2', 'Chicken Road 2', 'Money Coming', 'WinGo 1 min'],
      10 - liveWins.length
    );
    return [...liveWins, ...fallback];
  }, [globalHistory, history]);

  const handleWalletRefresh = () => {
    setRefreshSpin(true);
    window.setTimeout(() => setRefreshSpin(false), 650);
    onOpenCashier('records');
  };

  const jumpToCatalog = (tab: HubSectionTab) => {
    setHubTab(tab);
    setShowAllGames(true);
    fullCatalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-[1200px] mx-auto px-3.5 sm:px-6 py-3.5 sm:py-5 space-y-5">
      {awayNotices.length > 0 && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-start justify-between gap-3">
          <div className="space-y-1 text-xs">
            <p className="font-extrabold text-emerald-900">
              Your open bets settled while you were away:
            </p>
            {awayNotices.map((n) => (
              <p
                key={n.id}
                className={
                  n.tone === 'win'
                    ? 'text-emerald-800 font-semibold'
                    : 'text-rose-700 font-semibold'
                }
              >
                {n.game} · {n.text}
              </p>
            ))}
          </div>
          {onDismissAwayNotices && (
            <button
              type="button"
              onClick={onDismissAwayNotices}
              aria-label="Dismiss settled notices"
              className="p-1 text-emerald-700 hover:text-emerald-950"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Announcement Bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 px-3 py-2 flex items-center gap-2.5 shadow-xs">
        <Volume2 className="w-4 h-4 text-[#F95959] shrink-0" aria-hidden="true" />
        <div className="flex-1 overflow-hidden text-xs text-slate-600">
          <div className="animate-marquee gap-12">
            <span>
              Welcome to NS CLUB — {ALL_CLUB_GAMES.length} Live Games · Win Go 30s / 1m / 5m, VIP Bingo 75, Jewel Mines, Aviator, K3, 5D & ₹{WELCOME_BONUS_AMOUNT} Welcome Bonus!
            </span>
            <span>
              Instant Player-to-Player Transfers · Personal UPI Withdrawals · Privacy-Protected Live Winner Feed.
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelectTab('activity')}
          aria-label="Open Activity Notices"
          className="relative p-1.5 text-slate-500 hover:text-[#F95959] transition-colors shrink-0"
        >
          <Mail className="w-4 h-4" />
        </button>
      </div>

      {/* Hero Invite Banner + Wallet Bar + Dual Promo Banners */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* Invite Friends Earn Cash Rewards Hero */}
        <button
          type="button"
          onClick={() => onSelectTab('promotion')}
          className="lg:col-span-7 relative rounded-2xl overflow-hidden text-left text-white shadow-md hover:brightness-105 active:scale-[0.995] transition-all min-h-[168px] sm:min-h-[196px] bg-gradient-to-br from-[#450A0A] via-[#991B1B] to-[#1E0808]"
        >
          <img
            src={HERO_INVITE_BANNER_URL}
            alt="Invite friends and earn cash rewards"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#2D0406]/95 via-[#450A0A]/65 to-transparent"
          />
          <div className="relative z-10 h-full p-5 sm:p-6 flex flex-col justify-between max-w-[270px] sm:max-w-sm">
            <div>
              <p className="text-[11px] font-extrabold tracking-widest uppercase text-cyan-300">
                NS CLUB ARENA
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-black leading-[1.02] tracking-tight text-white drop-shadow mt-1">
                INVITE FRIENDS
                <span className="block text-amber-300">EARN CASH REWARDS</span>
              </h1>
            </div>
            <div className="pt-3">
              <span className="inline-block px-3 py-1 rounded-lg bg-black/55 border border-amber-400/40 text-[11px] font-bold text-amber-100">
                Reach milestones · ₹{WELCOME_BONUS_AMOUNT} Welcome Bonus
              </span>
            </div>
          </div>
        </button>

        {/* Wallet Balance Row + Dual Promo Cards */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-3">
          {/* Wallet Row */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 flex-1">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-amber-950 font-black text-[10px] inline-flex items-center justify-center"
                >
                  ₹
                </span>
                <span>Wallet balance</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-mono text-2xl font-extrabold tabular-nums text-slate-900">
                  {formatCurrency(balance)}
                </span>
                <button
                  type="button"
                  onClick={handleWalletRefresh}
                  aria-label="Sync wallet & view history"
                  className="p-1.5 rounded-full text-slate-400 hover:text-[#F95959] hover:bg-slate-100 transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshSpin ? 'animate-spin text-[#F95959]' : ''}`} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenCashier('withdraw')}
                className="min-h-[42px] px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#FFAD4D] to-[#FF8124] text-white text-xs font-extrabold shadow-xs hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Withdraw</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCashier('deposit')}
                className="min-h-[42px] px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#FF6D63] to-[#F23D3D] text-white text-xs font-extrabold shadow-xs hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Deposit</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCashier('transfer')}
                aria-label="Pay another player"
                className="min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl bg-gradient-to-b from-[#6366F1] to-[#4F46E5] text-white text-xs font-extrabold shadow-xs hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pay</span>
              </button>
            </div>
          </div>

          {/* Dual Promo Banners: Wheel of Fortune & VIP Privileges */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onPlayGame('bonus_wheel')}
              className="min-h-[68px] rounded-2xl p-3 bg-gradient-to-r from-[#FF8C69] via-[#FF6E61] to-[#F95959] text-white text-left shadow-sm hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-2.5 overflow-hidden relative"
            >
              <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0 drop-shadow" aria-hidden="true">
                <circle cx="24" cy="24" r="21" fill="#FDE047" stroke="#FFFBEB" strokeWidth="2.5" />
                <path d="M24 24 L24 3 A21 21 0 0 1 42 13 Z" fill="#EF4444" />
                <path d="M24 24 L42 13 A21 21 0 0 1 42 35 Z" fill="#F97316" />
                <path d="M24 24 L42 35 A21 21 0 0 1 24 45 Z" fill="#EC4899" />
                <path d="M24 24 L24 45 A21 21 0 0 1 6 35 Z" fill="#8B5CF6" />
                <path d="M24 24 L6 35 A21 21 0 0 1 6 13 Z" fill="#10B981" />
                <circle cx="24" cy="24" r="6" fill="#FFFFFF" />
              </svg>
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold leading-tight">Wheel</p>
                <p className="font-display text-xs font-bold leading-tight text-white/95">of fortune</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('promotion')}
              className="min-h-[68px] rounded-2xl p-3 bg-gradient-to-r from-[#C084FC] via-[#A855F7] to-[#7E22CE] text-white text-left shadow-sm hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-2.5 overflow-hidden relative"
            >
              <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Crown className="w-7 h-7 text-amber-300 fill-amber-300 drop-shadow" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold leading-tight">VIP</p>
                <p className="font-display text-xs font-bold leading-tight text-white/95">privileges</p>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter Strip matching Screenshot Tabs */}
      <div
        role="tablist"
        aria-label="Lobby categories"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {HUB_CATEGORY_TABS.map((tab) => {
          const active = hubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setHubTab(tab.id)}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all ${
                active
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              {renderHubTabIcon(tab.id, active)}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Recommended Games */}
      <section className="space-y-2.5">
        <CarouselHeader
          icon={<Star className="w-5 h-5 text-amber-400 fill-amber-400" aria-hidden="true" />}
          title="Recommended Games"
          scrollRef={recommendedRef}
        />
        <div
          ref={recommendedRef}
          className="flex lg:grid lg:grid-cols-6 gap-2.5 sm:gap-3 overflow-x-auto pb-1"
        >
          {recommendedTiles.map((tile) => (
            <PortraitGameCard key={`rec-${tile.key}`} tile={tile} onClick={onPlayGame} />
          ))}
        </div>
      </section>

      {/* Lottery Section: 2x2 Vivid Gradient Cards (WinGo, K3, 5D, Moto Racing) */}
      <section className="space-y-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <span
              aria-hidden="true"
              className="w-6 h-6 rounded-full bg-gradient-to-br from-[#FF6358] to-[#D92D2D] text-white text-xs font-black inline-flex items-center justify-center shadow-xs"
            >
              8
            </span>
            <span>Lottery</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            The games are independently developed by our team, fun, fair, and safe
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              id: 'wingo_30s' as GameId,
              title: 'WIN GO',
              sub: '30s / 1m / 5m',
              img: '/src/assets/images/lottery_wingo_card_1796735422903.jpg',
              bg: 'from-[#60A5FA] via-[#38BDF8] to-[#818CF8]',
            },
            {
              id: 'k3' as GameId,
              title: 'K3',
              sub: 'Triple Dice',
              img: '/src/assets/images/lottery_k3_card_1796735423399.jpg',
              bg: 'from-[#FB923C] via-[#FB7185] to-[#F43F5E]',
            },
            {
              id: 'fived' as GameId,
              title: '5D',
              sub: '5-Reel Lotre',
              img: '/src/assets/images/lottery_fived_card_1796735423536.jpg',
              bg: 'from-[#34D399] via-[#10B981] to-[#059669]',
            },
            {
              id: 'moto' as GameId,
              title: 'MOTO RACING',
              sub: '10-Bike Race',
              img: '/src/assets/images/lottery_moto_card_1796735423841.jpg',
              bg: 'from-[#FB923C] via-[#F97316] to-[#FB7185]',
            },
          ].map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onPlayGame(card.id)}
              className={`group relative rounded-2xl overflow-hidden text-white shadow-sm hover:shadow-lg active:scale-[0.98] transition-all aspect-[16/10] bg-gradient-to-br ${card.bg}`}
            >
              <img
                src={card.img}
                alt={card.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/35"
              />
              <div className="relative z-10 h-full p-2.5 sm:p-3 flex flex-col justify-between text-center">
                <p className="font-display text-lg sm:text-xl font-black tracking-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">
                  {card.title}
                </p>
                <p className="text-[10px] font-bold text-white/95 drop-shadow">
                  {card.sub}
                </p>
              </div>
            </button>
          ))}
        </div>

        {/* Direct 1-Tap Win Go Timer Strip: 30s, 1m, 5m */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'wingo_30s' as GameId, label: 'Win Go 30s', badge: '30 SEC', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' },
            { id: 'wingo_1m' as GameId, label: 'Win Go 1 Min', badge: '1 MIN', cls: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100' },
            { id: 'wingo_5m' as GameId, label: 'Win Go 5 Min', badge: '5 MIN', cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
          ].map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => onPlayGame(w.id)}
              className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${w.cls}`}
            >
              <span className="truncate">{w.label}</span>
              <span className="hidden sm:inline font-mono text-[10px] opacity-80">{w.badge}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Mini game Carousel */}
      <section className="space-y-2.5">
        <CarouselHeader
          icon={<Gamepad2 className="w-5 h-5 text-indigo-600" aria-hidden="true" />}
          title="Mini game"
          onDetail={() => jumpToCatalog('mini')}
          scrollRef={miniGameRef}
        />
        <div
          ref={miniGameRef}
          className="flex lg:grid lg:grid-cols-6 gap-2.5 sm:gap-3 overflow-x-auto pb-1"
        >
          {miniGameTiles.map((tile) => (
            <PortraitGameCard key={`mini-${tile.key}`} tile={tile} onClick={onPlayGame} />
          ))}
        </div>
      </section>

      {/* Popular Slots & Bonus Carousel */}
      <section className="space-y-2.5">
        <CarouselHeader
          icon={<Dices className="w-5 h-5 text-amber-500" aria-hidden="true" />}
          title="Slots & Bonus Reels"
          onDetail={() => jumpToCatalog('slots')}
          scrollRef={slotsRef}
        />
        <div
          ref={slotsRef}
          className="flex lg:grid lg:grid-cols-6 gap-2.5 sm:gap-3 overflow-x-auto pb-1"
        >
          {slotHighlightTiles.map((tile) => (
            <PortraitGameCard key={`slot-${tile.key}`} tile={tile} onClick={onPlayGame} />
          ))}
        </div>
      </section>

      {/* Rummy, Cards & Sports Carousel */}
      <section className="space-y-2.5">
        <CarouselHeader
          icon={<Spade className="w-5 h-5 text-[#F95959]" aria-hidden="true" />}
          title="Cards & Sports"
          onDetail={() => jumpToCatalog('card')}
          scrollRef={rummyRef}
        />
        <div
          ref={rummyRef}
          className="flex lg:grid lg:grid-cols-6 gap-2.5 sm:gap-3 overflow-x-auto pb-1"
        >
          {rummyCardTiles.map((tile) => (
            <PortraitGameCard key={`card-${tile.key}`} tile={tile} onClick={onPlayGame} />
          ))}
        </div>
      </section>

      {/* Fishing & Hot Multiplier Cards + Look Super Jackpot */}
      <section className="space-y-3">
        <CarouselHeader
          icon={<Fish className="w-5 h-5 text-sky-600" aria-hidden="true" />}
          title="Fishing & Jackpot Multipliers"
          onDetail={() => jumpToCatalog('fishing')}
          scrollRef={fishingRef}
        />
        <div
          ref={fishingRef}
          className="flex lg:grid lg:grid-cols-6 gap-2.5 sm:gap-3 overflow-x-auto pb-1"
        >
          <PortraitGameCard
            tile={findTile('aviator')}
            badgeText="18.4X"
            stakeHint="₹50.00"
            onClick={onPlayGame}
          />
          <PortraitGameCard
            tile={findTile('jackpot_fishing')}
            badgeText="25.5X"
            stakeHint="₹100.00"
            onClick={onPlayGame}
          />
          <PortraitGameCard
            tile={findTile('dragon_fishing')}
            badgeText="50.0X"
            stakeHint="₹50.00"
            onClick={onPlayGame}
          />
          <PortraitGameCard
            tile={findTile('limbo')}
            badgeText="99.0X"
            stakeHint="₹100.00"
            onClick={onPlayGame}
          />
          <PortraitGameCard
            tile={findTile('vortex')}
            badgeText="60.0X"
            stakeHint="₹20.00"
            onClick={onPlayGame}
          />
          <PortraitGameCard
            tile={findTile('classic_bingo')}
            badgeText="20.0X"
            stakeHint="₹50.00"
            onClick={onPlayGame}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowAllGames((v) => !v)}
          className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#FF6D63] to-[#F95959] text-white text-sm font-bold shadow-sm hover:brightness-105 active:scale-[0.99] transition-all"
        >
          {showAllGames ? 'Compact Jackpot View' : 'Look Super Jackpot'}
        </button>
      </section>

      {/* Searchable Full Club Library */}
      <section ref={fullCatalogRef} className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
              All Club Games ({filteredCatalogGames.length})
            </h2>
            <p className="text-xs text-slate-500">
              Search or filter by provider (JILI, CQ9, JDB, PG, TB GAME)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games (e.g. Chicken, Plinko, JILI)"
                aria-label="Search club games"
                className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#F95959]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {filteredCatalogGames.length > 18 && (
              <button
                type="button"
                onClick={() => setShowAllGames((v) => !v)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#F95959] hover:border-[#F95959] shrink-0"
              >
                {showAllGames ? 'Show Less' : `View All ${filteredCatalogGames.length}`}
              </button>
            )}
          </div>
        </div>

        {/* Provider Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {PROVIDER_FILTERS.map((prov) => {
            const active = providerFilter === prov;
            return (
              <button
                key={prov}
                type="button"
                onClick={() => setProviderFilter(prov)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap border transition-colors ${
                  active
                    ? 'bg-slate-900 text-amber-300 border-slate-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                {prov === 'ALL' ? 'All Providers' : prov}
              </button>
            );
          })}
        </div>

        {visibleCatalogGames.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-2">
            <p className="text-sm font-bold text-slate-800">No matching games found</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setProviderFilter('ALL');
                setHubTab('lobby');
              }}
              className="px-4 py-2 rounded-xl bg-[#F95959] text-white text-xs font-bold"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {visibleCatalogGames.map((tile) => (
              <div key={tile.key} className="flex flex-col">
                <PortraitGameCard tile={tile} onClick={onPlayGame} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Winning information Table matching Screenshot 4 */}
      <section className="space-y-2.5">
        <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <TicketIconBadge />
          <span>Winning information</span>
        </h2>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="text-xs font-bold text-slate-800 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Game</th>
                  <th className="py-3 px-4 text-center">User</th>
                  <th className="py-3 px-4 text-right">Winning amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayFeedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <TicketIconBadge />
                        <span className="truncate max-w-[130px] sm:max-w-[200px]">{row.game}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-medium text-slate-500 whitespace-nowrap">
                      {row.maskedUser}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#F95959] tabular-nums whitespace-nowrap">
                      {formatCurrency(row.payout)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
