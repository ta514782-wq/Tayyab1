export interface TableGuide {
  name: string;
  domain: 'Core Retail' | 'Access & Security' | 'Supply Chain' | 'Auditing';
  description: string;
  logicalRelations?: string[];
}

export const EXPECTED_TABLES: TableGuide[] = [
  {
    name: 'stores',
    domain: 'Core Retail',
    description: 'Physical retail branch locations. Root tenant entity isolating inventory, staff, sales, and purchase orders via store_id.',
  },
  {
    name: 'roles',
    domain: 'Access & Security',
    description: 'Normalized RBAC role definitions (e.g. Admin, Store Manager, Cashier) governing permitted API actions.',
  },
  {
    name: 'role_dashboards',
    domain: 'Access & Security',
    description: 'Maps each role to authorized dashboard widgets and operational modules.',
  },
  {
    name: 'users',
    domain: 'Access & Security',
    description: 'System operators linked to a role_id and optional store_id, storing securely hashed credentials.',
  },
  {
    name: 'categories',
    domain: 'Core Retail',
    description: 'Normalized product taxonomy eliminating category name redundancy in products (3NF).',
  },
  {
    name: 'products',
    domain: 'Core Retail',
    description: 'Master product catalog storing SKU, barcode, unit price, category reference, and primary supplier.',
  },
  {
    name: 'customers',
    domain: 'Core Retail',
    description: 'Retail customer profiles used for point-of-sale attribution and lifetime value analytics.',
  },
  {
    name: 'sales',
    domain: 'Core Retail',
    description: 'Transaction header records capturing store, customer, operator, payment method, total amount, and timestamp.',
  },
  {
    name: 'orders',
    domain: 'Core Retail',
    description: 'Sale line items and fulfillment status (Delivered, Cancelled, Returned) referencing sales and products.',
  },
  {
    name: 'inventory',
    domain: 'Core Retail',
    description: 'Associative junction entity resolving the M:N relationship between stores and products with stock quantity and reorder thresholds.',
  },
  {
    name: 'stock_movements',
    domain: 'Core Retail',
    description: 'Immutable ledger of every stock increment or deduction (sale, restock, purchase receipt, adjustment).',
  },
  {
    name: 'suppliers',
    domain: 'Supply Chain',
    description: 'Vendor directory for wholesale procurement and replenishment.',
  },
  {
    name: 'purchase_orders',
    domain: 'Supply Chain',
    description: 'Procurement order headers linking suppliers to destination stores with order status.',
  },
  {
    name: 'purchase_order_items',
    domain: 'Supply Chain',
    description: 'Line items belonging to each purchase order specifying ordered quantities and unit costs.',
  },
  {
    name: 'audit_log',
    domain: 'Auditing',
    description: 'Security and accountability trail logging logins, product mutations, sales, and inventory restocks.',
  },
];

export const TABLE_POSITIONS: Record<string, { x: number; y: number }> = {
  roles: { x: 40, y: 40 },
  role_dashboards: { x: 40, y: 220 },
  users: { x: 290, y: 40 },
  stores: { x: 540, y: 40 },
  audit_log: { x: 290, y: 220 },
  categories: { x: 40, y: 410 },
  suppliers: { x: 290, y: 410 },
  products: { x: 540, y: 310 },
  inventory: { x: 800, y: 180 },
  stock_movements: { x: 1050, y: 180 },
  customers: { x: 800, y: 40 },
  sales: { x: 1050, y: 40 },
  orders: { x: 1050, y: 360 },
  purchase_orders: { x: 540, y: 520 },
  purchase_order_items: { x: 800, y: 520 },
};
