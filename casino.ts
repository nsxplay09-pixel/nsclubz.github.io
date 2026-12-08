export type BottomTab = 'home' | 'activity' | 'promotion' | 'account';

export type LobbyCategory =
  | 'all'
  | 'classic'
  | 'mini'
  | 'slots'
  | 'fishing'
  | 'sports'
  | 'bonus'
  | 'fps'
  | 'runner'
  | 'puzzle'
  | 'crash'
  | 'strategy'
  | 'action';

export type GameProvider = 'JILI' | 'CQ9' | 'JDB' | 'PG' | 'TB GAME' | 'NS CLUB';

export type GameId =
  | 'classic_bingo'
  | 'classic_mines'
  | 'wingo'
  | 'wingo_30s'
  | 'wingo_1m'
  | 'wingo_5m'
  | 'k3'
  | 'fived'
  | 'moto'
  | 'classic_roulette'
  | 'classic_blackjack'
  | 'classic_dice'
  | 'bonus_wheel'
  | 'bonus_chest'
  | 'action_freefire'
  | 'fps_strike'
  | 'runner_templerun'
  | 'runner_tomgold'
  | 'puzzle_candycrush'
  | 'aviator'
  | 'royale_clash'
  | 'arcade_archero'
  | 'chicken_road_2'
  | 'frog_road'
  | 'plinko'
  | 'plinko_3000'
  | 'tower'
  | 'fruit_towers'
  | 'jackpot_fishing'
  | 'dragon_fishing'
  | 'goal_penalty'
  | 'cricket_boom'
  | 'vortex'
  | 'hilo'
  | 'coin_flip'
  | 'keno'
  | 'andar_bahar'
  | 'dragon_tiger'
  | 'color_game'
  | 'limbo'
  | 'balloon'
  | 'thimbles'
  | 'money_coming'
  | 'fortune_gems_2'
  | 'super_ace';

export type GameRoute = 'lobby' | GameId;

export type ChipDenomination = 10 | 50 | 100 | 500 | 1000 | 5000 | 10000 | 50000 | 100000;

export interface BetRecord {
  id: string;
  game: string;
  wager: number;
  payout: number;
  net: number;
  summary: string;
  timestamp: number;
}

export interface GlobalBetRecord extends BetRecord {
  playerName: string;
}

export interface WalletTransaction {
  id: string;
  type: 'welcome_bonus' | 'deposit' | 'withdraw' | 'transfer_out' | 'transfer_in';
  amount: number;
  method: string;
  destinationOrRef: string;
  status: 'Pending' | 'Recorded' | 'Completed' | 'Rejected';
  utr?: string;
  p2pOrderId?: string;
  transferId?: string;
  timestamp: number;
}

export interface P2pOrder {
  orderId: string;
  sellerUid: string;
  sellerName: string;
  sellerUpi: string;
  amount: number;
  txId: string;
  status: 'Open' | 'Paid' | 'Completed' | 'Cancelled';
  buyerUid: string;
  buyerName: string;
  buyerUtr: string;
  buyerTxId: string;
  buyerUpi: string;
  timestamp: number;
}

export interface WithdrawRequest {
  reqId: string;
  uid: string;
  displayName: string;
  phone: string;
  amount: number;
  method: string;
  destination: string;
  txId: string;
  status: 'Pending' | 'Completed' | 'Rejected';
  utr?: string;
  adminNote?: string;
  timestamp: number;
}

export interface GatewaySettings {
  autoSettle: boolean;
  provider: 'cashfree' | 'razorpayx' | 'manual';
  merchantId?: string;
  merchantUpi?: string;
  updatedAt?: number;
}

export interface ServerPaymentConfig {
  merchantUpi: string;
  depositGateway: 'razorpay' | 'cashfree' | 'manual';
  payoutGateway: 'cashfree' | 'razorpayx' | 'manual';
  razorpayKeyId?: string;
  cashfreeEnv?: 'sandbox' | 'production';
}

