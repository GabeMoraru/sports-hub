/* The app's screens and the one navigator that moves between them (kit/navigation.svelte.ts). Screens are rendered by
   App.svelte from `navigator.current`; components move with navigator.push / pop, never by writing the stack. */
import {createNavigator} from '../kit/navigation.svelte.ts';

export type AppRoute = {screen: 'home'} | {screen: 'playground'};

export const navigator = createNavigator<AppRoute>({screen: 'home'});
