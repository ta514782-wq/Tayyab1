import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { AppRoute } from '../types.ts';

interface WalkthroughStep {
  title: string;
  summary: string;
  talkingPoints: string[];
  targetRoute: AppRoute;
  targetLabel: string;
}

const STEPS: WalkthroughStep[] = [
  {
    title: 'Project Introduction',
    summary: 'SALES STORE is a multi-store retail inventory, sales, and interactive DBMS learning platform developed for COMP 351 at CASPAM, BZU Multan.',
    talkingPoints: [
      'Project Owner: Tayyab Ali (BS Mathematics Post-ADP, 4th Semester) · Instructor: Dr. Imran Javaid.',
      'Combines real enterprise retail workflows with live PostgreSQL educational modules.',
    ],
    targetRoute: '/documentation',
    targetLabel: 'View Project Docs',
  },
  {
    title: 'Practical Retail Problem',
    summary: 'Multi-branch stores struggle with stock desynchronization, overselling, unvalidated manual entries, and delayed branch analytics.',
    talkingPoints: [
      'A single spreadsheet cannot safely handle concurrent cashiers across multiple stores.',
      'Relational integrity + ACID transactions solve overselling and reporting drift at the database layer.',
    ],
    targetRoute: '/dashboard',
    targetLabel: 'View Live Dashboard',
  },
  {
    title: 'Stakeholders',
    summary: 'Designed around real organizational roles: System Admins, Store Managers, Cashiers, Customers, and Suppliers.',
    talkingPoints: [
      'Each user links to roles and optional store_id in PostgreSQL.',
      'Role dashboards and API permissions align capabilities to each stakeholder.',
    ],
    targetRoute: '/security',
    targetLabel: 'Open Roles & Access',
  },
  {
    title: 'Main Analytics Dashboard',
    summary: 'Derives 12 live KPIs and 8 interactive Chart.js visualizations directly from Neon PostgreSQL queries.',
    talkingPoints: [
      'Zero fabricated numbers: filters by Store, Category, and Date Range query PostgreSQL dynamically.',
      'Includes Revenue Trend, Category, Store, Payment Method, Order Status, Inventory Health, and Hourly Sales.',
    ],
    targetRoute: '/dashboard',
    targetLabel: 'Open Dashboard',
  },
  {
    title: 'Database Architecture',
    summary: 'Strict three-tier separation: React UI → Express API (Parameterized SQL & JWT) → Neon PostgreSQL.',
    talkingPoints: [
      'Browser never touches DATABASE_URL or connects directly to PostgreSQL.',
      'Connection pool handles Neon SSL handshakes and reports honest health telemetry.',
    ],
    targetRoute: '/database-explorer',
    targetLabel: 'Inspect Live Schema',
  },
  {
    title: 'Interactive ER Diagram',
    summary: 'Visualizes all discovered PostgreSQL tables, primary keys, foreign keys, and cardinalities directly from information_schema.',
    talkingPoints: [
      'Supports zoom, pan, node dragging, and click-to-highlight relationship tracing.',
      'Never invents unverified foreign keys.',
    ],
    targetRoute: '/database-explorer',
    targetLabel: 'Explore ER Diagram',
  },
  {
    title: '15 Core Database Tables',
    summary: 'Covers Retail (stores, categories, products, customers, sales, orders, inventory, stock_movements), Supply Chain (suppliers, purchase_orders, purchase_order_items), Security (roles, role_dashboards, users), and audit_log.',
    talkingPoints: [
      'Every table structure, column type, default, check constraint, and sample record is inspectable live.',
    ],
    targetRoute: '/database-explorer',
    targetLabel: 'Browse All Tables',
  },
  {
    title: 'Normalization (UNF → 3NF)',
    summary: 'Demonstrates step-by-step decomposition from repeating-group retail sheets into 3NF tables.',
    talkingPoints: [
      '1NF enforces atomic cells; 2NF removes partial dependencies on composite keys; 3NF removes transitive dependencies like category names.',
    ],
    targetRoute: '/dbms-lab',
    targetLabel: 'Launch Normalization Simulator',
  },
  {
    title: 'SQL Implementation',
    summary: 'Interactive SQL Playground executing live SELECT, JOIN, Aggregation, Subquery, View, and CTE Window queries against Neon.',
    talkingPoints: [
      'Read-only queries run inside BEGIN READ ONLY with a 5-second timeout.',
      'CRUD demo templates execute safely inside BEGIN ... ROLLBACK.',
    ],
    targetRoute: '/sql-playground',
    targetLabel: 'Open SQL Playground',
  },
  {
    title: 'CRUD Operations',
    summary: 'Full Create, Read, Update, and Delete workflows for products, categories, suppliers, and store restocking.',
    talkingPoints: [
      'Protected by server-side JWT authentication and foreign key integrity checks.',
      'Every mutation logs an accountability trail in audit_log.',
    ],
    targetRoute: '/inventory',
    targetLabel: 'Open Inventory CRUD',
  },
  {
    title: 'Sales Transaction Workflow',
    summary: 'Retail POS checkout executes inside PostgreSQL transaction logic (calling fn_place_sale when present or BEGIN/FOR UPDATE/COMMIT).',
    talkingPoints: [
      'Frontend never deducts stock independently.',
      'Generates official receipts with live line items from orders.',
    ],
    targetRoute: '/sales',
    targetLabel: 'Open Sales Checkout',
  },
  {
    title: 'Inventory Update & Stock Integrity',
    summary: 'Composite store-product inventory prevents negative stock and logs stock_movements.',
    talkingPoints: [
      'Transaction Lab proves that insufficient stock rolls back the entire sale with 0 partial updates.',
    ],
    targetRoute: '/transaction-lab',
    targetLabel: 'Open Transaction Lab',
  },
  {
    title: 'Security & Access Control',
    summary: 'Passwords verified via bcrypt/scrypt, JWT held in memory, parameterized SQL everywhere, and live audit_log exploration.',
    talkingPoints: [
      'Honest RLS reporting: checks pg_class.relrowsecurity dynamically rather than making false claims.',
    ],
    targetRoute: '/security',
    targetLabel: 'Open Security Module',
  },
  {
    title: 'Interactive Visualizations & BI Reports',
    summary: '10 business intelligence reports with date, store, and category filtering plus CSV & Print/PDF export.',
    talkingPoints: [
      'Bridges raw relational tuples into executive retail decision support.',
    ],
    targetRoute: '/reports',
    targetLabel: 'Open Reports & BI',
  },
  {
    title: 'Testing & Quality Assurance',
    summary: 'Live executable QA suite testing DB connectivity, schema completeness, SQL injection guardrails, and transaction rollback.',
    talkingPoints: [
      'Tests report actual measured latency and outcomes rather than static checkboxes.',
    ],
    targetRoute: '/testing',
    targetLabel: 'Run QA Suite',
  },
  {
    title: 'Industrial Application',
    summary: 'Architecture directly scales to multi-branch pharmacies, supermarkets, electronics chains, and wholesale distributors.',
    talkingPoints: [
      'Deployed on Vercel serverless + Neon PostgreSQL for zero-maintenance cloud availability.',
    ],
    targetRoute: '/reports',
    targetLabel: 'Inspect Store Reports',
  },
  {
    title: 'Conclusion & Rubric Alignment',
    summary: 'Demonstrates all 13 COMP 351 rubric criteria totaling 100 marks through live working database engineering.',
    talkingPoints: [
      'Ready for professor evaluation and live viva questioning.',
    ],
    targetRoute: '/competition-rubric',
    targetLabel: 'View 13-Criteria Rubric',
  },
];

