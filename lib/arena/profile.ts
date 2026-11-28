import { englishTranslator, type Translator } from "@/lib/i18n/translate";

/* ---------------------------------------------------------------------------
   An Arena profile's rules: what a handle may be, and when a profile may be
   public. Pure, and the only copy — the server's `setProfile`, the Ladder's
   profile form and the League's "Choose a handle" all ask these, so the
   forms refuse exactly what the server would, in the same words.

   A person is shown by handle or not at all, never by wallet.
--------------------------------------------------------------------------- */

export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;

/** A handle as stored: trimmed and lowercased; null when blank. */
export function normaliseHandle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const handle = value.trim().toLowerCase();
  return handle.length === 0 ? null : handle;
}

/**
 * What is wrong with a profile as typed, or null. `required` is the League's
 * case: a manager must have a handle, where the Ladder's form may clear one.
 */
export function profileProblem(input: { handle: unknown; public: boolean; required?: boolean }, t: Translator = englishTranslator): string | null {
  const handle = normaliseHandle(input.handle);
  if (handle === null && input.required === true) return t("Choose a handle: 3–20 letters, numbers or underscores.");
  if (handle !== null && !HANDLE_PATTERN.test(handle)) return t("A handle is 3–20 letters, numbers or underscores.");
  if (input.public && handle === null) return t("Choose a handle to go public.");
  return null;
}
