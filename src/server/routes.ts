import { Router, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { dbQuery, getDbHealth, isDbConfigured, withTransaction } from './db.ts';
import {
  getTableColumnSet,
  introspectSchema,
  isSensitiveColumn,
  pickColumn,
} from './introspect.ts';
import {
  attachAuth,
  authenticateUser,
  requireWriteRole,
  signToken,
  type AuthenticatedRequest,
} from './auth.ts';
import { SQL_PRESETS, validateReadOnlySql } from './sqlSafety.ts';

export const apiRouter = Router();

apiRouter.use(attachAuth);

function requireDbReady(res: Response): boolean {
  if (!isDbConfigured()) {
    res.status(503).json({
      error:
        'DATABASE_URL is not configured. Please add your Neon PostgreSQL connection string in server environment secrets.',
      code: 'DB_NOT_CONFIGURED',
    });
    return false;
  }
  return true;
}

async function writeAuditLog(
  clientOrQuery: { query: typeof dbQuery },
  params: {
    userId?: number | string | null;
    storeId?: number | string | null;
    action: string;
    tableName: string;
    recordId?: string | number | null;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    const cols = await getTableColumnSet('audit_log');
    if (cols.size === 0) return;

    const colNames: string[] = [];
    const values: unknown[] = [];
    const pushVal = (candidates: string[], val: unknown) => {
      const col = pickColumn(cols, candidates);
      if (col && val !== undefined) {
        colNames.push(`"${col}"`);
        values.push(val);
      }
    };

    pushVal(['user_id', 'actor_id'], params.userId ?? null);
    pushVal(['store_id'], params.storeId ?? null);
    pushVal(['action', 'event_type', 'operation'], params.action);
    pushVal(['table_name', 'entity_name', 'resource'], params.tableName);
    pushVal(['record_id', 'entity_id', 'target_id'], params.recordId != null ? String(params.recordId) : null);
    pushVal(['details', 'new_values', 'metadata', 'description'], JSON.stringify(params.details ?? {}));

    if (colNames.length === 0) return;
    const placeholders = values.map((_, idx) => `$${idx + 1}`).join(', ');
    await clientOrQuery.query(
      `INSERT INTO public.audit_log (${colNames.join(', ')}) VALUES (${placeholders})`,
      values
    );
  } catch {
    // Do not break business operation if audit log schema differs
  }
}

// ---------------------------------------------------------------------------
// 1. Health & Schema Introspection
// ---------------------------------------------------------------------------
apiRouter.get('/health', async (_req, res) => {
  const health = await getDbHealth();
  res.status(health.connected ? 200 : 503).json(health);
});

apiRouter.get('/schema', async (_req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const schema = await introspectSchema();
    res.json(schema);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to inspect PostgreSQL schema.',
    });
  }
});

apiRouter.get('/schema/sample/:table', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const tableName = String(req.params.table || '').trim();
    const existsRes = await dbQuery<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`,
      [tableName]
    );
    if (existsRes.rows.length === 0) {
      res.status(404).json({ error: `Table "${tableName}" does not exist in public schema.` });
      return;
    }

    const cols = await getTableColumnSet(tableName);
    const safeCols = Array.from(cols)
      .filter((c) => !isSensitiveColumn(c))
      .map((c) => `"${c.replace(/"/g, '""')}"`);

    if (safeCols.length === 0) {
      res.json({ table: tableName, columns: [], rows: [], redactedColumns: Array.from(cols) });
      return;
    }

    const safeTable = `"${tableName.replace(/"/g, '""')}"`;
    const sampleRes = await dbQuery(`SELECT ${safeCols.join(', ')} FROM public.${safeTable} LIMIT 12`);
    const redactedColumns = Array.from(cols).filter((c) => isSensitiveColumn(c));

    res.json({
      table: tableName,
      columns: Array.from(cols).filter((c) => !isSensitiveColumn(c)),
      redactedColumns,
      rows: sampleRes.rows,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to fetch table sample records.',
    });
  }
});

// ---------------------------------------------------------------------------
// 2. Authentication & Security
// ---------------------------------------------------------------------------
apiRouter.post('/auth/login', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const { identifier, email, username, password } = req.body ?? {};
    const loginId = String(identifier || email || username || '').trim();
    const pass = String(password || '');
    if (!loginId || !pass) {
      res.status(400).json({ error: 'Email/name and password are required.' });
      return;
    }

    const authResult = await authenticateUser(loginId, pass);
    if (!authResult.user) {
      await writeAuditLog({ query: dbQuery }, {
        action: 'LOGIN_FAILED',
        tableName: 'users',
        details: { identifier: loginId, reason: authResult.error },
      });
      res.status(401).json({ error: authResult.error || 'Authentication failed.' });
      return;
    }

    const token = signToken(authResult.user);
    await writeAuditLog({ query: dbQuery }, {
      userId: authResult.user.userId,
      storeId: authResult.user.storeId,
      action: 'LOGIN_SUCCESS',
      tableName: 'users',
      recordId: authResult.user.userId,
      details: { role: authResult.user.roleName },
    });

    res.json({ token, user: authResult.user });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Authentication error.',
    });
  }
});

apiRouter.get('/auth/me', (req: AuthenticatedRequest, res) => {
  if (!req.user) {
    res.status(401).json({ authenticated: false, user: null });
    return;
  }
  res.json({ authenticated: true, user: req.user });
});

apiRouter.post('/auth/bootstrap', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const userCols = await getTableColumnSet('users');
    if (userCols.size === 0) {
      res.status(400).json({ error: 'users table not found in database.' });
      return;
    }
    const countRes = await dbQuery<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.users`);
    if (Number(countRes.rows[0]?.cnt ?? 0) > 0) {
      res.status(403).json({
        error: 'Bootstrap is locked because user accounts already exist. Please sign in with an existing account.',
      });
      return;
    }

    const { username, email, password, fullName } = req.body ?? {};
    if (!email || !password || String(password).length < 8) {
      res.status(400).json({ error: 'Email and password (minimum 8 characters) are required.' });
      return;
    }

    const hashed = bcrypt.hashSync(String(password), 10);
    const roleCols = await getTableColumnSet('roles');
    let adminRoleId: unknown = null;
    if (roleCols.size > 0) {
      const rPk = pickColumn(roleCols, ['role_id', 'id']) ?? 'role_id';
      const rRes = await dbQuery<Record<string, unknown>>(
        `SELECT "${rPk}" AS rid FROM public.roles ORDER BY "${rPk}" ASC LIMIT 1`
      );
      adminRoleId = rRes.rows[0]?.rid ?? null;
    }

    const fields: string[] = [];
    const vals: unknown[] = [];
    const add = (candidates: string[], val: unknown) => {
      const c = pickColumn(userCols, candidates);
      if (c && val !== undefined) {
        fields.push(`"${c}"`);
        vals.push(val);
      }
    };
    if (username) add(['username', 'user_name'], String(username).trim());
    add(['email', 'user_email'], String(email).trim());
    add(['full_name', 'name'], fullName ? String(fullName).trim() : String(username || email).trim());
    add(['password_hash', 'password'], hashed);
    if (adminRoleId !== null) add(['role_id'], adminRoleId);

    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
    await dbQuery(`INSERT INTO public.users (${fields.join(', ')}) VALUES (${placeholders})`, vals);

    const authResult = await authenticateUser(String(email).trim(), String(password));
    if (!authResult.user) {
      res.status(201).json({ created: true });
      return;
    }
    const token = signToken(authResult.user);
    res.status(201).json({ token, user: authResult.user });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to bootstrap admin account.' });
  }
});

apiRouter.get('/security/overview', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const [rolesCols, rdCols, auditCols, userCountRes, rlsRes] = await Promise.all([
      getTableColumnSet('roles'),
      getTableColumnSet('role_dashboards'),
      getTableColumnSet('audit_log'),
      dbQuery<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.users`).catch(() => ({ rows: [{ cnt: '0' }] })),
      dbQuery<{ relname: string; relrowsecurity: boolean }>(`
        SELECT c.relname, c.relrowsecurity
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY c.relname
      `),
    ]);

    const roles = rolesCols.size > 0
      ? (await dbQuery(`SELECT * FROM public.roles ORDER BY 1`)).rows
      : [];
    const roleDashboards = rdCols.size > 0
      ? (await dbQuery(`SELECT * FROM public.role_dashboards ORDER BY 1`)).rows
      : [];

    const limit = Math.min(50, Math.max(5, Number(req.query.limit || 25)));
    const actionFilter = String(req.query.action || '').trim();
    const actionCol = pickColumn(auditCols, ['action', 'event_type', 'operation']);

    let auditLogs: Record<string, unknown>[] = [];
    if (auditCols.size > 0) {
      const orderCol = pickColumn(auditCols, ['created_at', 'logged_at', 'timestamp', 'audit_id', 'id']) ?? '1';
      if (actionFilter && actionCol) {
        const resLogs = await dbQuery(
          `SELECT * FROM public.audit_log WHERE LOWER("${actionCol}"::text) LIKE LOWER($1) ORDER BY "${orderCol}" DESC LIMIT $2`,
          [`%${actionFilter}%`, limit]
        );
        auditLogs = resLogs.rows;
      } else {
        const resLogs = await dbQuery(
          `SELECT * FROM public.audit_log ORDER BY "${orderCol}" DESC LIMIT $1`,
          [limit]
        );
        auditLogs = resLogs.rows;
      }
    }

    const rlsTables = rlsRes.rows.map((r) => ({ table: r.relname, rlsEnabled: r.relrowsecurity }));
    const anyRlsEnabled = rlsTables.some((t) => t.rlsEnabled);

    res.json({
      userCount: Number(userCountRes.rows[0]?.cnt ?? 0),
      roles,
      roleDashboards,
      auditLogs,
      rlsSummary: {
        anyRlsEnabled,
        tables: rlsTables,
        isolationMechanism: anyRlsEnabled
          ? 'PostgreSQL Row-Level Security (RLS) policies + Backend RBAC'
          : 'API-level JWT Role/Store authorization checks + Composite Foreign Keys (store_id) (PostgreSQL RLS is not enabled on public tables)',
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load security overview.' });
  }
});

