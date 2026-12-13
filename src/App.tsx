import { AppShell } from './components/AppShell.tsx';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { CompetitionDemoPage } from './pages/CompetitionDemoPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { DatabaseExplorerPage } from './pages/DatabaseExplorerPage.tsx';
import { DbmsLabPage } from './pages/DbmsLabPage.tsx';
import { DocumentationPage } from './pages/DocumentationPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { RubricPage } from './pages/RubricPage.tsx';
import { SalesPage } from './pages/SalesPage.tsx';
import { SecurityPage } from './pages/SecurityPage.tsx';
import { SqlPlaygroundPage } from './pages/SqlPlaygroundPage.tsx';
import { TestingPage } from './pages/TestingPage.tsx';
import { TransactionLabPage } from './pages/TransactionLabPage.tsx';

function RouteView() {
  const { route } = useApp();

  switch (route) {
    case '/dashboard':
      return <DashboardPage />;
    case '/database-explorer':
      return <DatabaseExplorerPage />;
    case '/inventory':
      return <InventoryPage />;
    case '/sales':
      return <SalesPage />;
    case '/sql-playground':
      return <SqlPlaygroundPage />;
    case '/dbms-lab':
      return <DbmsLabPage />;
    case '/transaction-lab':
      return <TransactionLabPage />;
    case '/security':
      return <SecurityPage />;
    case '/reports':
      return <ReportsPage />;
    case '/documentation':
      return <DocumentationPage />;
    case '/competition-demo':
      return <CompetitionDemoPage />;
    case '/competition-rubric':
      return <RubricPage />;
    case '/testing':
      return <TestingPage />;
    default:
      return <DashboardPage />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <AppShell>
        <RouteView />
      </AppShell>
    </AppProvider>
  );
}
