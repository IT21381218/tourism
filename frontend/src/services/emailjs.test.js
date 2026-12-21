jest.mock('@emailjs/browser', () => ({ send: jest.fn() }));

const emailjs = require('@emailjs/browser');
const { journeyDestinations, airport } = require('../data/journeyDestinations');
const { buildInquiryTemplateParams, sendJourneyInquiry } = require('./emailjs');

const form = {
  name: 'Yuki Tanaka',
  email: 'yuki@example.jp',
  phone: '+81 90 1234 5678',
  nationality: 'Japan',
  country: 'Japan',
  language: 'ja',
  arrival: '2027-01-01',
  departure: '2027-01-04',
  flexible: false,
  adults: '2',
  children: '1',
  interests: ['文化・歴史', '自然'],
  style: 'オーダーメイドの旅',
  accommodation: '',
  budget: '',
  message: 'A long itinerary please.',
};
const plannerDetails = {
  arrival: form.arrival,
  departure: form.departure,
  adults: '2',
  children: '1',
  infants: '0',
  vehicle: 'sedan',
  style: 'ゆったり',
  requirements: '',
};
const destinations = journeyDestinations.slice(0, 2);
const routeSegments = [
  { from: airport, to: destinations[0], distanceKm: 180.4, durationMinutes: 215 },
  { from: destinations[0], to: destinations[1], distanceKm: 72.6, durationMinutes: 110 },
];

test('builds the exact EmailJS variables with Japanese details, routes, passengers, and itinerary', () => {
  const params = buildInquiryTemplateParams({ form, plannerDetails, destinations, routeSegments, language: 'ja' });

  expect(Object.keys(params)).toEqual([
    'customer_name', 'customer_email', 'customer_phone', 'nationality', 'language',
    'arrival_date', 'departure_date', 'number_of_days', 'adults', 'children',
    'passengers', 'vehicle_type', 'destinations', 'journey_details', 'total_distance',
    'total_driving_time', 'additional_message',
  ]);
  expect(params).toMatchObject({
    customer_name: 'Yuki Tanaka',
    customer_email: 'yuki@example.jp',
    customer_phone: '+81 90 1234 5678',
    nationality: 'Japan',
    language: 'Japanese',
    number_of_days: '4',
    adults: '2',
    children: '1',
    passengers: '3',
    destinations: 'シギリヤ → ダンブッラ',
    total_distance: '253 km',
    total_driving_time: '5時間 25分',
  });
  expect(params.journey_details).toContain('バンダラナイケ国際空港');
  expect(params.journey_details).toContain('日 01');
  expect(params.journey_details).toContain('シギリヤ');
  expect(params.journey_details).toContain('ダンブッラ');
  expect(params.journey_details).toContain('180 km');
  expect(params.journey_details).toContain('253 km');
  expect(params.additional_message).toContain('A long itinerary please.');
});

test('includes every generated day in long itineraries and labels unsupplied routes as unavailable', () => {
  const longForm = { ...form, arrival: '2027-01-01', departure: '2027-02-01', flexible: false };
  const params = buildInquiryTemplateParams({
    form: longForm,
    plannerDetails: { ...plannerDetails, arrival: longForm.arrival, departure: longForm.departure },
    destinations,
    routeSegments: [],
    language: 'en',
  });

  expect(params.number_of_days).toBe('32');
  expect(params.total_distance).toBe('');
  expect(params.total_driving_time).toBe('');
  expect(params.journey_details).toContain('Road distance and driving time are not available.');
  expect(params.journey_details).toContain('Day 32');
  expect(params.journey_details).toContain('Dambulla');
  expect(params.journey_details.length).toBeGreaterThan(4000);
});

test('uses the final inquiry form traveler counts instead of stale planner defaults', () => {
  const params = buildInquiryTemplateParams({
    form: { ...form, adults: '4', children: '2' },
    plannerDetails: { ...plannerDetails, adults: '2', children: '1' },
    destinations: [],
    routeSegments: [],
    language: 'en',
  });

  expect(params).toMatchObject({ adults: '4', children: '2', passengers: '6' });
});

test('sends through EmailJS and rejects when required environment configuration is missing', async () => {
  const saved = {
    serviceId: process.env.REACT_APP_EMAILJS_SERVICE_ID,
    templateId: process.env.REACT_APP_EMAILJS_TEMPLATE_ID,
    publicKey: process.env.REACT_APP_EMAILJS_PUBLIC_KEY,
  };
  const params = buildInquiryTemplateParams({ form, plannerDetails, destinations, routeSegments, language: 'ja' });

  emailjs.send.mockResolvedValueOnce({ status: 200, text: 'OK' });
  await expect(sendJourneyInquiry(params)).resolves.toMatchObject({ status: 200 });
  expect(emailjs.send).toHaveBeenLastCalledWith(
    saved.serviceId,
    saved.templateId,
    params,
    saved.publicKey,
  );

  process.env.REACT_APP_EMAILJS_PUBLIC_KEY = '';
  jest.resetModules();
  const { sendJourneyInquiry: sendWithoutConfig } = require('./emailjs');
  await expect(sendWithoutConfig(params)).rejects.toThrow('Missing EmailJS configuration');
  process.env.REACT_APP_EMAILJS_SERVICE_ID = saved.serviceId;
  process.env.REACT_APP_EMAILJS_TEMPLATE_ID = saved.templateId;
  process.env.REACT_APP_EMAILJS_PUBLIC_KEY = saved.publicKey;
  jest.resetModules();
});

test('does not resolve as successful when EmailJS returns an unsuccessful status', async () => {
  emailjs.send.mockResolvedValueOnce({ status: 400, text: 'Bad request' });
  const params = buildInquiryTemplateParams({ form, plannerDetails, destinations, routeSegments, language: 'en' });
  await expect(sendJourneyInquiry(params)).rejects.toThrow('EmailJS did not accept the inquiry (status 400): Bad request');
});
