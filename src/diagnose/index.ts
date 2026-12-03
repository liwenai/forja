import { realpath } from "node:fs/promises";
import { validateSchema } from "../core/schema.js";
import { hashTree } from "../core/tree-hash.js";
import { VERSION } from "../version.js";
import {
  type AgentConfigEntry,
  detectAgentConfig,
  detectDocs,
} from "./agents.js";
import { type CiEntry, detectCi } from "./ci.js";
import { type DetectedCommands, detectCommands } from "./commands.js";
import { listFiles } from "./files.js";
import { detectGit, type GitInfo } from "./gitinfo.js";
import { detectSecrets, type SecretFinding } from "./secrets.js";
import { detectStack, type StackInfo } from "./stack.js";

export interface Diagnostico {
  diagnosticoVersion: 1;
  forjaVersion: string;
  treeHash: string;
  stack: StackInfo;
  commands: DetectedCommands;
  ci: CiEntry[];
  releaseHints: string[];
  git: GitInfo;
  agentConfig: AgentConfigEntry[];
  docs: string[];
  secrets: SecretFinding[];
}

export class DiagnoseError extends Error {}

/**
 * Diagnóstico de solo lectura (SPEC §7.2 ①). Verifica que el árbol no cambió durante
 * el análisis (RF-02, RNF-02) y que el resultado cumple el esquema.
 */
export async function diagnose(repoRoot: string): Promise<Diagnostico> {
  const root = await realpath(repoRoot);
  const before = await hashTree(root);

  const gitInfo = await detectGit(root);
  const files = await listFiles(root, gitInfo.isRepo);
  const stack = await detectStack(root, files);
  const [commands, ciInfo, secrets] = await Promise.all([
    detectCommands(root, files, stack),
    detectCi(root, files),
    detectSecrets(root, files),
  ]);

  const result: Diagnostico = {
    diagnosticoVersion: 1,
    forjaVersion: VERSION,
    treeHash: before,
    stack,
    commands,
    ci: ciInfo.ci,
    releaseHints: ciInfo.releaseHints,
    git: gitInfo,
    agentConfig: detectAgentConfig(files),
    docs: detectDocs(files),
    secrets,
  };

  const after = await hashTree(root);
  if (after !== before) {
    throw new DiagnoseError(
      "el árbol de trabajo cambió durante el diagnóstico; vuelve a intentarlo",
    );
  }
  const valid = validateSchema<Diagnostico>("diagnostico", result);
  if (!valid.ok) {
    throw new DiagnoseError(
      `diagnóstico inválido: ${valid.issues.map((i) => `${i.path} ${i.message}`).join("; ")}`,
    );
  }
  return result;
}
