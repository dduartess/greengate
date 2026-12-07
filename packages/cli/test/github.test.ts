import { describe, expect, test } from "bun:test";
import { fetchPullRequest, parseRemote, postReview } from "../src/github";

const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-a
+b
`;

function server() {
  const comments: { id: number; body: string; html_url: string }[] = [];
  const seen: string[] = [];
  const instance = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      seen.push(`${request.method} ${url.pathname}`);
      if (url.pathname === "/repos/o/r/pulls/7") {
        if (request.headers.get("accept")?.includes("diff")) {
          return new Response(DIFF, { headers: { "content-type": "text/plain" } });
        }
        return Response.json({
          title: "Fix login",
          body: "Task body",
          base: { ref: "main" },
          head: { sha: "abc123" },
        });
      }
      if (url.pathname === "/repos/o/r/issues/7/comments" && request.method === "GET") {
        return Response.json(comments);
      }
      if (url.pathname === "/repos/o/r/issues/7/comments" && request.method === "POST") {
        const body = (await request.json()) as { body: string };
        const comment = {
          id: comments.length + 1,
          body: body.body,
          html_url: "https://gh/comment/1",
        };
        comments.push(comment);
        return Response.json(comment);
      }
      if (url.pathname.startsWith("/repos/o/r/issues/comments/") && request.method === "PATCH") {
        const id = Number(url.pathname.split("/").pop());
        const body = (await request.json()) as { body: string };
        const comment = comments.find((item) => item.id === id);
        if (comment) comment.body = body.body;
        return Response.json(comment);
      }
      return new Response("not found", { status: 404 });
    },
  });
  return {
    comments,
    seen,
    env: { GITHUB_API_URL: `http://localhost:${instance.port}` },
    stop: () => instance.stop(true),
  };
}

const REMOTE = { owner: "o", repo: "r" };

describe("parseRemote", () => {
  test("understands https, ssh and scp remotes", () => {
    expect(parseRemote("https://github.com/o/r.git")).toEqual({ owner: "o", repo: "r" });
    expect(parseRemote("git@github.com:o/r.git")).toEqual({ owner: "o", repo: "r" });
    expect(parseRemote("ssh://git@github.com/o/r.git")).toEqual({ owner: "o", repo: "r" });
  });

  test("rejects an unknown shape", () => {
    expect(parseRemote("not a remote")).toBeUndefined();
  });
});

describe("GitHub client", () => {
  test("fetches the PR and its diff", async () => {
    const mock = server();
    try {
      const pull = await fetchPullRequest(REMOTE, 7, undefined, mock.env);
      expect(pull.title).toBe("Fix login");
      expect(pull.baseRef).toBe("main");
      expect(pull.headSha).toBe("abc123");
      expect(pull.diff).toContain("+++ b/src/a.ts");
    } finally {
      mock.stop();
    }
  });

  test("creates one comment and updates it on rerun", async () => {
    const mock = server();
    try {
      const pull = await fetchPullRequest(REMOTE, 7, "t", mock.env);
      const first = await postReview(REMOTE, pull, "first body", "t", mock.env);
      const second = await postReview(REMOTE, pull, "second body", "t", mock.env);

      expect(first.action).toBe("created");
      expect(second.action).toBe("updated");
      expect(mock.comments).toHaveLength(1);
      expect(mock.comments[0]?.body).toContain("second body");
      expect(mock.comments[0]?.body).toContain("<!-- greengate:review -->");
    } finally {
      mock.stop();
    }
  });

  test("posting without a token fails", async () => {
    const mock = server();
    try {
      const pull = await fetchPullRequest(REMOTE, 7, undefined, mock.env);
      expect(postReview(REMOTE, pull, "body", undefined, mock.env)).rejects.toThrow(/GITHUB_TOKEN/);
    } finally {
      mock.stop();
    }
  });
});
