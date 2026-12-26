import React, { useState, useEffect, useRef } from 'react';
import api from '../utils/api';

const SCRIPT = 'https://accounts.google.com/gsi/client'; // Google doesn't allow keeping a copy of it
let loading = null;

const loadGoogle = () => {
  loading ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve(window.google.accounts.id);
    script.onerror = () => { loading = null; script.remove(); reject(new Error('Google could not be reached')); };
    document.head.append(script);
  });
  return loading;
};

// Google's own button. onCredential gets the signed token that the backend checks.
function GoogleButton({ onCredential, text = 'continue_with' }) {
  const place = useRef(null);
  const handler = useRef(onCredential);
  handler.current = onCredential;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    let resized = null;
    const show = async () => {
      const [google, { data }] = await Promise.all([loadGoogle(), api.get('/api/auth/google')]);
      if (!current || !place.current) return;
      google.initialize({ client_id: data.client_id, callback: ({ credential }) => handler.current(credential) });
      let drawn = 0;
      // Google's button has a fixed width, so draw it again when the page gets wider or narrower
      resized = new ResizeObserver(() => {
        const width = Math.min(400, Math.floor(place.current?.clientWidth || 0));
        if (!width || width === drawn) return;
        drawn = width;
        google.renderButton(place.current, { theme: 'outline', size: 'large', text, shape: 'pill', width });
      });
      resized.observe(place.current);
    };
    show().catch((err) => {
      console.error('Google login error:', err);
      if (current) setFailed(true);
    });
    return () => { current = false; resized?.disconnect(); };
  }, []);

  if (failed) return <p className="text-[15px]">Google login could not load. An ad blocker can cause this. Your username works as usual.</p>;
  return <div ref={place} className="min-h-11 w-full min-w-0 overflow-hidden" />;
}

export default GoogleButton;