export interface WithdrawResult {
  ok: boolean;
  status: 'Completed' | 'Pending' | 'Rejected';
  message: string;
  utr?: string;
}

export interface UpiVpaVerificationResult {
  ok: boolean;
  valid: boolean;
  vpa?: string;
  bankName?: string;
  holderName?: string;
  verificationSource?: string;
  message?: string;
  error?: string;
}

export interface DepositVerificationRequest {
  reqId: string;
  uid: string;
  displayName: string;
  phone: string;
  amount: number;
  utr: string;
  qrUpi: string;
  qrOrderRef: string;
  senderUpi: string;
  method: string;
  txId: string;
  status: 'Pending' | 'Completed' | 'Rejected';
  reviewNote: string;
  timestamp: number;
}

export interface UserAccount {
  uid: string;
  accountNumber?: string;
  displayName: string;
  phone: string;
  email: string;
  upiId: string;
  bankAccount: string;
  cryptoWallet?: string;
  country?: string;
  balance: number;
  hasDeposited: boolean;
  welcomeBonusClaimed: boolean;
  lastDailyBonusDate: string;
  oldPlayerBonusClaimed?: boolean;
}

export interface AccountLookupResult {
  ok: boolean;
  uid?: string;
  accountNumber?: string;
  displayName?: string;
  error?: string;
}

export interface PlayerTransferResult {
  ok: boolean;
  transferId?: string;
  recipientName?: string;
  recipientAccountNumber?: string;
  amount?: number;
  message: string;
}

export type PendingBetGameKey =
  | 'wingo_30s'
  | 'wingo_1m'
  | 'wingo_3m'
  | 'wingo_5m'
  | 'k3'
  | 'fived'
  | 'moto'
  | 'aviator';

export interface PendingBet {
  id: string;
  gameKey: PendingBetGameKey;
  period: string;
  selection: string;
  stake: number;
  settleAt: number;
  autoCashoutAt: number;
}

export interface LobbyGameTile {
  key: string;
  id: GameId;
  category: Exclude<LobbyCategory, 'all'>;
  categoryLabel: string;
  title: string;
  subtitle: string;
  maxWinLabel: string;
  provider?: GameProvider;
  rtp?: string;
  photoUrl?: string;
  symbol: string;
  gradient: string;
}

export const HERO_INVITE_BANNER_URL = '/src/assets/images/hero_invite_rewards_1796735423546.jpg';
export const FISHING_JACKPOT_URL = '/src/assets/images/lobby_fishing_jackpot_1796735424186.jpg';

