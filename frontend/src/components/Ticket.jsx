import React, { useState } from 'react';

const ONE_FILE = 'Drop one file: the zip that Letterboxd gave you, or the ratings.csv inside it.';

// The place to drop a Letterboxd file. onFile gets the file, once it looks like the right kind.
function Ticket({ title = 'Drop your Letterboxd file here', note, tall, disabled, onFile }) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  const accept = (files) => {
    if (!files?.length || disabled) return;
    if (files.length > 1 || !/\.(zip|csv)$/i.test(files[0].name)) {
      setError(ONE_FILE);
      return;
    }
    setError('');
    onFile(files[0]);
  };

  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); accept(e.dataTransfer.files); }}
        className={`relative flex items-stretch text-[#0B192C] rounded-[14px] cursor-pointer hover:bg-[#fff3ea] focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-[#0B192C] ${dragging ? 'bg-[#ffe0cc]' : 'bg-white'}`}
      >
        <i className="absolute left-[78px] top-0 w-[22px] h-[11px] rounded-b-[11px] bg-[#FF6500]" />
        <i className="absolute left-[78px] bottom-0 w-[22px] h-[11px] rounded-t-[11px] bg-[#FF6500]" />
        <span className="shrink-0 w-[90px] grid place-items-center border-r-[3px] border-dashed border-[#b9c3cf]">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" />
          </svg>
        </span>
        <span className={`px-5 ${tall ? 'py-11' : 'py-[22px]'}`}>
          <b className="block text-xl leading-tight">{title}</b>
          <span className="block mt-1">{note}</span>
        </span>
        <input
          type="file"
          accept=".zip,.csv"
          disabled={disabled}
          onChange={(e) => { accept(e.target.files); e.target.value = ''; }} // emptied, so the same file can be chosen again
          className="sr-only"
        />
      </label>
      {error && <p role="alert" className="mt-3 font-semibold">{error}</p>}
    </div>
  );
}

export default Ticket;