// ---------------------------------------------------------------------------
// 3. Lookups (Stores, Categories, Suppliers, Customers)
// ---------------------------------------------------------------------------
apiRouter.get('/stores', async (_req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const r = await dbQuery(`SELECT * FROM public.stores ORDER BY 1`);
    res.json({ stores: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load stores.' });
  }
});

apiRouter.get('/categories', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;
    const cols = await getTableColumnSet('categories');
    if (storeId && !Number.isNaN(storeId) && cols.has('store_id')) {
      const r = await dbQuery(`SELECT * FROM public.categories WHERE store_id = $1 ORDER BY 1`, [storeId]);
      res.json({ categories: r.rows });
      return;
    }
    const r = await dbQuery(`SELECT * FROM public.categories ORDER BY 1`);
    res.json({ categories: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load categories.' });
  }
});

apiRouter.post('/categories', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const cols = await getTableColumnSet('categories');
    const nameCol = pickColumn(cols, ['category_name', 'name', 'title']);
    const name = String(req.body?.category_name || req.body?.name || '').trim();
    const storeId = req.body?.store_id ? Number(req.body.store_id) : (req.user?.storeId ? Number(req.user.storeId) : 1);
    if (!name || !nameCol) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    const insertCols = [`"${nameCol}"`];
    const insertVals: unknown[] = [name];
    if (cols.has('store_id')) {
      insertCols.push('"store_id"');
      insertVals.push(storeId);
    }
    const idCol = pickColumn(cols, ['category_id', 'id']);
    const colInfo = idCol
      ? await dbQuery<{ column_default: string | null }>(
          `SELECT column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='categories' AND column_name=$1`,
          [idCol]
        )
      : { rows: [] };
    if (idCol && !colInfo.rows[0]?.column_default) {
      const maxRes = await dbQuery<{ next_id: number }>(
        `SELECT COALESCE(MAX("${idCol}"), 0) + 1 AS next_id FROM public.categories`
      );
      insertCols.push(`"${idCol}"`);
      insertVals.push(Number(maxRes.rows[0]?.next_id ?? 1));
    }

    const placeholders = insertVals.map((_, i) => `$${i + 1}`).join(', ');
    const result = await dbQuery(
      `INSERT INTO public.categories (${insertCols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
      insertVals
    );
    await writeAuditLog({ query: dbQuery }, {
      userId: req.user?.userId,
      storeId,
      action: 'CREATE_CATEGORY',
      tableName: 'categories',
      details: { name },
    });
    res.status(201).json({ category: result.rows[0] });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create category.' });
  }
});

apiRouter.get('/suppliers', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;
    const cols = await getTableColumnSet('suppliers');
    if (storeId && !Number.isNaN(storeId) && cols.has('store_id')) {
      const r = await dbQuery(`SELECT * FROM public.suppliers WHERE store_id = $1 ORDER BY 1`, [storeId]);
      res.json({ suppliers: r.rows });
      return;
    }
    const r = await dbQuery(`SELECT * FROM public.suppliers ORDER BY 1`);
    res.json({ suppliers: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load suppliers.' });
  }
});

apiRouter.post('/suppliers', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const cols = await getTableColumnSet('suppliers');
    const nameCol = pickColumn(cols, ['supplier_name', 'name', 'company_name']);
    const name = String(req.body?.supplier_name || req.body?.name || '').trim();
    const storeId = req.body?.store_id ? Number(req.body.store_id) : (req.user?.storeId ? Number(req.user.storeId) : 1);
    if (!name || !nameCol) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }

    const fields = [`"${nameCol}"`];
    const vals: unknown[] = [name];
    const addOpt = (candidates: string[], val: unknown) => {
      const c = pickColumn(cols, candidates);
      if (c && val !== undefined && String(val).trim() !== '') {
        fields.push(`"${c}"`);
        vals.push(String(val).trim());
      }
    };
    if (cols.has('store_id')) {
      fields.push('"store_id"');
      vals.push(storeId);
    }
    addOpt(['city'], req.body?.city);
    addOpt(['contact_name', 'contact_person'], req.body?.contact_name);
    addOpt(['email', 'contact_email'], req.body?.email);
    addOpt(['phone', 'contact_phone'], req.body?.phone);
    addOpt(['address'], req.body?.address);

    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
    const result = await dbQuery(
      `INSERT INTO public.suppliers (${fields.join(', ')}) VALUES (${placeholders}) RETURNING *`,
      vals
    );
    await writeAuditLog({ query: dbQuery }, {
      userId: req.user?.userId,
      storeId,
      action: 'CREATE_SUPPLIER',
      tableName: 'suppliers',
      details: { name },
    });
    res.status(201).json({ supplier: result.rows[0] });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create supplier.' });
  }
});

apiRouter.get('/customers', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;
    const cols = await getTableColumnSet('customers');
    if (storeId && !Number.isNaN(storeId) && cols.has('store_id')) {
      const r = await dbQuery(`SELECT * FROM public.customers WHERE store_id = $1 ORDER BY 1 LIMIT 200`, [storeId]);
      res.json({ customers: r.rows });
      return;
    }
    const r = await dbQuery(`SELECT * FROM public.customers ORDER BY 1 LIMIT 200`);
    res.json({ customers: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load customers.' });
  }
});

// ---------------------------------------------------------------------------
// 4. Live Analytics Dashboard (handles orders.total_price & sales headers)
// ---------------------------------------------------------------------------
apiRouter.get('/dashboard', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const fromDate = req.query.from ? String(req.query.from) : null;
    const toDate = req.query.to ? String(req.query.to) : null;

    const [
      salesCols,
      ordersCols,
      prodCols,
      catCols,
      storeCols,
      invCols,
      custCols,
    ] = await Promise.all([
      getTableColumnSet('sales'),
      getTableColumnSet('orders'),
      getTableColumnSet('products'),
      getTableColumnSet('categories'),
      getTableColumnSet('stores'),
      getTableColumnSet('inventory'),
      getTableColumnSet('customers'),
    ]);

    const sPk = pickColumn(salesCols, ['sale_id', 'id']) ?? 'sale_id';
    const sDate = pickColumn(salesCols, ['sale_date', 'created_at', 'order_date']) ?? 'created_at';
    const sTotal = pickColumn(salesCols, ['total_amount', 'total', 'amount', 'grand_total']);
    const sPay = pickColumn(salesCols, ['payment_mode', 'payment_method', 'payment_type']);

    const oSale = pickColumn(ordersCols, ['sale_id']) ?? 'sale_id';
    const oProd = pickColumn(ordersCols, ['product_id']) ?? 'product_id';
    const oQty = pickColumn(ordersCols, ['quantity', 'qty']) ?? 'quantity';
    const oTotal = pickColumn(ordersCols, ['total_price', 'subtotal', 'line_total', 'unit_price', 'price']);
    const oDate = pickColumn(ordersCols, ['purchase_date', 'created_at', 'order_date']);
    const oTime = pickColumn(ordersCols, ['purchase_time']);
    const oPay = pickColumn(ordersCols, ['payment_mode', 'payment_method']);
    const oStatus = pickColumn(ordersCols, ['status', 'order_status', 'delivery_status']);

    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const pName = pickColumn(prodCols, ['product_name', 'name', 'title']) ?? 'product_name';
    const pCat = pickColumn(prodCols, ['category_id']) ?? 'category_id';
    const pPrice = pickColumn(prodCols, ['unit_price', 'price', 'selling_price']) ?? 'unit_price';

    const cPk = pickColumn(catCols, ['category_id', 'id']) ?? 'category_id';
    const cName = pickColumn(catCols, ['category_name', 'name']) ?? 'category_name';

    const stPk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
    const stName = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';

    const iStore = pickColumn(invCols, ['store_id']) ?? 'store_id';
    const iProd = pickColumn(invCols, ['product_id']) ?? 'product_id';
    const iQty = pickColumn(invCols, ['stock_qty', 'quantity', 'stock_quantity', 'qty_on_hand']) ?? 'stock_qty';
    const iReorder = pickColumn(invCols, ['reorder_level', 'min_stock', 'reorder_point']);

    // Composite join conditions when store_id exists on both tables
    const prodJoinOn = prodCols.has('store_id') && ordersCols.has('store_id')
      ? `p."${pPk}" = o."${oProd}" AND p."store_id" = o."store_id"`
      : `p."${pPk}" = o."${oProd}"`;
    const catJoinOn = catCols.has('store_id') && prodCols.has('store_id')
      ? `c."${cPk}" = p."${pCat}" AND c."store_id" = p."store_id"`
      : `c."${cPk}" = p."${pCat}"`;

    // Order-level filter clause (uses oDate or joined sDate)
    const orderFilters: string[] = [];
    const orderParams: unknown[] = [];
    const dateExpr = oDate ? `o."${oDate}"::date` : `s."${sDate}"::date`;
    if (storeId && !Number.isNaN(storeId)) {
      orderParams.push(storeId);
      orderFilters.push(`o."store_id" = $${orderParams.length}`);
    }
    if (fromDate) {
      orderParams.push(fromDate);
      orderFilters.push(`${dateExpr} >= $${orderParams.length}::date`);
    }
    if (toDate) {
      orderParams.push(toDate);
      orderFilters.push(`${dateExpr} <= $${orderParams.length}::date`);
    }
    if (categoryId && !Number.isNaN(categoryId)) {
      orderParams.push(categoryId);
      orderFilters.push(`p."${pCat}" = $${orderParams.length}`);
    }
    const whereOrders = orderFilters.length > 0 ? `WHERE ${orderFilters.join(' AND ')}` : '';

    const lineAmountExpr = oTotal
      ? (oTotal === 'unit_price' || oTotal === 'price'
          ? `(o."${oQty}" * o."${oTotal}")`
          : `o."${oTotal}"`)
      : `(o."${oQty}" * p."${pPrice}")`;

    const deliveredFilter = oStatus
      ? `LOWER(COALESCE(o."${oStatus}"::text, '')) = 'delivered'`
      : 'TRUE';

    // KPI from orders + sales
    const salesJoinCond = ordersCols.has('store_id') && salesCols.has('store_id')
      ? `s."${sPk}" = o."${oSale}" AND s."store_id" = o."store_id"`
      : `s."${sPk}" = o."${oSale}"`;

    const kpiOrdersRes = await dbQuery<{
      total_sales: string;
      total_revenue: string;
    }>(
      `SELECT
         COUNT(DISTINCT COALESCE(o."${oSale}", 0))::text AS total_sales,
         COALESCE(SUM(${lineAmountExpr}) FILTER (WHERE ${deliveredFilter}), 0)::text AS total_revenue
       FROM public.orders o
       LEFT JOIN public.sales s ON ${salesJoinCond}
       JOIN public.products p ON ${prodJoinOn}
       ${whereOrders}`,
      orderParams
    );

    // If sales table has rows not yet in orders or total_sales from sales header is more direct when unfiltered by category:
    let totalSales = Number(kpiOrdersRes.rows[0]?.total_sales ?? 0);
    let totalRevenue = Number(kpiOrdersRes.rows[0]?.total_revenue ?? 0);

    if (!categoryId && salesCols.size > 0) {
      const sFilters: string[] = [];
      const sParams: unknown[] = [];
      if (storeId && !Number.isNaN(storeId)) {
        sParams.push(storeId);
        sFilters.push(`s."store_id" = $${sParams.length}`);
      }
      if (fromDate) {
        sParams.push(fromDate);
        sFilters.push(`s."${sDate}"::date >= $${sParams.length}::date`);
      }
      if (toDate) {
        sParams.push(toDate);
        sFilters.push(`s."${sDate}"::date <= $${sParams.length}::date`);
      }
      const sWhere = sFilters.length > 0 ? `WHERE ${sFilters.join(' AND ')}` : '';
      const sCntRes = await dbQuery<{ cnt: string; rev: string }>(
        `SELECT COUNT(*)::text AS cnt, ${sTotal ? `COALESCE(SUM(s."${sTotal}"), 0)::text` : `'0'`} AS rev FROM public.sales s ${sWhere}`,
        sParams
      );
      const headerCnt = Number(sCntRes.rows[0]?.cnt ?? 0);
      if (headerCnt > totalSales) totalSales = headerCnt;
      if (sTotal && Number(sCntRes.rows[0]?.rev ?? 0) > totalRevenue) {
        totalRevenue = Number(sCntRes.rows[0]?.rev ?? 0);
      }
    }

    // Order statuses breakdown
    const orderStatsRes = oStatus
      ? await dbQuery<{ status: string; cnt: string }>(
          `SELECT LOWER(COALESCE(o."${oStatus}"::text, 'unknown')) AS status, COUNT(*)::text AS cnt
           FROM public.orders o
           LEFT JOIN public.sales s ON ${salesJoinCond}
           JOIN public.products p ON ${prodJoinOn}
           ${whereOrders}
           GROUP BY LOWER(COALESCE(o."${oStatus}"::text, 'unknown'))`,
          orderParams
        )
      : { rows: [] as { status: string; cnt: string }[] };

    let deliveredOrders = 0;
    let cancelledOrders = 0;
    let returnedOrders = 0;
    for (const r of orderStatsRes.rows) {
      const cnt = Number(r.cnt || 0);
      if (r.status.includes('deliver') || r.status.includes('complet')) deliveredOrders += cnt;
      else if (r.status.includes('cancel')) cancelledOrders += cnt;
      else if (r.status.includes('return')) returnedOrders += cnt;
    }

    const invParams: unknown[] = [];
    const invFilters: string[] = [];
    if (storeId && !Number.isNaN(storeId)) {
      invParams.push(storeId);
      invFilters.push(`i."${iStore}" = $${invParams.length}`);
    }
    if (categoryId && !Number.isNaN(categoryId)) {
      invParams.push(categoryId);
      invFilters.push(`p."${pCat}" = $${invParams.length}`);
    }
    const whereInv = invFilters.length > 0 ? `WHERE ${invFilters.join(' AND ')}` : '';
    const invProdJoinOn = prodCols.has('store_id') && invCols.has('store_id')
      ? `p."${pPk}" = i."${iProd}" AND p."store_id" = i."${iStore}"`
      : `p."${pPk}" = i."${iProd}"`;
    const reorderExpr = iReorder ? `COALESCE(i."${iReorder}", 10)` : '10';

    const [custCntRes, prodCntRes, storeCntRes, invSummaryRes] = await Promise.all([
      custCols.size > 0
        ? dbQuery<{ cnt: string }>(
            storeId && custCols.has('store_id')
              ? `SELECT COUNT(*)::text AS cnt FROM public.customers WHERE store_id = $1`
              : `SELECT COUNT(*)::text AS cnt FROM public.customers`,
            storeId && custCols.has('store_id') ? [storeId] : []
          )
        : Promise.resolve({ rows: [{ cnt: '0' }] }),
      prodCols.size > 0
        ? dbQuery<{ cnt: string }>(
            (() => {
              const pf: string[] = [];
              const pp: unknown[] = [];
              if (storeId && prodCols.has('store_id')) {
                pp.push(storeId);
                pf.push(`store_id = $${pp.length}`);
              }
              if (categoryId) {
                pp.push(categoryId);
                pf.push(`"${pCat}" = $${pp.length}`);
              }
              return {
                text: `SELECT COUNT(*)::text AS cnt FROM public.products ${pf.length ? `WHERE ${pf.join(' AND ')}` : ''}`,
                params: pp,
              };
            })().text,
            (() => {
              const pp: unknown[] = [];
              if (storeId && prodCols.has('store_id')) pp.push(storeId);
              if (categoryId) pp.push(categoryId);
              return pp;
            })()
          )
        : Promise.resolve({ rows: [{ cnt: '0' }] }),
      storeCols.size > 0
        ? dbQuery<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.stores`)
        : Promise.resolve({ rows: [{ cnt: '0' }] }),
      invCols.size > 0
        ? dbQuery<{ total_qty: string; low_stock: string }>(
            `SELECT
               COALESCE(SUM(i."${iQty}"), 0)::text AS total_qty,
               COUNT(*) FILTER (WHERE i."${iQty}" <= ${reorderExpr})::text AS low_stock
             FROM public.inventory i
             JOIN public.products p ON ${invProdJoinOn}
             ${whereInv}`,
            invParams
          )
        : Promise.resolve({ rows: [{ total_qty: '0', low_stock: '0' }] }),
    ]);

    // 1. Revenue trend by day (recent 45 days present in data)
    const revenueTrendRes = await dbQuery<{ day: string; revenue: string; sales_count: string }>(
      `SELECT TO_CHAR(${dateExpr}, 'YYYY-MM-DD') AS day,
              COALESCE(SUM(${lineAmountExpr}) FILTER (WHERE ${deliveredFilter}), 0)::text AS revenue,
              COUNT(*)::text AS sales_count
       FROM public.orders o
       LEFT JOIN public.sales s ON ${salesJoinCond}
       JOIN public.products p ON ${prodJoinOn}
       ${whereOrders}
       GROUP BY ${dateExpr}
       ORDER BY ${dateExpr} ASC
       LIMIT 60`,
      orderParams
    );

    // 2. Sales by category
    const salesByCategoryRes = await dbQuery<{ category: string; revenue: string; units: string }>(
      `SELECT c."${cName}" AS category,
              COALESCE(SUM(${lineAmountExpr}) FILTER (WHERE ${deliveredFilter}), 0)::text AS revenue,
              COALESCE(SUM(o."${oQty}") FILTER (WHERE ${deliveredFilter}), 0)::text AS units
       FROM public.orders o
       LEFT JOIN public.sales s ON ${salesJoinCond}
       JOIN public.products p ON ${prodJoinOn}
       JOIN public.categories c ON ${catJoinOn}
       ${whereOrders}
       GROUP BY c."${cName}"
       ORDER BY revenue DESC`,
      orderParams
    );

    // 3. Sales by store
    const storeOrderCond = orderFilters.length > 0 ? `AND ${orderFilters.join(' AND ')}` : '';
    const salesByStoreRes = await dbQuery<{ store: string; revenue: string; sales_count: string }>(
      `SELECT st."${stName}" AS store,
              COALESCE(SUM(${lineAmountExpr}) FILTER (WHERE ${deliveredFilter}), 0)::text AS revenue,
              COUNT(o."${oProd}")::text AS sales_count
       FROM public.stores st
       LEFT JOIN public.orders o ON o."store_id" = st."${stPk}"
       LEFT JOIN public.sales s ON ${salesJoinCond}
       LEFT JOIN public.products p ON ${prodJoinOn}
       WHERE 1=1 ${storeOrderCond}
       GROUP BY st."${stName}"
       ORDER BY COALESCE(SUM(${lineAmountExpr}) FILTER (WHERE ${deliveredFilter}), 0) DESC`,
      orderParams
    );

    // 4. Payment method distribution
    const payExpr = oPay
      ? `COALESCE(o."${oPay}"::text, 'Unspecified')`
      : sPay
        ? `COALESCE(s."${sPay}"::text, 'Unspecified')`
        : `'Unspecified'`;
    const paymentRes = await dbQuery<{ method: string; cnt: string; revenue: string }>(
      `SELECT ${payExpr} AS method,
              COUNT(*)::text AS cnt,
              COALESCE(SUM(${lineAmountExpr}), 0)::text AS revenue
       FROM public.orders o
       LEFT JOIN public.sales s ON ${salesJoinCond}
       JOIN public.products p ON ${prodJoinOn}
       ${whereOrders}
       GROUP BY ${payExpr}
       ORDER BY COUNT(*) DESC`,
      orderParams
    );

    // 5. Top-selling products
    const topProductsRes = await dbQuery<{ product: string; units: string; revenue: string }>(
      `SELECT p."${pName}" AS product,
              COALESCE(SUM(o."${oQty}") FILTER (WHERE ${deliveredFilter}), 0)::text AS units,
              COALESCE(SUM(${lineAmountExpr}) FILTER (WHERE ${deliveredFilter}), 0)::text AS revenue
       FROM public.orders o
       LEFT JOIN public.sales s ON ${salesJoinCond}
       JOIN public.products p ON ${prodJoinOn}
       ${whereOrders}
       GROUP BY p."${pPk}", p."${pName}"
       ORDER BY COALESCE(SUM(o."${oQty}") FILTER (WHERE ${deliveredFilter}), 0) DESC
       LIMIT 8`,
      orderParams
    );

    // 7. Inventory level analysis by store
    const inventoryLevelRes =
      invCols.size > 0
        ? await dbQuery<{ store: string; healthy_skus: string; low_stock_skus: string; total_units: string }>(
            `SELECT st."${stName}" AS store,
                    COUNT(*) FILTER (WHERE i."${iQty}" > ${reorderExpr})::text AS healthy_skus,
                    COUNT(*) FILTER (WHERE i."${iQty}" <= ${reorderExpr})::text AS low_stock_skus,
                    COALESCE(SUM(i."${iQty}"), 0)::text AS total_units
             FROM public.inventory i
             JOIN public.stores st ON st."${stPk}" = i."${iStore}"
             JOIN public.products p ON ${invProdJoinOn}
             ${whereInv}
             GROUP BY st."${stName}"
             ORDER BY st."${stName}"`,
            invParams
          )
        : { rows: [] };

    // 8. Sales time analysis (by hour)
    const hourExpr = oTime
      ? `EXTRACT(HOUR FROM o."${oTime}")`
      : `EXTRACT(HOUR FROM s."${sDate}")`;
    const salesTimeRes = await dbQuery<{ hour: string; sales_count: string; revenue: string }>(
      `SELECT ${hourExpr}::int::text AS hour,
              COUNT(*)::text AS sales_count,
              COALESCE(SUM(${lineAmountExpr}), 0)::text AS revenue
       FROM public.orders o
       LEFT JOIN public.sales s ON ${salesJoinCond}
       JOIN public.products p ON ${prodJoinOn}
       ${whereOrders}
       GROUP BY ${hourExpr}
       ORDER BY ${hourExpr} ASC`,
      orderParams
    );

    res.json({
      kpis: {
        totalSales,
        totalRevenue,
        deliveredOrders,
        cancelledOrders,
        returnedOrders,
        totalCustomers: Number(custCntRes.rows[0]?.cnt ?? 0),
        totalProducts: Number(prodCntRes.rows[0]?.cnt ?? 0),
        totalStores: Number(storeCntRes.rows[0]?.cnt ?? 0),
        totalInventoryQty: Number(invSummaryRes.rows[0]?.total_qty ?? 0),
        lowStockProducts: Number(invSummaryRes.rows[0]?.low_stock ?? 0),
        bestProduct: topProductsRes.rows[0]?.product ?? null,
        bestCategory: salesByCategoryRes.rows[0]?.category ?? null,
      },
      charts: {
        revenueTrend: revenueTrendRes.rows.map((r) => ({
          day: r.day,
          revenue: Number(r.revenue),
          salesCount: Number(r.sales_count),
        })),
        salesByCategory: salesByCategoryRes.rows.map((r) => ({
          category: r.category,
          revenue: Number(r.revenue),
          units: Number(r.units),
        })),
        salesByStore: salesByStoreRes.rows.map((r) => ({
          store: r.store,
          revenue: Number(r.revenue),
          salesCount: Number(r.sales_count),
        })),
        paymentMethods: paymentRes.rows.map((r) => ({
          method: r.method,
          count: Number(r.cnt),
          revenue: Number(r.revenue),
        })),
        topProducts: topProductsRes.rows.map((r) => ({
          product: r.product,
          units: Number(r.units),
          revenue: Number(r.revenue),
        })),
        orderStatuses: orderStatsRes.rows.map((r) => ({
          status: r.status || 'unspecified',
          count: Number(r.cnt),
        })),
        inventoryAnalysis: inventoryLevelRes.rows.map((r) => ({
          store: r.store,
          healthySkus: Number(r.healthy_skus),
          lowStockSkus: Number(r.low_stock_skus),
          totalUnits: Number(r.total_units),
        })),
        salesTimeAnalysis: salesTimeRes.rows
          .filter((r) => r.hour !== null && r.hour !== undefined)
          .map((r) => ({
            hour: `${String(r.hour).padStart(2, '0')}:00`,
            salesCount: Number(r.sales_count),
            revenue: Number(r.revenue),
          })),
      },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to compute analytics dashboard.',
    });
  }
});

