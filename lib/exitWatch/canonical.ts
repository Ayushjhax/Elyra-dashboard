/* ---------------------------------------------------------------------------
   Canonical JSON for a saved check. Pure.

   A check's digest must be the same whether the server hashes the object it
   built or the copy a browser sends back, so the text hashed never depends
   on key order: keys are sorted at every level, arrays keep their order,
   and anything JSON itself drops (undefined, functions) is dropped here
   too. Every figure in a check is already a string or an integer, so no
   number's text can differ between the two sides.
--------------------------------------------------------------------------- */

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const text = JSON.stringify(value);
    /* undefined and functions have no JSON form; inside an object or array they are handled by the caller. */
    return text === undefined ? "null" : text;
  }
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined || typeof item === "function" ? "null" : canonicalJson(item))).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined && typeof record[key] !== "function")
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
}
