# Discover Ceylon

A bilingual English/Japanese travel website concept for private journeys in Sri Lanka. The site uses the existing Create React App setup.

## Run locally

```sh
npm install
npm start
```

Run the test suite with `npm test -- --watchAll=false --runInBand` and create a production build with `npm run build`.

## Editing the site

- Update the temporary brand and business contact placeholders in `src/config/business.js`.
- Update English and Japanese copy in `src/i18n/translations.js`.
- Update destination, tour, experience, and gallery content in `src/data/content.js`.
- Images are loaded from Unsplash URLs and require an internet connection.

The inquiry form sends the customer's details and journey plan through EmailJS. Configure `VITE_EMAILJS_TEMPLATE_ID`, `VITE_EMAILJS_SERVICE_ID`, and `VITE_EMAILJS_PUBLIC_KEY` in `frontend/.env`. This project uses Create React App, which reads `REACT_APP_*` variables, so keep the matching `REACT_APP_EMAILJS_TEMPLATE_ID`, `REACT_APP_EMAILJS_SERVICE_ID`, and `REACT_APP_EMAILJS_PUBLIC_KEY` values in sync. Restart the development server or rebuild after changing them. The EmailJS public key is used in the browser; restrict its allowed origins in EmailJS. The WhatsApp contact button and floating shortcut use the number in `src/config/business.js`.
