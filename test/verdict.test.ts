import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { Browser, picksFor, resetDb, seed, testEnv } from "./helpers";
import { cleanVerdict, refreshVerdicts, resetVerdictThrottle, type AiLike } from "../src/worker/lib/verdict";
import { computeLiveResults, getCurrentContest, getDb } from "../src/worker/lib/data";

beforeEach(async () => {
  await resetDb();
  await seed();
  resetVerdictThrottle();
});

const onEnv = { ...testEnv, VERDICTS_ENABLED: "1", VERDICT_MODEL: "@cf/meta/llama-3.2-3b-instruct" };

async function liveResults(now = new Date("2026-12-15T18:00:00Z")) {
  const contest = (await getCurrentContest(getDb(env.DB)))!;
  return { contest, results: await computeLiveResults(env, contest, now) };
}

describe("Santa's verdict (AI mocked)", () => {
  it("sends only cookie names to the model, and skips empty lists", async () => {
    const c = await new Browser().contest();
    await new Browser(undefined, "198.51.100.1").vote("Secret Name", picksFor(c.cookies, { newcomers: ["keep", "keep", "trash", "trash", "trash"] }));
    const prompts: string[] = [];
    const ai: AiLike = {
      async run(_model, input) {
        prompts.push(JSON.stringify(input));
        return { response: "Ho ho ho, Chocolate Orange made the list!" };
      },
    };
    const { contest, results } = await liveResults();
    expect(await refreshVerdicts(onEnv, ai, contest.id, results, new Date())).toBe(true);
    // Classics lists are empty after one ballot (3-mention rule): only the 2 newcomer lists call the model.
    expect(prompts).toHaveLength(2);
    const all = prompts.join("\n");
    expect(all).toContain("Chocolate Orange");
    expect(all).not.toContain("Secret Name");
    expect(all).not.toMatch(/\b1\b.*ballot/);
    const after = await liveResults();
    expect(after.results.verdicts.newcomers_nice).toBe("Ho ho ho, Chocolate Orange made the list!");
    expect(after.results.verdicts.classics_nice).toBe("Santa found nobody to put here yet.");
    // Same line-up: no new calls.
    await refreshVerdicts(onEnv, ai, contest.id, after.results, new Date());
    expect(prompts).toHaveLength(2);
  });

  it("a failing model leaves results intact and verdicts null", async () => {
    const c = await new Browser().contest();
    await new Browser(undefined, "198.51.100.1").vote("Someone", picksFor(c.cookies));
    const ai: AiLike = {
      async run() {
        throw new Error("model down");
      },
    };
    const { contest, results } = await liveResults();
    expect(await refreshVerdicts(onEnv, ai, contest.id, results, new Date())).toBe(false);
    const after = await liveResults();
    expect(after.results.ballots).toBe(1);
    expect(after.results.verdicts.newcomers_nice).toBeNull();
  });

  it("does nothing when verdicts are switched off", async () => {
    let calls = 0;
    const ai: AiLike = { run: async () => (calls++, { response: "hi there" }) };
    const { contest, results } = await liveResults();
    await refreshVerdicts(testEnv, ai, contest.id, results, new Date());
    expect(calls).toBe(0);
  });

  it("output is plain text and at most 140 characters", () => {
    expect(cleanVerdict({ response: '<b>"Fudge</b> is **very** nice!"' })).toBe("Fudge is very nice!");
    const long = cleanVerdict({ response: "x".repeat(400) })!;
    expect([...long].length).toBeLessThanOrEqual(140);
    expect(cleanVerdict({ response: "  " })).toBeNull();
    expect(cleanVerdict(42)).toBeNull();
  });
});
