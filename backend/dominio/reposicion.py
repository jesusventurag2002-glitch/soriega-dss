"""Reglas puras para solicitudes de reposición al proveedor (agrupación, cálculo y control de acceso)."""
from dominio.comun import entero, numero, texto
from dominio.errores import ErrorDominio, Prohibido

ROLES_REPOSICION = frozenset({'procura_compras', 'gerente', 'root'})
COLUMNAS_EXPORTACION = [
    'Folio', 'Proveedor', 'Código', 'Producto', 'Grupo', 'ABC', 'Sede',
    'Stock Sede', 'Stock Almacén', 'Venta Diaria', 'Días Cobertura',
    'Cantidad a Pedir', 'Costo Unitario (USD)', 'Subtotal Estimado (USD)',
]


def folio_solicitud(id_):
    return f'RP-{id_:05d}'


def validar_rol_reposicion(rol):
    if rol not in ROLES_REPOSICION:
        raise Prohibido("Solo Procura y Compras, Gerencia o Administración pueden gestionar solicitudes de reposición al proveedor.")


def preparar_solicitud(items_entrada, catalogo, horizonte_dias=30, observaciones=''):
    """Valida los artículos seleccionados, calcula subtotales USD con costoex y agrupa por proveedor.

    `items_entrada`: [{"codigo": "...", "cantidad": 10, "sucursal": "...", ...}]
    `catalogo`: {codigo: Articulo}
    """
    if not isinstance(items_entrada, list) or not items_entrada:
        raise ErrorDominio("Selecciona al menos un artículo para generar la solicitud de reposición.")

    horizonte = entero(horizonte_dias, 'El horizonte de reposición', 1)
    if horizonte > 365:
        raise ErrorDominio("El horizonte de reposición no puede superar 365 días.")

    obs = texto(observaciones)[:1000] or None
    lineas = []
    for idx, item in enumerate(items_entrada, start=1):
        if not isinstance(item, dict):
            raise ErrorDominio(f"El ítem #{idx} no tiene un formato válido.")
        codigo = texto(item.get('codigo'))
        if not codigo:
            raise ErrorDominio(f"El ítem #{idx} debe indicar el código del artículo.")
        art = catalogo.get(codigo)
        if art is None:
            raise ErrorDominio(f"El artículo '{codigo}' no existe en el catálogo.")
        cantidad = entero(item.get('cantidad'), f"La cantidad para {codigo}", 1)
        costo_unitario = round(max(float(art.costoex or 0), 0.0), 4)
        subtotal_usd = round(costo_unitario * cantidad, 2)
        proveedor = texto(item.get('proveedor')) or texto(art.proveedor) or 'Proveedor General'
        grupo = texto(art.nombredegrupo) or 'Sin Grupo'
        abc = texto(item.get('clasificacion_abc')).upper()[:1] or None
        if abc not in ('A', 'B', 'C'):
            abc = None

        lineas.append({
            'proveedor': proveedor,
            'articulo_codigo': art.codigo,
            'articulo_nombre': art.nombre,
            'nombredegrupo': grupo,
            'clasificacion_abc': abc,
            'sucursal': texto(item.get('sucursal')) or None,
            'stock_sede': entero(item['stock_sede'], 'Stock sede', 0) if item.get('stock_sede') is not None else None,
            'stock_almacen': entero(item['stock_almacen'], 'Stock almacén', 0) if item.get('stock_almacen') is not None else None,
            'venta_diaria': round(numero(item.get('venta_diaria'), 0.0), 2) if item.get('venta_diaria') is not None else None,
            'dias_cobertura': round(numero(item.get('dias_cobertura'), 0.0), 1) if item.get('dias_cobertura') is not None else None,
            'cantidad': cantidad,
            'costo_unitario': costo_unitario,
            'subtotal_usd': subtotal_usd,
        })

    orden_abc = {'A': 0, 'B': 1, 'C': 2}
    lineas.sort(key=lambda l: (l['proveedor'].lower(), orden_abc.get(l['clasificacion_abc'], 3), l['articulo_nombre'].lower()))

    return {
        'horizonte_dias': horizonte,
        'observaciones': obs,
        'total_articulos': len(lineas),
        'total_unidades': sum(l['cantidad'] for l in lineas),
        'costo_total_usd': round(sum(l['subtotal_usd'] for l in lineas), 2),
        'lineas': lineas,
    }


def agrupar_por_proveedor(lineas):
    """Agrupa líneas (dicts o entidades) por proveedor con subtotales de unidades y costo estimado USD."""
    grupos = {}
    for l in lineas:
        obtener = l.get if isinstance(l, dict) else lambda k, d=None: getattr(l, k, d)
        prov = obtener('proveedor') or 'Proveedor General'
        grupo = grupos.setdefault(prov, {
            'proveedor': prov,
            'total_articulos': 0,
            'total_unidades': 0,
            'costo_total_usd': 0.0,
            'items': [],
        })
        cantidad = int(obtener('cantidad') or 0)
        costo_unitario = round(float(obtener('costo_unitario') or 0), 4)
        subtotal_usd = round(float(obtener('subtotal_usd') or (costo_unitario * cantidad)), 2)
        grupo['total_articulos'] += 1
        grupo['total_unidades'] += cantidad
        grupo['costo_total_usd'] = round(grupo['costo_total_usd'] + subtotal_usd, 2)
        grupo['items'].append({
            'codigo': obtener('articulo_codigo'),
            'nombre': obtener('articulo_nombre'),
            'nombredegrupo': obtener('nombredegrupo') or 'Sin Grupo',
            'clasificacion_abc': obtener('clasificacion_abc'),
            'sucursal': obtener('sucursal'),
            'stock_sede': obtener('stock_sede'),
            'stock_almacen': obtener('stock_almacen'),
            'venta_diaria': obtener('venta_diaria'),
            'dias_cobertura': obtener('dias_cobertura'),
            'cantidad': cantidad,
            'costo_unitario': costo_unitario,
            'subtotal_usd': subtotal_usd,
        })
    return sorted(grupos.values(), key=lambda g: g['proveedor'].lower())


def filas_exportacion(solicitud):
    """Filas planas listas para exportar a Excel (.xlsx) o CSV (.csv)."""
    folio = folio_solicitud(solicitud.id)
    return [
        [
            folio,
            l.proveedor,
            l.articulo_codigo,
            l.articulo_nombre,
            l.nombredegrupo or 'Sin Grupo',
            l.clasificacion_abc or '',
            l.sucursal or '',
            l.stock_sede if l.stock_sede is not None else '',
            l.stock_almacen if l.stock_almacen is not None else '',
            l.venta_diaria if l.venta_diaria is not None else '',
            l.dias_cobertura if l.dias_cobertura is not None else '',
            l.cantidad,
            round(float(l.costo_unitario or 0), 4),
            round(float(l.subtotal_usd or 0), 2),
        ]
        for l in solicitud.lineas
    ]
