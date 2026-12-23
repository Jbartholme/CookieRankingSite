import { safeVerdict, templateVerdict, verdictIsValid } from "../src/worker/lib/verdict-check";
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
  it("sends only cookie names to the model, once per list", async () => {
    const c = await new Browser().contest();
    await new Browser(undefined, "198.51.100.1").vote("Secret Name", picksFor(c.cookies, { newcomers: ["keep", "keep", "trash", "trash", "trash", "trash"] }));
    const prompts: string[] = [];
    const ai: AiLike = {
      async run(_model, input) {
        prompts.push(JSON.stringify(input));
        return { response: "Ho ho ho, Chocolate Orange made the list!" };
      },
    };
    const { contest, results } = await liveResults();
    expect(await refreshVerdicts(onEnv, ai, contest.id, results, new Date())).toBe(true);
    // One ballot fills all four lists, so the model is asked once per list.
    expect(prompts).toHaveLength(4);
    const all = prompts.join("\n");
    expect(all).toContain("Chocolate Orange");
    expect(all).not.toContain("Secret Name");
    expect(all).not.toMatch(/\b1\b.*ballot/);
    const after = await liveResults();
    expect(after.results.verdicts.newcomers_nice).toBe("Ho ho ho, Chocolate Orange made the list!");
    // Same line-up: no new calls.
    await refreshVerdicts(onEnv, ai, contest.id, after.results, new Date());
    expect(prompts).toHaveLength(4);
  });

  it("when the podium changes, an old line is never shown: the plain line names the new leader", async () => {
    const c = await new Browser().contest();
    // Ballot 1 keeps Chocolate Orange and Cornflake Clusters, trashes the rest.
    await new Browser(undefined, "198.51.100.1").vote("Voter Ann", picksFor(c.cookies, { newcomers: ["keep", "keep", "trash", "trash", "trash", "trash"] }));
    const ai: AiLike = { run: async () => ({ response: "Ho ho ho, Chocolate Orange made the list!" }) };
    const first = await liveResults();
    await refreshVerdicts(onEnv, ai, first.contest.id, first.results, new Date());
    expect((await liveResults()).results.verdicts.newcomers_nice).toBe("Ho ho ho, Chocolate Orange made the list!");
    // Two more ballots put London Fog on top of the newcomer Nice List.
    for (const ip of ["198.51.100.2", "198.51.100.3"])
      await new Browser(undefined, ip).vote("Voter Bo", picksFor(c.cookies, { newcomers: ["trash", "trash", "trash", "trash", "trash", "keep"] }));
    const after = await liveResults();
    expect(after.results.newcomers.nice[0]!.name).toBe("London Fog");
    expect(after.results.verdicts.newcomers_nice).not.toBe("Ho ho ho, Chocolate Orange made the list!");
    expect(after.results.verdicts.newcomers_nice).toMatch(/^Ho ho ho! London Fog leads the Nice List/);
  });

  it("a failing model leaves results intact and shows a plain line from the real list", async () => {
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
    const top = after.results.newcomers.nice[0]!.name;
    expect(after.results.verdicts.newcomers_nice).toContain(top);
    expect(after.results.verdicts.newcomers_nice).toMatch(/Nice List/);
  });

  it("does nothing when verdicts are switched off", async () => {
    let calls = 0;
    const ai: AiLike = { run: async () => (calls++, { response: "hi there" }) };
    const { contest, results } = await liveResults();
    await refreshVerdicts(testEnv, ai, contest.id, results, new Date());
    expect(calls).toBe(0);
  });

  it("output is plain text, whole sentences only, at most 200 characters", () => {
    expect(cleanVerdict({ response: '<b>"Fudge</b> is **very** nice!"' })).toBe("Fudge is very nice!");
    expect(cleanVerdict({ response: "x".repeat(400) })).toBeNull(); // no sentence end: never shown cut off
    expect(cleanVerdict({ response: "Fudge wins! " + "And then the elves ".repeat(20) })).toBe("Fudge wins!");
    expect(cleanVerdict({ response: "Fudge is so nice and" })).toBeNull();
    expect(cleanVerdict({ response: "  " })).toBeNull();
    expect(cleanVerdict(42)).toBeNull();
  });
});

describe("verdict check (only real cookies, only from that list)", () => {
  const all = ["Fudge", "Spritz", "Pecan Balls", "London Fog", "Chocolate Orange"];
  it("accepts a line that names only cookies on the list", () => {
    expect(verdictIsValid("Fudge and Spritz are sweet as can be!", ["Fudge", "Spritz"], all)).toBe(true);
  });
  it("rejects a cookie from another list", () => {
    expect(verdictIsValid("Fudge and Pecan Balls shine!", ["Fudge", "Spritz"], all)).toBe(false);
  });
  it("rejects a made-up cookie that isn't in the contest", () => {
    expect(verdictIsValid("Fudge beats every snickerdoodle!", ["Fudge"], all)).toBe(false);
  });
  it("rejects a line that names none of its cookies", () => {
    expect(verdictIsValid("Santa loves these treats!", ["Fudge"], all)).toBe(false);
  });
  it("falls back to a true template", () => {
    expect(safeVerdict("classics_naughty", "Pecan Balls rule!", ["Fudge"], all)).toBe("Fudge tops the Naughty List. Coal it is!");
    expect(templateVerdict("newcomers_nice", ["London Fog", "Chocolate Orange"])).toBe(
      "Ho ho ho! London Fog leads the Nice List, with Chocolate Orange close behind.",
    );
  });
});
