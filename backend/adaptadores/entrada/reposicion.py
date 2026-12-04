"""Rutas HTTP para solicitudes de reposición al proveedor y su exportación en Excel/CSV."""
import csv
import io

import pandas as pd
from flask import Blueprint, jsonify, request, send_file

from adaptadores.entrada.http import estado_http, usuario_actual
from aplicacion.reposicion import CasosReposicion
from dominio import reposicion as dom
from dominio.errores import ErrorDominio


def serializar_solicitud(s, incluir_detalle=True):
    por_proveedor = dom.agrupar_por_proveedor(s.lineas)
    datos = {
        'id': s.id,
        'folio': dom.folio_solicitud(s.id),
        'horizonte_dias': s.horizonte_dias,
        'observaciones': s.observaciones,
        'estado': s.estado,
        'total_proveedores': len(por_proveedor),
        'total_articulos': s.total_articulos,
        'total_unidades': s.total_unidades,
        'costo_total_usd': round(float(s.costo_total_usd or 0), 2),
        'creado_por': s.creado_por,
        'creado_rol': s.creado_rol,
        'creado_en': s.creado_en.isoformat(timespec='seconds'),
    }
    if incluir_detalle:
        datos['por_proveedor'] = por_proveedor
    return datos


def _respuesta_archivo(nombre_base, filas, formato):
    if formato == 'csv':
        texto_csv = io.StringIO()
        escritor = csv.writer(texto_csv)
        escritor.writerow(dom.COLUMNAS_EXPORTACION)
        escritor.writerows(filas)
        # UTF-8 con BOM para que Excel en Windows reconozca tildes y eñes sin configuración manual.
        archivo = io.BytesIO(texto_csv.getvalue().encode('utf-8-sig'))
        return send_file(archivo, as_attachment=True, download_name=f'{nombre_base}.csv', mimetype='text/csv; charset=utf-8')

    archivo = io.BytesIO()
    pd.DataFrame(filas, columns=dom.COLUMNAS_EXPORTACION).to_excel(archivo, index=False)
    archivo.seek(0)
    return send_file(
        archivo,
        as_attachment=True,
        download_name=f'{nombre_base}.xlsx',
        mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )


def crear_blueprint(casos: CasosReposicion):
    bp = Blueprint('reposicion', __name__)

    @bp.get('/api/reposicion-proveedor')
    def listar_solicitudes():
        try:
            solicitudes = casos.listar(usuario_actual())
        except ErrorDominio as e:
            return jsonify(success=False, error=str(e)), estado_http(e)
        return jsonify(success=True, solicitudes=[serializar_solicitud(s, incluir_detalle=False) for s in solicitudes])

    @bp.post('/api/reposicion-proveedor')
    def crear_solicitud():
        datos = request.get_json(silent=True) or {}
        formato = (request.args.get('formato') or datos.get('formato') or '').strip().lower()
        if formato and formato not in ('xlsx', 'csv'):
            return jsonify(success=False, error="formato debe ser 'xlsx' o 'csv'."), 400
        try:
            solicitud = casos.crear(datos, usuario_actual())
        except ErrorDominio as e:
            return jsonify(success=False, error=str(e)), estado_http(e)

        if formato in ('xlsx', 'csv'):
            fecha = solicitud.creado_en.strftime('%Y-%m-%d')
            nombre_base = f"Reposicion_{dom.folio_solicitud(solicitud.id)}_{fecha}"
            return _respuesta_archivo(nombre_base, dom.filas_exportacion(solicitud), formato)

        return jsonify(success=True, solicitud=serializar_solicitud(solicitud)), 201

    @bp.get('/api/reposicion-proveedor/<int:id_>/exportar')
    def exportar_solicitud(id_):
        formato = (request.args.get('formato') or 'xlsx').strip().lower()
        if formato not in ('xlsx', 'csv'):
            return jsonify(success=False, error="formato debe ser 'xlsx' o 'csv'."), 400
        try:
            nombre_base, filas = casos.exportacion(id_, usuario_actual())
        except ErrorDominio as e:
            return jsonify(success=False, error=str(e)), estado_http(e)
        return _respuesta_archivo(nombre_base, filas, formato)

    return bp