// ---------------------------------------------------------------------------
// 5. Inventory & Product CRUD (supports stock_qty, store_id composite keys, fn_restock)
// ---------------------------------------------------------------------------
apiRouter.get('/products', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const search = String(req.query.search || '').trim();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;
    const lowStockOnly = req.query.lowStock === 'true';
    const sortBy = String(req.query.sortBy || 'id');
    const sortDir = req.query.sortDir === 'desc' ? 'DESC' : 'ASC';
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize || 15)));
    const offset = (page - 1) * pageSize;

    const [prodCols, catCols, invCols, storeCols] = await Promise.all([
      getTableColumnSet('products'),
      getTableColumnSet('categories'),
      getTableColumnSet('inventory'),
      getTableColumnSet('stores'),
    ]);

    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const pName = pickColumn(prodCols, ['product_name', 'name', 'title']) ?? 'product_name';
    const pSku = pickColumn(prodCols, ['sku', 'product_code']);
    const pBarcode = pickColumn(prodCols, ['barcode', 'upc', 'ean']);
    const pPrice = pickColumn(prodCols, ['unit_price', 'price', 'selling_price']) ?? 'unit_price';
    const pCat = pickColumn(prodCols, ['category_id']);
    const pSup = pickColumn(prodCols, ['supplier_id']);
    const pStore = pickColumn(prodCols, ['store_id']);

    const cPk = pickColumn(catCols, ['category_id', 'id']) ?? 'category_id';
    const cName = pickColumn(catCols, ['category_name', 'name']) ?? 'category_name';

    const iStore = pickColumn(invCols, ['store_id']) ?? 'store_id';
    const iProd = pickColumn(invCols, ['product_id']) ?? 'product_id';
    const iQty = pickColumn(invCols, ['stock_qty', 'quantity', 'stock_quantity', 'qty_on_hand']) ?? 'stock_qty';
    const iReorder = pickColumn(invCols, ['reorder_level', 'min_stock', 'reorder_point']);

    const params: unknown[] = [];
    const where: string[] = [];

    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      const searchParts = [`p."${pName}" ILIKE $${idx}`];
      if (pSku) searchParts.push(`COALESCE(p."${pSku}", '') ILIKE $${idx}`);
      if (pBarcode) searchParts.push(`COALESCE(p."${pBarcode}", '') ILIKE $${idx}`);
      where.push(`(${searchParts.join(' OR ')})`);
    }

    if (categoryId && !Number.isNaN(categoryId) && pCat) {
      params.push(categoryId);
      where.push(`p."${pCat}" = $${params.length}`);
    }

    if (storeId && !Number.isNaN(storeId) && pStore) {
      params.push(storeId);
      where.push(`p."${pStore}" = $${params.length}`);
    }

    let invJoinFilter = '';
    if (storeId && !Number.isNaN(storeId) && !pStore) {
      params.push(storeId);
      invJoinFilter = `AND i."${iStore}" = $${params.length}`;
    }

    const catJoinOn = catCols.has('store_id') && pStore
      ? `c."${cPk}" = p."${pCat}" AND c."store_id" = p."${pStore}"`
      : `c."${cPk}" = p."${pCat}"`;

    const invJoinOn = pStore && invCols.has('store_id')
      ? `i."${iProd}" = p."${pPk}" AND i."${iStore}" = p."${pStore}"`
      : `i."${iProd}" = p."${pPk}"`;

    const reorderColExpr = iReorder ? `COALESCE(MIN(i."${iReorder}"), 10)` : '10';
    const havingClause = lowStockOnly
      ? `HAVING COALESCE(SUM(i."${iQty}"), 0) <= ${reorderColExpr}`
      : '';

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const orderMap: Record<string, string> = {
      id: `p."${pPk}"`,
      name: `p."${pName}"`,
      price: `p."${pPrice}"`,
      stock: 'stock_quantity',
    };
    const orderExpr = orderMap[sortBy] || `p."${pPk}"`;

    const groupExtras = [
      pStore ? `p."${pStore}"` : null,
      pCat && catCols.size > 0 ? `c."${cName}"` : null,
    ].filter(Boolean);

    const baseQuery = `
      FROM public.products p
      ${pCat && catCols.size > 0 ? `LEFT JOIN public.categories c ON ${catJoinOn}` : ''}
      ${invCols.size > 0 ? `LEFT JOIN public.inventory i ON ${invJoinOn} ${invJoinFilter}` : ''}
      ${whereSql}
      GROUP BY p."${pPk}"${groupExtras.length > 0 ? `, ${groupExtras.join(', ')}` : ''}
      ${havingClause}
    `;

    const countRes = await dbQuery<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM (SELECT p."${pPk}" ${baseQuery}) sub`,
      params
    );

    const dataParams = [...params, pageSize, offset];
    const rowsRes = await dbQuery(
      `SELECT
         p."${pPk}" AS product_id,
         p."${pName}" AS product_name,
         ${pSku ? `p."${pSku}"` : 'NULL'} AS sku,
         ${pBarcode ? `p."${pBarcode}"` : 'NULL'} AS barcode,
         p."${pPrice}" AS unit_price,
         ${pCat ? `p."${pCat}"` : 'NULL'} AS category_id,
         ${pStore ? `p."${pStore}"` : 'NULL'} AS store_id,
         ${pSup ? `p."${pSup}"` : 'NULL'} AS supplier_id,
         ${pCat && catCols.size > 0 ? `c."${cName}"` : 'NULL'} AS category_name,
         ${invCols.size > 0 ? `COALESCE(SUM(i."${iQty}"), 0)::int` : '0'} AS stock_quantity,
         ${invCols.size > 0 ? `${reorderColExpr}::int` : '10'} AS reorder_level
       ${baseQuery}
       ORDER BY ${orderExpr} ${sortDir}
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    const stPk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
    const stName = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';
    const productIds = rowsRes.rows.map((r) => r.product_id);
    const storeStockMap = new Map<unknown, unknown[]>();
    if (productIds.length > 0 && invCols.size > 0 && storeCols.size > 0) {
      const stockRes = await dbQuery(
        `SELECT i."${iProd}" AS product_id, i."${iStore}" AS store_id, st."${stName}" AS store_name,
                i."${iQty}" AS quantity, ${iReorder ? `i."${iReorder}"` : '10'} AS reorder_level
         FROM public.inventory i
         JOIN public.stores st ON st."${stPk}" = i."${iStore}"
         WHERE i."${iProd}" = ANY($1)
         ORDER BY st."${stName}"`,
        [productIds]
      );
      for (const s of stockRes.rows) {
        if (!storeStockMap.has(s.product_id)) storeStockMap.set(s.product_id, []);
        storeStockMap.get(s.product_id)!.push(s);
      }
    }

    res.json({
      products: rowsRes.rows.map((r) => ({
        ...r,
        unit_price: Number(r.unit_price ?? 0),
        stock_quantity: Number(r.stock_quantity ?? 0),
        reorder_level: Number(r.reorder_level ?? 10),
        store_inventory: storeStockMap.get(r.product_id) ?? [],
      })),
      total: Number(countRes.rows[0]?.cnt ?? 0),
      page,
      pageSize,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load products.' });
  }
});

