export const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/BMVplWSO8GPAwXgiaBjQ4Z';

const PENDING_KEY = 'vedora.whatsapp.afterSignup';
const DONE_KEY = 'vedora.whatsapp.signup.done';

function storageGet(store: Storage, key: string) {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(store: Storage, key: string, value: string) {
  try {
    store.setItem(key, value);
  } catch {
    /* private mode */
  }
}

function storageRemove(store: Storage, key: string) {
  try {
    store.removeItem(key);
  } catch {
    /* private mode */
  }
}

export function markWhatsAppAfterSignup() {
  storageSet(localStorage, PENDING_KEY, '1');
  storageSet(sessionStorage, PENDING_KEY, '1');
}

export function shouldShowWhatsAppAfterSignup() {
  return (
    storageGet(localStorage, PENDING_KEY) === '1' ||
    storageGet(sessionStorage, PENDING_KEY) === '1'
  );
}

export function rememberWhatsAppSignupChoice() {
  storageSet(localStorage, DONE_KEY, '1');
  storageRemove(localStorage, PENDING_KEY);
  storageRemove(sessionStorage, PENDING_KEY);
}
