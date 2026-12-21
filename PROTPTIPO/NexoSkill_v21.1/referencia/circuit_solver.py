"""Motor de circuitos de NexoSkill: resuelve una lista de elementos con valores exactos.

Corre en services/math-evaluator (SymPy). Se usa al GENERAR una version de la pregunta, nunca al calificar:
la clave ya resuelta se guarda en question_version_secrets / la instancia del alumno.

Elemento: (tipo, nombre, nodo_mas, nodo_menos, valor[, control])
  R, L, C   valor en ohm, henrio, faradio
  V         fuente de voltaje: el signo + esta en nodo_mas
  I         fuente de corriente: la flecha va de nodo_mas a nodo_menos por dentro del elemento
  VV, VI    fuente de voltaje que depende de un voltaje (VV) o de una corriente (VI)
  IV, II    fuente de corriente que depende de un voltaje (IV) o de una corriente (II)
  K         interruptor: valor = (cerrado_antes, cerrado_despues)
control de VV/IV: (nodo_mas, nodo_menos) · control de VI/II: nombre de un elemento; su corriente va de mas a menos.
Nodo "0": referencia.
"""
import sympy as sp

s = sp.Symbol("s", positive=True)
t = sp.Symbol("t", nonnegative=True)
MAX_ELEMENTS = 40


class CircuitError(ValueError):
    """El circuito no tiene solucion unica o esta mal armado."""


def _num(x):
    return sp.nsimplify(str(x), rational=True) if isinstance(x, (int, float, str)) else sp.sympify(x)


def _solve(els, mode, x0=None):
    """mode: 'dc' (solo fuentes constantes, sin L ni C) o 'lap' (dominio s, con estado inicial x0)."""
    nodes = sorted({n for e in els for n in (e[2], e[3])} - {"0"})
    ix = {n: i for i, n in enumerate(nodes)}
    br = {e[1]: len(nodes) + i for i, e in enumerate(els)}
    n = len(nodes) + len(els)
    A, b = sp.zeros(n, n), sp.zeros(n, 1)
    k = 1 / s if mode == "lap" else sp.Integer(1)

    def volt(row, p, m, c):
        if p != "0":
            A[row, ix[p]] += c
        if m != "0":
            A[row, ix[m]] -= c

    for e in els:
        ty, name, p, m, val = e[:5]
        j = br[name]
        if p != "0":
            A[ix[p], j] += 1          # la corriente sale del nodo + y entra al elemento
        if m != "0":
            A[ix[m], j] -= 1
        if ty == "R":
            volt(j, p, m, 1); A[j, j] -= _num(val)
        elif ty == "V":
            volt(j, p, m, 1); b[j] = val if isinstance(val, sp.Expr) and val.has(s) else _num(val) * k
        elif ty == "I":
            A[j, j] = 1; b[j] = _num(val) * k
        elif ty == "VV":
            volt(j, p, m, 1); volt(j, e[5][0], e[5][1], -_num(val))
        elif ty == "IV":
            A[j, j] = 1; volt(j, e[5][0], e[5][1], -_num(val))
        elif ty == "VI":
            volt(j, p, m, 1); A[j, br[e[5]]] -= _num(val)
        elif ty == "II":
            A[j, j] += 1; A[j, br[e[5]]] -= _num(val)
        elif ty == "C":
            if mode == "dc":
                A[j, j] = 1
            else:
                volt(j, p, m, s * _num(val)); A[j, j] -= 1; b[j] = _num(val) * (x0 or {}).get(name, 0)
        elif ty == "L":
            volt(j, p, m, 1)
            if mode != "dc":
                A[j, j] -= s * _num(val); b[j] = -_num(val) * (x0 or {}).get(name, 0)
        elif ty == "K":
            if val[0 if mode == "antes" else 1]:
                volt(j, p, m, 1)
            else:
                A[j, j] = 1
        else:
            raise CircuitError(f"tipo desconocido: {ty}")
    try:
        x = A.LUsolve(b) if mode == "dc" else (A.to_DM().to_field().lu_solve(b.to_DM().to_field().unify(A.to_DM().to_field())[0]).to_Matrix())
    except Exception as ex:
        raise CircuitError("el circuito no tiene una solucion unica") from ex
    return lambda q: sp.cancel(sp.together(
        x[br[q[1]]] if q[0] == "i" else (x[ix[q[1]]] if q[1] != "0" else 0) - (x[ix[q[2]]] if q[2] != "0" else 0)))


