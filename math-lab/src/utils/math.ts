import { derivative, parse } from 'mathjs';

type NumericScope = Record<string, number>;
type NumericEvaluator = (scope: NumericScope) => number | null;

// Parse and compile exactly once for the lifetime of a sampled computation.
// Callers provide a fresh scope per sample so expression assignments never leak.
export function createNumericEvaluator(expr: string): NumericEvaluator {
  try {
    const compiled = parse(expr).compile();
    return (scope) => {
      try {
        const result = compiled.evaluate(scope);
        return typeof result === 'number' && Number.isFinite(result) ? result : null;
      } catch {
        return null;
      }
    };
  } catch {
    return () => null;
  }
}

export function safeEval(expr: string, scope: NumericScope): number | null {
  return createNumericEvaluator(expr)(scope);
}

export function plotFunction(
  expr: string,
  xMin: number,
  xMax: number,
  samples = 500
): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  const dx = (xMax - xMin) / samples;
  const evaluate = createNumericEvaluator(expr);
  for (let i = 0; i <= samples; i++) {
    const x = xMin + i * dx;
    const y = evaluate({ x });
    if (y !== null) points.push({ x, y });
    else points.push({ x, y: NaN });
  }
  return points;
}

export function computeDerivative(expr: string, order: 1 | 2 | 3 = 1): string | null {
  try {
    let node = parse(expr);
    for (let i = 0; i < order; i++) {
      node = derivative(node, 'x');
    }
    return node.toString();
  } catch {
    return null;
  }
}

export function findRoots(expr: string, xMin: number, xMax: number): number[] {
  const roots: number[] = [];
  const samples = 1000;
  const dx = (xMax - xMin) / samples;
  const evaluate = createNumericEvaluator(expr);
  let prevY = evaluate({ x: xMin });
  for (let i = 1; i <= samples; i++) {
    const x = xMin + i * dx;
    const y = evaluate({ x });
    if (prevY !== null && y !== null && prevY * y < 0) {
      const root = x - dx * y / (y - prevY);
      roots.push(root);
    }
    prevY = y;
  }
  return roots;
}

export function findExtrema(expr: string, xMin: number, xMax: number): { x: number; y: number; type: 'max' | 'min' }[] {
  const result: { x: number; y: number; type: 'max' | 'min' }[] = [];
  const dExpr = computeDerivative(expr, 1);
  if (!dExpr) return result;
  const roots = findRoots(dExpr, xMin, xMax);
  const d2Expr = computeDerivative(expr, 2);
  const evaluate = createNumericEvaluator(expr);
  const evaluateD2 = d2Expr ? createNumericEvaluator(d2Expr) : null;
  for (const x of roots) {
    const y = evaluate({ x });
    if (y === null) continue;
    if (evaluateD2) {
      const d2 = evaluateD2({ x });
      if (d2 !== null && d2 > 0) result.push({ x, y, type: 'min' });
      else if (d2 !== null && d2 < 0) result.push({ x, y, type: 'max' });
    }
  }
  return result;
}

export function numericalIntegral(expr: string, a: number, b: number, n: number): number {
  const dx = (b - a) / n;
  let sum = 0;
  const evaluate = createNumericEvaluator(expr);
  for (let i = 0; i < n; i++) {
    const xMid = a + (i + 0.5) * dx;
    const y = evaluate({ x: xMid });
    if (y !== null) sum += y * dx;
  }
  return sum;
}
