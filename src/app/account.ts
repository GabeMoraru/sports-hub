/* Sign-in for the screens: they reach the backend only through app/ (eslint.config.js layers). */
export {account, signInWithGoogle, signOut, signOutAnyway} from '../kit/backend/cloud.svelte.ts';
