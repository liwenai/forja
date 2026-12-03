import { readJson, readText } from "./files.js";
import type { PackageJson } from "./stack.js";

export interface CiEntry {
  provider: "github-actions" | "gitlab-ci" | "other";
  file: string;
}

const OTHER_CI = [
  ".circleci/config.yml",
  "Jenkinsfile",
  "azure-pipelines.yml",
  "bitbucket-pipelines.yml",
  ".travis.yml",
  ".drone.yml",
];

const RELEASE_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [
    /actions\/deploy-pages|peaceiris\/actions-gh-pages|gh-pages/,
    "github-pages",
  ],
  [/\b(npm|pnpm|yarn) publish\b|JS-DevTools\/npm-publish/, "npm"],
  [/docker\/build-push-action|\bdocker push\b/, "docker"],
  [/\bvercel\b/, "vercel"],
  [/\bnetlify\b/, "netlify"],
  [/\bfly(ctl)? deploy\b|superfly\//, "fly"],
  [/\bkubectl\b|\bhelm\b/, "kubernetes"],
  [/\bterraform\b/, "terraform"],
];

export async function detectCi(
  root: string,
  files: string[],
): Promise<{ ci: CiEntry[]; releaseHints: string[] }> {
  const ci: CiEntry[] = [];
  for (const f of files) {
    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(f))
      ci.push({ provider: "github-actions", file: f });
    else if (f === ".gitlab-ci.yml")
      ci.push({ provider: "gitlab-ci", file: f });
    else if (OTHER_CI.includes(f)) ci.push({ provider: "other", file: f });
  }

  const hints = new Set<string>();
  for (const entry of ci) {
    const text = (await readText(root, entry.file)) ?? "";
    for (const [re, hint] of RELEASE_PATTERNS)
      if (re.test(text)) hints.add(hint);
  }
  if (files.includes("vercel.json")) hints.add("vercel");
  if (files.includes("netlify.toml")) hints.add("netlify");
  if (files.includes("fly.toml")) hints.add("fly");
  if (files.includes("Dockerfile")) hints.add("docker");
  if (files.includes("package.json")) {
    const pkg = await readJson<PackageJson>(root, "package.json");
    if (pkg?.publishConfig !== undefined) hints.add("npm");
  }

  return { ci, releaseHints: [...hints].sort() };
}
