import { useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Download, FileSpreadsheet, Save, X } from 'lucide-react';
import Boton from './ui/Boton.jsx';
import Aviso from './ui/Aviso.jsx';
import { AbcBadge } from './Badges.jsx';
import { useAvisos } from './ui/Avisos.jsx';
import { crearSolicitudReposicion, exportarSolicitudReposicion } from '../services/api.js';
import { usd } from '../utils/formato.js';

/**
 * Modal de confirmación y exportación de la Solicitud de Reposición al Proveedor.
 * Agrupa los artículos seleccionados por proveedor y calcula subtotales en USD (costoex * cantidad).
 */
export default function ModalSolicitudReposicion({ items, horizonteDias, onCerrar, onGuardado }) {
  const avisar = useAvisos();
  const [observaciones, setObservaciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [exportando, setExportando] = useState(null); // 'xlsx' | 'csv' | null
  const [error, setError] = useState(null);
  const [solicitudGuardada, setSolicitudGuardada] = useState(null);

  const ocupado = guardando || exportando !== null;

  useEffect(() => {
    const conEscape = (e) => e.key === 'Escape' && !ocupado && onCerrar();
    document.addEventListener('keydown', conEscape);
    return () => document.removeEventListener('keydown', conEscape);
  }, [ocupado, onCerrar]);

  const { porProveedor, totalUnidades, costoTotalUsd } = useMemo(() => {
    const mapa = new Map();
    let unidades = 0;
    let costo = 0;

    for (const item of items) {
      const proveedor = item.proveedor || 'Proveedor General';
      const cantidad = Math.max(1, Number(item.cantidad) || 1);
      const costoUnitario = Number(item.costoex) || 0;
      const subtotal = Math.round(costoUnitario * cantidad * 100) / 100;

      if (!mapa.has(proveedor)) {
        mapa.set(proveedor, { proveedor, totalUnidades: 0, costoTotalUsd: 0, items: [] });
      }
      const grupo = mapa.get(proveedor);
      grupo.totalUnidades += cantidad;
      grupo.costoTotalUsd = Math.round((grupo.costoTotalUsd + subtotal) * 100) / 100;
      grupo.items.push({ ...item, cantidad, costoUnitario, subtotal });

      unidades += cantidad;
      costo = Math.round((costo + subtotal) * 100) / 100;
    }

    const grupos = [...mapa.values()].sort((a, b) => a.proveedor.localeCompare(b.proveedor, 'es'));
    return { porProveedor: grupos, totalUnidades: unidades, costoTotalUsd: costo };
  }, [items]);

  const construirPayload = () => ({
    horizonte_dias: horizonteDias,
    observaciones: observaciones.trim(),
    items: items.map((i) => ({
      codigo: i.codigo,
      cantidad: Math.max(1, Number(i.cantidad) || 1),
      proveedor: i.proveedor,
      sucursal: i.sucursal,
      clasificacion_abc: i.clasificacion_abc,
      stock_sede: i.stock_sede ?? i.stock,
      stock_almacen: i.stock_almacen,
      venta_diaria: i.venta_diaria,
      dias_cobertura: i.dias_cobertura ?? i.cobertura_dias,
    })),
  });

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const solicitud = await crearSolicitudReposicion(construirPayload());
      setSolicitudGuardada(solicitud);
      avisar({
        tono: 'exito',
        titulo: `Solicitud ${solicitud.folio} registrada`,
        texto: `${solicitud.total_articulos} artículos en ${solicitud.total_proveedores} ${
          solicitud.total_proveedores === 1 ? 'proveedor' : 'proveedores'
        } (${usd(solicitud.costo_total_usd)}).`,
      });
      onGuardado?.(solicitud);
      return solicitud;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setGuardando(false);
    }
  };

  const exportar = async (formato) => {
    setExportando(formato);
    setError(null);
    try {
      // Si aún no se guardó, guardamos primero para que quede trazabilidad y evitar duplicar si luego exportan otro formato.
      let solicitud = solicitudGuardada;
      if (!solicitud) {
        solicitud = await crearSolicitudReposicion(construirPayload());
        setSolicitudGuardada(solicitud);
        onGuardado?.(solicitud);
      }
      await exportarSolicitudReposicion({ id: solicitud.id, formato });
      avisar({
        tono: 'exito',
        titulo: `Archivo ${formato.toUpperCase()} descargado`,
        texto: `Solicitud ${solicitud.folio} lista para cargar en el sistema administrativo.`,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setExportando(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
      onClick={() => !ocupado && onCerrar()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-reposicion-titulo"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-4xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 id="modal-reposicion-titulo" className="text-base font-semibold text-slate-900">
              Resumen de Solicitud de Reposición al Proveedor
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Horizonte de {horizonteDias} días · {porProveedor.length}{' '}
              {porProveedor.length === 1 ? 'proveedor' : 'proveedores'} · {items.length}{' '}
              {items.length === 1 ? 'artículo' : 'artículos'} · {totalUnidades} unidades
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={ocupado}
            aria-label="Cerrar modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {solicitudGuardada && (
            <Aviso tono="exito" titulo={`Solicitud ${solicitudGuardada.folio} guardada correctamente`}>
              Registrada por {solicitudGuardada.creado_por}. Ya puedes descargar el archivo consolidado en Excel o CSV.
            </Aviso>
          )}

          {error && (
            <Aviso tono="error" titulo="No se pudo procesar la solicitud">
              {error}
            </Aviso>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
              <p className="text-xs text-slate-500">Proveedores</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{porProveedor.length}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
              <p className="text-xs text-slate-500">Artículos</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{items.length}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
              <p className="text-xs text-slate-500">Total unidades</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{totalUnidades.toLocaleString('es-VE')}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-3 ring-1 ring-emerald-200/80">
              <p className="text-xs text-emerald-800">Costo estimado (USD)</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-900">{usd(costoTotalUsd)}</p>
            </div>
          </div>

          <div className="space-y-3">
            {porProveedor.map((grupo) => (
              <section key={grupo.proveedor} className="overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5">
                  <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Building2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {grupo.proveedor}
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span className="tabular-nums">
                      <strong>{grupo.items.length}</strong> {grupo.items.length === 1 ? 'artículo' : 'artículos'}
                    </span>
                    <span className="tabular-nums">
                      <strong>{grupo.totalUnidades.toLocaleString('es-VE')}</strong> u
                    </span>
                    <span className="rounded-md bg-white px-2 py-0.5 font-semibold tabular-nums text-slate-900 ring-1 ring-slate-200">
                      {usd(grupo.costoTotalUsd)}
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-slate-100 bg-white text-slate-500">
                      <tr>
                        <th className="px-4 py-2 font-medium">ABC</th>
                        <th className="px-3 py-2 font-medium">Producto</th>
                        <th className="px-3 py-2 font-medium">Sede</th>
                        <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                        <th className="px-3 py-2 text-right font-medium">Costo unit.</th>
                        <th className="px-4 py-2 text-right font-medium">Subtotal USD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {grupo.items.map((item) => (
                        <tr key={`${item.codigo}-${item.sucursal}`} className="bg-white">
                          <td className="px-4 py-2">
                            <AbcBadge clase={item.clasificacion_abc} />
                          </td>
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-900">{item.nombre}</p>
                            <p className="text-slate-500">
                              <span className="font-mono">{item.codigo}</span> · {item.nombredegrupo || 'Sin Grupo'}
                            </p>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{item.sucursal}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{item.cantidad}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-600">{usd(item.costoUnitario)}</td>
                          <td className="px-4 py-2 text-right font-semibold tabular-nums text-slate-900">{usd(item.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">
              Observaciones <span className="font-normal text-slate-400">(opcional)</span>
            </span>
            <textarea
              rows={2}
              value={observaciones}
              disabled={!!solicitudGuardada || ocupado}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej.: Prioridad de reposición semanal para tiendas con almacén en cero"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
          <Boton onClick={onCerrar} disabled={ocupado}>
            {solicitudGuardada ? 'Cerrar' : 'Cancelar'}
          </Boton>
          <div className="flex flex-wrap items-center gap-2">
            <Boton
              variante="secundario"
              icono={Download}
              cargando={exportando === 'csv'}
              disabled={ocupado && exportando !== 'csv'}
              onClick={() => exportar('csv')}
            >
              Exportar CSV
            </Boton>
            <Boton
              variante="secundario"
              icono={FileSpreadsheet}
              cargando={exportando === 'xlsx'}
              disabled={ocupado && exportando !== 'xlsx'}
              onClick={() => exportar('xlsx')}
            >
              Exportar Excel
            </Boton>
            {solicitudGuardada ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-4 w-4" />
                Guardada ({solicitudGuardada.folio})
              </span>
            ) : (
              <Boton variante="primario" icono={Save} cargando={guardando} disabled={ocupado && !guardando} onClick={guardar}>
                Guardar Solicitud
              </Boton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
