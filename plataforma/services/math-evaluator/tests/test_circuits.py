"""Los problemas de examen de referencia/circuit_solver.py del kit, y lo que agrega el servicio."""
import pytest
import sympy as sp

from circuits import CircuitError, answers, dc, max_power, t, thevenin, transient
from circuits import s


def close(a, b, tol=2e-4):
    return abs(float(sp.N(a)) - b) <= tol * max(1, abs(b))


def test_problemas_de_examen():
    # Problemas de examen reales (práctica calificada y examen parcial). Los del parcial traen la solución del profesor.
    N = lambda x: float(sp.N(x))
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


@pytest.mark.parametrize("bad", [
    [("V", "A", "a", "0", 5), ("V", "B", "a", "0", 6)],
    [("R", "A", "a", "0", -1)],
    [("V", "A", "a", "0", 5), ("R", "A", "a", "0", 5)],
])
def test_rechaza_circuitos_imposibles(bad):
    with pytest.raises(CircuitError):
        dc(bad, ("v", "a", "0"))


DIVIDER = [["V", "V1", "a", "0", "12"], ["R", "R1", "a", "b", "2"], ["R", "R2", "b", "0", "4"]]


def test_responde_cada_consulta():
    port = {"a": "b", "b": "0"}
    asked = [{"kind": "v", "element": "R2"}, {"kind": "i", "element": "R1"}, {"kind": "p", "element": "R2"},
             {"kind": "vth", **port}, {"kind": "rth", **port}, {"kind": "pmax", **port}]
    assert answers(DIVIDER, asked) == pytest.approx([8, 2, 16, 8, 4 / 3, 12])


def test_una_carga_con_interruptor_cambia_con_el_tiempo():
    charging = [["V", "V1", "a", "0", "10"], ["K", "S1", "a", "b", [0, 1]], ["R", "R1", "b", "c", "2"], ["C", "C1", "c", "0", "0.5"]]
    (v, i) = answers(charging, [{"kind": "vt", "element": "C1"}, {"kind": "it", "element": "C1"}])
    assert (v, i) == ({"text": "10 - 10*exp(-t)", "shown": "10 - 10*exp(-t)", "horizon": 6.0}, {"text": "5*exp(-t)", "shown": "5*exp(-t)", "horizon": 6.0})
    # Al final el condensador queda cargado y ya no pasa corriente
    assert answers(charging, [{"kind": "v", "element": "C1"}, {"kind": "i", "element": "R1"}]) == [10, 0]


def test_la_respuesta_se_muestra_redondeada():
    slow = [["V", "V1", "a", "0", "10"], ["K", "S1", "a", "b", [0, 1]], ["R", "R1", "b", "c", "3"], ["C", "C1", "c", "0", "1"]]
    assert answers(slow, [{"kind": "it", "element": "C1"}])[0]["shown"] == "3.333*exp(-0.3333*t)"
