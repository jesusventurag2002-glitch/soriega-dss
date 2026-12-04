"""Repositorio SQLAlchemy de solicitudes de reposición al proveedor."""
from adaptadores.salida.modelos import Articulo, SolicitudReposicion, SolicitudReposicionLinea, db


class RepositorioReposicionSQL:
    def articulos_por_codigos(self, codigos):
        if not codigos:
            return {}
        return {a.codigo: a for a in Articulo.query.filter(Articulo.codigo.in_(set(codigos))).all()}

    def guardar(self, datos_solicitud, lineas):
        solicitud = SolicitudReposicion(**datos_solicitud)
        for linea in lineas:
            solicitud.lineas.append(SolicitudReposicionLinea(**linea))
        db.session.add(solicitud)
        db.session.commit()
        return solicitud

    def obtener(self, id_):
        return db.session.get(SolicitudReposicion, id_)

    def listar(self, limite=50):
        return SolicitudReposicion.query.order_by(SolicitudReposicion.creado_en.desc(), SolicitudReposicion.id.desc()).limit(limite).all()
