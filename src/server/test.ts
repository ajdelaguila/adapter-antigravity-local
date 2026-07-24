/**
 * @fileoverview Environment connection probe and diagnostic checks for Antigravity local executions.
 * Performs deep, step-by-step diagnostic checks validating filesystem permissions, CLI presence,
 * credentials, sandboxing triggers, and live API transport through a bounded probe.
 * 
 * @copyright Antigravity Adapter Contributors
 * @license MIT
 */

import path from "node:path";
import type {
  AdapterEnvironmentCheck,
  AdapterEnvironmentTestContext,
  AdapterEnvironmentTestResult,
} from "@paperclipai/adapter-utils";
import type { AdapterExecutionTarget } from "@paperclipai/adapter-utils/execution-target";
import {
  asBoolean,
  asNumber,
  asString,
  asStringArray,
  ensurePathInEnv,
  parseObject,
} from "@paperclipai/adapter-utils/server-utils";
import {
  ensureAdapterExecutionTargetCommandResolvable,
  maybeRunSandboxInstallCommand,
  ensureAdapterExecutionTargetDirectory,
  runAdapterExecutionTargetProcess,
  describeAdapterExecutionTarget,
  resolveAdapterExecutionTargetCwd,
} from "@paperclipai/adapter-utils/execution-target";
import {
  assertAllowedAntigravityModel,
  assertGovernedAntigravityArguments,
  DEFAULT_ANTIGRAVITY_LOCAL_MODEL,
  SANDBOX_INSTALL_COMMAND,
} from "../index.js";
import { detectAntigravityAuthRequired, detectAntigravityQuotaExhausted } from "./parse.js";
import { firstNonEmptyLine, commandLooksLike, isNonEmptyString } from "../utils.js";

/**
 * Summarizes the combined status from a list of environmental diagnostic checks.
 *
 * @param checks - The array of diagnostic checks performed.
 * @returns 'fail' if any error exists, 'warn' if warnings exist, otherwise 'pass'.
 */
function summarizeStatus(checks: AdapterEnvironmentCheck[]): AdapterEnvironmentTestResult["status"] {
  if (checks.some((check) => check.level === "error")) {
    return "fail";
  }
  if (checks.some((check) => check.level === "warn")) {
    return "warn";
  }
  return "pass";
}

/**
 * Summarizes process stdout/stderr into a single cleaned, length-bounded line.
 *
 * @param stdout - Process stdout stream string.
 * @param stderr - Process stderr stream string.
 * @returns Cleaned and truncated log details snippet, or null.
 */
function summarizeProbeDetail(stdout: string, stderr: string): string | null {
  const raw = firstNonEmptyLine(stderr) || firstNonEmptyLine(stdout);
  if (!raw) {
    return null;
  }
  const clean = raw
    .replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(
      /\b(api[_-]?key|token|secret|password)\s*([:=])\s*[^\s,;]+/gi,
      "$1$2[REDACTED]",
    )
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]");
  const max = 240;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Validates whether the configured target execution directory exists or is mountable.
 *
 * @param runId - Unique check run identifier.
 * @param target - The execution target location metadata.
 * @param cwd - The working directory absolute path.
 * @returns A diagnostic check object.
 */
async function checkWorkingDirectory(
  runId: string,
  target: AdapterExecutionTarget | null,
  cwd: string,
): Promise<AdapterEnvironmentCheck> {
  try {
    await ensureAdapterExecutionTargetDirectory(runId, target, cwd, {
      cwd,
      env: {},
      createIfMissing: true,
    });
    return {
      code: "antigravity_cwd_valid",
      level: "info",
      message: `Working directory is valid: ${cwd}`,
    };
  } catch (err) {
    return {
      code: "antigravity_cwd_invalid",
      level: "error",
      message: err instanceof Error ? err.message : "Invalid working directory",
      detail: cwd,
    };
  }
}

/**
 * Builds and resolves execution target environment variables from adapter configuration.
 * Automatically maps standard config.model selections into the model environment key.
 *
 * @param config - The parsed adapter configuration dictionary.
 * @returns Object mapping env key-value pairs.
 */
function resolveExecutionEnvironment(
  config: Record<string, unknown>,
  model: string,
): Record<string, string> {
  const envConfig = parseObject(config.env);
  const env: Record<string, string> = {};
  
  for (const [key, value] of Object.entries(envConfig)) {
    if (typeof value === "string") {
      env[key] = value;
    }
  }

  env.ANTIGRAVITY_MODEL = model;

  return env;
}

