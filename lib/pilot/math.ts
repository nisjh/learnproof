import type { DiagnosticItem, Verification } from "./types";
type Q = { n: bigint; d: bigint };
type P = Q[];
const products = new WeakSet<P>();
const gcd = (a: bigint, b: bigint): bigint =>
  b ? gcd(b, a % b) : a < 0n ? -a : a;
const q = (n: bigint, d = 1n): Q => {
  if (!d) throw Error("division by zero");
  const g = gcd(n, d);
  return { n: (n / g) * (d < 0n ? -1n : 1n), d: (d < 0n ? -d : d) / g };
};
const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d),
  mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d),
  neg = (a: Q) => q(-a.n, a.d),
  zero = () => q(0n);
const trim = (a: P): P => {
  while (a.length > 1 && !a.at(-1)!.n) a.pop();
  return a;
};
const plus = (a: P, b: P): P =>
  trim(
    Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
      add(a[i] ?? zero(), b[i] ?? zero()),
    ),
  );
const times = (a: P, b: P): P => {
  if (a.length + b.length - 2 > 2) throw Error("degree above two");
  const c = Array.from({ length: a.length + b.length - 1 }, zero);
  a.forEach((x, i) =>
    b.forEach((y, j) => {
      c[i + j] = add(c[i + j], mul(x, y));
    }),
  );
  const result = trim(c);
  if (
    (a.length === 2 && b.length === 2) ||
    (products.has(a) && b.length === 1) ||
    (products.has(b) && a.length === 1)
  )
    products.add(result);
  return result;
};
const str = (a: Q) => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
/** Whitelisted grammar only; exact rational coefficients, degree <= 2, no eval. */
export function polynomial(raw: string): {
  coefficients: string[];
  factored: boolean;
} {
  if (typeof raw !== "string" || raw.length > 200)
    throw Error("Input too long");
  const s = raw
    .replace(/[−–]/g, "-")
    .replace(/²/g, "^2")
    .replace(/[×·]/g, "*")
    .replace(/\s/g, "");
  const tokens = s.match(/\d+(?:\.\d+)?|x|[()+\-*/^]/g) ?? [];
  if (tokens.join("") !== s || !tokens.length || tokens.length > 100)
    throw Error("Unsupported notation");
  let i = 0,
    depth = 0,
    factored = false;
  const decimal = (v: string) => {
    const [a, b = ""] = v.split(".");
    if (a.length + b.length > 12) throw Error("Number too long");
    return q(BigInt(a + b), 10n ** BigInt(b.length));
  };
  const primary = (): P => {
    if (++depth > 12) throw Error("Too deeply nested");
    let a: P;
    const t = tokens[i++];
    if (t === "(") {
      a = expr();
      if (tokens[i++] !== ")") throw Error("Missing parenthesis");
    } else if (t === "x") a = [zero(), q(1n)];
    else if (t && /^\d/.test(t)) a = [decimal(t)];
    else throw Error("Expected number, x or parentheses");
    depth--;
    if (tokens[i] === "^") {
      i++;
      const power = tokens[i++];
      if (!["0", "1", "2"].includes(power)) throw Error("Unsupported power");
      a = power === "0" ? [q(1n)] : power === "2" ? times(a, a) : a;
    }
    return a;
  };
  const unary = (): P =>
    tokens[i] === "-"
      ? (i++, unary().map(neg))
      : tokens[i] === "+"
        ? (i++, unary())
        : primary();
  const term = (): P => {
    let a = unary();
    while (i < tokens.length) {
      const t = tokens[i];
      if (t === "*") {
        i++;
        const b = unary();
        if (a.length === 2 && b.length === 2) factored = true;
        a = times(a, b);
      } else if (t === "/") {
        i++;
        const b = unary();
        if (b.length !== 1 || !b[0].n)
          throw Error("Only division by a nonzero constant is supported");
        a = a.map((v) => mul(v, q(b[0].d, b[0].n)));
      } else if (t === "(" || t === "x" || /^\d/.test(t)) {
        const b = unary();
        if (a.length === 2 && b.length === 2) factored = true;
        a = times(a, b);
      } else break;
    }
    return a;
  };
  const expr = (): P => {
    let a = term();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const t = tokens[i++],
        b = term();
      a = plus(a, t === "-" ? b.map(neg) : b);
    }
    return a;
  };
  const p = expr();
  if (i !== tokens.length) throw Error("Unexpected notation");
  return {
    coefficients: Array.from({ length: 3 }, (_, j) => str(p[j] ?? zero())),
    factored: products.has(p),
  };
}
export function rootSet(raw: string): string[] {
  if (raw.length > 200) throw Error("Input too long");
  let s = raw
    .trim()
    .replace(/[−–]/g, "-")
    .replace(/^\{/, "")
    .replace(/\}$/, "")
    .replace(/\bx\s*=/g, "")
    .replace(/\b(or|and)\b/gi, ",")
    .replace(/;/g, ",");
  const parts = s.split(",").map((v) => v.trim());
  if (!parts.length || parts.length > 2 || parts.some((v) => !v))
    throw Error("Enter one or two roots separated by commas");
  return [
    ...new Set(
      parts.map((v) => {
        const p = polynomial(v);
        if (p.coefficients[1] !== "0" || p.coefficients[2] !== "0")
          throw Error("Roots must be constants");
        return p.coefficients[0];
      }),
    ),
  ].sort();
}
export function verify(item: DiagnosticItem, answer: string): Verification {
  try {
    if (!answer.trim()) throw Error("No answer");
    if (item.kind === "roots") {
      const actual = rootSet(answer),
        expected = rootSet(item.answer);
      return {
        status:
          JSON.stringify(actual) === JSON.stringify(expected)
            ? "correct"
            : "incorrect",
        normalized: actual.join(","),
        reason: "Exact unordered rational solution-set comparison.",
      };
    }
    if (item.kind === "choice") {
      const a = answer.trim().toUpperCase();
      if (!item.options?.some((o) => o.startsWith(a + " ")))
        throw Error("Choose a listed option");
      return {
        status: a === item.answer ? "correct" : "incorrect",
        normalized: a,
        reason: "Selected reasoning compared with the reviewed answer.",
      };
    }
    const actual = polynomial(answer),
      expected = polynomial(item.answer);
    if (
      item.kind === "number" &&
      (actual.coefficients[1] !== "0" || actual.coefficients[2] !== "0")
    )
      throw Error("A constant number is required");
    const equal =
      JSON.stringify(actual.coefficients) ===
      JSON.stringify(expected.coefficients);
    if (equal && item.kind === "factor" && !actual.factored)
      return {
        status: "manual_review",
        coefficients: actual.coefficients,
        reason:
          "Equivalent polynomial, but a product of linear factors was not demonstrated. Ask for factorized form.",
      };
    return {
      status: equal ? "correct" : "incorrect",
      coefficients: actual.coefficients,
      normalized: actual.coefficients.join(","),
      reason: "Exact rational coefficient comparison after expansion.",
    };
  } catch (e) {
    return {
      status: "manual_review",
      reason:
        (e as Error).message + ". This input was not graded as incorrect.",
    };
  }
}
