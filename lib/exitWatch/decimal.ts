/* ---------------------------------------------------------------------------
   Exact decimal arithmetic for Exit Watch. Pure.

   Every figure in an exit check is a product of a token amount and a
   provider's price: base units (an integer) times a decimal string with as
   many as thirty digits after the point. A float would round both, and a
   threshold check run on rounded figures can pass a size that fails by one
   unit — so nothing here is a float. A value is an integer and a scale,
   `n / 10^s`, and a ratio stays a fraction until it is printed.
--------------------------------------------------------------------------- */

export interface Dec {
  /** The digits, as an integer. */
  n: bigint;
  /** How many of them sit after the decimal point. */
  s: number;
}

const TEN = BigInt(10);
const ZERO = BigInt(0);

function pow10(exponent: number): bigint {
  return TEN ** BigInt(exponent);
}

/**
 * A decimal string — "123", "-0.0042", "1.2e-7" — exactly, or null.
 *
 * Exponent notation is accepted because a provider may serialise a tiny
 * price that way. Anything else (a blank, "NaN", a thousands separator) is
 * not a number this module will guess at.
 */
export function parseDec(text: string): Dec | null {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
  if (match === null) return null;
  const [, sign = "", whole = "", fraction = "", exponentText] = match;
  if (whole === "" && fraction === "") return null;
  const exponent = exponentText === undefined ? 0 : Number(exponentText);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 400) return null;

  let digits = BigInt(`${whole}${fraction}` || "0");
  let scale = fraction.length - exponent;
  if (scale < 0) {
    digits *= pow10(-scale);
    scale = 0;
  }
  return trim({ n: sign === "-" ? -digits : digits, s: scale });
}

/** A whole number of base units, at a token's decimals: `fromBase(1500000n, 6)` is 1.5. */
export function fromBase(units: bigint, decimals: number): Dec {
  return trim({ n: units, s: decimals });
}

/** Trailing zeros after the point carry nothing; dropping them keeps the integers small. */
function trim(value: Dec): Dec {
  let { n, s } = value;
  while (s > 0 && n % TEN === ZERO) {
    n /= TEN;
    s -= 1;
  }
  return { n, s };
}

function align(a: Dec, b: Dec): [bigint, bigint, number] {
  const s = Math.max(a.s, b.s);
  return [a.n * pow10(s - a.s), b.n * pow10(s - b.s), s];
}

export function mul(a: Dec, b: Dec): Dec {
  return trim({ n: a.n * b.n, s: a.s + b.s });
}

export function sub(a: Dec, b: Dec): Dec {
  const [x, y, s] = align(a, b);
  return trim({ n: x - y, s });
}

export function compare(a: Dec, b: Dec): -1 | 0 | 1 {
  const [x, y] = align(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function isPositive(value: Dec): boolean {
  return value.n > ZERO;
}

/** The exact decimal string: no exponent, no rounding, no trailing zeros. */
export function toDecimalString(value: Dec): string {
  const { n, s } = trim(value);
  const negative = n < ZERO;
  const digits = (negative ? -n : n).toString().padStart(s + 1, "0");
  const whole = digits.slice(0, digits.length - s);
  const fraction = s === 0 ? "" : digits.slice(digits.length - s);
  return `${negative ? "-" : ""}${whole}${fraction.length > 0 ? `.${fraction}` : ""}`;
}

/* ---------------------------------------------------------------------------
   Ratios

   A ratio of two decimals is a fraction of two integers. It is compared
   exactly (cross-multiplied) and only printed — at a stated number of places,
   rounded half away from zero — when it leaves the server.
--------------------------------------------------------------------------- */

export interface Ratio {
  num: bigint;
  /** Always positive. */
  den: bigint;
}

/** `a / b`, or null when `b` is zero. */
export function ratio(a: Dec, b: Dec): Ratio | null {
  const [x, y] = align(a, b);
  if (y === ZERO) return null;
  return y < ZERO ? { num: -x, den: -y } : { num: x, den: y };
}

/** The ratio scaled by an integer: `scaleRatio(r, 10000)` turns a fraction into basis points. */
export function scaleRatio(value: Ratio, factor: number): Ratio {
  return { num: value.num * BigInt(factor), den: value.den };
}

/** True when the ratio is at or under `limit`, exactly. */
export function ratioAtMost(value: Ratio, limit: Dec): boolean {
  /* num/den ≤ n/10^s  ⇔  num·10^s ≤ n·den, since den > 0. */
  return value.num * pow10(limit.s) <= limit.n * value.den;
}

/** The ratio as a decimal string at `places` digits, rounded half away from zero. */
export function ratioToString(value: Ratio, places: number): string {
  const scaled = value.num * pow10(places);
  const negative = scaled < ZERO;
  const magnitude = negative ? -scaled : scaled;
  const quotient = magnitude / value.den;
  const remainder = magnitude % value.den;
  const rounded = remainder * BigInt(2) >= value.den ? quotient + BigInt(1) : quotient;
  return toDecimalString({ n: negative ? -rounded : rounded, s: places });
}
