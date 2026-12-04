import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, RefreshCw, Search, ShoppingCart, X } from 'lucide-react';
import Encabezado, { EstadoVacio } from './ui/Encabezado.jsx';
import Boton from './ui/Boton.jsx';
import Aviso from './ui/Aviso.jsx';
import DropdownMultiseleccion from './ui/DropdownMultiseleccion.jsx';
import { AbcBadge } from './Badges.jsx';
import ModalSolicitudReposicion from './ModalSolicitudReposicion.jsx';
import { obtenerCriticos } from '../services/api.js';
import { usd } from '../utils/formato.js';

const HORIZONTES = [15, 30, 45];
const DIAS_CONSULTA = 15;
const POR_PAGINA = 50;
const CLASES_ABC = ['A', 'B', 'C'];
const FILTROS_COBERTURA = [
  { id: 'todos', texto: 'Cobertura: Todos (≤ 15d)' },
  { id: '0', texto: 'Agotados (0 días)' },
  { id: '3', texto: '≤ 3 días' },
  { id: '7', texto: '≤ 7 días' },
  { id: '15', texto: '≤ 15 días' },
];

const claseSelect =
  'rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900';

const claveDe = (item) => `${item.codigo}::${item.sucursal}`;

export function calcularCantidadSugerida(item, horizonteDias) {
  const ventaDiaria = Number(item.venta_diaria) || 0;
  const stockSede = Math.max(0, Number(item.stock_sede ?? item.stock) || 0);
  return Math.max(1, Math.ceil(ventaDiaria * horizonteDias - stockSede));
}

