"""Pruebas de dominio e integración para productos en riesgo y solicitudes de reposición al proveedor."""
import io
from types import SimpleNamespace

import pandas as pd
import pytest

from conftest import GERENTE, cabeceras
from dominio import reposicion as dom
from dominio.errores import ErrorDominio, Prohibido

PROCURA = cabeceras('María González', 'procura_compras')
ROOT = cabeceras('Admin Sistema', 'root')
PISO = cabeceras('Juan Pérez', 'piso_venta')
EMBALADOR = cabeceras('Luis Gómez', 'embalador')


# ---- Reglas de dominio puras ----

def test_validar_rol_reposicion():
    for rol in ('procura_compras', 'gerente', 'root'):
        dom.validar_rol_reposicion(rol)
    for rol in ('piso_venta', 'embalador', 'analista', ''):
        with pytest.raises(Prohibido):
            dom.validar_rol_reposicion(rol)


def test_preparar_y_agrupar_solicitud_calcula_costos_y_ordena():
    catalogo = {
        'A1': SimpleNamespace(codigo='A1', nombre='Aceite 1L', nombredegrupo='Automotriz', proveedor='Lubricantes SA', costoex=5.5),
        'B2': SimpleNamespace(codigo='B2', nombre='Bombillo LED', nombredegrupo='Eléctrico', proveedor='ElectroPlus', costoex=2.0),
        'A2': SimpleNamespace(codigo='A2', nombre='Filtro Aire', nombredegrupo='Automotriz', proveedor='Lubricantes SA', costoex=3.0),
    }
    prep = dom.preparar_solicitud(
        [
            {'codigo': 'A1', 'cantidad': 10, 'clasificacion_abc': 'A', 'sucursal': 'Barcelona'},
            {'codigo': 'B2', 'cantidad': 5, 'clasificacion_abc': 'B', 'sucursal': 'Maturín'},
            {'codigo': 'A2', 'cantidad': 4, 'clasificacion_abc': 'A', 'sucursal': 'Barcelona'},
        ],
        catalogo,
        horizonte_dias=30,
        observaciones='Pedido urgente',
    )
    assert prep['total_articulos'] == 3
    assert prep['total_unidades'] == 19
    assert prep['costo_total_usd'] == 77.0  # 55 + 10 + 12

    grupos = dom.agrupar_por_proveedor(prep['lineas'])
    assert [g['proveedor'] for g in grupos] == ['ElectroPlus', 'Lubricantes SA']
    assert grupos[1]['total_articulos'] == 2
    assert grupos[1]['total_unidades'] == 14
    assert grupos[1]['costo_total_usd'] == 67.0


def test_preparar_solicitud_rechaza_entrada_invalida():
    with pytest.raises(ErrorDominio):
        dom.preparar_solicitud([], {}, 30)
    with pytest.raises(ErrorDominio):
        dom.preparar_solicitud([{'codigo': 'NO_EXISTE', 'cantidad': 5}], {}, 30)
    cat = {'A1': SimpleNamespace(codigo='A1', nombre='Aceite', nombredegrupo='G', proveedor='P', costoex=1)}
    with pytest.raises(ErrorDominio):
        dom.preparar_solicitud([{'codigo': 'A1', 'cantidad': 0}], cat, 30)


# ---- Integración HTTP ----

def test_endpoint_criticos_incluye_proveedor_grupo_y_campos_de_riesgo(cliente, datos_basicos):
    app = datos_basicos
    art = app.db.session.get(app.Articulo, 'A1')
    art.proveedor = 'Distribuidora Oriente'
    art.nombredegrupo = 'Hogar'
    app.db.session.commit()

    r = cliente.get('/api/inventario/criticos?dias=15&clases=A,B,C', headers=PROCURA)
    assert r.status_code == 200
    items = r.get_json()['items']
    assert len(items) == 1
    item = items[0]
    assert item['proveedor'] == 'Distribuidora Oriente'
    assert item['nombredegrupo'] == 'Hogar'
    assert item['stock_sede'] == 2
    assert item['stock_almacen'] == 100
    assert item['venta_diaria'] == 2.0
    assert item['dias_cobertura'] == 1.0
    assert item['clasificacion_abc'] == 'A'
    assert item['costoex'] == 5.0


def test_reposicion_proveedor_control_de_acceso(cliente, datos_basicos):
    payload = {'horizonte_dias': 30, 'items': [{'codigo': 'A1', 'cantidad': 10}]}
    for hdrs in (PISO, EMBALADOR, {}):
        r = cliente.post('/api/reposicion-proveedor', json=payload, headers=hdrs)
        assert r.status_code == 403

    for hdrs in (PROCURA, GERENTE, ROOT):
        r = cliente.post('/api/reposicion-proveedor', json=payload, headers=hdrs)
        assert r.status_code == 201


def test_reposicion_proveedor_crea_agrupa_y_exporta_xlsx_y_csv(cliente, datos_basicos):
    app = datos_basicos
    art1 = app.db.session.get(app.Articulo, 'A1')
    art1.proveedor = 'Proveedor Alfa'
    art1.nombredegrupo = 'Hogar'
    app.db.session.add(app.Articulo(codigo='B2', nombre='Batería 12V', nombredegrupo='Automotriz',
                                    proveedor='Proveedor Beta', costoex=20))
    app.db.session.commit()

    r = cliente.post(
        '/api/reposicion-proveedor',
        json={
            'horizonte_dias': 30,
            'observaciones': 'Reposición semanal',
            'items': [
                {'codigo': 'A1', 'cantidad': 12, 'sucursal': 'Barcelona', 'clasificacion_abc': 'A',
                 'stock_sede': 2, 'stock_almacen': 0, 'venta_diaria': 2.0, 'dias_cobertura': 1.0},
                {'codigo': 'B2', 'cantidad': 5, 'sucursal': 'Maturín', 'clasificacion_abc': 'B',
                 'stock_sede': 0, 'stock_almacen': 0, 'venta_diaria': 1.0, 'dias_cobertura': 0.0},
            ],
        },
        headers=PROCURA,
    )
    assert r.status_code == 201
    sol = r.get_json()['solicitud']
    assert sol['folio'] == 'RP-00001'
    assert sol['creado_por'] == 'María González'
    assert sol['creado_rol'] == 'procura_compras'
    assert sol['total_proveedores'] == 2
    assert sol['total_unidades'] == 17
    assert sol['costo_total_usd'] == 160.0  # 12*5 + 5*20
    assert [p['proveedor'] for p in sol['por_proveedor']] == ['Proveedor Alfa', 'Proveedor Beta']

    # Exportar a Excel (.xlsx)
    rx = cliente.get(f"/api/reposicion-proveedor/{sol['id']}/exportar?formato=xlsx", headers=PROCURA)
    assert rx.status_code == 200
    assert 'spreadsheetml' in rx.content_type
    df = pd.read_excel(io.BytesIO(rx.data))
    assert list(df['Código']) == ['A1', 'B2']
    assert list(df['Subtotal Estimado (USD)']) == [60, 100]

    # Exportar a CSV (.csv)
    rc = cliente.get(f"/api/reposicion-proveedor/{sol['id']}/exportar?formato=csv", headers=GERENTE)
    assert rc.status_code == 200
    assert 'text/csv' in rc.content_type
    texto_csv = rc.data.decode('utf-8-sig')
    assert 'Proveedor Alfa' in texto_csv and 'Proveedor Beta' in texto_csv

    # Listar trazabilidad
    rl = cliente.get('/api/reposicion-proveedor', headers=ROOT)
    assert rl.status_code == 200
    assert len(rl.get_json()['solicitudes']) == 1
