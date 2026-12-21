"""Evaluador de equivalencia de NexoSkill. Punto de partida para services/math-evaluator.

NO usa sympify(), parse_expr() ni eval(): esas funciones ejecutan código Python y el
texto viene del alumno. Este analizador construye objetos de SymPy a partir de una
gramática cerrada. Requiere: pip install sympy
"""
from __future__ import annotations

import random
import re

import sympy as sp

MAX_LEN, MAX_DEPTH, MAX_EXP, MAX_DIGITS = 200, 30, 20, 15
FUNCS = {
    "sin": sp.sin, "sen": sp.sin, "cos": sp.cos, "tan": sp.tan, "asin": sp.asin, "acos": sp.acos,
    "atan": sp.atan, "ln": sp.log, "log": lambda x: sp.log(x, 10), "exp": sp.exp, "sqrt": sp.sqrt, "abs": sp.Abs,
}
CONSTS = {"pi": sp.pi, "e": sp.E}
TOKEN = re.compile(r"\s*(?:(\d+(?:[.,]\d+)?)|([A-Za-z]+(?:\d+)?)|([-+*/^()]))")
UNICODE = {"²": "^2", "³": "^3", "·": "*", "×": "*", "÷": "/", "−": "-", "π": "pi", "√": "sqrt"}


class ExpressionError(ValueError):
    """Entrada mal escrita o no permitida. La API responde 422 y no consume el intento."""


def _tokens(text: str, variables: set[str]) -> list[str]:
    for a, b in UNICODE.items():
        text = text.replace(a, b)
    text = text.replace("**", "^").strip()
    if not text or len(text) > MAX_LEN:
        raise ExpressionError("Expresión vacía o demasiado larga")
    out: list[str] = []
    pos = 0
    while pos < len(text):
        m = TOKEN.match(text, pos)
        if not m:
            raise ExpressionError(f"Símbolo no permitido: {text[pos]!r}")
        pos = m.end()
        num, word, op = m.groups()
        if num:
            if len(num) > MAX_DIGITS:
                raise ExpressionError("Número demasiado largo")
            out.append(num.replace(",", "."))
        elif op:
            out.append(op)
        else:
            # a0, R1: nombre con número solo si está en la lista. «x2» sigue siendo x por 2.
            name = next((v for v in sorted(variables, key=len, reverse=True) if v[-1].isdigit() and word.endswith(v)), "")
            rest = word[: len(word) - len(name)] if name else word
            letters = rest.rstrip("0123456789")
            out.extend(_split_word(letters, variables) if letters else [])
            out.extend([rest[len(letters):]] if rest[len(letters):] else [])
            out.extend([name] if name else [])
    return out


def _split_word(word: str, variables: set[str]) -> list[str]:
    """'xsin' → x, sin. Solo nombres de la lista; lo demás se rechaza."""
    known = sorted(set(FUNCS) | set(CONSTS) | variables, key=len, reverse=True)
    parts, i = [], 0
    while i < len(word):
        hit = next((k for k in known if word.startswith(k, i)), None)
        if hit is None:
            raise ExpressionError(f"Nombre no permitido: {word!r}")
        parts.append(hit)
        i += len(hit)
    return parts


class _Parser:
    def __init__(self, toks: list[str], symbols: dict[str, sp.Symbol]):
        self.t, self.i, self.s, self.depth = toks, 0, symbols, 0

    def peek(self) -> str | None:
        return self.t[self.i] if self.i < len(self.t) else None

    def take(self, expected: str | None = None) -> str:
        tok = self.peek()
        if tok is None or (expected and tok != expected):
            raise ExpressionError("Expresión incompleta" if tok is None else f"Se esperaba {expected!r}")
        self.i += 1
        return tok

    def parse(self) -> sp.Expr:
        e = self.sum()
        if self.peek() is not None:
            raise ExpressionError(f"Sobra {self.peek()!r}")
        return e

    def sum(self) -> sp.Expr:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ExpressionError("Demasiados niveles")
        e = self.term()
        while self.peek() in ("+", "-"):
            e = e + self.term() if self.take() == "+" else e - self.term()
        self.depth -= 1
        return e

    def term(self) -> sp.Expr:
        e = self.unary()
        while True:
            p = self.peek()
            if p == "*":
                self.take()
                e = e * self.unary()
            elif p == "/":
                self.take()
                d = self.unary()
                if d.is_zero:
                    raise ExpressionError("División entre cero")
                e = e / d
            elif p is not None and p not in "+-^)":   # multiplicación implícita: 2x, 3(x+1)
                e = e * self.power()
            else:
                return e

    def unary(self) -> sp.Expr:
        sign = 1
        while self.peek() in ("+", "-"):
            sign = -sign if self.take() == "-" else sign
        return sign * self.power()

    def power(self) -> sp.Expr:
        base = self.atom()
        if self.peek() != "^":
            return base
        self.take()
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ExpressionError("Demasiados niveles")
        exp = self.unary()                            # asociatividad derecha: 2^3^2
        self.depth -= 1
        if exp.is_number and abs(exp.evalf()) > MAX_EXP:
            raise ExpressionError("Exponente demasiado grande")
        if base.is_zero and exp.is_number and exp.is_negative:
            raise ExpressionError("División entre cero")
        return base ** exp

    def atom(self) -> sp.Expr:
        tok = self.take()
        if tok == "(":
            e = self.sum()
            self.take(")")
            return e
        if tok[0].isdigit():
            return sp.Rational(tok)
        if tok in self.s:
            return self.s[tok]
        if tok in FUNCS:
            self.take("(")
            e = self.sum()
            self.take(")")
            return FUNCS[tok](e)
        if tok in CONSTS:
            return CONSTS[tok]
        raise ExpressionError(f"Símbolo inesperado: {tok!r}")


