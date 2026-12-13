import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  GitFork,
  KeyRound,
  Layers,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

type LabTab = 'normalization' | 'er' | 'keys' | 'concepts';

interface NormStep {
  id: 'UNF' | '1NF' | '2NF' | '3NF';
  title: string;
  rule: string;
  fds: string[];
  candidateKeys: string;
  primaryKey: string;
  anomalyNote: string;
  tables: { name: string; pk: string[]; fk?: string[]; columns: string[]; rows: string[][] }[];
}

const NORM_STEPS: NormStep[] = [
  {
    id: 'UNF',
    title: 'Unnormalized Form (UNF) — Raw Retail Invoice Sheet',
    rule: 'Contains repeating groups (multiple items and quantities packed inside a single cell) and mixed store/customer/category facts.',
    fds: [
      'sale_id → store_id, store_name, customer_name, sale_date, items_list',
    ],
    candidateKeys: '{sale_id}',
    primaryKey: 'sale_id (non-atomic cells)',
    anomalyNote: 'Violates 1NF: Cannot run SQL joins or SUM(quantity) because products & prices are comma-separated inside one column.',
    tables: [
      {
        name: 'raw_retail_sheet',
        pk: ['sale_id'],
        columns: ['sale_id', 'store_name', 'customer_name', 'items_purchased', 'categories', 'prices'],
        rows: [
          ['S-101', 'Multan Main', 'Ayesha Khan', 'USB-C Hub (2), Mouse (1)', 'Electronics, Accessories', '4500, 1800'],
          ['S-102', 'Lahore Gulberg', 'Bilal Raza', 'Keyboard (1)', 'Accessories', '3200'],
        ],
      },
    ],
  },
  {
    id: '1NF',
    title: 'First Normal Form (1NF) — Atomic Attributes & Composite Key',
    rule: 'Every column holds atomic (indivisible) values and every row is uniquely identified by a composite key (sale_id, product_id).',
    fds: [
      '(sale_id, product_id) → quantity, unit_price, store_id, store_name, customer_name, product_name, category_id, category_name',
      'sale_id → store_id, store_name, customer_name (Partial Dependency!)',
      'product_id → product_name, unit_price, category_id, category_name (Partial Dependency!)',
    ],
    candidateKeys: '{(sale_id, product_id)}',
    primaryKey: '(sale_id, product_id)',
    anomalyNote: 'Violates 2NF: store_name depends only on sale_id, and product_name depends only on product_id — partial dependencies on the composite key cause update & insertion anomalies.',
    tables: [
      {
        name: 'retail_line_flat_1nf',
        pk: ['sale_id', 'product_id'],
        columns: ['sale_id', 'product_id', 'store_id', 'store_name', 'product_name', 'category_name', 'qty', 'unit_price'],
        rows: [
          ['101', 'P1', '1', 'Multan Main', 'USB-C Hub', 'Electronics', '2', '4500'],
          ['101', 'P2', '1', 'Multan Main', 'Wireless Mouse', 'Accessories', '1', '1800'],
          ['102', 'P3', '2', 'Lahore Gulberg', 'Mech Keyboard', 'Accessories', '1', '3200'],
        ],
      },
    ],
  },
  {
    id: '2NF',
    title: 'Second Normal Form (2NF) — Remove Partial Dependencies',
    rule: 'In 1NF and every non-key attribute is fully functionally dependent on the entire primary key. Separate sale header, product master, and line items.',
    fds: [
      'sale_id → store_id, store_name, customer_id',
      'product_id → product_name, unit_price, category_id, category_name',
      '(sale_id, product_id) → quantity, line_price',
      'product_id → category_id → category_name (Transitive Dependency!)',
    ],
    candidateKeys: 'sales:{sale_id}, products:{product_id}, orders:{(sale_id, product_id)}',
    primaryKey: 'sales(sale_id), products(product_id), orders(order_id)',
    anomalyNote: 'Violates 3NF: In products, category_name depends on category_id rather than directly on product_id (transitive dependency), and store_name depends on store_id in sales.',
    tables: [
      {
        name: 'sales_2nf',
        pk: ['sale_id'],
        columns: ['sale_id', 'store_id', 'store_name', 'customer_name'],
        rows: [
          ['101', '1', 'Multan Main', 'Ayesha Khan'],
          ['102', '2', 'Lahore Gulberg', 'Bilal Raza'],
        ],
      },
      {
        name: 'products_2nf',
        pk: ['product_id'],
        columns: ['product_id', 'product_name', 'category_id', 'category_name', 'unit_price'],
        rows: [
          ['P1', 'USB-C Hub', 'C1', 'Electronics', '4500'],
          ['P2', 'Wireless Mouse', 'C2', 'Accessories', '1800'],
        ],
      },
      {
        name: 'orders_2nf',
        pk: ['sale_id', 'product_id'],
        fk: ['sale_id', 'product_id'],
        columns: ['sale_id', 'product_id', 'qty', 'unit_price'],
        rows: [
          ['101', 'P1', '2', '4500'],
          ['101', 'P2', '1', '1800'],
        ],
      },
    ],
  },
  {
    id: '3NF',
    title: 'Third Normal Form (3NF) — Eliminate Transitive Dependencies',
    rule: 'In 2NF and no non-key attribute depends transitively on the primary key. Matches the normalized SALES STORE production design.',
    fds: [
      'store_id → store_name, city',
      'category_id → category_name',
      'product_id → product_name, sku, unit_price, category_id',
      'sale_id → store_id, customer_id, total_amount, payment_method',
      '(store_id, product_id) → inventory.quantity, reorder_level',
    ],
    candidateKeys: 'products:{product_id}, {sku}, {barcode}; stores:{store_id}; categories:{category_id}',
    primaryKey: 'Single-attribute surrogate PKs + FKs (matching 15-table production schema)',
    anomalyNote: '3NF Achieved: Renaming a category or store requires updating exactly 1 row with zero duplication or inconsistency.',
    tables: [
      {
        name: 'stores',
        pk: ['store_id'],
        columns: ['store_id', 'store_name'],
        rows: [
          ['1', 'Multan Main'],
          ['2', 'Lahore Gulberg'],
        ],
      },
      {
        name: 'categories',
        pk: ['category_id'],
        columns: ['category_id', 'category_name'],
        rows: [
          ['C1', 'Electronics'],
          ['C2', 'Accessories'],
        ],
      },
      {
        name: 'products',
        pk: ['product_id'],
        fk: ['category_id'],
        columns: ['product_id', 'product_name', 'category_id', 'unit_price'],
        rows: [
          ['P1', 'USB-C Hub', 'C1', '4500'],
          ['P2', 'Wireless Mouse', 'C2', '1800'],
        ],
      },
      {
        name: 'sales & orders',
        pk: ['sale_id / order_id'],
        fk: ['store_id', 'sale_id', 'product_id'],
        columns: ['sale_id', 'store_id', 'product_id', 'qty'],
        rows: [
          ['101', '1', 'P1', '2'],
          ['101', '1', 'P2', '1'],
        ],
      },
    ],
  },
];

