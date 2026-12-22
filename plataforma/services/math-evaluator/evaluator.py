"""Evaluador de equivalencia de NexoSkill. Parte de referencia/math_evaluator.py del kit.

NO usa sympify(), parse_expr() ni eval(): esas funciones ejecutan código Python y el
texto viene del alumno. Este analizador construye objetos de SymPy a partir de una
gramática cerrada. Requiere: pip install sympy
"""
from __future__ import annotations

import random
import re

import sympy as sp
from sympy.printing.str import StrPrinter

MAX_LEN, MAX_DEPTH, MAX_EXP, MAX_DIGITS = 200, 30, 20, 15
MAX_BITS, MAX_TOTAL_EXP = 4096, 100    # de un número ya elevado, y de potencias encadenadas: (x^20)^20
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
            raise ExpressionError(f"No se admite «{text[pos]}»")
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
            raise ExpressionError(f"No se admite «{word}»")
        parts.append(hit)
        i += len(hit)
    return parts


def _check_size(base: sp.Expr, exp: sp.Expr) -> None:
    """El límite de un exponente no alcanza: ((9^20)^20)^20 lo cumple en cada paso y no cabe en la memoria."""
    size = float(abs(exp.evalf()))
    for n in base.atoms(sp.Rational):
        if max(abs(n.p).bit_length(), n.q.bit_length()) * size > MAX_BITS:
            raise ExpressionError("Ese número es demasiado grande")
    for power in base.atoms(sp.Pow):
        if power.exp.is_number and abs(float(sp.Abs(power.exp).evalf())) * size > MAX_TOTAL_EXP:
            raise ExpressionError("Exponente demasiado grande")


class _Parser:
    def __init__(self, toks: list[str], symbols: dict[str, sp.Symbol]):
        self.t, self.i, self.s, self.depth = toks, 0, symbols, 0

    def peek(self) -> str | None:
        return self.t[self.i] if self.i < len(self.t) else None

    def take(self, expected: str | None = None) -> str:
        tok = self.peek()
        if tok is None or (expected and tok != expected):
            raise ExpressionError("Expresión incompleta" if tok is None else f"Falta «{expected}»")
        self.i += 1
        return tok

    def parse(self) -> sp.Expr:
        e = self.sum()
        if self.peek() is not None:
            raise ExpressionError(f"Sobra «{self.peek()}»")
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
        if exp.is_number:
            _check_size(base, exp)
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
        raise ExpressionError(f"«{tok}» no va ahí")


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


# ----- Lo que usa el servicio -----

class _Printer(StrPrinter):
    """Escribe en la misma gramática que lee parse()."""

    def _print_Pow(self, expr, rational=False):
        return super()._print_Pow(expr, rational).replace("**", "^")

    def _print_log(self, expr):
        return f"ln({self._print(expr.args[0])})"

    def _print_Exp1(self, expr):
        return "e"

    def _print_Abs(self, expr):
        return f"abs({self._print(expr.args[0])})"


    def _print_Float(self, expr):
        return f"{float(expr):.12f}".rstrip("0").rstrip(".")


def show(expr: sp.Expr, digits: int | None = None) -> str:
    """Con digits, redondeada para leerla: 21.6 en vez de 108/5."""
    if digits is None:
        return _Printer().doprint(expr)
    short = lambda n: sp.Integer(round(n)) if abs(n - round(n)) < 1e-9 * max(1, abs(n)) else sp.Float(f"{float(n):.{digits}g}")
    near = expr.evalf(15)
    return _Printer().doprint(near.xreplace({n: short(n) for n in near.atoms(sp.Number) if not n.is_Integer}))


def _with_values(text: str, letters: list[str], values: dict[str, str]) -> sp.Expr:
    return parse(text, [*letters, *values]).subs({sp.Symbol(k, real=True): sp.Rational(v) for k, v in values.items()})


def prepare(expected: str, letters: list[str], values: list[dict[str, str]], domain: str = "real") -> list[str]:
    """La respuesta de cada variante, ya con sus números. Falla si alguna no se podría corregir después."""
    out = [show(_with_values(expected, letters, v)) for v in values]
    for text in dict.fromkeys(out):
        if not equivalent(text, text, letters, domain):
            raise ExpressionError("No se puede comprobar esa respuesta")
    return out


