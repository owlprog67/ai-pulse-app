// Пример отправки этапов в AI Pulse Core из любого Node.js скрипта или пайплайна
// Запуск: node scripts/example-client.mjs

const SERVER = process.env.AI_PULSE_URL ?? 'http://127.0.0.1:4789';
const TOKEN = process.env.AI_PULSE_TOKEN ?? '';

async function send(path, method, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(`${SERVER}${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

const projectId = 'example-pipeline';

await send(`/api/projects/${projectId}`, 'PATCH', {
  name: 'Сборка видеоролика Reels',
  agent: 'FFmpeg + Remotion',
  status: 'working',
  etaSeconds: 45,
  lastAction: 'Подготовка исходных клипов и аудиодорожки…',
  stages: [
    { id: 's1', title: 'Подготовка ассетов', status: 'working', progress: 30 },
    { id: 's2', title: 'Рендеринг композиции', status: 'pending', progress: 0 },
    { id: 's3', title: 'Кодирование MP4 H.264', status: 'pending', progress: 0 },
  ],
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await sleep(2000);
await send(`/api/projects/${projectId}/stage`, 'POST', {
  stageId: 's1',
  status: 'done',
  progress: 100,
  lastAction: 'Ассеты подготовлены',
});

await send(`/api/projects/${projectId}/stage`, 'POST', {
  stageId: 's2',
  status: 'working',
  progress: 55,
  etaSeconds: 18,
  lastAction: 'Рендер кадра 330/600 (60 fps)…',
});

await sleep(2500);
await send(`/api/projects/${projectId}/stage`, 'POST', {
  stageId: 's2',
  status: 'done',
  progress: 100,
});

await send(`/api/projects/${projectId}/stage`, 'POST', {
  stageId: 's3',
  status: 'done',
  progress: 100,
  projectStatus: 'done',
  projectProgress: 100,
  lastAction: 'Готовый файл reels-final.mp4 экспортирован',
});

console.log('Пример успешно выполнен — проверьте оверлей AI Pulse.');
