import { describe, expect, test } from "bun:test";
import { PipelineConfigError, parsePipeline } from "../src/schema";

const VALID = `version: 1
name: exemplo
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
  test("lê um pipeline válido", () => {
    const pipeline = parsePipeline(VALID);
    expect(pipeline.name).toBe("exemplo");
    expect(Object.keys(pipeline.bots)).toEqual(["reviewer", "refuter"]);
    expect(pipeline.pipeline).toHaveLength(2);
  });

  test("lê o template review-only do repositório", async () => {
    const path = new URL("../../../templates/review-only/.greengate.yml", import.meta.url);
    const source = await Bun.file(path).text();
    const pipeline = parsePipeline(source);
    expect(pipeline.pipeline[0]?.id).toBe("review");
    expect(pipeline.policy?.failOn).toEqual(["critical", "important"]);
  });

  test("recusa bot inexistente", () => {
    const source = VALID.replace("bots: [reviewer]", "bots: [reviewer, ausente]");
    expect(() => parsePipeline(source)).toThrow(PipelineConfigError);
    expect(() => parsePipeline(source)).toThrow(/ausente não existe/);
  });

  test("recusa próxima fase inexistente", () => {
    const source = VALID.replace("next: refute", "next: nao-existe");
    expect(() => parsePipeline(source)).toThrow(/nao-existe não existe/);
  });

  test("recusa fase duplicada", () => {
    const source = VALID.replace("id: refute", "id: review");
    expect(() => parsePipeline(source)).toThrow(/fase duplicada/);
  });

  test("recusa versão diferente de 1", () => {
    const source = VALID.replace("version: 1", "version: 2");
    expect(() => parsePipeline(source)).toThrow(PipelineConfigError);
  });

  test("recusa pipeline sem bots", () => {
    const source = `version: 1
name: vazio
bots: {}
pipeline:
  - id: review
    type: panel
    bots: [x]
`;
    expect(() => parsePipeline(source)).toThrow(/pelo menos um bot/);
  });

  test("recusa YAML inválido", () => {
    expect(() => parsePipeline("version: [")).toThrow(/YAML inválido/);
  });
});
