"""Puerto de persistencia para solicitudes de reposición al proveedor."""
from typing import Protocol


class RepositorioReposicion(Protocol):
    def articulos_por_codigos(self, codigos: list[str]) -> dict:
        """{código: Articulo} para los códigos solicitados."""

    def guardar(self, datos_solicitud: dict, lineas: list[dict]):
        """Persiste la solicitud y sus líneas y devuelve la entidad guardada."""

    def obtener(self, id_: int): ...

    def listar(self, limite: int = 50) -> list: ...
