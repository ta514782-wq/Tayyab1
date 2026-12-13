import { dbQuery } from './db.ts';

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

export interface IntrospectedCheckConstraint {
  constraintName: string;
  checkClause: string;
}

export interface IntrospectedTable {
  name: string;
  rowCount: number;
  rlsEnabled: boolean;
  columns: IntrospectedColumn[];
  primaryKeys: string[];
  foreignKeys: IntrospectedForeignKey[];
  uniqueConstraints: { constraintName: string; columns: string[] }[];
  checkConstraints: IntrospectedCheckConstraint[];
  indexes: { indexName: string; indexDef: string }[];
}

export interface IntrospectedView {
  name: string;
  definition: string;
}

export interface IntrospectedFunction {
  name: string;
  arguments: string;
  returnType: string;
  language: string;
  definition: string;
}

export interface IntrospectedTrigger {
  triggerName: string;
  tableName: string;
  timing: string;
  event: string;
  statement: string;
}

export interface SchemaIntrospection {
  tables: IntrospectedTable[];
  views: IntrospectedView[];
  functions: IntrospectedFunction[];
  triggers: IntrospectedTrigger[];
  inspectedAt: string;
}

const SENSITIVE_COLUMN_PATTERN = /^(password|password_hash|passwd|secret|token|jwt_secret|api_key)$/i;

export function isSensitiveColumn(columnName: string): boolean {
  return SENSITIVE_COLUMN_PATTERN.test(columnName);
}

