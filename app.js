import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, doc, addDoc, updateDoc, setDoc, deleteDoc, writeBatch, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyCtJa2kKvwjGQlqNCdEg1U_dTCxTKDgygM",
  authDomain: "yala-ramadan.firebaseapp.com",
  projectId: "yala-ramadan",
  storageBucket: "yala-ramadan.firebasestorage.app",
  messagingSenderId: "257511953588",
  appId: "1:257511953588:web:c1ed1cbf174732f35c73e1"
});
const db = getFirestore(app), auth = getAuth(app);
const ADMIN = "ahmed@gmail.com";

const data = { teams: [], players: [], matches: [], settings: [], news: [] };
let admin = false, offset = 0, editId = null, leagueTab = 0, teamTab = 0, roundFilter = "all";
let matchTab = "details", scorerSubTab = "scorers", clubFixturesFilter = "upcoming";
let playerMode = "add", playerSearch = "", editPlayerId = "";
let teamMode = "add", teamSearch = "", editTeamId = "";
let eventFormOpen = false;

let activeLeagueId = "main";
let newTournamentName = "";
let twoLegged = false;
let autoRounds = true;
const UCL_MATCHES_PER_TEAM = 8;
let roundStartDate = new Date().toLocaleDateString("en-CA");
let roundStartTime = "21:00";
let roundStepMin = 60;
let manualGroup = "الدوري", manualRound = "1", manualT1 = "", manualT2 = "", manualDate = new Date().toLocaleDateString("en-CA"), manualTime = "21:00";

const TEAM_TABS = ["المباريات", "الترتيب", "اللاعبون", "المعلومات", "الإحصائيات"];

const draft = {
  g4: { A: ["", "", "", ""], B: ["", "", "", ""], C: ["", "", "", ""], D: ["", "", "", ""] },
  g8: Object.fromEntries([..."ABCDEFGH"].map(g => [g, ["", "", "", ""]])),
  league: ["", "", "", "", "", ""],
  ucl: ["", "", "", "", "", "", "", ""],
  ko: { round: "ربع النهائي", pairs: [["", ""], ["", ""], ["", ""], ["", ""]] }
};

const roundDraft = {
  roundNum: "1",
  date: new Date().toLocaleDateString("en-CA"),
  slots: [{ matchId: "", time: "21:00" }, { matchId: "", time: "22:00" }, { matchId: "", time: "23:00" }, { matchId: "", time: "00:00" }]
};

const LEAGUE_TABS = ["المباريات", "الترتيب", "الأخبار", "الهدافون", "المساهمون"];
const KO = ["ملحق", "دور الـ16", "ربع النهائي", "نصف النهائي", "النهائي"];
const FORMATS = {
  g4: "4 مجموعات (4 فرق لكل مجموعة)",
  g8: "8 مجموعات (كأس العالم)",
  league: "دوري كامل (الكل ضد الكل)",
  ucl: "نظام الدوري الموحد (دوري الأبطال - 8 ماتشات لكل فريق)",
  ko: "إقصائيات مباشرة (خروج المغلوب)"
};

function getAllTournaments() {
  return data.settings;
}
function currentLeagueDoc() {
  return data.settings.find(x => x.id === activeLeagueId) || data.settings[0] || { id: "main", title: "دورة جديدة", format: "g4" };
}
function curLeagueKey() {
  return currentLeagueDoc()?.id || "main";
}
function belongsToActiveLeague(item) {
  const lid = curLeagueKey();
  if (!item.leagueId) return lid === "main";
  return item.leagueId === lid;
}
const leagueTeams = () => data.teams.filter(belongsToActiveLeague);
const leaguePlayers = () => data.players.filter(belongsToActiveLeague);
const leagueMatches = () => data.matches.filter(belongsToActiveLeague);
const leagueNews = () => data.news.filter(belongsToActiveLeague);

const format = () => currentLeagueDoc()?.format || "g4";
const leagueTitle = () => currentLeagueDoc()?.title || "دورة جديدة";
const groupNames = () => ({ g4: [..."ABCD"], g8: [..."ABCDEFGH"], league: ["الدوري"], ucl: ["مرحلة الدوري"], ko: KO })[format()] || ["الدوري"];
const label = g => g?.length === 1 ? "مجموعة " + g : g;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const img = (src, cls = "") => src ? `<img class="${cls}" src="${esc(src)}" alt="">` : "";
const team = id => leagueTeams().find(t => t.id === id) || data.teams.find(t => t.id === id) || { name: "فريق محذوف" };
const player = id => leaguePlayers().find(p => p.id === id) || data.players.find(p => p.id === id);
const day = d => d.toLocaleDateString("en-CA");
const dateOf = m => m.date || (m.createdAt ? day(m.createdAt.toDate?.() || new Date(m.createdAt)) : "");
const played = m => [m.score1, m.score2].every(v => v !== null && v !== undefined && v !== "");
const roundText = r => !r ? "" : String(r).startsWith("الجولة") ? String(r) : "الجولة " + r;
const isGoalEvent = e => !e.type || e.type === "goal";

const sorted = list => [...list].sort((a, b) =>
  (+a.round || 999) - (+b.round || 999) ||
  dateOf(a).localeCompare(dateOf(b)) ||
  String(a.time || "").localeCompare(String(b.time || ""))
);

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function addMin(timeStr, mins) {
  if (!timeStr) return "";
  const [h, m] = String(timeStr).split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return timeStr;
  const total = ((h * 60 + m + (+mins || 0)) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function addDays(dateStr, days) {
  const d = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  if (isNaN(d.getTime())) return day(new Date());
  d.setDate(d.getDate() + (+days || 0));
  return day(d);
}

function roundRobin(teamIds, isTwoLegged = false) {
  const listIds = [...teamIds];
  if (listIds.length < 2) return [];
  if (listIds.length % 2 === 1) listIds.push(null);

  const n = listIds.length;
  const roundsCount = n - 1;
  const half = n / 2;
  const rot = [...listIds];
  const leg1 = [];

  for (let r = 0; r < roundsCount; r++) {
    const dayMatches = [];
    for (let i = 0; i < half; i++) {
      const a = rot[i], b = rot[n - 1 - i];
      if (!a || !b) continue;
      const t1 = (r + i) % 2 === 0 ? a : b;
      const t2 = t1 === a ? b : a;
      dayMatches.push({ team1Id: t1, team2Id: t2 });
    }
    leg1.push(dayMatches);
    const fixed = rot[0];
    const rest = rot.slice(1);
    rest.unshift(rest.pop());
    rot.splice(0, rot.length, fixed, ...rest);
  }

  if (!isTwoLegged) return leg1;
  const leg2 = leg1.map(ms => ms.map(m => ({ team1Id: m.team2Id, team2Id: m.team1Id })));
  return [...leg1, ...leg2];
}

function uclSwissSchedule(teamIds, matchesPerTeam = UCL_MATCHES_PER_TEAM, isTwoLegged = false) {
  const ids = [...new Set(teamIds.filter(Boolean))];
  if (ids.length < 2) return [];
  const cap = Math.max(1, Math.min(matchesPerTeam, ids.length - 1));
  const counts = Object.fromEntries(ids.map(id => [id, 0]));
  const playedPairs = new Set();
  const pairs = [];

  const pairKey = (a, b) => [a, b].sort().join("__");

  // تمريرة أولى لضمان وصول كل فريق لأقرب حد ممكن من الماتشات المطلوبة (مثلاً 8 ماتشات)
  for (let pass = 0; pass < cap; pass++) {
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i];
      if (counts[a] >= cap) continue;

      const candidates = ids
        .filter(b => b !== a && counts[b] < cap && !playedPairs.has(pairKey(a, b)))
        .sort((x, y) => counts[x] - counts[y]);

      if (candidates.length) {
        const b = candidates[0];
        playedPairs.add(pairKey(a, b));
        counts[a]++;
        counts[b]++;
        pairs.push(pairs.length % 2 === 0 ? { team1Id: a, team2Id: b } : { team1Id: b, team2Id: a });
      }
    }
  }

  // تمريرة ثانية لأي فريق لسه ناقصه ماتشات بعدد فردي من الفرق
  for (let i = 0; i < ids.length; i++) {
    const a = ids[i];
    while (counts[a] < cap) {
      const fallback = ids
        .filter(b => b !== a && !playedPairs.has(pairKey(a, b)))
        .sort((x, y) => counts[x] - counts[y]);
      if (!fallback.length) break;
      const b = fallback[0];
      playedPairs.add(pairKey(a, b));
      counts[a]++;
      counts[b]++;
      pairs.push({ team1Id: a, team2Id: b });
    }
  }

  // تقسيم المواجهات إلى جولات بحيث لا يلعب نفس الفريق مرتين في نفس الجولة
  const rounds = [];
  const rem = [...pairs];
  while (rem.length) {
    const roundMs = [];
    const busy = new Set();
    for (let i = rem.length - 1; i >= 0; i--) {
      const m = rem[i];
      if (busy.has(m.team1Id) || busy.has(m.team2Id)) continue;
      busy.add(m.team1Id);
      busy.add(m.team2Id);
      roundMs.push(m);
      rem.splice(i, 1);
    }
    if (!roundMs.length) {
      roundMs.push(rem.shift());
    }
    rounds.push(roundMs);
  }

  if (!isTwoLegged) return rounds;
  const returnRounds = rounds.map(ms => ms.map(m => ({ team1Id: m.team2Id, team2Id: m.team1Id })));
  return [...rounds, ...returnRounds];
}

