import './styles/main.css';
import { startAtmosphere } from './atmosphere/rain';
import { initLanding } from './ui/landing';
import { initAppRouter } from './routes/app';

startAtmosphere();
initLanding();
initAppRouter();
