import { useState } from 'react';
import { Gift, Home, Trophy, User } from 'lucide-react';
import { ALL_CLUB_GAMES } from './types/casino';
import { AuthGate } from './components/AuthGate';
import { CashierModal } from './components/CashierModal';
import { ClubLobby } from './components/ClubLobby';
import { AccountView, ActivityView, PromotionView } from './components/ClubTabViews';
import { GameArenaShell } from './components/GameArenaShell';
import { Navbar } from './components/Navbar';
import { ArcheroGame } from './games/ArcheroGame';
import { AviatorGame } from './games/AviatorGame';
import { BingoGame } from './games/BingoGame';
import { BonusGameId, BonusGames } from './games/BonusGames';
import { CandyPuzzleGames, PuzzleGameId } from './games/CandyPuzzleGames';
import { CasinoClassicId, CasinoClassicsGames } from './games/CasinoClassicsGames';
import { ClashRoyaleGame } from './games/ClashRoyaleGame';
import { EndlessRunnerGames, RunnerGameId } from './games/EndlessRunnerGames';
import { FirstPersonShooterGames, FpsGameId } from './games/FirstPersonShooterGames';
import { LiveClassicLotteryGames, LiveLotteryGameId } from './games/LiveClassicLotteryGames';
import { MinesGame } from './games/MinesGame';
import { ChickenRoadGame, ChickenRoadVariant } from './games/ChickenRoadGame';
import { PlinkoTowersGame, PlinkoTowerVariant } from './games/PlinkoTowersGame';
import { FishingShooterGame, FishingVariant } from './games/FishingShooterGame';
import { SportsPenaltyCricketGames, SportsVortexVariant } from './games/SportsPenaltyCricketGames';
import { MiniArcadeWaveGames, MiniArcadeVariant } from './games/MiniArcadeWaveGames';
import { JiliCq9SlotsGame, JiliSlotVariant } from './games/JiliCq9SlotsGame';
import { useClubAuthAndWallet } from './hooks/useClubAuthAndWallet';
import { useLiveClubEngine } from './hooks/useLiveClubEngine';
import { BottomTab, GameId, GameRoute, WithdrawResult } from './types/casino';
import { getFairBalanceProfile } from './utils/fairnessEngine';
import { casinoAudio } from './utils/sound';

