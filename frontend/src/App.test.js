import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

const renderApp = (path = '/') => {
  window.history.pushState({}, '', path);
  return render(<MemoryRouter><App /></MemoryRouter>);
};

test('renders the bilingual travel homepage and changes to Japanese', () => {
  renderApp();
  expect(screen.getByRole('heading', { name: /Discover Sri Lanka,/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /One Island\./ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Small island\./ })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Our Story' })[0]).toHaveAttribute('href', '/about');
  expect(document.querySelector('.header-cta')).toHaveAttribute('href', '/planner');
  expect(screen.queryByRole('heading', { name: /A first idea for your journey/ })).not.toBeInTheDocument();
  expect(document.querySelector('.cursor-grid__canvas')).not.toBeInTheDocument();

  fireEvent.click(screen.getAllByRole('button', { name: '日本語' })[0]);

  expect(screen.getByRole('heading', { name: /スリランカを、/ })).toBeInTheDocument();
  expect(document.documentElement.lang).toBe('ja');
});

test('opens a sample tour itinerary dialog', () => {
  renderApp('/tours');
  fireEvent.click(screen.getAllByRole('button', { name: /View journey/ })[0]);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText('A possible rhythm')).toBeInTheDocument();
});

test('planner destination picker and journey summary stay in the side panel', () => {
  renderApp('/planner');
  const sidePanel = screen.getByRole('complementary');

  fireEvent.change(screen.getByRole('combobox', { name: 'Explore another place' }), { target: { value: 'galle' } });

  expect(within(sidePanel).getByRole('heading', { name: 'Galle' })).toBeInTheDocument();
  expect(within(sidePanel).getByText('00 places')).toBeInTheDocument();
  expect(within(sidePanel).getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('validates, reviews, and completes the inquiry preview without transmitting data', () => {
  renderApp('/contact');
  fireEvent.click(screen.getAllByRole('link', { name: /Plan your journey/i })[0]);

  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  expect(screen.getByText('Please enter your name and a valid email address.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Alex' } });
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'alex@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  expect(screen.getByRole('heading', { name: 'When are you thinking of coming?' })).toBeInTheDocument();

  fireEvent.click(screen.getByLabelText(/My dates are flexible/));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByLabelText('Private vehicle and driver'));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

  expect(screen.getByRole('heading', { name: 'Please review your details.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Finish preview/ }));
  expect(screen.getByRole('heading', { name: 'Thank you for sharing your plans.' })).toBeInTheDocument();
});
