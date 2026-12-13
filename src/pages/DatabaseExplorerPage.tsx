import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  GitFork,
  KeyRound,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { EXPECTED_TABLES, TABLE_POSITIONS } from '../data/referenceSchema.ts';
import { api, formatNumber } from '../lib/api.ts';
import type { IntrospectedTable, SchemaIntrospection } from '../types.ts';

export function DatabaseExplorerPage() {
  const { health, healthLoading, refreshHealth } = useApp();
  const [schema, setSchema] = useState<SchemaIntrospection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedTable, setSelectedTable] = useState<string>('sales');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'er' | 'structure' | 'sample' | 'objects'>('er');

  // Sample records state
  const [sampleData, setSampleData] = useState<{
    columns: string[];
    redactedColumns: string[];
    rows: Record<string, unknown>[];
  } | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  // Interactive ER Diagram pan/zoom/node positions
  const [zoom, setZoom] = useState(0.82);
  const [pan, setPan] = useState({ x: 20, y: 20 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>(TABLE_POSITIONS);
  const [draggingNode, setDraggingNode] = useState<{ name: string; offsetX: number; offsetY: number } | null>(null);
  const [erExpanded, setErExpanded] = useState(false);

  const loadSchema = useCallback(async () => {
    if (!health?.connected) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<SchemaIntrospection>('/api/schema');
      setSchema(res);
      if (res.tables.length > 0) {
        setSelectedTable((prev) => (res.tables.some((t) => t.name === prev) ? prev : res.tables[0].name));
        setNodePositions((prev) => {
          const next = { ...prev };
          res.tables.forEach((t, idx) => {
            if (!next[t.name]) {
              next[t.name] = {
                x: 40 + (idx % 4) * 260,
                y: 40 + Math.floor(idx / 4) * 190,
              };
            }
          });
          return next;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect PostgreSQL schema.');
    } finally {
      setLoading(false);
    }
  }, [health?.connected]);

  useEffect(() => {
    loadSchema();
  }, [loadSchema]);

  const loadSample = useCallback(
    async (tableName: string) => {
      if (!health?.connected || !tableName) return;
      setSampleLoading(true);
      try {
        const res = await api.get<{
          columns: string[];
          redactedColumns: string[];
          rows: Record<string, unknown>[];
        }>(`/api/schema/sample/${encodeURIComponent(tableName)}`);
        setSampleData(res);
      } catch {
        setSampleData(null);
      } finally {
        setSampleLoading(false);
      }
    },
    [health?.connected]
  );

  useEffect(() => {
    if (activeTab === 'sample' && selectedTable && health?.connected) {
      loadSample(selectedTable);
    }
  }, [activeTab, selectedTable, health?.connected, loadSample]);

  const tablesList: IntrospectedTable[] = useMemo(() => schema?.tables ?? [], [schema]);

  const filteredTables = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return tablesList;
    return tablesList.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [tablesList, searchTerm]);

  const currentTable = useMemo(
    () => tablesList.find((t) => t.name === selectedTable) ?? null,
    [tablesList, selectedTable]
  );

  const tableGuide = EXPECTED_TABLES.find((g) => g.name === selectedTable);

  // All FK edges across schema
  const edges = useMemo(() => {
    const list: {
      id: string;
      fromTable: string;
      fromColumn: string;
      toTable: string;
      toColumn: string;
      constraintName: string;
    }[] = [];
    for (const t of tablesList) {
      for (const fk of t.foreignKeys) {
        list.push({
          id: `${t.name}.${fk.constraintName}.${fk.columnName}->${fk.referencedTable}.${fk.referencedColumn}`,
          fromTable: t.name,
          fromColumn: fk.columnName,
          toTable: fk.referencedTable,
          toColumn: fk.referencedColumn,
          constraintName: fk.constraintName,
        });
      }
    }
    return list;
  }, [tablesList]);

  const relatedTableNames = useMemo(() => {
    const set = new Set<string>([selectedTable]);
    for (const e of edges) {
      if (e.fromTable === selectedTable) set.add(e.toTable);
      if (e.toTable === selectedTable) set.add(e.fromTable);
    }
    return set;
  }, [edges, selectedTable]);

  const incomingReferences = useMemo(
    () => edges.filter((e) => e.toTable === selectedTable),
    [edges, selectedTable]
  );

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingNode) {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - rect.left - pan.x) / zoom - draggingNode.offsetX;
      const y = (e.clientY - rect.top - pan.y) / zoom - draggingNode.offsetY;
      setNodePositions((prev) => ({
        ...prev,
        [draggingNode.name]: { x: Math.max(10, x), y: Math.max(10, y) },
      }));
    } else if (isPanning) {
      setPan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      });
    }
  };

  const stopDragging = () => {
    setIsPanning(false);
    setDraggingNode(null);
  };

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Top Controls & Mode Tabs */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          {(
            [
              { id: 'er', label: 'Interactive ER Diagram' },
              { id: 'structure', label: 'Columns & Constraints' },
              { id: 'sample', label: 'Sample Records' },
              { id: 'objects', label: 'Views, Triggers & Functions' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#162547] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {schema && (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {schema.tables.length} tables · {edges.length} FK constraints · {schema.functions.length} functions
            </span>
          )}
          <button
            type="button"
            onClick={loadSchema}
            disabled={!health?.connected || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Re-Introspect
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Table Directory */}
        <aside className="xl:col-span-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search tables or columns..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {health?.connected ? (
            <div className="max-h-[540px] space-y-1 overflow-y-auto pr-1">
              {filteredTables.map((t) => {
                const isSelected = t.name === selectedTable;
                const isRelated = relatedTableNames.has(t.name) && !isSelected;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setSelectedTable(t.name)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-blue-700 text-white dark:bg-blue-600'
                        : isRelated
                          ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-mono font-medium truncate">
                      <Table2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{t.name}</span>
                    </span>
                    <span
                      className={`tabular-nums text-[11px] shrink-0 ${
                        isSelected ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {formatNumber(t.rowCount)} rows
                    </span>
                  </button>
                );
              })}
              {filteredTables.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-500">
                  No tables match "{searchTerm}".
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Expected 15-Table Architecture (Awaiting Live Connection)
              </div>
              {EXPECTED_TABLES.filter((t) =>
                t.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
              ).map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setSelectedTable(t.name)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs ${
                    selectedTable === t.name
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="font-mono font-medium">{t.name}</span>
                  <span className="text-[11px] opacity-70">{t.domain}</span>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Right Detail / ER Stage */}
        <div className="xl:col-span-9 space-y-6">
          {activeTab === 'er' && (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Drag canvas to pan · Drag any table card to arrange · Click a table to highlight its FK relationships
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-12 text-center font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(0.82);
                      setPan({ x: 20, y: 20 });
                      setNodePositions(TABLE_POSITIONS);
                    }}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Reset layout"
                    aria-label="Reset diagram layout"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setErExpanded((v) => !v)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Toggle canvas height"
                    aria-label="Toggle canvas height"
                  >
                    {erExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {!health?.connected ? (
                <div className="flex h-[420px] flex-col items-center justify-center p-6 text-center">
                  <Database className="h-8 w-8 text-slate-400" />
                  <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Live ER Introspection Awaits Neon Connection
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                    The ER diagram draws actual foreign keys and columns directly from PostgreSQL information_schema so no constraints are ever invented. Connect DATABASE_URL to render the live graph.
                  </p>
                </div>
              ) : (
                <div
                  className={`relative overflow-hidden bg-slate-50 dark:bg-[#080F20] select-none cursor-grab active:cursor-grabbing ${
                    erExpanded ? 'h-[700px]' : 'h-[500px]'
                  }`}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setIsPanning(true);
                      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
                    }
                  }}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseUp={stopDragging}
                  onMouseLeave={stopDragging}
                >
                  <div
                    style={{
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                      transformOrigin: '0 0',
                      width: '1400px',
                      height: '820px',
                    }}
                    className="relative"
                  >
                    {/* SVG Edge Layer */}
                    <svg className="pointer-events-none absolute inset-0 h-full w-full" width="1400" height="820">
                      {edges.map((edge, idx) => {
                        const fromPos = nodePositions[edge.fromTable];
                        const toPos = nodePositions[edge.toTable];
                        if (!fromPos || !toPos) return null;

                        const x1 = fromPos.x + 110;
                        const y1 = fromPos.y + 42;
                        const x2 = toPos.x + 110;
                        const y2 = toPos.y + 42;
                        const isHighlighted =
                          edge.fromTable === selectedTable || edge.toTable === selectedTable;

                        const midX = (x1 + x2) / 2;
                        const pathD = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

                        return (
                          <g key={`${edge.id}-${idx}`}>
                            <path
                              d={pathD}
                              fill="none"
                              stroke={isHighlighted ? '#2563EB' : '#94A3B8'}
                              strokeWidth={isHighlighted ? 2.4 : 1.2}
                              strokeOpacity={isHighlighted ? 0.95 : 0.45}
                            />
                            <text
                              x={(x1 + x2) / 2}
                              y={(y1 + y2) / 2 - 4}
                              fontSize="10"
                              fill={isHighlighted ? '#1D4ED8' : '#64748B'}
                              textAnchor="middle"
                              className="font-mono"
                            >
                              {isHighlighted ? `${edge.fromColumn} (N:1)` : ''}
                            </text>
                          </g>
                        );
                      })}
                    </svg>

                    {/* Table Nodes */}
                    {tablesList.map((table) => {
                      const pos = nodePositions[table.name] ?? { x: 40, y: 40 };
                      const isSelected = table.name === selectedTable;
                      const isRelated = relatedTableNames.has(table.name);
                      return (
                        <div
                          key={table.name}
                          style={{ left: `${pos.x}px`, top: `${pos.y}px`, width: '220px' }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setSelectedTable(table.name);
                            const parentRect = e.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
                            if (parentRect) {
                              const mouseX = (e.clientX - parentRect.left - pan.x) / zoom;
                              const mouseY = (e.clientY - parentRect.top - pan.y) / zoom;
                              setDraggingNode({
                                name: table.name,
                                offsetX: mouseX - pos.x,
                                offsetY: mouseY - pos.y,
                              });
                            }
                          }}
                          className={`absolute rounded-lg border bg-white shadow-sm transition-shadow cursor-pointer dark:bg-[#0F1A33] ${
                            isSelected
                              ? 'z-20 border-blue-600 ring-2 ring-blue-500/30'
                              : isRelated
                                ? 'z-10 border-blue-400 dark:border-blue-700'
                                : 'border-slate-200 opacity-85 hover:opacity-100 dark:border-slate-700'
                          }`}
                        >
                          <div
                            className={`flex items-center justify-between rounded-t-lg px-3 py-2 text-xs font-mono font-semibold ${
                              isSelected
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                            }`}
                          >
                            <span className="truncate">{table.name}</span>
                            <span className="text-[10px] font-normal opacity-80 tabular-nums">
                              {table.rowCount}
                            </span>
                          </div>
                          <div className="max-h-28 overflow-hidden px-3 py-2 space-y-1 text-[11px] font-mono">
                            {table.columns.slice(0, 5).map((col) => (
                              <div
                                key={col.name}
                                className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                              >
                                <span className="truncate">
                                  {col.isPrimaryKey ? 'PK ' : ''}
                                  {col.name}
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0">{col.udtName}</span>
                              </div>
                            ))}
                            {table.columns.length > 5 && (
                              <div className="text-[10px] text-slate-400">
                                +{table.columns.length - 5} more columns
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Selected Table Summary Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {selectedTable}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {tableGuide?.description || 'Live PostgreSQL table inspected from information_schema.'}
                </p>
              </div>
              {currentTable && (
                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  <span>{formatNumber(currentTable.rowCount)} rows</span>
                  <span>·</span>
                  <span>{currentTable.columns.length} columns</span>
                  <span>·</span>
                  <span>{currentTable.foreignKeys.length} outgoing FKs</span>
                </div>
              )}
            </div>

            {activeTab === 'sample' && (
              <div className="mt-4">
                {sampleLoading ? (
                  <div className="py-8 text-center text-xs text-slate-500">Loading sample rows...</div>
                ) : !sampleData || sampleData.rows.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No sample rows returned for {selectedTable}.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sampleData.redactedColumns.length > 0 && (
                      <div className="text-xs text-amber-700 dark:text-amber-400">
                        Security redaction active: hidden sensitive column(s) ({sampleData.redactedColumns.join(', ')}).
                      </div>
                    )}
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                          <tr>
                            {sampleData.columns.map((col) => (
                              <th key={col} className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {sampleData.rows.map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              {sampleData.columns.map((col) => (
                                <td
                                  key={col}
                                  className="max-w-[220px] truncate px-3 py-2 font-mono text-slate-700 dark:text-slate-300"
                                >
                                  {row[col] === null || row[col] === undefined
                                    ? 'NULL'
                                    : typeof row[col] === 'object'
                                      ? JSON.stringify(row[col])
                                      : String(row[col])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {(activeTab === 'structure' || activeTab === 'er') && currentTable && (
              <div className="mt-4 space-y-6">
                {/* Columns Table */}
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Column</th>
                        <th className="px-3 py-2 font-semibold">Type</th>
                        <th className="px-3 py-2 font-semibold">Key / Constraint</th>
                        <th className="px-3 py-2 font-semibold">Nullable</th>
                        <th className="px-3 py-2 font-semibold">Default</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {currentTable.columns.map((col) => {
                        const fk = currentTable.foreignKeys.find((f) => f.columnName === col.name);
                        return (
                          <tr key={col.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-mono font-medium text-slate-900 dark:text-white">
                              {col.name}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                              {col.dataType}
                              {col.maxLength ? `(${col.maxLength})` : ''}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">
                              <div className="flex flex-wrap items-center gap-2">
                                {col.isPrimaryKey && (
                                  <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400">
                                    <KeyRound className="h-3 w-3" /> PK
                                  </span>
                                )}
                                {fk && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                    <GitFork className="h-3 w-3" /> FK → {fk.referencedTable}.{fk.referencedColumn}
                                  </span>
                                )}
                                {col.isUnique && !col.isPrimaryKey && (
                                  <span className="text-amber-700 dark:text-amber-400">UNIQUE</span>
                                )}
                                {!col.isPrimaryKey && !fk && !col.isUnique && (
                                  <span className="text-slate-400">—</span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                              {col.isNullable ? 'NULL' : 'NOT NULL'}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-2 font-mono text-slate-500 dark:text-slate-400">
                              {col.defaultValue ?? '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Constraints & Relationships */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Enforced Foreign Keys &amp; Referential Actions
                    </h4>
                    {currentTable.foreignKeys.length === 0 && incomingReferences.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No foreign key edges on this table.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {currentTable.foreignKeys.map((fk, idx) => (
                          <li key={`${fk.constraintName}-${fk.columnName}-${idx}`} className="font-mono text-slate-700 dark:text-slate-300">
                            {selectedTable}.{fk.columnName} → {fk.referencedTable}.{fk.referencedColumn}{' '}
                            <span className="text-[11px] text-slate-400">
                              (ON DELETE {fk.onDelete} · N:1)
                            </span>
                          </li>
                        ))}
                        {incomingReferences.map((inc, idx) => (
                          <li key={`${inc.id}-${idx}`} className="font-mono text-slate-600 dark:text-slate-400">
                            {inc.fromTable}.{inc.fromColumn} → {selectedTable}.{inc.toColumn}{' '}
                            <span className="text-[11px] text-blue-600 dark:text-blue-400">(1:N child)</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      CHECK Constraints &amp; Indexes
                    </h4>
                    <div className="mt-2 space-y-1.5 text-xs font-mono">
                      {currentTable.checkConstraints.map((c, idx) => (
                        <div key={`${c.constraintName}-${idx}`} className="text-amber-700 dark:text-amber-400">
                          CHECK: {c.checkClause}
                        </div>
                      ))}
                      {currentTable.indexes.map((i, idx) => (
                        <div key={`${i.indexName}-${idx}`} className="text-slate-600 dark:text-slate-400 truncate" title={i.indexDef}>
                          INDEX: {i.indexName}
                        </div>
                      ))}
                      {currentTable.checkConstraints.length === 0 && currentTable.indexes.length === 0 && (
                        <span className="text-slate-500 font-sans">No additional check constraints or indexes.</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'objects' && schema && (
              <div className="mt-4 space-y-5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Stored Functions &amp; Procedures ({schema.functions.length})
                  </h4>
                  {schema.functions.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">No user-defined functions in public schema.</p>
                  ) : (
                    <div className="mt-2 space-y-3">
                      {schema.functions.map((fn, idx) => (
                        <div key={`${fn.name}-${fn.arguments}-${idx}`} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                          <div className="flex items-center justify-between text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                            <span>
                              {fn.name}({fn.arguments}) → {fn.returnType}
                            </span>
                            <span className="text-slate-400">{fn.language}</span>
                          </div>
                          <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-950 p-3 text-[11px] text-slate-100">
                            {fn.definition}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Database Triggers ({schema.triggers.length})
                  </h4>
                  {schema.triggers.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">No triggers registered in public schema.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {schema.triggers.map((tr, idx) => (
                        <div key={`${tr.tableName}-${tr.triggerName}-${tr.event}-${idx}`} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white">
                            {tr.triggerName} · {tr.timing} {tr.event} ON {tr.tableName}
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {tr.statement}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Database Views ({schema.views.length})
                  </h4>
                  {schema.views.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">No views defined in public schema.</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {schema.views.map((v, idx) => (
                        <div key={`${v.name}-${idx}`} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                          <div className="flex items-center gap-2 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                            <Eye className="h-3.5 w-3.5 text-blue-600" />
                            {v.name}
                          </div>
                          <pre className="mt-2 max-h-36 overflow-auto rounded bg-slate-950 p-3 text-[11px] text-slate-100">
                            {v.definition}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 15-Table Verification Matrix */}
          {schema && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Expected 15-Table Competition Schema Verification
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                {EXPECTED_TABLES.map((exp) => {
                  const found = tablesList.some((t) => t.name === exp.name);
                  return (
                    <button
                      key={exp.name}
                      type="button"
                      onClick={() => found && setSelectedTable(exp.name)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-xs dark:border-slate-800"
                    >
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          found ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                      <span className="font-mono truncate">{exp.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
