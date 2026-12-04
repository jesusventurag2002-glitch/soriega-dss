import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

/**
 * Desplegable multiselección con búsqueda interna y checkboxes.
 * `seleccionados`: Array<string> de opciones tildadas (vacío = todas).
 */
export default function DropdownMultiseleccion({
  etiqueta,
  opciones,
  seleccionados,
  onChange,
  placeholderBusqueda = 'Buscar…',
}) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const contenedorRef = useRef(null);

  useEffect(() => {
    if (!abierto) return undefined;
    const alClickFuera = (e) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target)) {
        setAbierto(false);
      }
    };
    const conEscape = (e) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    document.addEventListener('mousedown', alClickFuera);
    document.addEventListener('keydown', conEscape);
    return () => {
      document.removeEventListener('mousedown', alClickFuera);
      document.removeEventListener('keydown', conEscape);
    };
  }, [abierto]);

  const setSeleccionados = useMemo(() => new Set(seleccionados), [seleccionados]);

  const opcionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return opciones;
    return opciones.filter((o) => o.toLowerCase().includes(q));
  }, [opciones, busqueda]);

  const alternar = (opcion) => {
    const copia = new Set(setSeleccionados);
    if (copia.has(opcion)) copia.delete(opcion);
    else copia.add(opcion);
    onChange([...copia]);
  };

  const cantidad = seleccionados.length;

  return (
    <div ref={contenedorRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={etiqueta}
        onClick={() => setAbierto((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-slate-900 ${
          cantidad > 0
            ? 'border-slate-900 bg-slate-900/5 font-medium text-slate-900'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <span className="truncate">
          {cantidad === 0 ? `${etiqueta}: Todos` : `${etiqueta} (${cantidad})`}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${abierto ? 'rotate-180' : ''}`} />
      </button>

      {abierto && (
        <div
          role="dialog"
          aria-label={`Filtrar por ${etiqueta}`}
          className="absolute left-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl bg-white shadow-xl ring-1 ring-slate-200"
        >
          <div className="border-b border-slate-100 p-2">
            <label className="relative block">
              <span className="sr-only">Buscar {etiqueta}</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                autoFocus
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={placeholderBusqueda}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </label>
          </div>

          <div className="max-h-56 overflow-y-auto p-1.5">
            {opcionesFiltradas.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-slate-400">Sin coincidencias</p>
            ) : (
              opcionesFiltradas.map((opcion) => {
                const marcado = setSeleccionados.has(opcion);
                return (
                  <label
                    key={opcion}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs transition hover:bg-slate-100 ${
                      marcado ? 'bg-slate-50 font-medium text-slate-900' : 'text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => alternar(opcion)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    <span className="truncate" title={opcion}>
                      {opcion}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-xs">
            <span className="text-slate-500">
              {cantidad === 0 ? 'Todos activos' : `${cantidad} ${cantidad === 1 ? 'seleccionado' : 'seleccionados'}`}
            </span>
            {cantidad > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900"
              >
                <X className="h-3 w-3" />
                Limpiar selección
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
