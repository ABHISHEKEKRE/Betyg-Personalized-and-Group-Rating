// Holds the Letterboxd file that was dropped on the home page until the import page can send it.
// It only lives in memory, so it's gone after a reload and never stays behind on a shared computer.
let file = null;

export const keepFile = (dropped) => { file = dropped; };
export const hasFile = () => file !== null;
export const takeFile = () => {
  const kept = file;
  file = null;
  return kept;
};
