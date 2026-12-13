import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { EXPECTED_TABLES } from '../data/referenceSchema.ts';
import { api } from '../lib/api.ts';
import type { SchemaIntrospection } from '../types.ts';

export function DocumentationPage() {
  const { health } = useApp();
  const [schema, setSchema] = useState<SchemaIntrospection | null>(null);

  useEffect(() => {
    if (!health?.connected) return;
    api
      .get<SchemaIntrospection>('/api/schema')
      .then((res) => setSchema(res))
      .catch(() => {});
  }, [health?.connected]);

  const sections = [
    { id: 'overview', title: '1. Project Overview' },
    { id: 'problem', title: '2. Problem Statement' },
    { id: 'objectives', title: '3. Objectives' },
    { id: 'stakeholders', title: '4. Stakeholders' },
    { id: 'functional', title: '5. Functional Requirements' },
    { id: 'nonfunctional', title: '6. Non-Functional Requirements' },
    { id: 'rules', title: '7. Business Rules' },
    { id: 'er', title: '8. ER Diagram Summary' },
    { id: 'schema', title: '9. Database Schema (15 Tables)' },
    { id: 'normalization', title: '10. Normalization Explanation' },
    { id: 'relationships', title: '11. Table Relationships' },
    { id: 'functions', title: '12. Stored Functions' },
    { id: 'triggers', title: '13. Triggers' },
    { id: 'views', title: '14. Views' },
    { id: 'sql', title: '15. SQL Examples' },
    { id: 'architecture', title: '16. System Architecture' },
    { id: 'stack', title: '17. Technology Stack' },
    { id: 'security', title: '18. Security Mechanisms' },
    { id: 'testing', title: '19. Testing' },
    { id: 'limitations', title: '20. Limitations' },
    { id: 'future', title: '21. Future Improvements' },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* TOC */}
      <aside className="lg:col-span-3 no-print">
        <div className="sticky top-20 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
              Contents (21 Sections)
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700"
            >
              <Printer className="h-3 w-3" /> Print
            </button>
          </div>
          <nav className="mt-3 max-h-[65vh] overflow-y-auto space-y-1">
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#doc-${s.id}`}
                className="block rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                {s.title}
              </a>
            ))}
          </nav>
        </div>
      </aside>

      {/* Main Content */}
      <article className="lg:col-span-9 space-y-6 rounded-xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#0F1A33] dark:text-slate-300">
        <header className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            SALES STORE — Multi-Store Inventory, Sales &amp; Analytics Platform
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            COMP 351 (Database Management Systems) · BS Mathematics (Post-ADP), 4th Semester · CASPAM, Bahauddin Zakariya University, Multan · Author: Tayyab Ali · Instructor: Dr. Imran Javaid
          </p>
        </header>

        <DocSection id="overview" title="1. Project Overview">
          SALES STORE is a database-backed multi-store retail operations and DBMS educational platform built on Neon PostgreSQL, Node.js/Express, React, and Chart.js. It unifies real-time inventory control, point-of-sale checkout, business intelligence reporting, and interactive database pedagogy in a single auditable system.
        </DocSection>

        <DocSection id="problem" title="2. Problem Statement">
          Multi-branch retail businesses frequently suffer from stock discrepancies, overselling during concurrent checkouts, fragmented spreadsheets, lack of store-level accountability, and manual reporting delays. Without relational constraints and atomic database transactions, partial updates corrupt stock balances and revenue figures.
        </DocSection>

        <DocSection id="objectives" title="3. Objectives">
          <ul className="list-disc pl-5 space-y-1">
            <li>Eliminate data redundancy via 3NF relational schema design across 15 core tables.</li>
            <li>Prevent negative or inconsistent inventory using PostgreSQL transactions, row locks, and constraints.</li>
            <li>Deliver live store, category, payment, and time-series analytics directly from SQL queries.</li>
            <li>Provide an interactive educational environment explaining ER modeling, normalization, SQL, and ACID properties using the actual database.</li>
          </ul>
        </DocSection>

        <DocSection id="stakeholders" title="4. Stakeholders">
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>System Administrators:</strong> Manage users, roles, global stores, and security audit logs.</li>
            <li><strong>Store Managers:</strong> Oversee branch inventory, restocking, purchase orders, and store KPIs.</li>
            <li><strong>Cashiers / Sales Associates:</strong> Process customer purchases through transactional POS checkout.</li>
            <li><strong>Customers &amp; Suppliers:</strong> External retail buyers and wholesale replenishment vendors.</li>
            <li><strong>Academic Evaluators:</strong> Instructor and competition reviewers inspecting live DBMS architecture.</li>
          </ul>
        </DocSection>

        <DocSection id="functional" title="5. Functional Requirements">
          Multi-store product CRUD, store-specific stock tracking, barcode/SKU lookup, transactional checkout, automated stock movement logging, 10 analytical BI reports, live schema/ER introspection, controlled SQL playground, and role-based JWT authentication.
        </DocSection>

        <DocSection id="nonfunctional" title="6. Non-Functional Requirements">
          ACID atomicity on sales, parameterized SQL injection prevention, bcrypt/scrypt password verification, sub-second pooled Neon query latency, WCAG AA accessible light/dark UI, and Vercel serverless deployability.
        </DocSection>

        <DocSection id="rules" title="7. Business Rules">
          <ol className="list-decimal pl-5 space-y-1">
            <li>Every branch inventory and sale record is scoped by <code className="font-mono">store_id</code>.</li>
            <li>Stock quantity must never become negative; insufficient stock aborts the transaction.</li>
            <li>Frontend JavaScript never deducts inventory directly; PostgreSQL functions/triggers/transactions execute all stock changes.</li>
            <li>Every write operation requires server-verified authentication and appropriate role permissions.</li>
            <li>Critical mutations write an accountability entry to <code className="font-mono">audit_log</code>.</li>
          </ol>
        </DocSection>

        <DocSection id="er" title="8. ER Diagram Summary">
          The conceptual ER model links <code className="font-mono">stores</code> and <code className="font-mono">products</code> through the associative <code className="font-mono">inventory</code> entity (resolving M:N), decomposes sales into <code className="font-mono">sales</code> (header) and <code className="font-mono">orders</code> (line items), normalizes <code className="font-mono">categories</code> and <code className="font-mono">suppliers</code>, and integrates RBAC (<code className="font-mono">roles</code>, <code className="font-mono">role_dashboards</code>, <code className="font-mono">users</code>). Visit the interactive Database Explorer to inspect live edges.
        </DocSection>

        <DocSection id="schema" title="9. Database Schema (15 Tables)">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {EXPECTED_TABLES.map((t) => (
              <div key={t.name} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                <span className="font-mono font-bold text-slate-900 dark:text-white">{t.name}</span>
                <span className="ml-2 text-[11px] text-blue-700 dark:text-blue-400">({t.domain})</span>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{t.description}</p>
              </div>
            ))}
          </div>
        </DocSection>

        <DocSection id="normalization" title="10. Normalization Explanation">
          All operational entities satisfy Third Normal Form (3NF): attributes are atomic (1NF), non-key columns depend on the entire primary key (2NF, e.g. separating <code className="font-mono">sales</code> headers from <code className="font-mono">orders</code> line items), and transitive dependencies are eliminated (3NF, e.g. extracting <code className="font-mono">categories</code> and <code className="font-mono">roles</code> into lookup tables).
        </DocSection>

        <DocSection id="relationships" title="11. Table Relationships">
          Enforced via PostgreSQL Foreign Keys: <code className="font-mono">products.category_id → categories</code>, <code className="font-mono">inventory.(store_id, product_id) → stores, products</code>, <code className="font-mono">sales.store_id → stores</code>, <code className="font-mono">orders.sale_id → sales</code>, <code className="font-mono">purchase_orders.supplier_id → suppliers</code>, <code className="font-mono">users.role_id → roles</code>.
        </DocSection>

        <DocSection id="functions" title="12. Stored Functions">
          {schema ? (
            schema.functions.length > 0 ? (
              <ul className="list-disc pl-5 font-mono text-xs space-y-1">
                {schema.functions.map((f, idx) => (
                  <li key={`${f.name}-${f.arguments}-${idx}`}>
                    {f.name}({f.arguments}) → {f.returnType} ({f.language})
                  </li>
                ))}
              </ul>
            ) : (
              'No user-defined functions detected in the currently connected public schema.'
            )
          ) : (
            'Connect Neon PostgreSQL to inspect live stored functions such as fn_place_sale via pg_proc.'
          )}
        </DocSection>

        <DocSection id="triggers" title="13. Triggers">
          {schema ? (
            schema.triggers.length > 0 ? (
              <ul className="list-disc pl-5 font-mono text-xs space-y-1">
                {schema.triggers.map((tr, idx) => (
                  <li key={`${tr.tableName}-${tr.triggerName}-${tr.event}-${idx}`}>
                    {tr.triggerName} ({tr.timing} {tr.event} ON {tr.tableName})
                  </li>
                ))}
              </ul>
            ) : (
              'No triggers detected in the currently connected public schema.'
            )
          ) : (
            'Connect Neon PostgreSQL to inspect live triggers from information_schema.triggers.'
          )}
        </DocSection>

        <DocSection id="views" title="14. Views">
          {schema ? (
            schema.views.length > 0 ? (
              <ul className="list-disc pl-5 font-mono text-xs space-y-1">
                {schema.views.map((v, idx) => (
                  <li key={`${v.name}-${idx}`}>{v.name}</li>
                ))}
              </ul>
            ) : (
              'No database views currently defined in public schema.'
            )
          ) : (
            'Connect Neon PostgreSQL to inspect live views from information_schema.views.'
          )}
        </DocSection>

        <DocSection id="sql" title="15. SQL Examples">
          The SQL Playground module provides live executable examples across SELECT, controlled transactional CRUD, multi-table JOINs, GROUP BY / HAVING aggregations, scalar &amp; correlated EXISTS subqueries, Views, and CTE Window Functions.
        </DocSection>

        <DocSection id="architecture" title="16. System Architecture">
          <div className="rounded-lg bg-slate-50 p-3 font-mono text-xs dark:bg-slate-900">
            React UI + Chart.js → Fetch API Client → Express REST API (/api/*) → JWT Auth &amp; Role Checks → Parameterized SQL / Stored Functions → Neon PostgreSQL (Constraints, Triggers, Transactions)
          </div>
        </DocSection>

        <DocSection id="stack" title="17. Technology Stack">
          Frontend: React 19, TypeScript, Tailwind CSS v4, Chart.js, Lucide Icons. Backend: Node.js, Express, pg (node-postgres), jsonwebtoken, bcryptjs. Database: Neon Serverless PostgreSQL. Deployment: Vercel + GitHub.
        </DocSection>

        <DocSection id="security" title="18. Security Mechanisms">
          Server-only environment secrets (<code className="font-mono">DATABASE_URL</code>, <code className="font-mono">JWT_SECRET</code>), parameterized queries (<code className="font-mono">$1, $2</code>), password hash verification, in-memory Bearer JWT sessions, read-only SQL playground isolation, sensitive column redaction, and live <code className="font-mono">audit_log</code> recording.
        </DocSection>

        <DocSection id="testing" title="19. Testing">
          Verified via the live Testing &amp; QA module covering PostgreSQL connectivity, schema completeness, SQL injection rejection, read-only timeout enforcement, and atomic transaction rollback checks.
        </DocSection>

        <DocSection id="limitations" title="20. Limitations">
          <ul className="list-disc pl-5 space-y-1">
            <li>PostgreSQL Row-Level Security (RLS) is checked dynamically; unless enabled in the database, store isolation relies on backend API authorization checks and relational foreign keys.</li>
            <li>Public SQL Playground blocks arbitrary persistent DML to protect production tables, demonstrating DML safely inside rolled-back sandboxes.</li>
          </ul>
        </DocSection>

        <DocSection id="future" title="21. Future Improvements">
          PostgreSQL RLS policy activation per session tenant, automated supplier purchase-order receiving workflows, hardware barcode scanner WebUSB integration, and scheduled materialized views for multi-year forecasting.
        </DocSection>
      </article>
    </div>
  );
}

function DocSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={`doc-${id}`} className="scroll-mt-20 space-y-2">
      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{title}</h3>
      <div className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">{children}</div>
    </section>
  );
}
