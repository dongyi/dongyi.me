const copy = {
  zh: {
    greeting: '你好，我是 Dongyi。', intro: '写代码，也跑步。\n这里是我做的几个小产品。',
    portraitAlt: '复古胶片风格的马拉松跑者',
    products: '一些产品',
    contact: '联系我',
    cadenceCategory: '跑步', cadenceDescription: '一个帮助稳定步频的跑步节拍器。',
    lsCategory: '学习', lsDescription: '用播客逐句精听、跟读，练习英语。',
    raceCategory: '探索', raceDescription: '发现跑步赛事，找找下一场跑哪里。',
    newTab: '（在新标签页打开）', title: 'Dongyi',
    description: 'Dongyi 的个人网站。探索我的产品：Cadence 跑步节拍器、100ls 英语听力练习和 RaceWhere 赛事发现。',
    ogDescription: 'Cadence · 100ls · RaceWhere。',
    navHome: '首页', navRunning: '跑步',
    runningTitle: '跑步', runningLead: '把跑过的路记下来。', runningLoading: '正在读取记录…', runningError: '暂时读不到跑步记录。',
    yearDistance: '今年', monthDistance: '本月', weekDistance: '本周', streak: '连续跑步',
    km: '公里', runs: '次跑步', hours: '小时', days: '天', longestStreak: '最长',
    heatmap: '活动热力图', less: '少', more: '多',
    bests: '个人最佳', best5k: '5 公里', best10k: '10 公里', bestHalf: '半程马拉松', bestMarathon: '全程马拉松', noBest: '暂无',
    vdotTitle: '跑力', vdotNote: '按最佳分段估算的 VDOT', vdotCurrent: '当前', vdotPeak: '峰值',
    vdotWindow: '近 90 天', vdotEmpty: '还没有可用于估算的分段。',
    prevMonth: '上个月', nextMonth: '下个月',
    activityLog: '活动记录', year: '年份', allSports: '全部', allYears: '全部', activities: '次活动',
    colDate: '日期', colType: '类型', colDistance: '距离', colDuration: '时长', colPace: '配速', colHeart: '心率',
    prevPage: '上一页', nextPage: '下一页',
    sport_running: '跑步', sport_cycling: '骑行', sport_training: '训练', sport_hiking: '徒步', sport_swimming: '游泳',
    mon: '一', tue: '二', wed: '三', thu: '四', fri: '五', sat: '六', sun: '日',
    runningPageTitle: '跑步 · Dongyi',
    runningDescription: 'Dongyi 的跑步记录：里程、热力图、轨迹、个人最佳、跑力和活动列表。',
    runningOgDescription: 'Dongyi 的跑步记录。'
  },
  en: {
    greeting: 'Hi, I’m Dongyi.', intro: 'I write code and go for runs.\nHere are a few things I’ve made.',
    portraitAlt: 'Vintage film-style artwork of a marathon runner',
    products: 'A few projects',
    contact: 'Contact me',
    cadenceCategory: 'Running', cadenceDescription: 'A running metronome for a steadier cadence.',
    lsCategory: 'Learning', lsDescription: 'Practice English with podcasts, one sentence at a time.',
    raceCategory: 'Discovery', raceDescription: 'Discover running events and find your next race.',
    newTab: ' (opens in a new tab)', title: 'Dongyi',
    description: 'Products by Dongyi: Cadence, a running metronome; 100ls, English listening practice; and RaceWhere, running event discovery.',
    ogDescription: 'Products by Dongyi: Cadence · 100ls · RaceWhere.',
    navHome: 'Home', navRunning: 'Running',
    runningTitle: 'Running', runningLead: 'A log of the miles.', runningLoading: 'Loading activities…', runningError: 'The running log could not be loaded.',
    yearDistance: 'This year', monthDistance: 'This month', weekDistance: 'This week', streak: 'Current streak',
    km: 'km', runs: 'runs', hours: 'hours', days: 'days', longestStreak: 'Longest',
    heatmap: 'Activity heatmap', less: 'Less', more: 'More',
    bests: 'Personal bests', best5k: '5 km', best10k: '10 km', bestHalf: 'Half marathon', bestMarathon: 'Marathon', noBest: 'None yet',
    vdotTitle: 'Fitness', vdotNote: 'VDOT estimated from best splits', vdotCurrent: 'Current', vdotPeak: 'Peak',
    vdotWindow: 'Last 90 days', vdotEmpty: 'No splits available for an estimate yet.',
    prevMonth: 'Previous month', nextMonth: 'Next month',
    activityLog: 'Activities', year: 'Year', allSports: 'All', allYears: 'All', activities: 'activities',
    colDate: 'Date', colType: 'Type', colDistance: 'Distance', colDuration: 'Time', colPace: 'Pace', colHeart: 'HR',
    prevPage: 'Previous', nextPage: 'Next',
    sport_running: 'Run', sport_cycling: 'Ride', sport_training: 'Workout', sport_hiking: 'Hike', sport_swimming: 'Swim',
    mon: 'M', tue: 'T', wed: 'W', thu: 'T', fri: 'F', sat: 'S', sun: 'S',
    runningPageTitle: 'Running · Dongyi',
    runningDescription: 'Dongyi’s running log: distance, heatmap, route shapes, personal bests, fitness and recent activities.',
    runningOgDescription: 'Dongyi’s running log.'
  }
};
window.dongyiCopy = copy;
function setLanguage(language) {
  const selected = copy[language] ? language : 'zh';
  const text = copy[selected];
  document.documentElement.lang = selected === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const key = element.dataset.i18n;
    if (!text[key]) return;
    element.replaceChildren();
    text[key].split('\n').forEach((line, index) => {
      if (index) element.append(document.createElement('br'));
      element.append(document.createTextNode(line));
    });
  });
  document.querySelectorAll('[data-language]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.language === selected)));
  document.querySelectorAll('[data-i18n-alt]').forEach(element => { element.alt = text[element.dataset.i18nAlt]; });
  const runningPage = document.body.dataset.page === 'running';
  document.title = runningPage ? text.runningPageTitle : text.title;
  document.querySelector('meta[name="description"]').content = runningPage ? text.runningDescription : text.description;
  document.querySelector('meta[property="og:title"]').content = runningPage ? text.runningPageTitle : text.title;
  document.querySelector('meta[property="og:description"]').content = runningPage ? text.runningOgDescription : text.ogDescription;
  document.querySelector('.wordmark').setAttribute('aria-label', selected === 'zh' ? 'Dongyi 首页' : 'Dongyi home');
  document.querySelector('.nav')?.setAttribute('aria-label', selected === 'zh' ? '网站导航' : 'Site');
  try { localStorage.setItem('dongyi-language', selected); } catch { /* Storage may be disabled. */ }
  document.dispatchEvent(new CustomEvent('dongyi:language', { detail: selected }));
}
document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => setLanguage(button.dataset.language)));
let savedLanguage;
try { savedLanguage = localStorage.getItem('dongyi-language'); } catch { /* Use the default language. */ }
setLanguage(savedLanguage || 'zh');
document.getElementById('year').textContent = String(new Date().getFullYear());