const LAB_ENTITIES = [
  { name: 'stores', pk: 'store_id', x: 60, y: 60 },
  { name: 'categories', pk: 'category_id', x: 60, y: 210 },
  { name: 'products', pk: 'product_id', x: 300, y: 210 },
  { name: 'inventory', pk: '(store_id, product_id)', x: 300, y: 60 },
  { name: 'customers', pk: 'customer_id', x: 560, y: 60 },
  { name: 'sales', pk: 'sale_id', x: 560, y: 210 },
  { name: 'orders', pk: 'order_id', x: 800, y: 210 },
];

const INITIAL_RELS = [
  { id: 'r1', from: 'categories', to: 'products', cardinality: '1:N', fk: 'products.category_id → categories.category_id' },
  { id: 'r2', from: 'stores', to: 'inventory', cardinality: '1:N', fk: 'inventory.store_id → stores.store_id' },
  { id: 'r3', from: 'products', to: 'inventory', cardinality: '1:N', fk: 'inventory.product_id → products.product_id' },
  { id: 'r4', from: 'customers', to: 'sales', cardinality: '1:N', fk: 'sales.customer_id → customers.customer_id' },
  { id: 'r5', from: 'stores', to: 'sales', cardinality: '1:N', fk: 'sales.store_id → stores.store_id' },
  { id: 'r6', from: 'sales', to: 'orders', cardinality: '1:N', fk: 'orders.sale_id → sales.sale_id' },
];

