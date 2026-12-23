const PAGE_SIZE = 16;
const SPORTS = ['running', 'cycling', 'training', 'hiking', 'swimming'];

const state = {
  data: null,
  language: 'zh',
  heatmapYear: null,
  monthCursor: null,
  sport: 'running',
  year: 'all',
  page: 1
};

function t(key) {
  return window.dongyiCopy?.[state.language]?.[key] ?? window.dongyiCopy?.zh?.[key] ?? key;
}

function locale() {
  return state.language === 'en' ? 'en-US' : 'zh-CN';
}

function todayStamp() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

function parseStamp(stamp) {
  const [year, month, day] = stamp.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatStamp(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(stamp, amount) {
  const date = parseStamp(stamp);
  date.setUTCDate(date.getUTCDate() + amount);
  return formatStamp(date);
}

function startOfWeek(stamp) {
  const date = parseStamp(stamp);
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return formatStamp(date);
}

function formatKm(value, digits = 1) {
  return Number(value || 0).toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatDuration(seconds) {
  const safe = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function formatPace(seconds) {
  if (!seconds) return '—';
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}'${String(rest).padStart(2, '0')}"`;
}

function formatBest(seconds) {
  if (!seconds) return '—';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function sportLabel(sport) {
  return t(`sport_${sport}`) || sport;
}

function runs() {
  return state.data.activities.filter(activity => activity.sport === 'running');
}

function inRange(activity, start, end) {
  return activity.date >= start && activity.date <= end;
}

function sumDistance(list) {
  return list.reduce((total, activity) => total + activity.distanceKm, 0);
}

function sumDuration(list) {
  return list.reduce((total, activity) => total + activity.durationSec, 0);
}

function longestStreak(dates) {
  const unique = [...new Set(dates)].sort();
  let best = 0;
  let current = 0;
  let previous = null;
  for (const stamp of unique) {
    current = previous && addDays(previous, 1) === stamp ? current + 1 : 1;
    best = Math.max(best, current);
    previous = stamp;
  }
  return best;
}

function currentStreak(dates, today) {
  const set = new Set(dates);
  let cursor = set.has(today) ? today : addDays(today, -1);
  if (!set.has(cursor)) return 0;
  let count = 0;
  while (set.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

function heatLevel(km) {
  if (km <= 0) return 0;
  if (km < 6) return 1;
  if (km < 12) return 2;
  if (km < 18) return 3;
  return 4;
}

function dailyDistance(list) {
  const map = new Map();
  for (const activity of list) {
    map.set(activity.date, (map.get(activity.date) || 0) + activity.distanceKm);
  }
  return map;
}

function renderLead() {
  const lead = document.getElementById('running-lead');
  if (!state.data) return;
  const first = state.data.firstDate;
  const last = state.data.lastDate;
  lead.textContent = state.language === 'en'
    ? `Runs from ${first} to ${last}.`
    : `记录从 ${first} 到 ${last}。`;
}

function renderSummary() {
  const today = todayStamp();
  const year = today.slice(0, 4);
  const month = today.slice(0, 7);
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const running = runs();
  const yearRuns = running.filter(activity => activity.date.startsWith(year));
  const monthRuns = running.filter(activity => activity.date.startsWith(month));
  const weekRuns = running.filter(activity => inRange(activity, weekStart, weekEnd));
  const dates = running.map(activity => activity.date);

  document.getElementById('stat-year').textContent = `${formatKm(sumDistance(yearRuns))} km`;
  document.getElementById('stat-year-meta').textContent = `${yearRuns.length} ${t('runs')} · ${formatKm(sumDuration(yearRuns) / 3600)} ${t('hours')}`;
  document.getElementById('stat-month').textContent = `${formatKm(sumDistance(monthRuns))} km`;
  document.getElementById('stat-month-meta').textContent = `${monthRuns.length} ${t('runs')} · ${formatKm(sumDuration(monthRuns) / 3600)} ${t('hours')}`;
  document.getElementById('stat-week').textContent = `${formatKm(sumDistance(weekRuns))} km`;
  document.getElementById('stat-week-meta').textContent = `${weekRuns.length} ${t('runs')} · ${formatKm(sumDuration(weekRuns) / 3600)} ${t('hours')}`;

  const streak = currentStreak(dates, today);
  document.getElementById('stat-streak').textContent = `${streak} ${t('days')}`;
  document.getElementById('stat-streak-meta').textContent = `${t('longestStreak')} ${longestStreak(dates)} ${t('days')}`;

  document.getElementById('total-distance').textContent = formatKm(sumDistance(running));
  document.getElementById('total-count').textContent = String(running.length);
  document.getElementById('total-hours').textContent = formatKm(sumDuration(running) / 3600);
  document.getElementById('total-range').textContent = `${state.data.firstDate} – ${state.data.lastDate}`;
}

function renderHeatmapYears() {
  const years = [...new Set(runs().map(activity => activity.date.slice(0, 4)))].sort();
  if (!state.heatmapYear) state.heatmapYear = years.at(-1);
  const wrap = document.getElementById('heatmap-years');
  wrap.replaceChildren();
  for (const year of years) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = year;
    button.setAttribute('aria-pressed', String(year === state.heatmapYear));
    button.addEventListener('click', () => {
      state.heatmapYear = year;
      renderHeatmap();
    });
    wrap.append(button);
  }
}

function renderHeatmap() {
  renderHeatmapYears();
  const year = state.heatmapYear;
  const distances = dailyDistance(runs().filter(activity => activity.date.startsWith(year)));
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const gridStart = startOfWeek(start);
  const heatmap = document.getElementById('heatmap');
  heatmap.replaceChildren();

  const labels = document.getElementById('heatmap-labels');
  labels.innerHTML = `<span></span><span>${t('mon')}</span><span></span><span>${t('wed')}</span><span></span><span>${t('fri')}</span><span></span><span></span>`;

  const weeks = document.createElement('div');
  weeks.className = 'heatmap-weeks';
  let cursor = gridStart;
  let lastMonth = '';
  while (cursor <= end || parseStamp(cursor).getUTCDay() !== 1) {
    const week = document.createElement('div');
    week.className = 'heatmap-week';
    const monthLabel = document.createElement('span');
    monthLabel.className = 'heatmap-month';
    const month = cursor.slice(0, 7);
    if (cursor >= start && month !== lastMonth && cursor.slice(8) <= '07') {
      monthLabel.textContent = new Date(`${cursor}T00:00:00Z`).toLocaleString(locale(), { month: 'short', timeZone: 'UTC' });
      lastMonth = month;
    }
    week.append(monthLabel);
    for (let day = 0; day < 7; day++) {
      const cell = document.createElement('span');
      const stamp = addDays(cursor, day);
      const km = distances.get(stamp) || 0;
      cell.className = `heat heat-${stamp < start || stamp > end ? 'empty' : heatLevel(km)}`;
      if (stamp >= start && stamp <= end) {
        cell.title = km ? `${stamp}: ${formatKm(km)} km` : stamp;
      }
      week.append(cell);
    }
    weeks.append(week);
    cursor = addDays(cursor, 7);
    if (cursor > end && parseStamp(addDays(cursor, -1)).getUTCDay() === 0) break;
  }
  const weekNodes = [...weeks.children];
  for (const week of weekNodes.slice(-3)) {
    const label = week.querySelector('.heatmap-month');
    if (label?.textContent) label.classList.add('heatmap-month-end');
  }
  heatmap.append(weeks);
  fitHeatmap();
}

function fitHeatmap() {
  const heatmap = document.getElementById('heatmap');
  const frame = heatmap?.closest('.heatmap-frame');
  const scroll = heatmap?.closest('.heatmap-scroll');
  const weeks = heatmap?.querySelectorAll('.heatmap-week').length || 0;
  if (!heatmap || !frame || !scroll || !weeks) return;
  const gap = scroll.clientWidth < 420 ? 1 : 2;
  const size = Math.max(3, Math.floor((scroll.clientWidth - (weeks - 1) * gap) / weeks));
  frame.style.setProperty('--heat-gap', `${gap}px`);
  frame.style.setProperty('--heat-size', `${size}px`);
  heatmap.style.width = '100%';
  scroll.scrollLeft = 0;
  pruneMonthLabels();
}

function pruneMonthLabels() {
  const labels = [...document.querySelectorAll('.heatmap-month')].filter(label => label.textContent);
  let occupied = -Infinity;
  for (const label of labels) {
    const box = label.getBoundingClientRect();
    if (box.left < occupied + 6) label.textContent = '';
    else occupied = box.right;
  }
}

const VDOT_DISTANCES = { '5k': 5000, '10k': 10000, half: 21097.5, marathon: 42195 };
const VDOT_WINDOW_DAYS = 90;

function vdotFromEffort(meters, seconds) {
  if (!meters || !seconds || seconds <= 0) return null;
  const minutes = seconds / 60;
  let speed;
  if (meters >= 1200) speed = meters / minutes;
  else if (meters > 800) {
    const ratio = 1600 / meters;
    const blend = (1600 - meters) / 800;
    speed = 1600 / (minutes * (ratio + 0.1 * blend));
  } else {
    speed = 1600 / (minutes * (800 / meters) * 2.1);
  }
  const vo2 = 0.182258 * speed + 0.000104 * speed * speed - 4.6;
  const fraction = 0.8 + 0.298956 * Math.exp(-0.193261 * minutes) + 0.189439 * Math.exp(-0.012778 * minutes);
  const value = vo2 / fraction;
  if (!(value > 0) || value >= 100) return null;
  return value;
}

function formatVdot(value) {
  return Number(value).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function effortLabel(key) {
  return t(`best${key === '5k' ? '5k' : key === '10k' ? '10k' : key === 'half' ? 'Half' : 'Marathon'}`);
}

function runVdot(activity) {
  let best = null;
  for (const [key, meters] of Object.entries(VDOT_DISTANCES)) {
    const seconds = activity.best?.[key];
    const value = vdotFromEffort(meters, seconds);
    if (value != null && (!best || value > best.value)) {
      best = { value, key, seconds, date: activity.date };
    }
  }
  return best;
}

function vdotEfforts() {
  const byDate = new Map();
  for (const activity of runs()) {
    const effort = runVdot(activity);
    if (!effort) continue;
    const current = byDate.get(effort.date);
    if (!current || effort.value > current.value) byDate.set(effort.date, effort);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function rollingFitness(efforts) {
  return efforts.map(effort => {
    const start = addDays(effort.date, 1 - VDOT_WINDOW_DAYS);
    let top = effort;
    for (const item of efforts) {
      if (item.date < start) continue;
      if (item.date > effort.date) break;
      if (item.value > top.value) top = item;
    }
    return { date: effort.date, value: top.value, source: top, effort };
  });
}

function daysBetween(start, end) {
  return Math.round((parseStamp(end).getTime() - parseStamp(start).getTime()) / 86400000);
}

function smoothFitness(series) {
  const halfLife = 21;
  let value = series[0].value;
  return series.map((point, index) => {
    if (index) {
      const days = Math.max(1, daysBetween(series[index - 1].date, point.date));
      const weight = 1 - Math.exp(-Math.LN2 * days / halfLife);
      value += weight * (point.value - value);
    }
    return { ...point, smooth: value };
  });
}

function smoothPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let path = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let index = 0; index < points.length - 1; index++) {
    const previous = points[index - 1] || points[index];
    const current = points[index];
    const next = points[index + 1];
    const after = points[index + 2] || next;
    const control1 = {
      x: current.x + (next.x - previous.x) / 6,
      y: current.y + (next.y - previous.y) / 6
    };
    const control2 = {
      x: next.x - (after.x - current.x) / 6,
      y: next.y - (after.y - current.y) / 6
    };
    path += ` C${control1.x.toFixed(1)} ${control1.y.toFixed(1)} ${control2.x.toFixed(1)} ${control2.y.toFixed(1)} ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
  }
  return path;
}

function currentFitness(series, today) {
  const start = addDays(today, 1 - VDOT_WINDOW_DAYS);
  let top = null;
  for (const point of series) {
    if (point.date < start || point.date > today) continue;
    if (!top || point.effort.value > top.value) top = point.effort;
  }
  return top;
}

function renderBests() {
  const labels = [
    ['5k', t('best5k')],
    ['10k', t('best10k')],
    ['half', t('bestHalf')],
    ['marathon', t('bestMarathon')]
  ];
  const best = {};
  for (const activity of runs()) {
    for (const [key, seconds] of Object.entries(activity.best || {})) {
      if (!best[key] || seconds < best[key].seconds) best[key] = { seconds, date: activity.date };
    }
  }
  const wrap = document.getElementById('bests');
  wrap.replaceChildren();
  for (const [key, label] of labels) {
    const item = document.createElement('article');
    item.className = 'best-item';
    const title = document.createElement('h3');
    title.textContent = label;
    const value = document.createElement('p');
    value.className = 'stat-value';
    value.textContent = best[key] ? formatBest(best[key].seconds) : '—';
    const meta = document.createElement('p');
    meta.className = 'stat-meta';
    meta.textContent = best[key] ? best[key].date : t('noBest');
    item.append(title, value, meta);
    wrap.append(item);
  }
}

function renderVdot() {
  const currentEl = document.getElementById('vdot-current');
  const currentMeta = document.getElementById('vdot-current-meta');
  const peakEl = document.getElementById('vdot-peak');
  const peakMeta = document.getElementById('vdot-peak-meta');
  const chart = document.getElementById('vdot-chart');
  const efforts = vdotEfforts();
  const series = smoothFitness(rollingFitness(efforts));
  chart.replaceChildren();
  if (!series.length) {
    currentEl.textContent = '—';
    peakEl.textContent = '—';
    currentMeta.textContent = t('vdotEmpty');
    peakMeta.textContent = '';
    return;
  }

  const today = todayStamp();
  const current = currentFitness(series, today) || series.at(-1).source;
  const peak = efforts.reduce((best, item) => item.value > best.value ? item : best, efforts[0]);
  currentEl.textContent = formatVdot(current.value);
  currentMeta.textContent = `${t('vdotWindow')} · ${effortLabel(current.key)} ${formatBest(current.seconds)} · ${current.date}`;
  peakEl.textContent = formatVdot(peak.value);
  peakMeta.textContent = `${effortLabel(peak.key)} ${formatBest(peak.seconds)} · ${peak.date}`;
  drawVdotChart(chart, series, peak);
}

function drawVdotChart(chart, series, peak) {
  const width = Math.max(280, chart.clientWidth || 720);
  const height = 196;
  const pad = { top: 12, right: 8, bottom: 28, left: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const values = series.map(point => point.smooth);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const yMin = Math.floor(minValue - 1);
  const yMax = Math.ceil(maxValue + 1);
  const ySpan = Math.max(4, yMax - yMin);
  const start = parseStamp(series[0].date).getTime();
  const end = parseStamp(series.at(-1).date).getTime();
  const xSpan = Math.max(1, end - start);
  const xOf = stamp => pad.left + ((parseStamp(stamp).getTime() - start) / xSpan) * innerW;
  const yOf = value => pad.top + ((yMin + ySpan - value) / ySpan) * innerH;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t('vdotTitle'));

  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const value = yMin + (ySpan * i) / ticks;
    const y = yOf(value);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'vdot-grid');
    line.setAttribute('x1', String(pad.left));
    line.setAttribute('x2', String(width - pad.right));
    line.setAttribute('y1', String(y));
    line.setAttribute('y2', String(y));
    svg.append(line);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('class', 'vdot-axis');
    label.setAttribute('x', String(pad.left - 6));
    label.setAttribute('y', String(y + 3));
    label.setAttribute('text-anchor', 'end');
    label.textContent = formatVdot(value);
    svg.append(label);
  }

  const months = [];
  let cursor = series[0].date.slice(0, 7);
  const lastMonth = series.at(-1).date.slice(0, 7);
  while (cursor <= lastMonth) {
    months.push(cursor);
    const [year, month] = cursor.split('-').map(Number);
    cursor = formatStamp(new Date(Date.UTC(year, month, 1))).slice(0, 7);
  }
  const step = months.length > 10 ? Math.ceil(months.length / 8) : 1;
  for (const [index, month] of months.entries()) {
    if (index % step) continue;
    const stamp = month === series[0].date.slice(0, 7) ? series[0].date : `${month}-01`;
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('class', 'vdot-axis');
    label.setAttribute('x', String(xOf(stamp)));
    label.setAttribute('y', String(height - 8));
    label.setAttribute('text-anchor', index === 0 ? 'start' : 'middle');
    label.textContent = new Date(`${stamp}T00:00:00Z`).toLocaleString(locale(), { month: 'short', year: month.endsWith('-01') || index === 0 ? '2-digit' : undefined, timeZone: 'UTC' });
    svg.append(label);
  }

  for (const point of series) {
    if (point.effort.value < yMin) continue;
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const isPeak = point.effort.date === peak.date && point.effort.key === peak.key;
    dot.setAttribute('class', isPeak ? 'vdot-peak' : 'vdot-dot');
    dot.setAttribute('cx', String(xOf(point.date)));
    dot.setAttribute('cy', String(yOf(point.effort.value)));
    dot.setAttribute('r', isPeak ? '3' : '1.6');
    svg.append(dot);
  }

  const curve = series.filter((point, index) => index % 7 === 0 || index === series.length - 1);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', 'vdot-line');
  path.setAttribute('d', smoothPath(curve.map(point => ({ x: xOf(point.date), y: yOf(point.smooth) }))));
  svg.append(path);

  const tooltip = document.createElement('div');
  tooltip.className = 'vdot-tooltip';
  tooltip.hidden = true;
  chart.append(svg, tooltip);

  for (const point of series) {
    const hit = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    hit.setAttribute('class', 'vdot-hit');
    hit.setAttribute('cx', String(xOf(point.date)));
    hit.setAttribute('cy', String(yOf(point.smooth)));
    hit.setAttribute('r', '8');
    hit.addEventListener('mouseenter', event => {
      tooltip.hidden = false;
      tooltip.textContent = `${point.date} · ${formatVdot(point.smooth)} · ${effortLabel(point.source.key)} ${formatBest(point.source.seconds)}`;
      const box = chart.getBoundingClientRect();
      tooltip.style.left = `${Math.min(box.width - 180, Math.max(0, event.clientX - box.left + 10))}px`;
      tooltip.style.top = `${Math.max(0, event.clientY - box.top - 28)}px`;
    });
    hit.addEventListener('mouseleave', () => { tooltip.hidden = true; });
    svg.append(hit);
  }
}

function trackSegments(track) {
  if (!Array.isArray(track) || !track.length) return [];
  if (Array.isArray(track[0]?.[0])) return track.filter(segment => Array.isArray(segment) && segment.length > 1);
  return track.length > 1 ? [track] : [];
}

function trackSvg(track) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  for (const segment of trackSegments(track)) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', segment.map((point, index) => `${index ? 'L' : 'M'}${point[0]} ${point[1]}`).join(' '));
    svg.append(path);
  }
  return svg;
}

function renderMonth() {
  if (!state.monthCursor) state.monthCursor = (state.data.lastDate || todayStamp()).slice(0, 7);
  const [year, month] = state.monthCursor.split('-').map(Number);
  const first = `${state.monthCursor}-01`;
  const lastDate = formatStamp(new Date(Date.UTC(year, month, 0)));
  const monthRuns = runs().filter(activity => activity.date.startsWith(state.monthCursor));
  const distances = dailyDistance(monthRuns);
  const tracks = new Map();
  for (const activity of monthRuns) {
    if (!trackSegments(activity.track).length) continue;
    const current = tracks.get(activity.date);
    if (!current || activity.distanceKm > current.distanceKm) tracks.set(activity.date, activity);
  }
  document.getElementById('month-title').textContent = new Date(`${first}T00:00:00Z`).toLocaleString(locale(), { year: 'numeric', month: 'long', timeZone: 'UTC' });
  document.getElementById('month-meta').textContent = `${monthRuns.length} ${t('runs')} · ${formatKm(sumDistance(monthRuns))} km`;

  const calendar = document.getElementById('month-calendar');
  calendar.replaceChildren();
  for (const label of [t('mon'), t('tue'), t('wed'), t('thu'), t('fri'), t('sat'), t('sun')]) {
    const head = document.createElement('span');
    head.className = 'month-dow';
    head.textContent = label;
    calendar.append(head);
  }
  const pad = (parseStamp(first).getUTCDay() + 6) % 7;
  for (let i = 0; i < pad; i++) calendar.append(document.createElement('span'));
  for (let day = 1; day <= Number(lastDate.slice(8)); day++) {
    const stamp = `${state.monthCursor}-${String(day).padStart(2, '0')}`;
    const cell = document.createElement('span');
    cell.className = 'month-day';
    const km = distances.get(stamp) || 0;
    if (km) cell.classList.add('has-run');
    const text = document.createElement('span');
    text.className = 'month-day-text';
    const label = document.createElement('strong');
    label.textContent = String(day);
    text.append(label);
    if (km) {
      const distance = document.createElement('em');
      distance.textContent = formatKm(km);
      text.append(distance);
    }
    cell.append(text);
    const featured = tracks.get(stamp);
    if (featured) cell.append(trackSvg(featured.track));
    calendar.append(cell);
  }
}

function filteredActivities() {
  return state.data.activities
    .filter(activity => state.sport === 'all' || activity.sport === state.sport)
    .filter(activity => state.year === 'all' || activity.date.startsWith(state.year))
    .slice()
    .reverse();
}

function renderFilters() {
  const sports = document.getElementById('sport-filters');
  sports.replaceChildren();
  for (const sport of ['all', ...SPORTS]) {
    if (sport !== 'all' && !state.data.activities.some(activity => activity.sport === sport)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = sport === 'all' ? t('allSports') : sportLabel(sport);
    button.setAttribute('aria-pressed', String(state.sport === sport));
    button.addEventListener('click', () => {
      state.sport = sport;
      state.page = 1;
      renderLog();
    });
    sports.append(button);
  }
  const years = [...new Set(state.data.activities.map(activity => activity.date.slice(0, 4)))].sort().reverse();
  const select = document.getElementById('log-year');
  const current = state.year;
  select.replaceChildren();
  const all = document.createElement('option');
  all.value = 'all';
  all.textContent = t('allYears');
  select.append(all);
  for (const year of years) {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    select.append(option);
  }
  select.value = current;
}

function renderLog() {
  renderFilters();
  const list = filteredActivities();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  state.page = Math.min(state.page, pages);
  const start = (state.page - 1) * PAGE_SIZE;
  const slice = list.slice(start, start + PAGE_SIZE);
  document.getElementById('log-count').textContent = `${list.length} ${t('activities')}`;
  const body = document.getElementById('log-body');
  body.replaceChildren();
  for (const activity of slice) {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${activity.date} ${activity.time}</td>
      <td>${sportLabel(activity.sport)}</td>
      <td>${activity.distanceKm ? `${formatKm(activity.distanceKm, 2)} km` : '—'}</td>
      <td>${formatDuration(activity.durationSec)}</td>
      <td>${activity.sport === 'running' || activity.sport === 'hiking' ? formatPace(activity.paceSec) : '—'}</td>
      <td>${activity.heartRate || '—'}</td>
    `;
    body.append(row);
  }
  document.getElementById('log-page').textContent = `${state.page} / ${pages}`;
  document.getElementById('log-prev').disabled = state.page <= 1;
  document.getElementById('log-next').disabled = state.page >= pages;
}

function render() {
  if (!state.data) return;
  state.language = document.documentElement.lang.startsWith('en') ? 'en' : 'zh';
  renderLead();
  renderSummary();
  renderHeatmap();
  renderBests();
  renderVdot();
  renderMonth();
  renderLog();
}

async function load() {
  const status = document.getElementById('running-status');
  try {
    const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    const response = await fetch(local ? 'https://dongyi.me/running/activities.json' : '/running/activities.json');
    if (!response.ok) throw new Error('missing');
    state.data = await response.json();
    document.getElementById('running-app').hidden = false;
    status.hidden = true;
    render();
  } catch {
    status.hidden = false;
    status.textContent = t('runningError');
  }
}

document.getElementById('month-prev').addEventListener('click', () => {
  const [year, month] = state.monthCursor.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));
  state.monthCursor = formatStamp(date).slice(0, 7);
  renderMonth();
});
document.getElementById('month-next').addEventListener('click', () => {
  const [year, month] = state.monthCursor.split('-').map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  state.monthCursor = formatStamp(date).slice(0, 7);
  renderMonth();
});
document.getElementById('log-year').addEventListener('change', event => {
  state.year = event.target.value;
  state.page = 1;
  renderLog();
});
document.getElementById('log-prev').addEventListener('click', () => {
  state.page -= 1;
  renderLog();
});
document.getElementById('log-next').addEventListener('click', () => {
  state.page += 1;
  renderLog();
});
document.addEventListener('dongyi:language', render);
window.addEventListener('resize', () => {
  fitHeatmap();
  if (state.data) renderVdot();
});
load();
