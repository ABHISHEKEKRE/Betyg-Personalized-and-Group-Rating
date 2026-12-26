const Movie = require('./../../models/movieModel');

// The database used to allow one film per title. Once the new rule (title, year and IMDb id) is in place,
// this removes the old one. It only changes that rule, not the films. It does nothing the second time.
module.exports = async function allowSameTitles() {
  await Movie.init(); // waits until the new index exists
  const indexes = await Movie.collection.indexes();
  const old = indexes.find((index) => index.unique && Object.keys(index.key).join() === 'title');
  if (!old) return;
  await Movie.collection.dropIndex(old.name);
  console.log('Films can now share a title, as long as the year is different.');
};