const CONCEPTS = [
  {
    term: 'DBMS vs RDBMS',
    summary: 'A DBMS manages stored files, while an RDBMS (PostgreSQL) models data as mathematical relations (tables) enforcing keys, domains, and relational algebra.',
    example: 'Neon PostgreSQL enforces foreign keys across all 15 SALES STORE tables.',
  },
  {
    term: 'Database Schema',
    summary: 'The structural blueprint defining tables, columns, data types, keys, constraints, views, and functions.',
    example: 'public schema containing stores, products, inventory, sales, orders, and audit_log.',
  },
  {
    term: 'Table, Record & Attribute',
    summary: 'A table (relation) stores entity occurrences; each row is a record (tuple) and each column is an attribute with a strict data domain.',
    example: 'products table → row (product_id=1, product_name="Laptop") → unit_price NUMERIC(10,2).',
  },
  {
    term: 'Relationships & Cardinality',
    summary: 'Logical associations (1:1, 1:N, M:N) linking entities via Primary Keys and Foreign Keys.',
    example: 'stores M:N products is resolved through the associative inventory junction table.',
  },
  {
    term: 'Normalization (1NF → 3NF)',
    summary: 'Systematic decomposition removing repeating groups, partial dependencies, and transitive dependencies to prevent update/delete anomalies.',
    example: 'Extracting categories out of products removes transitive dependency product_id → category_id → category_name.',
  },
  {
    term: 'Transactions & ACID',
    summary: 'Atomic, Consistent, Isolated, Durable execution units ensuring multi-step operations succeed together or roll back cleanly.',
    example: 'Checkout creates sales + orders + inventory deduction inside BEGIN ... COMMIT/ROLLBACK.',
  },
  {
    term: 'Indexes',
    summary: 'B-Tree data structures accelerating WHERE, JOIN, and ORDER BY lookups without full sequential table scans.',
    example: 'Primary key and SKU/barcode unique indexes on products.',
  },
  {
    term: 'Views',
    summary: 'Named virtual tables stored as SQL queries to simplify reporting and restrict column exposure.',
    example: 'Sales analytics or low-stock summary views queried in SQL Playground.',
  },
  {
    term: 'Triggers & Stored Functions',
    summary: 'Server-side PL/pgSQL logic executed automatically on DML events (triggers) or invoked via SQL (stored functions).',
    example: 'fn_place_sale() encapsulates checkout validation and inventory updates inside PostgreSQL.',
  },
];

