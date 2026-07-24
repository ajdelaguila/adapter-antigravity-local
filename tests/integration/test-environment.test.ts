import { afterEach, describe, expect, it, vi } from "vitest";
import { testEnvironment } from "../../src/server/test.js";

const {
  runAdapterExecutionTargetProcess,
  ensureAdapterExecutionTargetCommandResolvable,
  ensureAdapterExecutionTargetDirectory,
  maybeRunSandboxInstallCommand,
} = vi.hoisted(() => ({
  runAdapterExecutionTargetProcess: vi.fn(async () => ({
    exitCode: 0,
    signal: null,
    timedOut: false,
    stdout: "hello",
    stderr: "",
    pid: 999,
    startedAt: new Date().toISOString(),
  })),
  ensureAdapterExecutionTargetCommandResolvable: vi.fn(async () => undefined),
  ensureAdapterExecutionTargetDirectory: vi.fn(async () => undefined),
  maybeRunSandboxInstallCommand: vi.fn(async () => null),
}));

vi.mock("@paperclipai/adapter-utils/execution-target", async () => {
  const actual = await vi.importActual<typeof import("@paperclipai/adapter-utils/execution-target")>(
    "@paperclipai/adapter-utils/execution-target",
  );
  return {
    ...actual,
    runAdapterExecutionTargetProcess,
    ensureAdapterExecutionTargetCommandResolvable,
    ensureAdapterExecutionTargetDirectory,
    maybeRunSandboxInstallCommand,
  };
});

vi.mock("@paperclipai/adapter-utils/server-utils", async () => {
  const actual = await vi.importActual<typeof import("@paperclipai/adapter-utils/server-utils")>(
    "@paperclipai/adapter-utils/server-utils",
  );
  return {
    ...actual,
    ensureAbsoluteDirectory: vi.fn(async () => undefined),
  };
});

/**
 * Integration test suite for the environment connection probe pipeline.
 * Assures rigorous coverage across basic passes, missing credentials, quota limits, and timeouts.
 */
