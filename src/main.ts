import { mount } from 'svelte';
import './app.css';
import App from './ui/App.svelte';

// Each page's HTML carries a static copy of what the app shows, for readers without JavaScript
// and for crawlers (scripts/prerender.mjs, src/prerender/pages.ts). The app replaces it whole.
const target = document.getElementById('app')!;
target.replaceChildren();
export default mount(App, { target });
