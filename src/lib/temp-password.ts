import { randomInt } from "node:crypto";

// No look-alike characters (0/O, 1/l/I) so the password can be read out or typed.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** A random one-time password given by an admin. The user must change it at next sign-in. */
export function generateTempPassword(length = 14): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}
