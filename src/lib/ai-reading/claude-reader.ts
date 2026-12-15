import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import {
  FIELDS_BY_KIND,
  type DocumentReader,
  type FieldReadings,
  type ReaderInput,
  type ReaderResult,
  type ReadKind,
} from "./types";

/**
 * Reads a deed or lease with the Claude API and returns each field with a
 * confidence. The prompt is fixed text: no personal data is sent apart from
 * the document itself, which the owner consented to. Nothing is stored at
 * the provider beyond the call (no Files API, no batches).
 */

const field = z.object({ value: z.string().nullable(), confidence: z.number() });

const SCHEMAS = {
  DEED: z.object(Object.fromEntries(FIELDS_BY_KIND.DEED.map((f) => [f, field]))),
  LEASE: z.object(Object.fromEntries(FIELDS_BY_KIND.LEASE.map((f) => [f, field]))),
} as const;

const COMMON = `For every field, give "value" and "confidence".
- "value": the value exactly as the document states it, normalized as described, or null when the document does not show it or you cannot read it. Never guess a value that is not on the document.
- "confidence": a number from 0 to 1 for how sure you are that the value is correct and complete. Use a low number when the text is blurred, cut off, handwritten or ambiguous.
Numbers: Western digits (0-9), no thousands separators, a dot for decimals.
Dates: Gregorian, written yyyy-mm-dd. If the document shows only a Hijri date, convert it and give a confidence no higher than 0.5.`;

const PROMPTS: Record<ReadKind, string> = {
  DEED: `This is a Saudi real estate title deed (صك). Extract these fields:
- deedNumber: the deed number, digits only.
- district: the district (الحي) name as written, in Arabic.
- areaSqm: the total area in square metres, as a number.
${COMMON}`,
  LEASE: `This is a Saudi lease contract, often from the Ejar platform (عقد إيجار). Extract these fields:
- tenantName: the tenant's full name as written.
- startDate: the lease start date.
- endDate: the lease end date.
- annualRent: the rent for one year in Saudi riyals, as a number. Give it only if the contract states it or it follows directly from a stated rent and period; otherwise null.
- paymentFrequency: one of MONTHLY, QUARTERLY, SEMI_ANNUAL, ANNUAL, from how often rent is paid.
- ejarContractNumber: the Ejar contract number, if shown.
${COMMON}`,
};

export class ClaudeReader implements DocumentReader {
  constructor(private readonly client = new Anthropic({ timeout: 120_000 })) {}

  async read({ kind, mediaType, data, model }: ReaderInput): Promise<ReaderResult> {
    const source = { type: "base64" as const, data: data.toString("base64") };
    const document =
      mediaType === "application/pdf"
        ? { type: "document" as const, source: { ...source, media_type: mediaType } }
        : { type: "image" as const, source: { ...source, media_type: mediaType } };

    const response = await this.client.messages.parse({
      model,
      max_tokens: 4000,
      messages: [{ role: "user", content: [document, { type: "text", text: PROMPTS[kind] }] }],
      output_config: { format: zodOutputFormat(SCHEMAS[kind]) },
    });

    const usage = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    if (response.stop_reason !== "end_turn" || !response.parsed_output) {
      // Refused, cut off or unparseable: logged as a failed call.
      return { fields: null, ...usage };
    }
    const fields: FieldReadings = {};
    for (const name of FIELDS_BY_KIND[kind]) {
      const f = (response.parsed_output as Record<string, z.infer<typeof field>>)[name];
      const value = f?.value?.trim() ? f.value.trim() : null;
      const confidence = Number.isFinite(f?.confidence)
        ? Math.min(1, Math.max(0, f.confidence))
        : 0;
      fields[name] = { value, confidence: value === null ? 0 : confidence };
    }
    return { fields, ...usage };
  }
}
