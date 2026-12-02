import { el, toast } from '../utils.js';
import { isPro, requirePro } from '../premium.js';

export const meta = {
  title: '在线音频播放',
  desc: '直接在浏览器里播放本地音频文件，支持播放列表、倍速与 A-B 循环，文件不会上传。',
};

function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function render(root) {
  const audio = new Audio();
  audio.preload = 'metadata';

  let tracks = [];
  let current = -1;
  let abStart = null;
  let abEnd = null;

  const title = el('div', { class: 'title', text: '未选择音频' });
  const time = el('div', { class: 'time', text: '0:00 / 0:00' });
  const playBtn = el('button', { class: 'play-btn', text: '▶' });
  const seek = el('input', { type: 'range', min: '0', max: '1000', value: '0' });
  const volume = el('input', { type: 'range', min: '0', max: '100', value: '100' });
  const speed = el(
    'select',
    {},
    ...[0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => el('option', { value: String(v), selected: v === 1 ? '' : null }, v + '×'))
  );
  const loop = el('input', { type: 'checkbox' });
  const abBtn = el('button', { class: 'btn btn-sm' }, 'A-B 循环');

  const playlist = el('ul', { class: 'playlist' });
  const zone = el(
    'div',
    { class: 'dropzone' },
    el('strong', { text: '点击选择音频文件' }),
    el('small', { text: '支持 MP3 / WAV / OGG / M4A / FLAC（取决于浏览器）' })
  );

  function setTrack(i) {
    if (i < 0 || i >= tracks.length) return;
    current = i;
    audio.src = tracks[i].url;
    title.textContent = tracks[i].name;
    abStart = abEnd = null;
    renderPlaylist();
    audio.play().catch(() => {});
  }

  function renderPlaylist() {
    playlist.innerHTML = '';
    tracks.forEach((t, i) => {
      playlist.appendChild(
        el(
          'li',
          { class: i === current ? 'active' : '', onclick: () => setTrack(i) },
          el('span', { class: 'idx', text: String(i + 1) }),
          el('span', { class: 'tname', text: t.name }),
          el('span', { class: 'small muted', text: t.size })
        )
      );
    });
  }

  function addFiles(files) {
    const list = files.filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(f.name));
    if (!list.length) {
      toast('请选择音频文件', 'err');
      return;
    }
    if (!isPro() && tracks.length + list.length > 1) {
      requirePro('播放列表（多首音频）');
      if (!tracks.length) {
        // 免费版仍允许播放第一首
        const f = list[0];
        tracks = [{ name: f.name, url: URL.createObjectURL(f), size: (f.size / 1048576).toFixed(1) + ' MB' }];
        setTrack(0);
      }
      return;
    }
    for (const f of list) {
      tracks.push({ name: f.name, url: URL.createObjectURL(f), size: (f.size / 1048576).toFixed(1) + ' MB' });
    }
    zone.classList.add('hidden');
    renderPlaylist();
    if (current === -1) setTrack(0);
  }

  playBtn.addEventListener('click', () => {
    if (!audio.src) { toast('请先选择音频文件', 'err'); return; }
    if (audio.paused) audio.play(); else audio.pause();
  });

  audio.addEventListener('play', () => { playBtn.textContent = '❚❚'; });
  audio.addEventListener('pause', () => { playBtn.textContent = '▶'; });
  audio.addEventListener('loadedmetadata', () => {
    time.textContent = `0:00 / ${fmtTime(audio.duration)}`;
  });
  audio.addEventListener('timeupdate', () => {
    if (audio.duration) {
      seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
      time.textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
    }
    if (abStart !== null && abEnd !== null && audio.currentTime >= abEnd) {
      audio.currentTime = abStart;
    }
  });
  audio.addEventListener('ended', () => {
    if (loop.checked && tracks.length) setTrack(current);
    else if (isPro() && current < tracks.length - 1) setTrack(current + 1);
  });

  seek.addEventListener('input', () => {
    if (audio.duration) audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
  });
  volume.addEventListener('input', () => { audio.volume = Number(volume.value) / 100; });

  speed.addEventListener('change', () => {
    if (!isPro() && speed.value !== '1') {
      speed.value = '1';
      requirePro('倍速播放');
      return;
    }
    audio.playbackRate = Number(speed.value);
  });

  abBtn.addEventListener('click', () => {
    if (!isPro()) { requirePro('A-B 循环'); return; }
    if (abStart === null) {
      abStart = audio.currentTime;
      abBtn.textContent = `A: ${fmtTime(abStart)} · 设置 B`;
    } else if (abEnd === null) {
      abEnd = audio.currentTime;
      if (abEnd <= abStart) { abStart = abEnd = null; abBtn.textContent = 'A-B 循环'; toast('B 点必须在 A 点之后', 'err'); return; }
      abBtn.textContent = `A-B: ${fmtTime(abStart)} – ${fmtTime(abEnd)}`;
    } else {
      abStart = abEnd = null;
      abBtn.textContent = 'A-B 循环';
    }
  });

  zone.addEventListener('click', () => {
    const input = el('input', { type: 'file', accept: 'audio/*', multiple: '' });
    input.addEventListener('change', () => addFiles(Array.from(input.files || [])));
    input.click();
  });

  root.append(
    el('div', { class: 'page-head' }, el('h1', { text: meta.title }), el('p', { text: meta.desc })),
    el('div', { class: 'card' }, zone),
    el(
      'div',
      { class: 'card' },
      el(
        'div',
        { class: 'player' },
        el('div', { class: 'cover', text: '♪' }),
        playBtn,
        el('div', { class: 'info' }, title, time, seek),
        el('div', { class: 'field', style: { minWidth: '90px' } }, el('label', { text: '音量' }), volume)
      ),
      el(
        'div',
        { class: 'row', style: { marginTop: '14px' } },
        el('div', { class: 'field' }, el('label', { text: '倍速' }), speed),
        el('label', { class: 'small muted', style: { display: 'flex', alignItems: 'center', gap: '7px' } }, loop, '单曲循环'),
        abBtn
      ),
      playlist
    )
  );
}