export async function introspectSchema(): Promise<SchemaIntrospection> {
  const [
    tablesRes,
    colsRes,
    pkRes,
    fkRes,
    uniqRes,
    checkRes,
    idxRes,
    viewsRes,
    funcsRes,
    trigRes,
  ] = await Promise.all([
    dbQuery<{ table_name: string; est_rows: string; rls_enabled: boolean }>(`
      SELECT
        c.relname AS table_name,
        GREATEST(0, COALESCE(s.n_live_tup, c.reltuples))::bigint::text AS est_rows,
        c.relrowsecurity AS rls_enabled
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `),
    dbQuery<{
      table_name: string;
      column_name: string;
      data_type: string;
      udt_name: string;
      is_nullable: string;
      column_default: string | null;
      character_maximum_length: number | null;
    }>(`
      SELECT
        table_name,
        column_name,
        data_type,
        udt_name,
        is_nullable,
        column_default,
        character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `),
    dbQuery<{ table_name: string; column_name: string }>(`
      SELECT kcu.table_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public'
      ORDER BY kcu.table_name, kcu.ordinal_position
    `),
    dbQuery<{
      table_name: string;
      constraint_name: string;
      column_name: string;
      referenced_table: string;
      referenced_column: string;
      update_rule: string;
      delete_rule: string;
    }>(`
      SELECT
        cl.relname AS table_name,
        con.conname AS constraint_name,
        att.attname AS column_name,
        ref_cl.relname AS referenced_table,
        ref_att.attname AS referenced_column,
        CASE con.confupdtype
          WHEN 'a' THEN 'NO ACTION'
          WHEN 'r' THEN 'RESTRICT'
          WHEN 'c' THEN 'CASCADE'
          WHEN 'n' THEN 'SET NULL'
          WHEN 'd' THEN 'SET DEFAULT'
          ELSE 'NO ACTION'
        END AS update_rule,
        CASE con.confdeltype
          WHEN 'a' THEN 'NO ACTION'
          WHEN 'r' THEN 'RESTRICT'
          WHEN 'c' THEN 'CASCADE'
          WHEN 'n' THEN 'SET NULL'
          WHEN 'd' THEN 'SET DEFAULT'
          ELSE 'NO ACTION'
        END AS delete_rule
      FROM pg_constraint con
      JOIN pg_class cl ON cl.oid = con.conrelid
      JOIN pg_namespace ns ON ns.oid = cl.relnamespace
      JOIN pg_class ref_cl ON ref_cl.oid = con.confrelid
      CROSS JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS cols(attnum, ref_attnum, ord)
      JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = cols.attnum
      JOIN pg_attribute ref_att ON ref_att.attrelid = con.confrelid AND ref_att.attnum = cols.ref_attnum
      WHERE con.contype = 'f' AND ns.nspname = 'public'
      ORDER BY cl.relname, con.conname, cols.ord
    `),
    dbQuery<{ table_name: string; constraint_name: string; column_name: string }>(`
      SELECT tc.table_name, tc.constraint_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'UNIQUE' AND tc.table_schema = 'public'
      ORDER BY tc.table_name, tc.constraint_name, kcu.ordinal_position
    `),
    dbQuery<{ table_name: string; constraint_name: string; check_clause: string }>(`
      SELECT tc.table_name, tc.constraint_name, cc.check_clause
      FROM information_schema.table_constraints tc
      JOIN information_schema.check_constraints cc
        ON tc.constraint_name = cc.constraint_name AND tc.constraint_schema = cc.constraint_schema
      WHERE tc.constraint_type = 'CHECK'
        AND tc.table_schema = 'public'
        AND tc.constraint_name NOT LIKE '%_not_null'
      ORDER BY tc.table_name, tc.constraint_name
    `),
    dbQuery<{ tablename: string; indexname: string; indexdef: string }>(`
      SELECT tablename, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
      ORDER BY tablename, indexname
    `),
    dbQuery<{ table_name: string; view_definition: string }>(`
      SELECT table_name, COALESCE(view_definition, '') AS view_definition
      FROM information_schema.views
      WHERE table_schema = 'public'
      ORDER BY table_name
    `),
    dbQuery<{
      name: string;
      arguments: string;
      return_type: string;
      language: string;
      definition: string;
    }>(`
      SELECT
        p.proname AS name,
        pg_get_function_identity_arguments(p.oid) AS arguments,
        pg_get_function_result(p.oid) AS return_type,
        l.lanname AS language,
        pg_get_functiondef(p.oid) AS definition
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_language l ON l.oid = p.prolang
      WHERE n.nspname = 'public'
        AND p.prokind IN ('f', 'p')
        AND NOT EXISTS (
          SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e'
        )
      ORDER BY p.proname, pg_get_function_identity_arguments(p.oid)
    `),
    dbQuery<{
      trigger_name: string;
      event_object_table: string;
      action_timing: string;
      event_manipulation: string;
      action_statement: string;
    }>(`
      SELECT
        trigger_name,
        event_object_table,
        action_timing,
        event_manipulation,
        action_statement
      FROM information_schema.triggers
      WHERE trigger_schema = 'public'
      ORDER BY event_object_table, trigger_name
    `),
  ]);

  const pkByTable = new Map<string, Set<string>>();
  for (const row of pkRes.rows) {
    if (!pkByTable.has(row.table_name)) pkByTable.set(row.table_name, new Set());
    pkByTable.get(row.table_name)!.add(row.column_name);
  }

  const uniqByTable = new Map<string, Map<string, string[]>>();
  const uniqColsByTable = new Map<string, Set<string>>();
  for (const row of uniqRes.rows) {
    if (!uniqByTable.has(row.table_name)) uniqByTable.set(row.table_name, new Map());
    if (!uniqColsByTable.has(row.table_name)) uniqColsByTable.set(row.table_name, new Set());
    const map = uniqByTable.get(row.table_name)!;
    if (!map.has(row.constraint_name)) map.set(row.constraint_name, []);
    map.get(row.constraint_name)!.push(row.column_name);
    uniqColsByTable.get(row.table_name)!.add(row.column_name);
  }

  const tables: IntrospectedTable[] = [];

  for (const t of tablesRes.rows) {
    const tName = t.table_name;
    const pks = pkByTable.get(tName) ?? new Set<string>();
    const uCols = uniqColsByTable.get(tName) ?? new Set<string>();

    // Compute exact row count safely using quoted identifier from pg_class
    let exactCount = Number(t.est_rows || 0);
    try {
      const safeIdent = `"${tName.replace(/"/g, '""')}"`;
      const countRes = await dbQuery<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.${safeIdent}`);
      exactCount = Number(countRes.rows[0]?.cnt ?? exactCount);
    } catch {
      // Keep estimated count if table count fails
    }

    const columns: IntrospectedColumn[] = colsRes.rows
      .filter((c) => c.table_name === tName)
      .map((c) => ({
        name: c.column_name,
        dataType: c.data_type,
        udtName: c.udt_name,
        isNullable: c.is_nullable === 'YES',
        defaultValue: c.column_default,
        maxLength: c.character_maximum_length,
        isPrimaryKey: pks.has(c.column_name),
        isUnique: uCols.has(c.column_name),
      }));

    const foreignKeys: IntrospectedForeignKey[] = fkRes.rows
      .filter((f) => f.table_name === tName)
      .map((f) => ({
        constraintName: f.constraint_name,
        columnName: f.column_name,
        referencedTable: f.referenced_table,
        referencedColumn: f.referenced_column,
        onUpdate: f.update_rule,
        onDelete: f.delete_rule,
      }));

    const uMap = uniqByTable.get(tName) ?? new Map<string, string[]>();
    const uniqueConstraints = Array.from(uMap.entries()).map(([constraintName, columns]) => ({
      constraintName,
      columns,
    }));

    const checkConstraints: IntrospectedCheckConstraint[] = checkRes.rows
      .filter((c) => c.table_name === tName)
      .map((c) => ({
        constraintName: c.constraint_name,
        checkClause: c.check_clause,
      }));

    const indexes = idxRes.rows
      .filter((i) => i.tablename === tName)
      .map((i) => ({ indexName: i.indexname, indexDef: i.indexdef }));

    tables.push({
      name: tName,
      rowCount: exactCount,
      rlsEnabled: Boolean(t.rls_enabled),
      columns,
      primaryKeys: Array.from(pks),
      foreignKeys,
      uniqueConstraints,
      checkConstraints,
      indexes,
    });
  }

  return {
    tables,
    views: viewsRes.rows.map((v) => ({ name: v.table_name, definition: v.view_definition })),
    functions: funcsRes.rows.map((f) => ({
      name: f.name,
      arguments: f.arguments,
      returnType: f.return_type,
      language: f.language,
      definition: f.definition,
    })),
    triggers: trigRes.rows.map((tr) => ({
      triggerName: tr.trigger_name,
      tableName: tr.event_object_table,
      timing: tr.action_timing,
      event: tr.event_manipulation,
      statement: tr.action_statement,
    })),
    inspectedAt: new Date().toISOString(),
  };
}

export async function getTableColumnSet(tableName: string): Promise<Set<string>> {
  const res = await dbQuery<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
    [tableName]
  );
  return new Set(res.rows.map((r) => r.column_name));
}

export function pickColumn(cols: Set<string>, candidates: string[]): string | null {
  for (const c of candidates) {
    if (cols.has(c)) return c;
  }
  return null;
}