// Curated catalog: strictly 2-3 genuinely unique games per game type (zero duplicate clones)
export const ALL_CLUB_GAMES: LobbyGameTile[] = [
  // Live Lotteries (WinGo 30s/1m/5m + K3 + 5D + Moto)
  {
    key: 'wingo_30s',
    id: 'wingo_30s',
    category: 'classic',
    categoryLabel: '30s Lottery',
    title: 'Win Go 30 Second',
    subtitle: 'Rapid 30s live countdown · Green/Red/Violet & 9x ball',
    maxWinLabel: '9x Numbers',
    provider: 'NS CLUB',
    rtp: '98.00%',
    photoUrl: '/src/assets/images/lottery_wingo_card_1796735422903.jpg',
    symbol: '⚡',
    gradient: 'bg-gradient-to-br from-[#2563EB] via-[#0EA5E9] to-[#1E3A8A]',
  },
  {
    key: 'wingo_1m',
    id: 'wingo_1m',
    category: 'classic',
    categoryLabel: '1M Lottery',
    title: 'Win Go 1 Minute',
    subtitle: '60-second color & ball draw with trend analytics',
    maxWinLabel: '9x Numbers',
    provider: 'NS CLUB',
    rtp: '98.00%',
    photoUrl: '/src/assets/images/lottery_wingo_card_1796735422903.jpg',
    symbol: '🔮',
    gradient: 'bg-gradient-to-br from-[#4C1D95] via-[#7C3AED] to-[#0F172A]',
  },
  {
    key: 'wingo_5m',
    id: 'wingo_5m',
    category: 'classic',
    categoryLabel: '5M VIP Lottery',
    title: 'Win Go 5 Minute',
    subtitle: '5-minute jackpot draw · High-roller Big/Small slips',
    maxWinLabel: '9x Numbers',
    provider: 'NS CLUB',
    rtp: '98.00%',
    photoUrl: '/src/assets/images/lottery_wingo_card_1796735422903.jpg',
    symbol: '👑',
    gradient: 'bg-gradient-to-br from-[#92400E] via-[#D97706] to-[#0F172A]',
  },
  {
    key: 'k3',
    id: 'k3',
    category: 'classic',
    categoryLabel: 'Triple Dice',
    title: 'K3 Triple Dice',
    subtitle: '30s tumbling triple dice · Sum odds up to 200x',
    maxWinLabel: 'Up to 200x',
    provider: 'NS CLUB',
    rtp: '97.80%',
    photoUrl: '/src/assets/images/lottery_k3_card_1796735423399.jpg',
    symbol: '🎲',
    gradient: 'bg-gradient-to-br from-[#FB7185] via-[#F97316] to-[#BE123C]',
  },
  {
    key: 'fived',
    id: 'fived',
    category: 'classic',
    categoryLabel: '5-Reel Lotre',
    title: '5D Position Lotre',
    subtitle: '5 spinning digits A–E · Position & sum multipliers',
    maxWinLabel: '9x Digits',
    provider: 'NS CLUB',
    rtp: '97.90%',
    photoUrl: '/src/assets/images/lottery_fived_card_1796735423536.jpg',
    symbol: '🔢',
    gradient: 'bg-gradient-to-br from-[#10B981] via-[#059669] to-[#064E3B]',
  },
  {
    key: 'moto',
    id: 'moto',
    category: 'classic',
    categoryLabel: 'Live Racing',
    title: 'Superbike Moto Racing',
    subtitle: '10-lane animated stadium race · Bet on bikes #1–10',
    maxWinLabel: '9x Winner',
    provider: 'NS CLUB',
    rtp: '97.70%',
    photoUrl: '/src/assets/images/lottery_moto_card_1796735423841.jpg',
    symbol: '🏍️',
    gradient: 'bg-gradient-to-br from-[#EA580C] via-[#FB7185] to-[#7C2D12]',
  },

  // Crash (2 distinct engines)
  {
    key: 'aviator',
    id: 'aviator',
    category: 'crash',
    categoryLabel: 'Sky Crash',
    title: 'Aviator Live Crash',
    subtitle: 'Real-time sky jet contrails · 1-tap & auto cash out',
    maxWinLabel: 'Up to 100x+',
    provider: 'TB GAME',
    rtp: '97.90%',
    photoUrl: '/src/assets/images/lobby_aviator_crash_1796650318636.jpg',
    symbol: '✈️',
    gradient: 'bg-gradient-to-br from-[#7F1D1D] to-[#DC2626]',
  },
  {
    key: 'limbo',
    id: 'limbo',
    category: 'crash',
    categoryLabel: 'Target Crash',
    title: 'Limbo Rider',
    subtitle: 'Pick target multiplier 1.1x–50x & beat the rocket roll',
    maxWinLabel: 'Up to 50x',
    provider: 'TB GAME',
    rtp: '98.00%',
    symbol: '🚀',
    gradient: 'bg-gradient-to-br from-[#4338CA] via-[#6D28D9] to-[#0F172A]',
  },

  // Road Dash (2 distinct engines)
  {
    key: 'chicken_road_2',
    id: 'chicken_road_2',
    category: 'mini',
    categoryLabel: 'Highway Dash',
    title: 'Chicken Road 2',
    subtitle: 'Turbo highway dash · Leap traffic lanes up to 500x',
    maxWinLabel: 'Up to 500x',
    provider: 'TB GAME',
    rtp: '98.10%',
    symbol: '🐥',
    gradient: 'bg-gradient-to-br from-[#991B1B] via-[#DC2626] to-[#1E1B4B]',
  },
  {
    key: 'frog_road',
    id: 'frog_road',
    category: 'mini',
    categoryLabel: 'River Leap',
    title: 'Frog Bonus Road',
    subtitle: 'Hop across floating river lilypads & dodge gators',
    maxWinLabel: 'Up to 500x',
    provider: 'TB GAME',
    rtp: '97.65%',
    symbol: '🐸',
    gradient: 'bg-gradient-to-br from-[#064E3B] via-[#10B981] to-[#0F172A]',
  },

  // Plinko (2 distinct pyramids)
  {
    key: 'plinko_3000',
    id: 'plinko_3000',
    category: 'mini',
    categoryLabel: 'High-Risk Drop',
    title: 'Plinko 3000',
    subtitle: 'Neon pinball drop · High-risk 100x outer pockets',
    maxWinLabel: 'Up to 100x',
    provider: 'TB GAME',
    rtp: '98.20%',
    symbol: '🟣',
    gradient: 'bg-gradient-to-br from-[#9D174D] via-[#EC4899] to-[#1E1B4B]',
  },
  {
    key: 'plinko',
    id: 'plinko',
    category: 'mini',
    categoryLabel: 'Classic Drop',
    title: 'Classic Plinko',
    subtitle: 'Adjustable Low/Medium/High peg pyramid drops',
    maxWinLabel: 'Up to 100x',
    provider: 'TB GAME',
    rtp: '98.05%',
    symbol: '🔵',
    gradient: 'bg-gradient-to-br from-[#0369A1] via-[#0284C7] to-[#0F172A]',
  },

  // Vault Mines & Towers (3 distinct climb/grid engines)
  {
    key: 'classic_mines',
    id: 'classic_mines',
    category: 'mini',
    categoryLabel: '5×5 Minefield',
    title: 'Jewel Mines Vault',
    subtitle: 'Pick emerald gems, dodge vault bombs · 1-tap cashout',
    maxWinLabel: 'Up to 250x',
    provider: 'TB GAME',
    rtp: '98.10%',
    symbol: '💎',
    gradient: 'bg-gradient-to-br from-[#065F46] via-[#047857] to-[#111827]',
  },
  {
    key: 'tower',
    id: 'tower',
    category: 'mini',
    categoryLabel: '4-Col Climb',
    title: 'Royal Tower Climb',
    subtitle: '8-floor hidden gem tower · Climb & cash out safely',
    maxWinLabel: 'Up to 65x',
    provider: 'TB GAME',
    rtp: '97.45%',
    symbol: '🏰',
    gradient: 'bg-gradient-to-br from-[#1E1B4B] via-[#4338CA] to-[#0F172A]',
  },
  {
    key: 'fruit_towers',
    id: 'fruit_towers',
    category: 'mini',
    categoryLabel: '5-Col Orchard',
    title: 'Fruit Towers',
    subtitle: '5-tile juicy orchard floors with safe shield multiplier',
    maxWinLabel: 'Up to 45x',
    provider: 'TB GAME',
    rtp: '97.55%',
    symbol: '🍒',
    gradient: 'bg-gradient-to-br from-[#9D174D] via-[#DB2777] to-[#0F172A]',
  },

  // Slots (3 completely distinct slot mechanics)
  {
    key: 'money_coming',
    id: 'money_coming',
    category: 'slots',
    categoryLabel: 'Banknote Reels',
    title: 'Money Coming',
    subtitle: 'Digital cash note drums + 4th Multiplier Wheel',
    maxWinLabel: 'Up to 150x',
    provider: 'JILI',
    rtp: '97.60%',
    symbol: '💵',
    gradient: 'bg-gradient-to-br from-[#065F46] via-[#059669] to-[#064E3B]',
  },
  {
    key: 'fortune_gems_2',
    id: 'fortune_gems_2',
    category: 'slots',
    categoryLabel: 'Wild Wheel',
    title: 'Fortune Gems 2',
    subtitle: '5-payline Crown Wilds + 15x Golden Bonus Wheel',
    maxWinLabel: 'Up to 150x',
    provider: 'JILI',
    rtp: '97.52%',
    symbol: '👑',
    gradient: 'bg-gradient-to-br from-[#581C87] via-[#B45309] to-[#0F172A]',
  },
  {
    key: 'super_ace',
    id: 'super_ace',
    category: 'slots',
    categoryLabel: '4-Reel Cards',
    title: 'Super Ace',
    subtitle: '4-column ways-to-win cards & 5x cascade combo',
    maxWinLabel: 'Up to 180x',
    provider: 'JILI',
    rtp: '97.80%',
    symbol: '🃏',
    gradient: 'bg-gradient-to-br from-[#064E3B] via-[#15803D] to-[#0F172A]',
  },

  // Ocean Fishing (2 distinct arenas)
  {
    key: 'jackpot_fishing',
    id: 'jackpot_fishing',
    category: 'fishing',
    categoryLabel: 'Coral Ocean',
    title: 'Jackpot Fishing 2',
    subtitle: '60fps deep reef cannon · Catch 40x Golden Sharks',
    maxWinLabel: 'Up to 40x',
    provider: 'JILI',
    rtp: '97.60%',
    photoUrl: '/src/assets/images/lobby_fishing_jackpot_1796735424186.jpg',
    symbol: '🦈',
    gradient: 'bg-gradient-to-br from-[#0369A1] via-[#0284C7] to-[#082F49]',
  },
  {
    key: 'dragon_fishing',
    id: 'dragon_fishing',
    category: 'fishing',
    categoryLabel: 'Spread Cannon',
    title: 'Dragon Cannon Arena',
    subtitle: 'Volcanic abyss + 3-way fireball spread & 50x Dragon',
    maxWinLabel: 'Up to 50x',
    provider: 'JDB',
    rtp: '97.50%',
    symbol: '🐉',
    gradient: 'bg-gradient-to-br from-[#7C2D12] via-[#991B1B] to-[#0F172A]',
  },

  // Classic Casino Tables & Cards
  {
    key: 'classic_bingo',
    id: 'classic_bingo',
    category: 'classic',
    categoryLabel: '75-Ball Bingo',
    title: 'VIP Bingo 75',
    subtitle: 'Spinning crystal ball cage · Auto-daub & line cashout',
    maxWinLabel: 'Up to 25x',
    provider: 'NS CLUB',
    rtp: '97.80%',
    photoUrl: '/src/assets/images/lottery_wingo_card_1796735422903.jpg',
    symbol: '🎱',
    gradient: 'bg-gradient-to-br from-[#064E3B] via-[#0F766E] to-[#0F172A]',
  },
  {
    key: 'andar_bahar',
    id: 'andar_bahar',
    category: 'classic',
    categoryLabel: 'Live Card',
    title: 'Andar Bahar',
    subtitle: 'Classic Indian card duel · Match the Joker for 1.92x',
    maxWinLabel: '1.92x Instant',
    provider: 'NS CLUB',
    rtp: '98.10%',
    symbol: '🎴',
    gradient: 'bg-gradient-to-br from-[#7C2D12] via-[#B45309] to-[#0F172A]',
  },
  {
    key: 'dragon_tiger',
    id: 'dragon_tiger',
    category: 'classic',
    categoryLabel: 'Card Clash',
    title: 'Dragon Tiger',
    subtitle: 'High-card duel · Dragon, Tiger or 8x Tie',
    maxWinLabel: 'Up to 8x',
    provider: 'NS CLUB',
    rtp: '97.90%',
    symbol: '🐯',
    gradient: 'bg-gradient-to-br from-[#991B1B] via-[#D97706] to-[#0F172A]',
  },
  {
    key: 'classic_roulette',
    id: 'classic_roulette',
    category: 'classic',
    categoryLabel: 'Classic Table',
    title: 'European Roulette',
    subtitle: '60fps spinning wheel · 1-tap chip betting',
    maxWinLabel: 'Up to 36x',
    provider: 'NS CLUB',
    rtp: '97.30%',
    photoUrl: '/src/assets/images/game_roulette_wheel_1796567794093.jpg',
    symbol: '🎡',
    gradient: 'bg-gradient-to-br from-[#064E3B] via-[#991B1B] to-[#0F172A]',
  },
  {
    key: 'classic_blackjack',
    id: 'classic_blackjack',
    category: 'classic',
    categoryLabel: 'Classic Cards',
    title: 'VIP Blackjack 21',
    subtitle: 'Animated baize deal · Hit, Stand & Early Cashout',
    maxWinLabel: '2.5x Blackjack',
    provider: 'NS CLUB',
    rtp: '98.50%',
    photoUrl: '/src/assets/images/game_blackjack_table_1796567794249.jpg',
    symbol: '♠️',
    gradient: 'bg-gradient-to-br from-[#065F46] via-[#0F766E] to-[#0F172A]',
  },
  {
    key: 'classic_dice',
    id: 'classic_dice',
    category: 'classic',
    categoryLabel: 'Classic Dice',
    title: 'Golden Dice 7 Up-Down',
    subtitle: 'Tumbling leather cup · Under 7, Lucky 7 & Over 7',
    maxWinLabel: 'Up to 5.5x',
    provider: 'TB GAME',
    rtp: '97.60%',
    photoUrl: '/src/assets/images/game_dice_leather_1796567793161.jpg',
    symbol: '🎲',
    gradient: 'bg-gradient-to-br from-[#78350F] via-[#B45309] to-[#111827]',
  },

  // Sports (2 distinct sports)
  {
    key: 'cricket_boom',
    id: 'cricket_boom',
    category: 'sports',
    categoryLabel: 'Sports Crash',
    title: 'Cricket Boom',
    subtitle: 'Smash Singles, Fours & 5.2x Stadium Sixers',
    maxWinLabel: 'Up to 5.2x',
    provider: 'TB GAME',
    rtp: '97.70%',
    symbol: '🏏',
    gradient: 'bg-gradient-to-br from-[#15803D] via-[#16A34A] to-[#064E3B]',
  },
  {
    key: 'goal_penalty',
    id: 'goal_penalty',
    category: 'sports',
    categoryLabel: 'Penalty Cup',
    title: 'Penalty Nations Cup',
    subtitle: 'Outsmart the keeper across 6 penalty shots up to 12x',
    maxWinLabel: 'Up to 12x',
    provider: 'TB GAME',
    rtp: '97.60%',
    symbol: '⚽',
    gradient: 'bg-gradient-to-br from-[#047857] via-[#065F46] to-[#0F172A]',
  },

  // Distinct Mini Arcade Mechanics (1 each)
  {
    key: 'hilo',
    id: 'hilo',
    category: 'mini',
    categoryLabel: 'Card Streak',
    title: 'Hi-Lo',
    subtitle: 'Predict Higher or Lower card & stack win multipliers',
    maxWinLabel: 'Up to 50x',
    provider: 'TB GAME',
    rtp: '98.00%',
    symbol: '🃏',
    gradient: 'bg-gradient-to-br from-[#D97706] via-[#F59E0B] to-[#78350F]',
  },
  {
    key: 'coin_flip',
    id: 'coin_flip',
    category: 'mini',
    categoryLabel: 'Heads & Tails',
    title: 'Coin Flip XY',
    subtitle: 'Flip spinning gold coins · Double up streak multipliers',
    maxWinLabel: '1.96x / Flip',
    provider: 'TB GAME',
    rtp: '98.00%',
    symbol: '🪙',
    gradient: 'bg-gradient-to-br from-[#B45309] via-[#CA8A04] to-[#1E293B]',
  },
  {
    key: 'keno',
    id: 'keno',
    category: 'mini',
    categoryLabel: 'Number Draw',
    title: 'Keno 80',
    subtitle: 'Pick up to 5 lucky numbers from 40 & match 10 balls',
    maxWinLabel: 'Up to 80x',
    provider: 'TB GAME',
    rtp: '97.20%',
    symbol: '🎱',
    gradient: 'bg-gradient-to-br from-[#0F766E] via-[#047857] to-[#0F172A]',
  },
  {
    key: 'color_game',
    id: 'color_game',
    category: 'mini',
    categoryLabel: 'Triple Dice',
    title: 'Color Game',
    subtitle: 'Carnival Dice · Match up to 3 colors for 4.5x',
    maxWinLabel: 'Up to 4.5x',
    provider: 'JILI',
    rtp: '97.50%',
    symbol: '🎨',
    gradient: 'bg-gradient-to-br from-[#BE123C] via-[#F97316] to-[#1E1B4B]',
  },
  {
    key: 'balloon',
    id: 'balloon',
    category: 'mini',
    categoryLabel: 'Inflate & Pop',
    title: 'Balloon Pop',
    subtitle: 'Pump to inflate multiplier before the balloon pops',
    maxWinLabel: 'Up to 15x',
    provider: 'TB GAME',
    rtp: '97.60%',
    symbol: '🎈',
    gradient: 'bg-gradient-to-br from-[#DB2777] via-[#F43F5E] to-[#1E1B4B]',
  },
  {
    key: 'thimbles',
    id: 'thimbles',
    category: 'mini',
    categoryLabel: 'Shell Shuffle',
    title: 'Thimbles 10000',
    subtitle: 'Spot the hidden golden ball under 3 shuffling cups',
    maxWinLabel: '2.88x Instant',
    provider: 'TB GAME',
    rtp: '96.90%',
    symbol: '🥤',
    gradient: 'bg-gradient-to-br from-[#78350F] via-[#B45309] to-[#1E293B]',
  },
  {
    key: 'vortex',
    id: 'vortex',
    category: 'mini',
    categoryLabel: 'Elemental Spin',
    title: 'Vortex',
    subtitle: 'Spin Fire, Earth & Water elemental rings for bonuses',
    maxWinLabel: 'Up to 7.4x',
    provider: 'TB GAME',
    rtp: '97.40%',
    symbol: '🌀',
    gradient: 'bg-gradient-to-br from-[#701A75] via-[#9333EA] to-[#0F172A]',
  },

  // Bonus Games (2 distinct)
  {
    key: 'bonus_wheel',
    id: 'bonus_wheel',
    category: 'bonus',
    categoryLabel: 'Bonus Game',
    title: 'Fortune Bonus Wheel',
    subtitle: '12-sector gilded prize wheel · Instant payouts up to 25x',
    maxWinLabel: 'Up to 25x',
    provider: 'NS CLUB',
    rtp: '97.50%',
    symbol: '🎡',
    gradient: 'bg-gradient-to-br from-[#FF7B6B] via-[#F95959] to-[#B91C1C]',
  },
  {
    key: 'bonus_chest',
    id: 'bonus_chest',
    category: 'bonus',
    categoryLabel: 'Bonus Game',
    title: 'Treasure Chest Hunt',
    subtitle: 'Open gilded vault chests · Stack multipliers up to 15x',
    maxWinLabel: 'Up to 15x',
    provider: 'NS CLUB',
    rtp: '97.30%',
    symbol: '🪙',
    gradient: 'bg-gradient-to-br from-[#78350F] via-[#B45309] to-[#0F172A]',
  },

  // Action, Strategy, Runner, Puzzle (1-2 distinct per category)
  {
    key: 'action_freefire',
    id: 'action_freefire',
    category: 'fps',
    categoryLabel: 'Action Shooter',
    title: 'Free Fire: Bermuda Drop',
    subtitle: 'Auto-Lock Battle Royale · Instant HUD Cash Out',
    maxWinLabel: 'Up to 20x',
    provider: 'NS CLUB',
    rtp: '97.20%',
    photoUrl: '/src/assets/images/lobby_freefire_fps_1796650319853.jpg',
    symbol: '🔥',
    gradient: 'bg-gradient-to-br from-[#991B1B] via-[#EA580C] to-[#111827]',
  },
  {
    key: 'fps_strike',
    id: 'fps_strike',
    category: 'fps',
    categoryLabel: '3D FPS Arena',
    title: 'Frontline 3D FPS',
    subtitle: 'First-person tactical strike · Extract profit',
    maxWinLabel: 'Up to 18x',
    provider: 'NS CLUB',
    rtp: '97.10%',
    photoUrl: '/src/assets/images/lobby_frontline_fps_1796650317683.jpg',
    symbol: '🎯',
    gradient: 'bg-gradient-to-br from-[#1E293B] via-[#334155] to-[#0F172A]',
  },
  {
    key: 'royale_clash',
    id: 'royale_clash',
    category: 'strategy',
    categoryLabel: 'Crown Strategy',
    title: 'Clash Royale: Crown Arena',
    subtitle: '1-Tap Troop & Fireball deploy · Claim Victory',
    maxWinLabel: 'Up to 15x',
    provider: 'NS CLUB',
    rtp: '97.40%',
    photoUrl: '/src/assets/images/lobby_clash_royale_1796651511022.jpg',
    symbol: '👑',
    gradient: 'bg-gradient-to-br from-[#1D4ED8] via-[#7C3AED] to-[#0F172A]',
  },
  {
    key: 'arcade_archero',
    id: 'arcade_archero',
    category: 'action',
    categoryLabel: 'Dungeon Bow',
    title: 'Archero: Dungeon Bow',
    subtitle: 'Stop to auto-shoot arrows & cash out at portal',
    maxWinLabel: 'Up to 18x',
    provider: 'NS CLUB',
    rtp: '97.35%',
    photoUrl: '/src/assets/images/lobby_archero_dungeon_1796651510774.jpg',
    symbol: '🏹',
    gradient: 'bg-gradient-to-br from-[#065F46] via-[#0F766E] to-[#111827]',
  },
  {
    key: 'runner_templerun',
    id: 'runner_templerun',
    category: 'runner',
    categoryLabel: 'Endless Runner',
    title: 'Temple Run: Lost Idol',
    subtitle: '3D temple run · Leap fire traps & cash out',
    maxWinLabel: 'Up to 16x',
    provider: 'NS CLUB',
    rtp: '97.25%',
    photoUrl: '/src/assets/images/lobby_temple_run_1796650317631.jpg',
    symbol: '🗿',
    gradient: 'bg-gradient-to-br from-[#78350F] via-[#B45309] to-[#1C1917]',
  },
  {
    key: 'runner_tomgold',
    id: 'runner_tomgold',
    category: 'runner',
    categoryLabel: 'Endless Runner',
    title: 'Tom Gold Run',
    subtitle: 'City gold-bar chase · Leap buses & extract',
    maxWinLabel: 'Up to 18x',
    provider: 'NS CLUB',
    rtp: '97.30%',
    photoUrl: '/src/assets/images/lobby_tom_gold_1796650317361.jpg',
    symbol: '🐱',
    gradient: 'bg-gradient-to-br from-[#D97706] via-[#2563EB] to-[#0F172A]',
  },
  {
    key: 'puzzle_candycrush',
    id: 'puzzle_candycrush',
    category: 'puzzle',
    categoryLabel: 'Match-3 Puzzle',
    title: 'Candy Crush Saga',
    subtitle: '7×7 glossy candy cascades · Early score claim',
    maxWinLabel: 'Up to 15x',
    provider: 'PG',
    rtp: '97.45%',
    photoUrl: '/src/assets/images/lobby_candy_crush_1796650317521.jpg',
    symbol: '🍬',
    gradient: 'bg-gradient-to-br from-[#EC4899] via-[#9333EA] to-[#3B0764]',
  },
];