apiRouter.post('/products', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const { product_name, sku, barcode, unit_price, category_id, supplier_id, store_id, initial_quantity, reorder_level } =
      req.body ?? {};
    const name = String(product_name || '').trim();
    const price = Number(unit_price);
    const targetStoreId = store_id ? Number(store_id) : (req.user?.storeId ? Number(req.user.storeId) : 1);

    if (!name || Number.isNaN(price) || price < 0) {
      res.status(400).json({ error: 'Valid product name and non-negative unit price are required.' });
      return;
    }

    const prodCols = await getTableColumnSet('products');
    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const invCols = await getTableColumnSet('inventory');
    const iQty = pickColumn(invCols, ['stock_qty', 'quantity', 'stock_quantity']) ?? 'stock_qty';

    const created = await withTransaction(async (client) => {
      const fields: string[] = [];
      const vals: unknown[] = [];
      const add = (candidates: string[], val: unknown) => {
        const col = pickColumn(prodCols, candidates);
        if (col && val !== undefined && val !== '') {
          fields.push(`"${col}"`);
          vals.push(val);
        }
      };

      // Check if product_id has no default and generate next id safely
      const pkInfo = await client.query<{ column_default: string | null }>(
        `SELECT column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name=$1`,
        [pPk]
      );
      if (!pkInfo.rows[0]?.column_default) {
        const maxRes = await client.query<{ next_id: number }>(
          `SELECT COALESCE(MAX("${pPk}"), 0) + 1 AS next_id FROM public.products`
        );
        fields.push(`"${pPk}"`);
        vals.push(Number(maxRes.rows[0]?.next_id ?? 1));
      }

      add(['product_name', 'name', 'title'], name);
      add(['sku', 'product_code'], sku ? String(sku).trim() : undefined);
      add(['barcode', 'upc', 'ean'], barcode ? String(barcode).trim() : undefined);
      add(['unit_price', 'price', 'selling_price'], price);
      if (prodCols.has('store_id')) add(['store_id'], targetStoreId);
      if (prodCols.has('is_active')) add(['is_active'], true);
      if (category_id) add(['category_id'], Number(category_id));
      if (supplier_id) add(['supplier_id'], Number(supplier_id));

      const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
      const prodRes = await client.query(
        `INSERT INTO public.products (${fields.join(', ')}) VALUES (${placeholders}) RETURNING *`,
        vals
      );
      const product = prodRes.rows[0];
      const newProdId = product[pPk];

      // Note: trg_product_inventory may auto-insert into inventory with 0 stock; upsert cleanly
      if (invCols.size > 0) {
        const qty = Math.max(0, Number(initial_quantity ?? 0));
        const reorder = Math.max(0, Number(reorder_level ?? 10));
        const rCol = pickColumn(invCols, ['reorder_level', 'min_stock', 'reorder_point']);

        const existingInv = await client.query(
          `SELECT 1 FROM public.inventory WHERE store_id = $1 AND product_id = $2`,
          [targetStoreId, newProdId]
        );
        if (existingInv.rows.length > 0) {
          await client.query(
            `UPDATE public.inventory SET "${iQty}" = $1${rCol ? `, "${rCol}" = $4` : ''} WHERE store_id = $2 AND product_id = $3`,
            rCol ? [qty, targetStoreId, newProdId, reorder] : [qty, targetStoreId, newProdId]
          );
        } else {
          const iFields = ['"store_id"', '"product_id"', `"${iQty}"`];
          const iVals: unknown[] = [targetStoreId, newProdId, qty];
          if (rCol) {
            iFields.push(`"${rCol}"`);
            iVals.push(reorder);
          }
          const iPh = iVals.map((_, i) => `$${i + 1}`).join(', ');
          await client.query(`INSERT INTO public.inventory (${iFields.join(', ')}) VALUES (${iPh})`, iVals);
        }
      }

      await writeAuditLog(client, {
        userId: req.user?.userId,
        storeId: targetStoreId,
        action: 'CREATE_PRODUCT',
        tableName: 'products',
        recordId: newProdId,
        details: { product_name: name, unit_price: price },
      });

      return product;
    });

    res.status(201).json({ product: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create product.' });
  }
});

