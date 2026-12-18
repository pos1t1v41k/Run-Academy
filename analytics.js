/*
 * Страница «Аналитика».
 * Берёт сводки тренировок из FitStore (localStorage), считает показатели
 * и рисует графики. Все числа — только из загруженных FIT-файлов.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const SVG_NS = 'http://www.w3.org/2000/svg';

  let filter = 'all';

  // ---------------------------------------------------------------
  // Форматирование
  // ---------------------------------------------------------------

  const comma = (value, digits) => value.toFixed(digits).replace('.', ',');

  function formatKm(km) {
    return comma(km, km >= 100 ? 0 : 1);
  }

  function formatHours(sec) {
    const total = Math.round(sec / 60);
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h + ' ч ' + String(m).padStart(2, '0') + ' мин';
  }

  function formatPace(secPerKm) {
    let min = Math.floor(secPerKm / 60);
    let sec = Math.round(secPerKm % 60);
    if (sec === 60) {
      min += 1;
      sec = 0;
    }
    return min + ':' + String(sec).padStart(2, '0');
  }

  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  const workoutsWord = n => n + ' ' + plural(n, 'тренировка', 'тренировки', 'тренировок');

  function formatDate(iso) {
    const d = new Date(iso);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  // Средневзвешенное по длительности тренировки
  function weighted(list, field) {
    let sum = 0;
    let weight = 0;
    for (const a of list) {
      const v = a[field];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        const w = a.durationSec || 1;
        sum += v * w;
        weight += w;
      }
    }
    return weight ? sum / weight : null;
  }

  function sum(list, field) {
    return list.reduce((s, a) => s + (Number(a[field]) || 0), 0);
  }

  // ---------------------------------------------------------------
  // Запоминаем исходные тексты, чтобы вернуть их, если данных нет
  // ---------------------------------------------------------------

  const originals = new Map();
  function setText(id, text) {
    const el = $(id);
    if (!el) return;
    if (!originals.has(id)) originals.set(id, el.textContent);
    el.textContent = text === null ? originals.get(id) : text;
  }

  // ---------------------------------------------------------------
  // SVG
  // ---------------------------------------------------------------

  function svgEl(name, attrs, text) {
    const el = document.createElementNS(SVG_NS, name);
    Object.keys(attrs || {}).forEach(k => el.setAttribute(k, attrs[k]));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function monthlyBuckets(list) {
    if (!list.length) return [];
    const first = new Date(list[0].startTime);
    const last = new Date(list[list.length - 1].startTime);
    const buckets = [];
    let y = first.getFullYear();
    let m = first.getMonth();
    const endY = last.getFullYear();
    const endM = last.getMonth();

    while (y < endY || (y === endY && m <= endM)) {
      buckets.push({ year: y, month: m, km: 0, count: 0, sec: 0 });
      m++;
      if (m > 11) {
        m = 0;
        y++;
      }
    }
    for (const a of list) {
      const d = new Date(a.startTime);
      const b = buckets.find(x => x.year === d.getFullYear() && x.month === d.getMonth());
      if (b) {
        b.km += a.distanceKm || 0;
        b.sec += a.durationSec || 0;
        b.count++;
      }
    }
    return buckets.slice(-12);
  }

  function drawVolumeChart(list) {
    const box = $('volumeChart');
    box.classList.add('has-data');
    box.textContent = '';

    const buckets = monthlyBuckets(list);
    const W = 640;
    const H = 250;
    const padL = 36;
    const padR = 8;
    const padT = 24;
    const padB = 30;
    const max = Math.max(...buckets.map(b => b.km), 1);
    const rawStep = max / 4;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const ratio = rawStep / magnitude;
    const step = (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10) * magnitude;
    const niceMax = step * 4;
    const plotH = H - padT - padB;
    const slot = (W - padL - padR) / buckets.length;
    const barW = Math.min(46, slot * 0.62);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'volume-svg',
      role: 'img',
      'aria-label': 'Тренировочный объём по месяцам, км'
    });

    for (let i = 0; i <= 4; i++) {
      const v = step * i;
      const y = padT + plotH - (v / niceMax) * plotH;
      svg.append(svgEl('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: '#e6edf3', 'stroke-width': 1 }));
      svg.append(svgEl('text', { x: padL - 8, y: y + 4, 'text-anchor': 'end', fill: '#8a94a8', 'font-size': 11 }, String(v % 1 ? v.toFixed(1) : v)));
    }

    buckets.forEach((b, i) => {
      const h = (b.km / niceMax) * plotH;
      const x = padL + slot * i + (slot - barW) / 2;
      const y = padT + plotH - h;
      const isLast = i === buckets.length - 1;

      const bar = svgEl('rect', {
        x, y, width: barW, height: Math.max(h, b.km > 0 ? 2 : 0), rx: 6,
        fill: isLast ? '#0078b0' : '#00a0e2'
      });
      bar.append(svgEl('title', {}, `${MONTHS[b.month]} ${b.year}: ${formatKm(b.km)} км, ${workoutsWord(b.count)}`));
      svg.append(bar);

      if (b.km > 0) {
        svg.append(svgEl('text', {
          x: x + barW / 2, y: y - 7, 'text-anchor': 'middle', fill: '#20243a', 'font-size': 11, 'font-weight': 700
        }, formatKm(b.km)));
      }

      const label = MONTHS[b.month] + (b.month === 0 || i === 0 ? ' ' + String(b.year).slice(2) : '');
      svg.append(svgEl('text', {
        x: x + barW / 2, y: H - 9, 'text-anchor': 'middle', fill: '#8a94a8', 'font-size': 11
      }, label));
    });

    box.append(svg);

    const totalKm = sum(list, 'distanceKm');
    const totalSec = sum(list, 'durationSec');
    const summary = document.createElement('div');
    summary.className = 'chart-summary';
    [
      workoutsWord(list.length),
      formatHours(totalSec),
      formatKm(totalKm) + ' км всего'
    ].forEach(text => {
      const span = document.createElement('span');
      span.textContent = text;
      summary.append(span);
    });
    box.append(summary);
  }

  function resetVolumeChart() {
    const box = $('volumeChart');
    box.classList.remove('has-data');
    box.textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = 'График тренировочного объёма';
    const p = document.createElement('p');
    p.textContent = 'Нет тренировок для выбранного фильтра. Импортируйте FIT-файлы или смените вид спорта.';
    const span = document.createElement('span');
    span.textContent = 'ОЖИДАЕТ ИМПОРТА FIT';
    box.append(strong, p, span);
  }

  function drawHrChart(list) {
    const box = $('hrChart');
    box.textContent = '';
    const items = list.filter(a => a.avgHr).slice(-24);
    if (items.length < 2) return;

    const W = 280;
    const H = 96;
    const pad = 8;
    const values = items.map(a => a.avgHr);
    const min = Math.min(...values) - 4;
    const max = Math.max(...values) + 4;
    const x = i => pad + (i / (items.length - 1)) * (W - pad * 2);
    const y = v => H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'hr-svg',
      role: 'img',
      'aria-label': 'Средний пульс по тренировкам'
    });

    const path = items.map((a, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(a.avgHr).toFixed(1)).join(' ');
    const area = path + ` L${x(items.length - 1).toFixed(1)} ${H - pad} L${x(0).toFixed(1)} ${H - pad} Z`;
    svg.append(svgEl('path', { d: area, fill: '#00a0e2', 'fill-opacity': 0.12 }));
    svg.append(svgEl('path', { d: path, fill: 'none', stroke: '#00a0e2', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));

    items.forEach((a, i) => {
      const dot = svgEl('circle', { cx: x(i), cy: y(a.avgHr), r: 3, fill: '#fff', stroke: '#0078b0', 'stroke-width': 2 });
      dot.append(svgEl('title', {}, `${formatDate(a.startTime)}: ${Math.round(a.avgHr)} уд/мин`));
      svg.append(dot);
    });
    box.append(svg);

    const legend = document.createElement('div');
    legend.className = 'hr-legend';
    const lo = document.createElement('span');
    lo.textContent = 'мин. ' + Math.round(Math.min(...values));
    const hi = document.createElement('span');
    hi.textContent = 'макс. ' + Math.round(Math.max(...values));
    legend.append(lo, hi);
    box.append(legend);
  }

  // ---------------------------------------------------------------
  // Основной расчёт
  // ---------------------------------------------------------------

  function render() {
    const all = FitStore.load();
    const list = filter === 'all' ? all : all.filter(a => a.group === filter);
    const runs = all.filter(a => a.group === 'run');

    // --- переключатель вида спорта ---
    document.querySelectorAll('#sportFilter button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.sport === filter);
    });

    // --- период ---
    if (all.length) {
      const y1 = new Date(all[0].startTime).getFullYear();
      const y2 = new Date(all[all.length - 1].startTime).getFullYear();
      setText('periodRange', y1 === y2 ? String(y1) : y1 + ' / ' + y2);
      setText('periodNote', workoutsWord(all.length));
    } else {
      setText('periodRange', null);
      setText('periodNote', null);
    }

    // --- KPI ---
    if (list.length) {
      const km = sum(list, 'distanceKm');
      setText('kpiVolume', formatKm(km) + ' км');
      setText('kpiVolumeNote', workoutsWord(list.length) + ' · ' + formatHours(sum(list, 'durationSec')));

      const ascent = sum(list, 'ascentM');
      setText('kpiAscent', Math.round(ascent).toLocaleString('ru-RU') + ' м');
      setText('kpiAscentNote', null);

      const hr = weighted(list, 'avgHr');
      if (hr) {
        const withHr = list.filter(a => a.avgHr).length;
        const maxHr = Math.max(...list.map(a => a.maxHr || 0));
        setText('kpiHr', Math.round(hr) + ' bpm');
        setText('kpiHrNote', (maxHr ? 'Максимум ' + Math.round(maxHr) + ' · ' : '') + 'с датчиком: ' + withHr + ' из ' + list.length);
      } else {
        setText('kpiHr', '—');
        setText('kpiHrNote', 'В загруженных файлах нет данных пульса');
      }
    } else {
      setText('kpiVolume', null);
      setText('kpiVolumeNote', all.length ? 'Нет тренировок для этого фильтра' : null);
      setText('kpiAscent', null);
      setText('kpiAscentNote', null);
      setText('kpiHr', null);
      setText('kpiHrNote', null);
    }

    // --- темп / скорость зависят от вида спорта ---
    let paceList = runs;
    let paceLabel = 'СРЕДНИЙ ТЕМП';
    if (filter === 'bike') {
      paceList = list;
      paceLabel = 'СРЕДНЯЯ СКОРОСТЬ';
    } else if (filter === 'swim') {
      paceList = list;
    }
    setText('kpiPaceLabel', paceLabel);

    const paceKm = sum(paceList, 'distanceKm');
    const paceSec = sum(paceList, 'durationSec');
    if (paceList.length && paceKm > 0 && paceSec > 0) {
      if (filter === 'bike') {
        setText('kpiPace', comma(paceKm / (paceSec / 3600), 1) + ' км/ч');
        setText('kpiPaceNote', 'Велосипед, ' + workoutsWord(paceList.length));
      } else if (filter === 'swim') {
        setText('kpiPace', formatPace(paceSec / (paceKm * 10)) + ' /100 м');
        setText('kpiPaceNote', 'Плавание, ' + workoutsWord(paceList.length));
      } else {
        setText('kpiPace', formatPace(paceSec / paceKm) + ' /км');
        setText('kpiPaceNote', 'Только бег, ' + workoutsWord(paceList.length));
      }
    } else {
      setText('kpiPace', '—');
      setText('kpiPaceNote', all.length ? (filter === 'all' ? 'Нет беговых тренировок' : 'Нет данных для этого фильтра') : null);
    }

    // --- график объёма ---
    if (list.length) drawVolumeChart(list);
    else resetVolumeChart();

    // --- пульсовая динамика ---
    const hrAvg = weighted(list, 'avgHr');
    if (hrAvg) {
      setText('hrValue', Math.round(hrAvg) + ' bpm');
      drawHrChart(list);
    } else {
      setText('hrValue', null);
      $('hrChart').textContent = '';
    }

    // --- беговая мощность (только бег) ---
    const power = weighted(runs, 'avgPower');
    if (power) {
      const maxPower = Math.max(...runs.map(a => a.maxPower || a.avgPower || 0));
      const withPower = runs.filter(a => a.avgPower).length;
      setText('powerValue', Math.round(power));
      $('powerBar').style.width = Math.min(100, Math.round((power / (maxPower || power)) * 100)) + '%';
      setText('powerCaption', ('МАКСИМУМ ' + Math.round(maxPower) + ' ВТ · С ДАТЧИКОМ: ' + withPower + ' ИЗ ' + runs.length));
    } else {
      setText('powerValue', null);
      $('powerBar').style.width = '';
      setText('powerCaption', runs.length ? 'В БЕГОВЫХ ФАЙЛАХ НЕТ ДАННЫХ МОЩНОСТИ' : null);
    }

    // --- беговая динамика (только бег) ---
    const dyn = [
      ['dynCadence', weighted(runs, 'cadence'), v => Math.round(v) + ' spm'],
      ['dynStep', weighted(runs, 'stepLengthM'), v => comma(v, 2) + ' м'],
      ['dynContact', weighted(runs, 'groundContactMs'), v => Math.round(v) + ' мс'],
      ['dynVertical', weighted(runs, 'verticalOscCm'), v => comma(v, 1) + ' см']
    ];
    dyn.forEach(([id, value, fmt]) => setText(id, value ? fmt(value) : '—'));

    // --- направления ---
    const groups = { discRun: 'run', discSwim: 'swim', discBike: 'bike', discTri: 'multi' };
    Object.keys(groups).forEach(id => {
      const items = all.filter(a => a.group === groups[id]);
      if (items.length) {
        setText(id, workoutsWord(items.length) + ' · ' + formatKm(sum(items, 'distanceKm')) + ' км');
      } else {
        setText(id, all.length ? 'Нет тренировок' : null);
      }
    });

    // --- нижняя заметка ---
    const clearBtn = $('clearButton');
    if (all.length) {
      setText('noticeTitle', 'Данные загружены из FIT-файлов');
      setText('noticeText',
        'Показатели рассчитаны по ' + workoutsWord(all.length) + ' (' + formatDate(all[0].startTime) + ' — ' +
        formatDate(all[all.length - 1].startTime) + '). Хранятся только в этом браузере, GPS-треки не сохраняются.');
      clearBtn.hidden = false;
    } else {
      setText('noticeTitle', null);
      setText('noticeText', null);
      clearBtn.hidden = true;
    }
  }

  // ---------------------------------------------------------------
  // Импорт
  // ---------------------------------------------------------------

  async function runImport(files) {
    const status = $('importStatus');
    const list = Array.from(files).filter(f => /\.fit$/i.test(f.name));

    if (!list.length) {
      status.textContent = 'Выберите файлы с расширением .fit';
      status.className = 'import-status error';
      return;
    }

    $('importButton').disabled = true;
    status.className = 'import-status';

    const result = await FitStore.importFiles(list, (i, total, name) => {
      status.textContent = 'Обработка ' + i + ' из ' + total + ': ' + name;
    });

    $('importButton').disabled = false;

    const parts = [];
    if (result.added) parts.push('добавлено: ' + result.added);
    if (result.updated) parts.push('обновлено (уже были): ' + result.updated);
    if (result.failed.length) parts.push('не удалось: ' + result.failed.length);

    status.textContent = parts.join(' · ') || 'Нет новых данных';
    if (result.failed.length) {
      status.textContent += ' — ' + result.failed.map(f => f.name + ' (' + f.error + ')').join('; ');
      status.className = 'import-status error';
    } else {
      status.className = 'import-status ok';
    }

    render();
  }

  // ---------------------------------------------------------------
  // Запуск
  // ---------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', () => {
    $('importButton').addEventListener('click', () => $('fitInput').click());
    $('fitInput').addEventListener('change', event => {
      const files = event.target.files;
      if (files && files.length) runImport(files);
      event.target.value = '';
    });

    document.querySelectorAll('#sportFilter button').forEach(btn => {
      btn.addEventListener('click', () => {
        filter = btn.dataset.sport;
        render();
      });
    });

    $('clearButton').addEventListener('click', () => {
      if (confirm('Удалить все загруженные тренировки из этого браузера?')) {
        FitStore.clear();
        $('importStatus').textContent = '';
        render();
      }
    });

    // Перетаскивание файлов на страницу
    window.addEventListener('dragover', event => event.preventDefault());
    window.addEventListener('drop', event => {
      event.preventDefault();
      if (event.dataTransfer && event.dataTransfer.files.length) runImport(event.dataTransfer.files);
    });

    render();
  });
})();
