// Small numeric grammar with bounded input, AST size and depth. Compiles to closures.
const functions = {
  sin: [Math.sin, 1],
  cos: [Math.cos, 1],
  tan: [Math.tan, 1],
  asin: [Math.asin, 1],
  acos: [Math.acos, 1],
  atan: [Math.atan, 1],
  atan2: [Math.atan2, 2],
  abs: [Math.abs, 1],
  sqrt: [Math.sqrt, 1],
  exp: [Math.exp, 1],
  log: [Math.log, 1],
  floor: [Math.floor, 1],
  ceil: [Math.ceil, 1],
  min: [Math.min, 2],
  max: [Math.max, 2],
  pow: [Math.pow, 2],
  hypot: [Math.hypot, 2],
};
const binary = {
  "+": [2, (a, b) => a + b],
  "-": [2, (a, b) => a - b],
  "*": [3, (a, b) => a * b],
  "/": [3, (a, b) => a / b],
  "%": [3, (a, b) => a % b],
  "^": [5, Math.pow],
  ">": [1, (a, b) => +(a > b)],
  "<": [1, (a, b) => +(a < b)],
  ">=": [1, (a, b) => +(a >= b)],
  "<=": [1, (a, b) => +(a <= b)],
};
export const VARIABLES = [
  "x",
  "y",
  "t",
  "theta",
  "r",
  "a",
  "b",
  "c",
  "k",
  "m",
  "A",
  "B",
  "delta",
  "phase",
  "seed",
];
const constants = { pi: Math.PI, tau: 2 * Math.PI, e: Math.E };
export function compileExpression(input, names = VARIABLES) {
  if (typeof input !== "string" || !input.trim() || input.length > 256)
    throw Error("Enter an expression of 1–256 characters.");
  const s = input
    .trim()
    .replaceAll("θ", "theta")
    .replaceAll("π", "pi")
    .replaceAll("δ", "delta")
    .replaceAll("−", "-")
    .replaceAll("×", "*")
    .replaceAll("²", "^2");
  const lexer =
    /\s+|(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?|[a-zA-Z][a-zA-Z0-9_]*|[<>]=?|[+*/^%(),-]/gy;
  const tokens = [];
  while (lexer.lastIndex < s.length) {
    const token = lexer.exec(s);
    if (!token) throw Error("Unsupported expression character.");
    if (token[0].trim()) tokens.push(token[0]);
    if (tokens.length > 96)
      throw Error("Expression exceeds the 96-token limit.");
  }
  const allowed = new Set(names);
  let i = 0;
  function parse(min, depth) {
    if (depth > 20) throw Error("Expression nesting exceeds 20 levels.");
    const item = tokens[i++];
    let fn;
    if (item === "-" || item === "+") {
      const child = parse(4, depth + 1);
      fn = item === "-" ? (ctx) => -child(ctx) : child;
    } else if (item === "(") {
      fn = parse(0, depth + 1);
      if (tokens[i++] !== ")") throw Error("A closing parenthesis is missing.");
    } else if (item && /^[.\d]/.test(item)) {
      const n = Number(item);
      if (!Number.isFinite(n)) throw Error("Numeric literal must be finite.");
      fn = () => n;
    } else if (Object.hasOwn(functions, item)) {
      const [method, arity] = functions[item];
      if (tokens[i++] !== "(")
        throw Error("Function arguments need parentheses.");
      const first = parse(0, depth + 1);
      if (arity === 2) {
        if (tokens[i++] !== ",")
          throw Error("This function needs two arguments.");
        const second = parse(0, depth + 1);
        fn = (ctx) => method(first(ctx), second(ctx));
      } else fn = (ctx) => method(first(ctx));
      if (tokens[i++] !== ")") throw Error("Invalid function arguments.");
    } else if (Object.hasOwn(constants, item)) fn = () => constants[item];
    else if (allowed.has(item)) fn = (ctx) => ctx[item];
    else throw Error("Unknown variable or incomplete expression.");
    while (Object.hasOwn(binary, tokens[i]) && binary[tokens[i]][0] >= min) {
      const op = tokens[i++];
      const [precedence, method] = binary[op];
      const left = fn;
      const right = parse(precedence + (op === "^" ? 0 : 1), depth + 1);
      fn = (ctx) => method(left(ctx), right(ctx));
    }
    return fn;
  }
  const fn = parse(0, 0);
  if (i !== tokens.length)
    throw Error("Unexpected token. Use * for multiplication.");
  return (ctx) => {
    const value = fn(ctx);
    return Number.isFinite(value) ? value : NaN;
  };
}
