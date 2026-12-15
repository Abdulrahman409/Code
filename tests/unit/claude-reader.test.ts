import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { ClaudeReader } from "@/lib/ai-reading/claude-reader";

/**
 * The Claude reader's handling of answers, with a fake client: nothing is
 * sent anywhere. Checks what goes into the request and how answers are cleaned.
 */

type Sent = {
  model: string;
  messages: { content: { type: string; source?: { media_type: string } }[] }[];
};

function fakeClient(answer: { stop_reason: string; parsed_output: unknown }) {
  const sent: Sent[] = [];
  const client = {
    messages: {
      parse: async (params: Sent) => {
        sent.push(params);
        return { ...answer, usage: { input_tokens: 1200, output_tokens: 80 } };
      },
    },
  } as unknown as Anthropic;
  return { client, sent };
}

const input = {
  kind: "DEED" as const,
  mediaType: "application/pdf" as const,
  data: Buffer.from("%PDF-1.4"),
  model: "claude-haiku-5-5",
};

describe("ClaudeReader", () => {
  it("sends a PDF as a document block with the chosen model", async () => {
    const { client, sent } = fakeClient({
      stop_reason: "end_turn",
      parsed_output: {
        deedNumber: { value: "4101", confidence: 0.9 },
        district: { value: "السلي", confidence: 0.8 },
        areaSqm: { value: "100", confidence: 0.7 },
      },
    });
    const result = await new ClaudeReader(client).read(input);
    expect(sent[0].model).toBe("claude-haiku-5-5");
    expect(sent[0].messages[0].content[0]).toMatchObject({
      type: "document",
      source: { media_type: "application/pdf" },
    });
    expect(result).toEqual({
      fields: {
        deedNumber: { value: "4101", confidence: 0.9 },
        district: { value: "السلي", confidence: 0.8 },
        areaSqm: { value: "100", confidence: 0.7 },
      },
      inputTokens: 1200,
      outputTokens: 80,
    });
  });

  it("sends an image as an image block", async () => {
    const { client, sent } = fakeClient({ stop_reason: "end_turn", parsed_output: {} });
    await new ClaudeReader(client).read({ ...input, mediaType: "image/jpeg" });
    expect(sent[0].messages[0].content[0]).toMatchObject({
      type: "image",
      source: { media_type: "image/jpeg" },
    });
  });

  it("keeps confidence between 0 and 1 and gives an empty value no confidence", async () => {
    const { client } = fakeClient({
      stop_reason: "end_turn",
      parsed_output: {
        deedNumber: { value: "4101", confidence: 7 },
        district: { value: "  ", confidence: 0.9 },
        areaSqm: { value: "100", confidence: -1 },
      },
    });
    const { fields } = await new ClaudeReader(client).read(input);
    expect(fields).toEqual({
      deedNumber: { value: "4101", confidence: 1 },
      district: { value: null, confidence: 0 },
      areaSqm: { value: "100", confidence: 0 },
    });
  });

  it("treats a refusal or a cut-off answer as a failed call, with its tokens", async () => {
    for (const stop_reason of ["refusal", "max_tokens"]) {
      const { client } = fakeClient({ stop_reason, parsed_output: null });
      expect(await new ClaudeReader(client).read(input)).toEqual({
        fields: null,
        inputTokens: 1200,
        outputTokens: 80,
      });
    }
  });
});
