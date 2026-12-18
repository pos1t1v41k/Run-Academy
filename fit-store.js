/*
 * FitStore — общий модуль для страниц проекта.
 *
 * Разбирает FIT-файлы Garmin, сохраняет краткую сводку каждой тренировки
 * в localStorage (без GPS-трека, поэтому места хватает на тысячи тренировок)
 * и отдаёт эти данные странице аналитики.
 *
 * Подключение:  <script src="fit-store.js"></script>
 * Доступ:       window.FitStore
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'kikasActivities';
  const PARSER_URL = 'https://esm.sh/fit-file-parser@6.2.12?bundle';

  // ---------------------------------------------------------------
  // Вспомогательные функции
  // ---------------------------------------------------------------

  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

  function pick(obj, names) {
    if (!obj) return null;
    for (const name of names) {
      const v = num(obj[name]);
      if (v !== null) return v;
    }
    return null;
  }

  function mean(list, accept) {
    const ok = accept || (v => v > 0);
    let sum = 0;
    let count = 0;
    for (const v of list) {
      if (v !== null && ok(v)) {
        sum += v;
        count++;
      }
    }
    return count ? sum / count : null;
  }

  function toISO(value) {
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // Набор высоты по записям: считаем подъём только если перепад больше 3 м,
  // чтобы шум барометра не накручивал метры.
  function ascentFromRecords(records) {
    let ref = null;
    let total = 0;
    for (const r of records) {
      const alt = pick(r, ['enhanced_altitude', 'altitude']);
      if (alt === null) continue;
      if (ref === null) {
        ref = alt;
        continue;
      }
      const diff = alt - ref;
      if (Math.abs(diff) >= 3) {
        if (diff > 0) total += diff;
        ref = alt;
      }
    }
    return total;
  }

  // Группа вида спорта: run | bike | swim | multi | other
  function sportGroup(sport, subSport, sessionCount, sportsDiffer) {
    const s = String(sport || '').toLowerCase();
    const u = String(subSport || '').toLowerCase();

    if (s === 'multisport' || s === 'triathlon' || u === 'triathlon') return 'multi';
    if (sessionCount > 1 && sportsDiffer) return 'multi';
    if (s === 'running' || u.includes('run') || u === 'trail' || u === 'treadmill') return 'run';
    if (s === 'cycling' || u.includes('cycl') || u.includes('bike')) return 'bike';
    if (s === 'swimming' || u.includes('swim')) return 'swim';
    return 'other';
  }

  // ---------------------------------------------------------------
  // Сводка по одной тренировке
  // ---------------------------------------------------------------

  /**
   * @param {object} data  результат fit-file-parser (mode: 'list',
   *                       speedUnit: 'm/s', lengthUnit: 'm')
   * @param {string} fileName
   * @returns {object|null}
   */
  function summarize(data, fileName) {
    const records = ((data && data.records) || []).filter(r => r && r.timestamp);
    const sessions = (data && data.sessions) || [];

    if (!records.length && !sessions.length) return null;

    const firstSession = sessions[0] || {};
    const sports = new Set(sessions.map(s => String(s.sport || '').toLowerCase()));
    const group = sportGroup(
      firstSession.sport,
      firstSession.sub_sport,
      sessions.length,
      sports.size > 1
    );

    // --- время начала ---
    const startRaw = firstSession.start_time || (records[0] && records[0].timestamp);
    const startTime = toISO(startRaw);
    if (!startTime) return null;

    // --- длительность ---
    let durationSec = sessions.reduce((sum, s) => sum + (pick(s, ['total_timer_time', 'total_elapsed_time']) || 0), 0);
    if (!durationSec && records.length > 1) {
      durationSec = (new Date(records[records.length - 1].timestamp) - new Date(records[0].timestamp)) / 1000;
    }

    // --- дистанция, км ---
    let distanceKm = sessions.reduce((sum, s) => sum + (num(s.total_distance) || 0), 0) / 1000;
    if (!distanceKm) {
      const lastDistance = [...records].reverse().map(r => num(r.distance)).find(v => v !== null);
      distanceKm = lastDistance ? lastDistance / 1000 : 0;
    }

    // --- набор высоты ---
    let ascentM = sessions.reduce((sum, s) => sum + (num(s.total_ascent) || 0), 0);
    if (!ascentM) ascentM = ascentFromRecords(records);

    // --- пульс ---
    const hrList = records.map(r => num(r.heart_rate));
    const avgHr = pick(firstSession, ['avg_heart_rate']) || mean(hrList);
    const maxHr = pick(firstSession, ['max_heart_rate']) ||
      hrList.reduce((m, v) => (v !== null && v > m ? v : m), 0) || null;

    // --- мощность ---
    const powerList = records.map(r => num(r.power));
    const avgPower = mean(powerList) || pick(firstSession, ['avg_power']);
    const maxPower = pick(firstSession, ['max_power']) ||
      powerList.reduce((m, v) => (v !== null && v > m ? v : m), 0) || null;

    // --- каденс: у бега в FIT хранится «на одну ногу», в аналитике нужны шаги в минуту ---
    const stepMultiplier = group === 'run' ? 2 : 1;
    const cadenceList = records.map(r => {
      const c = num(r.cadence);
      if (c === null) return null;
      return (c + (num(r.fractional_cadence) || 0)) * stepMultiplier;
    });
    let cadence = mean(cadenceList);
    if (!cadence) {
      const c = pick(firstSession, ['avg_cadence']);
      cadence = c ? c * stepMultiplier : null;
    }

    // --- беговая динамика (только для бега) ---
    let stepLengthM = null;
    let groundContactMs = null;
    let verticalOscCm = null;

    if (group === 'run') {
      const stepMm = mean(records.map(r => num(r.step_length))) || pick(firstSession, ['avg_step_length']);
      if (stepMm) stepLengthM = stepMm / 1000;

      groundContactMs = mean(records.map(r => num(r.stance_time))) || pick(firstSession, ['avg_stance_time']);

      const vertMm = mean(records.map(r => num(r.vertical_oscillation))) || pick(firstSession, ['avg_vertical_oscillation']);
      if (vertMm) verticalOscCm = vertMm / 10;

      // Если часы не записали длину шага, считаем её из скорости и каденса.
      if (!stepLengthM && cadence && distanceKm && durationSec) {
        stepLengthM = (distanceKm * 1000) / ((durationSec / 60) * cadence);
      }
    }

    const calories = sessions.reduce((sum, s) => sum + (num(s.total_calories) || 0), 0) || null;

    const round = (v, digits) =>
      v === null || v === undefined ? null : Math.round(v * 10 ** digits) / 10 ** digits;

    return {
      id: startTime + '|' + Math.round(distanceKm * 100),
      name: String(fileName || '').replace(/\.fit$/i, ''),
      sport: String(firstSession.sport || ''),
      subSport: String(firstSession.sub_sport || ''),
      group,
      startTime,
      durationSec: Math.round(durationSec),
      distanceKm: round(distanceKm, 3),
      ascentM: Math.round(ascentM),
      avgHr: round(avgHr, 0),
      maxHr: round(maxHr, 0),
      avgPower: round(avgPower, 0),
      maxPower: round(maxPower, 0),
      cadence: round(cadence, 0),
      stepLengthM: round(stepLengthM, 2),
      groundContactMs: round(groundContactMs, 0),
      verticalOscCm: round(verticalOscCm, 1),
      calories: round(calories, 0)
    };
  }

  // ---------------------------------------------------------------
  // Хранилище
  // ---------------------------------------------------------------

  function load() {
    try {
      const list = JSON.parse(root.localStorage.getItem(STORAGE_KEY) || '[]');
      if (!Array.isArray(list)) return [];
      return list
        .filter(a => a && a.id && a.startTime)
        .sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
    } catch (error) {
      console.error('FitStore: не удалось прочитать данные', error);
      return [];
    }
  }

  function persist(list) {
    root.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  function add(activity) {
    if (!activity) return { added: false, duplicate: false };
    const list = load();
    const index = list.findIndex(a => a.id === activity.id);
    if (index >= 0) {
      list[index] = activity;
      persist(list);
      return { added: false, duplicate: true };
    }
    list.push(activity);
    persist(list);
    return { added: true, duplicate: false };
  }

  function clear() {
    root.localStorage.removeItem(STORAGE_KEY);
  }

  // ---------------------------------------------------------------
  // Разбор файлов в браузере
  // ---------------------------------------------------------------

  function getParser() {
    if (!root.fitParserReady) {
      root.fitParserReady = import(PARSER_URL)
        .then(module => module.default)
        .catch(error => {
          console.error('FIT parser:', error);
          return null;
        });
    }
    return root.fitParserReady;
  }

  async function parseFile(file) {
    const FitParser = await getParser();
    if (!FitParser) {
      throw new Error('Не загрузился FIT-декодер. Проверьте подключение к интернету.');
    }
    const parser = new FitParser({
      force: false,
      mode: 'list',
      speedUnit: 'm/s',
      lengthUnit: 'm'
    });
    const data = await parser.parseAsync(await file.arrayBuffer());
    const summary = summarize(data, file.name);
    if (!summary) throw new Error('В файле нет данных тренировки.');
    return summary;
  }

  /**
   * Импорт нескольких файлов подряд.
   * @returns {{added:number, updated:number, failed:Array<{name:string,error:string}>}}
   */
  async function importFiles(files, onProgress) {
    const result = { added: 0, updated: 0, failed: [] };
    const list = Array.from(files);

    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      if (onProgress) onProgress(i + 1, list.length, file.name);
      try {
        const summary = await parseFile(file);
        const res = add(summary);
        if (res.added) result.added++;
        else result.updated++;
      } catch (error) {
        console.error('FitStore import:', file.name, error);
        result.failed.push({ name: file.name, error: error.message || String(error) });
      }
    }
    return result;
  }

  const api = {
    STORAGE_KEY,
    summarize,
    sportGroup,
    load,
    add,
    clear,
    parseFile,
    importFiles
  };

  root.FitStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
