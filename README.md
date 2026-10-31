# Tanshu Vaidik Intelligence — React conversion

React + Vite application converted from the provided multi-page HTML UI. It follows the attached PMS frontend project's main conventions: React 18, Vite, React Router, Bootstrap 5, ESLint and component/page separation.

## Run locally

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run lint
```

## Notes
- All original screens are available as client-side routes.
- The current screens retain the HTML prototype's visual design and demo data.
- Forms and actions are frontend/demo interactions; connect backend APIs for production data.
- The logo is in `public/assets`.


## Conversion structure
- `src/App.jsx`: React Router, shared shell, navigation, settings persistence and demo interactions.
- `src/page-content/*.html`: preserved screen content fragments rendered through React so the conversion keeps the original layout intact.
- `src/pageMarkup.js`: imports the screen fragments as Vite raw assets.
- `src/styles/legacy.css`: original visual system and component styling.
- `src/styles/react-app.css`: React shell and responsive overrides.
- `reference-html/`: original HTML screens and scripts for traceability.

The UI is routed by React Router and no longer requires opening separate `.html` files. A production deployment should replace demo/localStorage data operations with API calls and authentication.
