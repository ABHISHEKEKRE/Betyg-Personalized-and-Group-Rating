import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { explain } from '../utils/explain';
import { Field, ORANGE_BUTTON } from '../components/ui';
import Door from '../components/Door';

function LoginForm({ enter, setError }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/api/login', { username, password });
      enter(data.token, false);
    } catch (err) {
      setError(err.response?.data?.message || explain(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-[18px]">
      <Field id="username" label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
      <Field id="password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      <button type="submit" disabled={busy} className={`${ORANGE_BUTTON} text-xl`}>{busy ? 'Logging in...' : 'Log in'}</button>
    </form>
  );
}

const Login = () => (
  <>
    <Helmet>
      <title>Log in | Betyg</title>
    </Helmet>
    <Door
      title="Welcome back"
      details="Your seat is still here. So are your ratings and your groups."
      heading="Log in"
      footer={<>New here? <Link to="/signup" className="font-semibold underline">Sign up</Link></>}
    >
      {(door) => <LoginForm {...door} />}
    </Door>
  </>
);

export default Login;