def _sides(text: str) -> tuple[str, str]:
    sides = text.split("=")
    if len(sides) != 2:
        raise ExpressionError("Cada línea lleva un solo signo «=»")
    return sides[0], sides[1]


def _solutions(equation: sp.Expr, letter: sp.Symbol) -> set[sp.Expr] | None:
    """Las soluciones reales. None si vale para cualquier número."""
    top, bottom = sp.fraction(sp.together(equation))
    top = sp.expand(top)
    if top == 0:
        return None
    if not top.has(letter):
        return set()
    if not top.is_polynomial(letter) or not bottom.is_polynomial(letter) or sp.degree(top, letter) > 4:
        raise ExpressionError("Esa ecuación no se puede revisar aquí")
    found = sp.roots(sp.Poly(top, letter))
    if sum(found.values()) != sp.degree(top, letter):
        raise ExpressionError("Las soluciones de esa ecuación no se pueden escribir de forma exacta")
    real = (sp.nsimplify(sp.simplify(r)) if r.is_rational else sp.simplify(r) for r in found if sp.im(sp.N(r, 30)).round(20) == 0)
    return {r for r in real if bottom.subs(letter, r) != 0}


def _same(a: set[sp.Expr] | None, b: set[sp.Expr]) -> bool:
    near = lambda x, y: abs(sp.N(x - y, 30)) < sp.Float("1e-15")
    return a is not None and all(any(near(x, y) for y in b) for x in a) and all(any(near(x, y) for x in a) for y in b)


def prepare_steps(equation: str, letter: str, values: list[dict[str, str]]) -> list[dict]:
    left, right = _sides(equation)
    out = []
    for v in values:
        a, b = (_with_values(side, [letter], v) for side in (left, right))
        found = _solutions(a - b, sp.Symbol(letter, real=True))
        if found is None:
            raise ExpressionError("Esa ecuación vale para cualquier número: no hay nada que despejar")
        if not found:
            raise ExpressionError("Esa ecuación no tiene solución")
        out.append({"equation": f"{show(a)} = {show(b)}", "solutions": [show(x) for x in sorted(found, key=lambda r: sp.N(r))]})
    return out


def check_steps(lines: list[str], letter: str, solutions: list[str]) -> dict:
    """La primera línea que cambia las soluciones, y si la última ya despeja la letra."""
    want = {parse(s, []) for s in solutions}
    x = sp.Symbol(letter, real=True)
    finished = False
    for n, line in enumerate(lines):
        try:
            text = line.replace("+-", "±")
            texts = [text.replace("±", "+"), text.replace("±", "-")] if "±" in text else [text]
            found: set[sp.Expr] | None = set()
            finished = True
            for part in (p for t in texts for p in re.split(r"\s+(?:o|ó|u|y|v)\s+|[;∨]", t) if p.strip()):
                left, right = (parse(side, [letter]) for side in _sides(part))
                some = _solutions(left - right, x)
                found = None if found is None or some is None else found | some
                finished = finished and (left == x and not right.has(x) or right == x and not left.has(x))
        except ExpressionError as e:
            raise ExpressionError(f"Línea {n + 1}: {e}") from e
        if not _same(found, want):
            return {"wrong": n, "finished": False}
    return {"wrong": None, "finished": finished}


def check_wave(given: str, expected: str, horizon: float) -> bool:
    """Dos funciones del tiempo, en 49 puntos. Se admite el redondeo: 1.2 % del mayor valor."""
    t = sp.Symbol("t", real=True)
    a, b = parse(given, ["t"]), parse(expected, ["t"])
    points = [sp.Float(horizon) * k / 48 for k in range(49)]
    want = [sp.N(b.subs(t, p)) for p in points]
    margin = max(abs(w) for w in want) * 0.012 + 1e-9
    for p, w in zip(points, want, strict=True):
        got = sp.N(a.subs(t, p))
        if not got.is_real or not got.is_finite or abs(got - w) > margin:
            return False
    return True
