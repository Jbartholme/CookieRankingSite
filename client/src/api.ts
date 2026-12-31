import type { AdminFmkDto, AdminRowDto } from "../../src/shared/track";
import type { Choice, ContestDto, VoterPicksDto, MyBallotDto, ResultsDto, RunBoardDto, RunFinishDto, FmkResultsDto, StatsTimesDto } from "../../src/shared/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined && !extra ? undefined : { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "error", data.message ?? "Something went wrong. Please try again.");
  return data as T;
}

export const api = {
  contest: () => call<ContestDto>("GET", "/api/contest"),
  mine: () => call<MyBallotDto[]>("GET", "/api/ballot/mine"),
  results: () => call<ResultsDto>("GET", "/api/results"),
  submit: (body: { name: string; picks: Record<string, Choice>; ballotId?: string; turnstileToken: string }) =>
    call<{ ok: true; ballotId: string; recoveryToken?: string }>("POST", "/api/ballot", body),
  claim: (token: string) => call<{ ok: true; ballotId: string }>("POST", "/api/ballot/claim", { token }),
  lookup: (name: string) => call<{ ok: true }>("POST", "/api/results/lookup", { name }),
  runStart: (ballotId: string, mode: "beginner" | "normal" | "insane") => call<{ ok: true; runId: string }>("POST", "/api/run/start", { ballotId, mode }),
  runFinish: (runId: string, cookies: number, meters: number) => call<RunFinishDto>("POST", "/api/run/finish", { runId, cookies, meters }),
  runBoard: () => call<RunBoardDto>("GET", "/api/run/leaderboard"),
  fmkPlay: (body: { name: string; fuck: string; marry: string; kill: string }) => call<{ ok: true }>("POST", "/api/fmk", body),
  fmkResults: () => call<FmkResultsDto>("GET", "/api/fmk/results"),
  adminFmk: (key: string) => call<AdminFmkDto[]>("GET", "/api/admin/fmk", undefined, { "X-Admin-Key": key }),
  adminTable: (key: string) => call<AdminRowDto[]>("GET", "/api/admin/table", undefined, { "X-Admin-Key": key }),
  votes: () => call<VoterPicksDto[]>("GET", "/api/votes"),
  statsTimes: () => call<StatsTimesDto>("GET", "/api/stats/times"),
};
