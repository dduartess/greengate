import { spawnSync } from "node:child_process";

export interface Remote {
  owner: string;
  repo: string;
}

export interface PullRequest {
  number: number;
  title: string;
  body: string;
  baseRef: string;
  headSha: string;
  diff: string;
}

export interface PostResult {
  action: "created" | "updated";
  url: string;
}

const MARKER = "<!-- greengate:review -->";
const MAX_COMMENT = 60_000;

/** Parses https, ssh:// and scp-style remotes. */
export function parseRemote(remote: string): Remote | undefined {
  const trimmed = remote.trim().replace(/\.git$/, "");
  const scp = /^[^@]+@([^:]+):(.+)$/.exec(trimmed);
  if (scp) {
    const [owner, repo] = scp[2]?.split("/") ?? [];
    return owner && repo ? { owner, repo } : undefined;
  }
  try {
    const url = new URL(trimmed);
    const [owner, repo] = url.pathname.replace(/^\//, "").split("/");
    return owner && repo ? { owner, repo } : undefined;
  } catch {
    return undefined;
  }
}

export function remoteFromGit(cwd: string): Remote {
  const result = spawnSync("git", ["remote", "get-url", "origin"], { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error("no git remote named origin");
  const remote = parseRemote(result.stdout);
  if (!remote) throw new Error(`cannot parse origin remote: ${result.stdout.trim()}`);
  return remote;
}

function baseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return (env.GITHUB_API_URL ?? "https://api.github.com").replace(/\/$/, "");
}

async function request(
  path: string,
  init: RequestInit & { accept?: string },
  token: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", init.accept ?? "application/vnd.github+json");
  headers.set("User-Agent", "greengate");
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${baseUrl(env)}${path}`, { ...init, headers });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`GitHub ${response.status}: ${detail || response.statusText}`);
  }
  return response;
}

export async function fetchPullRequest(
  remote: Remote,
  number: number,
  token?: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PullRequest> {
  const base = `/repos/${remote.owner}/${remote.repo}/pulls/${number}`;
  const response = await request(base, {}, token, env);
  const data = (await response.json()) as {
    title?: string;
    body?: string | null;
    base?: { ref?: string };
    head?: { sha?: string };
  };
  if (!data.head?.sha) throw new Error(`pull request #${number} has no head sha`);
  const diff = await (
    await request(base, { accept: "application/vnd.github.v3.diff" }, token, env)
  ).text();
  return {
    number,
    title: data.title ?? "",
    body: data.body ?? "",
    baseRef: data.base?.ref ?? "",
    headSha: data.head.sha,
    diff,
  };
}

/** One comment per PR: a rerun edits it instead of adding another. */
export async function postReview(
  remote: Remote,
  pull: PullRequest,
  markdown: string,
  token: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PostResult> {
  if (!token) throw new Error("--post needs GITHUB_TOKEN or GH_TOKEN");
  const comments: { id: number; body?: string }[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await request(
      `/repos/${remote.owner}/${remote.repo}/issues/${pull.number}/comments?per_page=100&page=${page}`,
      {},
      token,
      env,
    );
    const batch = (await response.json()) as { id: number; body?: string }[];
    comments.push(...batch);
    if (batch.length < 100) break;
  }

  const existing = comments.find((comment) => comment.body?.includes(MARKER));
  const body = `${MARKER}\n# GreenGate · ${pull.headSha.slice(0, 12)}\n\n${markdown}`.slice(
    0,
    MAX_COMMENT,
  );

  if (existing) {
    const response = await request(
      `/repos/${remote.owner}/${remote.repo}/issues/comments/${existing.id}`,
      { method: "PATCH", body: JSON.stringify({ body }) },
      token,
      env,
    );
    const updated = (await response.json()) as { html_url?: string };
    return { action: "updated", url: updated.html_url ?? "" };
  }

  const response = await request(
    `/repos/${remote.owner}/${remote.repo}/issues/${pull.number}/comments`,
    { method: "POST", body: JSON.stringify({ body }) },
    token,
    env,
  );
  const created = (await response.json()) as { html_url?: string };
  return { action: "created", url: created.html_url ?? "" };
}

export function githubToken(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.GITHUB_TOKEN ?? env.GH_TOKEN;
}
