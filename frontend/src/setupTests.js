// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

window.scrollTo = jest.fn();

jest.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: () => null,
  Marker: ({ children }) => <div>{children}</div>,
  Polyline: () => null,
  useMap: () => ({ setView: jest.fn(), fitBounds: jest.fn() }),
}));

jest.mock('leaflet', () => ({
  __esModule: true,
  default: { divIcon: () => ({}) },
}));

jest.mock('react-router-dom', () => ({
  BrowserRouter: ({ children }) => <>{children}</>,
  MemoryRouter: ({ children }) => <>{children}</>,
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>,
  NavLink: ({ children, to, ...props }) => (
    <a href={to} aria-current={globalThis.location.pathname === to ? 'page' : undefined} {...props}>{children}</a>
  ),
  useLocation: () => ({ pathname: globalThis.location.pathname, search: '', hash: '' }),
}));
