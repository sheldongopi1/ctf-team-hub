import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { rootFor } from './app/wall-route';
import { WallView } from './app/wall-view';

// Two root components instead of a router: the wall shares nothing with the page but its data.
const root = rootFor(location.search).view === 'wall' ? WallView : App;
bootstrapApplication(root, appConfig).catch((err) => console.error(err));