def parse(text: str, variables: list[str]) -> sp.Expr:
    names = {v for v in variables if re.fullmatch(r"[A-Za-z]\d{0,2}", v)}
    expr = _Parser(_tokens(text, names), {v: sp.Symbol(v, real=True) for v in names}).parse()
    if expr.has(sp.zoo, sp.oo, sp.nan):
        raise ExpressionError("Expresión no definida")
    return expr


def equivalent(given: str, expected: str, variables: list[str], domain: str = "real", plus_constant: bool = False) -> bool:
    # La constante de integración se escribe 'C' y solo se admite si la pregunta lo permite.
    allowed = variables + (["C"] if plus_constant and "C" not in variables else [])
    diff = parse(given, allowed) - parse(expected, variables)
    if plus_constant:
        c = sp.Symbol("C", real=True)
        slope = sp.simplify(sp.diff(diff, c))
        if not slope.is_number or slope.is_zero:      # rechaza C*x y la falta de C
            return False
        # Lo que no es constante debe coincidir: se comparan diferencias respecto de un punto base
        diff = diff.subs(c, 0)
    if diff.is_polynomial() and not plus_constant:
        return sp.expand(diff) == 0                   # decisión exacta

    syms = sorted((sp.Symbol(v, real=True) for v in variables), key=str)
    rng = random.Random(20270101)
    lo = sp.Rational(1, 10) if domain == "positive" else -5
    reference, checked = None, 0
    for _ in range(60):
        point = {s: sp.Rational(rng.randint(int(lo * 1000), 5000), 1000) for s in syms}
        try:
            value = sp.N(diff.subs(point), 30)
        except (ZeroDivisionError, ValueError, TypeError):
            continue
        if not value.is_number or value.has(sp.nan, sp.zoo, sp.oo):
            continue                                  # punto fuera del dominio
        if plus_constant:
            reference = value if reference is None else reference
            value = value - reference
        if abs(value) > sp.Float("1e-15"):
            return False
        checked += 1
        if checked == 12 or not syms:
            return True
    raise ExpressionError("No se pudo comprobar: revisa el dominio de la expresión")


if __name__ == "__main__":
    import time

    ok = [("(x+1)^2", "x^2+2x+1", {}), ("-5+10x+9x²", "9x^2+10x-5", {}), ("x(9x+10)-5", "9*x^2+10*x-5", {}),
          ("sen(x)^2+cos(x)^2", "1", {}), ("ln(x^2)", "2ln(x)", {"domain": "positive"}), ("1/2 x", "x/2", {}),
          ("0,5x", "x/2", {}), ("x^3/3 + C", "x^3/3", {"plus_constant": True}), ("e^(2x)", "exp(x)^2", {}),
          ("2^3^2", "512", {}), ("-x^2", "0-x*x", {})]
    bad = [("x^2+1", "x^2+2x+1", {}), ("x^3/3", "x^3/3", {"plus_constant": True}), ("sqrt(x^2)", "x", {}),
           ("x^2 + C", "x^3/3", {"plus_constant": True}),
           ("x^3/3 + C x", "x^3/3", {"plus_constant": True}), ("ln(x^2)", "2ln(x)", {})]
    assert equivalent("2a0x+R1/2", "0.5*R1+x*a0*2", ["x", "a0", "R1"]) and equivalent("x2", "2*x", ["x"])
    reject = ["__import__('os').system('id')", "x.__class__", "9^9^9", "9^99", "x;x", "lambda x", "(" * 60 + "x" + ")" * 60,
              "1/0", "2+", "factorial(99999)", "x" * 500, "0^(0-1)"]
    for group, want in ((ok, True), (bad, False)):
        for g, e, kw in group:
            assert equivalent(g, e, ["x"], **kw) is want, (g, e)
    times = []
    for _ in range(20):                               # medición sin caché de SymPy
        for g, e, kw in ok + bad:
            sp.core.cache.clear_cache()
            t = time.perf_counter()
            equivalent(g, e, ["x"], **kw)
            times.append(time.perf_counter() - t)
    p95 = sorted(times)[int(len(times) * 0.95)]
    for text in reject:
        try:
            parse(text, ["x"])
        except ExpressionError:
            continue
        raise AssertionError(f"Se aceptó: {text}")
    print(f"OK: {len(ok)} equivalentes, {len(bad)} distintas, {len(reject)} rechazadas. p95: {p95*1000:.0f} ms")
