"""Casos de uso de solicitudes de reposición al proveedor."""
from datetime import datetime

from dominio import reposicion as dom
from dominio.errores import NoEncontrado
from puertos.reposicion import RepositorioReposicion


class CasosReposicion:
    def __init__(self, repo: RepositorioReposicion):
        self.repo = repo

    def crear(self, datos, usuario):
        """Valida permisos, agrupa por proveedor y registra la solicitud con usuario y fecha."""
        nombre, rol = usuario
        dom.validar_rol_reposicion(rol)

        items = datos.get('items')
        codigos = [str(i.get('codigo', '')).strip() for i in items if isinstance(i, dict) and i.get('codigo')] if isinstance(items, list) else []
        catalogo = self.repo.articulos_por_codigos(codigos) if codigos else {}
        preparada = dom.preparar_solicitud(
            items,
            catalogo,
            horizonte_dias=datos.get('horizonte_dias', 30),
            observaciones=datos.get('observaciones', ''),
        )
        solicitud = self.repo.guardar(
            {
                'horizonte_dias': preparada['horizonte_dias'],
                'observaciones': preparada['observaciones'],
                'total_articulos': preparada['total_articulos'],
                'total_unidades': preparada['total_unidades'],
                'costo_total_usd': preparada['costo_total_usd'],
                'estado': 'registrada',
                'creado_por': nombre,
                'creado_rol': rol,
                'creado_en': datetime.now(),
            },
            preparada['lineas'],
        )
        return solicitud

    def obtener(self, id_, usuario):
        dom.validar_rol_reposicion(usuario[1])
        solicitud = self.repo.obtener(id_)
        if solicitud is None:
            raise NoEncontrado("La solicitud de reposición no existe.")
        return solicitud

    def listar(self, usuario, limite=50):
        dom.validar_rol_reposicion(usuario[1])
        return self.repo.listar(limite)

    def exportacion(self, id_, usuario):
        solicitud = self.obtener(id_, usuario)
        fecha = solicitud.creado_en.strftime('%Y-%m-%d')
        nombre_base = f"Reposicion_{dom.folio_solicitud(solicitud.id)}_{fecha}"
        return nombre_base, dom.filas_exportacion(solicitud)
