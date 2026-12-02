const button = document.getElementById('run');
const status = document.getElementById('status');
const details = document.getElementById('details');
const progress = document.getElementById('progress');
const publicApi = 'https://storage.googleapis.com/storage/v1/b/open-buildings-data/o';
const assetApi = 'https://storage.googleapis.com/download/storage/v1/b/open-buildings-data/o/';
const prefix = 'v3/points_s2_level_6_gzip_no_header/';

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

async function write(path, value) {
  return request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
}

async function catalog(tokens) {
  const entries = new Map();
  const wanted = new Set(tokens);
  const prefixes = [...new Set(tokens.map(token => token.slice(0, 2)))];
  for (const start of prefixes) {
    let next;
    do {
      const url = new URL(publicApi);
      url.searchParams.set('prefix', prefix + start);
      url.searchParams.set('fields', 'items(name,size,generation,md5Hash),nextPageToken');
      url.searchParams.set('maxResults', 1000);
      if (next) url.searchParams.set('pageToken', next);
      const page = await request(url, { referrerPolicy: 'no-referrer' });
      for (const item of page.items ?? []) {
        const token = item.name.slice(prefix.length).split('_')[0];
        if (wanted.has(token)) entries.set(token, { token, size: Number(item.size), generation: item.generation, md5: item.md5Hash, name: item.name, listed: true });
      }
      next = page.nextPageToken;
    } while (next);
  }
  return tokens.map(token => entries.get(token) ?? { token, size: 0, listed: false });
}

async function run() {
  button.disabled = true;
  status.textContent = 'Checking Google’s source catalog…';
  details.textContent = '';
  const { tiles, done, catalog: saved } = await request('/api/state');
  const audit = new URLSearchParams(location.search).get('audit')?.split(',');
  const completed = new Set(audit ? [] : done);
  const entries = saved ?? await catalog(tiles);
  if (!saved) await write('/api/catalog', entries);
  const listed = entries.filter(entry => entry.listed && (!audit || audit.includes(entry.token)));
  const queue = listed.filter(entry => !completed.has(entry.token)).sort((a, b) => b.size - a.size);
  const active = new Set();
  const errors = [];
  progress.max = listed.length;

  function update() {
    progress.value = completed.size;
    status.textContent = audit ? `${completed.size} / ${listed.length} selected tiles audited.` :
      `${completed.size} / ${listed.length} published tiles processed. ${tiles.length - listed.length} candidate tiles are absent from the catalog.`;
    details.textContent = [`Active tiles ${[...active].join(', ') || 'none'}`, `${errors.length} failed after retries`, ...errors.slice(-8)].join('\n');
  }

  async function work() {
    const worker = new Worker('/worker.mjs', { type: 'module' });
    try {
      while (queue.length) {
        const entry = queue.shift();
        active.add(entry.token);
        update();
        let lastError;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const districts = await request(`/api/shapes?tile=${entry.token}`);
            const url = `${assetApi}${encodeURIComponent(entry.name)}?alt=media&generation=${entry.generation}`;
            const result = await new Promise((resolve, reject) => {
              worker.onmessage = ({ data }) => data.result ? resolve(data.result) : reject(new Error(data.error));
              worker.onerror = event => reject(new Error(event.message));
              worker.postMessage({ districts, token: entry.token, url });
            });
            await write('/api/result', result);
            completed.add(entry.token);
            lastError = undefined;
            break;
          } catch (error) { lastError = String(error); }
        }
        if (lastError) errors.push(`${entry.token} ${lastError}`);
        active.delete(entry.token);
        update();
      }
    } finally { worker.terminate(); }
  }

  update();
  await Promise.all(Array.from({ length: 6 }, () => work()));
  update();
}

button.addEventListener('click', () => {
  run().catch(error => { status.textContent = String(error); }).finally(() => { button.disabled = false; });
});
