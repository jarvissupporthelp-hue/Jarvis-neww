import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { evaluate } from 'mathjs';
import {
  createNumericEvaluator, safeEval, plotFunction, numericalIntegral,
  findRoots, findExtrema, computeDerivative,
} from '../src/utils/math.ts';
import { worldToCanvas, canvasToWorld } from '../src/utils/canvas.ts';

// Reference the previous algorithm's one-shot evaluation to guard against
// changes in its numeric and error-handling semantics when compiling once.
function referenceEval(expr, scope) {
  try {
    const result = evaluate(expr, scope);
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}
function referencePlot(expr, min, max, samples) {
  const dx = (max - min) / samples;
  return Array.from({ length: samples + 1 }, (_, i) => {
    const x = min + i * dx;
    return { x, y: referenceEval(expr, { x }) ?? NaN };
  });
}
function referenceIntegral(expr, a, b, n) {
  const dx = (b - a) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const y = referenceEval(expr, { x: a + (i + 0.5) * dx });
    if (y !== null) sum += y * dx;
  }
  return sum;
}
function referenceRoots(expr, min, max) {
  const dx = (max - min) / 1000;
  let prevY = referenceEval(expr, { x: min });
  const result = [];
  for (let i = 1; i <= 1000; i++) {
    const x = min + i * dx;
    const y = referenceEval(expr, { x });
    if (prevY !== null && y !== null && prevY * y < 0) result.push(x - dx * y / (y - prevY));
    prevY = y;
  }
  return result;
}

test('sampled curves preserve numeric values and NaN discontinuity markers', () => {
  for (const expr of ['x^2 - 2*x + 1', 'sin(x)*exp(-x^2)', '1/x', 'sqrt(x)', 'x > 0 ? x : -x', 'sin(', 'missing(x)', '[x,1]', 'x > 0']) {
    assert.deepEqual(plotFunction(expr, -2, 2, 20), referencePlot(expr, -2, 2, 20), expr);
  }
  assert.ok(Number.isNaN(plotFunction('1/x', -1, 1, 2)[1].y));
});
test('root search keeps its sample and interpolation semantics', () => {
  for (const expr of ['x^2 - 2', 'sin(x)', '1/x', 'sqrt(x)-1', 'sin(']) {
    assert.deepEqual(findRoots(expr, -2, 2), referenceRoots(expr, -2, 2), expr);
  }
});
test('midpoint integration preserves reverse ranges and invalid-sample behavior', () => {
  for (const expr of ['x^2', 'sin(x)', '1/x', 'sqrt(x)', 'sin(', '[x]']) {
    for (const [a,b,n] of [[-1,1,3], [1,-1,12], [0,3,45], [0,1,0]]) {
      assert.equal(numericalIntegral(expr,a,b,n), referenceIntegral(expr,a,b,n), expr);
    }
  }
  assert.ok(Math.abs(numericalIntegral('x^2',0,3,1000) - 9) < 0.000003);
});
test('compiled evaluator uses the supplied scope and returns only finite numbers', () => {
  const compiled = createNumericEvaluator('y = x + 1');
  const first = { x: 2 };
  const second = { x: 5 };
  assert.equal(compiled(first), 3);
  assert.equal(compiled(second), 6);
  assert.equal(first.y, 3);
  assert.equal(second.y, 6);
  for (const expr of ['sqrt(-1)', '1/0', '0/0', '[x]', 'x > 0', 'sin(']) {
    assert.equal(safeEval(expr,{ x:1 }), null, expr);
  }
});
test('derivatives and extrema still support symbolic and numerical calculations', () => {
  assert.equal(safeEval(computeDerivative('x^3', 2), { x:2 }),12);
  assert.equal(computeDerivative('sin('),null);
  const extrema = findExtrema('(x - 0.37)^2', -1, 1.002);
  assert.equal(extrema.length,1);
  assert.equal(extrema[0].type,'min');
  assert.ok(Math.abs(extrema[0].x - 0.37) < 0.000001);
  assert.deepEqual(findExtrema('sin(', -2, 2),[]);
});
test('canvas coordinates round-trip', () => {
  const bounds = [-4,12,-7,3,800,500];
  const point = worldToCanvas(2.3,-4.1,...bounds);
  const inverse = canvasToWorld(point.cx,point.cy,...bounds);
  assert.ok(Math.abs(inverse.wx - 2.3) < 1e-10);
  assert.ok(Math.abs(inverse.wy + 4.1) < 1e-10);
});

test('geometric modules avoid symbolic evaluation imports', () => {
  for (const moduleName of ['VectorsModule', 'ComplexModule', 'MatricesModule']) {
    const source = readFileSync(new URL(`../src/modules/${moduleName}.tsx`, import.meta.url), 'utf8');
    assert.match(source, /from ['"]\.\.\/utils\/canvas['"]/);
    assert.doesNotMatch(source, /from ['"](?:\.\.\/utils\/math|mathjs)['"]/);
  }
  const canvas = readFileSync(new URL('../src/utils/canvas.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(canvas, /(?:from|import) ['"]mathjs['"]/);
});