def _check(els):
    if len(els) > MAX_ELEMENTS:
        raise CircuitError("demasiados elementos")
    if len({e[1] for e in els}) != len(els):
        raise CircuitError("nombres repetidos")
    for e in els:
        if e[0] in "RLC" and _num(e[4]) <= 0:
            raise CircuitError(f"{e[1]} debe ser mayor que cero")


def dc(els, *queries):
    """Valores en corriente continua. Consulta: ('v', nodo_mas, nodo_menos) o ('i', elemento)."""
    _check(els)
    f = _solve(els, "dc")
    return [f(q) for q in queries]


def thevenin(els, a, b):
    """(Vth, Rth) vistos desde a-b, con el metodo de la fuente de prueba: sirve con fuentes dependientes."""
    _check(els)
    v0 = _solve(els, "dc")(("v", a, b))
    v1 = _solve([*els, ("I", "_t", b, a, 1)], "dc")(("v", a, b))
    return v0, v1 - v0


def max_power(els, a, b):
    v, r = thevenin(els, a, b)
    if r <= 0:
        raise CircuitError("Rth no es positiva: no existe un maximo. Cambia los valores")
    return v**2 / (4 * r), r


def transient(els, queries, initial=None):
    """Expresiones exactas f(t) para t > 0.

    initial=None: calcula el estado en 0- suponiendo que el circuito partio descargado y estuvo mucho tiempo asi.
    Con eso reparte bien la carga entre condensadores en serie y la corriente entre bobinas en paralelo.
    """
    _check(els)
    if initial is None:
        before = [(*e[:4], (e[4][0],) * 2) if e[0] == "K" else e for e in els]
        f = _solve(before, "lap")
        initial = {e[1]: sp.limit(s * f(("v", e[2], e[3]) if e[0] == "C" else ("i", e[1])), s, 0)
                   for e in els if e[0] in "CL"}
        if any(not v.is_finite for v in initial.values()):
            raise CircuitError("el circuito no llega a un estado estable antes de t = 0")
    f = _solve(els, "lap", {k: _num(v) for k, v in initial.items()})
    return [sp.expand(_inverse(f(q))) for q in queries], initial


def _inverse(F):
    """Transformada inversa por fracciones parciales. Admite polos complejos y fuentes senoidales."""
    z = sp.Symbol("z")
    num, den = sp.fraction(sp.cancel(F))
    num, den = sp.Poly(num.subs(s, z), z), sp.Poly(den.subs(s, z), z)
    if num.degree() >= den.degree() and not num.is_zero:
        raise CircuitError("la respuesta tiene un impulso en t = 0")
    poles = sp.roots(den)
    if sum(poles.values()) != den.degree():
        raise CircuitError("polos sin forma exacta: usa valores que den un orden menor")
    out, G = 0, num.as_expr() / den.as_expr()
    for p, m in poles.items():
        a, w = sp.re(p), sp.im(p)
        if w.is_negative:
            continue                      # su conjugado ya lo cubre
        rest = den.LC() * sp.prod([(z - q) ** n for q, n in poles.items() if q != p])
        for k in range(1, m + 1):
            c = sp.diff(num.as_expr() / rest, z, m - k).subs(z, p) / sp.factorial(m - k)
            e = t ** (k - 1) / sp.factorial(k - 1) * sp.exp(a * t)
            if w == 0:
                out += sp.nsimplify(sp.simplify(c)) * e if c.is_rational else sp.simplify(c) * e
            else:
                cr, ci = sp.re(sp.expand_complex(c)), sp.im(sp.expand_complex(c))
                out += 2 * e * (sp.simplify(cr) * sp.cos(w * t) - sp.simplify(ci) * sp.sin(w * t))
    return out


