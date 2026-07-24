import { type ServerAdapterModule } from "@paperclipai/adapter-utils";
import { execute, testEnvironment } from "./server/index.js";
import type { AntigravityModelDefinition, AntigravityModelProfileDefinition } from "./types.js";

export const type = "antigravity_local";
export const label = "Antigravity CLI (local)";

// O Antigravity usa scripts diretos de instalação (Go bin) em vez de NPM
export const SANDBOX_INSTALL_COMMAND = "curl -sSL https://antigravity.google/install.sh | bash";

export const ALLOWED_ANTIGRAVITY_MODELS = [
  "gemini-3.6-flash-high",
  "gemini-3.6-flash-medium",
  "gemini-3.6-flash-low",
  "gemini-3.5-flash-high",
  "gemini-3.5-flash-medium",
  "gemini-3.5-flash-low",
  "gemini-3.1-pro-high",
  "gemini-3.1-pro-low",
  "claude-sonnet-4-6",
  "claude-opus-4-6-thinking",
  "gpt-oss-120b-medium",
] as const;

export type AllowedAntigravityModel = (typeof ALLOWED_ANTIGRAVITY_MODELS)[number];

export const DEFAULT_ANTIGRAVITY_LOCAL_MODEL: AllowedAntigravityModel = "gemini-3.1-pro-high";

export const models: AntigravityModelDefinition[] = [
  { id: "gemini-3.6-flash-high", label: "Gemini 3.6 Flash (High)" },
  { id: "gemini-3.6-flash-medium", label: "Gemini 3.6 Flash (Medium)" },
  { id: "gemini-3.6-flash-low", label: "Gemini 3.6 Flash (Low)" },
  { id: "gemini-3.5-flash-high", label: "Gemini 3.5 Flash (High)" },
  { id: "gemini-3.5-flash-medium", label: "Gemini 3.5 Flash (Medium)" },
  { id: "gemini-3.5-flash-low", label: "Gemini 3.5 Flash (Low)" },
  { id: "gemini-3.1-pro-high", label: "Gemini 3.1 Pro (High)" },
  { id: "gemini-3.1-pro-low", label: "Gemini 3.1 Pro (Low)" },
  { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
  { id: "claude-opus-4-6-thinking", label: "Claude Opus 4.6 (Thinking)" },
  { id: "gpt-oss-120b-medium", label: "GPT OSS 120B (Medium)" },
];

export const modelProfiles: AntigravityModelProfileDefinition[] = [
  {
    key: "cheap",
    label: "Cheap",
    description: "Use Gemini 3.5 Flash for faster, cost-effective routing.",
    adapterConfig: {
      model: "gemini-3.5-flash-medium",
    },
    source: "adapter_default",
  },
];

export function assertAllowedAntigravityModel(
  model: string,
): asserts model is AllowedAntigravityModel {
  if (!(ALLOWED_ANTIGRAVITY_MODELS as readonly string[]).includes(model)) {
    throw new Error(
      `Unsupported Antigravity model "${model}". Select one of: ${ALLOWED_ANTIGRAVITY_MODELS.join(", ")}.`,
    );
  }
}

export function assertNoLegacyAntigravityArguments(
  value: unknown,
  source: "extraArgs" | "args",
): void {
  const isEmpty =
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0);
  if (!isEmpty) {
    throw new Error(
      `Legacy ${source} arguments are no longer supported. Remove them and use named configuration fields before reloading this adapter.`,
    );
  }
}

export const agentConfigurationDoc = `# antigravity_local agent configuration

Adapter: antigravity_local

Use when:
* You want Paperclip to run the Antigravity CLI locally on the host machine.
* You want model routing to use an approved explicit Antigravity model ID.
* You want Paperclip skills injected locally through Antigravity plugin paths.

Core fields:
* cwd (string, optional): default absolute working directory fallback for the agent process.
* instructionsFilePath (string, optional): absolute path to a Markdown instructions file.
* promptTemplate (string, optional): run prompt template.
* model (string, optional): approved Antigravity model ID. Defaults to ${DEFAULT_ANTIGRAVITY_LOCAL_MODEL}.
* command (string, optional): defaults to "agy".
* env (object, optional): environment variables.
* dangerouslySkipPermissions (boolean, optional): explicit permission bypass gate. Defaults to false.
* probePrompt (string, optional): bounded transport probe prompt.

Operational fields:
* timeoutSec (number, optional): run timeout in seconds.
* graceSec (number, optional): SIGTERM grace period in seconds.

Notes:
* Runs pass the selected model through both ANTIGRAVITY_MODEL and the explicit --model flag.
* All governed flags precede --print, and the prompt is the final argument.
* Legacy extraArgs and args values must be removed and replaced with named configuration fields before reload.
* Authentication uses the native OS keyring or ANTIGRAVITY_API_KEY environment variable.
`;

export function createServerAdapter(): ServerAdapterModule {
  return {
    type,
    execute,
    testEnvironment,
    models,
    modelProfiles,
    supportsInstructionsBundle: true,
    instructionsPathKey: "instructionsFilePath",
    agentConfigurationDoc,
  };
}
