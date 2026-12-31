import React, { useState } from 'react';
import { MobiCartProvider, useMobiCart } from './context/MobiCartContext';
import { Layout, WebRoute } from './components/Layout';
import { AuthGate } from './pages/AuthGate';
import { DashboardPage } from './pages/DashboardPage';
import { ReportsPage } from './pages/ReportsPage';
import { BuyPhonePage } from './pages/BuyPhonePage';
import { StockPage } from './pages/StockPage';
import { PosSellPage } from './pages/PosSellPage';
import { SoldPage } from './pages/SoldPage';
import { TransactionHistoryPage } from './pages/TransactionHistoryPage';
import { RepairAndReturnsPage } from './pages/RepairAndReturnsPage';
import { FinanceAndGstPage } from './pages/FinanceAndGstPage';
import { AdminGovernancePage } from './pages/AdminGovernancePage';
import { SettingsPage } from './pages/SettingsPage';

export type StockTabKey = 'ready' | 'floor' | 'overall' | 'grading' | 'audit' | 'labels' | 'shifts';

const MobiCartAppShell: React.FC = () => {
  const { firebaseUser, authLoading, isApproved, isSessionVerified } = useMobiCart();
  const [route, setRoute] = useState<WebRoute>('dashboard');
  const [sellChannel, setSellChannel] = useState<'Customer' | 'Dealer'>('Customer');
  const [stockTab, setStockTab] = useState<StockTabKey>('ready');
  const [settingsResetTick, setSettingsResetTick] = useState(0);

  const navigate = (next: WebRoute, opts?: { saleChannel?: 'Customer' | 'Dealer'; stockTab?: StockTabKey }) => {
    if (opts?.saleChannel) setSellChannel(opts.saleChannel);
    if (next === 'stock') setStockTab(opts?.stockTab || 'ready');
    if (next === 'governance') setSettingsResetTick((t) => t + 1);
    setRoute(next);
  };

  if (authLoading || !firebaseUser || !isApproved || !isSessionVerified) {
    return <AuthGate />;
  }

  return (
    <Layout activeRoute={route} onNavigate={(r) => navigate(r)}>
      {route === 'dashboard' && <DashboardPage onNavigate={navigate} />}
      {route === 'reports' && <ReportsPage />}
      {route === 'buy' && <BuyPhonePage />}
      {route === 'stock' && <StockPage key={stockTab} initialTab={stockTab} />}
      {route === 'sell' && <PosSellPage initialSaleChannel={sellChannel} />}
      {route === 'sold' && <SoldPage />}
      {route === 'transactions' && <TransactionHistoryPage />}
      {route === 'repair' && <RepairAndReturnsPage initialTab="repair" />}
      {route === 'returns' && <RepairAndReturnsPage initialTab="returns" />}
      {(route === 'cash_register' || route === 'dues' || route === 'kyc' || route === 'vendors_po' || route === 'gst') && (
        <FinanceAndGstPage section={route} />
      )}
      {route === 'audit' && <AdminGovernancePage section="audit" />}
      {route === 'governance' && <SettingsPage key={settingsResetTick} onNavigate={navigate} />}
    </Layout>
  );
};

export const App: React.FC = () => (
  <MobiCartProvider>
    <MobiCartAppShell />
  </MobiCartProvider>
);

export default App;
