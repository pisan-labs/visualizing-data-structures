// The light and dark mode switch first, so <hw-theme-toggle> is defined before the header draws.
import './lib/hw-theme.js';
import { mount } from 'svelte';
import './app.css';
import App from './ui/App.svelte';

export default mount(App, { target: document.getElementById('app')! });
