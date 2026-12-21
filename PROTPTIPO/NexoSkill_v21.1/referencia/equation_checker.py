"""Corrige «halla una función que cumpla esta ecuación»: la reemplaza y comprueba.

Sirve para ecuaciones ordinarias y en derivadas parciales. No compara con «la» solución: acepta cualquier
forma correcta. La respuesta del alumno se lee SOLO con math_evaluator.parse (gramática cerrada).
"""
from __future__ import annotations

import random
import re

import sympy as sp

from math_evaluator import ExpressionError, parse


def _points(names: list[str], n: int, seed: int) -> list[dict]:
    rng = random.Random(seed)
    return [{sp.Symbol(k): sp.Rational(rng.randint(21, 171), 100) for k in names} for _ in range(n)]


def _zero(expr, points, scale) -> bool:
    used = 0
    for p in points:
        v, k = sp.N(expr.subs(p), 20), sum((abs(sp.N(x.subs(p), 20)) for x in scale), sp.Integer(1))
        if not v.is_finite:
            continue
        used += 1
        if abs(v) > 1e-9 * k:
            return False
    if used < 4:
        raise ExpressionError("No se pudo evaluar la función")
    return True


def check(answer: str, *, fn: str, independent: list[str], equation: str, conditions: list[str] = (), constants: list[str] = (),
          seed: int = 7) -> dict:
    """equation: "y'' - x*y' = 0" o "ux = 4*uy". conditions: "y(0) = a0", "y'(0) = 1", "u(0,y) = 8*e^(-3*y)".

    Devuelve {fraction, code, detail}. fraction: 1, 0.5 (cumple la ecuación pero no una condición) o 0.
    """
    names = [*independent, *constants]
    sym = {k: sp.Symbol(k) for k in names}

    def read(text, extra=()):
        e = parse(text, [*names, *extra])
        return e.subs({x: sp.Symbol(x.name) for x in e.free_symbols})

    h = read(answer.split("=")[-1])
    prime = lambda text: re.sub(rf"\b{fn}('+)", lambda m: fn + independent[0] * len(m[1]), text)
    d = lambda name: sp.diff(h, *[sym[c] for c in name[len(fn):]]) if len(name) > len(fn) else h
    eq = prime(equation)
    used = sorted(set(re.findall(rf"\b{fn}[{''.join(independent)}]*\b", eq)), key=len, reverse=True)
    left, right = eq.split("=")
    # nombres internos de una letra para que no choquen con los productos implícitos
    alias = {n: "QWZGHJMB"[i] for i, n in enumerate(used)}
    swap = lambda text: re.sub("|".join(rf"\b{n}\b" for n in used), lambda m: alias[m[0]], text)
    real = {sp.Symbol(alias[n]): d(n) for n in used}
    residual = (read(swap(left), alias.values()) - read(swap(right), alias.values())).subs(real)
    if not _zero(residual, _points(names, 10, seed), real.values()):
        return {"fraction": 0, "code": "EQUATION", "detail": equation}
    for c in conditions:
        m = re.fullmatch(rf"\s*{fn}('*)\(([^=]*)\)\s*=\s*(.+)", c)
        if not m:
            raise ExpressionError(f"Condición mal escrita: {c}")
        at = {sym[k]: read(a) for k, a in zip(independent, m[2].split(","), strict=True) if a.strip() != k}
        got = d(fn + independent[0] * len(m[1])).subs(at)
        if not _zero(got - read(m[3]), _points(names, 6, seed + 1), [got]):
            return {"fraction": 0.5, "code": "CONDITION", "detail": c}
    missing = [k for k in constants if sym[k] not in h.free_symbols]
    if not conditions and missing:
        return {"fraction": 0.5, "code": "CONSTANT", "detail": missing[0]}
    return {"fraction": 1, "code": "OK", "detail": ""}


if __name__ == "__main__":
    pde = dict(fn="u", independent=["x", "y"], equation="ux = 4*uy", conditions=["u(0,y) = 8*e^(-3*y)+4*e^(-5*y)"])
    ode = dict(fn="y", independent=["x"], equation="y' - 3*y = 0", conditions=["y(0) = a0"], constants=["a0"])
    gen = dict(fn="y", independent=["x"], equation="x*y' - 3*y = 3", constants=["c"])
    zz = dict(fn="z", independent=["x", "y"], equation="zxy = x^2*y", conditions=["z(x,0) = x^2", "z(1,y) = cos(y)"])
    wave = dict(fn="u", independent=["x", "t"], equation="utt = 9*uxx",
                conditions=["u(0,t) = 0", "u(pi,t) = 0", "u(x,0) = 2*sin(x)", "u(x,t) = 2*sin(x)*cos(3*t)"])
    cases = [(pde, "8e^(-12x-3y)+4e^(-20x-5y)", 1), (pde, "8e^(-3(4x+y))+4e^(-5(y+4x))", 1), (pde, "12e^(-12x-3y)", .5), (pde, "x+y", 0),
             (ode, "a0*e^(3x)", 1), (ode, "2a0*e^(3x)", .5), (ode, "a0*e^(2x)", 0), (gen, "c*x^3-1", 1), (gen, "-1", .5), (gen, "x^3", 0),
             (zz, "x^3*y^2/6+x^2+cos(y)-1-y^2/6", 1), (zz, "x^3*y^2/6+x^2", .5), (wave, "2*sin(x)*cos(3t)", 1)]
    for spec, text, want in cases:
        assert check(text, **spec)["fraction"] == want, (text, check(text, **spec))
    print(f"OK: {len(cases)} respuestas a ecuaciones diferenciales")
