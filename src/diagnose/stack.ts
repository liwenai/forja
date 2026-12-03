import { basename, readJson, readText } from "./files.js";

export interface PackageJson {
  name?: string;
  private?: boolean;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  workspaces?: string[] | { packages?: string[] };
  packageManager?: string;
  publishConfig?: unknown;
}

export interface StackInfo {
  languages: string[];
  packageManager?: string;
  frameworks: string[];
  monorepo: boolean;
}

const MARKERS: ReadonlyArray<[RegExp, string]> = [
  [
    /^(pyproject\.toml|requirements[^/]*\.txt|setup\.py|setup\.cfg|Pipfile)$/,
    "python",
  ],
  [/^go\.mod$/, "go"],
  [/^Cargo\.toml$/, "rust"],
  [/^(pom\.xml|build\.gradle(\.kts)?)$/, "java"],
  [/\.(csproj|sln|fsproj)$/, "csharp"],
  [/^Gemfile$/, "ruby"],
  [/^composer\.json$/, "php"],
];

const EXTENSIONS: ReadonlyArray<[RegExp, string]> = [
  [/\.(ts|tsx|mts|cts)$/, "typescript"],
  [/\.(js|jsx|mjs|cjs)$/, "javascript"],
  [/\.py$/, "python"],
  [/\.go$/, "go"],
  [/\.rs$/, "rust"],
  [/\.(java|kt)$/, "java"],
  [/\.cs$/, "csharp"],
  [/\.rb$/, "ruby"],
  [/\.php$/, "php"],
];

const LOCKFILES: ReadonlyArray<[string, string]> = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lockb", "bun"],
  ["bun.lock", "bun"],
  ["package-lock.json", "npm"],
  ["uv.lock", "uv"],
  ["poetry.lock", "poetry"],
  ["Pipfile.lock", "pipenv"],
  ["Cargo.lock", "cargo"],
  ["go.sum", "go"],
];

const JS_FRAMEWORKS: ReadonlyArray<[string, string]> = [
  ["next", "next"],
  ["nuxt", "nuxt"],
  ["@remix-run/react", "remix"],
  ["astro", "astro"],
  ["@sveltejs/kit", "sveltekit"],
  ["svelte", "svelte"],
  ["@angular/core", "angular"],
  ["vue", "vue"],
  ["react", "react"],
  ["express", "express"],
  ["fastify", "fastify"],
  ["@nestjs/core", "nestjs"],
  ["hono", "hono"],
  ["phaser", "phaser"],
  ["three", "three"],
  ["electron", "electron"],
  ["vite", "vite"],
];

const PY_FRAMEWORKS: ReadonlyArray<[RegExp, string]> = [
  [/\bdjango\b/i, "django"],
  [/\bfastapi\b/i, "fastapi"],
  [/\bflask\b/i, "flask"],
];

export async function detectStack(
  root: string,
  files: string[],
): Promise<StackInfo> {
  const languages = new Set<string>();
  const frameworks = new Set<string>();
  const counts = new Map<string, number>();

  for (const f of files) {
    const name = basename(f);
    for (const [re, lang] of MARKERS) if (re.test(name)) languages.add(lang);
    for (const [re, lang] of EXTENSIONS) {
      if (re.test(name)) counts.set(lang, (counts.get(lang) ?? 0) + 1);
    }
  }
  for (const [lang, n] of counts) if (n > 0) languages.add(lang);

  const pkg = files.includes("package.json")
    ? await readJson<PackageJson>(root, "package.json")
    : null;
  if (pkg) {
    languages.add(
      files.includes("tsconfig.json") || counts.has("typescript")
        ? "typescript"
        : "javascript",
    );
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [dep, fw] of JS_FRAMEWORKS) if (dep in deps) frameworks.add(fw);
  }
  // TypeScript compiles to JS: when there is TS, loose JS is usually configuration.
  if (
    languages.has("typescript") &&
    (counts.get("javascript") ?? 0) <= (counts.get("typescript") ?? 0)
  ) {
    languages.delete("javascript");
  }

  if (languages.has("python")) {
    const pyText = [
      (await readText(root, "pyproject.toml")) ?? "",
      ...(
        await Promise.all(
          files
            .filter((f) => /^requirements[^/]*\.txt$/.test(f))
            .map((f) => readText(root, f)),
        )
      ).map((t) => t ?? ""),
    ].join("\n");
    for (const [re, fw] of PY_FRAMEWORKS)
      if (re.test(pyText)) frameworks.add(fw);
  }

  let packageManager: string | undefined;
  if (pkg?.packageManager) packageManager = pkg.packageManager.split("@")[0];
  if (!packageManager)
    packageManager = LOCKFILES.find(([lock]) => files.includes(lock))?.[1];
  if (!packageManager && pkg) packageManager = "npm";
  if (!packageManager && files.includes("pyproject.toml"))
    packageManager = "pip";

  const workspaces = Array.isArray(pkg?.workspaces)
    ? pkg.workspaces
    : pkg?.workspaces?.packages;
  const nestedPackages = files.filter((f) =>
    /^(packages|apps|libs|services)\/[^/]+\/package\.json$/.test(f),
  );
  const monorepo =
    (workspaces?.length ?? 0) > 0 ||
    [
      "pnpm-workspace.yaml",
      "lerna.json",
      "turbo.json",
      "nx.json",
      "go.work",
    ].some((m) => files.includes(m)) ||
    nestedPackages.length >= 2;

  const order = (s: Set<string>) => [...s].sort();
  return {
    languages: order(languages),
    ...(packageManager ? { packageManager } : {}),
    frameworks: order(frameworks),
    monorepo,
  };
}