function CoberturaBadge({ dias }) {
  const valor = Number(dias) || 0;
  const estilo =
    valor <= 0
      ? 'bg-red-100 text-red-800 ring-red-200'
      : valor <= 3
        ? 'bg-red-50 text-red-700 ring-red-200'
        : valor <= 7
          ? 'bg-amber-50 text-amber-800 ring-amber-200'
          : 'bg-emerald-50 text-emerald-800 ring-emerald-200';
  const etiqueta = valor <= 0 ? 'Agotado (0 d)' : `${valor} d`;

  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1 ${estilo}`}>
      {etiqueta}
    </span>
  );
}

/**
 * Vista completa "Reposición / Compras" de ancho completo con filtros multiselección
 * (ABC combinable, Grupo y Proveedor con búsqueda y checkboxes), selección múltiple y generación de solicitud.
 */
export default function ProductosEnRiesgo({
  sucursal = '',
  puedeSolicitar = false,
  onAbrirTraslado,
  itemsIniciales = null,
}) {
  const [items, setItems] = useState(itemsIniciales ?? []);
  const [cargando, setCargando] = useState(itemsIniciales === null);
  const [error, setError] = useState(null);

  // Filtros reactivos (multiselección para ABC, Grupo y Proveedor)
  const [busqueda, setBusqueda] = useState('');
  const [clasesAbc, setClasesAbc] = useState([]); // vacío = todas
  const [gruposSeleccionados, setGruposSeleccionados] = useState([]);
  const [proveedoresSeleccionados, setProveedoresSeleccionados] = useState([]);
  const [cobertura, setCobertura] = useState('todos');
  const [sede, setSede] = useState(sucursal || '');
  const [pagina, setPagina] = useState(1);

  // Selección múltiple y cantidades sugeridas editables
  const [horizonte, setHorizonte] = useState(30);
  const [seleccion, setSeleccion] = useState(() => new Set());
  const [cantidadesEditadas, setCantidadesEditadas] = useState({});
  const [modalAbierto, setModalAbierto] = useState(false);
  const checkboxMaestroRef = useRef(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      // Traemos consolidado (todas las sedes) para que el selector de Sede de esta vista funcione sin recargar.
      const r = await obtenerCriticos('', { dias: DIAS_CONSULTA, clases: 'A,B,C' });
      setItems(r.items ?? []);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (itemsIniciales !== null) return;
    cargar();
  }, [cargar, itemsIniciales]);

  useEffect(() => {
    setSede(sucursal || '');
  }, [sucursal]);

  const opciones = useMemo(() => {
    const grupos = new Set();
    const proveedores = new Set();
    const sedes = new Set();
    for (const item of items) {
      grupos.add(item.nombredegrupo || 'Sin Grupo');
      proveedores.add(item.proveedor || 'Proveedor General');
      if (item.sucursal) sedes.add(item.sucursal);
    }
    const ordenar = (set) => [...set].sort((a, b) => a.localeCompare(b, 'es'));
    return { grupos: ordenar(grupos), proveedores: ordenar(proveedores), sedes: ordenar(sedes) };
  }, [items]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const setAbc = new Set(clasesAbc);
    const setGrupos = new Set(gruposSeleccionados);
    const setProveedores = new Set(proveedoresSeleccionados);

    return items.filter((item) => {
      if (setAbc.size > 0 && !setAbc.has(item.clasificacion_abc)) return false;

      const dias = Number(item.dias_cobertura ?? item.cobertura_dias ?? 0);
      if (cobertura === '0' && dias > 0) return false;
      if (cobertura === '3' && dias > 3) return false;
      if (cobertura === '7' && dias > 7) return false;
      if (cobertura === '15' && dias > 15) return false;

      if (setGrupos.size > 0 && !setGrupos.has(item.nombredegrupo || 'Sin Grupo')) return false;
      if (setProveedores.size > 0 && !setProveedores.has(item.proveedor || 'Proveedor General')) return false;

      if (sede === '__sin_almacen__') {
        if ((item.stock_almacen ?? 0) > 0) return false;
      } else if (sede && item.sucursal !== sede) {
        return false;
      }

      if (q) {
        const texto = `${item.codigo} ${item.nombre} ${item.nombredegrupo ?? ''} ${item.proveedor ?? ''}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [items, clasesAbc, cobertura, gruposSeleccionados, proveedoresSeleccionados, sede, busqueda]);

  // Al cambiar filtros volvemos a la página 1.
  useEffect(() => {
    setPagina(1);
  }, [busqueda, clasesAbc, gruposSeleccionados, proveedoresSeleccionados, cobertura, sede]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const visibles = useMemo(
    () => filtrados.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA),
    [filtrados, paginaSegura]
  );

  const cantidadDe = useCallback(
    (item) => {
      const k = claveDe(item);
      if (cantidadesEditadas[k] !== undefined) return cantidadesEditadas[k];
      return calcularCantidadSugerida(item, horizonte);
    },
    [cantidadesEditadas, horizonte]
  );

  const cambiarHorizonte = (nuevoHorizonte) => {
    setHorizonte(nuevoHorizonte);
    setCantidadesEditadas({});
  };

  const editarCantidad = (item, valor) => {
    const k = claveDe(item);
    const limpio = valor === '' ? '' : Math.max(1, parseInt(valor, 10) || 1);
    setCantidadesEditadas((prev) => ({ ...prev, [k]: limpio }));
  };

  const alternarAbc = (clase) => {
    setClasesAbc((prev) => (prev.includes(clase) ? prev.filter((c) => c !== clase) : [...prev, clase]));
  };

  const alternarFila = (item) => {
    const k = claveDe(item);
    setSeleccion((prev) => {
      const copia = new Set(prev);
      if (copia.has(k)) copia.delete(k);
      else copia.add(k);
      return copia;
    });
  };

  const todosFiltradosSeleccionados = filtrados.length > 0 && filtrados.every((i) => seleccion.has(claveDe(i)));
  const algunosFiltradosSeleccionados = !todosFiltradosSeleccionados && filtrados.some((i) => seleccion.has(claveDe(i)));

  useEffect(() => {
    if (checkboxMaestroRef.current) {
      checkboxMaestroRef.current.indeterminate = algunosFiltradosSeleccionados;
    }
  }, [algunosFiltradosSeleccionados]);

  const alternarTodosFiltrados = (marcar) => {
    setSeleccion((prev) => {
      const copia = new Set(prev);
      for (const item of filtrados) {
        const k = claveDe(item);
        if (marcar) copia.add(k);
        else copia.delete(k);
      }
      return copia;
    });
  };

  const itemsSeleccionados = useMemo(
    () =>
      items
        .filter((i) => seleccion.has(claveDe(i)))
        .map((i) => ({ ...i, cantidad: Math.max(1, Number(cantidadDe(i)) || 1) })),
    [items, seleccion, cantidadDe]
  );

  const resumenSeleccion = useMemo(() => {
    let unidades = 0;
    let costo = 0;
    for (const i of itemsSeleccionados) {
      unidades += i.cantidad;
      costo += (Number(i.costoex) || 0) * i.cantidad;
    }
    return { unidades, costo: Math.round(costo * 100) / 100 };
  }, [itemsSeleccionados]);

  const hayFiltros = Boolean(
    busqueda ||
      clasesAbc.length > 0 ||
      gruposSeleccionados.length > 0 ||
      proveedoresSeleccionados.length > 0 ||
      cobertura !== 'todos' ||
      sede
  );

  const limpiarFiltros = () => {
    setBusqueda('');
    setClasesAbc([]);
    setGruposSeleccionados([]);
    setProveedoresSeleccionados([]);
    setCobertura('todos');
    setSede('');
  };

  return (
    <div className="w-full space-y-5">
      <Encabezado
        icono={ShoppingCart}
        titulo="Reposición / Compras"
        subtitulo="Productos en riesgo de agotamiento (≤ 15 días). Filtra, ajusta cantidades y genera solicitudes agrupadas por proveedor."
      >
        <Boton icono={RefreshCw} cargando={cargando && items.length > 0} onClick={cargar}>
          Actualizar
        </Boton>
      </Encabezado>

      {/* Barra de acción flotante oscura (visible al tildar 1 o más artículos) */}
      {puedeSolicitar && itemsSeleccionados.length > 0 && (
        <div
          role="region"
          aria-label="Acciones sobre productos seleccionados"
          className="sticky top-[116px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold">
              {itemsSeleccionados.length} {itemsSeleccionados.length === 1 ? 'producto seleccionado' : 'productos seleccionados'}
            </span>
            <span className="text-xs text-slate-300 tabular-nums">
              {resumenSeleccion.unidades.toLocaleString('es-VE')} u · Est. {usd(resumenSeleccion.costo)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <span>Horizonte:</span>
              <select
                aria-label="Horizonte de reposición"
                value={horizonte}
                onChange={(e) => cambiarHorizonte(Number(e.target.value))}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-white/40"
              >
                {HORIZONTES.map((d) => (
                  <option key={d} value={d}>
                    {d} días
                  </option>
                ))}
              </select>
            </label>

            <Boton tamano="sm" variante="exito" icono={ShoppingCart} onClick={() => setModalAbierto(true)}>
              Generar Solicitud al Proveedor
            </Boton>

            <Boton
              tamano="sm"
              variante="fantasma"
              className="text-white hover:bg-white/10 hover:text-white"
              onClick={() => setSeleccion(new Set())}
            >
              Quitar selección
            </Boton>
          </div>
        </div>
      )}

      {/* Contenedor principal de filtros + tabla */}
      <section className="w-full rounded-xl bg-white ring-1 ring-slate-200" aria-label="Productos en riesgo de agotamiento">
        {/* Panel de filtros multiselección */}
        <div className="space-y-3 border-b border-slate-100 bg-slate-50/70 p-4 sm:px-5">
          {/* Fila 1: ABC combinable + búsqueda */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="sr-only">Categoría ABC</legend>
              <span className="text-xs font-medium text-slate-500">Categoría ABC:</span>
              {CLASES_ABC.map((clase) => {
                const activo = clasesAbc.includes(clase);
                return (
                  <label
                    key={clase}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      activo
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={activo}
                      onChange={() => alternarAbc(clase)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-white"
                    />
                    Clase {clase}
                  </label>
                );
              })}
              {clasesAbc.length === 0 && <span className="text-xs text-slate-400">(Todas activas)</span>}
            </fieldset>

            <span className="text-xs font-medium tabular-nums text-slate-500">
              Mostrando <strong className="text-slate-900">{filtrados.length.toLocaleString('es-VE')}</strong> de{' '}
              {items.length.toLocaleString('es-VE')} productos
            </span>
          </div>

          {/* Fila 2: Buscador + Dropdown Grupo + Dropdown Proveedor + Cobertura + Sede */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <label className="relative">
              <span className="sr-only">Buscar producto, código o proveedor</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar código o producto..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </label>

            <DropdownMultiseleccion
              etiqueta="Grupo"
              opciones={opciones.grupos}
              seleccionados={gruposSeleccionados}
              onChange={setGruposSeleccionados}
              placeholderBusqueda="Buscar grupo..."
            />

            <DropdownMultiseleccion
              etiqueta="Proveedor"
              opciones={opciones.proveedores}
              seleccionados={proveedoresSeleccionados}
              onChange={setProveedoresSeleccionados}
              placeholderBusqueda="Buscar proveedor..."
            />

            <select aria-label="Días de cobertura" value={cobertura} onChange={(e) => setCobertura(e.target.value)} className={claseSelect}>
              {FILTROS_COBERTURA.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.texto}
                </option>
              ))}
            </select>

            <select aria-label="Sede" value={sede} onChange={(e) => setSede(e.target.value)} className={claseSelect}>
              <option value="">Sede: Todas</option>
              <option value="__sin_almacen__">Almacén Principal (sin stock)</option>
              {opciones.sedes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Fila 3: Chips/badges de filtros activos + botón Limpiar */}
          {hayFiltros && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {gruposSeleccionados.map((g) => (
                <span
                  key={`g-${g}`}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white"
                >
                  Grupo: {g}
                  <button
                    type="button"
                    onClick={() => setGruposSeleccionados((prev) => prev.filter((x) => x !== g))}
                    aria-label={`Quitar grupo ${g}`}
                    className="rounded-full p-0.5 hover:bg-white/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {proveedoresSeleccionados.map((p) => (
                <span
                  key={`p-${p}`}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-700 px-2.5 py-0.5 text-xs font-medium text-white"
                >
                  Proveedor: {p}
                  <button
                    type="button"
                    onClick={() => setProveedoresSeleccionados((prev) => prev.filter((x) => x !== p))}
                    aria-label={`Quitar proveedor ${p}`}
                    className="rounded-full p-0.5 hover:bg-white/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <Boton tamano="sm" variante="fantasma" icono={X} onClick={limpiarFiltros}>
                Limpiar filtros
              </Boton>
            </div>
          )}
        </div>

        {/* Estados de error / carga / vacío */}
        {error && (
          <div className="p-4 sm:p-5">
            <Aviso
              tono="error"
              titulo="No se pudieron cargar los productos en riesgo"
              accion={
                <Boton tamano="sm" onClick={cargar}>
                  Reintentar
                </Boton>
              }
            >
              {error}
            </Aviso>
          </div>
        )}

        {cargando && items.length === 0 && !error && (
          <div className="space-y-2 p-4 sm:p-5" aria-label="Cargando productos en riesgo">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        )}

        {!cargando && !error && filtrados.length === 0 && (
          <div className="p-4 sm:p-5">
            <EstadoVacio
              icono={Flame}
              titulo={hayFiltros ? 'Ningún producto coincide con los filtros' : 'No hay productos en riesgo de agotamiento'}
            >
              {hayFiltros
                ? 'Ajusta o limpia los filtros superiores para ver otros artículos.'
                : 'Todas las sucursales con inventario y ventas cargadas superan el umbral de cobertura.'}
            </EstadoVacio>
          </div>
        )}

        {/* Tabla escritorio + Tarjetas móvil */}
        {!error && filtrados.length > 0 && (
          <div className={`transition-opacity ${cargando ? 'opacity-60' : ''}`}>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    {puedeSolicitar && (
                      <th className="w-10 px-4 py-3">
                        <input
                          ref={checkboxMaestroRef}
                          type="checkbox"
                          checked={todosFiltradosSeleccionados}
                          onChange={(e) => alternarTodosFiltrados(e.target.checked)}
                          aria-label="Seleccionar todos los filtrados"
                          className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                      </th>
                    )}
                    <th className="px-3 py-3 font-medium">ABC</th>
                    <th className="px-3 py-3 font-medium">Producto</th>
                    <th className="px-3 py-3 font-medium">Grupo</th>
                    <th className="px-3 py-3 font-medium">Proveedor</th>
                    <th className="px-3 py-3 font-medium">Sede</th>
                    <th className="px-3 py-3 text-right font-medium">Stock Sede / Almacén</th>
                    <th className="px-3 py-3 text-right font-medium">Venta diaria</th>
                    <th className="px-3 py-3 text-center font-medium">Cobertura</th>
                    <th className="px-4 py-3 text-right font-medium">Cant. sugerida ({horizonte}d)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibles.map((item) => {
                    const k = claveDe(item);
                    const marcado = seleccion.has(k);
                    const stockSede = item.stock_sede ?? item.stock ?? 0;
                    const stockAlmacen = item.stock_almacen ?? 0;
                    const diasCob = item.dias_cobertura ?? item.cobertura_dias ?? 0;

                    return (
                      <tr key={k} className={`transition hover:bg-slate-50/80 ${marcado ? 'bg-slate-50' : 'bg-white'}`}>
                        {puedeSolicitar && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={marcado}
                              onChange={() => alternarFila(item)}
                              aria-label={`Seleccionar ${item.nombre} (${item.sucursal})`}
                              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                            />
                          </td>
                        )}
                        <td className="px-3 py-3">
                          <AbcBadge clase={item.clasificacion_abc} />
                        </td>
                        <td className="max-w-xs px-3 py-3">
                          <p className="truncate font-medium text-slate-900" title={item.nombre}>
                            {item.nombre}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-slate-500">{item.codigo}</p>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-3 text-xs text-slate-600" title={item.nombredegrupo || 'Sin Grupo'}>
                          {item.nombredegrupo || 'Sin Grupo'}
                        </td>
                        <td className="max-w-[160px] truncate px-3 py-3 text-xs text-slate-700" title={item.proveedor || 'Proveedor General'}>
                          {item.proveedor || 'Proveedor General'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs font-medium text-slate-700">{item.sucursal}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right text-xs tabular-nums">
                          <div className="font-semibold text-slate-900">Sede: {stockSede}</div>
                          <div className={stockAlmacen === 0 ? 'font-medium text-red-600' : 'text-slate-500'}>
                            Almacén: {stockAlmacen}
                          </div>
                          {item.traslado && onAbrirTraslado && (
                            <button
                              type="button"
                              onClick={() => onAbrirTraslado(item.traslado.id)}
                              className="mt-0.5 font-mono text-[11px] font-medium text-sky-700 underline hover:text-sky-900"
                            >
                              {item.traslado.folio}
                            </button>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right text-xs tabular-nums text-slate-700">
                          {item.venta_diaria}/día
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center">
                          <CoberturaBadge dias={diasCob} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {puedeSolicitar ? (
                            <input
                              type="number"
                              min={1}
                              step={1}
                              value={cantidadDe(item)}
                              onChange={(e) => editarCantidad(item, e.target.value)}
                              aria-label={`Cantidad a pedir de ${item.nombre} (${item.sucursal})`}
                              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-sm font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                            />
                          ) : (
                            <span className="font-semibold tabular-nums text-slate-700">{cantidadDe(item)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Vista móvil: tarjetas apilables */}
            <div className="divide-y divide-slate-100 md:hidden">
              {puedeSolicitar && (
                <div className="flex items-center justify-between bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                  <label className="inline-flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={todosFiltradosSeleccionados}
                      onChange={(e) => alternarTodosFiltrados(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    Seleccionar todos los filtrados ({filtrados.length})
                  </label>
                </div>
              )}
              {visibles.map((item) => {
                const k = claveDe(item);
                const marcado = seleccion.has(k);
                const stockSede = item.stock_sede ?? item.stock ?? 0;
                const stockAlmacen = item.stock_almacen ?? 0;
                const diasCob = item.dias_cobertura ?? item.cobertura_dias ?? 0;

                return (
                  <article key={k} className={`space-y-2.5 p-4 ${marcado ? 'bg-slate-50' : 'bg-white'}`}>
                    <div className="flex items-start gap-3">
                      {puedeSolicitar && (
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => alternarFila(item)}
                          aria-label={`Seleccionar ${item.nombre} (${item.sucursal})`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                      )}
                      <AbcBadge clase={item.clasificacion_abc} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">{item.nombre}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{item.codigo}</span> · {item.nombredegrupo || 'Sin Grupo'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {item.proveedor || 'Proveedor General'} · <strong>{item.sucursal}</strong>
                        </p>
                      </div>
                      <CoberturaBadge dias={diasCob} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600 tabular-nums">
                        <span>Sede: <strong>{stockSede}</strong></span>
                        <span className={stockAlmacen === 0 ? 'font-semibold text-red-600' : ''}>
                          Almacén: <strong>{stockAlmacen}</strong>
                        </span>
                        <span>Venta: <strong>{item.venta_diaria}/día</strong></span>
                        {item.traslado && onAbrirTraslado && (
                          <button
                            type="button"
                            onClick={() => onAbrirTraslado(item.traslado.id)}
                            className="font-mono font-medium text-sky-700 underline"
                          >
                            {item.traslado.folio}
                          </button>
                        )}
                      </div>

                      <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <span>Pedir:</span>
                        {puedeSolicitar ? (
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={cantidadDe(item)}
                            onChange={(e) => editarCantidad(item, e.target.value)}
                            aria-label={`Cantidad a pedir de ${item.nombre} (${item.sucursal})`}
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-sm font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                          />
                        ) : (
                          <span className="font-semibold tabular-nums">{cantidadDe(item)}</span>
                        )}
                      </label>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Paginación */}
            {totalPaginas > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-5">
                <span className="tabular-nums">
                  Mostrando {(paginaSegura - 1) * POR_PAGINA + 1}–{Math.min(paginaSegura * POR_PAGINA, filtrados.length)} de{' '}
                  {filtrados.length.toLocaleString('es-VE')} · página {paginaSegura} de {totalPaginas}
                </span>
                <div className="flex gap-2">
                  <Boton tamano="sm" icono={ChevronLeft} disabled={paginaSegura <= 1} onClick={() => setPagina((p) => Math.max(1, p - 1))}>
                    Anterior
                  </Boton>
                  <Boton tamano="sm" disabled={paginaSegura >= totalPaginas} onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}>
                    Siguiente <ChevronRight className="h-3.5 w-3.5" />
                  </Boton>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Modal de resumen y exportación */}
      {modalAbierto && (
        <ModalSolicitudReposicion
          items={itemsSeleccionados}
          horizonteDias={horizonte}
          onCerrar={() => setModalAbierto(false)}
          onGuardado={() => setSeleccion(new Set())}
        />
      )}
    </div>
  );
}
