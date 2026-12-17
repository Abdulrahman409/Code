import { NextResponse } from "next/server";
import { InputError } from "@/lib/authz/types";

/** Turns a form error into a 400 with the field keys; anything else is rethrown. */
export async function withFieldErrors(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (err) {
    if (err instanceof InputError) {
      return NextResponse.json({ error: "invalid", fieldErrors: err.fields }, { status: 400 });
    }
    throw err;
  }
}
