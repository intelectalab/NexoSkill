import random
import time

import pytest
from fastapi.testclient import TestClient

import main
from evaluator import ExpressionError, check_steps, check_wave, equivalent, parse, prepare, prepare_steps, show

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


@pytest.mark.parametrize("text", ["ln(x)/2", "e^(2x)", "abs(x-1)", "sqrt(2)*x^3", "asin(x/9)", "log(x)", "pi*x^(-2)", "(x+1)^2", "-x^2/3"])
def test_lo_que_escribe_se_vuelve_a_leer(text: str) -> None:
    assert equivalent(show(parse(text, ["x"])), text, ["x"], "positive")


def test_prepara_la_respuesta_de_cada_variante() -> None:
    assert prepare("3a*x^2 + b*x - 5", ["x"], [{"a": "2", "b": "-1"}, {"a": "0.5", "b": "1"}]) == ["6*x^2 - x - 5", "3*x^2/2 + x - 5"]
    with pytest.raises(ExpressionError):
        prepare("x/a", ["x"], [{"a": "2"}, {"a": "0"}])


def test_prepara_ecuaciones() -> None:
    assert prepare_steps("a*x+4 = 19", "x", [{"a": "3"}, {"a": "2"}]) == [
        {"equation": "3*x + 4 = 19", "solutions": ["5"]}, {"equation": "2*x + 4 = 19", "solutions": ["15/2"]}]
    assert prepare_steps("x^2 = 5x - 6", "x", [{}])[0]["solutions"] == ["2", "3"]
    # x = 1 anula el denominador: no es solución
    assert prepare_steps("(x^2-1)/(x-1) = 0", "x", [{}])[0]["solutions"] == ["-1"]
    for bad in ("x = x", "x^2 = -1", "x + 1", "2 = 3", "sin(x) = 0"):
        with pytest.raises(ExpressionError):
            prepare_steps(bad, "x", [{}])


@pytest.mark.parametrize(("lines", "solutions", "wrong", "finished"), [
    (["3x = 15", "x = 5"], ["5"], None, True),
    (["15 = 3x", "5 = x"], ["5"], None, True),
    (["3x = 15", "x = 15/3"], ["5"], None, True),
    (["3x = 15"], ["5"], None, False),
    (["3x = 23", "x = 23/3"], ["5"], 0, False),
    (["3x = 15", "x = 3"], ["5"], 1, False),
    (["(x-2)(x-3) = 0", "x = 2 o x = 3"], ["2", "3"], None, True),
    (["(x-2)(x-3) = 0", "x = 2"], ["2", "3"], 1, False),
    (["x = (5 ± 1)/2"], ["2", "3"], None, True),
    (["x = ±sqrt(2)"], ["-sqrt(2)", "sqrt(2)"], None, True),
    (["0 = 0"], ["5"], 0, False),
    # Multiplicar por x agrega una solución
    (["x^2 = 5x"], ["5"], 0, False),
])
def test_revisa_cada_linea(lines: list[str], solutions: list[str], wrong: int | None, finished: bool) -> None:
    assert check_steps(lines, "x", solutions) == {"wrong": wrong, "finished": finished}


def test_dice_que_linea_esta_mal_escrita() -> None:
    with pytest.raises(ExpressionError, match="Línea 2: "):
        check_steps(["3x = 15", "x = = 5"], "x", ["5"])


def test_funciones_del_tiempo_con_redondeo() -> None:
    expected = "8*exp(-5*t/2) + 8/5 - 9*exp(-5*t)"
    assert check_wave("8e^(-2.5t) + 1.6 - 9e^(-5t)", expected, 2.4)
    assert check_wave("1.59 + 8e^(-2.5t) - 8.98e^(-5t)", expected, 2.4)
    assert not check_wave("8e^(-2.5t) + 1.6", expected, 2.4)
    assert not check_wave("sqrt(0-t)", expected, 2.4)


def test_entradas_al_azar_no_lo_tumban() -> None:
    rng = random.Random(9)
    pieces = [*"0123456789xyCe+-*/^().,=;_'\\ ", "sin", "ln", "sqrt", "pi", "²", "√", "±", "\x00", "ñ"]
    for _ in range(10_000):
        text = "".join(rng.choices(pieces, k=rng.randint(1, 12)))
        try:
            parse(text, ["x"])
        except ExpressionError:
            continue


@pytest.fixture(scope="module")
def client():
    with pytest.MonkeyPatch.context() as patch, TestClient(main.app, headers={"X-Service-Token": "prueba"}) as client:
        patch.setenv("MATH_TOKEN", "prueba")
        yield client


