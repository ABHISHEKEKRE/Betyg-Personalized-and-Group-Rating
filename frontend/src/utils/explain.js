// What to tell the visitor when a request to the backend fails
export const explain = (err) => {
  const { status, data } = err.response || {};
  if (!err.response) return 'The site could not be reached. Is the backend running?';
  if (status === 401 && localStorage.getItem('token')) return 'Your login has expired. Please log in again.';
  if (typeof data === 'string' && data && data.length < 200 && !data.startsWith('<')) return data;
  return data?.message || data?.error || 'Something went wrong. Try again in a minute.';
};
