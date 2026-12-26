// Reads what Letterboxd gives you under Settings > Data > Export: the zip, or the ratings.csv in it.
// ratings.csv has the columns Date, Name, Year, Letterboxd URI and Rating (0.5 to 5).
const zlib = require('zlib');

const MOST_BYTES = 30 * 1024 * 1024; // unzipped
const MOST_FILMS = 20000;

// The message goes to the visitor
function wrongFile(message) {
  return Object.assign(new Error(message), { status: 400 });
}

// Finds ratings.csv in a zip. A zip ends with a list of its files, so start there.
function ratingsFromZip(zip) {
  const broken = () => wrongFile('This zip could not be opened. Try dropping the ratings.csv inside it instead.');
  try {
    const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    if (end < 0) throw broken();
    let at = zip.readUInt32LE(end + 16);
    const found = [];
    for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
      if (zip.readUInt32LE(at) !== 0x02014b50) throw broken();
      const nameLength = zip.readUInt16LE(at + 28);
      const name = zip.toString('utf8', at + 46, at + 46 + nameLength).replace(/\\/g, '/');
      const folders = name.toLowerCase().split('/');
      // Letterboxd also puts ratings you removed in folders called "deleted" and "orphaned"
      if (folders.pop() === 'ratings.csv' && !folders.some((f) => ['deleted', 'orphaned', '__macosx'].includes(f))) {
        found.push({
          depth: folders.length,
          method: zip.readUInt16LE(at + 10),
          size: zip.readUInt32LE(at + 20),
          start: zip.readUInt32LE(at + 42)
        });
      }
      at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    }
    if (!found.length) throw wrongFile('There is no ratings.csv in this zip. Drop the zip that Letterboxd gave you.');
    const file = found.sort((a, b) => a.depth - b.depth)[0];
    const data = file.start + 30 + zip.readUInt16LE(file.start + 26) + zip.readUInt16LE(file.start + 28);
    const packed = zip.subarray(data, data + file.size);
    if (file.method === 0) return packed;
    if (file.method === 8) return zlib.inflateRawSync(packed, { maxOutputLength: MOST_BYTES });
    throw broken();
  } catch (error) {
    throw error.status ? error : broken();
  }
}

// Splits a CSV into lines of cells. Cells in quotes can contain commas, line breaks and "" for a quote.
function parseCsv(text) {
  const firstLine = text.split(/\r?\n/, 1)[0];
  const separator = !firstLine.includes(',') && firstLine.includes(';') ? ';' : ','; // Excel sometimes saves with ;
  const lines = [];
  let line = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === separator) { line.push(cell); cell = ''; } else if (c === '\n') {
      line.push(cell);
      lines.push(line);
      line = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || line.length) { line.push(cell); lines.push(line); }
  return lines;
}

// Returns { films: [{ key, name, year, rating }], unrated }, oldest rating first, each film once
module.exports = function readLetterboxd(file) {
  if (!Buffer.isBuffer(file) || file.length < 2) throw wrongFile('The file is empty.');
  const csv = file.readUInt16BE(0) === 0x504b ? ratingsFromZip(file) : file;
  const [header, ...lines] = parseCsv(new TextDecoder().decode(csv)); // also removes a byte order mark

  const columns = (header || []).map((name) => name.trim().toLowerCase());
  const column = Object.fromEntries(columns.map((name, i) => [name, i]));
  const help = 'Drop the zip that Letterboxd gave you, or the ratings.csv inside it.';
  if (!('name' in column) || !('year' in column)) throw wrongFile(`This is not a Letterboxd ratings file. ${help}`);
  if (!('rating' in column)) throw wrongFile(`This Letterboxd file has no ratings in it. ${help}`);
  if ('watched date' in column) {
    throw wrongFile(`This is your Letterboxd diary or reviews, which can hold old ratings. ${help}`);
  }

  const films = new Map();
  let unrated = 0;
  for (const cells of lines) {
    const value = (name) => (cells[column[name]] || '').trim();
    const name = value('name');
    if (!name) continue;
    const stars = Number(value('rating'));
    if (!(stars >= 0.5 && stars <= 5)) { unrated += 1; continue; }

    // In ratings.csv the link belongs to the film, so it also tells films with the same name and year apart.
    // Capitals matter in these links.
    const year = parseInt(value('year')) || null;
    const link = value('letterboxd uri').match(/boxd\.it\/(\w+)/)?.[1];
    const film = {
      key: link ? `boxd.it/${link}` : `${name.toLowerCase()}|${year}`,
      name, year, rating: Math.round(stars * 2), date: value('date')
    };
    const earlier = films.get(film.key);
    if (!earlier || film.date >= earlier.date) films.set(film.key, film);
  }
  if (!films.size) throw wrongFile(`There are no ratings in this file. ${help}`);
  if (films.size > MOST_FILMS) throw wrongFile(`This file has more than ${MOST_FILMS.toLocaleString('en')} ratings, which is too many.`);

  const sorted = [...films.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { films: sorted.map(({ date, ...film }) => film), unrated };
};
