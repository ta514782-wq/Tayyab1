import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type { AppRoute } from '../types.ts';

interface RubricRow {
  criterion: string;
  marks: number;
  evidence: string;
  route: AppRoute;
  moduleName: string;
}

const RUBRIC_ROWS: RubricRow[] = [
  {
    criterion: 'Course knowledge',
    marks: 10,
    evidence: 'Interactive DBMS Learning Lab explaining keys, constraints, ACID, views, triggers, and stored functions using SALES STORE.',
    route: '/dbms-lab',
    moduleName: 'DBMS Learning Lab',
  },
  {
    criterion: 'Problem formulation and requirements',
    marks: 5,
    evidence: '21-section specification covering retail problem statement, stakeholders, functional/non-functional specs, and business rules.',
    route: '/documentation',
    moduleName: 'Project Documentation',
  },
  {
    criterion: 'Database modelling',
    marks: 10,
    evidence: 'Interactive ER Diagram with zoom, pan, node dragging, cardinality markers, and live foreign key edge highlighting.',
    route: '/database-explorer',
    moduleName: 'Interactive ER Diagram',
  },
  {
    criterion: 'Relational design and normalization',
    marks: 10,
    evidence: 'Database Explorer inspecting live 15-table keys/constraints paired with the interactive UNF → 1NF → 2NF → 3NF Simulator.',
    route: '/dbms-lab',
    moduleName: 'Normalization Simulator',
  },
  {
    criterion: 'Database implementation',
    marks: 10,
    evidence: 'Live Neon PostgreSQL connection pool, dynamic information_schema introspection, and real-time row telemetry.',
    route: '/database-explorer',
    moduleName: 'Database Explorer',
  },
  {
    criterion: 'SQL implementation',
    marks: 10,
    evidence: 'Interactive SQL Playground supporting SELECT, JOIN, Aggregation, Subqueries, Views, CTEs, and sandboxed CRUD demos.',
    route: '/sql-playground',
    moduleName: 'SQL Playground',
  },
  {
    criterion: 'Transactions, security and reliability',
    marks: 10,
    evidence: 'Live Transaction & Rollback Lab (BEGIN/COMMIT/ROLLBACK) plus Security module with JWT RBAC, bcrypt/scrypt, and audit_log.',
    route: '/transaction-lab',
    moduleName: 'Transaction & Security Labs',
  },
  {
    criterion: 'Interactive visualizations and dashboards',
    marks: 10,
    evidence: 'Main Dashboard with 12 live KPIs and 8 filtered Chart.js charts plus 10 Business Intelligence reports.',
    route: '/dashboard',
    moduleName: 'Analytics Dashboard',
  },
  {
    criterion: 'Website design and UX',
    marks: 5,
    evidence: 'Responsive enterprise navigation shell, light/dark mode, accessible dialogs, loading/empty/error states, and tabular numerals.',
    route: '/dashboard',
    moduleName: 'Design System',
  },
  {
    criterion: 'Practical and industrial applications',
    marks: 5,
    evidence: 'Working multi-store Inventory CRUD, store-scoped restocking, barcode POS checkout, and printable official receipts.',
    route: '/sales',
    moduleName: 'Inventory & Sales Workflows',
  },
  {
    criterion: 'Testing and documentation',
    marks: 5,
    evidence: 'Live executable Testing & QA suite paired with complete 21-section project documentation and README.',
    route: '/testing',
    moduleName: 'Testing & Documentation',
  },
  {
    criterion: 'Originality and innovation',
    marks: 5,
    evidence: 'Unified retail operations + interactive DBMS Learning Lab + Guided 17-step Competition Presenter Mode.',
    route: '/dbms-lab',
    moduleName: 'Learning Lab & Demo Mode',
  },
  {
    criterion: 'Presentation and viva',
    marks: 5,
    evidence: 'Fullscreen 17-step guided walkthrough with direct module links and project-grounded Viva Q&A.',
    route: '/competition-demo',
    moduleName: 'Competition Demo',
  },
];

export function RubricPage() {
  const { navigate } = useApp();
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const totalMarks = RUBRIC_ROWS.reduce((acc, r) => acc + r.marks, 0);
  const verifiedCount = RUBRIC_ROWS.filter((r) => checked[r.criterion]).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            COMP 351 Competition Rubric Alignment (Total: {totalMarks} Marks)
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Maps each of the 13 evaluation criteria to its working implementation in SALES STORE. Final marks are determined solely by Dr. Imran Javaid during evaluation.
          </p>
        </div>
        <div className="text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
          Demo Checklist: {verifiedCount} / {RUBRIC_ROWS.length} inspected
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Inspected</th>
                <th className="px-4 py-3 font-semibold">Criterion</th>
                <th className="px-4 py-3 text-right font-semibold">Max Marks</th>
                <th className="px-4 py-3 font-semibold">Working Evidence in SALES STORE</th>
                <th className="px-4 py-3 text-right font-semibold">Module Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {RUBRIC_ROWS.map((row) => (
                <tr key={row.criterion} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={Boolean(checked[row.criterion])}
                      onChange={(e) =>
                        setChecked((prev) => ({ ...prev, [row.criterion]: e.target.checked }))
                      }
                      aria-label={`Mark ${row.criterion} inspected`}
                      className="h-4 w-4 rounded accent-blue-700"
                    />
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {row.criterion}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {row.marks}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{row.evidence}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => navigate(row.route)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      {row.moduleName} <ExternalLink className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <td className="px-4 py-3" colSpan={2}>
                  Total Competition Rubric Marks
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">{totalMarks}</td>
                <td className="px-4 py-3 text-slate-500" colSpan={2}>
                  All 13 criteria mapped to live application routes
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
