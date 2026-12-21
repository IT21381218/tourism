import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './App.css';
import { business } from './config/business';
import { destinations, experiences, galleryImages, tours } from './data/content';
import { airport, journeyDestinations } from './data/journeyDestinations';
import { vehicles } from './data/vehicles';
import { copy } from './i18n/translations';
import { buildInquiryTemplateParams, sendJourneyInquiry } from './services/emailjs';

const imageUrl = (id, width = 1200) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

const getErrorMessage = (error) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    if ('text' in error && typeof error.text === 'string') return error.text;
    if ('message' in error && typeof error.message === 'string') return error.message;
  }
  return '';
};

const hasValidJourneyDetails = (details) => {
  if (!details) return false;
  const adults = Number(details.adults);
  const children = Number(details.children);
  const infants = Number(details.infants);
  const hasValue = (value) => value !== undefined && value !== null && String(value).trim() !== '';

  return Boolean(details.arrival && details.departure && details.departure >= details.arrival)
    && [details.adults, details.children, details.infants].every(hasValue)
    && Number.isInteger(adults) && adults >= 1 && adults <= 30
    && Number.isInteger(children) && children >= 0 && children <= 30
    && Number.isInteger(infants) && infants >= 0 && infants <= 30
    && vehicles.some((vehicle) => vehicle.id === details.vehicle)
    && Boolean(details.style);
};

const formatJourneyDuration = (minutes, language) => {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = Math.round(minutes % 60);
  if (!hours) return language === 'ja' ? `${remainingMinutes}分` : `${remainingMinutes} min`;
  if (language === 'ja') return `${hours}時間${remainingMinutes ? `${remainingMinutes}分` : ''}`;
  return `${hours} hr${remainingMinutes ? ` ${remainingMinutes} min` : ''}`;
};

