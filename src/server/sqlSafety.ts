export interface SqlValidationResult {
  valid: boolean;
  reason?: string;
  normalizedSql: string;
}

const FORBIDDEN_KEYWORDS = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'DROP',
  'ALTER',
  'TRUNCATE',
  'CREATE',
  'REPLACE',
  'GRANT',
  'REVOKE',
  'COPY',
  'CALL',
  'DO',
  'EXECUTE',
  'VACUUM',
  'ANALYZE',
  'CLUSTER',
  'LOCK',
  'SET',
  'RESET',
  'COMMENT',
  'SECURITY',
];

const FORBIDDEN_SENSITIVE_IDENTIFIERS = [
  'password_hash',
  'hashed_password',
  'pg_shadow',
  'pg_authid',
];

function stripSqlCommentsAndStrings(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'([^']|'')*'/g, "''");
}

export function validateReadOnlySql(rawSql: string): SqlValidationResult {
  const trimmed = rawSql.trim().replace(/;+\s*$/, '');
  if (!trimmed) {
    return { valid: false, reason: 'SQL query cannot be empty.', normalizedSql: '' };
  }

  if (trimmed.length > 5000) {
    return { valid: false, reason: 'Query exceeds maximum length of 5,000 characters.', normalizedSql: trimmed };
  }

  const stripped = stripSqlCommentsAndStrings(trimmed);

  if (stripped.includes(';')) {
    return {
      valid: false,
      reason: 'Multiple SQL statements are not allowed in the playground. Execute one statement at a time.',
      normalizedSql: trimmed,
    };
  }

  if (!/^\s*(SELECT|WITH|EXPLAIN)\b/i.test(stripped)) {
    return {
      valid: false,
      reason:
        'Public SQL Playground only executes read-only SELECT, WITH (CTE), or EXPLAIN queries. Use the Controlled CRUD Templates to demonstrate INSERT/UPDATE/DELETE safely inside a rolled-back transaction.',
      normalizedSql: trimmed,
    };
  }

  for (const kw of FORBIDDEN_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, 'i');
    if (regex.test(stripped)) {
      return {
        valid: false,
        reason: `Keyword "${kw}" is restricted in the interactive editor to protect production data. Use the Controlled CRUD Demo presets instead.`,
        normalizedSql: trimmed,
      };
    }
  }

  const lowerStripped = stripped.toLowerCase();
  for (const ident of FORBIDDEN_SENSITIVE_IDENTIFIERS) {
    if (lowerStripped.includes(ident)) {
      return {
        valid: false,
        reason: `Access to sensitive column or catalog "${ident}" is blocked for security.`,
        normalizedSql: trimmed,
      };
    }
  }

  if (/\bfrom\s+(public\.)?users\b/i.test(stripped) && /\bselect\s+\*/i.test(stripped)) {
    return {
      valid: false,
      reason:
        'Querying SELECT * from users is restricted to prevent credential hash exposure. Explicitly project non-sensitive columns (e.g. user_id, full_name, email, role_id, store_id).',
      normalizedSql: trimmed,
    };
  }

  return { valid: true, normalizedSql: trimmed };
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

