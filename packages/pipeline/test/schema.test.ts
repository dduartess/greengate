import { describe, expect, test } from "bun:test";
import { PipelineConfigError, parsePipeline } from "../src/schema";

const VALID = `version: 1
name: example
bots:
  reviewer:
    playbook: prompts/reviewer.md
    provider: fake
    model: fake-1
  refuter:
    playbook: prompts/refuter.md
    provider: fake
    model: fake-1
pipeline:
  - id: review
    type: panel
    bots: [reviewer]
    next: refute
  - id: refute
    type: refute
    bot: refuter
`;

describe("parsePipeline", () => {
  test("reads a valid pipeline", () => {
    const pipeline = parsePipeline(VALID);
    expect(pipeline.name).toBe("example");
    expect(Object.keys(pipeline.bots)).toEqual(["reviewer", "refuter"]);
    expect(pipeline.pipeline).toHaveLength(2);
  });

  test("reads the repository review-only template", async () => {
    const path = new URL("../../../templates/review-only/.greengate.yml", import.meta.url);
    const source = await Bun.file(path).text();
    const pipeline = parsePipeline(source);
    expect(pipeline.pipeline[0]?.id).toBe("review");
    expect(pipeline.policy?.failOn).toEqual(["critical", "important"]);
  });

  test("rejects a missing bot", () => {
    const source = VALID.replace("bots: [reviewer]", "bots: [reviewer, missing]");
    expect(() => parsePipeline(source)).toThrow(PipelineConfigError);
    expect(() => parsePipeline(source)).toThrow(/missing does not exist/);
  });

  test("rejects a missing next phase", () => {
    const source = VALID.replace("next: refute", "next: does-not-exist");
    expect(() => parsePipeline(source)).toThrow(/does-not-exist does not exist/);
  });

  test("rejects a duplicate phase", () => {
    const source = VALID.replace("id: refute", "id: review");
    expect(() => parsePipeline(source)).toThrow(/duplicate phase/);
  });

  test("rejects a version other than 1", () => {
    const source = VALID.replace("version: 1", "version: 2");
    expect(() => parsePipeline(source)).toThrow(PipelineConfigError);
  });

  test("rejects a pipeline without bots", () => {
    const source = `version: 1
name: empty
bots: {}
pipeline:
  - id: review
    type: panel
    bots: [x]
`;
    expect(() => parsePipeline(source)).toThrow(/at least one bot/);
  });

  test("rejects invalid YAML", () => {
    expect(() => parsePipeline("version: [")).toThrow(/invalid YAML/);
  });
});