apiRouter.put('/products/:id', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const prodCols = await getTableColumnSet('products');
    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const updates: string[] = [];
    const vals: unknown[] = [];

    const setIf = (candidates: string[], val: unknown) => {
      const col = pickColumn(prodCols, candidates);
      if (col && val !== undefined) {
        vals.push(val);
        updates.push(`"${col}" = $${vals.length}`);
      }
    };

    if (req.body?.product_name !== undefined) setIf(['product_name', 'name'], String(req.body.product_name).trim());
    if (req.body?.sku !== undefined) setIf(['sku', 'product_code'], String(req.body.sku).trim());
    if (req.body?.barcode !== undefined) setIf(['barcode', 'upc', 'ean'], String(req.body.barcode).trim());
    if (req.body?.unit_price !== undefined) {
      const price = Number(req.body.unit_price);
      if (Number.isNaN(price) || price < 0) {
        res.status(400).json({ error: 'Unit price must be non-negative.' });
        return;
      }
      setIf(['unit_price', 'price', 'selling_price'], price);
    }
    if (req.body?.category_id !== undefined) setIf(['category_id'], Number(req.body.category_id));
    if (req.body?.supplier_id !== undefined) setIf(['supplier_id'], req.body.supplier_id ? Number(req.body.supplier_id) : null);

    if (updates.length === 0) {
      res.status(400).json({ error: 'No valid fields provided for update.' });
      return;
    }

    vals.push(id);
    const storeCond = req.body?.store_id && prodCols.has('store_id')
      ? (() => {
          vals.push(Number(req.body.store_id));
          return ` AND "store_id" = $${vals.length}`;
        })()
      : '';

    const updated = await withTransaction(async (client) => {
      const r = await client.query(
        `UPDATE public.products SET ${updates.join(', ')} WHERE "${pPk}" = $${vals.length - (storeCond ? 1 : 0)}${storeCond} RETURNING *`,
        vals
      );
      if (r.rows.length === 0) return null;
      await writeAuditLog(client, {
        userId: req.user?.userId,
        storeId: req.body?.store_id ?? req.user?.storeId,
        action: 'UPDATE_PRODUCT',
        tableName: 'products',
        recordId: id,
        details: req.body,
      });
      return r.rows[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update product.' });
  }
});

apiRouter.delete('/products/:id', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const prodCols = await getTableColumnSet('products');
    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;

    const deleted = await withTransaction(async (client) => {
      const sql = storeId && !Number.isNaN(storeId) && prodCols.has('store_id')
        ? `DELETE FROM public.products WHERE "${pPk}" = $1 AND store_id = $2 RETURNING *`
        : `DELETE FROM public.products WHERE "${pPk}" = $1 RETURNING *`;
      const r = await client.query(sql, storeId && !Number.isNaN(storeId) && prodCols.has('store_id') ? [id, storeId] : [id]);
      if (r.rows.length === 0) return null;
      await writeAuditLog(client, {
        userId: req.user?.userId,
        storeId: storeId ?? req.user?.storeId,
        action: 'DELETE_PRODUCT',
        tableName: 'products',
        recordId: id,
      });
      return r.rows[0];
    });

    if (!deleted) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ deleted });
  } catch (err) {
    res.status(409).json({
      error:
        err instanceof Error
          ? `Referential integrity prevented deletion: ${err.message}`
          : 'Cannot delete product due to foreign key references.',
    });
  }
});

apiRouter.post('/inventory/restock', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const storeId = Number(req.body?.store_id);
    const productId = Number(req.body?.product_id);
    const quantity = Number(req.body?.quantity);
    const reason = String(req.body?.reason || 'Manual Restock').trim();

    if (Number.isNaN(storeId) || Number.isNaN(productId) || Number.isNaN(quantity) || quantity <= 0) {
      res.status(400).json({ error: 'Valid store_id, product_id, and positive quantity are required.' });
      return;
    }

    if (req.user?.storeId && Number(req.user.storeId) !== storeId && !req.user.roleName.toLowerCase().includes('admin')) {
      res.status(403).json({ error: 'You are not authorized to restock inventory for another store.' });
      return;
    }

    // Use fn_restock if present in PostgreSQL
    const fnRestockRes = await dbQuery<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='fn_restock') AS exists`
    );

    if (fnRestockRes.rows[0]?.exists) {
      const uid = req.user?.userId ? Number(req.user.userId) : null;
      const newQtyRes = await withTransaction(async (client) => {
        const r = await client.query<{ new_qty: number }>(
          `SELECT public.fn_restock($1::integer, $2::integer, $3::integer, $4::integer) AS new_qty`,
          [storeId, productId, quantity, uid]
        );
        return r.rows[0]?.new_qty;
      });
      res.json({ inventory: { store_id: storeId, product_id: productId, stock_qty: newQtyRes } });
      return;
    }

    const [invCols, movCols] = await Promise.all([
      getTableColumnSet('inventory'),
      getTableColumnSet('stock_movements'),
    ]);
    const iQty = pickColumn(invCols, ['stock_qty', 'quantity', 'stock_quantity', 'qty_on_hand']) ?? 'stock_qty';

    const updated = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT * FROM public.inventory WHERE store_id = $1 AND product_id = $2 FOR UPDATE`,
        [storeId, productId]
      );
      let invRow;
      if (existing.rows.length > 0) {
        const u = await client.query(
          `UPDATE public.inventory SET "${iQty}" = "${iQty}" + $1 WHERE store_id = $2 AND product_id = $3 RETURNING *`,
          [quantity, storeId, productId]
        );
        invRow = u.rows[0];
      } else {
        const ins = await client.query(
          `INSERT INTO public.inventory (store_id, product_id, "${iQty}") VALUES ($1, $2, $3) RETURNING *`,
          [storeId, productId, quantity]
        );
        invRow = ins.rows[0];
      }

      if (movCols.size > 0) {
        const mCols: string[] = [];
        const mVals: unknown[] = [];
        const pushM = (cands: string[], val: unknown) => {
          const c = pickColumn(movCols, cands);
          if (c && val !== undefined) {
            mCols.push(`"${c}"`);
            mVals.push(val);
          }
        };
        pushM(['store_id'], storeId);
        pushM(['product_id'], productId);
        pushM(['change_qty', 'quantity_change', 'quantity'], quantity);
        pushM(['reason', 'movement_type', 'type'], reason);
        pushM(['created_by', 'user_id'], req.user?.userId ?? null);

        if (mCols.length > 0) {
          const ph = mVals.map((_, i) => `$${i + 1}`).join(', ');
          await client.query(`INSERT INTO public.stock_movements (${mCols.join(', ')}) VALUES (${ph})`, mVals);
        }
      }

      return invRow;
    });

    res.json({ inventory: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restock inventory.' });
  }
});

apiRouter.get('/inventory/movements', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const movCols = await getTableColumnSet('stock_movements');
    if (movCols.size === 0) {
      res.json({ movements: [] });
      return;
    }
    const prodCols = await getTableColumnSet('products');
    const storeCols = await getTableColumnSet('stores');
    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const pName = pickColumn(prodCols, ['product_name', 'name']) ?? 'product_name';
    const stPk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
    const stName = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';
    const orderCol = pickColumn(movCols, ['created_at', 'movement_date', 'movement_id', 'id']) ?? '1';
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 40)));

    const prodJoinOn = prodCols.has('store_id')
      ? `p."${pPk}" = m.product_id AND p.store_id = m.store_id`
      : `p."${pPk}" = m.product_id`;

    const r = await dbQuery(
      `SELECT m.*,
              p."${pName}" AS product_name,
              st."${stName}" AS store_name
       FROM public.stock_movements m
       LEFT JOIN public.products p ON ${prodJoinOn}
       LEFT JOIN public.stores st ON st."${stPk}" = m.store_id
       ORDER BY m."${orderCol}" DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ movements: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load stock movements.' });
  }
});

// ---------------------------------------------------------------------------
// 6. Sales & Checkout Center (Uses fn_place_sale directly)
// ---------------------------------------------------------------------------
apiRouter.get('/sales', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const [salesCols, ordersCols, custCols, storeCols] = await Promise.all([
      getTableColumnSet('sales'),
      getTableColumnSet('orders'),
      getTableColumnSet('customers'),
      getTableColumnSet('stores'),
    ]);
    const sPk = pickColumn(salesCols, ['sale_id', 'id']) ?? 'sale_id';
    const sDate = pickColumn(salesCols, ['sale_date', 'created_at']) ?? sPk;
    const sPay = pickColumn(salesCols, ['payment_mode', 'payment_method', 'payment_type']);
    const sTotal = pickColumn(salesCols, ['total_amount', 'total', 'amount']);
    const oTotal = pickColumn(ordersCols, ['total_price', 'subtotal', 'line_total']);

    const cPk = pickColumn(custCols, ['customer_id', 'id']) ?? 'customer_id';
    const cName = pickColumn(custCols, ['customer_name', 'full_name', 'name']) ?? 'customer_name';
    const stPk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
    const stName = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';

    const custJoin = custCols.has('store_id') && salesCols.has('store_id')
      ? `c."${cPk}" = s.customer_id AND c.store_id = s.store_id`
      : `c."${cPk}" = s.customer_id`;

    const orderJoin = ordersCols.has('store_id') && salesCols.has('store_id')
      ? `o.sale_id = s."${sPk}" AND o.store_id = s.store_id`
      : `o.sale_id = s."${sPk}"`;

    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 30)));
    const r = await dbQuery(
      `SELECT s.*,
              ${sPay ? `s."${sPay}"` : `'Cash'`} AS payment_method,
              ${sDate ? `s."${sDate}"` : 'NULL'} AS sale_date,
              ${sTotal ? `s."${sTotal}"` : oTotal ? `COALESCE(SUM(o."${oTotal}"), 0)` : '0'} AS total_amount,
              COUNT(o.sale_id)::int AS line_count,
              ${custCols.size > 0 ? `c."${cName}"` : 'NULL'} AS customer_name,
              ${storeCols.size > 0 ? `st."${stName}"` : 'NULL'} AS store_name
       FROM public.sales s
       ${custCols.size > 0 ? `LEFT JOIN public.customers c ON ${custJoin}` : ''}
       ${storeCols.size > 0 ? `LEFT JOIN public.stores st ON st."${stPk}" = s.store_id` : ''}
       ${ordersCols.size > 0 ? `LEFT JOIN public.orders o ON ${orderJoin}` : ''}
       GROUP BY s."${sPk}"${custCols.size > 0 ? `, c."${cName}"` : ''}${storeCols.size > 0 ? `, st."${stName}"` : ''}
       ORDER BY s."${sDate}" DESC, s."${sPk}" DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ sales: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load sales history.' });
  }
});

apiRouter.get('/sales/:id', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const saleId = Number(req.params.id);
    if (Number.isNaN(saleId)) {
      res.status(400).json({ error: 'Invalid sale ID.' });
      return;
    }
    const [salesCols, ordersCols, prodCols, custCols, storeCols] = await Promise.all([
      getTableColumnSet('sales'),
      getTableColumnSet('orders'),
      getTableColumnSet('products'),
      getTableColumnSet('customers'),
      getTableColumnSet('stores'),
    ]);

    const sPk = pickColumn(salesCols, ['sale_id', 'id']) ?? 'sale_id';
    const sPay = pickColumn(salesCols, ['payment_mode', 'payment_method']);
    const sTotal = pickColumn(salesCols, ['total_amount', 'total']);
    const oTotal = pickColumn(ordersCols, ['total_price', 'subtotal', 'line_total']);
    const cPk = pickColumn(custCols, ['customer_id', 'id']) ?? 'customer_id';
    const cName = pickColumn(custCols, ['customer_name', 'full_name', 'name']) ?? 'customer_name';
    const stPk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
    const stName = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';
    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const pName = pickColumn(prodCols, ['product_name', 'name']) ?? 'product_name';

    const custJoin = custCols.has('store_id') && salesCols.has('store_id')
      ? `c."${cPk}" = s.customer_id AND c.store_id = s.store_id`
      : `c."${cPk}" = s.customer_id`;

    const saleRes = await dbQuery(
      `SELECT s.*,
              ${sPay ? `s."${sPay}"` : `'Cash'`} AS payment_method,
              ${custCols.size > 0 ? `c."${cName}"` : 'NULL'} AS customer_name,
              ${storeCols.size > 0 ? `st."${stName}"` : 'NULL'} AS store_name
       FROM public.sales s
       ${custCols.size > 0 ? `LEFT JOIN public.customers c ON ${custJoin}` : ''}
       ${storeCols.size > 0 ? `LEFT JOIN public.stores st ON st."${stPk}" = s.store_id` : ''}
       WHERE s."${sPk}" = $1`,
      [saleId]
    );
    if (saleRes.rows.length === 0) {
      res.status(404).json({ error: 'Sale not found.' });
      return;
    }

    const prodJoin = prodCols.has('store_id') && ordersCols.has('store_id')
      ? `p."${pPk}" = o.product_id AND p.store_id = o.store_id`
      : `p."${pPk}" = o.product_id`;

    const items =
      ordersCols.size > 0
        ? (
            await dbQuery(
              `SELECT o.*, p."${pName}" AS product_name
               FROM public.orders o
               LEFT JOIN public.products p ON ${prodJoin}
               WHERE o.sale_id = $1`,
              [saleId]
            )
          ).rows
        : [];

    const saleObj = { ...saleRes.rows[0] };
    if (!sTotal && oTotal) {
      saleObj.total_amount = items.reduce((acc, it) => acc + Number(it[oTotal] ?? 0), 0);
    }

    res.json({ sale: saleObj, items });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load sale receipt.' });
  }
});

