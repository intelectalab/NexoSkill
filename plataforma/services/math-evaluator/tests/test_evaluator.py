import pytest
from fastapi.testclient import TestClient

import main
from evaluator import ExpressionError, equivalent, parse

SAME = [
    ("(x+1)^2", "x^2+2x+1", {}), ("-5+10x+9x²", "9x^2+10x-5", {}), ("x(9x+10)-5", "9*x^2+10*x-5", {}),
    ("sen(x)^2+cos(x)^2", "1", {}), ("ln(x^2)", "2ln(x)", {"domain": "positive"}), ("1/2 x", "x/2", {}),
    ("0,5x", "x/2", {}), ("x^3/3 + C", "x^3/3", {"plus_constant": True}), ("e^(2x)", "exp(x)^2", {}),
    ("2^3^2", "512", {}), ("-x^2", "0-x*x", {}),
]
DIFFERENT = [
    ("x^2+1", "x^2+2x+1", {}), ("x^3/3", "x^3/3", {"plus_constant": True}), ("sqrt(x^2)", "x", {}),
    ("x^2 + C", "x^3/3", {"plus_constant": True}), ("x^3/3 + C x", "x^3/3", {"plus_constant": True}),
    ("ln(x^2)", "2ln(x)", {}),
]
FORBIDDEN = [
    "__import__('os').system('id')", "x.__class__", "9^9^9", "9^99", "x;x", "lambda x",
    "(" * 60 + "x" + ")" * 60, "1/0", "2+", "factorial(99999)", "x" * 500, "0^(0-1)",
]


@pytest.mark.parametrize(("given", "expected", "options"), SAME)
def test_equivalentes(given: str, expected: str, options: dict) -> None:
    assert equivalent(given, expected, ["x"], **options)


@pytest.mark.parametrize(("given", "expected", "options"), DIFFERENT)
def test_distintas(given: str, expected: str, options: dict) -> None:
    assert not equivalent(given, expected, ["x"], **options)


@pytest.mark.parametrize("text", FORBIDDEN)
def test_rechazadas(text: str) -> None:
    with pytest.raises(ExpressionError):
        parse(text, ["x"])


def test_salud() -> None:
    assert TestClient(main.app).get("/health").json() == {"status": "ok"}


def test_salud_falla_si_el_calculo_falla(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main, "equivalent", lambda *_: False)
    assert TestClient(main.app).get("/health").status_code == 503
