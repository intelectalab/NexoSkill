"""Servicio de matemática. Solo se alcanza desde la red interna; el navegador nunca lo llama."""
from fastapi import FastAPI, HTTPException

from evaluator import equivalent

app = FastAPI(title="NexoSkill · matemática", docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
def health() -> dict[str, str]:
    # Resuelve algo de verdad: que el servidor web responda no prueba que SymPy funcione.
    if not equivalent("(x+1)^2", "x^2+2x+1", ["x"]):
        raise HTTPException(status_code=503)
    return {"status": "ok"}