function formatHMS(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const r = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${r}`;
}

function getMatchClockLabel(m) {
  if (m.isLive) {
    const base = +m.liveBaseSec || 0;
    const startedAt = +m.liveStartedAt || Date.now();
    const elapsed = base + Math.floor((Date.now() - startedAt) / 1000);
    return `وقت المباراة: ${formatHMS(elapsed)}`;
  }
  if (played(m)) return "انتهت المباراة";
  if (m.date && m.time) {
    const target = new Date(`${m.date}T${m.time}`).getTime();
    if (!Number.isNaN(target)) {
      const diffSec = Math.floor((target - Date.now()) / 1000);
      if (diffSec > 0) return `تبدأ خلال: ${formatHMS(diffSec)}`;
      return "جاهزة للبدء";
    }
  }
  return m.time ? `الساعة ${m.time}` : "لم يحدد الموعد";
}

function getFanPreds(matchId) {
  try {
    const all = JSON.parse(localStorage.getItem("fan_match_preds_v1") || "{}");
    return all[matchId] || { homeWins: 0, drawWins: 0, awayWins: 0, lastPred: null };
  } catch {
    return { homeWins: 0, drawWins: 0, awayWins: 0, lastPred: null };
  }
}

function saveFanPred(matchId, winner, s1, s2) {
  const all = JSON.parse(localStorage.getItem("fan_match_preds_v1") || "{}");
  const cur = all[matchId] || { homeWins: 0, drawWins: 0, awayWins: 0, lastPred: null };
  if (winner === "home") cur.homeWins++;
  else if (winner === "draw") cur.drawWins++;
  else if (winner === "away") cur.awayWins++;
  cur.lastPred = { winner, s1: +s1 || 0, s2: +s2 || 0 };
  all[matchId] = cur;
  localStorage.setItem("fan_match_preds_v1", JSON.stringify(all));
}

function stats(pid) {
  const pObj = player(pid) || {};
  const ms = leagueMatches();
  const ts = leagueTeams();
  const ev = ms.flatMap(m => m.events || []);
  const goals = ev.filter(e => isGoalEvent(e) && e.playerId === pid).length + (+pObj.bonusGoals || 0);
  const assists = ev.filter(e => isGoalEvent(e) && e.assistId === pid).length + (+pObj.bonusAssists || 0);
  const yellows = ev.filter(e => e.type === "yellow" && e.playerId === pid).length + (+pObj.bonusYellows || 0);
  const reds = ev.filter(e => e.type === "red" && e.playerId === pid).length + (+pObj.bonusReds || 0);
  const appearances = ms.filter(m =>
    (m.events || []).some(e => e.playerId === pid || e.assistId === pid) ||
    ts.find(t => t.id === pObj.teamId) && played(m) && [m.team1Id, m.team2Id].includes(pObj.teamId)
  ).length + (+pObj.bonusApps || 0);
  const motm = +pObj.motm || 0;
  return { goals, assists, yellows, reds, appearances, motm, contrib: goals + assists, points: goals * 3 + assists };
}

const table = group => calc(leagueMatches().filter(m => m.group === group));
function calc(matches) {
  const rows = {};
  matches.forEach(m => {
    [[m.team1Id, m.score1, m.score2], [m.team2Id, m.score2, m.score1]].forEach(([id, f, a]) => {
      if (!id) return;
      const r = rows[id] ||= { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
      if (!played(m)) return;
      f = +f; a = +a; r.p++; r.gf += f; r.ga += a;
      if (f > a) { r.w++; r.pts += 3; } else if (f === a) { r.d++; r.pts++; } else r.l++;
    });
  });
  return Object.values(rows).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
}

const matchCard = m => `<a class="card match" href="#m/${m.id}">
  <small>${esc(leagueTitle())} | ${esc(label(m.group))}${m.round ? " | " + esc(roundText(m.round)) : ""} | ${dateOf(m)} ${esc(m.time || "")}</small>
  <div>${img(team(m.team1Id).logo)}<div>${esc(team(m.team1Id).name)}</div></div>
  <div class="score">${played(m) ? `${esc(m.score1)} - ${esc(m.score2)}` : (esc(m.time) || "ضد")}</div>
  <div>${img(team(m.team2Id).logo)}<div>${esc(team(m.team2Id).name)}</div></div>
  <small class="clock-pill" data-clock-match="${m.id}">${esc(getMatchClockLabel(m))}</small>
  ${m.pen1 ? `<small>ركلات الترجيح ${esc(m.pen1)} - ${esc(m.pen2)}</small>` : ""}
</a>`;

const list = a => sorted(a).map(matchCard).join("") || `<p class="card center">مفيش ماتشات</p>`;

const playerRow = p => {
  const s = stats(p.id);
  return `<div class="mini-card row player-clickable">
    <a class="player-link" href="#p/${p.id}" style="display:flex;align-items:center;gap:8px;flex:1">
      ${img(p.thumbPhoto || p.photo, "player-mini")}
      <div>
        <b>${esc(p.name)}</b>
        ${p.position ? `<div class="help">${esc(p.position)}</div>` : ""}
      </div>
    </a>
    <a class="player-stats-link" href="#p/${p.id}">أهداف ${s.goals} • صناعة ${s.assists}</a>
  </div>`;
};

function currentDate() { const d = new Date(); d.setDate(d.getDate() + offset); return day(d); }

function setDateByString(dateStr) {
  if (!dateStr) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = dateStr.split("-").map(Number);
  const picked = new Date(y, m - 1, d);
  offset = Math.round((picked - today) / 86400000);
  render();
}

function renderMatchTimeline(m) {
  const events = m.events || [];
  if (!events.length) return `<p class="card center help">لسه مفيش أحداث مسجلة في الماتش</p>`;

  const pName = pid => `<a href="#p/${pid}" style="text-decoration:underline">${esc(player(pid)?.name || "لاعب")}</a>`;

  return `<div class="timeline">${events.map((e, i) => {
    const type = e.type || "goal";
    const sideClass = e.teamId === m.team1Id ? "left" : e.teamId === m.team2Id ? "right" : "center-ev";
    const minBadge = e.minute ? `<span class="ev-min">د ${esc(e.minute)}'</span>` : "";
    const delBtn = admin ? `<button type="button" class="ev-del" data-ungoal="${i}" data-id="${m.id}" title="مسح الحدث">✕</button>` : "";
    const iconText = type === "yellow" ? "بطاقة" : type === "red" ? "طرد" : "هدف";
    const subText = type === "yellow"
      ? `كارت أصفر • <a href="#t/${e.teamId}">${esc(team(e.teamId).name)}</a>`
      : type === "red"
        ? `كارت أحمر • <a href="#t/${e.teamId}">${esc(team(e.teamId).name)}</a>`
        : (e.assistId ? `صناعة: ${pName(e.assistId)}` : `هدف • <a href="#t/${e.teamId}">${esc(team(e.teamId).name)}</a>`);
    const boxCls = type === "yellow" ? "ev-yellow" : type === "red" ? "ev-red" : "ev-goal";

    return `<div class="ev-wrap ${sideClass}">
      <div class="ev-box ${boxCls}">
        <span class="ev-icon">${iconText}</span>
        <div class="ev-info">
          <span class="ev-name">${pName(e.playerId)} ${minBadge}</span>
          <span class="ev-sub">${subText}</span>
        </div>
        ${delBtn}
      </div>
    </div>`;
  }).join("")}</div>`;
}

function renderMatchSubTabs(m) {
  const t1 = team(m.team1Id), t2 = team(m.team2Id);
  const tabsHtml = `<div class="tabs">
    <button type="button" data-mtab="details" class="${matchTab === "details" ? "on" : ""}">التفاصيل</button>
    <button type="button" data-mtab="scorers" class="${matchTab === "scorers" ? "on" : ""}">الهدافون</button>
    <button type="button" data-mtab="fans" class="${matchTab === "fans" ? "on" : ""}">ركن الجماهير</button>
  </div>`;

  if (matchTab === "details") {
    return `${tabsHtml}
      <div class="mini-card"><p>البطولة: <b>${esc(leagueTitle())}</b></p></div>
      <div class="mini-card"><p>الموعد: ${dateOf(m)} ${m.time ? "• الساعة " + esc(m.time) : ""}</p></div>
      <div class="mini-card"><p>الحكم: ${esc(m.referee) || "لم يحدد"}</p></div>
      ${m.notes ? `<div class="mini-card"><p class="help">${esc(m.notes)}</p></div>` : ""}
      <h3>أحداث الماتش</h3>
      ${renderMatchTimeline(m)}`;
  }

  if (matchTab === "scorers") {
    const ps = leaguePlayers();
    const matchPlayers = ps.filter(p => [m.team1Id, m.team2Id].includes(p.teamId));
    const listPool = matchPlayers.length ? matchPlayers : ps;
    const ranked = listPool
      .map(p => ({ p, ...stats(p.id) }))
      .filter(x => scorerSubTab === "scorers" ? x.goals > 0 : x.assists > 0)
      .sort((a, b) => scorerSubTab === "scorers" ? (b.goals - a.goals) : (b.assists - a.assists));

    return `${tabsHtml}
      <div class="dual-btns">
        <button type="button" data-ssub="scorers" class="${scorerSubTab === "scorers" ? "on" : ""}">الهدافون</button>
        <button type="button" data-ssub="assists" class="${scorerSubTab === "assists" ? "on" : ""}">الصناع</button>
      </div>
      <div class="card shaded-list">
        ${ranked.length ? ranked.map((r, i) => `<div class="row shaded-row">
          <a href="#p/${r.p.id}" style="display:flex;align-items:center;gap:8px">
            <b>${i + 1}.</b>
            ${img(r.p.thumbPhoto || r.p.photo, "player-mini")}
            <div>
              <b>${esc(r.p.name)}</b>
              <div class="help">${esc(team(r.p.teamId).name)}</div>
            </div>
          </a>
          <b>${scorerSubTab === "scorers" ? `أهداف: ${r.goals}` : `صناعة: ${r.assists}`}</b>
        </div>`).join("") : `<p class="center help">لا توجد أرقام مسجلة في هذا القسم بعد</p>`}
      </div>`;
  }

  const fp = getFanPreds(m.id);
  return `${tabsHtml}
    <form id="fanPredForm" data-mid="${m.id}" class="card">
      <h3>ركن الجماهير — توقع الفائز والنتيجة</h3>
      <p class="help">توقع مين اللي هيفوز والنتيجة هتكون كام كام؟</p>
      <label>توقع الفائز
        <select name="winner" required>
          <option value="home">فوز ${esc(t1.name)} (${fp.homeWins} صوت)</option>
          <option value="draw">تعادل (${fp.drawWins} صوت)</option>
          <option value="away">فوز ${esc(t2.name)} (${fp.awayWins} صوت)</option>
        </select>
      </label>
      <div class="row">
        <label style="flex:1">أهداف ${esc(t1.name)}
          <input name="pred1" type="number" min="0" value="${fp.lastPred?.s1 ?? 0}" required>
        </label>
        <label style="flex:1">أهداف ${esc(t2.name)}
          <input name="pred2" type="number" min="0" value="${fp.lastPred?.s2 ?? 0}" required>
        </label>
      </div>
      <button>إرسال التوقع</button>
      ${fp.lastPred ? `<p class="help" style="color:var(--main);font-weight:700">آخر توقع مسجل: ${esc(t1.name)} ${fp.lastPred.s1} - ${fp.lastPred.s2} ${esc(t2.name)}</p>` : ""}
    </form>`;
}

function renderFullStandings(highlightTeamId = "") {
  const msAll = leagueMatches();
  const groupsHtml = groupNames().map(g => {
    const rows = table(g);
    const hasHighlight = highlightTeamId && rows.some(r => r.id === highlightTeamId);
    return `<div class="card scroll ${hasHighlight ? "active-club-card" : ""}">
      <h3>${label(g)}</h3>
      <table>
        <tr><th>#</th><th>الفريق</th><th>لعب</th><th>ف</th><th>ت</th><th>خ</th><th>+/-</th><th>ن</th></tr>
        ${rows.map((r, i) => {
          const isMe = highlightTeamId && r.id === highlightTeamId;
          return `<tr class="${isMe ? "active-club" : ""}">
            <td>${i + 1}</td>
            <td><a href="#t/${r.id}">${img(team(r.id).logo)} <b>${esc(team(r.id).name)}</b></a></td>
            <td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td>
            <td dir="ltr">${r.gf - r.ga}</td>
            <td><b>${r.pts}</b></td>
          </tr>`;
        }).join("")}
      </table>
      ${format() === "ucl" ? '<p class="help">أول 8 يتأهلوا مباشرة، ومن 9 لـ24 يلعبوا ملحق.</p>' : ""}
    </div>`;
  }).join("");

  const koHtml = format() === "league" ? "" : KO.map(k => {
    const ms = msAll.filter(m => m.group === k);
    return ms.length ? `<h3>${k}</h3>${list(ms)}` : "";
  }).join("");

  return groupsHtml + koHtml;
}

function renderTeamProfileTab(id, t, ms, r) {
  const ps = leaguePlayers();
  if (teamTab === 0) {
    const upcoming = ms.filter(m => !played(m));
    const finished = ms.filter(m => played(m));
    const activeList = clubFixturesFilter === "upcoming" ? upcoming : finished;
    return `
      <div class="dual-btns">
        <button type="button" data-cfilter="upcoming" class="${clubFixturesFilter === "upcoming" ? "on" : ""}">المباريات القادمة (${upcoming.length})</button>
        <button type="button" data-cfilter="finished" class="${clubFixturesFilter === "finished" ? "on" : ""}">المباريات المنتهية (${finished.length})</button>
      </div>
      ${list(activeList)}
    `;
  }

  if (teamTab === 1) {
    return renderFullStandings(id);
  }

  if (teamTab === 2) {
    const squad = ps.filter(p => p.teamId === id);
    const forwards = squad.filter(p => (p.position || "").includes("هجوم") || (p.position || "").includes("مهاجم"));
    const mids = squad.filter(p => (p.position || "").includes("وسط"));
    const others = squad.filter(p => !forwards.includes(p) && !mids.includes(p));

    return `
      <div class="card">
        <h3>المدرب</h3>
        <div class="mini-card row">
          <div style="display:flex;align-items:center;gap:10px">
            ${img(t.logo, "player-mini")}
            <div>
              <b>${esc(t.coach) || "غير محدد"}</b>
              ${t.coachAge ? `<div class="help">${esc(t.coachAge)} سنة</div>` : ""}
            </div>
          </div>
        </div>
      </div>
      <hr class="section-divider">
      <div class="card">
        <h3>المهاجمون (${forwards.length})</h3>
        ${forwards.map(playerRow).join("") || `<p class="center help">لا يوجد مهاجمون مسجلون</p>`}
      </div>
      <hr class="section-divider">
      <div class="card">
        <h3>خط الوسط (${mids.length})</h3>
        ${mids.map(playerRow).join("") || `<p class="center help">لا يوجد لاعبو وسط مسجلون</p>`}
      </div>
      ${others.length ? `<hr class="section-divider"><div class="card"><h3>مراكز أخرى (${others.length})</h3>${others.map(playerRow).join("")}</div>` : ""}
    `;
  }

  if (teamTab === 3) {
    const squadCount = ps.filter(p => p.teamId === id).length;
    return `
      <div class="mini-card">
        <div class="help">النادي</div>
        <b>${esc(t.name)}</b>
      </div>
      <div class="mini-card">
        <div class="help">المدرب</div>
        <b>${esc(t.coach) || "غير محدد"}${t.coachAge ? ` (${esc(t.coachAge)} سنة)` : ""}</b>
      </div>
      <div class="mini-card">
        <div class="help">المنطقة</div>
        <b>${esc(t.town) || "غير محددة"}</b>
      </div>
      <div class="mini-card">
        <div class="help">عدد اللاعبين</div>
        <b>${squadCount}</b>
      </div>
    `;
  }

  let yellowCards = 0, redCards = 0, goalsScored = 0, assistsCount = 0;
  ms.forEach(m => {
    (m.events || []).forEach(ev => {
      if (ev.teamId !== id) return;
      if (!ev.type || ev.type === "goal") {
        goalsScored++;
        if (ev.assistId) assistsCount++;
      } else if (ev.type === "yellow") yellowCards++;
      else if (ev.type === "red") redCards++;
    });
  });
  const totalGoals = Math.max(r.gf, goalsScored);
  const cleanSheets = ms.filter(m => played(m) && ((m.team1Id === id && +m.score2 === 0) || (m.team2Id === id && +m.score1 === 0))).length;

  return `
    <div class="card">
      <h3>إحصائيات النادي — ${esc(t.name)}</h3>
      <div class="stats-grid">
        <div class="stat-card"><div class="help">المباريات</div><div class="stat-num">${r.p}</div></div>
        <div class="stat-card"><div class="help">الأهداف المسجلة</div><div class="stat-num">${totalGoals}</div></div>
        <div class="stat-card"><div class="help">الأهداف المستقبلة</div><div class="stat-num">${r.ga}</div></div>
        <div class="stat-card"><div class="help">التمريرات الحاسمة</div><div class="stat-num">${assistsCount}</div></div>
        <div class="stat-card"><div class="help">شباك نظيفة</div><div class="stat-num">${cleanSheets}</div></div>
        <div class="stat-card"><div class="help">الانتصارات</div><div class="stat-num">${r.w}</div></div>
        <div class="stat-card"><div class="help">التعادلات</div><div class="stat-num">${r.d}</div></div>
        <div class="stat-card"><div class="help">الهزائم</div><div class="stat-num">${r.l}</div></div>
        <div class="stat-card"><div class="help">بطاقات صفراء</div><div class="stat-num">${yellowCards}</div></div>
        <div class="stat-card"><div class="help">بطاقات حمراء</div><div class="stat-num">${redCards}</div></div>
      </div>
    </div>
  `;
}

async function importDataFromJsonFile(file) {
  if (!file) return;
  const text = await file.text();
  const parsed = JSON.parse(text);
  const teamsArr = Array.isArray(parsed) ? parsed : (parsed.teams || []);
  const playersArr = Array.isArray(parsed) ? [] : (parsed.players || []);

  if (!teamsArr.length && !playersArr.length) {
    alert("الملف فاضي أو صيغته غير صحيحة");
    return;
  }

  if (!confirm(`سيتم استيراد ${teamsArr.length} فريق و ${playersArr.length} لاعب إلى الدورة الحالية (${leagueTitle()}). متأكد؟`)) {
    return;
  }

  const lid = curLeagueKey();
  const batch = writeBatch(db);
  const nameToTeamId = new Map();

  for (const existing of leagueTeams()) {
    if (existing.name) nameToTeamId.set(existing.name.trim(), existing.id);
  }

  for (const t of teamsArr) {
    const cleanName = String(t.name || "").trim();
    if (!cleanName) continue;
    if (nameToTeamId.has(cleanName)) continue;
    const ref = doc(collection(db, "teams"));
    batch.set(ref, {
      leagueId: lid,
      name: cleanName,
      logo: t.logo || "",
      coach: t.coach || "",
      coachAge: t.coachAge ? String(t.coachAge) : "",
      town: t.town || "",
      createdAt: serverTimestamp()
    });
    nameToTeamId.set(cleanName, ref.id);
  }

  for (const p of playersArr) {
    const cleanPName = String(p.name || "").trim();
    if (!cleanPName) continue;
    const resolvedTeamId = p.teamId || nameToTeamId.get(String(p.teamName || p.team || "").trim()) || "";
    if (!resolvedTeamId) continue;
    const pref = doc(collection(db, "players"));
    batch.set(pref, {
      leagueId: lid,
      name: cleanPName,
      teamId: resolvedTeamId,
      position: p.position || "وسط",
      photo: p.photo || "",
      thumbPhoto: p.thumbPhoto || "",
      age: p.age ? String(p.age) : "",
      weight: p.weight ? String(p.weight) : "",
      height: p.height ? String(p.height) : "",
      foot: p.foot || "كلتا القدمين",
      town: p.town || "",
      createdAt: serverTimestamp()
    });
  }

  await batch.commit();
  alert("تم استيراد الفرق واللعيبة بنجاح!");
  render();
}

function teamSelect(selectedVal, usedIds, attrs) {
  const ts = leagueTeams();
  const available = ts.filter(t => t.id === selectedVal || !usedIds.has(t.id));
  return `<select ${attrs}>
    <option value="">-- اختار فريق --</option>
    ${available.map(t => `<option value="${t.id}" ${t.id === selectedVal ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
  </select>`;
}

function renderFormatBuilder() {
  const fmt = format();
  const ts = leagueTeams();
  const allUsed = new Set();
  const pickedList = (fmt === "g4" || fmt === "g8")
    ? Object.values(draft[fmt] || {}).flat().filter(Boolean)
    : fmt === "ko"
      ? (draft.ko?.pairs || []).flat().filter(Boolean)
      : (Array.isArray(draft[fmt]) ? draft[fmt] : []).filter(Boolean);
  const pickedCount = pickedList.length;
  const uclPerTeam = pickedCount > 1 ? Math.min(UCL_MATCHES_PER_TEAM, pickedCount - 1) : 0;
  const perTeam = pickedCount > 1
    ? (fmt === "ucl" ? uclPerTeam : (pickedCount - 1)) * (twoLegged ? 2 : 1)
    : 0;
  const perRound = fmt === "ucl" ? Math.floor((pickedCount * uclPerTeam) / 2 / Math.max(1, uclPerTeam)) : Math.floor(pickedCount / 2);

  const controls = `<div class="card" style="background:var(--bg)">
    <h3>اختيار الفرق والماتشات والجولات</h3>
    <div class="row" style="flex-wrap:wrap">
      <button type="button" id="pickRandomTeams">اختيار الفرق عشوائي</button>
      <button type="button" id="clearSelectedTeams">تفريغ الفرق</button>
      <button type="button" id="toggleTwoLegged" class="${twoLegged ? "on" : ""}">ذهاب وإياب: ${twoLegged ? "مفعل" : "معطل"}</button>
    </div>
    <p class="help">الفرق المختارة: <b>${pickedCount}</b> • ماتشات كل فريق: <b>${perTeam}</b>${fmt === "ucl" ? ` (نظام الأبطال: ${UCL_MATCHES_PER_TEAM} لكل فريق)` : ""} • ماتشات الجولة: <b>${perRound}</b></p>
    <div class="row">
      <label style="flex:1">تنظيم الجولات
        <select id="autoRoundsSel">
          <option value="true" ${autoRounds ? "selected" : ""}>تلقائي (ماتش واحد لكل فريق في اليوم)</option>
          <option value="false" ${!autoRounds ? "selected" : ""}>يدوي (اختيار ماتشات الجولة يدويًا)</option>
        </select>
      </label>
    </div>
    <div class="row">
      <label style="flex:1">تاريخ أول جولة<input id="rStartDate" type="date" value="${esc(roundStartDate)}"></label>
      <label style="flex:1">ساعة أول ماتش<input id="rStartTime" type="time" value="${esc(roundStartTime)}"></label>
      <label style="flex:1">الفرق بين الماتشات (دقيقة)<input id="rStepMin" type="number" min="0" value="${esc(roundStepMin)}"></label>
    </div>
  </div>`;

  const manualBox = `<div class="card" style="background:var(--bg)">
    <h3>ماتش يدوي (فرقة ضد فرقة)</h3>
    <div class="row">
      <label style="flex:1">المجموعة أو الدور
        <select id="mmGroup">${[...groupNames(), ...(fmt === "league" ? [] : KO)].map(g => `<option ${g === manualGroup ? "selected" : ""}>${esc(g)}</option>`).join("")}</select>
      </label>
      <label style="flex:1">الجولة<input id="mmRound" type="number" min="1" value="${esc(manualRound)}"></label>
    </div>
    <div class="row">
      <label style="flex:1">الفريق الأول
        <select id="mmT1"><option value="">-- اختار فريق --</option>${ts.map(t => `<option value="${t.id}" ${t.id === manualT1 ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
      </label>
      <label style="flex:1">الفريق التاني
        <select id="mmT2"><option value="">-- اختار فريق --</option>${ts.map(t => `<option value="${t.id}" ${t.id === manualT2 ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
      </label>
    </div>
    <div class="row">
      <label style="flex:1">التاريخ<input id="mmDate" type="date" value="${esc(manualDate)}"></label>
      <label style="flex:1">الساعة<input id="mmTime" type="time" value="${esc(manualTime)}"></label>
    </div>
    <button type="button" id="addManualMatch">إضافة الماتش اليدوي</button>
  </div>`;

  if (fmt === "g4" || fmt === "g8") {
    const groups = fmt === "g4" ? [..."ABCD"] : [..."ABCDEFGH"];
    return `<div class="card">
      <h3>تظبيط ${FORMATS[fmt]}</h3>
      ${controls}
      ${groups.map(g => {
        const slots = draft[fmt][g] || ["", "", "", ""];
        return `<div class="card" style="background:var(--bg)">
          <b>مجموعة ${g}</b>
          <div style="display:grid;gap:6px;margin-top:8px">
            ${slots.map((val, idx) => {
              const sel = teamSelect(val, allUsed, `data-slot="${fmt}|${g}|${idx}"`);
              if (val) allUsed.add(val);
              return `<label style="font-size:.85rem">خانة ${idx + 1}${sel}</label>`;
            }).join("")}
          </div>
        </div>`;
      }).join("")}
      <button id="genMatches">توليد ماتشات المجموعات</button>
      ${manualBox}
    </div>`;
  }

  if (fmt === "league" || fmt === "ucl") {
    const listArr = draft[fmt];
    return `<div class="card">
      <h3>تظبيط ${FORMATS[fmt]}</h3>
      ${controls}
      <div style="display:grid;gap:6px;margin:8px 0">
        ${listArr.map((val, idx) => {
          const sel = teamSelect(val, allUsed, `data-slot="${fmt}|main|${idx}"`);
          if (val) allUsed.add(val);
          return `<label style="font-size:.85rem">فريق ${idx + 1}${sel}</label>`;
        }).join("")}
      </div>
      <div class="row" style="flex-wrap:wrap">
        <button type="button" data-addslot="${fmt}">+ إضافة خانة فريق</button>
        <button type="button" data-fillall="${fmt}">إضافة كل الفرق (${ts.length})</button>
        <button id="genMatches">${fmt === "ucl" ? `توليد رحلة الماتشات (${UCL_MATCHES_PER_TEAM} لكل فريق)` : "توليد ماتشات الدوري"}</button>
      </div>
      ${manualBox}
    </div>`;
  }

  return `<div class="card">
    <h3>تظبيط ${FORMATS.ko}</h3>
    ${controls}
    <label>الدور الإقصائي
      <select id="koRound">${KO.map(r => `<option ${r === draft.ko.round ? "selected" : ""}>${r}</option>`).join("")}</select>
    </label>
    <div style="display:grid;gap:8px;margin:8px 0">
      ${draft.ko.pairs.map((pair, pIdx) => {
        const s1 = teamSelect(pair[0], allUsed, `data-ko="${pIdx}|0"`);
        if (pair[0]) allUsed.add(pair[0]);
        const s2 = teamSelect(pair[1], allUsed, `data-ko="${pIdx}|1"`);
        if (pair[1]) allUsed.add(pair[1]);
        return `<div class="card" style="background:var(--bg)">
          <b>مواجهة ${pIdx + 1}</b>
          <div style="display:grid;gap:6px;margin-top:6px">${s1}${s2}</div>
        </div>`;
      }).join("")}
    </div>
    <div class="row">
      <button type="button" data-addslot="ko">+ إضافة مواجهة</button>
      <button id="genMatches">توليد مواجهات الإقصائيات</button>
    </div>
    ${manualBox}
  </div>`;
}

function pickRandomTeams() {
  const fmt = format();
  const pool = shuffle(leagueTeams().map(t => t.id));
  if (!pool.length) return alert("مفيش فرق مرفوعة في الدورة دي الأول");
  if (fmt === "g4" || fmt === "g8") {
    const groups = fmt === "g4" ? [..."ABCD"] : [..."ABCDEFGH"];
    let c = 0;
    for (const g of groups) draft[fmt][g] = [0, 1, 2, 3].map(() => pool[c++] || "");
  } else if (fmt === "league" || fmt === "ucl") {
    draft[fmt] = pool.slice(0, Math.min(pool.length, Math.max(2, draft[fmt].length)));
  } else {
    const pairsCount = Math.max(1, Math.min(Math.floor(pool.length / 2), draft.ko.pairs.length));
    draft.ko.pairs = Array.from({ length: pairsCount }, (_, i) => [pool[i * 2] || "", pool[i * 2 + 1] || ""]);
  }
  render();
}

function clearSelectedTeams() {
  const fmt = format();
  if (fmt === "g4" || fmt === "g8") {
    for (const g of (fmt === "g4" ? [..."ABCD"] : [..."ABCDEFGH"])) draft[fmt][g] = ["", "", "", ""];
  } else if (fmt === "league" || fmt === "ucl") {
    draft[fmt] = draft[fmt].map(() => "");
  } else {
    draft.ko.pairs = draft.ko.pairs.map(() => ["", ""]);
  }
  render();
}

async function generateMatchesForFormat() {
  const fmt = format();
  const lid = curLeagueKey();
  const batch = writeBatch(db);
  let count = 0;

  const pushMatch = (group, team1Id, team2Id, rNum, mDate, mTime) => {
    const ref = doc(collection(db, "matches"));
    batch.set(ref, {
      leagueId: lid,
      group, team1Id, team2Id,
      date: mDate, time: mTime, round: rNum,
      referee: "", score1: null, score2: null, pen1: "", pen2: "",
      isLive: false, liveBaseSec: 0, liveStartedAt: 0,
      events: [], createdAt: serverTimestamp()
    });
    count++;
  };

  if (fmt === "g4" || fmt === "g8") {
    const groups = fmt === "g4" ? [..."ABCD"] : [..."ABCDEFGH"];
    let rOffset = 0;
    for (const g of groups) {
      const ids = (draft[fmt][g] || []).filter(Boolean);
      const rounds = roundRobin(ids, twoLegged);
      rounds.forEach((ms, rIdx) => {
        const rNum = autoRounds ? String(rOffset + rIdx + 1) : "";
        const mDate = autoRounds ? addDays(roundStartDate, rOffset + rIdx) : roundStartDate;
        ms.forEach((pair, mIdx) => {
          const mTime = autoRounds && roundStartTime ? addMin(roundStartTime, mIdx * roundStepMin) : "";
          pushMatch(g, pair.team1Id, pair.team2Id, rNum, mDate, mTime);
        });
      });
      if (autoRounds) rOffset += rounds.length;
    }
  } else if (fmt === "ucl") {
    const grpLabel = "مرحلة الدوري";
    const ids = draft.ucl.filter(Boolean);
    const rounds = uclSwissSchedule(ids, UCL_MATCHES_PER_TEAM, twoLegged);
    rounds.forEach((ms, rIdx) => {
      const rNum = autoRounds ? String(rIdx + 1) : "";
      const mDate = autoRounds ? addDays(roundStartDate, rIdx) : roundStartDate;
      ms.forEach((pair, mIdx) => {
        const mTime = autoRounds && roundStartTime ? addMin(roundStartTime, mIdx * roundStepMin) : "";
        pushMatch(grpLabel, pair.team1Id, pair.team2Id, rNum, mDate, mTime);
      });
    });
  } else if (fmt === "league") {
    const grpLabel = "الدوري";
    const ids = draft.league.filter(Boolean);
    const rounds = roundRobin(ids, twoLegged);
    rounds.forEach((ms, rIdx) => {
      const rNum = autoRounds ? String(rIdx + 1) : "";
      const mDate = autoRounds ? addDays(roundStartDate, rIdx) : roundStartDate;
      ms.forEach((pair, mIdx) => {
        const mTime = autoRounds && roundStartTime ? addMin(roundStartTime, mIdx * roundStepMin) : "";
        pushMatch(grpLabel, pair.team1Id, pair.team2Id, rNum, mDate, mTime);
      });
    });
  } else if (fmt === "ko") {
    let idx = 0;
    for (const [t1, t2] of draft.ko.pairs) {
      if (!t1 || !t2 || t1 === t2) continue;
      const mTime = autoRounds && roundStartTime ? addMin(roundStartTime, idx * roundStepMin) : "";
      pushMatch(draft.ko.round, t1, t2, autoRounds ? "1" : "", roundStartDate, mTime);
      if (twoLegged) {
        pushMatch(draft.ko.round, t2, t1, autoRounds ? "2" : "", addDays(roundStartDate, 1), mTime);
      }
      idx++;
    }
  }

  if (!count) return alert("اختار فريقين على الأقل الأول لتوليد الماتشات");
  await batch.commit();
  alert(`تم توليد ${count} ماتش${twoLegged ? " (ذهاب وإياب)" : ""} في ${leagueTitle()}!`);
  location.hash = autoRounds ? "admin/matches" : "admin/rounds";
}

async function addManualMatch() {
  if (!manualT1 || !manualT2) return alert("اختار الفريق الأول والفريق التاني");
  if (manualT1 === manualT2) return alert("اختار فريقين مختلفين");
  const lid = curLeagueKey();
  const grp = manualGroup || (format() === "league" ? "الدوري" : groupNames()[0]);
  await addDoc(collection(db, "matches"), {
    leagueId: lid,
    group: grp, team1Id: manualT1, team2Id: manualT2,
    date: manualDate || day(new Date()), time: manualTime || "", round: manualRound ? String(manualRound) : "",
    referee: "", score1: null, score2: null, pen1: "", pen2: "",
    isLive: false, liveBaseSec: 0, liveStartedAt: 0, events: [], createdAt: serverTimestamp()
  });
  if (twoLegged) {
    await addDoc(collection(db, "matches"), {
      leagueId: lid,
      group: grp, team1Id: manualT2, team2Id: manualT1,
      date: addDays(manualDate || day(new Date()), 1), time: manualTime || "", round: manualRound ? String(+manualRound + 1) : "",
      referee: "", score1: null, score2: null, pen1: "", pen2: "",
      isLive: false, liveBaseSec: 0, liveStartedAt: 0, events: [], createdAt: serverTimestamp()
    });
  }
  alert("تم إضافة الماتش بنجاح");
  render();
}

async function autoDistributeRounds() {
  const ms = leagueMatches();
  const unassigned = ms.filter(m => !m.round || isNaN(+m.round));
  if (!unassigned.length) return alert("مفيش ماتشات محتاجة تتوزع على جولات");
  const existing = [...new Set(ms.map(m => +m.round).filter(n => !isNaN(n) && n > 0))];
  const startR = existing.length ? Math.max(...existing) + 1 : 1;
  let curR = startR;
  const rem = [...unassigned];
  const batch = writeBatch(db);
  let done = 0;

  while (rem.length) {
    const used = new Set();
    const dStr = addDays(roundDraft.date || day(new Date()), curR - startR);
    let slot = 0;
    for (let i = rem.length - 1; i >= 0; i--) {
      const m = rem[i];
      if (used.has(m.team1Id) || used.has(m.team2Id)) continue;
      used.add(m.team1Id);
      used.add(m.team2Id);
      batch.update(doc(db, "matches", m.id), {
        round: String(curR),
        date: dStr,
        time: addMin(roundStartTime || "21:00", slot * (roundStepMin || 60))
      });
      slot++;
      done++;
      rem.splice(i, 1);
    }
    curR++;
  }
  await batch.commit();
  alert(`تم توزيع ${done} ماتش على الجولات تلقائيًا!`);
  render();
}

function renderRoundBuilder() {
  const ms = leagueMatches();
  const unassigned = ms.filter(m => !m.round || isNaN(+m.round));
  const chosenMatchIds = new Set(roundDraft.slots.map(s => s.matchId).filter(Boolean));
  const busyTeams = new Set();

  ms.filter(m => String(m.round) === String(roundDraft.roundNum)).forEach(m => {
    busyTeams.add(m.team1Id);
    busyTeams.add(m.team2Id);
  });
  roundDraft.slots.forEach(s => {
    const m = ms.find(x => x.id === s.matchId);
    if (m) { busyTeams.add(m.team1Id); busyTeams.add(m.team2Id); }
  });

  return `${backToAdmin()}
    <h2>تنظيم الجولات — ${esc(leagueTitle())}</h2>
    <p class="help">اختار توزيع الجولات تلقائيًا أو حدد ماتشات الجولة يدويًا عشان كل فريق يلعب ماتش واحد بس في اليوم.</p>

    <div class="card">
      <div class="row">
        <button type="button" id="autoDistributeRounds">توزيع الجولات تلقائيًا (${unassigned.length})</button>
      </div>
      <div class="row">
        <label style="flex:1">رقم الجولة
          <input id="rDraftNum" type="number" min="1" value="${esc(roundDraft.roundNum)}">
        </label>
        <label style="flex:1">تاريخ يوم الجولة
          <input id="rDraftDate" type="date" value="${esc(roundDraft.date)}">
        </label>
      </div>

      <div style="display:grid;gap:8px;margin:12px 0">
        ${roundDraft.slots.map((slot, idx) => {
          const options = unassigned.filter(m => {
            if (m.id === slot.matchId) return true;
            if (chosenMatchIds.has(m.id)) return false;
            if (busyTeams.has(m.team1Id) || busyTeams.has(m.team2Id)) return false;
            return true;
          });

          return `<div class="card" style="background:var(--bg);margin:0">
            <b>ماتش ${idx + 1} في الجولة ${esc(roundDraft.roundNum)}</b>
            <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:6px">
              <select data-rslot="${idx}">
                <option value="">-- اختار ماتش --</option>
                ${options.map(m => `<option value="${m.id}" ${m.id === slot.matchId ? "selected" : ""}>
                  [${esc(label(m.group))}] ${esc(team(m.team1Id).name)} × ${esc(team(m.team2Id).name)}
                </option>`).join("")}
              </select>
              <input type="time" data-rtime="${idx}" value="${esc(slot.time)}">
            </div>
          </div>`;
        }).join("")}
      </div>

      <div class="row">
        <button type="button" id="addRoundSlot">+ خانة ماتش إضافية</button>
        <button type="button" id="saveRound">حفظ الجولة ${esc(roundDraft.roundNum)}</button>
      </div>
    </div>

    <div class="card">
      <h3>ماتشات متبقية لسه متوزعتش (${unassigned.length})</h3>
      ${unassigned.length ? unassigned.map(m => `<div class="row" style="border-bottom:1px solid #8883;padding:6px 0">
        <span><small style="color:var(--mute)">[${esc(label(m.group))}]</small> ${esc(team(m.team1Id).name)} × ${esc(team(m.team2Id).name)}</span>
      </div>`).join("") : `<p class="help">كل الماتشات اتوزعت على الجولات بنجاح!</p>`}
    </div>`;
}

async function saveRoundSlots() {
  const validSlots = roundDraft.slots.filter(s => s.matchId);
  if (!validSlots.length) return alert("اختار ماتش واحد على الأقل عشان تحفظ الجولة");
  const batch = writeBatch(db);
  for (const s of validSlots) {
    batch.update(doc(db, "matches", s.matchId), {
      round: String(roundDraft.roundNum),
      date: roundDraft.date,
      time: s.time || ""
    });
  }
  await batch.commit();
  alert(`تم حفظ ${validSlots.length} ماتش في الجولة ${roundDraft.roundNum} بتاريخ ${roundDraft.date}!`);
  roundDraft.roundNum = String((+roundDraft.roundNum || 1) + 1);
  roundDraft.date = addDays(roundDraft.date, 1);
  roundDraft.slots = roundDraft.slots.map(s => ({ matchId: "", time: s.time }));
  render();
}

function renderMatchesByRounds(matchesArr) {
  if (!matchesArr.length) return `<p class="card center">مفيش ماتشات</p>`;

  const rounds = [...new Set(matchesArr.map(m => m.round).filter(Boolean))].sort((a, b) => (+a || 999) - (+b || 999));

  const filterBar = rounds.length ? `<div class="tabs" style="margin-top:4px">
    <button data-rfilter="all" class="${roundFilter === "all" ? "on" : ""}">كل الجولات</button>
    ${rounds.map(r => `<button data-rfilter="${esc(r)}" class="${roundFilter === String(r) ? "on" : ""}">${esc(roundText(r))}</button>`).join("")}
  </div>` : "";

  const filtered = roundFilter === "all" ? matchesArr : matchesArr.filter(m => String(m.round) === roundFilter);

  if (roundFilter !== "all" || !rounds.length) {
    return filterBar + list(filtered);
  }

  let html = filterBar;
  for (const r of rounds) {
    const rMatches = matchesArr.filter(m => String(m.round) === String(r));
    html += `<h3>${esc(roundText(r))}</h3>${list(rMatches)}`;
  }
  const noRound = matchesArr.filter(m => !m.round);
  if (noRound.length) {
    html += `<h3>ماتشات لسه متحددتش جولتها</h3>${list(noRound)}`;
  }
  return html;
}

function renderLeagueTab() {
  if (leagueTab === 0) return renderMatchesByRounds(leagueMatches());

  if (leagueTab === 1) return renderFullStandings("");

  if (leagueTab === 2) {
    const sortedNews = [...leagueNews()].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    return sortedNews.map(n => `<article class="card">
      ${n.image ? `<img class="news-img" src="${esc(n.image)}" alt="">` : ""}
      <h3>${esc(n.title)}</h3>
      <p class="help">${dateOf(n)}</p>
      <p style="margin-top:6px;white-space:pre-line">${esc(n.body)}</p>
      ${admin ? `<button style="margin-top:8px" data-del="news/${n.id}">حذف الخبر</button>` : ""}
    </article>`).join("") || `<p class="card center">مفيش أخبار منشورة حالياً</p>`;
  }

  if (leagueTab === 3) {
    const rows = leaguePlayers().map(p => ({ p, ...stats(p.id) })).filter(r => r.goals > 0)
      .sort((a, b) => b.goals - a.goals || b.assists - a.assists);
    return `<div class="card shaded-list">
      ${rows.length ? rows.map((r, i) => `<div class="row shaded-row">
        <a href="#p/${r.p.id}" style="display:flex;align-items:center;gap:8px">
          <b>${i + 1}.</b>
          ${img(r.p.thumbPhoto || r.p.photo, "player-mini")}
          <div>
            <b>${esc(r.p.name)}</b>
            <div class="help"><a href="#t/${r.p.teamId}">${esc(team(r.p.teamId).name)}</a></div>
          </div>
        </a>
        <b>${r.goals}</b>
      </div>`).join("") : `<p class="center help">لسه مفيش أهداف متسجلة</p>`}
    </div>`;
  }

  if (leagueTab === 4) {
    const rows = leaguePlayers().map(p => ({ p, ...stats(p.id) })).filter(r => r.contrib > 0)
      .sort((a, b) => b.contrib - a.contrib || b.goals - a.goals);
    return `<div class="card shaded-list">
      ${rows.length ? rows.map((r, i) => `<div class="row shaded-row">
        <a href="#p/${r.p.id}" style="display:flex;align-items:center;gap:8px">
          <b>${i + 1}.</b>
          ${img(r.p.thumbPhoto || r.p.photo, "player-mini")}
          <div>
            <b>${esc(r.p.name)}</b>
            <div class="help">أهداف ${r.goals} • صناعة ${r.assists}</div>
          </div>
        </a>
        <b>${r.contrib}</b>
      </div>`).join("") : `<p class="center help">لسه مفيش مساهمات متسجلة</p>`}
    </div>`;
  }
}

const backToAdmin = () => `<div class="row" style="margin-bottom:10px"><a class="btn" href="#admin">رجوع للإعدادات</a></div>`;

function renderTeamsManager(field) {
  const ts = leagueTeams();
  const q = teamSearch.trim().toLowerCase();
  const filteredTeams = ts.filter(t => {
    if (!q) return true;
    return String(t.name || "").toLowerCase().includes(q)
      || String(t.coach || "").toLowerCase().includes(q)
      || String(t.town || "").toLowerCase().includes(q);
  });

  const selectedT = ts.find(t => t.id === editTeamId) || filteredTeams[0] || ts[0] || null;
  if (selectedT && editTeamId !== selectedT.id) {
    editTeamId = selectedT.id;
  }

  const modeBar = `<div class="tabs">
    <button type="button" data-tmode="add" class="${teamMode === "add" ? "on" : ""}">إضافة فريق (${ts.length}/32)</button>
    <button type="button" data-tmode="edit" class="${teamMode === "edit" ? "on" : ""}">تعديل فريق (${ts.length})</button>
  </div>`;

  const searchBox = `<div class="card">
    <label>بحث بالكتابة (اسم الفريق، المدرب، أو المنطقة)
      <input id="teamSearchInput" type="search" value="${esc(teamSearch)}" placeholder="اكتب اسم الفريق أو المدرب أو المنطقة هنا...">
    </label>
  </div>`;

  if (teamMode === "add") {
    return `${backToAdmin()}
      <h2>إدارة الفرق — ${esc(leagueTitle())}</h2>
      ${modeBar}
      <form id="team" class="card"><h3>إضافة فريق جديد (${ts.length}/32)</h3>
        ${field("اسم الفريق", `<input name="name" required>`)}
        ${field("لوجو الفريق (اختياري)", `<input name="file" type="file" accept="image/*">`)}
        ${field("اسم المدرب", `<input name="coach">`)}
        ${field("سن المدرب", `<input name="coachAge" type="number">`)}
        ${field("منطقة الفريق", `<input name="town">`)}
        <button>إضافة الفريق</button>
      </form>`;
  }

  return `${backToAdmin()}
    <h2>تعديل بيانات ولوجو فريق — ${esc(leagueTitle())}</h2>
    ${modeBar}
    ${searchBox}

    <div class="card">
      <h3>نتائج البحث (${filteredTeams.length})</h3>
      <div style="display:grid;gap:6px;max-height:240px;overflow-y:auto;margin-top:8px">
        ${filteredTeams.length ? filteredTeams.map(t => {
          const active = selectedT && selectedT.id === t.id;
          return `<button type="button" data-pickteam="${t.id}" class="row" style="width:100%;text-align:start;${active ? "background:var(--main);color:var(--bg);font-weight:700" : ""}">
            <span>${img(t.logo)} ${esc(t.name)} <small style="opacity:.85">${t.coach ? "• " + esc(t.coach) : ""}${t.town ? " (" + esc(t.town) + ")" : ""}</small></span>
            <span>${active ? "محدد" : "تعديل"}</span>
          </button>`;
        }).join("") : `<p class="help center">مفيش فريق مطابق للبحث</p>`}
      </div>
    </div>

    ${selectedT ? `<form id="editTeamForm" data-tid="${selectedT.id}" class="card">
      <div class="row" style="margin-bottom:4px">
        <h3>تعديل: ${esc(selectedT.name)}</h3>
        ${selectedT.logo ? img(selectedT.logo, "big") : ""}
      </div>
      ${field("اسم الفريق", `<input name="name" value="${esc(selectedT.name)}" required>`)}
      ${field("تغيير أو إضافة لوجو الفريق", `<input name="file" type="file" accept="image/*">`)}
      <label style="display:flex;align-items:center;gap:8px;font-weight:400">
        <input type="checkbox" name="removeLogo" style="width:auto">
        <span>إزالة اللوجو الحالي</span>
      </label>
      ${field("اسم المدرب", `<input name="coach" value="${esc(selectedT.coach ?? "")}">`)}
      ${field("سن المدرب", `<input name="coachAge" type="number" value="${esc(selectedT.coachAge ?? "")}">`)}
      ${field("منطقة الفريق", `<input name="town" value="${esc(selectedT.town ?? "")}">`)}
      <div class="row">
        <button>حفظ التعديلات</button>
        <button type="button" data-del="teams/${selectedT.id}" style="border-color:#ef4444;color:#ef4444">حذف الفريق</button>
      </div>
    </form>` : `<p class="card center">اختار فريق من البحث عشان تعدل بياناته ولوجوه</p>`}`;
}

function renderPlayersManager(opts, field) {
  const ps = leaguePlayers();
  const q = playerSearch.trim().toLowerCase();
  const filteredPlayers = ps.filter(p => {
    if (!q) return true;
    const tName = team(p.teamId).name.toLowerCase();
    return String(p.name || "").toLowerCase().includes(q)
      || tName.includes(q)
      || String(p.position || "").toLowerCase().includes(q);
  });

  const selectedP = ps.find(p => p.id === editPlayerId) || filteredPlayers[0] || ps[0] || null;
  if (selectedP && editPlayerId !== selectedP.id) {
    editPlayerId = selectedP.id;
  }

  const modeBar = `<div class="tabs">
    <button type="button" data-pmode="add" class="${playerMode === "add" ? "on" : ""}">إضافة لاعب جديد</button>
    <button type="button" data-pmode="edit" class="${playerMode === "edit" ? "on" : ""}">تعديل لاعب (${ps.length})</button>
  </div>`;

  const searchBox = `<div class="card">
    <label>بحث بالكتابة (اسم اللاعب، الفريق، أو المركز)
      <input id="playerSearchInput" type="search" value="${esc(playerSearch)}" placeholder="اكتب اسم اللاعب أو الفريق هنا...">
    </label>
  </div>`;

  if (playerMode === "add") {
    return `${backToAdmin()}
      <h2>إدارة اللعيبة — ${esc(leagueTitle())}</h2>
      ${modeBar}
      <form id="player" class="card"><h3>إضافة لاعب جديد</h3>
        ${field("اسم اللاعب", `<input name="name" required>`)}
        ${field("الفريق", `<select name="teamId" required>${opts()}</select>`)}
        ${field("المركز", `<input name="position" placeholder="مثال: قلب الهجوم / وسط / دفاع / حارس">`)}
        ${field("الصورة المصغرة (اختياري)", `<input name="thumbFile" type="file" accept="image/*">`)}
        ${field("الصورة الكبيرة (اختياري)", `<input name="largeFile" type="file" accept="image/*">`)}
        ${field("العمر (سنة)", `<input name="age" type="number">`)}
        ${field("الوزن (كجم)", `<input name="weight" type="number">`)}
        ${field("الطول (سم)", `<input name="height" type="number">`)}
        ${field("القدم", `<select name="foot"><option>كلتا القدمين</option><option>اليمنى</option><option>اليسرى</option></select>`)}
        ${field("المنطقة", `<input name="town">`)}
        <button>إضافة اللاعب</button>
      </form>`;
  }

  const st = selectedP ? stats(selectedP.id) : null;
  return `${backToAdmin()}
    <h2>تعديل بيانات وصور وإحصائيات لاعب — ${esc(leagueTitle())}</h2>
    ${modeBar}
    ${searchBox}

    <div class="card">
      <h3>نتائج البحث (${filteredPlayers.length})</h3>
      <div style="display:grid;gap:6px;max-height:240px;overflow-y:auto;margin-top:8px">
        ${filteredPlayers.length ? filteredPlayers.map(p => {
          const active = selectedP && selectedP.id === p.id;
          return `<button type="button" data-pickplayer="${p.id}" class="row" style="width:100%;text-align:start;${active ? "background:var(--main);color:var(--bg);font-weight:700" : ""}">
            <span>${img(p.thumbPhoto || p.photo, "player-mini")} ${esc(p.name)} <small style="opacity:.85">(${esc(team(p.teamId).name)} • ${esc(p.position || "")})</small></span>
            <span>${active ? "محدد" : "تعديل"}</span>
          </button>`;
        }).join("") : `<p class="help center">مفيش لاعب مطابق للبحث</p>`}
      </div>
    </div>

    ${selectedP ? `<form id="editPlayerForm" data-pid="${selectedP.id}" class="card">
      <div class="row" style="margin-bottom:4px">
        <h3>تعديل: ${esc(selectedP.name)}</h3>
        <div class="row" style="margin:0">
          ${selectedP.thumbPhoto ? img(selectedP.thumbPhoto, "player-mini") : ""}
          ${selectedP.photo ? img(selectedP.photo, "big") : ""}
        </div>
      </div>
      ${field("اسم اللاعب", `<input name="name" value="${esc(selectedP.name)}" required>`)}
      ${field("الفريق", `<select name="teamId" required>${opts(selectedP.teamId)}</select>`)}
      ${field("المركز", `<input name="position" value="${esc(selectedP.position ?? "")}">`)}
      ${field("رفع / تغيير الصورة المصغرة", `<input name="thumbFile" type="file" accept="image/*">`)}
      ${field("رفع / تغيير الصورة الكبيرة", `<input name="largeFile" type="file" accept="image/*">`)}
      <label style="display:flex;align-items:center;gap:8px;font-weight:400">
        <input type="checkbox" name="removePhoto" style="width:auto">
        <span>إزالة الصور الحالية</span>
      </label>
      ${field("العمر (سنة)", `<input name="age" type="number" value="${esc(selectedP.age ?? "")}">`)}
      ${field("الوزن (كجم)", `<input name="weight" type="number" value="${esc(selectedP.weight ?? "")}">`)}
      ${field("الطول (سم)", `<input name="height" type="number" value="${esc(selectedP.height ?? "")}">`)}
      ${field("القدم", `<select name="foot">
        ${["كلتا القدمين", "اليمنى", "اليسرى"].map(ft => `<option ${selectedP.foot === ft ? "selected" : ""}>${ft}</option>`).join("")}
      </select>`)}
      ${field("المنطقة", `<input name="town" value="${esc(selectedP.town ?? "")}">`)}
      <hr style="border-color:#8883;margin:6px 0">
      <b>تعديل إحصائيات اللاعب الإضافية</b>
      ${field("رجل المباراة (عدد المرات)", `<input name="motm" type="number" min="0" value="${esc(selectedP.motm ?? 0)}">`)}
      ${field("مشاركات إضافية", `<input name="bonusApps" type="number" min="0" value="${esc(selectedP.bonusApps ?? 0)}">`)}
      ${field("أهداف إضافية", `<input name="bonusGoals" type="number" min="0" value="${esc(selectedP.bonusGoals ?? 0)}">`)}
      ${field("صناعة أهداف إضافية", `<input name="bonusAssists" type="number" min="0" value="${esc(selectedP.bonusAssists ?? 0)}">`)}
      <p class="help">الإجمالي الحالي: مشاركات ${st.appearances} • أهداف ${st.goals} • صناعة ${st.assists} • رجل المباراة ${st.motm}</p>
      <div class="row">
        <button>حفظ التعديلات</button>
        <button type="button" data-del="players/${selectedP.id}" style="border-color:#ef4444;color:#ef4444">حذف اللاعب</button>
      </div>
    </form>` : `<p class="card center">اختار لاعب من البحث عشان تعدل بياناته وصوره</p>`}`;
}

async function deleteTournament(leagueId) {
  if (!leagueId) return;
  const docObj = data.settings.find(x => x.id === leagueId);
  const tName = docObj?.title || "الدورة";
  if (!confirm(`هل أنت متأكد من حذف "${tName}" وكل فرقها وماتشاتها ولاعيبتها وأخبارها نهائياً؟`)) {
    return;
  }

  const isLegacyMain = leagueId === "main";
  const batch = writeBatch(db);
  if (docObj) {
    batch.delete(doc(db, "settings", leagueId));
  }
  data.teams.filter(t => t.leagueId === leagueId || (isLegacyMain && !t.leagueId)).forEach(t => batch.delete(doc(db, "teams", t.id)));
  data.players.filter(p => p.leagueId === leagueId || (isLegacyMain && !p.leagueId)).forEach(p => batch.delete(doc(db, "players", p.id)));
  data.matches.filter(m => m.leagueId === leagueId || (isLegacyMain && !m.leagueId)).forEach(m => batch.delete(doc(db, "matches", m.id)));
  data.news.filter(n => n.leagueId === leagueId || (isLegacyMain && !n.leagueId)).forEach(n => batch.delete(doc(db, "news", n.id)));

  await batch.commit();

  const remaining = data.settings.filter(x => x.id !== leagueId);
  if (remaining.length) {
    activeLeagueId = remaining[0].id;
  } else {
    const freshRef = doc(collection(db, "settings"));
    await setDoc(freshRef, { title: "دورة جديدة", format: "g4", createdAt: serverTimestamp() });
    activeLeagueId = freshRef.id;
  }

  alert(`تم حذف "${tName}" بنجاح!`);
  render();
}

const pages = {
  "": () => `<div class="cal-bar">
      <div class="cal-picker">
        <span>التاريخ</span>
        <input id="topCal" type="date" value="${currentDate()}" aria-label="اختار التاريخ">
      </div>
      <div class="row" style="margin:0;gap:4px">
        <button data-step="-1" title="اليوم السابق">◀</button>
        <button data-day="0" class="${offset === 0 ? "on" : ""}" style="${offset === 0 ? "background:var(--main);color:var(--bg);font-weight:700" : ""}">النهارده</button>
        <button data-step="1" title="اليوم التالي">▶</button>
      </div>
    </div>
    <div class="days">${[[-1, "أمس"], [0, "النهارده"], [1, "بكرة"]].map(([n, t]) =>
      `<button data-day="${n}" class="${offset === n ? "on" : ""}">${t}</button>`).join("")}</div>
    ${list(leagueMatches().filter(m => dateOf(m) === currentDate()))}`,

  leagues: () => {
    const tours = getAllTournaments();
    return `<h2>الدوريات والبطولات</h2>
      ${tours.length ? tours.map(t => {
        const tId = t.id;
        const tTitle = t.title || "دورة جديدة";
        const tFmt = t.format || "g4";
        const isSel = tId === curLeagueKey();
        const tCount = data.teams.filter(x => (x.leagueId || "main") === tId).length;
        const mCount = data.matches.filter(x => (x.leagueId || "main") === tId).length;
        return `<a class="card row ${isSel ? "active-club-card" : ""}" href="#league" data-selectleague="${esc(tId)}">
          <div>
            <b style="font-size:1.1rem">${esc(tTitle)}</b>
            <div class="help">${esc(FORMATS[tFmt] || FORMATS.g4)} • ${tCount} فريق • ${mCount} ماتش</div>
          </div>
          <span>${isSel ? "المحددة" : "دخول"}</span>
        </a>`;
      }).join("") : `<a class="card row" href="#league">
        <div>
          <b style="font-size:1.1rem">${esc(leagueTitle())}</b>
          <div class="help">${esc(FORMATS[format()])} • ${leagueTeams().length} فريق</div>
        </div>
        <span>عرض</span>
      </a>`}`;
  },

  league: () => `<h2>${esc(leagueTitle())}</h2>
    <div class="tabs">
      ${LEAGUE_TABS.map((t, i) => `<button data-ltab="${i}" class="${leagueTab === i ? "on" : ""}">${t}</button>`).join("")}
    </div>
    ${renderLeagueTab()}`,

  m: id => {
    const m = data.matches.find(x => x.id === id);
    if (!m) return "الماتش مش موجود";
    return `${matchCard(m)}
      ${admin ? `<div class="row">
        <button type="button" data-togglelive="${m.id}" class="${m.isLive ? "on" : ""}">${m.isLive ? "إيقاف التايمر" : "بدء المباراة"}</button>
        ${m.isLive || (+m.liveBaseSec > 0) ? `<button type="button" data-resetclock="${m.id}">تصفير التايمر</button>` : ""}
      </div>` : ""}
      <div class="row">
        <a class="btn mini-card" style="flex:1;margin:0;text-align:center" href="#t/${m.team1Id}">${esc(team(m.team1Id).name)}</a>
        <a class="btn mini-card" style="flex:1;margin:0;text-align:center" href="#t/${m.team2Id}">${esc(team(m.team2Id).name)}</a>
      </div>
      ${renderMatchSubTabs(m)}
      ${admin ? goalForm(m) + `<div class="row"><button data-edit="${m.id}">تعديل الماتش</button> <button data-del="matches/${m.id}">حذف الماتش</button></div>` : ""}`;
  },

  t: id => {
    const t = team(id), ms = leagueMatches().filter(m => [m.team1Id, m.team2Id].includes(id));
    const r = calc(ms).find(x => x.id === id) || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    const ranks = groupNames().map(g => [g, table(g).findIndex(x => x.id === id)]).filter(x => x[1] >= 0)
      .map(([g, i]) => `المركز ${i + 1} في ${label(g)}`).join("، ") || "لسه ملوش ترتيب";
    return `<div class="center">${img(t.logo, "big")}<h2>${esc(t.name)}</h2>
      <p class="help">الترتيب: ${ranks}</p></div>
      <div class="tabs">
        ${TEAM_TABS.map((tabName, idx) => `<button type="button" data-ttab="${idx}" class="${teamTab === idx ? "on" : ""}">${tabName}</button>`).join("")}
      </div>
      ${renderTeamProfileTab(id, t, ms, r)}
      ${admin ? infoForm("teams", t, id, [["name", "اسم الفريق"], ["coach", "اسم المدرب"], ["coachAge", "سن المدرب"], ["town", "منطقة الفريق"]]) : ""}`;
  },

  p: id => {
    const p = player(id);
    if (!p) return "اللاعب مش موجود";
    const s = stats(id);
    return `<div class="card center">
      ${img(p.photo || p.thumbPhoto, "player-big")}
      <h2 style="margin-top:10px">${esc(p.name)}</h2>
      <p class="help">الفريق: <a href="#t/${p.teamId}"><b>${esc(team(p.teamId).name)}</b></a></p>
      <div class="stats-grid" style="text-align:center">
        <div class="stat-card"><div class="help">المركز</div><b>${esc(p.position) || "غير محدد"}</b></div>
        <div class="stat-card"><div class="help">العمر</div><b>${p.age ? esc(p.age) + " سنة" : "غير محدد"}</b></div>
        <div class="stat-card"><div class="help">الوزن</div><b>${p.weight ? esc(p.weight) + " كجم" : "غير محدد"}</b></div>
        <div class="stat-card"><div class="help">الطول</div><b>${p.height ? esc(p.height) + " سم" : "غير محدد"}</b></div>
        <div class="stat-card"><div class="help">القدم</div><b>${esc(p.foot) || "كلتا القدمين"}</b></div>
      </div>
    </div>

    <div class="card">
      <h3>إحصائيات اللاعب</h3>
      <div class="stats-grid">
        <div class="stat-card"><div class="help">المشاركات</div><div class="stat-num">${s.appearances}</div></div>
        <div class="stat-card"><div class="help">الأهداف</div><div class="stat-num">${s.goals}</div></div>
        <div class="stat-card"><div class="help">التمريرات الحاسمة</div><div class="stat-num">${s.assists}</div></div>
        <div class="stat-card"><div class="help">رجل المباراة</div><div class="stat-num">${s.motm}</div></div>
        <div class="stat-card"><div class="help">بطاقات صفراء</div><div class="stat-num">${s.yellows}</div></div>
        <div class="stat-card"><div class="help">بطاقات حمراء</div><div class="stat-num">${s.reds}</div></div>
      </div>
    </div>

    <h3>ماتشات شارك بأحداث فيها</h3>${list(leagueMatches().filter(m => (m.events || []).some(e => e.playerId === id || e.assistId === id)))}
    ${admin ? infoForm("players", p, id, [["name", "اسم اللاعب"], ["position", "المركز"], ["age", "العمر"], ["weight", "الوزن"], ["height", "الطول"], ["foot", "القدم"], ["motm", "رجل المباراة"]]) + `<button data-del="players/${id}">حذف اللاعب</button>` : ""}`;
  },

  admin: sub => {
    if (!admin) return `<form id="login" class="card"><h3>تسجيل الدخول</h3>
      <input name="email" type="email" placeholder="الإيميل" required>
      <input name="pass" type="password" placeholder="الباسورد" required><button>دخول</button></form>`;

    const ts = leagueTeams();
    const ps = leaguePlayers();
    const ms = leagueMatches();
    const ns = leagueNews();

    const opts = sel => `<option value="">اختار الفريق</option>` + ts.map(t => `<option value="${t.id}" ${t.id === sel ? "selected" : ""}>${esc(t.name)}</option>`).join("");
    const field = (title, input) => `<label>${title}${input}</label>`;

    if (sub === "system") {
      const tours = getAllTournaments();
      const curDoc = currentLeagueDoc();
      const curId = curDoc?.id || "main";
      return `${backToAdmin()}
        <h2>تنظيم الدوريات وتوليد الماتشات</h2>

        <form id="createTournamentForm" class="card">
          <h3>إنشاء دورة جديدة منفصلة باسم من اختيارك</h3>
          <label>اسم الدورة الجديدة
            <input id="newTournamentNameInput" name="newTitle" type="text" value="${esc(newTournamentName)}" placeholder="اكتب اسم الدورة اللي يعجبك..." required>
          </label>
          <label>نظام الدورة الجديدة
            <select name="newFormat">
              ${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}" ${k === format() ? "selected" : ""}>${v}</option>`).join("")}
            </select>
          </label>
          <button>إنشاء الدورة وتفعيلها</button>
        </form>

        <div class="card">
          <h3>اختيار أو تعديل أو حذف دورة</h3>
          ${tours.length ? `<label style="margin-bottom:8px">اختار الدورة (${tours.length})
            <select id="activeLeagueSelect">
              ${tours.map(t => `<option value="${esc(t.id)}" ${t.id === curId ? "selected" : ""}>${esc(t.title || "دورة بدون اسم")}</option>`).join("")}
            </select>
          </label>` : ""}
          <form id="renameTournamentForm" style="margin-top:6px">
            <label>اسم الدورة
              <input id="editTournamentTitleInput" name="title" type="text" value="${esc(leagueTitle())}" required>
            </label>
            <label style="margin-top:8px">نظام البطولة
              <select id="format">
                ${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}" ${k === format() ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </label>
            <div class="row" style="margin-top:8px;flex-wrap:wrap">
              <button>حفظ التعديلات</button>
              <button type="button" data-delleague="${esc(curId)}" style="border-color:#ef4444;color:#ef4444">حذف الدورة</button>
            </div>
          </form>
        </div>

        ${renderFormatBuilder()}`;
    }

    if (sub === "rounds") {
      return renderRoundBuilder();
    }

    if (sub === "teams") {
      return renderTeamsManager(field);
    }

    if (sub === "players") {
      return renderPlayersManager(opts, field);
    }

    if (sub === "matches") {
      const m = ms.find(x => x.id === editId) || {};
      return `${backToAdmin()}
        <h2>إدارة الماتشات والجولات — ${esc(leagueTitle())}</h2>
        <div class="row">
          <a class="btn" href="#admin/rounds" style="background:var(--main);color:var(--bg);font-weight:700">تنظيم الجولات</a>
          <button id="wipeMatches" style="border-color:#ef4444;color:#ef4444">مسح ماتشات الدورة (${ms.length})</button>
        </div>
        <form id="match" class="card"><h3>${editId ? "عدّل الماتش (الجولة/الوقت/التاريخ/النتيجة)" : "ضيف ماتش يدوي"}</h3>
          ${field("المجموعة أو الدور", `<select name="group">${[...groupNames(), ...(format() === "league" ? [] : KO)].map(g => `<option ${g === m.group ? "selected" : ""}>${g}</option>`).join("")}</select>`)}
          ${field("رقم الجولة (1، 2، 3...)", `<input name="round" type="number" min="1" value="${esc(!isNaN(+m.round) ? m.round : "")}">`)}
          ${field("الفريق الأول", `<select name="team1Id" required>${opts(m.team1Id)}</select>`)}${field("الفريق التاني", `<select name="team2Id" required>${opts(m.team2Id)}</select>`)}
          ${field("يوم الماتش", `<input name="date" type="date" value="${editId ? dateOf(m) : day(new Date())}" required>`)}${field("الساعة", `<input name="time" type="time" value="${esc(m.time || "")}">`)}
          ${field("الحكم", `<input name="referee" value="${esc(m.referee || "")}">`)}
          <p class="help">سيب النتيجة فاضية، وهي هتزيد لوحدها لما تسجل الأجوان.</p>
          ${field("أجوان الفريق الأول", `<input name="score1" type="number" min="0" value="${esc(m.score1 ?? "")}">`)}${field("أجوان الفريق التاني", `<input name="score2" type="number" min="0" value="${esc(m.score2 ?? "")}">`)}<p class="help">ركلات الترجيح: للإقصائيات بس لو خلص تعادل.</p>${field("ركلات الأول", `<input name="pen1" type="number" min="0" value="${esc(m.pen1 ?? "")}">`)}${field("ركلات التاني", `<input name="pen2" type="number" min="0" value="${esc(m.pen2 ?? "")}">`)}<button>حفظ الماتش</button></form>
        <div class="card"><h3>قائمة الماتشات بالجولات</h3>${renderMatchesByRounds(ms)}</div>`;
    }

    if (sub === "news") {
      return `${backToAdmin()}
        <h2>إدارة الأخبار — ${esc(leagueTitle())}</h2>
        <form id="newsForm" class="card"><h3>انشر خبر جديد</h3>
          ${field("عنوان الخبر", `<input name="title" required>`)}
          ${field("التفاصيل", `<textarea name="body" rows="3" required style="font:inherit;padding:8px;border-radius:10px;border:1px solid #8885;background:var(--card);color:var(--text)"></textarea>`)}
          ${field("صورة للخبر (اختياري)", `<input name="file" type="file" accept="image/*">`)}
          <button>نشر الخبر</button></form>`;
    }

    const tours = getAllTournaments();
    const curId = curLeagueKey();
    return `<div class="row">
      <button id="logout">خروج</button>
      <button id="wipeMatches">مسح ماتشات الدورة</button>
      <button id="wipe">مسح بيانات الدورة</button>
    </div>

    <div class="card">
      <h3>اختيار وتعديل وحذف الدورات</h3>
      ${tours.length ? `<label style="margin-top:6px">اختار الدورة
        <select id="activeLeagueSelect">
          ${tours.map(t => `<option value="${esc(t.id)}" ${t.id === curId ? "selected" : ""}>${esc(t.title || "دورة بدون اسم")}</option>`).join("")}
        </select>
      </label>` : ""}
      <form id="quickRenameTournamentForm" style="margin-top:8px">
        <label>تعديل اسم الدورة المحددة
          <input name="title" type="text" value="${esc(leagueTitle())}" placeholder="اكتب اسم الدورة الجديد..." required>
        </label>
        <div class="row" style="flex-wrap:wrap;margin-top:6px">
          <button>حفظ الاسم الجديد</button>
          <a class="btn" href="#admin/system">إنشاء دورة أو تعديل النظام</a>
          <button type="button" data-delleague="${esc(curId)}" style="border-color:#ef4444;color:#ef4444">حذف الدورة</button>
        </div>
      </form>
    </div>

    <div class="card">
      <h3>استيراد فرق ولاعيبة من ملف إلى: ${esc(leagueTitle())}</h3>
      <p class="help">ارفع ملف JSON يحتوي على الفرق واللعيبة عشان يتضافوا تلقائياً للدورة الحالية.</p>
      <label style="margin-top:8px">اختار ملف البيانات (JSON)
        <input id="importJsonFile" type="file" accept=".json,application/json">
      </label>
    </div>

    <div class="card">
      <h3>إعدادات الدورة (${esc(leagueTitle())})</h3>
      <p class="help">اختار القسم اللي عايز تظبطه في صفحة مستقلة:</p>
      <div style="display:grid;gap:8px;margin-top:10px">
        <a class="btn mini-card" style="margin:0" href="#admin/system">تنظيم الدوريات وتوليد الماتشات (${esc(FORMATS[format()])})</a>
        <a class="btn mini-card" style="margin:0" href="#admin/rounds">تنظيم الجولات</a>
        <a class="btn mini-card" style="margin:0" href="#admin/teams">الفرق (${ts.length})</a>
        <a class="btn mini-card" style="margin:0" href="#admin/players">اللعيبة (${ps.length})</a>
        <a class="btn mini-card" style="margin:0" href="#admin/matches">كل الماتشات (${ms.length})</a>
        <a class="btn mini-card" style="margin:0" href="#admin/news">الأخبار (${ns.length})</a>
      </div>
    </div>`;
  }
};

const infoForm = (col, item, id, fields) => `<form id="info" data-path="${col}/${id}" class="card"><h3>تعديل البيانات</h3>
  ${fields.map(([k, title]) => `<label>${title}<input name="${k}" value="${esc(item[k] ?? "")}"></label>`).join("")}<button>حفظ</button></form>`;

function goalForm(m) {
  const squad = leaguePlayers().filter(p => [m.team1Id, m.team2Id].includes(p.teamId));
  const bodyContent = !squad.length
    ? `<p class="help">عشان تسجل حدث أو جول، ضيف لعيبة الفريقين الأول من صفحة الأدمن.</p>`
    : (() => {
        const opts = squad.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(team(p.teamId).name)})</option>`).join("");
        return `<form id="goal" data-id="${m.id}" style="margin-top:10px">
          <label>نوع الحدث
            <select name="type">
              <option value="goal">هدف</option>
              <option value="yellow">كارت أصفر</option>
              <option value="red">كارت أحمر (طرد)</option>
            </select>
          </label>
          <label>اللاعب<select name="playerId" required><option value="">اختار اللاعب</option>${opts}</select></label>
          <label>مين صنعه (للأهداف فقط)<select name="assistId"><option value="">محدش</option>${opts}</select></label>
          <label>الدقيقة (مش لازم)<input name="minute" type="number" min="1"></label>
          <button>إضافة الحدث</button>
        </form>`;
      })();

  return `<div class="card">
    <button type="button" class="acc-head" id="toggleEventForm" aria-expanded="${eventFormOpen ? "true" : "false"}">
      <span>تسجيل حدث في الماتش</span>
      <span class="acc-arrow">⌄</span>
    </button>
    ${eventFormOpen ? bodyContent : ""}
  </div>`;
}

const score = (m, teamId, n) => ({
  score1: Math.max(0, (+m.score1 || 0) + (teamId === m.team1Id ? n : 0)),
  score2: Math.max(0, (+m.score2 || 0) + (teamId === m.team2Id ? n : 0))
});

function updateBottomNav(page) {
  document.querySelectorAll(".bottom-nav a").forEach(a => a.classList.remove("on"));
  if (!page || page === "m") $('[data-nav="matches"]')?.classList.add("on");
  else if (["leagues", "league", "t", "p"].includes(page)) $('[data-nav="leagues"]')?.classList.add("on");
}

function render() {
  if (window._goRank) { leagueTab = 1; window._goRank = 0; }
  const [page, id] = location.hash.slice(1).split("/");
  updateBottomNav(page);
  $("#app").innerHTML = (pages[page] || pages[""])(id);
}

const refresh = () => { if (!$("#app form:focus-within")) render(); };

async function compress(file, maxDim = 200) {
  const bmp = await createImageBitmap(file), k = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/webp", 0.8);
}

document.addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), btn = f.querySelector("button");
  btn.disabled = true;
  try {
    const lid = curLeagueKey();
    if (f.id === "fanPredForm") {
      saveFanPred(f.dataset.mid, v.winner, v.pred1, v.pred2);
      alert("تم تسجيل توقعك بنجاح!");
      render();
      return;
    }
    if (f.id === "login") await signInWithEmailAndPassword(auth, v.email, v.pass);
    else if (f.id === "team") {
      const image = v.file?.size ? await compress(v.file) : "";
      delete v.file;
      await addDoc(collection(db, "teams"), { ...v, leagueId: lid, logo: image, createdAt: serverTimestamp() });
    }
    else if (f.id === "player") {
      const thumbPhoto = v.thumbFile?.size ? await compress(v.thumbFile, 120) : "";
      const photo = v.largeFile?.size ? await compress(v.largeFile, 500) : thumbPhoto;
      delete v.thumbFile;
      delete v.largeFile;
      await addDoc(collection(db, "players"), { ...v, leagueId: lid, thumbPhoto, photo, createdAt: serverTimestamp() });
    }
    else if (f.id === "editTeamForm") {
      const tid = f.dataset.tid;
      const currentT = data.teams.find(t => t.id === tid);
      let logoVal = currentT?.logo || "";
      if (v.removeLogo) logoVal = "";
      else if (v.file?.size) logoVal = await compress(v.file);
      delete v.file;
      delete v.removeLogo;
      await updateDoc(doc(db, "teams", tid), {
        name: v.name,
        coach: v.coach || "",
        coachAge: v.coachAge || "",
        town: v.town || "",
        logo: logoVal
      });
      alert("تم تحديث بيانات الفريق بنجاح");
    }
    else if (f.id === "editPlayerForm") {
      const pid = f.dataset.pid;
      const currentP = player(pid);
      let thumbVal = currentP?.thumbPhoto || "";
      let largeVal = currentP?.photo || "";
      if (v.removePhoto) { thumbVal = ""; largeVal = ""; }
      else {
        if (v.thumbFile?.size) thumbVal = await compress(v.thumbFile, 120);
        if (v.largeFile?.size) largeVal = await compress(v.largeFile, 500);
      }
      delete v.thumbFile;
      delete v.largeFile;
      delete v.removePhoto;
      await updateDoc(doc(db, "players", pid), {
        name: v.name,
        teamId: v.teamId,
        position: v.position,
        age: v.age || "",
        weight: v.weight || "",
        height: v.height || "",
        foot: v.foot || "كلتا القدمين",
        town: v.town || "",
        motm: +(v.motm || 0),
        bonusApps: +(v.bonusApps || 0),
        bonusGoals: +(v.bonusGoals || 0),
        bonusAssists: +(v.bonusAssists || 0),
        thumbPhoto: thumbVal,
        photo: largeVal
      });
      alert("تم تحديث بيانات اللاعب بنجاح");
    }
    else if (f.id === "newsForm") {
      const image = v.file?.size ? await compress(v.file, 600) : "";
      delete v.file;
      await addDoc(collection(db, "news"), { ...v, leagueId: lid, image, date: day(new Date()), createdAt: serverTimestamp() });
    }
    else if (f.id === "match") {
      if (v.team1Id === v.team2Id) { alert("اختار فريقين مختلفين"); return; }
      v.score1 = v.score1 === "" ? null : +v.score1;
      v.score2 = v.score2 === "" ? null : +v.score2;
      if (editId) await updateDoc(doc(db, "matches", editId), v);
      else await addDoc(collection(db, "matches"), { ...v, leagueId: lid, isLive: false, liveBaseSec: 0, liveStartedAt: 0, events: [], createdAt: serverTimestamp() });
      editId = null;
    }
    else if (f.id === "info") await updateDoc(doc(db, ...f.dataset.path.split("/")), v);
    else if (f.id === "goal") {
      const m = data.matches.find(x => x.id === f.dataset.id);
      if (!m) return;
      const evType = v.type || "goal";
      const actor = player(v.playerId);
      if (!actor) return;
      const cleanAssist = evType === "goal" ? (v.assistId || "") : "";
      if (cleanAssist && v.playerId === cleanAssist) { alert("اللاعب مينفعش يصنع لنفسه"); return; }
      const newEvent = {
        type: evType,
        playerId: v.playerId,
        assistId: cleanAssist,
        minute: v.minute || "",
        teamId: actor.teamId
      };
      const nextScore = evType === "goal" ? score(m, actor.teamId, 1) : {};
      await updateDoc(doc(db, "matches", m.id), {
        events: [...(m.events || []), newEvent],
        ...nextScore
      });
    }
    if (f.id === "createTournamentForm") {
      const cleanName = String(v.newTitle || "").trim();
      if (!cleanName) { alert("اكتب اسم الدورة الأول"); return; }
      const chosenFmt = v.newFormat || format();
      const docRef = doc(collection(db, "settings"));
      await setDoc(docRef, {
        title: cleanName,
        format: chosenFmt,
        createdAt: serverTimestamp()
      });
      activeLeagueId = docRef.id;
      newTournamentName = "";
      alert(`تم إنشاء "${cleanName}" وتفعيلها بنجاح!`);
      f.reset();
      document.activeElement?.blur();
      render();
      return;
    }
    if (f.id === "renameTournamentForm" || f.id === "quickRenameTournamentForm") {
      const cleanName = String(v.title || "").trim();
      if (!cleanName) { alert("اكتب اسم الدورة الأول"); return; }
      const targetId = curLeagueKey();
      await setDoc(doc(db, "settings", targetId), { title: cleanName }, { merge: true });
      alert("تم تحديث اسم الدورة بنجاح!");
      document.activeElement?.blur();
      render();
      return;
    }
    if (f.id !== "editPlayerForm" && f.id !== "editTeamForm") f.reset();
    document.activeElement?.blur();
    render();
  } catch (err) { alert("حصلت مشكلة: " + err.message); }
  finally { btn.disabled = false; }
});

