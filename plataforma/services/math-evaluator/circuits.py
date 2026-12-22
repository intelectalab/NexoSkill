"""Motor de circuitos de NexoSkill: resuelve una lista de elementos con valores exactos.
Mismo código que referencia/circuit_solver.py del kit; al final, lo que usa el servicio.

Se usa al GENERAR una version de la pregunta, nunca al calificar:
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

from evaluator import show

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


# ----- Lo que usa el servicio -----

def _horizon(expr) -> float:
    """Hasta qué segundo mirar una respuesta: seis veces su constante de tiempo más lenta."""
    rates = [sp.N(a.args[0].coeff(t)) for a in expr.atoms(sp.exp)]
    if any(r >= 0 for r in rates):
        raise CircuitError("la respuesta crece sin límite")
    waves = [abs(sp.N(a.args[0].coeff(t))) for a in expr.atoms(sp.cos, sp.sin)]
    if rates:
        return float(6 / min(abs(r) for r in rates))
    return float(4 * sp.pi / min(waves)) if waves else 1.0


def answers(elements: list[list], queries: list[dict]) -> list:
    """Un número por consulta, o {text, horizon} si la respuesta cambia con el tiempo."""
    els = [tuple(tuple(x) if isinstance(x, list) else x for x in e) for e in elements]
    _check(els)
    kinds = {q["kind"] for q in queries}
    steady = _solve(els, "dc") if kinds & {"v", "i", "p"} else None
    port = thevenin(els, *next((q["a"], q["b"]) for q in queries if "a" in q)) if kinds & {"vth", "rth", "pmax"} else None
    by_name = {e[1]: e for e in els}
    volts = lambda name: ("v", by_name[name][2], by_name[name][3])
    moving = [q for q in queries if q["kind"] in ("vt", "it")]
    curves = iter(transient(els, [volts(q["element"]) if q["kind"] == "vt" else ("i", q["element"]) for q in moving])[0] if moving else [])

    out = []
    for q in queries:
        kind = q["kind"]
        if kind in ("vt", "it"):
            curve = next(curves)
            out.append({"text": show(curve), "shown": show(curve, 4), "horizon": _horizon(curve)})
            continue
        if kind == "pmax" and port[1] <= 0:
            raise CircuitError("no existe una potencia máxima con esos valores")
        value = {
            "v": lambda: steady(volts(q["element"])), "i": lambda: steady(("i", q["element"])),
            "p": lambda: steady(volts(q["element"])) * steady(("i", q["element"])),
            "vth": lambda: port[0], "rth": lambda: port[1], "pmax": lambda: port[0] ** 2 / (4 * port[1]),
        }[kind]()
        if not value.is_finite:
            raise CircuitError("el circuito no tiene una solucion unica")
        out.append(float(value))
    return out