if __name__ == "__main__":
    # Problemas de examen reales (práctica calificada y examen parcial). Los del parcial traen la solución del profesor.
    N = lambda x: float(sp.N(x))
    close = lambda a, b, tol=2e-4: abs(N(a) - b) <= tol * max(1, abs(b))
    # Parcial, unidad III n.° 3: dos interruptores, condensadores en serie y en paralelo
    p3 = [("I", "I1", "A", "0", 18), ("R", "Rx", "A", "0", 4), ("V", "V1", "m", "A", 9), ("R", "R2", "m", "n", 4),
          ("K", "S1", "n", "0", (0, 1)), ("R", "R3", "A", "k", 8), ("VI", "H", "k", "0", 5, "Rx"), ("R", "R4", "A", "y", 12),
          ("K", "S2", "y", "z", (1, 0)), ("V", "V2", "0", "z", 15), ("C", "C1", "g", "A", "1.5"), ("R", "R5", "c", "g", 8),
          ("R", "R6", "d", "c", 6), ("R", "Ri", "d", "c", 9), ("R", "R7", "d", "c", 4), ("R", "R8", "e", "d", 11),
          ("C", "Ca", "0", "e", "0.8"), ("C", "Cb", "0", "e", "0.2"), ("C", "Cc", "0", "e", "0.5")]
    (v, i), _ = transient(p3, [("v", "0", "e"), ("i", "Ri")])
    assert close(v.subs(t, 0), 21.6 + 10.2621) and close(v.subs(t, 1000), 21.6) and close(i.subs(t, 0), -0.18764)
    # Parcial n.° 5: escalón, segundo orden. Solución: 8e^(-5t/2) + 8/5 - 9e^(-5t)
    p5 = [("V", "Vi", "a", "0", 8), ("L", "L", "a", "b", 4), ("R", "Ra", "b", "0", 20), ("C", "C", "0", "o", "0.05"),
          ("R", "R1", "0", "o", 40), ("R", "R2", "o", "z", 10), ("VI", "H", "0", "z", 20, "Ra")]
    (v,), _ = transient(p5, [("v", "o", "z")], {"L": "3/20", "C": "12/5"})
    assert sp.simplify(v - (8 * sp.exp(-5 * t / 2) + sp.Rational(8, 5) - 9 * sp.exp(-5 * t))) == 0
    # Parcial n.° 1: fuente 10 cos 3t, polos complejos
    p1 = [("V", "Vg", "a", "0", 10 * s / (s**2 + 9)), ("R", "R1", "a", "b", 2), ("C", "C", "a", "b", "0.5"),
          ("L", "L", "b", "c", 1), ("R", "R2", "c", "0", 1)]
    (vc, il), _ = transient(p1, [("v", "a", "b"), ("i", "L")], {"L": 1, "C": 5})
    w = sp.sqrt(2) * t
    want = (-5 * sp.cos(3 * t) + 5 * sp.sin(3 * t) + 20 * sp.exp(-t) * sp.cos(w) - 2 * sp.sqrt(2) * sp.exp(-t) * sp.sin(w)) / 3
    assert all(close(vc.subs(t, q), N(want.subs(t, q))) for q in (0, 0.4, 1.7)) and close(il.subs(t, 0), 1)
    # Parcial n.° 2: voltímetro sobre un transistor. Vth = 7.7 V, Rth = 500 ohm
    p2 = [("V", "V1", "a", "0", 12), ("R", "R1", "a", "b", 30000), ("R", "R2", "b", "0", 70000), ("R", "Rb", "b", "c", 1000),
          ("V", "V2", "c", "e", "0.7"), ("II", "F", "k", "e", 43, "Rb"), ("R", "R3", "d", "k", 1200), ("V", "V3", "d", "0", 12)]
    assert [N(x) for x in thevenin(p2, "e", "0")] == [7.7, 500.0]
    # Práctica, problema 2: máxima potencia. Sin solución del profesor: calculado aquí y en el prototipo
    q2 = [("R", "R1", "L", "0", 5), ("R", "R3", "L", "X", 3), ("VI", "H", "X", "0", 3, "R5"), ("R", "R2", "X", "a", 2),
          ("R", "R4", "a", "Y", 4), ("V", "V1", "Y", "u", 50), ("R", "R6", "u", "0", 2), ("R", "R5", "Y", "D", 3),
          ("R", "R7", "D", "0", 6), ("IV", "G", "L", "D", 3, ("X", "a"))]
    pm, r = max_power(q2, "a", "0")
    assert r == sp.Rational(386, 129) and close(pm, 59.7587)
    for bad in ([("V", "A", "a", "0", 5), ("V", "B", "a", "0", 6)], [("R", "A", "a", "0", -1)],
                [("V", "A", "a", "0", 5), ("R", "A", "a", "0", 5)]):
        try:
            dc(bad, ("v", "a", "0"))
        except CircuitError:
            continue
        raise AssertionError("se aceptó un circuito imposible")
    print("OK: 5 problemas de examen y 3 circuitos imposibles rechazados")
