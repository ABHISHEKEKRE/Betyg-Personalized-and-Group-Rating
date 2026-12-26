import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { explain } from '../utils/explain';
import { hasFile } from '../utils/pendingImport';
import { H1, H2, ORANGE_BUTTON, Field, Halves, OrangeHalf, NavyHalf } from './ui';
import { SeatPicture } from './Seat';
import GoogleButton from './GoogleButton';

const LINK = 'font-semibold underline cursor-pointer';

const Error = ({ children }) => children && <p role="alert" className="bg-white text-[#b3261e] font-semibold rounded-xl px-4 py-3">{children}</p>;

// The first time someone uses Google here: a username for the new account, or a login to connect Google to the old one
function FirstTime({ credential, suggestion, onDone, onCancel }) {
  const [hasAccount, setHasAccount] = useState(false);
  const [username, setUsername] = useState(suggestion);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (hasAccount) {
        const { data } = await api.post('/api/login', { username, password });
        await api.post('/api/auth/google/link', { credential }, { headers: { Authorization: `Bearer ${data.token}` } });
        onDone(data.token, false);
      } else {
        const { data } = await api.post('/api/auth/google/signup', { credential, username });
        onDone(data.token, Boolean(data.new_account));
      }
    } catch (err) {
      setError(err.response?.data?.message || explain(err));
      setBusy(false);
    }
  };

  const change = () => {
    setHasAccount(!hasAccount);
    setUsername(hasAccount ? suggestion : '');
    setPassword('');
    setError('');
  };

  return (
    <form onSubmit={submit} className="grid gap-[18px] my-auto w-full max-w-[460px]">
      <h2 className={H2}>{hasAccount ? 'Connect your account' : 'Choose a username'}</h2>
      <p className="text-[#dbe6f3]">
        {hasAccount
          ? 'Log in once with your password. After that, Google opens the same account, with all your ratings.'
          : 'Friends find you by it when they make a group. You only do this once.'}
      </p>
      <Error>{error}</Error>
      <Field id="username" label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={40} required />
      {hasAccount && <Field id="password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />}
      <button type="submit" disabled={busy} className={`${ORANGE_BUTTON} text-xl`}>{hasAccount ? 'Log in and connect' : 'Create my account'}</button>
      <p>
        {hasAccount ? 'New here after all?' : 'Already have an account here?'}{' '}
        <button type="button" onClick={change} className={LINK}>{hasAccount ? 'Choose a username' : 'Connect it to Google'}</button>
      </p>
      <p><button type="button" onClick={onCancel} className={LINK}>Back</button></p>
    </form>
  );
}

// The page around the login and sign up forms, with Google's button above them.
// children: a function that gets { enter, error, setError } and returns the fields
function Door({ title, details, heading, children, footer }) {
  const [google, setGoogle] = useState(null); // { credential, suggestion } while someone chooses a username
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const enter = (token, isNew) => {
    localStorage.setItem('token', token);
    if (hasFile()) navigate('/import'); // It sends the file that was dropped on the home page
    else navigate(isNew ? '/search-2' : '/');
  };

  const useGoogle = async (credential) => {
    setError('');
    try {
      const { data } = await api.post('/api/auth/google', { credential });
      if (data.needs_username) setGoogle({ credential, suggestion: data.suggestion });
      else enter(data.token, false);
    } catch (err) {
      setError(err.response?.data?.message || explain(err));
    }
  };

  return (
    <Halves>
      <OrangeHalf className="!pb-0">
        <h1 className={H1}>{title}</h1>
        <p className="font-medium text-[19px] max-w-[36ch]">{details}</p>
        <ul className="grid grid-cols-4 gap-1 lg:gap-3 mt-auto">
          {[0, 1, 2, 3].map((k) => <li key={k}><SeatPicture person={k} colour="navy" /></li>)}
        </ul>
      </OrangeHalf>
      <NavyHalf className="min-h-[640px]">
        {google ? <FirstTime {...google} onDone={enter} onCancel={() => setGoogle(null)} /> : (
          <div className="grid gap-[18px] my-auto w-full max-w-[460px]">
            <h2 className={H2}>{heading}</h2>
            {hasFile() && <p className="font-semibold">Your Letterboxd file is ready. {heading} to import it.</p>}
            <Error>{error}</Error>
            <GoogleButton onCredential={useGoogle} />
            <p className="flex items-center gap-3 text-[#dbe6f3] before:h-px before:grow before:bg-[#4f6f95] after:h-px after:grow after:bg-[#4f6f95]">or</p>
            {children({ enter, setError })}
            <p>{footer}</p>
          </div>
        )}
      </NavyHalf>
    </Halves>
  );
}

export default Door;