const VIVA_QA = [
  {
    q: 'Why did you use an inventory junction table between stores and products?',
    a: 'Because stores and products have a Many-to-Many (M:N) relationship: one store stocks many products, and one product is stocked in many stores with different quantities and reorder levels. The inventory table resolves M:N using (store_id, product_id).',
  },
  {
    q: 'How does SALES STORE prevent overselling when two cashiers sell the last item simultaneously?',
    a: 'During checkout, PostgreSQL locks the inventory row using SELECT ... FOR UPDATE inside an ACID transaction (or inside fn_place_sale). The second transaction waits until the first commits or rolls back, then sees the updated stock and aborts if insufficient.',
  },
  {
    q: 'How do you prove 3NF normalization in your schema?',
    a: 'All attributes are atomic (1NF); order line items live in orders rather than repeating in sales (2NF); and transitive attributes like category_name and role_name are extracted into categories and roles referenced by foreign keys (3NF).',
  },
  {
    q: 'How is SQL injection prevented across the API and SQL Playground?',
    a: 'All application routes pass user inputs strictly as parameterized bind values ($1, $2) to node-postgres. The SQL Playground further enforces server-side AST/keyword validation, blocks stacked statements and credential columns, and executes queries inside BEGIN READ ONLY with a 5,000ms statement_timeout.',
  },
  {
    q: 'What happens if an error occurs halfway through recording a sale?',
    a: 'Because the header insert (sales), line-item inserts (orders), and inventory deduction execute inside a single PostgreSQL BEGIN ... COMMIT block, any constraint failure or error triggers an immediate ROLLBACK, leaving zero partial rows.',
  },
  {
    q: 'Is PostgreSQL Row-Level Security (RLS) active, or how is store isolation enforced?',
    a: 'The Security module inspects pg_class.relrowsecurity live. Unless RLS policies are explicitly enabled in PostgreSQL, store isolation is enforced via server-side JWT role/store authorization checks in Express middleware and relational store_id foreign keys.',
  },
];

export function CompetitionDemoPage() {
  const { navigate } = useApp();
  const [stepIdx, setStepIdx] = useState(0);
  const [openQa, setOpenQa] = useState<number | null>(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const current = STEPS[stepIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setStepIdx((i) => Math.min(STEPS.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setStepIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && stageRef.current) {
      stageRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  return (
    <div className="space-y-6">
      {/* Guided Presentation Stage */}
      <div
        ref={stageRef}
        className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#0F1A33]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
              Slide {stepIdx + 1} of {STEPS.length}
            </span>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
              {current.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>
            <button
              type="button"
              onClick={() => navigate(current.targetRoute)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {current.targetLabel} <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="py-6 space-y-5">
          <p className="max-w-3xl text-base leading-relaxed text-slate-700 dark:text-slate-200">
            {current.summary}
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Presenter Talking Points
            </div>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
              {current.talkingPoints.map((tp, i) => (
                <li key={i}>{tp}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Step Indicator Dots & Prev/Next */}
        <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStepIdx(idx)}
                title={s.title}
                className={`h-7 w-7 rounded-md font-mono text-[11px] font-semibold transition-colors ${
                  idx === stepIdx
                    ? 'bg-blue-700 text-white'
                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              disabled={stepIdx === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium disabled:opacity-40 dark:border-slate-700"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
              disabled={stepIdx === STEPS.length - 1}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Viva Preparation Q&A */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#0F1A33]">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Viva Preparation — Questions &amp; Grounded Answers
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Prepared answers strictly matching the actual SALES STORE PostgreSQL schema and backend implementation.
        </p>

        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {VIVA_QA.map((item, idx) => {
            const isOpen = openQa === idx;
            return (
              <div key={idx} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenQa(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-slate-900 dark:text-white"
                >
                  <span>{item.q}</span>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
                {isOpen && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