export const SQL_PRESETS: SqlPreset[] = [
  {
    id: 'select-products',
    category: 'SELECT',
    title: 'Active Product Catalog',
    description: 'Retrieve active products ordered by ID with pricing and barcode columns.',
    sql: `SELECT product_id, product_name, barcode, unit_price, unit_cost, category_id, store_id
FROM products
WHERE is_active = true
ORDER BY product_id
LIMIT 20;`,
    concept: 'Basic projection, WHERE filtering, sorting (ORDER BY), and pagination (LIMIT).',
  },
  {
    id: 'select-customers',
    category: 'SELECT',
    title: 'Customer Directory',
    description: 'List registered retail customers with demographic attributes across stores.',
    sql: `SELECT customer_id, customer_name, age, gender, store_id
FROM customers
ORDER BY customer_id
LIMIT 20;`,
    concept: 'Filtering and projecting customer entity attributes.',
  },
  {
    id: 'join-products-categories',
    category: 'JOIN',
    title: 'Products Joined with Categories',
    description: 'Composite foreign key JOIN between products and categories on (category_id, store_id).',
    sql: `SELECT p.product_id, p.product_name, c.category_name,
       st.store_name, p.unit_price, p.barcode
FROM products p
INNER JOIN categories c
  ON c.category_id = p.category_id AND c.store_id = p.store_id
INNER JOIN stores st
  ON st.store_id = p.store_id
ORDER BY st.store_name, c.category_name, p.product_name
LIMIT 25;`,
    concept: 'Composite foreign-key equi-join resolving category & store hierarchy.',
  },
  {
    id: 'join-sales-customers-orders',
    category: 'JOIN',
    title: 'Sales Joined with Orders, Customers & Stores',
    description: 'Multi-table join connecting sales headers to order line totals, customers, and stores.',
    sql: `SELECT s.sale_id, st.store_name,
       COALESCE(c.customer_name, 'Walk-in') AS customer_name,
       s.payment_mode, COUNT(o.transaction_id) AS line_items,
       COALESCE(SUM(o.total_price), 0) AS sale_total,
       s.created_at
FROM sales s
INNER JOIN stores st ON st.store_id = s.store_id
LEFT JOIN customers c ON c.customer_id = s.customer_id AND c.store_id = s.store_id
LEFT JOIN orders o ON o.sale_id = s.sale_id AND o.store_id = s.store_id
GROUP BY s.sale_id, st.store_name, c.customer_name, s.payment_mode, s.created_at
ORDER BY s.created_at DESC
LIMIT 25;`,
    concept: 'Multi-table INNER and LEFT JOINs combined with grouped order line aggregation.',
  },
  {
    id: 'join-products-inventory',
    category: 'JOIN',
    title: 'Multi-Store Inventory Levels',
    description: 'Inspect store-specific stock_qty and reorder_level via inventory.',
    sql: `SELECT st.store_name, p.product_name, p.barcode,
       i.stock_qty, i.reorder_level, i.last_updated
FROM inventory i
INNER JOIN stores st ON st.store_id = i.store_id
INNER JOIN products p ON p.product_id = i.product_id AND p.store_id = i.store_id
ORDER BY i.stock_qty ASC
LIMIT 30;`,
    concept: 'Joining stores and products through the inventory entity using composite keys.',
  },
  {
    id: 'join-po-suppliers',
    category: 'JOIN',
    title: 'Purchase Orders & Suppliers',
    description: 'Track replenishment orders joined with supplier contacts and stores.',
    sql: `SELECT po.po_id, sup.supplier_name, st.store_name,
       po.status, po.created_at, po.received_at
FROM purchase_orders po
INNER JOIN suppliers sup ON sup.supplier_id = po.supplier_id AND sup.store_id = po.store_id
INNER JOIN stores st ON st.store_id = po.store_id
ORDER BY po.po_id DESC
LIMIT 20;`,
    concept: 'Supply-chain composite foreign key traversal across suppliers, purchase_orders, and stores.',
  },
  {
    id: 'agg-store-revenue',
    category: 'Aggregation',
    title: 'Revenue & Order Count by Store (GROUP BY + HAVING)',
    description: 'Aggregate delivered order revenue, order count, and average value per store.',
    sql: `SELECT st.store_id, st.store_name,
       COUNT(o.transaction_id) AS order_lines,
       COALESCE(SUM(o.total_price) FILTER (WHERE o.status = 'delivered'), 0) AS delivered_revenue,
       ROUND(COALESCE(AVG(o.total_price) FILTER (WHERE o.status = 'delivered'), 0), 2) AS avg_line_value
FROM stores st
LEFT JOIN orders o ON o.store_id = st.store_id
GROUP BY st.store_id, st.store_name
HAVING COUNT(o.transaction_id) >= 0
ORDER BY delivered_revenue DESC;`,
    concept: 'Aggregate functions (COUNT, SUM FILTER, AVG), GROUP BY grouping, and HAVING clause.',
  },
  {
    id: 'subquery-above-avg',
    category: 'Subqueries',
    title: 'Orders Above Global Average (Scalar Subquery)',
    description: 'Find order lines whose total_price exceeds the average delivered order value.',
    sql: `SELECT o.transaction_id, o.sale_id, o.store_id, o.product_id,
       o.quantity, o.total_price, o.status, o.purchase_date
FROM orders o
WHERE o.total_price > (
  SELECT AVG(total_price) FROM orders WHERE status = 'delivered'
)
ORDER BY o.total_price DESC
LIMIT 20;`,
    concept: 'Uncorrelated scalar subquery in WHERE clause comparing against global AVG.',
  },
  {
    id: 'subquery-low-stock-exists',
    category: 'Subqueries',
    title: 'Products Below Reorder Level (EXISTS)',
    description: 'Correlated EXISTS subquery checking inventory stock_qty <= reorder_level.',
    sql: `SELECT p.product_id, p.product_name, p.store_id, p.unit_price
FROM products p
WHERE EXISTS (
  SELECT 1
  FROM inventory i
  WHERE i.product_id = p.product_id
    AND i.store_id = p.store_id
    AND i.stock_qty <= i.reorder_level
)
ORDER BY p.product_name
LIMIT 30;`,
    concept: 'Correlated EXISTS semi-join for efficient presence testing.',
  },
  {
    id: 'views-overview',
    category: 'Views',
    title: 'Query Existing Business Views (v_overview & v_revenue_by_category)',
    description: 'Query live pre-built PostgreSQL analytics views in the public schema.',
    sql: `SELECT * FROM v_overview;`,
    concept: 'Virtual tables stored as reusable SQL queries in PostgreSQL.',
  },
  {
    id: 'views-catalog',
    category: 'Views',
    title: 'List All 15 Public Database Views',
    description: 'Inspect all available PostgreSQL views in information_schema.views.',
    sql: `SELECT table_name AS view_name, is_updatable
FROM information_schema.views
WHERE table_schema = 'public'
ORDER BY table_name;`,
    concept: 'PostgreSQL data dictionary inspection for stored views.',
  },
  {
    id: 'adv-cte-window',
    category: 'Advanced',
    title: 'Store Revenue Ranking (CTE + Window Function)',
    description: 'Use a Common Table Expression and RANK() OVER window function.',
    sql: `WITH store_totals AS (
  SELECT st.store_id, st.store_name,
         COALESCE(SUM(o.total_price) FILTER (WHERE o.status = 'delivered'), 0) AS revenue,
         COUNT(DISTINCT o.sale_id) AS sale_count
  FROM stores st
  LEFT JOIN orders o ON o.store_id = st.store_id
  GROUP BY st.store_id, st.store_name
)
SELECT store_name, sale_count, revenue,
       RANK() OVER (ORDER BY revenue DESC) AS revenue_rank
FROM store_totals;`,
    concept: 'WITH Common Table Expression paired with analytic RANK() OVER window function.',
  },
  {
    id: 'crud-insert-demo',
    category: 'CRUD',
    title: 'Controlled INSERT (Sandboxed Rollback)',
    description: 'Inserts a temporary category row with RETURNING * and immediately rolls back.',
    sql: `-- Executed inside BEGIN ... ROLLBACK so production data stays untouched
INSERT INTO categories (category_id, category_name, store_id)
VALUES (99999, 'COMP351 Demo Category', (SELECT MIN(store_id) FROM stores))
RETURNING *;`,
    isControlledCrudDemo: true,
    concept: 'DML INSERT with RETURNING clause inside an atomic rolled-back transaction.',
  },
  {
    id: 'crud-update-demo',
    category: 'CRUD',
    title: 'Controlled UPDATE (Sandboxed Rollback)',
    description: 'Demonstrates a price preview update on 1 product, then rolls back cleanly.',
    sql: `-- Executed inside BEGIN ... ROLLBACK so production prices remain unchanged
UPDATE products
SET unit_price = ROUND(unit_price * 1.05, 2)
WHERE product_id = (SELECT MIN(product_id) FROM products)
  AND store_id = (SELECT MIN(store_id) FROM stores)
RETURNING product_id, store_id, product_name, unit_price;`,
    isControlledCrudDemo: true,
    concept: 'DML UPDATE using subquery predicates and RETURNING verification inside ROLLBACK.',
  },
  {
    id: 'crud-delete-demo',
    category: 'CRUD',
    title: 'Controlled DELETE (Sandboxed Rollback)',
    description: 'Demonstrates safe conditional DELETE on a scratch category inside ROLLBACK.',
    sql: `-- Inserts and deletes a scratch row inside a single rolled-back transaction
DELETE FROM categories
WHERE category_name = 'COMP351 Scratch Category'
RETURNING *;`,
    isControlledCrudDemo: true,
    concept: 'DML DELETE with referential integrity protection and transactional rollback.',
  },
];