ASKED = {"given": "2x", "expected": "x+x", "variables": ["x"]}


def test_salud(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}


def test_sin_la_clave_no_responde(client: TestClient) -> None:
    assert client.post("/v1/check", json=ASKED).json() == {"result": True}
    assert client.post("/v1/check", json=ASKED, headers={"X-Service-Token": "otra"}).status_code == 401


def test_explica_lo_que_no_entiende(client: TestClient) -> None:
    answer = client.post("/v1/check", json={**ASKED, "given": "2y"})
    assert (answer.status_code, answer.json()) == (422, {"message": "No se admite «y».", "too_hard": False})


def test_si_un_calculo_no_termina_lo_corta_y_sigue(client: TestClient) -> None:
    pool = main.app.state.pool
    busy = "sin(" * 8 + "x^19" + ")" * 8
    slow = {"given": "+".join([busy] * 4), "expected": "x", "variables": ["x"], "plus_constant": True}
    with pytest.raises(main.TooHard):
        pool.run("check", slow, 0.0001)
    assert client.post("/v1/check", json=ASKED).json() == {"result": True}


def test_un_circuito_sin_solucion_no_descarta_a_los_demas(client: TestClient) -> None:
    good = [["V", "V1", "a", "0", "10"], ["R", "R1", "a", "0", "5"]]
    bad = [["V", "V1", "a", "0", "10"], ["V", "V2", "a", "0", "5"]]
    result = client.post("/v1/circuit", json={"variants": [good, bad], "queries": [{"kind": "i", "element": "R1"}]}).json()["result"]
    assert result[0] == {"answers": [2.0]} and "error" in result[1]


@pytest.mark.parametrize("text", ["x+(((((9^20)^20)^20)^20)^20)^20", "((x^20)^20)^20", "(((x+1)^20)^20)^20", "(0.123456789^20)^20", "(((2x)^20)^20)^20", "((1/9)^20)^(-20)^3"])
def test_una_torre_de_potencias_se_rechaza_al_instante(text: str) -> None:
    started = time.perf_counter()
    with pytest.raises(ExpressionError):
        parse(text, ["x"])
    assert time.perf_counter() - started < 0.5


@pytest.mark.parametrize("text", ["2^20", "(x^4)^5", "((x+1)^2)^3", "2^3^2", "(1/2)^10", "9^20*9^20", "(3x^2)^4", "e^(2x)"])
def test_las_potencias_de_clase_siguen_sirviendo(text: str) -> None:
    assert equivalent(text, text, ["x"])


def test_con_todos_ocupados_pide_volver_a_intentar(client: TestClient) -> None:
    pool = main.app.state.pool
    taken = [pool.free.get() for _ in range(pool.size)]
    try:
        assert client.post("/v1/check", json=ASKED).status_code == 504
    finally:
        for worker in taken:
            pool.free.put(worker)


def test_errores_tipicos():
    from evaluator import check_among, prepare_among
    assert prepare_among("P*L/4", ["P*L/2"], ["P", "L"], [{}]) == [{"answer": "L*P/4", "wrong": ["L*P/2"]}]
    with pytest.raises(ExpressionError, match="error 1"):
        prepare_among("P*L/4", ["L*P/4"], ["P", "L"], [{}])
    assert check_among("0.25*L*P", "P*L/4", ["P*L/2"], ["P", "L"])["right"]
    assert check_among("P*L/2", "P*L/4", ["P*L", "P*L/2"], ["P", "L"])["error"] == 1


def test_integral():
    from evaluator import check_among, prepare_among
    row = prepare_among("a*x^3", ["6*x^3"], ["x"], [{"a": "2"}], integrand="3*a*x^2")[0]
    assert row["answer"] == "2*x^3" and row["integrand"] == "6*x^2"
    with pytest.raises(ExpressionError, match="derivar"):
        prepare_among("x^3", [], ["x"], [{}], integrand="x^2")
    ask = lambda given: check_among(given, "2*x^3", ["6*x^3"], ["x"], plus_constant=True)
    assert ask("2x^3 + C")["right"] and ask("C + 5 + 2x^3")["right"]
    assert ask("2x^3") == {"right": False, "error": None, "constant": True}
    assert ask("6x^3 + C")["error"] == 0 and ask("6x^3")["error"] == 0
    assert ask("x^2 + C") == {"right": False, "error": None, "constant": False}


@pytest.mark.parametrize(("given", "fraction", "code"), [
    ("a0*e^(3x)", 1, "OK"), ("y = a0*e^(3x)", 1, "OK"), ("2a0*e^(3x)", .5, "CONDITION"), ("a0*e^(2x)", 0, "EQUATION")])
