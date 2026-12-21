import emailjs from '@emailjs/browser';
import { vehicles } from '../data/vehicles';

const emailJsConfig = {
  serviceId: process.env.REACT_APP_EMAILJS_SERVICE_ID,
  templateId: process.env.REACT_APP_EMAILJS_TEMPLATE_ID,
  publicKey: process.env.REACT_APP_EMAILJS_PUBLIC_KEY,
};

const formatDuration = (minutes, japanese) => {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = Math.round(minutes % 60);
  if (!hours) return japanese ? `${remainingMinutes}分` : `${remainingMinutes} min`;
  return japanese
    ? `${hours}時間${remainingMinutes ? ` ${remainingMinutes}分` : ''}`
    : `${hours} hr${remainingMinutes ? ` ${remainingMinutes} min` : ''}`;
};

const formatDate = (date, japanese) => date
  ? date.toLocaleDateString(japanese ? 'ja-JP' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  : japanese ? '日程未定' : 'Dates flexible';

export function buildInquiryTemplateParams({ form, plannerDetails, destinations, routeSegments, language }) {
  const japanese = language === 'ja';
  const arrival = form.flexible ? '' : form.arrival || plannerDetails.arrival;
  const departure = form.flexible ? '' : form.departure || plannerDetails.departure;
  const startDate = arrival ? new Date(`${arrival}T00:00:00`) : null;
  const endDate = departure ? new Date(`${departure}T00:00:00`) : null;
  const travelDays = startDate && endDate && endDate >= startDate
    ? Math.max(1, Math.round((endDate - startDate) / 86400000) + 1)
    : destinations.length ? Math.max(destinations.length, 3) : 1;
  const totalDistance = routeSegments.reduce((sum, segment) => sum + segment.distanceKm, 0);
  const totalMinutes = routeSegments.reduce((sum, segment) => sum + segment.durationMinutes, 0);
  const dayDetails = Array.from({ length: travelDays }, (_, dayIndex) => {
    const segmentStart = Math.floor(dayIndex * routeSegments.length / travelDays);
    const segmentEnd = Math.floor((dayIndex + 1) * routeSegments.length / travelDays);
    const daySegments = routeSegments.slice(segmentStart, segmentEnd);
    const destination = destinations[dayIndex];
    const date = startDate ? new Date(startDate.getTime() + dayIndex * 86400000) : null;
    const dayDistance = daySegments.reduce((sum, segment) => sum + segment.distanceKm, 0);
    const dayMinutes = daySegments.reduce((sum, segment) => sum + segment.durationMinutes, 0);
    const destinationName = destination
      ? japanese ? destination.nameJa : destination.name
      : japanese ? '移動または自由時間' : 'Transfer or flexible time';
    const segments = daySegments.map((segment) => {
      const from = japanese ? segment.from.nameJa : segment.from.name;
      const to = japanese ? segment.to.nameJa : segment.to.name;
      return `  ${from} → ${to}: ${segment.distanceKm.toFixed(0)} km, ${formatDuration(segment.durationMinutes, japanese)}`;
    });

    return [
      `${japanese ? '日' : 'Day'} ${String(dayIndex + 1).padStart(2, '0')} — ${formatDate(date, japanese)} — ${destinationName}`,
      ...segments,
      `${japanese ? '  当日の合計' : '  Daily total'}: ${dayDistance.toFixed(0)} km, ${formatDuration(dayMinutes, japanese)}`,
      destination && `${japanese ? '  おすすめ滞在時間' : '  Suggested visit'}: ${japanese ? destination.durationJa : destination.duration}`,
      japanese ? '  朝食休憩、昼食45分、約20分の休憩を含む提案です。' : '  Suggested rhythm includes a breakfast stop, 45-minute lunch and 20-minute rest break.',
      dayIndex === travelDays - 1 && (japanese ? '  宿泊エリアの提案であり、予約はしていません。' : '  Suggested overnight area only; no accommodation is booked.'),
    ].filter(Boolean).join('\n');
  });
  const destinationNames = destinations.map((destination) => japanese ? destination.nameJa : destination.name);
  const freeformDestinations = (form.destinations || '').trim();
  const selectedVehicle = vehicles.find((item) => item.id === plannerDetails.vehicle);
  const vehicle = selectedVehicle
    ? [
      japanese ? selectedVehicle.nameJa : selectedVehicle.name,
      selectedVehicle.capacity && `${selectedVehicle.capacity} ${japanese ? '名' : 'passengers'}`,
      selectedVehicle.luggage && `${selectedVehicle.luggage} ${japanese ? '個の荷物' : 'luggage items'}`,
      japanese ? selectedVehicle.descriptionJa : selectedVehicle.description,
      japanese ? selectedVehicle.availabilityJa : selectedVehicle.availability,
    ].filter(Boolean).join(' — ')
    : plannerDetails.vehicle || '';
  const passengerCount = Number(form.adults || 0)
    + Number(form.children || 0)
    + Number(plannerDetails.infants || 0);
  const additionalDetails = [
    form.country && `${japanese ? '居住国' : 'Country of residence'}: ${form.country}`,
    form.interests.length && `${japanese ? '興味・関心' : 'Interests'}: ${form.interests.join(', ')}`,
    form.style && `${japanese ? '旅行スタイル' : 'Travel style'}: ${form.style}`,
    form.accommodation && `${japanese ? '宿泊施設の希望' : 'Accommodation preference'}: ${form.accommodation}`,
    form.budget && `${japanese ? '予算' : 'Budget'}: ${form.budget}`,
    plannerDetails.style && `${japanese ? '旅のペース' : 'Journey pace'}: ${plannerDetails.style}`,
    plannerDetails.requirements && `${japanese ? '追加のご要望' : 'Additional requirements'}: ${plannerDetails.requirements}`,
    form.message && `${japanese ? 'メッセージ' : 'Message'}: ${form.message}`,
  ].filter(Boolean);

  return {
    customer_name: form.name.trim(),
    customer_email: form.email.trim(),
    customer_phone: form.phone.trim(),
    nationality: form.nationality.trim(),
    language: japanese ? 'Japanese' : 'English',
    arrival_date: form.flexible ? 'Flexible' : arrival,
    departure_date: form.flexible ? 'Flexible' : departure,
    number_of_days: String(travelDays),
    adults: String(form.adults || ''),
    children: String(form.children || '0'),
    passengers: String(passengerCount),
    vehicle_type: vehicle,
    destinations: destinationNames.join(' → ') || freeformDestinations,
    journey_details: [
      `${japanese ? '出発地' : 'Origin'}: ${japanese ? 'バンダラナイケ国際空港 (CMB)' : 'Bandaranaike International Airport (CMB)'}`,
      `${japanese ? '選択した訪問地' : 'Selected destinations'}: ${destinationNames.join(' → ') || freeformDestinations}`,
      routeSegments.length
        ? `${japanese ? 'ルート合計' : 'Route total'}: ${totalDistance.toFixed(0)} km, ${formatDuration(totalMinutes, japanese)}`
        : japanese ? '道路距離・走行時間は取得できていません。' : 'Road distance and driving time are not available.',
      '',
      ...dayDetails,
    ].join('\n'),
    total_distance: routeSegments.length ? `${totalDistance.toFixed(0)} km` : '',
    total_driving_time: routeSegments.length ? formatDuration(totalMinutes, japanese) : '',
    additional_message: additionalDetails.join('\n'),
  };
}

export async function sendJourneyInquiry(templateParams) {
  const missingConfig = Object.entries(emailJsConfig)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missingConfig.length) {
    throw new Error(`Missing EmailJS configuration: ${missingConfig.join(', ')}`);
  }
  if (!templateParams.customer_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(templateParams.customer_email)) {
    throw new Error('A customer name and valid email address are required.');
  }

  const response = await emailjs.send(
    emailJsConfig.serviceId,
    emailJsConfig.templateId,
    templateParams,
    emailJsConfig.publicKey,
  );
  if (!response || !Number.isFinite(response.status) || response.status < 200 || response.status >= 300) {
    const status = response && Number.isFinite(response.status) ? ` (status ${response.status})` : '';
    const details = response && response.text ? `: ${response.text}` : '';
    throw new Error(`EmailJS did not accept the inquiry${status}${details}`);
  }
  return response;
}

