"""Servicio de matemática. Solo se alcanza desde la red interna; el navegador nunca lo llama."""
import hmac
import os
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from workers import Pool, Rejected, TooHard, TooSlow

Text = Annotated[str, Field(max_length=400)]
Letters = Annotated[list[Annotated[str, Field(pattern=r"^[A-Za-z]\d{0,2}$")]], Field(max_length=12)]
Values = Annotated[list[dict[str, Annotated[str, Field(pattern=r"^-?\d{1,15}(\.\d{1,12})?$")]]], Field(min_length=1, max_length=60)]


@asynccontextmanager
async def _start(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = Pool()
    yield


app = FastAPI(title="NexoSkill · matemática", docs_url=None, redoc_url=None, openapi_url=None, lifespan=_start)


def _authorized(x_service_token: Annotated[str, Header()] = "") -> None:
    token = os.environ.get("MATH_TOKEN", "")
    if token == "" or not hmac.compare_digest(token, x_service_token):
        raise HTTPException(status_code=401)


@app.exception_handler(Rejected)
def _rejected(_: Request, e: Rejected) -> JSONResponse:
    return JSONResponse({"message": f"{e}.", "too_hard": isinstance(e, TooHard)}, status_code=422)


@app.exception_handler(TooSlow)
def _too_slow(_: Request, e: TooSlow) -> JSONResponse:
    return JSONResponse({"message": "Tardó demasiado"}, status_code=504)


def _run(request: Request, name: str, args: dict[str, Any], seconds: float = 1.5) -> JSONResponse:
    return JSONResponse({"result": request.app.state.pool.run(name, args, seconds)})


class Prepare(BaseModel):
    expected: Text
    letters: Letters
    values: Values
    domain: Literal["real", "positive"] = "real"
    imaginary: bool = False


class Check(BaseModel):
    given: Text
    expected: Text
    variables: Letters
    domain: Literal["real", "positive"] = "real"
    plus_constant: bool = False
    imaginary: bool = False


class PrepareSteps(BaseModel):
    equation: Text
    letter: Annotated[str, Field(pattern=r"^[A-Za-z]$")]
    values: Values


class CheckSteps(BaseModel):
    lines: Annotated[list[Text], Field(min_length=1, max_length=20)]
    letter: Annotated[str, Field(pattern=r"^[A-Za-z]$")]
    solutions: Annotated[list[Text], Field(min_length=1, max_length=4)]


class Wave(BaseModel):
    given: Text
    expected: Text
    horizon: Annotated[float, Field(gt=0, allow_inf_nan=False)]


class PrepareAmong(BaseModel):
    expected: Text
    wrong: Annotated[list[Text], Field(max_length=5)]
    letters: Letters
    values: Values
    domain: Literal["real", "positive"] = "real"
    integrand: Text | None = None
    letter: Annotated[str, Field(pattern=r"^[A-Za-z]$")] = "x"
    imaginary: bool = False


class CheckAmong(BaseModel):
    given: Text
    expected: Text
    wrong: Annotated[list[Text], Field(max_length=5)]
    letters: Letters
    domain: Literal["real", "positive"] = "real"
    plus_constant: bool = False
    imaginary: bool = False


class CheckFunction(BaseModel):
    given: Text
    fn: Annotated[str, Field(pattern=r"^[a-zA-Z]$")]
    independent: Annotated[list[Annotated[str, Field(pattern=r"^[a-zA-Z]$")]], Field(min_length=1, max_length=2)]
    equation: Text
    conditions: Annotated[list[Text], Field(max_length=4)]
    constants: Annotated[list[Annotated[str, Field(pattern=r"^[A-Za-z]\d?$")]], Field(max_length=4)]


class Circuit(BaseModel):
    variants: Annotated[list[Annotated[list[list[Any]], Field(max_length=40)]], Field(min_length=1, max_length=60)]
    queries: Annotated[list[dict[str, str]], Field(max_length=10)]


jobs = [Depends(_authorized)]


@app.post("/v1/prepare", dependencies=jobs)
def prepare(body: Prepare, request: Request) -> JSONResponse:
    return _run(request, "prepare", body.model_dump(), 8)


@app.post("/v1/check", dependencies=jobs)
def check(body: Check, request: Request) -> JSONResponse:
    return _run(request, "check", body.model_dump())


@app.post("/v1/prepare-steps", dependencies=jobs)
def prepare_steps(body: PrepareSteps, request: Request) -> JSONResponse:
    return _run(request, "prepare-steps", body.model_dump(), 8)


@app.post("/v1/check-steps", dependencies=jobs)
def check_steps(body: CheckSteps, request: Request) -> JSONResponse:
    return _run(request, "check-steps", body.model_dump())


@app.post("/v1/check-wave", dependencies=jobs)
def check_wave(body: Wave, request: Request) -> JSONResponse:
    return _run(request, "check-wave", body.model_dump())


@app.post("/v1/prepare-among", dependencies=jobs)
def prepare_among(body: PrepareAmong, request: Request) -> JSONResponse:
    return _run(request, "prepare-among", body.model_dump(), 8)


@app.post("/v1/check-among", dependencies=jobs)
def check_among(body: CheckAmong, request: Request) -> JSONResponse:
    return _run(request, "check-among", body.model_dump(), 2.5)


@app.post("/v1/check-function", dependencies=jobs)
def check_function(body: CheckFunction, request: Request) -> JSONResponse:
    return _run(request, "check-function", body.model_dump(), 2.5)


@app.post("/v1/circuit", dependencies=jobs)
def circuit(body: Circuit, request: Request) -> JSONResponse:
    """Una variante sin solución se descarta sola: las demás sirven."""
    pool: Pool = request.app.state.pool

    def solve(elements: list[list[Any]]) -> dict[str, Any]:
        try:
            return {"answers": pool.run("circuit", {"elements": elements, "queries": body.queries}, 6, wait=20)}
        except Rejected as e:
            return {"error": f"{e}."}

    with ThreadPoolExecutor(pool.size) as threads:
        return JSONResponse({"result": list(threads.map(solve, body.variants))})


@app.get("/health")
def health(request: Request) -> dict[str, str]:
    # Resuelve algo de verdad: que el servidor web responda no prueba que SymPy funcione.
    try:
        works = request.app.state.pool.run("check", {"given": "(x+1)^2", "expected": "x^2+2x+1", "variables": ["x"]}, 2)
    except TooSlow:
        works = False
    if not works:
        raise HTTPException(status_code=503)
    return {"status": "ok"}