export default function App() {
  const [activeTab, setActiveTab] = useState<BottomTab>('home');
  const [activeRoute, setActiveRoute] = useState<GameRoute>('lobby');
  const [cashierOpen, setCashierOpen] = useState<boolean>(false);
  const [cashierMode, setCashierMode] = useState<'deposit' | 'withdraw' | 'transfer' | 'records'>('deposit');
  const [soundMuted, setSoundMuted] = useState<boolean>(() => casinoAudio.isMuted());

  const {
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
    clearBetHistory,
    signOutAccount,
    claimOldPlayerBonus,
    forgotPassword,
    verifyWithdrawUpi,
    checkBankPayoutStatus,
  } = useClubAuthAndWallet();

  const liveEngine = useLiveClubEngine({
    currentUid: firebaseUser?.uid ?? null,
    activeRoute,
    restoredPendingBets: activePendingBets,
    onPlaceBet: placeBetSync,
    onPayout: payoutSync,
    onRecordBet: recordBet,
    onSavePendingBet: savePendingBet,
    onRemovePendingBets: removePendingBets,
  });

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 px-8 py-6 text-center shadow-sm space-y-3">
          <div className="w-8 h-8 rounded-full border-3 border-[#F95959] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-600">Connecting to NS CLUB...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || needsAccountSetup || !account) {
    return (
      <AuthGate
        firebaseUser={firebaseUser}
        needsAccountSetup={needsAccountSetup}
        isLegacyPhoneUpgrade={isLegacyPhoneUpgrade}
        loadingAccount={loadingAccount}
        authError={authError}
        onGoogleSignIn={signInWithGoogle}
        onSignInCredentials={signInWithCredentials}
        onRegisterCredentials={registerWithCredentials}
        onCompleteSetup={completeAccountSetup}
        onSignOut={signOutAccount}
        onForgotPassword={forgotPassword}
      />
    );
  }

  const balance = account.balance;
  const isGameArena = activeTab === 'home' && activeRoute !== 'lobby';

  const handleNavigateGame = (route: GameRoute) => {
    setActiveTab('home');
    setActiveRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: BottomTab) => {
    setActiveTab(tab);
    if (tab === 'home') {
      setActiveRoute('lobby');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCashier = (mode: 'deposit' | 'withdraw' | 'transfer' | 'records' = 'deposit') => {
    setCashierMode(mode);
    setCashierOpen(true);
  };

  const handleDepositChips = async (
    amount: number,
    method: string,
    utr: string,
    qrOrderRef: string,
    ownUpi?: string,
    receiverDest?: string
  ) => {
    const res = await depositFunds(amount, method, utr, qrOrderRef, ownUpi, receiverDest);
    if (res.status === 'credited') {
      casinoAudio.playWinChime();
    } else {
      casinoAudio.playChipClick();
    }
    return res;
  };

  const handleWithdrawChips = async (
    amount: number,
    method: string,
    destination: string
  ): Promise<WithdrawResult> => {
    const res = await withdrawFunds(amount, method, destination);
    if (res.ok) casinoAudio.playChipClick();
    return res;
  };

  const handleToggleSound = () => {
    const next = !soundMuted;
    casinoAudio.setMuted(next);
    setSoundMuted(next);
  };

  const fairProfile = getFairBalanceProfile(history);

  const gameProps = {
    balance,
    fairProfile,
    onPlaceBet: placeBetSync,
    onPayout: payoutSync,
    onRecordBet: recordBet,
    onOpenCashier: () => handleOpenCashier('deposit'),
  };

  const renderActiveGame = (id: GameId) => {
    switch (id) {
      case 'classic_bingo':
        return <BingoGame {...gameProps} />;
      case 'classic_mines':
        return <MinesGame {...gameProps} />;
      case 'bonus_wheel':
      case 'bonus_chest':
        return <BonusGames gameId={id as BonusGameId} {...gameProps} />;
      case 'classic_roulette':
      case 'classic_blackjack':
      case 'classic_dice':
        return <CasinoClassicsGames gameId={id as CasinoClassicId} {...gameProps} />;
      case 'wingo':
      case 'wingo_30s':
      case 'wingo_1m':
      case 'wingo_5m':
      case 'k3':
      case 'fived':
      case 'moto':
        return (
          <LiveClassicLotteryGames
            gameId={id as LiveLotteryGameId}
            balance={balance}
            live={liveEngine}
            history={history}
            globalHistory={globalHistory}
            onOpenCashier={() => handleOpenCashier('deposit')}
          />
        );
      case 'action_freefire':
      case 'fps_strike':
        return <FirstPersonShooterGames gameId={id as FpsGameId} {...gameProps} />;
      case 'royale_clash':
        return <ClashRoyaleGame {...gameProps} />;
      case 'arcade_archero':
        return <ArcheroGame {...gameProps} />;
      case 'runner_templerun':
      case 'runner_tomgold':
        return <EndlessRunnerGames gameId={id as RunnerGameId} {...gameProps} />;
      case 'puzzle_candycrush':
        return <CandyPuzzleGames gameId={id as PuzzleGameId} {...gameProps} />;
      case 'aviator':
        return (
          <AviatorGame
            balance={balance}
            live={liveEngine.aviator}
            history={history}
            onOpenCashier={() => handleOpenCashier('deposit')}
          />
        );
      case 'chicken_road_2':
      case 'frog_road':
        return <ChickenRoadGame variant={id as ChickenRoadVariant} {...gameProps} />;
      case 'plinko':
      case 'plinko_3000':
      case 'tower':
      case 'fruit_towers':
        return <PlinkoTowersGame variant={id as PlinkoTowerVariant} {...gameProps} />;
      case 'jackpot_fishing':
      case 'dragon_fishing':
        return <FishingShooterGame variant={id as FishingVariant} {...gameProps} />;
      case 'goal_penalty':
      case 'cricket_boom':
      case 'vortex':
        return <SportsPenaltyCricketGames variant={id as SportsVortexVariant} {...gameProps} />;
      case 'hilo':
      case 'coin_flip':
      case 'keno':
      case 'andar_bahar':
      case 'dragon_tiger':
      case 'color_game':
      case 'limbo':
      case 'balloon':
      case 'thimbles':
        return <MiniArcadeWaveGames variant={id as MiniArcadeVariant} {...gameProps} />;
      case 'money_coming':
      case 'fortune_gems_2':
      case 'super_ace':
        return <JiliCq9SlotsGame variant={id as JiliSlotVariant} {...gameProps} />;
    }
  };

  return (
    <div
      className={`min-h-screen flex flex-col pb-20 md:pb-0 transition-colors ${
        isGameArena ? 'bg-[#090D16] text-slate-100' : 'bg-[#F3F5F8] text-[#1E2532]'
      }`}
    >
      <Navbar
        activeRoute={activeRoute}
        activeTab={activeTab}
        onNavigateGame={handleNavigateGame}
        onSelectTab={handleSelectTab}
        balance={balance}
        onOpenCashier={handleOpenCashier}
        darkMode={isGameArena}
      />

      <main className="flex-1">
        {activeTab === 'home' && activeRoute === 'lobby' && (
          <ClubLobby
            balance={balance}
            history={history}
            globalHistory={globalHistory}
            awayNotices={awayNotices}
            onDismissAwayNotices={dismissAwayNotices}
            onPlayGame={handleNavigateGame}
            onOpenCashier={handleOpenCashier}
            onSelectTab={handleSelectTab}
          />
        )}

        {isGameArena && (
          <GameArenaShell
            gameId={activeRoute}
            balance={balance}
            soundMuted={soundMuted}
            onToggleSound={handleToggleSound}
            onNavigateGame={handleNavigateGame}
            onOpenCashier={() => handleOpenCashier('deposit')}
          >
            {renderActiveGame(activeRoute)}
          </GameArenaShell>
        )}

        {activeTab === 'activity' && (
          <ActivityView
            account={account}
            history={history}
            awayNotices={awayNotices}
            onOpenCashier={handleOpenCashier}
            onPlayGame={handleNavigateGame}
          />
        )}

        {activeTab === 'promotion' && (
          <PromotionView
            uid={account.uid}
            account={account}
            history={history}
            onClaimBonus={claimOldPlayerBonus}
            onOpenCashier={() => handleOpenCashier('deposit')}
          />
        )}

        {activeTab === 'account' && (
          <AccountView
            account={account}
            transactions={transactions}
            history={history}
            soundMuted={soundMuted}
            onToggleSound={handleToggleSound}
            onOpenCashier={handleOpenCashier}
            onUpdateProfile={updateProfileSettings}
            onSignOut={signOutAccount}
          />
        )}
      </main>

      <footer
        className={`border-t mt-10 ${
          isGameArena
            ? 'border-slate-800 bg-[#0D1320] text-slate-400'
            : 'border-slate-200 bg-white/70 text-slate-500'
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <p>
            NS CLUB Gaming Hub · {ALL_CLUB_GAMES.length} Flagship Animated Games · Fair Dynamic Odds · Instant Account Transfers & UPI
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleSelectTab('home')}
              className="hover:text-[#F95959] transition-colors font-medium"
            >
              Lobby
            </button>
            <button
              type="button"
              onClick={() => handleOpenCashier('deposit')}
              className="hover:text-[#F95959] transition-colors font-medium"
            >
              Wallet
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 backdrop-blur-md border-t grid grid-cols-5 items-center transition-colors ${
          isGameArena
            ? 'bg-[#0D1320]/95 border-slate-800'
            : 'bg-white/95 border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]'
        }`}
      >
        {[
          { id: 'home' as BottomTab, label: 'Home', icon: Home },
          { id: 'activity' as BottomTab, label: 'Activity', icon: Trophy },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-[#F95959]'
                  : isGameArena
                  ? 'text-slate-400'
                  : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-none">{tab.label}</span>
            </button>
          );
        })}

        {/* Center Wheel Bonus CTA */}
        <button
          type="button"
          onClick={() => handleNavigateGame('bonus_wheel')}
          className="relative min-h-[44px] flex flex-col items-center justify-end pb-1.5 group"
        >
          <span
            aria-hidden="true"
            className="-mt-5 w-11 h-11 rounded-full bg-gradient-to-br from-[#FF8B42] via-[#FF5E57] to-[#D92D2D] border-2 border-white shadow-md flex items-center justify-center text-white font-display font-black text-[11px] group-active:scale-95 transition-transform"
          >
            GO
          </span>
          <span className="text-[10px] font-extrabold text-[#F95959] leading-none mt-1">
            Get ₹18
          </span>
        </button>

        {[
          { id: 'promotion' as BottomTab, label: 'Promotion', icon: Gift },
          { id: 'account' as BottomTab, label: 'Account', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-[#F95959]'
                  : isGameArena
                  ? 'text-slate-400'
                  : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-none">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <CashierModal
        open={cashierOpen}
        initialMode={cashierMode}
        onClose={() => setCashierOpen(false)}
        account={account}
        isAdmin={isAdmin}
        depositRequests={depositRequests}
        withdrawRequests={withdrawRequests}
        p2pOrders={p2pOrders}
        onRefreshP2pOrders={refreshP2pOrders}
        gatewaySettings={gatewaySettings}
        serverPaymentConfig={serverPaymentConfig}
        onDepositChips={handleDepositChips}
        onSubmitP2pDeposit={submitP2pDeposit}
        onConfirmP2pReceipt={confirmP2pReceipt}
        onRejectP2pClaim={rejectP2pClaim}
        onCancelP2pOrder={cancelP2pOrder}
        onCreateGatewayOrder={createLiveGatewayOrder}
        onVerifyGatewayDeposit={verifyGatewayDeposit}
        onAdminApproveRequest={adminApproveDepositRequest}
        onAdminRejectRequest={adminRejectDepositRequest}
        onAdminRecordUtr={adminRecordVerifiedUtr}
        onAdminApproveWithdrawal={adminApproveWithdrawalRequest}
        onAdminRejectWithdrawal={adminRejectWithdrawalRequest}
        onUpdateGatewayConfig={updateGatewayConfig}
        onWithdrawChips={handleWithdrawChips}
        onVerifyWithdrawUpi={verifyWithdrawUpi}
        onCheckBankPayoutStatus={checkBankPayoutStatus}
        onLookupAccountNumber={lookupPlayerByAccountNumber}
        onTransferToPlayer={transferToAccountNumber}
        transactions={transactions}
        history={history}
        globalHistory={globalHistory}
        onClearHistory={clearBetHistory}
        soundMuted={soundMuted}
        onToggleSound={handleToggleSound}
      />
    </div>
  );
}
