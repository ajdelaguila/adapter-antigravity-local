import { type ServerAdapterModule } from "@paperclipai/adapter-utils";
import { execute, testEnvironment } from "./server/index.js";
import type { AntigravityModelDefinition, AntigravityModelProfileDefinition } from "./types.js";

export const type = "antigravity_local";
export const label = "Antigravity CLI (local)";

// O Antigravity usa scripts diretos de instalação (Go bin) em vez de NPM
export const SANDBOX_INSTALL_COMMAND = "curl -sSL https://antigravity.google/install.sh | bash";

export const DEFAULT_ANTIGRAVITY_LOCAL_MODEL = "gemini-3.1-pro-high";
export const ALLOWED_ANTIGRAVITY_LOCAL_MODELS = new Set([
  "gemini-3.5-flash",
  "gemini-3.1-pro-high",
  "gemini-3.1-pro-low",
  "claude-sonnet-4.6-thinking",
  "claude-opus-4.6-thinking",
  "gpt-oss-120b",
]);

export function assertAllowedAntigravityModel(model: string): void {
  if (!ALLOWED_ANTIGRAVITY_LOCAL_MODELS.has(model)) {
    throw new Error(
      `Antigravity model "${model}" is not allowed in this Paperclip instance. Use a known Antigravity route.`,
    );
  }
}

export const models: AntigravityModelDefinition[] = [
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash (Medium)" },
  { id: "gemini-3.1-pro-high", label: "Gemini 3.1 Pro (High)" },
  { id: "gemini-3.1-pro-low", label: "Gemini 3.1 Pro (Low)" },
  { id: "claude-sonnet-4.6-thinking", label: "Claude Sonnet 4.6 (Thinking)" },
  { id: "claude-opus-4.6-thinking", label: "Claude Opus 4.6 (Thinking)" },
  { id: "gpt-oss-120b", label: "GPT-OSS 120B (Medium)" },
];

export const modelProfiles: AntigravityModelProfileDefinition[] = [
  {
    key: "cheap",
    label: "Cheap",
    description: "Use Gemini 3.5 Flash for faster routing.",
    adapterConfig: {
      model: "gemini-3.5-flash",
    },
    source: "adapter_default",
  },
];

export const agentConfigurationDoc = `# antigravity_local agent configuration

Adapter: antigravity_local

Use when:
- You want Paperclip to run the Antigravity CLI locally on the host machine
- You want to leverage native Go performance and improved startup times
- You want Paperclip skills injected locally via Antigravity plugin paths

Core fields:
- cwd (string, optional): default absolute working directory fallback for the agent process
- instructionsFilePath (string, optional): absolute path to a markdown instructions file
- promptTemplate (string, optional): run prompt template
- model (string, optional): Antigravity model id. Defaults to auto.
- command (string, optional): defaults to "agy"
- extraArgs (string[], optional): additional CLI args
- env (object, optional): KEY=VALUE environment variables

Operational fields:
- timeoutSec (number, optional): run timeout in seconds
- graceSec (number, optional): SIGTERM grace period in seconds

Notes:
- Runs use positional prompt arguments.
- Authentication utilizes the native OS keyring or ANTIGRAVITY_API_KEY environment variable.
- This hardened local copy only allows known Antigravity model routes.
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
