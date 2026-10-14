import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  rememberWhatsAppSignupChoice,
  shouldShowWhatsAppAfterSignup,
  WHATSAPP_COMMUNITY_URL,
} from '../../lib/whatsapp-community';

const WHATSAPP_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm.01 18.18c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.27 8.27 0 0 1-1.26-4.41c0-4.54 3.7-8.24 8.24-8.24 4.54 0 8.24 3.7 8.24 8.24 0 4.54-3.7 8.27-8.23 8.27zm4.52-6.19c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.97-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.42h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.07-.1-.23-.16-.48-.29z"
    />
  </svg>
);

export function WhatsAppSignupInvite() {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (user?.role !== 'STUDENT') return;
    if (shouldShowWhatsAppAfterSignup()) setOpen(true);
  }, [user?.role]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || typeof dialog.showModal !== 'function') return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function finish() {
    rememberWhatsAppSignupChoice();
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setOpen(false);
  }

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className="wa-community"
      aria-labelledby="wa-signup-title"
      aria-describedby="wa-signup-body"
      onClose={finish}
    >
      <div className="wa-community__card">
        <p className="wa-community__eyebrow">Community</p>
        <h2 id="wa-signup-title">Join the Vedora WhatsApp community</h2>
        <p className="wa-community__body" id="wa-signup-body">
          Get daily updates and be part of the journey with other students preparing with Vedora.
        </p>
        <a
          className="wa-community__join"
          href={WHATSAPP_COMMUNITY_URL}
          target="_blank"
          rel="noopener"
          onClick={finish}
        >
          {WHATSAPP_ICON}
          Join community
        </a>
        <button className="wa-community__dismiss" type="button" onClick={finish}>
          Skip
        </button>
      </div>
    </dialog>
  );
}
