// Turnstile bot check on Send. Tokens are single-use, so the client fetches a fresh one for every submit.

// Cloudflare's documented test secrets. With a test site key the widget returns this dummy token.
// We answer these locally (exactly as siteverify would) so local dev and tests need no network.
// A real secret never matches, so production always calls siteverify.
const TEST_PASS_SECRET = "1x0000000000000000000000000000000AA";
const TEST_FAIL_SECRET = "2x0000000000000000000000000000000AA";
export const TEST_DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

export async function verifyTurnstile(
  token: string | undefined,
  secret: string,
  remoteIp: string | null,
  fetcher: typeof fetch,
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  if (secret === TEST_PASS_SECRET) return token === TEST_DUMMY_TOKEN;
  if (secret === TEST_FAIL_SECRET) return false;
  if (!secret) return false;
  try {
    const body = new FormData();
    body.append("secret", secret);
    body.append("response", token);
    if (remoteIp) body.append("remoteip", remoteIp);
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