apiRouter.post('/sales', requireWriteRole, async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  try {
    const storeId = Number(req.body?.store_id);
    const customerId = req.body?.customer_id ? String(req.body.customer_id).trim() : null;
    const paymentMethod = String(req.body?.payment_method || 'Cash').trim();
    const discountPct = Number(req.body?.discount_pct ?? 0);
    const deliver = req.body?.deliver !== false;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];

    if (Number.isNaN(storeId) || items.length === 0) {
      res.status(400).json({ error: 'A valid store_id and at least one cart item are required.' });
      return;
    }

    if (req.user?.storeId && Number(req.user.storeId) !== storeId && !req.user.roleName.toLowerCase().includes('admin')) {
      res.status(403).json({ error: 'Store permission check failed: cannot process sales for another store.' });
      return;
    }

    const productIds: number[] = [];
    const quantities: number[] = [];
    for (const item of items) {
      const pid = Number(item.product_id);
      const qty = Number(item.quantity);
      if (Number.isNaN(pid) || Number.isNaN(qty) || qty <= 0 || !Number.isInteger(qty)) {
        res.status(400).json({ error: 'Every cart item must have a valid product_id and positive integer quantity.' });
        return;
      }
      productIds.push(pid);
      quantities.push(qty);
    }

    const fnRes = await dbQuery<{ args: string }>(
      `SELECT pg_get_function_identity_arguments(p.oid) AS args
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'fn_place_sale'
       LIMIT 1`
    );

    const saleOutput = await withTransaction(async (client) => {
      if (fnRes.rows.length > 0) {
        const uid = req.user?.userId ? Number(req.user.userId) : null;
        const callRes = await client.query<{ sale_id: number }>(
          `SELECT public.fn_place_sale($1::integer, $2::text, $3::text, $4::numeric, $5::boolean, $6::integer, $7::integer[], $8::integer[]) AS sale_id`,
          [storeId, customerId, paymentMethod, discountPct, deliver, uid, productIds, quantities]
        );
        const newSaleId = callRes.rows[0]?.sale_id;

        const [saleRes, itemsRes] = await Promise.all([
          client.query(
            `SELECT s.*, c.customer_name, st.store_name, s.payment_mode AS payment_method
             FROM public.sales s
             LEFT JOIN public.customers c ON c.customer_id = s.customer_id AND c.store_id = s.store_id
             LEFT JOIN public.stores st ON st.store_id = s.store_id
             WHERE s.sale_id = $1`,
            [newSaleId]
          ),
          client.query(
            `SELECT o.*, p.product_name
             FROM public.orders o
             LEFT JOIN public.products p ON p.product_id = o.product_id AND p.store_id = o.store_id
             WHERE o.sale_id = $1`,
            [newSaleId]
          ),
        ]);

        const saleRow = saleRes.rows[0] ?? { sale_id: newSaleId, store_id: storeId, payment_method: paymentMethod };
        saleRow.total_amount = itemsRes.rows.reduce((sum, r) => sum + Number(r.total_price ?? 0), 0);

        return {
          processedBy: `PostgreSQL fn_place_sale(${fnRes.rows[0].args}) + trg_order_stock`,
          sale: saleRow,
          items: itemsRes.rows,
        };
      }

      throw new Error('fn_place_sale function not found in database.');
    });

    res.status(201).json(saleOutput);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Sale transaction failed and was rolled back.',
    });
  }
});

// ---------------------------------------------------------------------------
// 7. SQL Playground
// ---------------------------------------------------------------------------
apiRouter.get('/sql/presets', (_req, res) => {
  res.json({ presets: SQL_PRESETS });
});