describe("testEnvironment probe pipeline", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reports a successful transport probe with governed arguments", async () => {
    runAdapterExecutionTargetProcess.mockResolvedValueOnce({
      exitCode: 0,
      signal: null,
      timedOut: false,
      stdout: "Hello from Antigravity!",
      stderr: "",
      pid: 111,
      startedAt: new Date().toISOString(),
    });

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("pass");
    expect(result.checks.some((c) => c.code === "antigravity_transport_probe_passed")).toBe(true);
    expect(runAdapterExecutionTargetProcess).toHaveBeenCalledTimes(1);

    const args = runAdapterExecutionTargetProcess.mock.calls[0]![3] as string[];
    expect(args.slice(0, 2)).toEqual(["--model", "gemini-3.1-pro-high"]);
    expect(args.at(-2)).toBe("--print");
    expect(args.at(-1)).toBe("Respond with hello.");
    expect(args).not.toContain("--dangerously-skip-permissions");
  });

  it("returns sanitized output evidence without claiming capability certification", async () => {
    runAdapterExecutionTargetProcess.mockResolvedValueOnce({
      exitCode: 0,
      signal: null,
      timedOut: false,
      stdout: `  Repository    inspection succeeded token=super-secret ${"x".repeat(300)}\nignored line`,
      stderr: "",
      pid: 112,
      startedAt: new Date().toISOString(),
    });

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
        probePrompt: "Inspect the current repository.",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("pass");
    const check = result.checks.find((item) => item.code === "antigravity_transport_probe_passed");
    expect(check).toBeDefined();
    expect(check?.detail).toHaveLength(240);
    expect(check?.detail).not.toMatch(/\s{2,}|\n/);
    expect(check?.detail).toContain("token=[REDACTED]");
    expect(check?.detail).not.toContain("super-secret");
    expect(`${check?.code} ${check?.message}`).not.toMatch(/capability|certif/i);

    const args = runAdapterExecutionTargetProcess.mock.calls[0]![3] as string[];
    expect(args.at(-1)).toBe("Inspect the current repository.");
  });

  it("bounds a custom transport probe prompt to 2000 characters", async () => {
    await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
        probePrompt: "x".repeat(2400),
      },
      onLog: async () => {},
    });

    const args = runAdapterExecutionTargetProcess.mock.calls[0]![3] as string[];
    expect(args.at(-1)).toHaveLength(2000);
  });

  it("enables the canonical permission bypass only through the named gate", async () => {
    await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
        dangerouslySkipPermissions: true,
      },
      onLog: async () => {},
    });

    const args = runAdapterExecutionTargetProcess.mock.calls[0]![3] as string[];
    expect(args.filter((arg) => arg === "--dangerously-skip-permissions")).toHaveLength(1);
  });

  /**
   * Scenario: Custom non-agy command skip.
   * Proves that custom wrapper scripts skip direct hello telemetry probes.
   */
  it("skips hello probe when custom execution command is configured", async () => {
    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "custom-orchestrator.sh",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("pass");
    expect(result.checks.some((c) => c.code === "antigravity_transport_probe_skipped_custom_command")).toBe(true);
    expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
  });

  /**
   * Scenario: Invalid working directory.
   * Emulates directory check failure and validates prompt aborts before launching probe.
   */
  it("fails immediately and sets status to 'fail' if working directory is invalid", async () => {
    ensureAdapterExecutionTargetDirectory.mockRejectedValueOnce(new Error("Directory invalid permission"));

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
        cwd: "/root/protected",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("fail");
    expect(result.checks.some((c) => c.code === "antigravity_cwd_invalid")).toBe(true);
    // Probe execution MUST be aborted
    expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
  });

  /**
   * Scenario: Executable missing in PATH.
   * Asserts exit status is 'fail' when command target is not resolvable.
   */
  it("fails connection checks if the agy binary cannot be resolved in PATH", async () => {
    ensureAdapterExecutionTargetCommandResolvable.mockRejectedValueOnce(new Error("Command not found in PATH"));

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("fail");
    expect(result.checks.some((c) => c.code === "antigravity_command_unresolvable")).toBe(true);
    // Probe execution MUST be aborted
    expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
  });

  /**
   * Scenario: Missing Authentication Credentials.
   * Asserts status is 'warn' and sets auth required if exitCode is not 0 and messages match.
   */
  it("identifies lack of authentication and triggers warning status", async () => {
    runAdapterExecutionTargetProcess.mockResolvedValueOnce({
      exitCode: 1,
      signal: null,
      timedOut: false,
      stdout: "",
      stderr: "Run `agy auth login` first to authenticate",
      pid: 222,
      startedAt: new Date().toISOString(),
    });

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("warn");
    expect(result.checks.some((c) => c.code === "antigravity_transport_probe_auth_required")).toBe(true);
  });

  /**
   * Scenario: Quota Exhausted limits.
   * Asserts detection of quota exhaustion and marks warnings.
   */
  it("identifies rate limits or quota exhausted signatures and sets warnings", async () => {
    runAdapterExecutionTargetProcess.mockResolvedValueOnce({
      exitCode: 1,
      signal: null,
      timedOut: false,
      stdout: "",
      stderr: "Resource limits exhausted (429): Quota exceeded",
      pid: 333,
      startedAt: new Date().toISOString(),
    });

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("warn");
    expect(result.checks.some((c) => c.code === "antigravity_transport_probe_quota_exhausted")).toBe(true);
  });

  /**
   * Scenario: Telemetry timed out.
   * Validates robust warn handling when probes take longer than limits.
   */
  it("warns about timeouts if telemetry probe exceeds configured durations", async () => {
    runAdapterExecutionTargetProcess.mockResolvedValueOnce({
      exitCode: null,
      signal: "SIGTERM",
      timedOut: true,
      stdout: "",
      stderr: "",
      pid: 444,
      startedAt: new Date().toISOString(),
    });

    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
      },
      onLog: async () => {},
    });

    expect(result.status).toBe("warn");
    expect(result.checks.some((c) => c.code === "antigravity_transport_probe_timed_out")).toBe(true);
  });

  /**
   * Scenario: API key detection.
   * Verifies credentials info logs depend on configured API keys in environment.
   */
  it("flags api credentials as present when ANTIGRAVITY_API_KEY is supplied", async () => {
    const result = await testEnvironment({
      adapterType: "antigravity_local",
      config: {
        command: "agy",
        env: {
          ANTIGRAVITY_API_KEY: "test-sk-12345",
        },
      },
      onLog: async () => {},
    });

    expect(result.checks.some((c) => c.code === "antigravity_api_key_present")).toBe(true);
    expect(result.checks.some((c) => c.code === "antigravity_api_key_missing")).toBe(false);
  });

  const modelOverrides = [
    ["--model", "gpt-oss-120b-medium"],
    ["--model=gpt-oss-120b-medium"],
    ["-model", "gpt-oss-120b-medium"],
    ["-model=gpt-oss-120b-medium"],
  ];

  for (const source of ["extraArgs", "args"] as const) {
    it.each(modelOverrides)(
      `rejects ${source} model override %j before directory, install, resolution, or spawn`,
      async (...overrideArgs) => {
        await expect(
          testEnvironment({
            adapterType: "antigravity_local",
            config: {
              command: "agy",
              [source]: overrideArgs,
            },
            onLog: async () => {},
          }),
        ).rejects.toThrow(/model argument/i);

        expect(ensureAdapterExecutionTargetDirectory).not.toHaveBeenCalled();
        expect(maybeRunSandboxInstallCommand).not.toHaveBeenCalled();
        expect(ensureAdapterExecutionTargetCommandResolvable).not.toHaveBeenCalled();
        expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
      },
    );
  }

  const permissionBypasses = [
    ["--dangerously-skip-permissions"],
    ["--dangerously-skip-permissions=true"],
    ["-dangerously-skip-permissions"],
    ["-dangerously-skip-permissions=true"],
  ];

  for (const source of ["extraArgs", "args"] as const) {
    it.each(permissionBypasses)(
      `rejects ${source} permission bypass %j before directory, install, resolution, or spawn`,
      async (...bypassArgs) => {
        await expect(
          testEnvironment({
            adapterType: "antigravity_local",
            config: {
              command: "agy",
              [source]: bypassArgs,
            },
            onLog: async () => {},
          }),
        ).rejects.toThrow(/permission bypass argument/i);

        expect(ensureAdapterExecutionTargetDirectory).not.toHaveBeenCalled();
        expect(maybeRunSandboxInstallCommand).not.toHaveBeenCalled();
        expect(ensureAdapterExecutionTargetCommandResolvable).not.toHaveBeenCalled();
        expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
      },
    );
  }

  it("rejects an unsupported configured model before governed side effects", async () => {
    await expect(
      testEnvironment({
        adapterType: "antigravity_local",
        config: {
          command: "agy",
          model: "gemini-3.5-flash",
        },
        onLog: async () => {},
      }),
    ).rejects.toThrow(/unsupported Antigravity model/i);

    expect(ensureAdapterExecutionTargetDirectory).not.toHaveBeenCalled();
    expect(maybeRunSandboxInstallCommand).not.toHaveBeenCalled();
    expect(ensureAdapterExecutionTargetCommandResolvable).not.toHaveBeenCalled();
    expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
  });
});