/**
 * Diagnoses the availability of API key credentials within local configuration or host context.
 *
 * @param env - The parsed execution environment mapping.
 * @param targetIsRemote - True if execution occurs in a remote container/SSH system.
 * @returns A diagnostic check object.
 */
function checkApiCredentials(
  env: Record<string, string>,
  targetIsRemote: boolean,
): AdapterEnvironmentCheck {
  const configApiKey = env.ANTIGRAVITY_API_KEY;
  const hostApiKey = targetIsRemote ? undefined : process.env.ANTIGRAVITY_API_KEY;

  if (isNonEmptyString(configApiKey) || isNonEmptyString(hostApiKey)) {
    return {
      code: "antigravity_api_key_present",
      level: "info",
      message: "Antigravity API credentials are set.",
      detail: "Detected in environment variables.",
    };
  }
  
  return {
    code: "antigravity_api_key_missing",
    level: "info",
    message: "No explicit ANTIGRAVITY_API_KEY detected. The CLI may use the system keyring.",
    hint: "If the probe fails, check your API key or run `agy install` via CLI.",
  };
}

/**
 * Performs a bounded live probe to confirm command transport and execution.
 *
 * @param runId - Unique check run identifier.
 * @param target - The execution target location metadata.
 * @param command - Fully qualified executable path or command name.
 * @param cwd - Absolute working directory context path.
 * @param env - Loaded environment bindings dictionary.
 * @param model - The validated model route.
 * @param sandbox - Whether the Agy sandbox flag is enabled.
 * @param dangerouslySkipPermissions - Whether the named permission bypass gate is enabled.
 * @param extraArgs - Validated free form arguments.
 * @param probePrompt - Bounded transport probe prompt.
 * @param helloProbeTimeoutSec - Probe timeout in seconds.
 * @param checks - Accumulator array to push results into.
 */
async function performTransportProbe(
  runId: string,
  target: AdapterExecutionTarget | null,
  command: string,
  cwd: string,
  env: Record<string, string>,
  model: string,
  sandbox: boolean,
  dangerouslySkipPermissions: boolean,
  extraArgs: string[],
  probePrompt: string,
  helloProbeTimeoutSec: number,
  checks: AdapterEnvironmentCheck[],
): Promise<void> {
  if (!commandLooksLike(command, "agy")) {
    checks.push({
      code: "antigravity_transport_probe_skipped_custom_command",
      level: "info",
      message: "Skipped the transport probe because command is not `agy`.",
      detail: command,
    });
    return;
  }

  const args = ["--model", model];
  if (dangerouslySkipPermissions) {
    args.push("--dangerously-skip-permissions");
  }
  if (sandbox) {
    args.push("--sandbox");
  }
  if (extraArgs.length > 0) {
    args.push(...extraArgs);
  }
  args.push("--print", probePrompt);

  const probe = await runAdapterExecutionTargetProcess(
    runId,
    target,
    command,
    args,
    {
      cwd,
      env,
      timeoutSec: helloProbeTimeoutSec,
      graceSec: 5,
      onLog: async () => {},
    },
  );
  
  const detail = summarizeProbeDetail(probe.stdout, probe.stderr);
  
  const authMeta = detectAntigravityAuthRequired({
    stdout: probe.stdout,
    stderr: probe.stderr,
  });
  
  const quotaMeta = detectAntigravityQuotaExhausted({
    stdout: probe.stdout,
    stderr: probe.stderr,
  });

  if (quotaMeta.exhausted) {
    checks.push({
      code: "antigravity_transport_probe_quota_exhausted",
      level: "warn",
      message: "Antigravity API key is over quota.",
      ...(detail ? { detail } : {}),
      hint: "Check usage/billing, then retry the probe.",
    });
  } else if (probe.timedOut) {
    checks.push({
      code: "antigravity_transport_probe_timed_out",
      level: "warn",
      message: "Antigravity transport probe timed out.",
      hint: "Retry the probe. If this persists, verify Antigravity can run manually.",
    });
  } else if ((probe.exitCode ?? 1) === 0) {
    checks.push({
      code: "antigravity_transport_probe_passed",
      level: "info",
      message: "Antigravity transport probe completed successfully.",
      ...(detail ? { detail } : {}),
    });
  } else if (authMeta.requiresAuth) {
    checks.push({
      code: "antigravity_transport_probe_auth_required",
      level: "warn",
      message: "Antigravity CLI is installed, but authentication is missing.",
      ...(detail ? { detail } : {}),
    });
  } else {
    checks.push({
      code: "antigravity_transport_probe_failed",
      level: "error",
      message: "Antigravity transport probe failed.",
      ...(detail ? { detail } : {}),
    });
  }
}

