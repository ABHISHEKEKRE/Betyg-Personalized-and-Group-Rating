import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import api from '../utils/api';
import { explain } from '../utils/explain';
import { Field, ORANGE_BUTTON } from '../components/ui';
import Door from '../components/Door';

function SignupForm({ enter, setError }) {
  const [form, setForm] = useState({ name: '', username: '', password: '', again: '' });
  const [busy, setBusy] = useState(false);
  const bind = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }), required: true });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.again) {
      setError('The two passwords are not the same.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post('/api/signup', { name: form.name, username: form.username, password: form.password });
      enter(data.token, true);
    } catch (err) {
      setError(err.response?.data?.message || explain(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field id="name" label="Name" autoComplete="name" {...bind('name')} />
      <Field id="username" label="Username" autoComplete="username" {...bind('username')} />
      <Field id="password" label="Password" type="password" autoComplete="new-password" {...bind('password')} />
      <Field id="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" {...bind('again')} />
      <button type="submit" disabled={busy} className={`${ORANGE_BUTTON} text-xl`}>{busy ? 'Signing up...' : 'Sign up'}</button>
    </form>
  );
}

const Signup = () => (
  <>
    <Helmet>
      <title>Sign up | Betyg</title>
    </Helmet>
    <Door
      title="Find out what you'd rate every film"
      details="Bring your Letterboxd ratings, or rate three films. Then add your friends."
      heading="Sign up"
      footer={<>Already have an account? <Link to="/login" className="font-semibold underline">Log in</Link></>}
    >
      {(door) => <SignupForm {...door} />}
    </Door>
  </>
);

export default Signup;