def test_funcion_con_condicion(given, fraction, code):
    from evaluator import check_function
    got = check_function(given, "y", ["x"], "y' - 3*y = 0", ["y(0) = a0"], ["a0"])
    assert (got["fraction"], got["code"]) == (fraction, code)


def test_funcion_de_segundo_orden_y_parcial():
    from evaluator import check_function
    assert check_function("a*sin(2x)+b*cos(2x)", "y", ["x"], "y'' + 4*y = 0", [], ["a", "b"])["fraction"] == 1
    assert check_function("a*sin(2x)", "y", ["x"], "y'' + 4*y = 0", [], ["a", "b"])["code"] == "CONSTANT"
    pde = dict(fn="u", independent=["x", "y"], equation="ux = 4*uy", conditions=["u(0,y) = 8*e^(-3*y)"], constants=[])
    assert check_function("8e^(-3(4x+y))", **pde)["fraction"] == 1
    assert check_function("e^(-12x-3y)", **pde)["fraction"] == .5
    wave = dict(fn="u", independent=["x", "t"], equation="utt = 9*uxx", conditions=["u(0,t) = 0", "u'(pi,t) = -2*cos(3t)"], constants=[])
    assert check_function("2*sin(x)*cos(3t)", **wave)["fraction"] == 1


@pytest.mark.parametrize("equation", ["x = 2", "y' = = 3", "y' + __import__ = 0"])
def test_ecuacion_mal_escrita(equation):
    from evaluator import check_function
    with pytest.raises(ExpressionError):
        check_function("x", "y", ["x"], equation, [], [])


@pytest.mark.parametrize(("given", "expected"), [
    ("(e^x - e^(-x))/2", "sinh(x)"), ("senh(x)", "sinh(x)"), ("cosh(x)^2 - sinh(x)^2", "1"), ("sinh(x)/cosh(x)", "tanh(x)"), ("ln(x + sqrt(x^2+1))", "asinh(x)"),
    ("floor(7/2)", "3"), ("ceil(7/2)", "4"), ("mod(7,3)", "1"), ("mod(17, 5)", "2"), ("factorial(5)", "120"), ("comb(5,2)", "10"),
    ("factorial(x+1)", "(x+1)*factorial(x)"), ("x(x-1)/2", "comb(x,2)"), ("ceil(x)", "0-floor(-x)"), ("2floor(x)", "floor(x)+floor(x)")])
def test_funciones_de_universidad(given: str, expected: str) -> None:
    assert equivalent(given, expected, ["x"])


@pytest.mark.parametrize("text", ["sinh(x)*acosh(x+2)", "ceil(x/2)", "mod(x, 3)", "comb(x, 2)", "factorial(x)", "atanh(x/9)"])
def test_las_nuevas_tambien_se_vuelven_a_leer(text: str) -> None:
    assert equivalent(show(parse(text, ["x"])), text, ["x"], "positive")


@pytest.mark.parametrize("text", ["factorial(171)", "factorial(2.5)", "factorial(-1)", "comb(5, -1)", "comb(1001, 2)", "mod(5, 0)", "mod(5)", "atanh(1)", "2,5,3", "floor()"])
def test_fuera_de_dominio_no_revienta(text: str) -> None:
    with pytest.raises(ExpressionError):
        parse(text, [])


def test_mod_y_comb_sueltas_siguen_siendo_letras() -> None:
    assert equivalent("mod", "d*o*m", ["m", "o", "d"]) and equivalent("2,5x", "5x/2", ["x"])


def test_numeros_complejos() -> None:
    plane = {"imaginary": True}
    assert equivalent("(1+i)^2", "2i", [], **plane) and equivalent("(1+i)(1+i) - 2i", "0", [], **plane)
    assert equivalent("e^(i*x)", "cos(x) + i*sin(x)", ["x"], **plane) and equivalent("cos(i x)", "cosh(x)", ["x"], **plane)
    assert equivalent("1/(R + j w L)", "(R - i*w*L)/(R^2 + w^2 L^2)", ["R", "w", "L"], **plane)
    assert equivalent("sqrt(-4)", "2i", [], **plane) and equivalent("ln(-1)", "pi*i", [], **plane)
    assert not equivalent("sqrt(z^2)", "z", ["z"], **plane) and equivalent("sqrt(z^2)", "z", ["z"], "positive", **plane)
    assert prepare("a + b*i", [], [{"a": "2", "b": "-3"}], **plane) == ["2 - 3*i"]
    with pytest.raises(ExpressionError):
        parse("1+i", [])
    # Sin complejos, «i» sigue siendo una letra
    assert equivalent("2i", "i+i", ["i"])