/**
 * Diagnostic pipeline testing the Antigravity installation and credentials environment.
 * Validates executable presence, path resolution, keyring keys, and live API connectivity.
 *
 * @param ctx - The environment validation context provided by Paperclip.
 * @returns Formatted environment probe results summary.
 */
export async function testEnvironment(
  ctx: AdapterEnvironmentTestContext,
): Promise<AdapterEnvironmentTestResult> {
  const checks: AdapterEnvironmentCheck[] = [];
  const config = parseObject(ctx.config);
  const command = asString(config.command, "agy");
  const model = asString(config.model, DEFAULT_ANTIGRAVITY_LOCAL_MODEL).trim();
  const sandbox = asBoolean(config.sandbox, false);
  const dangerouslySkipPermissions = asBoolean(config.dangerouslySkipPermissions, false);
  const fromExtraArgs = asStringArray(config.extraArgs);
  const fromLegacyArgs = asStringArray(config.args);
  const extraArgs = fromExtraArgs.length > 0 ? fromExtraArgs : fromLegacyArgs;
  const defaultProbePrompt = "Respond with hello.";
  const configuredProbePrompt = asString(config.probePrompt, "").trim();
  const probePrompt = (configuredProbePrompt || defaultProbePrompt).slice(0, 2000);
  const helloProbeTimeoutSec = Math.max(1, asNumber(config.helloProbeTimeoutSec, 60));

  assertAllowedAntigravityModel(model);
  assertGovernedAntigravityArguments(fromExtraArgs, "extraArgs");
  assertGovernedAntigravityArguments(fromLegacyArgs, "args");

  const target = ctx.executionTarget ?? null;
  const targetIsRemote = target?.kind === "remote";
  const cwd = resolveAdapterExecutionTargetCwd(target, asString(config.cwd, ""), process.cwd());
  const targetLabel = targetIsRemote
    ? ctx.environmentName ?? describeAdapterExecutionTarget(target)
    : null;
  
  const runId = `antigravity-envtest-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  if (targetLabel) {
    checks.push({
      code: "antigravity_environment_target",
      level: "info",
      message: `Probing inside environment: ${targetLabel}`,
    });
  }

  // Step 1: Validate local or remote working directory
  const cwdCheck = await checkWorkingDirectory(runId, target, cwd);
  checks.push(cwdCheck);

  // Step 2: Build execution environment variable mappings
  const env = resolveExecutionEnvironment(config, model);
  const runtimeEnv = ensurePathInEnv({ ...process.env, ...env });

  // Step 3: Handle sandbox execution installs if sandbox configurations are active
  const installCheck = await maybeRunSandboxInstallCommand({
    runId,
    target,
    adapterKey: "antigravity",
    installCommand: SANDBOX_INSTALL_COMMAND,
    detectCommand: command,
    env,
  });
  if (installCheck) {
    checks.push(installCheck);
  }
  
  // Step 4: Verify that the main command executable is resolvable and accessible in PATH
  let commandResolvable = false;
  try {
    await ensureAdapterExecutionTargetCommandResolvable(command, target, cwd, runtimeEnv);
    checks.push({
      code: "antigravity_command_resolvable",
      level: "info",
      message: `Command is executable: ${command}`,
    });
    commandResolvable = true;
  } catch (err) {
    checks.push({
      code: "antigravity_command_unresolvable",
      level: "error",
      message: err instanceof Error ? err.message : "Command is not executable",
      detail: command,
    });
  }

  // Step 5: Check configured API keys and authentication contexts
  const credsCheck = checkApiCredentials(env, targetIsRemote);
  checks.push(credsCheck);

  // Step 6: Spawn the bounded transport probe if directories and executables resolved correctly
  const canRunProbe = cwdCheck.code === "antigravity_cwd_valid" && commandResolvable;
  if (canRunProbe) {
    await performTransportProbe(
      runId,
      target,
      command,
      cwd,
      env,
      model,
      sandbox,
      dangerouslySkipPermissions,
      extraArgs,
      probePrompt,
      helloProbeTimeoutSec,
      checks,
    );
  }

  return {
    adapterType: ctx.adapterType,
    status: summarizeStatus(checks),
    checks,
    testedAt: new Date().toISOString(),
  };
}
