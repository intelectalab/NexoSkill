"""Cada cálculo corre en otro proceso, con el tiempo contado. SymPy puede no terminar nunca: entonces se mata y se repone."""
import multiprocessing as mp
import queue
from collections.abc import Callable
from typing import Any

import circuits
import evaluator

JOBS: dict[str, Callable[..., Any]] = {
    "prepare": evaluator.prepare,
    "check": evaluator.equivalent,
    "prepare-steps": evaluator.prepare_steps,
    "check-steps": evaluator.check_steps,
    "circuit": circuits.answers,
    "check-wave": evaluator.check_wave,
    "prepare-among": evaluator.prepare_among,
    "check-among": evaluator.check_among,
    "check-function": evaluator.check_function,
}
MAX_JOBS = 1000     # después se cambia el proceso: SymPy guarda en memoria lo que calcula

_context = mp.get_context("forkserver")
_context.set_forkserver_preload(["workers"])


class Rejected(ValueError):
    """La expresión o el circuito no se puede usar. El mensaje es para la persona."""


class TooSlow(RuntimeError):
    """Todos los procesos estaban ocupados: vale la pena volver a pedirlo."""


class TooHard(Rejected):
    """Este cálculo no termina a tiempo. Pedirlo otra vez no sirve."""

    def __init__(self) -> None:
        super().__init__("Esa expresión es demasiado larga de calcular. Escríbela más corta")


def _serve(pipe) -> None:
    while True:
        name, args = pipe.recv()
        try:
            pipe.send(("ok", JOBS[name](**args)))
        except (evaluator.ExpressionError, circuits.CircuitError) as e:
            pipe.send(("rejected", str(e)))
        except Exception:       # noqa: BLE001  SymPy lanza de todo con entradas raras; no es culpa de quien escribe
            pipe.send(("rejected", "No se pudo calcular. Escríbelo de otra forma"))


class _Worker:
    def __init__(self) -> None:
        self.start()

    def start(self) -> None:
        self.jobs = 0
        self.pipe, other = _context.Pipe()
        self.process = _context.Process(target=_serve, args=(other,), daemon=True)
        self.process.start()
        other.close()

    def replace(self) -> None:
        self.process.kill()
        self.process.join()
        self.pipe.close()
        self.start()

    def run(self, name: str, args: dict, seconds: float) -> Any:
        self.jobs += 1
        try:
            self.pipe.send((name, args))
            if not self.pipe.poll(seconds):
                raise TimeoutError
            status, value = self.pipe.recv()
        except (EOFError, OSError) as e:    # TimeoutError también es un OSError
            self.replace()
            raise TooHard from e
        if self.jobs >= MAX_JOBS:
            self.replace()
        if status == "rejected":
            raise Rejected(value)
        return value


class Pool:
    def __init__(self, size: int = 3) -> None:
        self.size = size
        self.free: queue.Queue[_Worker] = queue.Queue()
        for _ in range(size):
            self.free.put(_Worker())

    def run(self, name: str, args: dict, seconds: float, wait: float = 1) -> Any:
        try:
            worker = self.free.get(timeout=wait)
        except queue.Empty as e:
            raise TooSlow from e
        try:
            return worker.run(name, args, seconds)
        finally:
            self.free.put(worker)
