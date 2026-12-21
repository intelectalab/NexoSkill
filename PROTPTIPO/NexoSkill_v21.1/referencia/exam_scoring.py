"""Puntaje de una evaluación. Referencia probada para GradingService (docs/09 §4).

Entrada por pregunta: fracción del calificador del tipo (0 a 1), puntos, y según el
comportamiento, fallos previos o certeza. Todo en Decimal: nunca float para notas.
"""
from decimal import Decimal as D, ROUND_HALF_UP

THIRD = D(1) / D(3)
CERTAINTY = {1: (THIRD, D(0)), 2: (2 * THIRD, -2 * THIRD), 3: (D(1), D(-2))}   # (acierta, falla)


def fraction(raw, *, behaviour="DEFERRED", answered=True, failures=0, certainty=None, penalty_pct=0):
    """raw: fracción del tipo. Devuelve la fracción final, que puede ser negativa."""
    raw = D(str(raw))
    if not 0 <= raw <= 1:
        raise ValueError("fracción fuera de rango")
    if not answered:
        return D(0)                                   # en blanco nunca descuenta
    if behaviour == "CERTAINTY":
        return CERTAINTY[certainty or 1][0 if raw == 1 else 1]
    if behaviour == "INTERACTIVE":                    # hasta 3 intentos; cada fallo resta un tercio
        return max(D(0), D(1) - failures * THIRD) if raw == 1 else raw
    if raw == 0 and penalty_pct:
        return -D(str(penalty_pct)) / 100
    return raw


def grade_20(items, decimals=2):
    """items: [(fracción, puntos)]. La suma puede ser negativa; la nota nunca baja de 0."""
    total = sum(D(str(p)) for _, p in items)
    if total <= 0:
        raise ValueError("la evaluación no tiene puntos")
    got = sum(D(str(f)) * D(str(p)) for f, p in items)
    return min(D(20), max(D(0), got / total * 20)).quantize(D(1).scaleb(-decimals), ROUND_HALF_UP)


def final_grade(attempts, policy):
    """attempts: notas en orden de intento, sin los anulados ni los que esperan revisión."""
    if not attempts:
        return None
    return {"BEST": max, "FIRST": lambda a: a[0], "LAST": lambda a: a[-1],
            "AVERAGE": lambda a: (sum(a) / len(a)).quantize(D("0.01"), ROUND_HALF_UP)}[policy](attempts)


if __name__ == "__main__":
    f = fraction
    assert f(1) == 1 and f("0.5") == D("0.5") and f(1, answered=False) == 0
    assert f(0, penalty_pct=25) == D("-0.25") and f(0, penalty_pct=25, answered=False) == 0
    assert f("0.5", penalty_pct=25) == D("0.5")                         # el parcial no se descuenta
    assert [round(f(1, behaviour="CERTAINTY", certainty=c), 2) for c in (1, 2, 3)] == [D("0.33"), D("0.67"), D(1)]
    assert [round(f(0, behaviour="CERTAINTY", certainty=c), 2) for c in (1, 2, 3)] == [D(0), D("-0.67"), D(-2)]
    assert [round(f(1, behaviour="INTERACTIVE", failures=n), 2) for n in (0, 1, 2)] == [D(1), D("0.67"), D("0.33")]
    assert grade_20([(1, 2), (1, 3), (0, 5)]) == D("10.00")
    assert grade_20([(D("-2"), 1), (1, 1)]) == D("0.00")                # no hay notas negativas
    assert grade_20([(1, 1), (1, 1), (0, 1)], 1) == D("13.3") and grade_20([(1, 1), (0, 1), (1, 1)], 0) == D("13")
    a = [D("12.00"), D("15.00"), D("9.00")]
    assert [final_grade(a, p) for p in ("BEST", "FIRST", "LAST", "AVERAGE")] == [D(15), D(12), D(9), D("12.00")]
    assert final_grade([], "BEST") is None
    print("OK: comportamientos, nota y política de intentos")
