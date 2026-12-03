import { CORE_ROLE_IDS } from "../core/manifest.js";

export interface SpecialistSuggestion {
  id: string;
  description: string;
  write: string[];
  bash: string[];
  files: number;
}

const AREA = /^((?:src|lib|app)\/([^/]+))\/./;
const PACKAGE = /^((?:apps|packages|services|libs)\/([^/]+))\/./;
const MAX = 8;

export function toId(name: string): string {
  let id = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!/^[a-z]/.test(id)) id = `m-${id}`;
  return id.slice(0, 56).replace(/-+$/, "");
}

/**
 * Sugiere subagentes especialistas a partir de la estructura de carpetas (SPEC Q-08, RF-25):
 * un especialista por área de código (`src/<área>/`, `packages/<paquete>/`…), con escritura
 * sobre su área y sus tests. Las áreas no se solapan entre sí.
 */
export function suggestSpecialists(
  files: string[],
  testCommand?: string | null,
): SpecialistSuggestion[] {
  const areas = new Map<string, { name: string; count: number }>();
  for (const f of files) {
    const m = AREA.exec(f) ?? PACKAGE.exec(f);
    if (!m) continue;
    const base = m[1] as string;
    const entry = areas.get(base) ?? { name: m[2] as string, count: 0 };
    entry.count++;
    areas.set(base, entry);
  }

  const taken = new Set<string>(CORE_ROLE_IDS);
  const out: SpecialistSuggestion[] = [];
  const sorted = [...areas.entries()].sort(
    (a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1),
  );
  for (const [base, { name, count }] of sorted.slice(0, MAX)) {
    let id = `${toId(name)}-dev`;
    let n = 2;
    while (taken.has(id)) id = `${toId(name)}-dev-${n++}`;
    taken.add(id);
    const write = [`${base}/**`];
    for (const testRoot of ["test", "tests", "__tests__", "spec"]) {
      const dir = `${testRoot}/${name}/`;
      if (files.some((f) => f.startsWith(dir))) write.push(`${dir}**`);
    }
    out.push({
      id,
      description: `Implementa y prueba ${base}`,
      write,
      bash: testCommand ? [testCommand, `${testCommand} *`] : [],
      files: count,
    });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}