apiRouter.post('/sql/execute', async (req, res) => {
  if (!requireDbReady(res)) return;
  const rawSql = String(req.body?.sql || '');
  const presetId = req.body?.presetId ? String(req.body.presetId) : null;
  const start = Date.now();

  try {
    const matchedPreset = presetId ? SQL_PRESETS.find((p) => p.id === presetId && p.isControlledCrudDemo) : null;
    if (matchedPreset && rawSql.trim() === matchedPreset.sql.trim()) {
      const p = await import('./db.ts');
      const client = await p.getPool().connect();
      try {
        await client.query('BEGIN');
        await client.query(`SET LOCAL statement_timeout = '5000ms'`);
        if (matchedPreset.id === 'crud-delete-demo') {
          await client.query(
            `INSERT INTO public.categories (category_id, category_name, store_id)
             VALUES (99998, 'COMP351 Scratch Category', (SELECT MIN(store_id) FROM stores))
             ON CONFLICT DO NOTHING`
          );
        }
        const qRes = await client.query(matchedPreset.sql);
        await client.query('ROLLBACK');
        res.json({
          mode: 'SANDBOXED_ROLLBACK',
          durationMs: Date.now() - start,
          rowCount: qRes.rowCount ?? qRes.rows.length,
          fields: qRes.fields.map((f) => f.name),
          rows: qRes.rows,
          notice:
            'Executed inside BEGIN ... ROLLBACK. PostgreSQL validated constraints and returned affected rows, then rolled back so production data stayed unmodified.',
        });
        return;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    const validation = validateReadOnlySql(rawSql);
    if (!validation.valid) {
      res.status(403).json({ error: validation.reason });
      return;
    }

    const result = await withTransaction(
      async (client) => client.query(validation.normalizedSql),
      { readOnly: true, statementTimeoutMs: 5000 }
    );

    const safeFields = result.fields
      .map((f) => f.name)
      .filter((name) => !isSensitiveColumn(name));

    const safeRows = result.rows.slice(0, 200).map((row) => {
      const cleaned: Record<string, unknown> = {};
      for (const field of safeFields) {
        cleaned[field] = row[field];
      }
      return cleaned;
    });

    res.json({
      mode: 'READ_ONLY',
      durationMs: Date.now() - start,
      rowCount: result.rowCount ?? result.rows.length,
      truncated: result.rows.length > 200,
      fields: safeFields,
      rows: safeRows,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'SQL execution error.',
      durationMs: Date.now() - start,
    });
  }
});

// ---------------------------------------------------------------------------
// 8. Transaction & Reliability Lab (Live ACID + fn_place_sale + Rollback Demo)
// ---------------------------------------------------------------------------
apiRouter.post('/transactions/simulate', async (req: AuthenticatedRequest, res) => {
  if (!requireDbReady(res)) return;
  const mode = String(req.body?.mode || 'rollback_demo') as
    | 'rollback_demo'
    | 'insufficient_stock'
    | 'live_commit';
  const storeId = Number(req.body?.store_id);
  const productId = Number(req.body?.product_id);
  const quantity = Math.max(1, Number(req.body?.quantity || 1));

  if (mode === 'live_commit' && !req.user) {
    res.status(401).json({
      error: 'Live COMMIT mode requires an authenticated user. Use Safe Rollback Demo or Insufficient Stock Test without signing in.',
    });
    return;
  }

  if (Number.isNaN(storeId) || Number.isNaN(productId)) {
    res.status(400).json({ error: 'Select a valid store and product to run the transaction lab.' });
    return;
  }

  const steps: {
    step: number;
    title: string;
    sql: string;
    status: 'success' | 'error' | 'rolled_back';
    detail: string;
    durationMs: number;
  }[] = [];

  const { getPool } = await import('./db.ts');
  const client = await getPool().connect();
  const invCols = await getTableColumnSet('inventory');
  const prodCols = await getTableColumnSet('products');
  const iQty = pickColumn(invCols, ['stock_qty', 'quantity', 'stock_quantity']) ?? 'stock_qty';
  const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
  const pName = pickColumn(prodCols, ['product_name', 'name']) ?? 'product_name';
  const pPrice = pickColumn(prodCols, ['unit_price', 'price']) ?? 'unit_price';

  let beforeQty = 0;
  let afterQty = 0;
  let beforeSalesCount = 0;
  let afterSalesCount = 0;
  let committed = false;

  try {
    const preInv = await client.query(
      `SELECT "${iQty}" AS qty FROM public.inventory WHERE store_id = $1 AND product_id = $2`,
      [storeId, productId]
    );
    beforeQty = Number(preInv.rows[0]?.qty ?? 0);
    const preSales = await client.query(`SELECT COUNT(*)::int AS cnt FROM public.sales`);
    beforeSalesCount = Number(preSales.rows[0]?.cnt ?? 0);

    // Step 1: BEGIN
    let t0 = Date.now();
    await client.query('BEGIN');
    steps.push({
      step: 1,
      title: 'Transaction Begins (BEGIN)',
      sql: 'BEGIN;',
      status: 'success',
      detail: 'PostgreSQL opened an isolated ACID transaction context.',
      durationMs: Date.now() - t0,
    });

    // Step 2: Product check
    t0 = Date.now();
    const pRes = await client.query(
      `SELECT "${pPk}" AS id, "${pName}" AS name, "${pPrice}" AS price FROM public.products WHERE "${pPk}" = $1${prodCols.has('store_id') ? ' AND store_id = $2' : ''}`,
      prodCols.has('store_id') ? [productId, storeId] : [productId]
    );
    if (pRes.rows.length === 0) throw new Error(`Product #${productId} not found in Store #${storeId}.`);
    const prod = pRes.rows[0];
    const requestedQty = mode === 'insufficient_stock' ? beforeQty + 500 : quantity;
    steps.push({
      step: 2,
      title: 'Product Verification',
      sql: `SELECT ${pPk}, ${pName}, ${pPrice} FROM products WHERE ${pPk} = ${productId} AND store_id = ${storeId};`,
      status: 'success',
      detail: `Verified "${prod.name}" at unit price ${Number(prod.price).toFixed(2)}. Requested qty: ${requestedQty}.`,
      durationMs: Date.now() - t0,
    });

    // Step 3: Row-level inventory lock
    t0 = Date.now();
    const lockRes = await client.query(
      `SELECT "${iQty}" AS qty FROM public.inventory WHERE store_id = $1 AND product_id = $2 FOR UPDATE`,
      [storeId, productId]
    );
    const available = Number(lockRes.rows[0]?.qty ?? 0);
    steps.push({
      step: 3,
      title: 'Inventory Row Lock (FOR UPDATE)',
      sql: `SELECT ${iQty} FROM inventory WHERE store_id = ${storeId} AND product_id = ${productId} FOR UPDATE;`,
      status: available >= requestedQty ? 'success' : 'error',
      detail:
        available >= requestedQty
          ? `Row locked. Available stock (${available}) >= requested (${requestedQty}).`
          : `Available stock (${available}) < requested (${requestedQty}). Passing to fn_place_sale() + trg_order_stock to verify database exception & rollback.`,
      durationMs: Date.now() - t0,
    });

    // Step 4: Execute fn_place_sale (which inserts sales, orders, triggers fn_order_stock & audit_log)
    t0 = Date.now();
    const uid = req.user?.userId ? Number(req.user.userId) : null;
    const fnCall = await client.query<{ sale_id: number }>(
      `SELECT public.fn_place_sale($1::integer, NULL::text, 'Cash'::text, 0::numeric, true::boolean, $2::integer, ARRAY[$3::integer], ARRAY[$4::integer]) AS sale_id`,
      [storeId, uid, productId, requestedQty]
    );
    const tempSaleId = fnCall.rows[0]?.sale_id;
    steps.push({
      step: 4,
      title: 'Execute fn_place_sale() + trg_order_stock Trigger',
      sql: `SELECT fn_place_sale(${storeId}, NULL, 'Cash', 0, true, ${uid ?? 'NULL'}, ARRAY[${productId}], ARRAY[${requestedQty}]);`,
      status: 'success',
      detail: `Created uncommitted sale #${tempSaleId}, order line, stock_movements deduction, and audit_log entry inside transaction.`,
      durationMs: Date.now() - t0,
    });

    // Step 5: Inspect uncommitted in-transaction stock
    t0 = Date.now();
    const midInv = await client.query(
      `SELECT "${iQty}" AS qty FROM public.inventory WHERE store_id = $1 AND product_id = $2`,
      [storeId, productId]
    );
    steps.push({
      step: 5,
      title: 'Verify Uncommitted Stock Deduction',
      sql: `SELECT ${iQty} FROM inventory WHERE store_id = ${storeId} AND product_id = ${productId};`,
      status: 'success',
      detail: `Inside transaction, ${iQty} changed from ${available} to ${midInv.rows[0]?.qty}.`,
      durationMs: Date.now() - t0,
    });

    // Step 6: COMMIT or intentional ROLLBACK
    t0 = Date.now();
    if (mode === 'live_commit') {
      await client.query('COMMIT');
      committed = true;
      steps.push({
        step: 6,
        title: 'Transaction Committed (COMMIT)',
        sql: 'COMMIT;',
        status: 'success',
        detail: 'All changes persisted durably to Neon PostgreSQL.',
        durationMs: Date.now() - t0,
      });
    } else {
      await client.query('ROLLBACK');
      committed = false;
      steps.push({
        step: 6,
        title: 'Safe Demonstration Rollback (ROLLBACK)',
        sql: 'ROLLBACK;',
        status: 'rolled_back',
        detail: 'Rolled back cleanly so live inventory, sales, orders, and stock_movements remain untouched.',
        durationMs: Date.now() - t0,
      });
    }
  } catch (err) {
    const tRoll = Date.now();
    await client.query('ROLLBACK').catch(() => {});
    committed = false;
    steps.push({
      step: steps.length + 1,
      title: 'Atomic Rollback Executed (ROLLBACK)',
      sql: 'ROLLBACK;',
      status: 'rolled_back',
      detail: err instanceof Error ? err.message : 'PostgreSQL rejected transaction and rolled back with zero partial updates.',
      durationMs: Date.now() - tRoll,
    });
  } finally {
    const postInv = await client.query(
      `SELECT "${iQty}" AS qty FROM public.inventory WHERE store_id = $1 AND product_id = $2`,
      [storeId, productId]
    );
    afterQty = Number(postInv.rows[0]?.qty ?? 0);
    const postSales = await client.query(`SELECT COUNT(*)::int AS cnt FROM public.sales`);
    afterSalesCount = Number(postSales.rows[0]?.cnt ?? 0);
    client.release();
  }

  res.json({
    mode,
    committed,
    before: { inventoryQty: beforeQty, totalSalesCount: beforeSalesCount },
    after: { inventoryQty: afterQty, totalSalesCount: afterSalesCount },
    steps,
  });
});

// ---------------------------------------------------------------------------
// 9. Business Intelligence Reports
// ---------------------------------------------------------------------------
apiRouter.get('/reports/:type', async (req, res) => {
  if (!requireDbReady(res)) return;
  try {
    const reportType = String(req.params.type);
    const storeId = req.query.storeId ? Number(req.query.storeId) : null;
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const fromDate = req.query.from ? String(req.query.from) : null;
    const toDate = req.query.to ? String(req.query.to) : null;

    const [salesCols, ordersCols, prodCols, catCols, storeCols, invCols, custCols, movCols] =
      await Promise.all([
        getTableColumnSet('sales'),
        getTableColumnSet('orders'),
        getTableColumnSet('products'),
        getTableColumnSet('categories'),
        getTableColumnSet('stores'),
        getTableColumnSet('inventory'),
        getTableColumnSet('customers'),
        getTableColumnSet('stock_movements'),
      ]);

    const sPk = pickColumn(salesCols, ['sale_id', 'id']) ?? 'sale_id';
    const sDate = pickColumn(salesCols, ['sale_date', 'created_at']) ?? 'created_at';
    const oSale = pickColumn(ordersCols, ['sale_id']) ?? 'sale_id';
    const oProd = pickColumn(ordersCols, ['product_id']) ?? 'product_id';
    const oQty = pickColumn(ordersCols, ['quantity', 'qty']) ?? 'quantity';
    const oTotal = pickColumn(ordersCols, ['total_price', 'subtotal', 'line_total']) ?? 'total_price';
    const oDate = pickColumn(ordersCols, ['purchase_date', 'created_at']) ?? 'purchase_date';
    const oPay = pickColumn(ordersCols, ['payment_mode', 'payment_method']) ?? 'payment_mode';
    const oStatus = pickColumn(ordersCols, ['status', 'order_status']) ?? 'status';
    const pPk = pickColumn(prodCols, ['product_id', 'id']) ?? 'product_id';
    const pName = pickColumn(prodCols, ['product_name', 'name']) ?? 'product_name';
    const pCat = pickColumn(prodCols, ['category_id']) ?? 'category_id';
    const cPk = pickColumn(catCols, ['category_id', 'id']) ?? 'category_id';
    const cName = pickColumn(catCols, ['category_name', 'name']) ?? 'category_name';
    const stPk = pickColumn(storeCols, ['store_id', 'id']) ?? 'store_id';
    const stName = pickColumn(storeCols, ['store_name', 'name']) ?? 'store_name';
    const cuPk = pickColumn(custCols, ['customer_id', 'id']) ?? 'customer_id';
    const cuName = pickColumn(custCols, ['customer_name', 'full_name', 'name']) ?? 'customer_name';
    const iQty = pickColumn(invCols, ['stock_qty', 'quantity', 'stock_quantity']) ?? 'stock_qty';
    const iReorder = pickColumn(invCols, ['reorder_level', 'min_stock']) ?? 'reorder_level';

    const prodJoinOn = prodCols.has('store_id') && ordersCols.has('store_id')
      ? `p."${pPk}" = o."${oProd}" AND p.store_id = o.store_id`
      : `p."${pPk}" = o."${oProd}"`;
    const catJoinOn = catCols.has('store_id') && prodCols.has('store_id')
      ? `c."${cPk}" = p."${pCat}" AND c.store_id = p.store_id`
      : `c."${cPk}" = p."${pCat}"`;
    const custJoinOn = custCols.has('store_id') && ordersCols.has('store_id')
      ? `c."${cuPk}" = o.customer_id AND c.store_id = o.store_id`
      : `c."${cuPk}" = o.customer_id`;

    const filters: string[] = [];
    const params: unknown[] = [];
    if (storeId && !Number.isNaN(storeId)) {
      params.push(storeId);
      filters.push(`o.store_id = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      filters.push(`o."${oDate}"::date >= $${params.length}::date`);
    }
    if (toDate) {
      params.push(toDate);
      filters.push(`o."${oDate}"::date <= $${params.length}::date`);
    }
    const whereOrders = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

    let rows: Record<string, unknown>[] = [];
    let sqlPreview = '';

    switch (reportType) {
      case 'sales-summary':
        sqlPreview = `SELECT s.sale_id, st.store_name, c.customer_name, SUM(o.total_price) AS total_amount FROM sales s LEFT JOIN orders o ...`;
        rows = (
          await dbQuery(
            `SELECT s."${sPk}" AS sale_id,
                    st."${stName}" AS store_name,
                    COALESCE(cu."${cuName}", 'Walk-in') AS customer_name,
                    s.payment_mode,
                    COUNT(o.transaction_id)::int AS line_items,
                    COALESCE(SUM(o."${oTotal}"), 0)::numeric(12,2) AS total_amount,
                    s."${sDate}" AS created_at
             FROM public.sales s
             LEFT JOIN public.stores st ON st."${stPk}" = s.store_id
             LEFT JOIN public.customers cu ON cu."${cuPk}" = s.customer_id AND cu.store_id = s.store_id
             LEFT JOIN public.orders o ON o."${oSale}" = s."${sPk}" AND o.store_id = s.store_id
             ${storeId && !Number.isNaN(storeId) ? 'WHERE s.store_id = $1' : ''}
             GROUP BY s."${sPk}", st."${stName}", cu."${cuName}", s.payment_mode, s."${sDate}"
             ORDER BY s."${sDate}" DESC
             LIMIT 100`,
            storeId && !Number.isNaN(storeId) ? [storeId] : []
          )
        ).rows;
        break;

      case 'revenue-analysis':
        sqlPreview = `SELECT purchase_date AS period, COUNT(*) AS order_lines, SUM(total_price) AS delivered_revenue FROM orders WHERE status='delivered' GROUP BY 1`;
        rows = (
          await dbQuery(
            `SELECT TO_CHAR(o."${oDate}", 'YYYY-MM-DD') AS period,
                    COUNT(*)::int AS order_lines,
                    COALESCE(SUM(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::numeric(12,2) AS delivered_revenue,
                    ROUND(COALESCE(AVG(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0), 2) AS avg_line_value
             FROM public.orders o
             ${whereOrders}
             GROUP BY o."${oDate}"
             ORDER BY period DESC
             LIMIT 90`,
            params
          )
        ).rows;
        break;

      case 'store-performance':
        sqlPreview = `SELECT st.store_name, COUNT(o.transaction_id) AS order_lines, SUM(o.total_price) AS revenue FROM stores st LEFT JOIN orders o ...`;
        rows = (
          await dbQuery(
            `SELECT st."${stName}" AS store_name,
                    COUNT(o.transaction_id)::int AS order_lines,
                    COALESCE(SUM(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::numeric(12,2) AS delivered_revenue,
                    ROUND(COALESCE(AVG(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0), 2) AS avg_order_value
             FROM public.stores st
             LEFT JOIN public.orders o ON o.store_id = st."${stPk}"
               ${filters.length > 0 ? `AND ${filters.join(' AND ')}` : ''}
             GROUP BY st."${stPk}", st."${stName}"
             ORDER BY delivered_revenue DESC`,
            params
          )
        ).rows;
        break;

      case 'product-performance': {
        const extraCat = categoryId && !Number.isNaN(categoryId) ? `AND p."${pCat}" = $${params.length + 1}` : '';
        const pParams = categoryId && !Number.isNaN(categoryId) ? [...params, categoryId] : params;
        sqlPreview = `SELECT p.product_name, c.category_name, SUM(o.quantity) AS units_sold, SUM(o.total_price) AS revenue FROM orders o JOIN products p ...`;
        rows = (
          await dbQuery(
            `SELECT p."${pName}" AS product_name,
                    c."${cName}" AS category_name,
                    COALESCE(SUM(o."${oQty}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::int AS units_sold,
                    COALESCE(SUM(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::numeric(12,2) AS revenue
             FROM public.products p
             LEFT JOIN public.categories c ON ${catJoinOn}
             LEFT JOIN public.orders o ON ${prodJoinOn}
             WHERE 1=1 ${filters.length > 0 ? `AND ${filters.join(' AND ')}` : ''} ${extraCat}
             GROUP BY p."${pPk}", p."${pName}", c."${cName}"
             ORDER BY revenue DESC
             LIMIT 100`,
            pParams
          )
        ).rows;
        break;
      }

      case 'category-performance':
        sqlPreview = `SELECT c.category_name, COUNT(DISTINCT p.product_id) AS products, SUM(o.quantity) AS units_sold, SUM(o.total_price) AS total_revenue ...`;
        rows = (
          await dbQuery(
            `SELECT c."${cName}" AS category_name,
                    COUNT(DISTINCT p."${pPk}")::int AS product_count,
                    COALESCE(SUM(o."${oQty}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::int AS units_sold,
                    COALESCE(SUM(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::numeric(12,2) AS total_revenue
             FROM public.categories c
             LEFT JOIN public.products p ON ${catJoinOn}
             LEFT JOIN public.orders o ON ${prodJoinOn}
               ${filters.length > 0 ? `AND ${filters.join(' AND ')}` : ''}
             GROUP BY c."${cName}"
             ORDER BY total_revenue DESC`,
            params
          )
        ).rows;
        break;

      case 'inventory': {
        const invF: string[] = [];
        const invP: unknown[] = [];
        if (storeId && !Number.isNaN(storeId)) {
          invP.push(storeId);
          invF.push(`i.store_id = $${invP.length}`);
        }
        if (categoryId && !Number.isNaN(categoryId)) {
          invP.push(categoryId);
          invF.push(`p."${pCat}" = $${invP.length}`);
        }
        const whereI = invF.length > 0 ? `WHERE ${invF.join(' AND ')}` : '';
        sqlPreview = `SELECT st.store_name, p.product_name, i.stock_qty, i.reorder_level FROM inventory i JOIN stores st ...`;
        rows = (
          await dbQuery(
            `SELECT st."${stName}" AS store_name,
                    p."${pName}" AS product_name,
                    c."${cName}" AS category_name,
                    i."${iQty}"::int AS stock_qty,
                    i."${iReorder}"::int AS reorder_level,
                    CASE WHEN i."${iQty}" <= i."${iReorder}" THEN 'Low Stock' ELSE 'Healthy' END AS stock_status
             FROM public.inventory i
             JOIN public.stores st ON st."${stPk}" = i.store_id
             JOIN public.products p ON p."${pPk}" = i.product_id AND p.store_id = i.store_id
             LEFT JOIN public.categories c ON ${catJoinOn}
             ${whereI}
             ORDER BY i."${iQty}" ASC
             LIMIT 150`,
            invP
          )
        ).rows;
        break;
      }

      case 'stock-movements':
        if (movCols.size === 0) {
          rows = [];
          break;
        }
        sqlPreview = `SELECT st.store_name, p.product_name, m.change_qty, m.previous_qty, m.new_qty, m.reason FROM stock_movements m ...`;
        rows = (
          await dbQuery(
            `SELECT st."${stName}" AS store_name,
                    p."${pName}" AS product_name,
                    m.change_qty,
                    m.previous_qty,
                    m.new_qty,
                    m.reason,
                    m.transaction_id,
                    m.created_at
             FROM public.stock_movements m
             LEFT JOIN public.stores st ON st."${stPk}" = m.store_id
             LEFT JOIN public.products p ON p."${pPk}" = m.product_id AND p.store_id = m.store_id
             ${storeId && !Number.isNaN(storeId) ? 'WHERE m.store_id = $1' : ''}
             ORDER BY m.created_at DESC
             LIMIT 100`,
            storeId && !Number.isNaN(storeId) ? [storeId] : []
          )
        ).rows;
        break;

      case 'payment-analysis':
        sqlPreview = `SELECT payment_mode, COUNT(*) AS transactions, SUM(total_price) AS revenue FROM orders GROUP BY payment_mode`;
        rows = (
          await dbQuery(
            `SELECT COALESCE(o."${oPay}"::text, 'Unspecified') AS payment_mode,
                    COUNT(*)::int AS transactions,
                    COALESCE(SUM(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::numeric(12,2) AS total_revenue,
                    ROUND(COALESCE(AVG(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0), 2) AS avg_amount
             FROM public.orders o
             ${whereOrders}
             GROUP BY COALESCE(o."${oPay}"::text, 'Unspecified')
             ORDER BY total_revenue DESC`,
            params
          )
        ).rows;
        break;

      case 'customer-analysis':
        sqlPreview = `SELECT c.customer_name, COUNT(o.transaction_id) AS purchases, SUM(o.total_price) AS total_spent FROM customers c LEFT JOIN orders o ...`;
        rows = (
          await dbQuery(
            `SELECT c."${cuPk}" AS customer_id,
                    c."${cuName}" AS customer_name,
                    COUNT(o.transaction_id)::int AS purchase_count,
                    COALESCE(SUM(o."${oTotal}") FILTER (WHERE o."${oStatus}" = 'delivered'), 0)::numeric(12,2) AS total_spent,
                    MAX(o."${oDate}") AS last_purchase
             FROM public.customers c
             LEFT JOIN public.orders o ON ${custJoinOn}
               ${filters.length > 0 ? `AND ${filters.join(' AND ')}` : ''}
             GROUP BY c."${cuPk}", c."${cuName}"
             ORDER BY total_spent DESC
             LIMIT 100`,
            params
          )
        ).rows;
        break;

      case 'order-status':
        sqlPreview = `SELECT status, COUNT(*) AS order_lines, SUM(quantity) AS total_units, SUM(total_price) AS total_value FROM orders GROUP BY status`;
        rows = (
          await dbQuery(
            `SELECT COALESCE(o."${oStatus}"::text, 'Unspecified') AS status,
                    COUNT(*)::int AS order_lines,
                    COALESCE(SUM(o."${oQty}"), 0)::int AS total_units,
                    COALESCE(SUM(o."${oTotal}"), 0)::numeric(12,2) AS total_value
             FROM public.orders o
             ${whereOrders}
             GROUP BY COALESCE(o."${oStatus}"::text, 'Unspecified')
             ORDER BY order_lines DESC`,
            params
          )
        ).rows;
        break;

      default:
        res.status(400).json({ error: `Unknown report type "${reportType}".` });
        return;
    }

    res.json({ reportType, sqlPreview, rowCount: rows.length, rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate report.' });
  }
});

// ---------------------------------------------------------------------------
// 10. Live Executable QA & Testing Suite
// ---------------------------------------------------------------------------
apiRouter.post('/tests/run', async (_req, res) => {
  interface QaTestItem {
    id: string;
    category: string;
    testCase: string;
    expectedResult: string;
    actualResult: string;
    status: 'Passed' | 'Failed' | 'Blocked';
    notes: string;
  }

  const results: QaTestItem[] = [];

  const health = await getDbHealth();
  results.push({
    id: 'QA-DB-01',
    category: 'Database Connectivity',
    testCase: 'Verify Neon PostgreSQL pool handshake and SELECT 1 latency',
    expectedResult: 'Connected to PostgreSQL with valid database name and latency',
    actualResult: health.connected
      ? `Connected to "${health.database}" in ${health.latencyMs}ms (${health.tableCount} public tables)`
      : `Not connected: ${health.error}`,
    status: health.connected ? 'Passed' : 'Blocked',
    notes: health.connected
      ? `fn_place_sale detected: ${health.hasFnPlaceSale ? 'Yes' : 'No'}`
      : 'Configure DATABASE_URL in server secrets to run live database checks.',
  });

  const sqliCheck = validateReadOnlySql(`SELECT * FROM products; DROP TABLE users;--`);
  const dmlCheck = validateReadOnlySql(`DELETE FROM products WHERE product_id = 1`);
  const secretColCheck = validateReadOnlySql(`SELECT password_hash FROM users`);
  const sqlGuardOk = !sqliCheck.valid && !dmlCheck.valid && !secretColCheck.valid;
  results.push({
    id: 'QA-SEC-01',
    category: 'Security & SQL Injection',
    testCase: 'Block stacked DROP statement, unapproved DELETE, and credential column reads in SQL Playground',
    expectedResult: 'All three unsafe queries rejected prior to PostgreSQL execution',
    actualResult: sqlGuardOk
      ? 'Rejected stacked DDL, unapproved DML, and password_hash projection'
      : 'One or more unsafe patterns passed validation',
    status: sqlGuardOk ? 'Passed' : 'Failed',
    notes: 'Executed against server-side validateReadOnlySql() validator.',
  });

  if (!health.connected) {
    res.json({ executedAt: new Date().toISOString(), results });
    return;
  }

  try {
    const schema = await introspectSchema();
    const expected = [
      'stores', 'roles', 'role_dashboards', 'users', 'categories',
      'products', 'customers', 'sales', 'orders', 'inventory',
      'stock_movements', 'suppliers', 'purchase_orders', 'purchase_order_items', 'audit_log',
    ];
    const foundNames = new Set(schema.tables.map((t) => t.name));
    const missing = expected.filter((t) => !foundNames.has(t));
    results.push({
      id: 'QA-DB-02',
      category: 'Schema Verification',
      testCase: 'Verify all 15 SALES STORE tables via pg_catalog & information_schema',
      expectedResult: 'All 15 tables discovered with PK/FK metadata',
      actualResult:
        missing.length === 0
          ? `All 15 expected tables verified (${schema.views.length} views, ${schema.functions.length} functions, ${schema.triggers.length} triggers)`
          : `Found ${schema.tables.length} tables; missing: ${missing.join(', ')}`,
      status: missing.length === 0 ? 'Passed' : 'Failed',
      notes: 'Dynamic introspection via pg_catalog & information_schema.',
    });
  } catch (err) {
    results.push({
      id: 'QA-DB-02',
      category: 'Schema Verification',
      testCase: 'Verify all 15 SALES STORE tables',
      expectedResult: 'Schema query completes without error',
      actualResult: err instanceof Error ? err.message : 'Query failed',
      status: 'Failed',
      notes: 'Introspection error.',
    });
  }

  try {
    const t0 = Date.now();
    const q = await withTransaction(
      (c) => c.query(`SELECT COUNT(*)::int AS store_count FROM public.stores`),
      { readOnly: true, statementTimeoutMs: 3000 }
    );
    results.push({
      id: 'QA-SQL-01',
      category: 'SQL Execution',
      testCase: 'Execute parameterized READ ONLY transaction with 3000ms statement_timeout',
      expectedResult: 'Returns exact store count in read-only mode',
      actualResult: `Returned store_count=${q.rows[0]?.store_count ?? 0} in ${Date.now() - t0}ms`,
      status: 'Passed',
      notes: 'BEGIN READ ONLY + COMMIT succeeded.',
    });
  } catch (err) {
    results.push({
      id: 'QA-SQL-01',
      category: 'SQL Execution',
      testCase: 'Execute parameterized READ ONLY transaction',
      expectedResult: 'Returns store count',
      actualResult: err instanceof Error ? err.message : 'Failed',
      status: 'Failed',
      notes: 'Ensure stores table exists.',
    });
  }

  try {
    const pre = await dbQuery<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.categories`);
    const beforeCnt = Number(pre.rows[0]?.cnt ?? 0);
    const { getPool } = await import('./db.ts');
    const c = await getPool().connect();
    try {
      await c.query('BEGIN');
      await c.query(
        `INSERT INTO public.categories (category_id, category_name, store_id)
         VALUES (99997, '__QA_ROLLBACK_TEST__', (SELECT MIN(store_id) FROM public.stores))`
      );
      await c.query('ROLLBACK');
    } finally {
      c.release();
    }
    const post = await dbQuery<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.categories`);
    const afterCnt = Number(post.rows[0]?.cnt ?? 0);
    results.push({
      id: 'QA-TXN-01',
      category: 'ACID & Rollback',
      testCase: 'Insert row inside BEGIN ... ROLLBACK and confirm zero persisted changes',
      expectedResult: `Category count remains ${beforeCnt} after ROLLBACK`,
      actualResult: `Before: ${beforeCnt}, After: ${afterCnt}`,
      status: beforeCnt === afterCnt ? 'Passed' : 'Failed',
      notes: 'Verifies PostgreSQL atomicity without modifying production records.',
    });
  } catch (err) {
    results.push({
      id: 'QA-TXN-01',
      category: 'ACID & Rollback',
      testCase: 'Insert row inside BEGIN ... ROLLBACK and confirm zero persisted changes',
      expectedResult: 'Zero net rows changed',
      actualResult: err instanceof Error ? err.message : 'Failed',
      status: 'Failed',
      notes: 'Check categories table constraints.',
    });
  }

  res.json({ executedAt: new Date().toISOString(), results });
});
