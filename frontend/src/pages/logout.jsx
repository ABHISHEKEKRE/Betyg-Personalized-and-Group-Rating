import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { explain } from '../utils/explain';
import { H1, H2, DARK_BUTTON, Halves, OrangeHalf, NavyHalf, NeedsLogin } from '../components/ui';
import GoogleButton from '../components/GoogleButton';

function Logout() {
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!localStorage.getItem('token')) return;
    api.get('/api/me').then(({ data }) => setMe(data.data.me)).catch((err) => console.error('Account error:', err));
  }, []);

  const logOut = () => {
    api.post('/api/logout').catch((err) => console.error('Logout error:', err)); // the login itself is only kept in this browser
    localStorage.removeItem('token');
    localStorage.removeItem('onboardingCompleted'); // used by earlier versions
    window.google?.accounts?.id?.disableAutoSelect();
    navigate('/login');
  };

  const connect = async (credential) => {
    setError('');
    try {
      await api.post('/api/auth/google/link', { credential });
      setMe((before) => ({ ...before, google: true }));
    } catch (err) {
      setError(explain(err));
    }
  };

  if (!localStorage.getItem('token')) return <NeedsLogin title="You're logged out">See you next time.</NeedsLogin>;
  return (
    <>
      <Helmet>
        <title>Log out | Betyg</title>
      </Helmet>
      <Halves>
        <OrangeHalf className="min-h-[360px] justify-center items-start">
          <h1 className={H1}>Leaving already?</h1>
          <p className="font-medium text-[19px]">Your ratings and groups stay here{me ? `, ${me.username}` : ''}.</p>
          <button type="button" onClick={logOut} className={DARK_BUTTON}>Log out</button>
        </OrangeHalf>
        <NavyHalf className="justify-center">
          {me && (
            <div aria-live="polite" className="grid gap-[18px] w-full max-w-[460px]">
              <h2 className={H2}>{me.google ? 'Google is connected' : 'Log in with Google next time'}</h2>
              <p>
                {me.google
                  ? `Continue with Google opens this account.${me.password ? ' Your username and password work too.' : ''}`
                  : 'Connect it to this account. You keep your username, password, ratings and groups.'}
              </p>
              {!me.google && <GoogleButton onCredential={connect} />}
              {error && <p role="alert" className="font-semibold">{error}</p>}
            </div>
          )}
        </NavyHalf>
      </Halves>
    </>
  );
}

export default Logout;
