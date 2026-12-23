// Entry point. For now it only shows that the build and the published page work.
import './style.css';

const app = document.getElementById('app');
if (app) app.textContent = `Rigs, Rust, and Ruin ${__APP_VERSION__}: in development.`;