function Icon({ name, size = 20 }) {
  const paths = {
    arrow: <><path d="M4 12h15" /><path d="m13 5 7 7-7 7" /></>,
    menu: <><path d="M3 6h18" /><path d="M3 12h18" /><path d="M3 18h18" /></>,
    close: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    leaf: <><path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z" /><path d="M4 21c3-5 7-8 12-11" /></>,
    compass: <><circle cx="12" cy="12" r="9" /><path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1Z" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    warning: <><path d="M12 3 2.8 19h18.4L12 3Z" /><path d="M12 9v4" /><path d="M12 16h.01" /></>,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

function App() {
  const location = useLocation();
  const pageFromPath = location.pathname === '/' ? 'home' : location.pathname.slice(1).split('/')[0];
  const page = ['home', 'about', 'destinations', 'tours', 'experiences', 'journal', 'gallery', 'planner', 'contact'].includes(pageFromPath)
    ? pageFromPath
    : 'home';
  const [language, setLanguage] = useState('en');
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [activeTour, setActiveTour] = useState(null);
  const [activeImage, setActiveImage] = useState(null);
  const [validationRequested, setValidationRequested] = useState(false);
  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [submissionError, setSubmissionError] = useState('');
  const submissionLock = useRef(false);
  const [selectedJourney, setSelectedJourney] = useState([]);
  const [activeDestination, setActiveDestination] = useState(journeyDestinations[0].id);
  const [plannerStep, setPlannerStep] = useState(0);
  const [journeyHydrated, setJourneyHydrated] = useState(false);
  const [routeSegments, setRouteSegments] = useState([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [routeRetry, setRouteRetry] = useState(0);
  const [plannerDetails, setPlannerDetails] = useState({
    arrival: '', departure: '', adults: '2', children: '0', infants: '0',
    vehicle: '', style: '', requirements: '',
  });
  const [form, setForm] = useState({
    name: '', email: '', phone: '', nationality: '', country: '', language: 'en', arrival: '', departure: '',
    flexible: false, adults: '2', children: '0', interests: [], style: '',
    destinations: '', accommodation: '', budget: '', message: '',
  });

  const t = copy[language];
  const nav = [
    ['about', t.nav.about],
    ['destinations', t.nav.destinations],
    ['tours', t.nav.tours],
    ['experiences', t.nav.experiences],
    ['journal', t.nav.journal],
    ['gallery', t.nav.gallery],
    ['planner', language === 'ja' ? '旅程を作る' : 'Plan your journey'],
  ];
  const plannedDestinations = selectedJourney
    .map((id) => journeyDestinations.find((destination) => destination.id === id))
    .filter(Boolean);
  const isCompleteJourneyPlan = journeyHydrated
    && plannedDestinations.length > 0
    && hasValidJourneyDetails(plannerDetails);
  const plannedVehicle = vehicles.find((vehicle) => vehicle.id === plannerDetails.vehicle);
  const plannedDistance = routeSegments.reduce((sum, segment) => sum + segment.distanceKm, 0);
  const plannedDrivingMinutes = routeSegments.reduce((sum, segment) => sum + segment.durationMinutes, 0);

  useEffect(() => {
    let previousScrollY = window.scrollY;
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      setScrolled(currentScrollY > 24);
      if (menuOpen || currentScrollY < 90) {
        setNavHidden(false);
      } else if (currentScrollY > previousScrollY + 4) {
        setNavHidden(true);
      } else if (currentScrollY < previousScrollY - 4) {
        setNavHidden(false);
      }

      const reduceMotion = window.matchMedia
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const parallaxOffset = page === 'home' && !reduceMotion ? Math.min(currentScrollY * 0.16, 110) : 0;
      document.documentElement.style.setProperty('--home-parallax', `${parallaxOffset}px`);
      previousScrollY = currentScrollY;
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [menuOpen, page]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setScrolled(false);
    setNavHidden(false);
    document.documentElement.style.setProperty('--home-parallax', '0px');
  }, [location.pathname]);

  useEffect(() => {
    document.documentElement.lang = language === 'ja' ? 'ja' : 'en';
    document.title = t.seo.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.seo.description);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', t.seo.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', t.seo.description);
  }, [language, t.seo.description, t.seo.title]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discover-ceylon-journey') || 'null');
      if (saved) {
        setSelectedJourney(Array.isArray(saved.selected) ? saved.selected : []);
        setPlannerDetails(saved.details || {
          arrival: '', departure: '', adults: '2', children: '0', infants: '0',
          vehicle: '', style: '', requirements: '',
        });
        setPlannerStep(Number(saved.step) || 0);
      }
    } catch (_) {
      localStorage.removeItem('discover-ceylon-journey');
    } finally {
      setJourneyHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!journeyHydrated) return;
    localStorage.setItem('discover-ceylon-journey', JSON.stringify({
      selected: selectedJourney,
      details: plannerDetails,
      step: plannerStep,
    }));
  }, [journeyHydrated, selectedJourney, plannerDetails, plannerStep]);

  useEffect(() => {
    const selectedNames = selectedJourney
      .map((id) => journeyDestinations.find((item) => item.id === id))
      .filter(Boolean)
      .map((item) => language === 'ja' ? item.nameJa : item.name)
      .join(', ');
    setForm((current) => ({
      ...current,
      arrival: plannerDetails.arrival || current.arrival,
      departure: plannerDetails.departure || current.departure,
      adults: plannerDetails.adults || current.adults,
      children: plannerDetails.children || current.children,
      destinations: selectedNames || current.destinations,
      message: plannerDetails.requirements || current.message,
    }));
  }, [selectedJourney, plannerDetails, language]);

  useEffect(() => {
    const calculateRoute = async () => {
      if (!selectedJourney.length) {
        setRouteSegments([]);
        setRouteError('');
        return;
      }
      setRouteLoading(true);
      setRouteError('');
      const points = [
        airport,
        ...selectedJourney.map((id) => journeyDestinations.find((item) => item.id === id)).filter(Boolean),
      ];
      const baseUrl = process.env.REACT_APP_ROUTING_API_URL || 'https://router.project-osrm.org';
      try {
        const segments = await Promise.all(points.slice(0, -1).map(async (start, index) => {
          const end = points[index + 1];
          const response = await fetch(
            `${baseUrl}/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson&steps=false`
          );
          if (!response.ok) throw new Error(`Routing request failed (${response.status})`);
          const data = await response.json();
          if (!data.routes?.[0]) throw new Error('No route returned');
          return {
            from: start,
            to: end,
            distanceKm: data.routes[0].distance / 1000,
            durationMinutes: data.routes[0].duration / 60,
            geometry: data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]),
          };
        }));
        setRouteSegments(segments);
      } catch (_) {
        setRouteSegments([]);
        setRouteError(language === 'ja'
          ? '道路ルートを取得できませんでした。インターネット接続を確認して再試行してください。'
          : 'We could not calculate the road route. Check your connection and try again.');
      } finally {
        setRouteLoading(false);
      }
    };
    calculateRoute();
  }, [selectedJourney, language, routeRetry]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setActiveTour(null);
        setActiveImage(null);
        setMenuOpen(false);
      }
      if (activeImage !== null && event.key === 'ArrowRight') {
        setActiveImage((activeImage + 1) % galleryImages.length);
      }
      if (activeImage !== null && event.key === 'ArrowLeft') {
        setActiveImage((activeImage - 1 + galleryImages.length) % galleryImages.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeImage]);

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleInterest = (interest) => {
    setForm((current) => ({
      ...current,
      interests: current.interests.includes(interest)
        ? current.interests.filter((item) => item !== interest)
        : [...current.interests, interest],
    }));
  };
  const hasValidTravelerCounts = () => {
    const adults = Number(form.adults);
    const children = Number(form.children);
    return Boolean(form.adults.trim() && form.children.trim())
      && Number.isInteger(adults) && adults >= 1 && adults <= 30
      && Number.isInteger(children) && children >= 0 && children <= 30;
  };
  const validateStep = () => {
    if (step === 0) return Boolean(form.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email));
    if (step === 1) return form.flexible || Boolean(form.arrival && form.departure && form.departure >= form.arrival);
    if (step === 2) return hasValidTravelerCounts();
    if (step === 4) return Boolean(form.style);
    return true;
  };
  const nextStep = (event) => {
    event.preventDefault();
    if (!validateStep()) {
      setValidationRequested(true);
      return;
    }
    setValidationRequested(false);
    setStep((current) => Math.min(current + 1, 6));
  };
  const changeLanguage = (nextLanguage) => {
    setLanguage(nextLanguage);
    updateForm('language', nextLanguage);
  };
  const submitInquiry = async (event) => {
    event.preventDefault();
    if (submissionLock.current) return;

    const invalidStep = !form.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
      ? 0
      : !form.flexible && (!form.arrival || !form.departure || form.departure < form.arrival)
        ? 1
        : !hasValidTravelerCounts()
          ? 2
          : !form.style ? 4 : -1;
    if (invalidStep >= 0) {
      setStep(invalidStep);
      setValidationRequested(true);
      return;
    }

    submissionLock.current = true;
    setIsSending(true);
    setSubmissionError('');
    try {
      const templateParams = buildInquiryTemplateParams({
        form,
        plannerDetails,
        destinations: selectedJourney
          .map((id) => journeyDestinations.find((destination) => destination.id === id))
          .filter(Boolean),
        routeSegments,
        language: form.language,
      });
      await sendJourneyInquiry(templateParams);
      setSubmitted(true);
    } catch (error) {
      console.error('Journey inquiry email failed:', error);
      setSubmissionError(getErrorMessage(error));
    } finally {
      submissionLock.current = false;
      setIsSending(false);
    }
  };

  return (
    <div className="site-shell">
      <header className={`site-header ${scrolled ? 'is-scrolled' : ''} ${page === 'home' && !scrolled ? 'home-is-top' : ''} ${navHidden && !menuOpen ? 'is-hidden' : ''} ${menuOpen ? 'menu-is-open' : ''}`}>
        <Link className="wordmark" to="/" onClick={() => setMenuOpen(false)} aria-label={`${business.brand} home`}>
          <img src={`${process.env.PUBLIC_URL}/Logo.png`} alt={business.brand} />
        </Link>
        <nav className={`main-nav ${menuOpen ? 'is-open' : ''}`} aria-label={t.navLabel}>
          {nav.map(([id, label]) => (
            <NavLink key={id} to={`/${id}`} onClick={() => setMenuOpen(false)}>{label}</NavLink>
          ))}
          <div className="mobile-language">
            <LanguageSwitch language={language} onChange={changeLanguage} />
          </div>
          <Link className="mobile-cta" to="/planner" onClick={() => setMenuOpen(false)}>{t.planJourney}</Link>
        </nav>
        <div className="header-actions">
          <LanguageSwitch language={language} onChange={changeLanguage} />
          <Link className="button button-dark header-cta" to="/planner">{t.planJourney}</Link>
        </div>
        <button className="menu-toggle" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? t.closeMenu : t.openMenu} aria-expanded={menuOpen}>
          <Icon name={menuOpen ? 'close' : 'menu'} />
        </button>
      </header>

      <main className="route-page" data-page={page}>
        {page === 'home' && (
        <section className="hero" id="home">
          <div className="hero-image" role="img" aria-label={t.heroImageAlt} />
          <div className="hero-shade" />
          <div className="hero-grid">
            <div className="hero-content">
              <p className="eyebrow eyebrow-light">{t.hero.kicker}</p>
              <h1>{t.hero.titleLineOne}<br />{t.hero.titleLineTwo}</h1>
              <p className="hero-copy">{t.hero.description}</p>
              <div className="hero-actions">
                <Link className="button button-light" to="/tours">{t.hero.explore}<Icon name="arrow" size={17} /></Link>
                <Link className="text-link text-link-light" to="/planner">{t.hero.plan}<span aria-hidden="true">↗</span></Link>
              </div>
            </div>
            <div className="hero-caption"><span>{t.hero.caption}</span><span>06° 55' N&nbsp; 79° 51' E</span></div>
            <Link className="scroll-cue" to="/about"><span />{t.scroll}</Link>
          </div>
        </section>
        )}

        {page === 'home' && (
          <>
            <section className="home-intro section-wrap">
              <div className="home-intro-kicker">
                <p className="eyebrow">{t.intro.kicker}</p>
                <span>01 / 03</span>
              </div>
              <div className="home-intro-content">
                <div className="home-intro-image">
                  <img src={imageUrl('photo-1500530855697-b586d89ba3ee', 1100)} alt={t.intro.imageAlt} loading="lazy" />
                  <span>{t.intro.imageNote}</span>
                </div>
                <div className="home-intro-copy">
                  <h2>{t.intro.titleOne}<br /><em>{t.intro.titleTwo}</em></h2>
                  <p>{t.intro.description}</p>
                  <p>{t.intro.localNote}</p>
                  <Link className="text-link" to="/about">{t.intro.link}<Icon name="arrow" size={17} /></Link>
                </div>
              </div>
            </section>

            <section className="home-discover section-wrap section-beige">
              <div className="section-heading">
                <div><p className="eyebrow">{t.destinations.kicker}</p><h2>{t.destinations.title}</h2></div>
                <p className="section-lead">{t.destinations.description}</p>
              </div>
              <div className="home-discover-grid">
                {destinations.slice(0, 3).map((destination, index) => {
                  const card = t.destinationCards[destination.id];
                  return (
                    <Link className="home-discover-card" to="/destinations" key={destination.id}>
                      <img src={imageUrl(destination.image, 900)} alt={card.alt} loading="lazy" />
                      <span className="home-discover-number">0{index + 1}</span>
                      <span className="home-discover-shade" />
                      <span className="home-discover-copy"><small>{card.region}</small><strong>{card.title}</strong><span>{card.description}</span></span>
                      <span className="home-discover-arrow"><Icon name="arrow" size={18} /></span>
                    </Link>
                  );
                })}
              </div>
              <div className="home-section-link"><Link className="text-link" to="/destinations">{t.destinations.explore}<Icon name="arrow" size={17} /></Link></div>
            </section>

            <section className="home-private section-wrap">
              <div className="home-private-image"><img src={imageUrl('photo-1516026672322-bc52d61a55d5', 1200)} alt={t.privateTour.imageAlt} loading="lazy" /></div>
              <div className="home-private-copy">
                <p className="eyebrow">{t.privateTour.kicker}</p>
                <h2>{t.privateTour.titleOne}<br /><em>{t.privateTour.titleTwo}</em></h2>
                <p>{t.privateTour.description}</p>
                <ul>{t.privateTour.benefits.slice(0, 3).map((benefit, index) => <li key={benefit}><span>0{index + 1}</span>{benefit}</li>)}</ul>
                <Link className="text-link" to="/about">{t.privateTour.link}<Icon name="arrow" size={17} /></Link>
              </div>
            </section>

            <section className="home-experiences section-wrap section-beige">
              <div className="section-heading">
                <div><p className="eyebrow">{t.experiences.kicker}</p><h2>{t.experiences.title}</h2></div>
                <p className="section-lead">{t.experiences.description}</p>
              </div>
              <div className="home-experience-grid">
                {experiences.slice(0, 3).map((experience, index) => (
                  <Link className="home-experience-card" to="/experiences" key={experience.id}>
                    <img src={imageUrl(experience.image, 850)} alt={t.experienceCards[experience.id].alt} loading="lazy" />
                    <span>0{index + 1}</span><strong>{t.experienceCards[experience.id].title}</strong>
                  </Link>
                ))}
              </div>
              <div className="home-section-link"><Link className="text-link" to="/experiences">{t.nav.experiences}<Icon name="arrow" size={17} /></Link></div>
            </section>

            <section className="home-planner-cta">
              <div><p className="eyebrow eyebrow-light">{language === 'ja' ? 'あなただけの島の旅を' : 'YOUR ISLAND, YOUR WAY'}</p><h2>{t.inspiration.titleOne}<br /><em>{t.inspiration.titleTwo}</em></h2></div>
              <Link className="button button-light" to="/planner">{t.planJourney}<Icon name="arrow" size={17} /></Link>
            </section>
          </>
        )}

        {page === 'about' && (
        <section className="intro section-wrap" id="about">
          <div className="intro-top">
            <p className="eyebrow">{t.intro.kicker}</p>
            <h2>{t.intro.titleOne}<br /><em>{t.intro.titleTwo}</em></h2>
          </div>
          <div className="intro-bottom">
            <div className="intro-image image-frame">
              <img src={imageUrl('photo-1500530855697-b586d89ba3ee')} alt={t.intro.imageAlt} loading="lazy" />
              <span className="image-note">{t.intro.imageNote}</span>
            </div>
            <div className="intro-text">
              <p>{t.intro.description}</p>
              <p>{t.intro.localNote}</p>
              <Link className="text-link" to="/about">{t.intro.link}<Icon name="arrow" size={17} /></Link>
              <div className="intro-coordinate">AN ISLAND OF MANY WORLDS<br />7° 52' N&nbsp; 80° 46' E</div>
            </div>
          </div>
        </section>
        )}

        {page === 'destinations' && (
        <section className="diversity section-wrap section-beige" id="destinations">
          <div className="section-heading">
            <div><p className="eyebrow">{t.destinations.kicker}</p><h2>{t.destinations.title}</h2></div>
            <p className="section-lead">{t.destinations.description}</p>
          </div>
          <div className="destination-grid">
            {destinations.map((destination, index) => (
              <Link className={`destination-card destination-card-${index + 1}`} to="/planner" key={destination.id}>
                <img src={imageUrl(destination.image, 900)} alt={t.destinationCards[destination.id].alt} loading="lazy" />
                <span className="destination-shade" />
                <span className="destination-index">0{index + 1}</span>
                <span className="destination-copy">
                  <small>{t.destinationCards[destination.id].region}</small>
                  <strong>{t.destinationCards[destination.id].title}</strong>
                  <span>{t.destinationCards[destination.id].description}</span>
                </span>
                <span className="destination-arrow"><Icon name="arrow" size={18} /></span>
              </Link>
            ))}
          </div>
          <div className="center-link"><Link className="text-link" to="/planner">{t.destinations.explore}<Icon name="arrow" size={17} /></Link></div>
        </section>
        )}

        {page === 'tours' && (
        <section className="tours section-wrap" id="tours">
          <div className="section-heading">
            <div><p className="eyebrow">{t.tours.kicker}</p><h2>{t.tours.title}</h2></div>
            <p className="section-lead">{t.tours.description}</p>
          </div>
          <div className="tour-grid">
            {tours.map((tour, index) => {
              const details = t.tours.tourCards[tour.id];
              return (
                <article className={`tour-card tour-card-${index + 1}`} key={tour.id}>
                  <button className="tour-image" onClick={() => setActiveTour(tour.id)} aria-label={`${t.tours.viewJourney}: ${details.title}`}>
                    <img src={imageUrl(tour.image, 1000)} alt={details.alt} loading="lazy" />
                    <span className="tour-number">0{index + 1}</span>
                    <span className="tour-duration">{details.duration}</span>
                  </button>
                  <div className="tour-info">
                    <h3>{details.title}</h3>
                    <p>{details.description}</p>
                    <div className="tour-tags">{details.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                    <div className="tour-links">
                      <button className="text-link" onClick={() => setActiveTour(tour.id)}>{t.tours.viewJourney}<Icon name="arrow" size={16} /></button>
                      <Link to="/planner">{t.tours.requestQuote}</Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="pricing-note">{t.tours.pricingNote}</p>
        </section>
        )}

        {page === 'about' && (
        <section className="private-experience">
          <div className="private-image"><img src={imageUrl('photo-1516026672322-bc52d61a55d5')} alt={t.privateTour.imageAlt} loading="lazy" /></div>
          <div className="private-copy">
            <p className="eyebrow eyebrow-light">{t.privateTour.kicker}</p>
            <h2>{t.privateTour.titleOne}<br /><em>{t.privateTour.titleTwo}</em></h2>
            <p className="private-description">{t.privateTour.description}</p>
            <ul className="private-list">
              {t.privateTour.benefits.map((benefit, index) => <li key={benefit}><span>0{index + 1}</span>{benefit}</li>)}
            </ul>
            <Link className="text-link text-link-light" to="/planner">{t.privateTour.link}<Icon name="arrow" size={17} /></Link>
          </div>
        </section>
        )}

        {page === 'experiences' && (
        <section className="experiences section-wrap" id="experiences">
          <div className="section-heading">
            <div><p className="eyebrow">{t.experiences.kicker}</p><h2>{t.experiences.title}</h2></div>
            <p className="section-lead">{t.experiences.description}</p>
          </div>
          <div className="experience-grid">
            {experiences.map((experience, index) => (
              <Link className="experience-card" to="/planner" key={experience.id}>
                <img src={imageUrl(experience.image, 850)} alt={t.experienceCards[experience.id].alt} loading="lazy" />
                <span className="experience-overlay" />
                <span className="experience-index">0{index + 1}</span>
                <span className="experience-name">{t.experienceCards[experience.id].title}<Icon name="arrow" size={17} /></span>
              </Link>
            ))}
          </div>
        </section>
        )}

        {page === 'about' && (
        <section className="reasons section-wrap section-beige">
          <div className="section-heading">
            <div><p className="eyebrow">{t.reasons.kicker}</p><h2>{t.reasons.title}</h2></div>
            <p className="section-lead">{t.reasons.description}</p>
          </div>
          <div className="reason-grid">
            {t.reasons.items.map((item, index) => (
              <article className="reason-item" key={item.title}>
                <span className="reason-icon"><Icon name={['leaf', 'compass', 'pin', 'arrow', 'leaf', 'compass'][index]} size={23} /></span>
                <span className="reason-number">0{index + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </section>
        )}

        {page === 'about' && (
        <section className="host section-wrap" id="host">
          <div className="host-photo">
            <img src={imageUrl('photo-1510414842594-a61c69b5ae57')} alt={t.host.imageAlt} loading="lazy" />
            <span className="host-photo-note">{t.host.photoNote}</span>
          </div>
          <div className="host-copy">
            <p className="eyebrow">{t.host.kicker}</p>
            <h2>{t.host.titleOne}<br /><em>{t.host.titleTwo}</em></h2>
            <p>{t.host.description}</p>
            <p>{t.host.disclaimer}</p>
            <Link className="text-link" to="/planner">{t.host.link}<Icon name="arrow" size={17} /></Link>
          </div>
        </section>
        )}

        {page === 'about' && (
        <section className="inspiration">
          <img src={imageUrl('photo-1500534623283-312aade485b7', 1800)} alt={t.inspiration.imageAlt} loading="lazy" />
          <div className="inspiration-shade" />
          <div className="inspiration-copy"><p className="eyebrow eyebrow-light">{t.inspiration.kicker}</p><h2>{t.inspiration.titleOne}<br /><em>{t.inspiration.titleTwo}</em></h2><Link className="text-link text-link-light" to="/gallery">{t.inspiration.link}<Icon name="arrow" size={17} /></Link></div>
        </section>
        )}

        {page === 'journal' && (
        <section className="journal section-wrap" id="journal">
          <div className="section-heading">
            <div><p className="eyebrow">{t.journal.kicker}</p><h2>{t.journal.title}</h2></div>
            <p className="section-lead">{t.journal.description}</p>
          </div>
          <div className="journal-grid">
            {t.journal.articles.map((article, index) => (
              <Link className="journal-card" to="/planner" key={article.title}>
                <div className={`journal-image journal-image-${index + 1}`}><img src={imageUrl(['photo-1516026672322-bc52d61a55d5', 'photo-1500530855697-b586d89ba3ee', 'photo-1555939594-58d7cb561ad1'][index], 850)} alt={article.alt} loading="lazy" /></div>
                <span className="journal-meta">{article.category}<span>{article.readTime}</span></span>
                <h3>{article.title}</h3>
                <span className="text-link">{t.journal.readArticle}<Icon name="arrow" size={16} /></span>
              </Link>
            ))}
          </div>
        </section>
        )}

        {page === 'about' && (
        <section className="testimonials section-beige">
          <div className="testimonial-inner">
            <p className="eyebrow">{t.testimonials.kicker}</p>
            <h2>{t.testimonials.titleOne}<br /><em>{t.testimonials.titleTwo}</em></h2>
            <p>{t.testimonials.description}</p>
            <div className="testimonial-placeholder"><span>“</span>{t.testimonials.placeholder}</div>
          </div>
        </section>
        )}

        {page === 'gallery' && (
        <section className="gallery section-wrap" id="gallery">
          <div className="section-heading">
            <div><p className="eyebrow">{t.gallery.kicker}</p><h2>{t.gallery.title}</h2></div>
            <p className="section-lead">{t.gallery.description}</p>
          </div>
          <div className="gallery-grid">
            {galleryImages.map((item, index) => (
              <button className={`gallery-tile gallery-tile-${index + 1}`} key={item.image} onClick={() => setActiveImage(index)} aria-label={`${t.gallery.openImage}: ${t.gallery.items[index]}`}>
                <img src={imageUrl(item.image, 900)} alt={t.gallery.items[index]} loading="lazy" />
                <span>{t.gallery.items[index]}</span>
              </button>
            ))}
          </div>
          <p className="gallery-caption">{t.gallery.caption}</p>
        </section>
        )}

        {page === 'planner' && (
        <JourneyPlanner
          language={language}
          selectedIds={selectedJourney}
          setSelectedIds={setSelectedJourney}
          activeId={activeDestination}
          setActiveId={setActiveDestination}
          step={plannerStep}
          setStep={setPlannerStep}
          details={plannerDetails}
          setDetails={setPlannerDetails}
          routeSegments={routeSegments}
          routeLoading={routeLoading}
          routeError={routeError}
          retryRoute={() => setRouteRetry((value) => value + 1)}
        />
        )}

        {page === 'contact' && !journeyHydrated && (
          <p className="journey-plan-loading" role="status">{t.inquiry.loadingPlan}</p>
        )}

        {page === 'contact' && journeyHydrated && !isCompleteJourneyPlan && (
          <section className="contact-plan-required section-wrap">
            <p className="eyebrow">{t.inquiry.planRequiredKicker}</p>
            <h2>{t.inquiry.planRequiredTitle}</h2>
            <p>{t.inquiry.planRequiredDescription}</p>
            <Link className="button button-dark" to="/planner">{t.inquiry.planRequiredCta}<Icon name="arrow" size={17} /></Link>
          </section>
        )}

        {page === 'contact' && isCompleteJourneyPlan && (
        <section className="contact-plan-summary section-wrap" aria-labelledby="contact-plan-title">
          <div className="contact-plan-heading">
            <div>
              <p className="eyebrow">{t.inquiry.planSummaryKicker}</p>
              <h2 id="contact-plan-title">{t.inquiry.planSummaryTitle}</h2>
            </div>
            <Link className="text-link" to="/planner" onClick={() => setPlannerStep(0)}>
              {t.inquiry.editPlan}<Icon name="arrow" size={17} />
            </Link>
          </div>
          <div className="contact-plan-summary-grid">
            <div className="contact-plan-summary-item contact-plan-route">
              <span>{t.inquiry.plannedRoute}</span>
              <strong>{(language === 'ja' ? airport.nameJa : airport.name)} → {plannedDestinations.map((destination) => language === 'ja' ? destination.nameJa : destination.name).join(' → ')}</strong>
            </div>
            <div className="contact-plan-summary-item">
              <span>{t.inquiry.travelDates}</span>
              <strong>{plannerDetails.arrival} – {plannerDetails.departure}</strong>
            </div>
            <div className="contact-plan-summary-item">
              <span>{t.inquiry.travelers}</span>
              <strong>{plannerDetails.adults} {language === 'ja' ? '大人' : 'adults'} · {plannerDetails.children} {language === 'ja' ? '子ども' : 'children'} · {plannerDetails.infants} {language === 'ja' ? '幼児' : 'infants'}</strong>
            </div>
            <div className="contact-plan-summary-item">
              <span>{t.inquiry.vehicle}</span>
              <strong>{language === 'ja' ? plannedVehicle.nameJa : plannedVehicle.name}</strong>
            </div>
            <div className="contact-plan-summary-item">
              <span>{t.inquiry.travelStyle}</span>
              <strong>{plannerDetails.style}</strong>
            </div>
            <div className="contact-plan-summary-item">
              <span>{t.inquiry.totalDistance}</span>
              <strong>{routeSegments.length ? `${plannedDistance.toFixed(0)} km` : routeError ? t.inquiry.routeUnavailable : t.inquiry.routePending}</strong>
            </div>
            <div className="contact-plan-summary-item">
              <span>{t.inquiry.totalDrivingTime}</span>
              <strong>{routeSegments.length ? formatJourneyDuration(plannedDrivingMinutes, language) : routeError ? t.inquiry.routeUnavailable : t.inquiry.routePending}</strong>
            </div>
          </div>
          <ol className="contact-plan-stops" aria-label={t.inquiry.stops}>
            {plannedDestinations.map((destination, index) => (
              <li key={destination.id}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <strong>{language === 'ja' ? destination.nameJa : destination.name}</strong>
                {routeSegments[index] && <small>{routeSegments[index].distanceKm.toFixed(0)} km · {formatJourneyDuration(routeSegments[index].durationMinutes, language)}</small>}
              </li>
            ))}
          </ol>
          {plannerDetails.requirements && (
            <p className="contact-plan-requirements"><strong>{t.inquiry.requirements}:</strong> {plannerDetails.requirements}</p>
          )}
        </section>
        )}

        {page === 'contact' && isCompleteJourneyPlan && (
        <section className="inquiry section-wrap" id="inquiry">
          <div className="inquiry-intro">
            <p className="eyebrow">{t.inquiry.kicker}</p>
            <h2>{t.inquiry.titleOne}<br /><em>{t.inquiry.titleTwo}</em></h2>
            <p>{t.inquiry.description}</p>
            <div className="contact-details">
              <span><Icon name="pin" size={18} />{t.inquiry.location}</span>
              <span>{t.inquiry.contactPlaceholder}</span>
            </div>
            {business.whatsappNumber && <a className="button button-dark whatsapp-contact-button" href={`https://wa.me/${business.whatsappNumber}?text=${encodeURIComponent(t.whatsappMessage)}`} target="_blank" rel="noreferrer">{t.inquiry.whatsapp}<Icon name="arrow" size={17} /></a>}
          </div>
          <div className="inquiry-form-wrap">
            {submitted ? (
              <div className="form-success" role="status">
                <span className="success-mark"><Icon name="check" size={23} /></span>
                <p className="eyebrow">{t.inquiry.successKicker}</p>
                <h3>{t.inquiry.successTitle}</h3>
                <p>{t.inquiry.successDescription}</p>
                <div className="success-summary">
                  <p><strong>{t.inquiry.summaryDestinations}</strong>{' '}{selectedJourney.length
                    ? selectedJourney.map((id) => journeyDestinations.find((item) => item.id === id)).filter(Boolean).map((item) => language === 'ja' ? item.nameJa : item.name).join(' → ')
                    : form.destinations || t.inquiry.notProvided}</p>
                  <p><strong>{t.inquiry.summaryDates}</strong>{' '}{form.flexible
                    ? t.inquiry.flexibleDates
                    : `${form.arrival || t.inquiry.notProvided} → ${form.departure || t.inquiry.notProvided}`}</p>
                </div>
                <button className="text-link" onClick={() => { setSubmitted(false); setSubmissionError(''); setStep(0); }}>{t.inquiry.startAgain}<Icon name="arrow" size={17} /></button>
              </div>
            ) : (
              <form className="inquiry-form" onSubmit={step < 6 ? nextStep : submitInquiry}>
                {submissionError && (
                  <div className="form-notice form-notice-error" role="alert">
                    <span className="notice-mark"><Icon name="warning" size={21} /></span>
                    <div>
                      <h3>{t.inquiry.errorTitle}</h3>
                      <p>{t.inquiry.errorDescription}</p>
                      <p><strong>{t.inquiry.errorDetails}</strong> {submissionError || t.inquiry.errorFallback}</p>
                    </div>
                  </div>
                )}
                <div className="form-progress">
                  <span>{step === 6 ? t.inquiry.reviewLabel : `${t.inquiry.stepLabel} ${String(step + 1).padStart(2, '0')} / 06`}</span>
                  <span>{step === 6 ? '100%' : `${Math.round(((step + 1) / 6) * 100)}%`}</span>
                  <div className="progress-track"><span style={{ width: `${step === 6 ? 100 : ((step + 1) / 6) * 100}%` }} /></div>
                </div>
                {step < 6 ? <InquiryStep step={step} form={form} t={t} updateForm={updateForm} toggleInterest={toggleInterest} /> : <ReviewStep form={form} t={t} />}
                <div className="form-footer">
                  {step > 0 && <button className="form-back" type="button" onClick={() => setStep((current) => current - 1)}>{t.inquiry.back}</button>}
                  <span className="form-error" aria-live="polite">{validationRequested && !validateStep() ? t.inquiry.validation[step] : ''}</span>
                  <button className="button button-dark" type="submit" disabled={isSending}>
                    {step === 6
                      ? isSending ? t.inquiry.sending : submissionError ? t.inquiry.tryAgain : t.inquiry.submit
                      : t.inquiry.continue}
                    {!isSending && <Icon name="arrow" size={16} />}
                  </button>
                </div>
                <p className="form-disclaimer">{t.inquiry.disclaimer}</p>
              </form>
            )}
          </div>
        </section>
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-main">
          <Link className="wordmark footer-wordmark" to="/"><img src={`${process.env.PUBLIC_URL}/Logo.png`} alt={business.brand} /></Link>
          <p>{t.footer.message}</p>
          <div className="footer-nav">{nav.slice(0, 4).map(([id, label]) => <Link to={`/${id}`} key={id}>{label}</Link>)}</div>
          <Link className="footer-top" to="/">{t.footer.backToTop}<span>↑</span></Link>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} {business.brand}. {t.footer.rights}</span><span>{t.footer.localNote}</span><span>{t.footer.contactPlaceholder}</span></div>
      </footer>

      {business.whatsappNumber && <a className="whatsapp-float" href={`https://wa.me/${business.whatsappNumber}?text=${encodeURIComponent(t.whatsappMessage)}`} target="_blank" rel="noreferrer" aria-label={t.whatsappLabel}>wa</a>}

      {activeTour && <TourDialog tour={tours.find((tour) => tour.id === activeTour)} copy={t} onClose={() => setActiveTour(null)} />}
      {activeImage !== null && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={t.gallery.lightboxLabel} onClick={() => setActiveImage(null)}>
          <button className="lightbox-close" onClick={() => setActiveImage(null)} aria-label={t.close}><Icon name="close" size={26} /></button>
          <button className="lightbox-prev" onClick={(event) => { event.stopPropagation(); setActiveImage((activeImage - 1 + galleryImages.length) % galleryImages.length); }} aria-label={t.gallery.previous}>←</button>
          <img src={imageUrl(galleryImages[activeImage].image, 1800)} alt={t.gallery.items[activeImage]} onClick={(event) => event.stopPropagation()} />
          <button className="lightbox-next" onClick={(event) => { event.stopPropagation(); setActiveImage((activeImage + 1) % galleryImages.length); }} aria-label={t.gallery.next}>→</button>
          <p>{t.gallery.items[activeImage]}</p>
        </div>
      )}
    </div>
  );
}

function FitJourneyBounds({ selectedIds }) {
  const map = useMap();
  useEffect(() => {
    const points = [
      [airport.lat, airport.lng],
      ...selectedIds
        .map((id) => journeyDestinations.find((item) => item.id === id))
        .filter(Boolean)
        .map((item) => [item.lat, item.lng]),
    ];
    if (points.length === 1) {
      map.setView(points[0], 7);
    } else {
      map.fitBounds(points, { padding: [35, 35], maxZoom: 8 });
    }
  }, [map, selectedIds]);
  return null;
}

function JourneyPlanner({
  language,
  selectedIds,
  setSelectedIds,
  activeId,
  setActiveId,
  step,
  setStep,
  details,
  setDetails,
  routeSegments,
  routeLoading,
  routeError,
  retryRoute,
}) {
  const ja = language === 'ja';
  const active = journeyDestinations.find((item) => item.id === activeId) || journeyDestinations[0];
  const selected = selectedIds
    .map((id) => journeyDestinations.find((item) => item.id === id))
    .filter(Boolean);
  const copyText = {
    kicker: ja ? 'インタラクティブ旅程プランナー' : 'INTERACTIVE JOURNEY PLANNER',
    title: ja ? 'スリランカの旅を、自分たちで。' : 'Plan your Sri Lanka journey.',
    description: ja ? 'バンダラナイケ国際空港を出発し、地図から訪問地を選び、旅程を組み立てます。' : 'Begin at CMB, choose places on the map and shape a considered route.',
    steps: ja ? ['訪問地を選ぶ', 'ルートを並べる', '旅の詳細', '旅程を確認', '問い合わせ'] : ['Select places', 'Arrange route', 'Travel details', 'Review itinerary', 'Send inquiry'],
    detailsValidation: ja
      ? '有効な到着日・出発日、大人1名以上、子どもと幼児の人数（0～30名）、車両、旅のスタイルを選択してください。'
      : 'Enter valid travel dates, at least one adult, child and infant counts from 0 to 30, a vehicle, and a travel style.',
  };

  const updateDetail = (key, value) => setDetails((current) => ({ ...current, [key]: value }));
  const toggleDestination = (id) => {
    setSelectedIds((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  };
  const moveDestination = (index, direction) => {
    setSelectedIds((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return next;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };
  const onDrop = (event, targetIndex) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData('text/plain');
    const sourceIndex = selectedIds.indexOf(sourceId);
    if (sourceIndex < 0 || sourceIndex === targetIndex) return;
    setSelectedIds((current) => {
      const next = [...current];
      next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, sourceId);
      return next;
    });
  };

  const totalDistance = routeSegments.reduce((sum, segment) => sum + segment.distanceKm, 0);
  const totalMinutes = routeSegments.reduce((sum, segment) => sum + segment.durationMinutes, 0);
  const arrival = details.arrival ? new Date(`${details.arrival}T00:00:00`) : null;
  const departure = details.departure ? new Date(`${details.departure}T00:00:00`) : null;
  const travelDays = arrival && departure
    ? Math.max(1, Math.round((departure - arrival) / 86400000) + 1)
    : selected.length ? Math.max(selected.length, 3) : 1;

  const itinerary = Array.from({ length: travelDays }, (_, dayIndex) => {
    const segmentStart = Math.floor(dayIndex * routeSegments.length / travelDays);
    const segmentEnd = Math.floor((dayIndex + 1) * routeSegments.length / travelDays);
    const daySegments = routeSegments.slice(segmentStart, segmentEnd);
    const destinationIndex = dayIndex < selected.length ? dayIndex : -1;
    const destination = destinationIndex >= 0 ? selected[destinationIndex] : null;
    const date = arrival ? new Date(arrival.getTime() + dayIndex * 86400000) : null;
    const dayDistance = daySegments.reduce((sum, segment) => sum + segment.distanceKm, 0);
    const dayMinutes = daySegments.reduce((sum, segment) => sum + segment.durationMinutes, 0);
    return { dayIndex, date, destination, daySegments, dayDistance, dayMinutes };
  });

  const formatDuration = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const mins = Math.round(minutes % 60);
    if (!hours) return ja ? `${mins}分` : `${mins} min`;
    return ja ? `${hours}時間${mins ? ` ${mins}分` : ''}` : `${hours} hr${mins ? ` ${mins} min` : ''}`;
  };
  const formatDate = (date) => date
    ? date.toLocaleDateString(ja ? 'ja-JP' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })
    : ja ? '日程未定' : 'Dates flexible';
  const isDetailsValid = hasValidJourneyDetails(details);
  const selectedCount = selected.length;
  const isPlanValid = selectedCount > 0 && isDetailsValid;

  const shareJourney = async () => {
    const text = ja
      ? `スリランカの旅：${selected.map((item) => item.nameJa).join(' → ') || '訪問地未選択'}`
      : `Sri Lanka journey: ${selected.map((item) => item.name).join(' → ') || 'No destinations selected'}`;
    if (navigator.share) {
      await navigator.share({ title: ja ? 'スリランカ旅程' : 'Sri Lanka journey', text, url: window.location.href });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(`${text}\n${window.location.href}`);
    }
  };

  const printJourney = () => window.print();

  return (
    <section className="journey-planner section-wrap" id="planner">
      <div className="planner-heading">
        <div>
          <p className="eyebrow">{copyText.kicker}</p>
          <h2>{copyText.title}</h2>
        </div>
        <p>{copyText.description}</p>
      </div>

      <div className="planner-progress" aria-label={ja ? '旅程作成の進行状況' : 'Journey planning progress'}>
        {copyText.steps.map((label, index) => (
          <button
            type="button"
            key={label}
            className={index === step ? 'is-active' : index < step ? 'is-complete' : ''}
            aria-current={index === step ? 'step' : undefined}
            disabled={index > step}
            onClick={() => setStep(index)}
          >
            <span>{String(index + 1).padStart(2, '0')}</span>{label}
          </button>
        ))}
      </div>

      <div className="planner-layout">
        <div className="planner-map-column">
          <div className="planner-map" aria-label={ja ? 'スリランカのインタラクティブ地図' : 'Interactive Sri Lanka map'}>
            <MapContainer center={[airport.lat, airport.lng]} zoom={7} minZoom={6} scrollWheelZoom={false}>
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <Marker position={[airport.lat, airport.lng]} icon={L.divIcon({
                className: 'journey-marker-wrap',
                html: '<div class="journey-marker is-airport">CMB</div>',
                iconSize: [54, 54],
                iconAnchor: [27, 27],
              })}>
              </Marker>
              {journeyDestinations.map((item) => (
                <Marker
                  key={item.id}
                  position={[item.lat, item.lng]}
                  icon={L.divIcon({
                    className: 'journey-marker-wrap',
                    html: `<div class="journey-marker ${selectedIds.includes(item.id) ? 'is-selected' : ''}">${selectedIds.indexOf(item.id) >= 0 ? selectedIds.indexOf(item.id) + 1 : '+'}</div>`,
                    iconSize: [38, 38],
                    iconAnchor: [19, 19],
                  })}
                  eventHandlers={{ click: () => setActiveId(item.id) }}
                />
              ))}
              {routeSegments.map((segment, index) => (
                <Polyline key={`${segment.from.id}-${segment.to.id}-${index}`} positions={segment.geometry} pathOptions={{ color: '#84917b', weight: 4, opacity: 0.9 }} />
              ))}
              <FitJourneyBounds selectedIds={selectedIds} />
            </MapContainer>
            {routeLoading && <div className="route-loading" role="status">{ja ? '道路ルートを計算中…' : 'Calculating road route…'}</div>}
            <div className="map-key">
              <span><i className="map-key-origin">CMB</i>{ja ? '出発地' : 'Starting point'}</span>
              <span><i className="map-key-stop">1</i>{ja ? '訪問地' : 'Destination'}</span>
            </div>
          </div>

          {routeError && (
            <div className="route-error" role="alert">
              <span>{routeError}</span>
              <button type="button" onClick={retryRoute}>{ja ? '再試行' : 'Try again'}</button>
            </div>
          )}

          {routeSegments.length > 0 && (
            <div className="route-summary">
              <div><span>{ja ? '総走行距離' : 'Total road distance'}</span><strong>{totalDistance.toFixed(0)} km</strong></div>
              <div><span>{ja ? '推定走行時間' : 'Estimated driving time'}</span><strong>{formatDuration(totalMinutes)}</strong></div>
              <div><span>{ja ? '訪問地' : 'Destinations'}</span><strong>{selectedCount}</strong></div>
            </div>
          )}
        </div>

        <aside className="planner-panel">
          {step === 0 && (
            <DestinationPanel
              active={active}
              ja={ja}
              selected={selectedIds.includes(active.id)}
              onToggle={() => toggleDestination(active.id)}
              onSelectDestination={setActiveId}
            />
          )}

          {step === 1 && (
            <div className="planner-step">
              <p className="eyebrow">{ja ? 'ステップ 02 · ルート' : 'STEP 02 · ROUTE'}</p>
              <h3>{ja ? '旅の順番を決める' : 'Arrange your route.'}</h3>
              {selected.length === 0 ? (
                <div className="planner-empty">{ja ? '地図で訪問地を追加してください。出発地は空港で固定されています。' : 'Add destinations from the map. CMB remains the fixed starting point.'}</div>
              ) : (
                <div className="selected-route">
                  <div className="route-origin"><span>CMB</span><strong>{ja ? airport.nameJa : airport.name}</strong></div>
                  {selected.map((item, index) => (
                    <div
                      className="selected-route-item"
                      key={item.id}
                      draggable
                      onDragStart={(event) => event.dataTransfer.setData('text/plain', item.id)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => onDrop(event, index)}
                    >
                      <span className="route-number">{index + 1}</span>
                      <button type="button" className="route-destination" onClick={() => setActiveId(item.id)}>
                        <strong>{ja ? item.nameJa : item.name}</strong>
                        {routeSegments[index] && <small>{routeSegments[index].distanceKm.toFixed(0)} km · {formatDuration(routeSegments[index].durationMinutes)}</small>}
                      </button>
                      <div className="route-controls">
                        <button type="button" onClick={() => moveDestination(index, -1)} disabled={index === 0} aria-label={ja ? '上へ移動' : 'Move up'}>↑</button>
                        <button type="button" onClick={() => moveDestination(index, 1)} disabled={index === selected.length - 1} aria-label={ja ? '下へ移動' : 'Move down'}>↓</button>
                        <button type="button" onClick={() => toggleDestination(item.id)} aria-label={ja ? '削除' : 'Remove'}>×</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {selected.length > 0 && <button type="button" className="clear-route" onClick={() => window.confirm(ja ? '選択した訪問地をすべて削除しますか？' : 'Clear all selected destinations?') && setSelectedIds([])}>{ja ? '選択をすべて削除' : 'Clear all selections'}</button>}
            </div>
          )}

          {step === 2 && (
            <div className="planner-step">
              <p className="eyebrow">{ja ? 'ステップ 03 · 詳細' : 'STEP 03 · DETAILS'}</p>
              <h3>{ja ? '旅の条件を選ぶ' : 'Choose travel details.'}</h3>
              {!isDetailsValid && <p className="planner-validation" role="alert">{copyText.detailsValidation}</p>}
              <div className="planner-form-grid">
                <label>{ja ? '到着予定日 *' : 'Arrival date *'}<input type="date" required value={details.arrival} onChange={(event) => updateDetail('arrival', event.target.value)} /></label>
                <label>{ja ? '出発予定日 *' : 'Departure date *'}<input type="date" min={details.arrival || undefined} required value={details.departure} onChange={(event) => updateDetail('departure', event.target.value)} /></label>
                <label>{ja ? '大人 *' : 'Adults *'}<input type="number" min="1" max="30" step="1" required value={details.adults} onChange={(event) => updateDetail('adults', event.target.value)} /></label>
                <label>{ja ? '子供 *' : 'Children *'}<input type="number" min="0" max="30" step="1" required value={details.children} onChange={(event) => updateDetail('children', event.target.value)} /></label>
                <label>{ja ? '幼児 *' : 'Infants *'}<input type="number" min="0" max="30" step="1" required value={details.infants} onChange={(event) => updateDetail('infants', event.target.value)} /></label>
                <label>{ja ? '旅のスタイル *' : 'Travel style *'}<select required value={details.style} onChange={(event) => updateDetail('style', event.target.value)}><option value="">—</option><option>{ja ? 'ゆったり' : 'Relaxed'}</option><option>{ja ? 'バランスよく' : 'Balanced'}</option><option>{ja ? 'アクティブ' : 'Active'}</option></select></label>
              </div>
              <div className="vehicle-selector">
                <p>{ja ? '希望の車種 *' : 'Preferred vehicle *'}</p>
                {vehicles.map((vehicle) => (
                  <button type="button" key={vehicle.id} className={details.vehicle === vehicle.id ? 'is-selected' : ''} onClick={() => updateDetail('vehicle', vehicle.id)}>
                    <strong>{ja ? vehicle.nameJa : vehicle.name}</strong>
                    <small>{ja ? vehicle.availabilityJa : vehicle.availability} · {ja ? vehicle.descriptionJa : vehicle.description}</small>
                  </button>
                ))}
              </div>
              {details.vehicle && <p className="capacity-warning">{ja ? '乗車定員、荷物容量、車両の空き状況は事業者の確認が必要です。' : 'Passenger capacity, luggage capacity and vehicle availability require operator confirmation.'}</p>}
              <details className="planner-optional">
                <summary>{ja ? 'その他のご要望' : 'Additional requirements (optional)'}</summary>
                <label className="planner-requirements">{ja ? 'ご要望を入力' : 'Tell us what you need'}<textarea rows="2" value={details.requirements} onChange={(event) => updateDetail('requirements', event.target.value)} /></label>
              </details>
            </div>
          )}

          {step === 3 && (
            <div className="planner-step planner-review">
              <p className="eyebrow">{ja ? 'ステップ 04 · レビュー' : 'STEP 04 · REVIEW'}</p>
              <h3>{ja ? 'おすすめの日別旅程' : 'Your suggested itinerary.'}</h3>
              {selected.length > travelDays && <div className="feasibility-warning">{ja ? '訪問地が多い可能予定です。日程を延ばすか、一部の訪問地を減ることをおすすめします。' : 'This route has more destinations than travel days. Consider adding days or removing places.'}</div>}
              {!isDetailsValid && <p className="planner-validation" role="alert">{copyText.detailsValidation}</p>}
              <div className="journey-itinerary">
                {itinerary.map((day) => (
                  <article key={day.dayIndex}>
                    <div className="day-heading"><span>{ja ? '日 ' : 'DAY '}{String(day.dayIndex + 1).padStart(2, '0')}</span><time>{formatDate(day.date)}</time></div>
                    <h4>{day.destination ? (ja ? day.destination.nameJa : day.destination.name) : ja ? '移動または自由時間' : 'Transfer or flexible time'}</h4>
                    {day.daySegments.map((segment, index) => (
                      <p key={`${segment.from.id}-${segment.to.id}-${index}`}>
                        {(ja ? segment.from.nameJa : segment.from.name)} → {(ja ? segment.to.nameJa : segment.to.name)}
                        {' '}· {segment.distanceKm.toFixed(0)} km · {formatDuration(segment.durationMinutes)}
                      </p>
                    ))}
                    {day.destination && <p>{ja ? 'おすすめ滞在時間' : 'Suggested visit'}: {ja ? day.destination.durationJa : day.destination.duration}</p>}
                    <small>{ja ? '朝食休憩 → 昼食45分 → 約20分の休憩' : 'Breakfast stop → 45-minute lunch → 20-minute rest break'}</small>
                    {day.dayIndex === travelDays - 1 && <p>{ja ? '宿泊エリアの提案であり、予約はしていません。' : 'Suggested overnight area only; no accommodation is booked.'}</p>}
                  </article>
                ))}
              </div>
              <div className="review-actions">
                <button type="button" onClick={printJourney}>{ja ? '印刷 / PDF' : 'Print / PDF'}</button>
                <button type="button" onClick={shareJourney}>{ja ? '旅程を共有' : 'Share journey'}</button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="planner-step planner-review">
              <p className="eyebrow">{ja ? 'ステップ 05 · 問い合わせ' : 'STEP 05 · INQUIRY'}</p>
              <h3>{ja ? '旅程をお問い合わせに送る' : 'Send the proposed journey.'}</h3>
              <div className="inquiry-route-summary">
                <p><strong>{ja ? '出発地' : 'Origin'}:</strong> CMB · {ja ? airport.nameJa : airport.name}</p>
                <p><strong>{ja ? 'ルート' : 'Route'}:</strong> {selected.map((item) => ja ? item.nameJa : item.name).join(' → ') || (ja ? '訪問地未選択' : 'No destinations selected')}</p>
                <p><strong>{ja ? '日程' : 'Dates'}:</strong> {details.arrival || '—'} → {details.departure || '—'}</p>
                <p><strong>{ja ? '人数' : 'Travellers'}:</strong> {details.adults} {ja ? '大人' : 'adults'}, {details.children} {ja ? '子供' : 'children'}, {details.infants} {ja ? '幼児' : 'infants'}</p>
              </div>
              {isPlanValid
                ? <Link className="button button-dark" to="/contact">{ja ? 'お問い合わせフォームへ' : 'Continue to inquiry form'}<span aria-hidden="true">→</span></Link>
                : <button type="button" className="button button-dark" disabled>{ja ? 'お問い合わせフォームへ' : 'Continue to inquiry form'}<span aria-hidden="true">→</span></button>}
            </div>
          )}

          <div className="planner-side-summary" aria-live="polite">
            <div className="planner-side-summary-heading">
              <span>{ja ? 'あなたの旅' : 'YOUR JOURNEY'}</span>
              <strong>{String(selectedCount).padStart(2, '0')} {ja ? 'か所' : selectedCount === 1 ? 'place' : 'places'}</strong>
            </div>
            <p>{selected.length
              ? selected.map((item) => ja ? item.nameJa : item.name).join(' → ')
              : ja ? '地図から最初の訪問地を追加してください。' : 'Add your first stop from the map.'}</p>
            {(details.arrival || details.departure) && (
              <small>{details.arrival || '—'} → {details.departure || '—'}</small>
            )}
          </div>

          {step < 4 && (
            <div className="planner-persistent-action">
              {step > 0 && <button type="button" className="planner-back-button" onClick={() => setStep(step - 1)}><span aria-hidden="true">←</span>{ja ? '戻る' : 'Back'}</button>}
              <button
                type="button"
                className="button button-dark"
                disabled={selected.length === 0 || ((step === 2 || step === 3) && !isDetailsValid)}
                onClick={() => setStep(Math.min(step + 1, 4))}
              >
                {step === 3 ? (ja ? 'お問い合わせへ' : 'Continue to inquiry') : (ja ? '次へ' : 'Next')}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function DestinationPanel({ active, ja, selected, onToggle, onSelectDestination }) {
  return (
    <div className="destination-info-panel">
      <img src={`https://images.unsplash.com/${active.image}?auto=format&fit=crop&w=900&q=85`} alt={ja ? active.nameJa : active.name} />
      <div className="destination-info-copy">
        <p className="eyebrow">{ja ? active.regionJa : active.region}</p>
        <h3>{ja ? active.nameJa : active.name}</h3>
        <p>{ja ? active.descriptionJa : active.description}</p>
        <dl>
          <div><dt>{ja ? 'おすすめ滞在時間' : 'Suggested duration'}</dt><dd>{ja ? active.durationJa : active.duration}</dd></div>
          <div><dt>{ja ? '主な見どころ' : 'Main attractions'}</dt><dd>{(ja ? active.attractionsJa : active.attractions).join(', ')}</dd></div>
          <div><dt>{ja ? '旅行シーズン' : 'Best season'}</dt><dd>{ja ? active.seasonJa : active.season}</dd></div>
        </dl>
        <button type="button" className="button button-dark" onClick={onToggle}>{selected ? (ja ? '旅程から削除' : 'Remove from journey') : (ja ? '旅程に追加' : 'Add to my journey')}</button>
      </div>
      <label className="destination-jump">
        <span>{ja ? '別の場所を見る' : 'Explore another place'}</span>
        <select value={active.id} onChange={(event) => onSelectDestination(event.target.value)}>
          {journeyDestinations.map((item) => (
            <option value={item.id} key={item.id}>{ja ? item.nameJa : item.name}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function LanguageSwitch({ language, onChange }) {
  return (
    <div className="language-switch" role="group" aria-label={language === 'ja' ? '言語を選択' : 'Select language'}>
      <button className={language === 'en' ? 'selected' : ''} onClick={() => onChange('en')} aria-pressed={language === 'en'}>EN</button>
      <span>/</span>
      <button className={language === 'ja' ? 'selected' : ''} onClick={() => onChange('ja')} aria-pressed={language === 'ja'}>日本語</button>
    </div>
  );
}

function InquiryField({ form, label, name, type = 'text', required = false, updateForm, ...props }) {
  return (
    <label className="form-field">{label}{required && <span className="required-mark"> *</span>}
      <input type={type} value={form[name]} onChange={(event) => updateForm(name, event.target.value)} required={required} {...props} />
    </label>
  );
}

function InquiryStep({ step, form, t, updateForm, toggleInterest }) {
  if (step === 0) return <div className="step-content"><p className="eyebrow">{t.inquiry.steps[0].kicker}</p><h3>{t.inquiry.steps[0].title}</h3><div className="form-grid"><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.name} name="name" required autoComplete="name" /><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.email} name="email" type="email" required autoComplete="email" /><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.phone} name="phone" type="tel" autoComplete="tel" /><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.nationality} name="nationality" autoComplete="country-name" /><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.country} name="country" autoComplete="country-name" /><label className="form-field">{t.inquiry.fields.language}<select value={form.language} onChange={(event) => updateForm('language', event.target.value)}><option value="en">{t.languages.en}</option><option value="ja">{t.languages.ja}</option></select></label></div></div>;
  if (step === 1) return <div className="step-content"><p className="eyebrow">{t.inquiry.steps[1].kicker}</p><h3>{t.inquiry.steps[1].title}</h3><div className="form-grid"><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.arrival} name="arrival" type="date" disabled={form.flexible} /><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.departure} name="departure" type="date" min={form.arrival || undefined} disabled={form.flexible} /></div><label className="check-option"><input type="checkbox" checked={form.flexible} onChange={(event) => updateForm('flexible', event.target.checked)} /><span>{t.inquiry.fields.flexible}</span></label></div>;
  if (step === 2) return <div className="step-content"><p className="eyebrow">{t.inquiry.steps[2].kicker}</p><h3>{t.inquiry.steps[2].title}</h3><div className="form-grid form-grid-narrow"><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.adults} name="adults" type="number" min="1" max="30" required /><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.children} name="children" type="number" min="0" max="30" required /></div></div>;
  if (step === 3) return <div className="step-content"><p className="eyebrow">{t.inquiry.steps[3].kicker}</p><h3>{t.inquiry.steps[3].title}</h3><div className="choice-grid">{t.inquiry.interests.map((interest) => <button type="button" className={`choice-chip ${form.interests.includes(interest) ? 'is-selected' : ''}`} key={interest} onClick={() => toggleInterest(interest)} aria-pressed={form.interests.includes(interest)}>{interest}</button>)}</div></div>;
  if (step === 4) return <div className="step-content"><p className="eyebrow">{t.inquiry.steps[4].kicker}</p><h3>{t.inquiry.steps[4].title}</h3><div className="choice-grid choice-grid-single">{t.inquiry.styles.map((style) => <label className={`radio-card ${form.style === style ? 'is-selected' : ''}`} key={style}><input type="radio" name="style" value={style} checked={form.style === style} onChange={() => updateForm('style', style)} /><span>{style}</span><span className="radio-dot" /></label>)}</div></div>;
  return <div className="step-content"><p className="eyebrow">{t.inquiry.steps[5].kicker}</p><h3>{t.inquiry.steps[5].title}</h3><div className="form-grid"><label className="form-field form-field-wide">{t.inquiry.fields.destinations}<textarea rows="2" value={form.destinations} onChange={(event) => updateForm('destinations', event.target.value)} /></label><label className="form-field">{t.inquiry.fields.accommodation}<select value={form.accommodation} onChange={(event) => updateForm('accommodation', event.target.value)}><option value="">{t.inquiry.fields.select}</option>{t.inquiry.accommodationOptions.map((option) => <option value={option} key={option}>{option}</option>)}</select></label><InquiryField form={form} updateForm={updateForm} label={t.inquiry.fields.budget} name="budget" /><label className="form-field form-field-wide">{t.inquiry.fields.message}<textarea rows="3" value={form.message} onChange={(event) => updateForm('message', event.target.value)} /></label></div></div>;
}

function ReviewStep({ form, t }) {
  const rows = [
    [t.inquiry.fields.name, form.name],
    [t.inquiry.fields.email, form.email],
    [t.inquiry.fields.country, form.country || t.inquiry.notProvided],
    [t.inquiry.fields.dates, form.flexible ? t.inquiry.flexibleDates : `${form.arrival || '—'} – ${form.departure || '—'}`],
    [t.inquiry.fields.travelers, `${form.adults} ${t.inquiry.fields.adults.toLowerCase()}, ${form.children} ${t.inquiry.fields.children.toLowerCase()}`],
    [t.inquiry.fields.interests, form.interests.join(', ') || t.inquiry.notProvided],
    [t.inquiry.fields.style, form.style],
    [t.inquiry.fields.destinations, form.destinations || t.inquiry.notProvided],
    [t.inquiry.fields.accommodation, form.accommodation || t.inquiry.notProvided],
    [t.inquiry.fields.budget, form.budget || t.inquiry.notProvided],
    [t.inquiry.fields.message, form.message || t.inquiry.notProvided],
  ];
  return <div className="step-content review-content"><p className="eyebrow">{t.inquiry.reviewKicker}</p><h3>{t.inquiry.reviewTitle}</h3><p className="review-intro">{t.inquiry.reviewDescription}</p><dl className="review-list">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>;
}

function TourDialog({ tour, copy: t, onClose }) {
  if (!tour) return null;
  const details = t.tours.tourCards[tour.id];
  return (
    <div className="tour-dialog-backdrop" role="presentation" onClick={onClose}>
      <section className="tour-dialog" role="dialog" aria-modal="true" aria-labelledby="tour-dialog-title" onClick={(event) => event.stopPropagation()}>
        <button className="dialog-close" onClick={onClose} aria-label={t.close}><Icon name="close" size={23} /></button>
        <div className="dialog-hero"><img src={imageUrl(tour.image, 1400)} alt={details.alt} /><span>{details.duration}</span></div>
        <div className="dialog-content"><p className="eyebrow">{t.tours.dialogKicker}</p><h2 id="tour-dialog-title">{details.title}</h2><p>{details.description}</p><h3>{t.tours.itineraryTitle}</h3><ol className="itinerary-list">{details.itinerary.map((day, index) => <li key={day.title}><span>DAY {String(index + 1).padStart(2, '0')}</span><div><h4>{day.title}</h4><p>{day.description}</p></div></li>)}</ol><p className="dialog-note">{t.tours.dialogNote}</p><Link className="button button-dark" to="/planner" onClick={onClose}>{t.tours.requestQuote}<Icon name="arrow" size={16} /></Link></div>
      </section>
    </div>
  );
}

export default App;