export function DbmsLabPage() {
  const [tab, setTab] = useState<LabTab>('normalization');
  const [normIdx, setNormIdx] = useState(0);

  // ER Lab state
  const [rels, setRels] = useState(INITIAL_RELS);
  const [erFrom, setErFrom] = useState('products');
  const [erTo, setErTo] = useState('orders');
  const [erCard, setErCard] = useState<'1:1' | '1:N' | 'M:N'>('1:N');

  // Keys & Constraints simulator state
  const [testQty, setTestQty] = useState<string>('-5');
  const [testProdName, setTestProdName] = useState<string>('Wireless Scanner');
  const [testCatId, setTestCatId] = useState<string>('999');
  const [testSku, setTestSku] = useState<string>('SKU-1001');

  const currentNorm = NORM_STEPS[normIdx];

  const constraintEvaluations = useMemo(() => {
    const qtyNum = Number(testQty);
    const catNum = Number(testCatId);
    const validCategories = [1, 2, 3, 4, 5];
    const existingSkus = ['SKU-1001', 'SKU-1002'];

    return [
      {
        constraint: 'NOT NULL (products.product_name)',
        passed: testProdName.trim().length > 0,
        detail:
          testProdName.trim().length > 0
            ? `Valid non-null string "${testProdName.trim()}".`
            : 'SQLSTATE 23502: null value in column "product_name" violates not-null constraint.',
      },
      {
        constraint: 'CHECK (inventory.quantity >= 0)',
        passed: !Number.isNaN(qtyNum) && qtyNum >= 0,
        detail:
          !Number.isNaN(qtyNum) && qtyNum >= 0
            ? `Quantity ${qtyNum} satisfies CHECK (quantity >= 0).`
            : `SQLSTATE 23514: new row for relation "inventory" violates check constraint (quantity=${testQty} < 0).`,
      },
      {
        constraint: 'FOREIGN KEY (products.category_id → categories.category_id)',
        passed: validCategories.includes(catNum),
        detail: validCategories.includes(catNum)
          ? `Referential integrity satisfied: category_id=${catNum} exists in parent table categories.`
          : `SQLSTATE 23503: insert or update on table "products" violates foreign key constraint — key (category_id)=(${testCatId}) is not present in table "categories".`,
      },
      {
        constraint: 'UNIQUE (products.sku)',
        passed: testSku.trim().length > 0 && !existingSkus.includes(testSku.trim().toUpperCase()),
        detail:
          testSku.trim().length > 0 && !existingSkus.includes(testSku.trim().toUpperCase())
            ? `Candidate key "${testSku}" is unique.`
            : `SQLSTATE 23505: duplicate key value violates unique constraint "products_sku_key" (existing: ${existingSkus.join(', ')}).`,
      },
    ];
  }, [testQty, testProdName, testCatId, testSku]);

  const handleAddRelation = () => {
    if (erFrom === erTo) return;
    const id = `r-${Date.now()}`;
    const fkLabel =
      erCard === 'M:N'
        ? `Requires associative junction table between ${erFrom} & ${erTo}`
        : `${erTo}.${erFrom.replace(/s$/, '')}_id → ${erFrom}.${erFrom.replace(/s$/, '')}_id`;
    setRels((prev) => [...prev, { id, from: erFrom, to: erTo, cardinality: erCard, fk: fkLabel }]);
  };

  const exportErSvg = () => {
    const svgEl = document.getElementById('dbms-lab-er-svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgEl);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sales_store_er_model.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit dark:bg-slate-900">
        {(
          [
            { id: 'normalization', label: 'A. Normalization Simulator (UNF–3NF)' },
            { id: 'er', label: 'B. ER Modeling Lab' },
            { id: 'keys', label: 'C. Keys & Integrity Constraints' },
            { id: 'concepts', label: 'D. DBMS Concepts Reference' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#162547] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* A. Normalization Simulator */}
      {tab === 'normalization' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Interactive Normalization Progression
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Simplified retail teaching dataset demonstrating how SALES STORE decomposes anomalies from UNF to 3NF (distinct from inspecting the live 15-table schema in Database Explorer).
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {NORM_STEPS.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setNormIdx(idx)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-mono font-semibold transition-colors ${
                      normIdx === idx
                        ? 'bg-blue-700 text-white'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {s.id}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {currentNorm.title}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {currentNorm.rule}
                </p>
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  <span className="font-semibold">Diagnosis: </span>
                  {currentNorm.anomalyNote}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-2.5 text-xs dark:border-slate-800">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">Functional Dependencies</div>
                  <ul className="mt-1 space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {currentNorm.fds.map((fd, i) => (
                      <li key={i}>{fd}</li>
                    ))}
                  </ul>
                </div>
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="font-semibold">Candidate Keys: </span>
                  <span className="font-mono text-[11px]">{currentNorm.candidateKeys}</span>
                </div>
                <div>
                  <span className="font-semibold">Primary Key: </span>
                  <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                    {currentNorm.primaryKey}
                  </span>
                </div>
              </div>
            </div>

            {/* Tables rendered for this step */}
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {currentNorm.tables.map((t) => (
                <div
                  key={t.name}
                  className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between bg-slate-100 px-3 py-2 text-xs font-mono dark:bg-slate-900">
                    <span className="font-semibold text-slate-900 dark:text-white">{t.name}</span>
                    <span className="text-[11px] text-slate-500">
                      PK: {t.pk.join(', ')}
                      {t.fk ? ` · FK: ${t.fk.join(', ')}` : ''}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-[#0F1A33] dark:text-slate-300">
                        <tr>
                          {t.columns.map((c) => (
                            <th key={c} className="px-2.5 py-2 font-mono font-semibold whitespace-nowrap">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {t.rows.map((r, ri) => (
                          <tr key={ri}>
                            {r.map((cell, ci) => (
                              <td key={ci} className="px-2.5 py-1.5 font-mono whitespace-nowrap">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-between">
              <button
                type="button"
                onClick={() => setNormIdx((i) => Math.max(0, i - 1))}
                disabled={normIdx === 0}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium disabled:opacity-40 dark:border-slate-700"
              >
                Previous Stage
              </button>
              <button
                type="button"
                onClick={() => setNormIdx((i) => Math.min(NORM_STEPS.length - 1, i + 1))}
                disabled={normIdx === NORM_STEPS.length - 1}
                className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40"
              >
                Next Stage ({NORM_STEPS[Math.min(NORM_STEPS.length - 1, normIdx + 1)].id})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* B. ER Modeling Lab */}
      {tab === 'er' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              ER Relationship Builder
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Experiment with cardinalities between core SALES STORE entities and see how PK/FK constraints map onto relational tables.
            </p>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Parent Entity (One Side)
              <select
                value={erFrom}
                onChange={(e) => setErFrom(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
              >
                {LAB_ENTITIES.map((e) => (
                  <option key={e.name} value={e.name}>
                    {e.name} (PK: {e.pk})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Target Entity
              <select
                value={erTo}
                onChange={(e) => setErTo(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
              >
                {LAB_ENTITIES.map((e) => (
                  <option key={e.name} value={e.name}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Cardinality
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {(['1:1', '1:N', 'M:N'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setErCard(c)}
                    className={`rounded-lg border py-2 text-xs font-mono font-semibold ${
                      erCard === c
                        ? 'border-blue-600 bg-blue-700 text-white'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAddRelation}
                disabled={erFrom === erTo}
                className="flex-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Add Relationship
              </button>
              <button
                type="button"
                onClick={() => setRels(INITIAL_RELS)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700"
              >
                Reset
              </button>
            </div>

            <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-1.5 max-h-56 overflow-y-auto">
              {rels.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-[11px] font-mono">
                  <span className="truncate text-slate-700 dark:text-slate-300">
                    {r.from} ({r.cardinality}) {r.to}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRels((prev) => prev.filter((x) => x.id !== r.id))}
                    className="ml-2 text-slate-400 hover:text-red-600"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                ER Diagram Preview (SALES STORE Core Entities)
              </span>
              <button
                type="button"
                onClick={exportErSvg}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> Export SVG
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#080F20]">
              <svg id="dbms-lab-er-svg" viewBox="0 0 980 340" className="min-w-[760px] w-full h-auto">
                {rels.map((r) => {
                  const a = LAB_ENTITIES.find((e) => e.name === r.from);
                  const b = LAB_ENTITIES.find((e) => e.name === r.to);
                  if (!a || !b) return null;
                  const x1 = a.x + 85;
                  const y1 = a.y + 32;
                  const x2 = b.x + 85;
                  const y2 = b.y + 32;
                  return (
                    <g key={r.id}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2563EB" strokeWidth="1.8" />
                      <rect
                        x={(x1 + x2) / 2 - 18}
                        y={(y1 + y2) / 2 - 10}
                        width="36"
                        height="18"
                        rx="4"
                        fill="#1D4ED8"
                      />
                      <text
                        x={(x1 + x2) / 2}
                        y={(y1 + y2) / 2 + 3}
                        fontSize="10"
                        fill="#FFFFFF"
                        textAnchor="middle"
                        fontFamily="monospace"
                      >
                        {r.cardinality}
                      </text>
                    </g>
                  );
                })}
                {LAB_ENTITIES.map((e) => (
                  <g key={e.name} transform={`translate(${e.x}, ${e.y})`}>
                    <rect width="170" height="64" rx="8" fill="#0F1A33" stroke="#3B82F6" strokeWidth="1.5" />
                    <text x="12" y="24" fill="#FFFFFF" fontSize="13" fontWeight="bold" fontFamily="monospace">
                      {e.name}
                    </text>
                    <text x="12" y="45" fill="#93C5FD" fontSize="10" fontFamily="monospace">
                      PK: {e.pk}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* C. Keys & Integrity Constraints */}
      {tab === 'keys' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Constraint Violation Simulator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Modify sample attribute inputs below to observe how PostgreSQL keys, NOT NULL, CHECK, and Foreign Key constraints protect retail data integrity.
            </p>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              products.product_name (NOT NULL)
              <input
                type="text"
                value={testProdName}
                onChange={(e) => setTestProdName(e.target.value)}
                placeholder="Clear text to trigger NOT NULL violation"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              inventory.quantity (CHECK quantity &gt;= 0)
              <input
                type="number"
                value={testQty}
                onChange={(e) => setTestQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              products.category_id (FK valid IDs: 1–5)
              <input
                type="number"
                value={testCatId}
                onChange={(e) => setTestCatId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              products.sku (UNIQUE; existing: SKU-1001, SKU-1002)
              <input
                type="text"
                value={testSku}
                onChange={(e) => setTestSku(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
              />
            </label>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {constraintEvaluations.map((ev) => (
              <div
                key={ev.constraint}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                    {ev.constraint}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      ev.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {ev.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    {ev.passed ? 'Passed' : 'Rejected'}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-xs text-slate-600 dark:text-slate-300">{ev.detail}</p>
              </div>
            ))}

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <KeyRound className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                Key Taxonomy in SALES STORE
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <div>
                  <span className="font-semibold">Primary Key:</span> Uniquely identifies rows (<code className="font-mono">sale_id</code>, <code className="font-mono">product_id</code>).
                </div>
                <div>
                  <span className="font-semibold">Composite Key:</span> Pair <code className="font-mono">(store_id, product_id)</code> prevents duplicate SKU rows per store.
                </div>
                <div>
                  <span className="font-semibold">Candidate Key:</span> Minimal superkeys like <code className="font-mono">sku</code>, <code className="font-mono">barcode</code>, <code className="font-mono">email</code>.
                </div>
                <div>
                  <span className="font-semibold">Foreign Key:</span> Enforces referential integrity across parent-child tables.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* D. Concepts Reference */}
      {tab === 'concepts' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {CONCEPTS.map((c) => (
            <div
              key={c.term}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5 dark:border-slate-800 dark:bg-[#0F1A33]"
            >
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <Layers className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                {c.term}
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{c.summary}</p>
              <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] font-mono text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                SALES STORE: {c.example}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
