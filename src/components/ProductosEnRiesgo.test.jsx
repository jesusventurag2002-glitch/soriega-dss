import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProductosEnRiesgo from './ProductosEnRiesgo.jsx';

const itemsPrueba = [
  {
    codigo: 'A001',
    nombre: 'Aceite Sintético 1L',
    nombredegrupo: 'Automotriz',
    proveedor: 'Lubricantes SA',
    costoex: 10,
    sucursal: 'Barcelona',
    clasificacion_abc: 'A',
    stock: 0,
    stock_sede: 0,
    stock_almacen: 0,
    venta_diaria: 2,
    cobertura_dias: 0,
    dias_cobertura: 0,
    traslado: null,
  },
  {
    codigo: 'B002',
    nombre: 'Bombillo LED 12W',
    nombredegrupo: 'Eléctrico',
    proveedor: 'ElectroPlus',
    costoex: 2.5,
    sucursal: 'Maturín',
    clasificacion_abc: 'B',
    stock: 4,
    stock_sede: 4,
    stock_almacen: 0,
    venta_diaria: 2,
    cobertura_dias: 2,
    dias_cobertura: 2,
    traslado: null,
  },
  {
    codigo: 'C003',
    nombre: 'Pesa 5kg',
    nombredegrupo: 'Fitness',
    proveedor: 'Lubricantes SA',
    costoex: 8,
    sucursal: 'Barcelona',
    clasificacion_abc: 'C',
    stock: 10,
    stock_sede: 10,
    stock_almacen: 5,
    venta_diaria: 1,
    cobertura_dias: 10,
    dias_cobertura: 10,
    traslado: null,
  },
];

describe('Productos en riesgo de agotamiento', () => {
  it('filtra en tiempo real con ABC combinable, dropdown multiselección de Grupo/Proveedor y cobertura', async () => {
    const user = userEvent.setup();
    render(<ProductosEnRiesgo itemsIniciales={itemsPrueba} puedeSolicitar />);

    // Están los 3 productos (se renderizan en tabla desktop y tarjetas móvil)
    expect(screen.getAllByText('Aceite Sintético 1L').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bombillo LED 12W').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pesa 5kg').length).toBeGreaterThan(0);

    // Combinar Clase A + Clase B (excluye Clase C)
    await user.click(screen.getByLabelText('Clase A'));
    await user.click(screen.getByLabelText('Clase B'));
    expect(screen.getAllByText('Aceite Sintético 1L').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bombillo LED 12W').length).toBeGreaterThan(0);
    expect(screen.queryByText('Pesa 5kg')).not.toBeInTheDocument();

    // Limpiar y usar dropdown multiselección de Grupo con búsqueda y checkboxes
    await user.click(screen.getByRole('button', { name: /Limpiar filtros/i }));
    await user.click(screen.getByRole('button', { name: 'Grupo' }));
    const popoverGrupo = screen.getByRole('dialog', { name: 'Filtrar por Grupo' });
    await user.click(within(popoverGrupo).getByLabelText('Automotriz'));
    await user.click(within(popoverGrupo).getByLabelText('Eléctrico'));
    expect(screen.getAllByText('Aceite Sintético 1L').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bombillo LED 12W').length).toBeGreaterThan(0);
    expect(screen.queryByText('Pesa 5kg')).not.toBeInTheDocument();
    expect(screen.getByText('Grupo: Automotriz')).toBeInTheDocument();
    expect(screen.getByText('Grupo: Eléctrico')).toBeInTheDocument();

    // Limpiar y filtrar por Agotados (0 días)
    await user.click(screen.getByRole('button', { name: /Limpiar filtros/i }));
    await user.selectOptions(screen.getByLabelText('Días de cobertura'), '0');
    expect(screen.getAllByText('Aceite Sintético 1L').length).toBeGreaterThan(0);
    expect(screen.queryByText('Bombillo LED 12W')).not.toBeInTheDocument();
  });

  it('muestra la barra oscura al seleccionar, recalcula al cambiar horizonte y abre el modal agrupado por proveedor', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        success: true,
        solicitud: {
          id: 7,
          folio: 'RP-00007',
          total_proveedores: 2,
          total_articulos: 2,
          total_unidades: 56,
          costo_total_usd: 365,
          creado_por: 'María González',
        },
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(<ProductosEnRiesgo itemsIniciales={itemsPrueba} puedeSolicitar />);

    // Seleccionar todos los filtrados (3)
    const maestro = screen.getByLabelText('Seleccionar todos los filtrados');
    await user.click(maestro);

    const barra = screen.getByRole('region', { name: 'Acciones sobre productos seleccionados' });
    expect(within(barra).getByText('3 productos seleccionados')).toBeInTheDocument();

    // Cambiar horizonte a 15 días:
    // A001: 2*15 - 0 = 30 ($300), B002: 2*15 - 4 = 26 ($65), C003: 1*15 - 10 = 5 ($40) => total 61 u, $405.00
    await user.selectOptions(within(barra).getByLabelText('Horizonte de reposición'), '15');
    expect(within(barra).getByText(/61 u/)).toBeInTheDocument();

    // Abrir modal
    await user.click(within(barra).getByRole('button', { name: /Generar Solicitud al Proveedor/i }));
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText('Resumen de Solicitud de Reposición al Proveedor')).toBeInTheDocument();
    expect(within(dialogo).getByText('Lubricantes SA')).toBeInTheDocument();
    expect(within(dialogo).getByText('ElectroPlus')).toBeInTheDocument();

    // Guardar solicitud
    await user.click(within(dialogo).getByRole('button', { name: /Guardar Solicitud/i }));
    expect(await within(dialogo).findByText(/Solicitud RP-00007 guardada correctamente/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/reposicion-proveedor',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('oculta checkboxes y acciones de solicitud si el rol no tiene permiso', () => {
    render(<ProductosEnRiesgo itemsIniciales={itemsPrueba} puedeSolicitar={false} />);
    expect(screen.queryByLabelText('Seleccionar todos los filtrados')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Generar Solicitud al Proveedor/i })).not.toBeInTheDocument();
  });
});