document.addEventListener("input", e => {
  if (e.target.id === "newTournamentNameInput") {
    newTournamentName = e.target.value;
    return;
  }
  if (e.target.id === "teamSearchInput") {
    teamSearch = e.target.value;
    render();
    const inp = $("#teamSearchInput");
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
  else if (e.target.id === "playerSearchInput") {
    playerSearch = e.target.value;
    render();
    const inp = $("#playerSearchInput");
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
});

document.addEventListener("click", async e => {
  if (e.target.closest('a[href="#"]')) offset = 0;
  const leagueLink = e.target.closest("[data-selectleague]");
  if (leagueLink) {
    activeLeagueId = leagueLink.dataset.selectleague || curLeagueKey();
  }

  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "toggleEventForm") {
    eventFormOpen = !eventFormOpen;
    render();
    return;
  }

  const d = b.dataset;
  try {
    if (d.delleague) {
      b.disabled = true;
      try { await deleteTournament(d.delleague); } finally { b.disabled = false; }
      return;
    }
    if (b.id === "toggleTwoLegged") { twoLegged = !twoLegged; render(); return; }
    if (b.id === "pickRandomTeams") { pickRandomTeams(); return; }
    if (b.id === "clearSelectedTeams") { clearSelectedTeams(); return; }
    if (d.fillall) { draft[d.fillall] = leagueTeams().map(t => t.id); render(); return; }
    if (b.id === "addManualMatch") {
      b.disabled = true;
      try { await addManualMatch(); } finally { b.disabled = false; }
      return;
    }
    if (b.id === "autoDistributeRounds") {
      b.disabled = true;
      try { await autoDistributeRounds(); } finally { b.disabled = false; }
      return;
    }
    if (d.mtab) { matchTab = d.mtab; render(); return; }
    if (d.ssub) { scorerSubTab = d.ssub; render(); return; }
    if (d.cfilter) { clubFixturesFilter = d.cfilter; render(); return; }
    if (d.togglelive) {
      const m = data.matches.find(x => x.id === d.togglelive);
      if (!m) return;
      if (m.isLive) {
        const elapsed = (+m.liveBaseSec || 0) + Math.floor((Date.now() - (+m.liveStartedAt || Date.now())) / 1000);
        await updateDoc(doc(db, "matches", m.id), { isLive: false, liveBaseSec: elapsed, liveStartedAt: 0 });
      } else {
        await updateDoc(doc(db, "matches", m.id), { isLive: true, liveStartedAt: Date.now() });
      }
      return;
    }
    if (d.resetclock) {
      await updateDoc(doc(db, "matches", d.resetclock), { isLive: false, liveBaseSec: 0, liveStartedAt: 0 });
      return;
    }
    if (d.tmode) { teamMode = d.tmode; render(); return; }
    if (d.pickteam) { editTeamId = d.pickteam; render(); return; }
    if (d.pmode) { playerMode = d.pmode; render(); return; }
    if (d.pickplayer) { editPlayerId = d.pickplayer; render(); return; }
    if (d.ttab !== undefined) { teamTab = +d.ttab; render(); return; }
    if (d.ltab !== undefined) { leagueTab = +d.ltab; render(); return; }
    if (d.rfilter !== undefined) { roundFilter = d.rfilter; render(); return; }
    if (d.day !== undefined) { offset = +d.day; render(); }
    if (d.step) { offset += +d.step; render(); }
    if (d.addslot) {
      if (d.addslot === "league" || d.addslot === "ucl") draft[d.addslot].push("");
      if (d.addslot === "ko") draft.ko.pairs.push(["", ""]);
      render();
    }
    if (b.id === "addRoundSlot") {
      roundDraft.slots.push({ matchId: "", time: "21:00" });
      render();
    }
    if (b.id === "saveRound") {
      b.disabled = true;
      try { await saveRoundSlots(); } finally { b.disabled = false; }
    }
    if (b.id === "genMatches") {
      b.disabled = true;
      try { await generateMatchesForFormat(); } finally { b.disabled = false; }
    }
    if (b.id === "logout") {
      await signOut(auth);
      location.hash = "";
    }
    if (b.id === "wipeMatches" && confirm(`هتمسح كل ماتشات (${leagueTitle()}) نهائياً. متأكد؟`)) {
      b.disabled = true;
      try {
        const batch = writeBatch(db);
        for (const m of leagueMatches()) batch.delete(doc(db, "matches", m.id));
        await batch.commit();
        editId = null;
        render();
        alert("تم مسح ماتشات الدورة");
      } finally { b.disabled = false; }
    }
    if (b.id === "wipe" && confirm(`هتمسح كل فرق وماتشات ولاعيبة وأخبار (${leagueTitle()}) نهائياً. متأكد؟`)) {
      b.disabled = true;
      try {
        const batch = writeBatch(db);
        for (const m of leagueMatches()) batch.delete(doc(db, "matches", m.id));
        for (const p of leaguePlayers()) batch.delete(doc(db, "players", p.id));
        for (const t of leagueTeams()) batch.delete(doc(db, "teams", t.id));
        for (const n of leagueNews()) batch.delete(doc(db, "news", n.id));
        await batch.commit();
        editId = null;
        render();
        alert("تم مسح بيانات الدورة");
      } finally { b.disabled = false; }
    }
    if (d.edit) { editId = d.edit; location.hash = "admin/matches"; }
    if (d.ungoal) {
      const m = data.matches.find(x => x.id === d.id);
      const idx = +d.ungoal;
      const ev = m?.events?.[idx];
      if (!m || !ev) return;
      const nextScore = isGoalEvent(ev) ? score(m, ev.teamId, -1) : {};
      await updateDoc(doc(db, "matches", m.id), {
        events: m.events.filter((_, i) => i !== idx),
        ...nextScore
      });
    }
    if (d.del && confirm("متأكد من الحذف؟")) {
      const [col, id] = d.del.split("/");
      if (col === "teams" && data.matches.some(m => [m.team1Id, m.team2Id].includes(id))) {
        alert("الفريق ليه ماتشات، احذفها الأول");
        return;
      }
      await deleteDoc(doc(db, col, id));
      if (col === "players" && editPlayerId === id) editPlayerId = "";
      if (col === "teams" && editTeamId === id) editTeamId = "";
    }
  } catch (err) { alert("حصلت مشكلة: " + err.message); }
});

document.addEventListener("change", async e => {
  const el = e.target;
  if (el.id === "importJsonFile") {
    try { await importDataFromJsonFile(el.files?.[0]); }
    catch (err) { alert("حصلت مشكلة في قراءة الملف: " + err.message); }
    finally { el.value = ""; }
    return;
  }
  if (el.id === "autoRoundsSel") { autoRounds = el.value === "true"; render(); return; }
  if (el.id === "rStartDate") { roundStartDate = el.value; return; }
  if (el.id === "rStartTime") { roundStartTime = el.value; return; }
  if (el.id === "rStepMin") { roundStepMin = +el.value || 0; render(); return; }
  if (el.id === "mmGroup") { manualGroup = el.value; return; }
  if (el.id === "mmRound") { manualRound = el.value; return; }
  if (el.id === "mmT1") { manualT1 = el.value; return; }
  if (el.id === "mmT2") { manualT2 = el.value; return; }
  if (el.id === "mmDate") { manualDate = el.value; return; }
  if (el.id === "mmTime") { manualTime = el.value; return; }
  if (el.id === "topCal") { setDateByString(el.value); return; }
  if (el.id === "activeLeagueSelect") {
    activeLeagueId = el.value || curLeagueKey();
    render();
    return;
  }
  if (el.id === "format") {
    try {
      const targetId = curLeagueKey();
      await setDoc(doc(db, "settings", targetId), { format: el.value }, { merge: true });
      el.blur();
      render();
    }
    catch (err) { alert("حصلت مشكلة: " + err.message); }
    return;
  }
  if (el.id === "koRound") { draft.ko.round = el.value; return; }
  if (el.id === "rDraftNum") { roundDraft.roundNum = el.value; render(); return; }
  if (el.id === "rDraftDate") { roundDraft.date = el.value; return; }
  if (el.dataset.rslot !== undefined) { roundDraft.slots[+el.dataset.rslot].matchId = el.value; render(); return; }
  if (el.dataset.rtime !== undefined) { roundDraft.slots[+el.dataset.rtime].time = el.value; return; }
  if (el.dataset.slot) {
    const [fmt, grp, idx] = el.dataset.slot.split("|");
    if (grp === "main") draft[fmt][+idx] = el.value;
    else draft[fmt][grp][+idx] = el.value;
    render();
  }
  if (el.dataset.ko) {
    const [pIdx, side] = el.dataset.ko.split("|");
    draft.ko.pairs[+pIdx][+side] = el.value;
    render();
  }
});

setInterval(() => {
  document.querySelectorAll("[data-clock-match]").forEach(el => {
    const m = data.matches.find(x => x.id === el.dataset.clockMatch);
    if (m) el.textContent = getMatchClockLabel(m);
  });
}, 1000);

let x = 0, y = 0;
addEventListener("touchstart", e => { x = e.touches[0].clientX; y = e.touches[0].clientY; });
addEventListener("touchend", e => {
  const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
  const page = location.hash.slice(1).split("/")[0];

  if (!page) {
    offset += dx > 0 ? 1 : -1;
    render();
  } else if (page === "league") {
    if (dx > 0 && leagueTab < LEAGUE_TABS.length - 1) { leagueTab++; render(); }
    else if (dx < 0 && leagueTab > 0) { leagueTab--; render(); }
  } else if (page === "t") {
    if (dx > 0 && teamTab < TEAM_TABS.length - 1) { teamTab++; render(); }
    else if (dx < 0 && teamTab > 0) { teamTab--; render(); }
  }
});

function applyTheme() {
  const t = localStorage.getItem("theme") || "auto", h = new Date().getHours();
  $("#theme").value = t;
  document.documentElement.dataset.theme = t !== "auto" ? t : h >= 6 && h < 16 ? "day" : h >= 16 && h < 19 ? "sunset" : "night";
}
$("#theme").onchange = e => { localStorage.setItem("theme", e.target.value); applyTheme(); };
applyTheme();

addEventListener("hashchange", () => {
  if (!location.hash.startsWith("#admin")) editId = null;
  if (!location.hash.startsWith("#t/")) { teamTab = 0; clubFixturesFilter = "upcoming"; }
  if (!location.hash.startsWith("#m/")) { matchTab = "details"; scorerSubTab = "scorers"; eventFormOpen = false; }
  render();
  scrollTo(0, 0);
});
onAuthStateChanged(auth, u => { admin = u?.email === ADMIN; render(); });
Object.keys(data).forEach(k => onSnapshot(collection(db, k),
  s => { data[k] = s.docs.map(d => ({ id: d.id, ...d.data() })); refresh(); },
  err => $("#app").textContent = "مش قادر أقرأ البيانات: " + err.message));
