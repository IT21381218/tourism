import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { buildInquiryTemplateParams, sendJourneyInquiry } from './services/emailjs';
import App from './App';

jest.mock('./services/emailjs', () => ({
  buildInquiryTemplateParams: jest.fn(({ form }) => ({
    customer_name: form.name,
    customer_email: form.email,
  })),
  sendJourneyInquiry: jest.fn(),
}));

const savedJourneyKey = 'discover-ceylon-journey';
const originalFetch = global.fetch;
const seedCompleteJourney = () => {
  localStorage.setItem(savedJourneyKey, JSON.stringify({
    selected: ['galle'],
    details: {
      arrival: '2027-01-01',
      departure: '2027-01-03',
      adults: '2',
      children: '0',
      infants: '0',
      vehicle: 'sedan',
      style: 'Balanced',
      requirements: 'Avoid rushed days',
    },
    step: 4,
  }));
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.removeItem(savedJourneyKey);
  global.fetch = jest.fn(() => new Promise(() => {}));
  sendJourneyInquiry.mockResolvedValue({ status: 200 });
});

afterEach(() => {
  if (originalFetch) global.fetch = originalFetch;
  else delete global.fetch;
});

const renderApp = (path = '/') => {
  window.history.pushState({}, '', path);
  return render(<MemoryRouter><App /></MemoryRouter>);
};

