import { describe, expect, it } from "vitest";
import {
  ALLOWED_ANTIGRAVITY_MODELS,
  assertNoLegacyAntigravityArguments,
  DEFAULT_ANTIGRAVITY_LOCAL_MODEL,
  modelProfiles,
  models,
} from "./index.js";

const EXPECTED_MODEL_IDS = [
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

describe("Antigravity model inventory", () => {
  it("publishes the exact approved model inventory", () => {
    expect(models.map((model) => model.id)).toEqual(EXPECTED_MODEL_IDS);
    expect(ALLOWED_ANTIGRAVITY_MODELS).toEqual(EXPECTED_MODEL_IDS);
  });

  it("uses supported models for the default and every profile", () => {
    expect(ALLOWED_ANTIGRAVITY_MODELS).toContain(DEFAULT_ANTIGRAVITY_LOCAL_MODEL);
    for (const profile of modelProfiles) {
      expect(ALLOWED_ANTIGRAVITY_MODELS).toContain(profile.adapterConfig.model);
    }
  });

  it("allows an empty legacy argument source", () => {
    expect(() => assertNoLegacyAntigravityArguments([], "extraArgs")).not.toThrow();
  });

  it("rejects every nonempty legacy argument source with a migration error", () => {
    expect(() =>
      assertNoLegacyAntigravityArguments(["unreviewed-value"], "args"),
    ).toThrow(/legacy args arguments.*remove.*named configuration fields/i);
  });
});
