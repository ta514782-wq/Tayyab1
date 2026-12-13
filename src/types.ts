export type AppRoute =
  | '/dashboard'
  | '/database-explorer'
  | '/inventory'
  | '/sales'
  | '/sql-playground'
  | '/dbms-lab'
  | '/transaction-lab'
  | '/security'
  | '/reports'
  | '/documentation'
  | '/competition-demo'
  | '/competition-rubric'
  | '/testing';

export interface DbHealth {
  configured: boolean;
  connected: boolean;
  database: string | null;
  serverVersion: string | null;
  latencyMs: number | null;
  tableCount: number;
  hasFnPlaceSale: boolean;
  error: string | null;
}

export interface AuthUser {
  userId: number | string;
  username: string;
  email: string | null;
  fullName: string | null;
  roleId: number | string | null;
  roleName: string;
  storeId: number | string | null;
  storeName: string | null;
}

export interface IntrospectedColumn {
  name: string;
  dataType: string;
  udtName: string;
  isNullable: boolean;
  defaultValue: string | null;
  maxLength: number | null;
  isPrimaryKey: boolean;
  isUnique: boolean;
}

export interface IntrospectedForeignKey {
  constraintName: string;
  columnName: string;
  referencedTable: string;
  referencedColumn: string;
  onUpdate: string;
  onDelete: string;
}

export interface IntrospectedTable {
  name: string;
  rowCount: number;
  rlsEnabled: boolean;
  columns: IntrospectedColumn[];
  primaryKeys: string[];
  foreignKeys: IntrospectedForeignKey[];
  uniqueConstraints: { constraintName: string; columns: string[] }[];
  checkConstraints: { constraintName: string; checkClause: string }[];
  indexes: { indexName: string; indexDef: string }[];
}

export interface SchemaIntrospection {
  tables: IntrospectedTable[];
  views: { name: string; definition: string }[];
  functions: {
    name: string;
    arguments: string;
    returnType: string;
    language: string;
    definition: string;
  }[];
  triggers: {
    triggerName: string;
    tableName: string;
    timing: string;
    event: string;
    statement: string;
  }[];
  inspectedAt: string;
}

export interface DashboardData {
  kpis: {
    totalSales: number;
    totalRevenue: number;
    deliveredOrders: number;
    cancelledOrders: number;
    returnedOrders: number;
    totalCustomers: number;
    totalProducts: number;
    totalStores: number;
    totalInventoryQty: number;
    lowStockProducts: number;
    bestProduct: string | null;
    bestCategory: string | null;
  };
  charts: {
    revenueTrend: { day: string; revenue: number; salesCount: number }[];
    salesByCategory: { category: string; revenue: number; units: number }[];
    salesByStore: { store: string; revenue: number; salesCount: number }[];
    paymentMethods: { method: string; count: number; revenue: number }[];
    topProducts: { product: string; units: number; revenue: number }[];
    orderStatuses: { status: string; count: number }[];
    inventoryAnalysis: { store: string; healthySkus: number; lowStockSkus: number; totalUnits: number }[];
    salesTimeAnalysis: { hour: string; salesCount: number; revenue: number }[];
  };
}

export interface ProductItem {
  product_id: number;
  product_name: string;
  sku: string | null;
  barcode: string | null;
  unit_price: number;
  category_id: number | null;
  store_id?: number | null;
  supplier_id: number | null;
  category_name: string | null;
  stock_quantity: number;
  reorder_level: number;
  store_inventory: {
    product_id: number;
    store_id: number;
    store_name: string;
    quantity: number;
    reorder_level: number;
  }[];
}

export interface SqlPreset {
  id: string;
  category: 'SELECT' | 'CRUD' | 'JOIN' | 'Aggregation' | 'Subqueries' | 'Views' | 'Advanced';
  title: string;
  description: string;
  sql: string;
  isControlledCrudDemo?: boolean;
  concept: string;
}

export interface QaTestResult {
  id: string;
  category: string;
  testCase: string;
  expectedResult: string;
  actualResult: string;
  status: 'Passed' | 'Failed' | 'Blocked';
  notes: string;
}