const renderContactWithPlan = () => {
  seedCompleteJourney();
  return renderApp('/contact');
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

test('hides the standalone contact link from the main navigation', () => {
  renderApp('/');
  const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
  expect(within(navigation).queryByRole('link', { name: 'Contact' })).not.toBeInTheDocument();
  within(navigation).getAllByRole('link', { name: 'Plan your journey' })
    .forEach((link) => expect(link).toHaveAttribute('href', '/planner'));
});

test('requires a completed journey plan before showing the contact form', async () => {
  renderApp('/contact');

  expect(await screen.findByRole('heading', { name: 'Plan your journey first.' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'A quick look at your plan.' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Start planning' })).toHaveAttribute('href', '/planner');
});

test('shows the saved journey details at the top of the inquiry page', async () => {
  renderContactWithPlan();

  expect(await screen.findByRole('heading', { name: 'A quick look at your plan.' })).toBeInTheDocument();
  expect(screen.getByText(/Bandaranaike International Airport.*Galle/)).toBeInTheDocument();
  expect(screen.getByText('2027-01-01 – 2027-01-03')).toBeInTheDocument();
  expect(screen.getByText('Private Sedan')).toBeInTheDocument();
  expect(screen.getByText('Avoid rushed days')).toBeInTheDocument();
  expect(document.querySelector('.contact-cta')).not.toBeInTheDocument();
});

test('keeps focus in the contact inputs while typing', async () => {
  renderContactWithPlan();
  await screen.findByRole('heading', { name: 'A quick look at your plan.' });

  const nameInput = screen.getByLabelText(/Full name/);
  await userEvent.type(nameInput, 'Alex');

  expect(nameInput).toHaveValue('Alex');
  expect(nameInput).toHaveFocus();
});

test('opens a sample tour itinerary dialog', () => {
  renderApp('/tours');
  fireEvent.click(screen.getAllByRole('button', { name: /View journey/ })[0]);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText('A possible rhythm')).toBeInTheDocument();
});

test('shows WhatsApp contact buttons with the configured number in both languages', async () => {
  renderContactWithPlan();
  await screen.findByRole('heading', { name: 'A quick look at your plan.' });
  const contactButton = screen.getByRole('link', { name: 'Contact us on WhatsApp' });
  expect(contactButton).toHaveAttribute('href', expect.stringContaining('https://wa.me/94714777848'));
  expect(screen.getByRole('link', { name: 'Chat with us on WhatsApp' })).toHaveAttribute('href', contactButton.getAttribute('href'));

  fireEvent.click(screen.getAllByRole('button', { name: '日本語' })[0]);
  const japaneseWhatsAppLinks = screen.getAllByRole('link', { name: 'WhatsAppでお問い合わせ' });
  expect(japaneseWhatsAppLinks).toHaveLength(2);
  japaneseWhatsAppLinks.forEach((link) => expect(link).toHaveAttribute('href', expect.stringContaining('https://wa.me/94714777848')));
});

test('planner destination picker and journey summary stay in the side panel', () => {
  renderApp('/planner');
  const sidePanel = screen.getByRole('complementary');

  fireEvent.change(screen.getByRole('combobox', { name: 'Explore another place' }), { target: { value: 'galle' } });

  expect(within(sidePanel).getByRole('heading', { name: 'Galle' })).toBeInTheDocument();
  expect(within(sidePanel).getByText('00 places')).toBeInTheDocument();
  expect(within(sidePanel).getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('blocks planner progression until destinations and required journey details are complete', () => {
  renderApp('/planner');
  const nextButton = screen.getByRole('button', { name: 'Next' });
  expect(nextButton).toBeDisabled();
  expect(screen.getByRole('button', { name: /Arrange route/ })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Add to my journey' }));
  expect(nextButton).toBeEnabled();
  fireEvent.click(nextButton);
  expect(screen.getByRole('heading', { name: 'Arrange your route.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));

  expect(screen.getByRole('heading', { name: 'Choose travel details.' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Arrival date/), { target: { value: '2027-01-01' } });
  fireEvent.change(screen.getByLabelText(/Departure date/), { target: { value: '2027-01-03' } });
  fireEvent.change(screen.getByLabelText(/Travel style/), { target: { value: 'Balanced' } });
  fireEvent.click(screen.getByRole('button', { name: /Private Sedan/ }));
  expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('heading', { name: 'Your suggested itinerary.' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Continue to inquiry' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to inquiry' }));
  expect(screen.getByRole('link', { name: 'Continue to inquiry form' })).toHaveAttribute('href', '/contact');
});

test('validates, reviews, and sends the customer inquiry', async () => {
  renderContactWithPlan();
  await screen.findByRole('heading', { name: 'A quick look at your plan.' });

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
  fireEvent.click(screen.getByRole('button', { name: /Send My Journey/ }));
  expect(await screen.findByRole('heading', { name: 'Your journey inquiry has been sent successfully!' })).toBeInTheDocument();
  expect(buildInquiryTemplateParams).toHaveBeenCalled();
  expect(sendJourneyInquiry).toHaveBeenCalledTimes(1);
});

test('requires a children count before continuing from the traveler step', () => {
  renderContactWithPlan();
  fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Alex' } });
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'alex@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByLabelText(/My dates are flexible/));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

  expect(screen.getByRole('heading', { name: 'Who will join the journey?' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Children/), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

  expect(screen.getByText('Enter at least one adult and a children count from 0 to 30.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Who will join the journey?' })).toBeInTheDocument();
  expect(sendJourneyInquiry).not.toHaveBeenCalled();
});

test('keeps form data after a send error and retries the same inquiry', async () => {
  sendJourneyInquiry
    .mockRejectedValueOnce(new Error('Network error'))
    .mockResolvedValueOnce({ status: 200 });
  renderContactWithPlan();
  fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Alex' } });
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'alex@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByLabelText(/My dates are flexible/));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByLabelText('Private vehicle and driver'));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

  fireEvent.click(screen.getByRole('button', { name: /Send My Journey/ }));
  expect(await screen.findByRole('heading', { name: 'Unable to send your inquiry.' })).toBeInTheDocument();
  expect(screen.getByText('Network error')).toBeInTheDocument();
  expect(screen.getByText('Alex')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Your journey inquiry has been sent successfully!' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
  expect(await screen.findByRole('heading', { name: 'Your journey inquiry has been sent successfully!' })).toBeInTheDocument();
  expect(sendJourneyInquiry).toHaveBeenCalledTimes(2);
});

test('prevents duplicate submissions while EmailJS is pending', async () => {
  let resolveSend;
  sendJourneyInquiry.mockImplementation(() => new Promise((resolve) => { resolveSend = resolve; }));
  renderContactWithPlan();
  fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Alex' } });
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: 'alex@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByLabelText(/My dates are flexible/));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByLabelText('Private vehicle and driver'));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

  const submitButton = screen.getByRole('button', { name: /Send My Journey/ });
  fireEvent.click(submitButton);
  fireEvent.click(submitButton);
  expect(sendJourneyInquiry).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Sending your journey inquiry...' })).toBeDisabled();

  await act(async () => resolveSend({ status: 200 }));
  expect(await screen.findByRole('heading', { name: 'Your journey inquiry has been sent successfully!' })).toBeInTheDocument();
});
