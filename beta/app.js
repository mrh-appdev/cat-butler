const { useState, useEffect, useMemo, Component, useRef } = React;
const APP_VERSION = "v4.11.0";
const BUG_REPORT_FORM_URL = "";
const APP_RELEASE_DATE = "2026-12-05";
const APP_BUILD_ID = "bld-20261205-v4110";
function hasValidTemp(val) {
  return val !== null && val !== void 0 && val !== "" && !isNaN(Number(val));
}
function getLocalDateString(ts) {
  if (typeof ts === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ts.trim())) {
    return ts.trim();
  }
  const d = ts ? ts instanceof Date ? ts : new Date(ts) : /* @__PURE__ */ new Date();
  if (isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sortCasesPinnedFirst(list) {
  return [...(list || [])].sort((a, b) => {
    const ap = a && a.pinned ? 1 : 0;
    const bp = b && b.pinned ? 1 : 0;
    if (ap !== bp) return bp - ap;
    const an = String((a && (a.title || a.name || a.illness || a.diagnosis)) || "").toLowerCase();
    const bn = String((b && (b.title || b.name || b.illness || b.diagnosis)) || "").toLowerCase();
    if (an && bn && an !== bn) return an.localeCompare(bn);
    return String(b.createdAt || b.startDate || "").localeCompare(String(a.createdAt || a.startDate || ""));
  });
}
function canPinMoreCases(casesList, excludeId) {
  const n = (casesList || []).filter((c) => c && c.pinned && c.id !== excludeId).length;
  return n < 3;
}
function isMedInactive(med, todayStr) {
  if (!med) return true;
  if (med.archived) return true;
  const today = todayStr || getLocalDateString();
  if (med.startDate) {
    const start = String(med.startDate).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(start) && today < start) return true;
  }
  if (med.startDate && med.durationDays) {
    const days = parseInt(med.durationDays, 10);
    if (!isNaN(days) && days > 0) {
      const parts = String(med.startDate).split("-").map(Number);
      if (parts.length === 3 && !parts.some(isNaN)) {
        const lastActive = new Date(parts[0], parts[1] - 1, parts[2] + days - 1);
        const lastActiveStr = getLocalDateString(lastActive);
        if (today > lastActiveStr) return true;
      }
    }
  }
  return false;
}
function parseDoseMins(t) {
  const p = String(t || "").split(":").map((n) => parseInt(n, 10));
  if (p.length < 2 || isNaN(p[0]) || isNaN(p[1])) return null;
  return p[0] * 60 + p[1];
}
function nowLocalMins() {
  const n = /* @__PURE__ */ new Date();
  return n.getHours() * 60 + n.getMinutes();
}
function makeDoseKey(dateStr, time) {
  const d = String(dateStr || "").slice(0, 10);
  const tm = time && String(time).trim() ? String(time).trim().slice(0, 5) : "daily";
  return d + "|" + tm;
}
function parseDoseKey(doseKey) {
  const parts = String(doseKey || "").split("|");
  return { date: parts[0] || "", time: parts[1] && parts[1] !== "daily" ? parts[1] : "" };
}
function nearestScheduledTime(med, localMins) {
  const times = (med.doseTimes || []).map((t) => String(t).trim()).filter(Boolean);
  if (!times.length) return "";
  let best = times[0];
  let bestDiff = Infinity;
  times.forEach((tm) => {
    const m = parseDoseMins(tm);
    if (m == null) return;
    const diff = Math.abs(m - localMins);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = tm;
    }
  });
  return best;
}
function ensureMedOutcomes(med) {
  if (!med) return med;
  if (Array.isArray(med.outcomes) && med.outcomes.length > 0) {
    const map2 = {};
    med.outcomes.forEach((o) => {
      if (!o || !o.doseKey) return;
      const prev = map2[o.doseKey];
      if (!prev || String(o.actedAt || "") > String(prev.actedAt || "")) map2[o.doseKey] = o;
    });
    return { ...med, outcomes: Object.values(map2) };
  }
  const map = {};
  (med.intakes || []).forEach((i) => {
    if (!i || !i.timestamp) return;
    if (i.status === "skipped") return;
    const date = getLocalDateString(i.timestamp);
    if (!date) return;
    const d = new Date(i.timestamp);
    const mins = isNaN(d.getTime()) ? 12 * 60 : d.getHours() * 60 + d.getMinutes();
    const time = nearestScheduledTime(med, mins);
    const doseKey = makeDoseKey(date, time);
    map[doseKey] = {
      doseKey,
      date,
      time,
      status: "taken",
      actedAt: i.timestamp
    };
  });
  (med.skips || []).forEach((sk) => {
    if (!sk || !sk.timestamp) return;
    const date = getLocalDateString(sk.timestamp);
    if (!date) return;
    const d = new Date(sk.timestamp);
    const mins = isNaN(d.getTime()) ? 12 * 60 : d.getHours() * 60 + d.getMinutes();
    const time = nearestScheduledTime(med, mins);
    const doseKey = makeDoseKey(date, time);
    if (map[doseKey] && map[doseKey].status === "taken") return;
    map[doseKey] = {
      doseKey,
      date,
      time,
      status: "skipped",
      actedAt: sk.timestamp
    };
  });
  (med.intakes || []).forEach((i) => {
    if (!i || i.status !== "skipped" || !i.timestamp) return;
    const date = getLocalDateString(i.timestamp);
    if (!date) return;
    const d = new Date(i.timestamp);
    const mins = isNaN(d.getTime()) ? 12 * 60 : d.getHours() * 60 + d.getMinutes();
    const time = nearestScheduledTime(med, mins);
    const doseKey = makeDoseKey(date, time);
    if (map[doseKey] && map[doseKey].status === "taken") return;
    map[doseKey] = { doseKey, date, time, status: "skipped", actedAt: i.timestamp };
  });
  return { ...med, outcomes: Object.values(map) };
}
function getOutcomeMap(med) {
  const m = ensureMedOutcomes(med);
  const map = {};
  (m.outcomes || []).forEach((o) => {
    if (o && o.doseKey) map[o.doseKey] = o;
  });
  return map;
}
function getDoseSlotsForDate(med, dateStr) {
  if (!med || isMedInactive(med, dateStr)) return [];
  const times = (med.doseTimes || []).map((t) => String(t).trim()).filter(Boolean);
  const slotsSpec = times.length ? times : [""];
  const omap = getOutcomeMap(med);
  const today = getLocalDateString();
  const nowMins = nowLocalMins();
  return slotsSpec.map((time) => {
    const doseKey = makeDoseKey(dateStr, time);
    const outcome = omap[doseKey];
    const status = outcome ? outcome.status : "pending";
    const mins = time ? parseDoseMins(time) : null;
    let isLate = false;
    if (status === "pending" && dateStr < today) isLate = true;
    else if (status === "pending" && dateStr === today) {
      if (mins != null) isLate = nowMins > mins;
      else isLate = nowMins >= 20 * 60;
    }
    return {
      doseKey,
      date: dateStr,
      time,
      status,
      // pending | taken | skipped
      actedAt: outcome ? outcome.actedAt : null,
      isLate,
      isPRN: !time
    };
  }).sort((a, b) => (parseDoseMins(a.time) || 0) - (parseDoseMins(b.time) || 0));
}
function getTodayDoseSlots(med, todayStr) {
  return getDoseSlotsForDate(med, todayStr || getLocalDateString());
}
function isMedTakenToday(med, todayStr) {
  const slots = getTodayDoseSlots(med, todayStr);
  if (!slots.length) return false;
  return slots.every((s) => s.status === "taken");
}
function isMedSkippedToday(med, todayStr) {
  const slots = getTodayDoseSlots(med, todayStr);
  return slots.some((s) => s.status === "skipped") && slots.every((s) => s.status === "skipped" || s.status === "taken");
}
function isMedHandledToday(med, todayStr) {
  const slots = getTodayDoseSlots(med, todayStr);
  if (!slots.length) return true;
  return slots.every((s) => s.status !== "pending");
}
function isMedDueToday(med, todayStr) {
  return getTodayDoseSlots(med, todayStr).some((s) => s.status === "pending");
}
function isMedLateToday(med, todayStr) {
  return getTodayDoseSlots(med, todayStr).some((s) => s.status === "pending" && s.isLate);
}
function nextPendingDoseSlot(med, todayStr) {
  const day = todayStr || getLocalDateString();
  const slots = getTodayDoseSlots(med, day).filter((s) => s.status === "pending");
  if (!slots.length) return null;
  const now = nowLocalMins();
  const upcoming = slots.filter((s) => !s.time || parseDoseMins(s.time) != null && parseDoseMins(s.time) >= now);
  return upcoming[0] || slots[0];
}
function nextDoseTimeToday(med) {
  const slot = nextPendingDoseSlot(med);
  return slot ? slot.time || "" : "";
}
function applyDoseAction(med, doseKey, action, opts) {
  const base = ensureMedOutcomes(med);
  const { date, time } = parseDoseKey(doseKey);
  let outcomes = (base.outcomes || []).filter((o) => o.doseKey !== doseKey);
  const actedAt = opts && opts.actedAt ? String(opts.actedAt) : (/* @__PURE__ */ new Date()).toISOString();
  if (action === "taken" || action === "skipped") {
    outcomes = [{
      doseKey,
      date,
      time,
      status: action === "taken" ? "taken" : "skipped",
      actedAt
    }, ...outcomes];
  } else if (action === "setTime") {
    const prev = (base.outcomes || []).find((o) => o && o.doseKey === doseKey);
    if (prev && (prev.status === "taken" || prev.status === "skipped")) {
      outcomes = [{
        doseKey,
        date: prev.date || date,
        time: prev.time != null ? prev.time : time,
        status: prev.status,
        actedAt
      }, ...outcomes];
    } else {
      outcomes = (base.outcomes || []).slice();
    }
  }
  const intakes = [];
  const skips = [];
  outcomes.forEach((o) => {
    if (o.status === "taken") intakes.push({ timestamp: o.actedAt, status: "taken", doseKey: o.doseKey });
    if (o.status === "skipped") skips.push({ timestamp: o.actedAt, doseKey: o.doseKey });
  });
  return { ...base, outcomes, intakes, skips };
}
function formatActedAtLabel(iso, opts) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const time = hh + ":" + mm;
  if (opts && opts.withDate) {
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const da = String(d.getDate()).padStart(2, "0");
    return y + "-" + mo + "-" + da + " " + time;
  }
  return time;
}
function formatLastModified(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return y + "-" + mo + "-" + da + " " + hh + ":" + mm + ":" + ss;
}
function collectMedOutcomes(meds) {
  const items = [];
  (meds || []).forEach((m) => {
    const med = ensureMedOutcomes(m);
    (med.outcomes || []).forEach((o) => {
      if (!o || !o.doseKey) return;
      items.push({
        id: med.id + "|" + o.doseKey,
        medId: med.id,
        medName: med.name,
        dosage: med.dosage,
        doseKey: o.doseKey,
        date: o.date || parseDoseKey(o.doseKey).date,
        time: o.time != null ? o.time : parseDoseKey(o.doseKey).time,
        status: o.status,
        actedAt: o.actedAt
      });
    });
  });
  items.sort((a, b) => {
    const ta = a.actedAt ? new Date(a.actedAt).getTime() : 0;
    const tb = b.actedAt ? new Date(b.actedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return String(b.doseKey).localeCompare(String(a.doseKey));
  });
  return items;
}
function parseLocalYearMonth(dateStr) {
  if (!dateStr) return { year: 0, month: 0 };
  const m = String(dateStr).match(/^(\d{4})-(\d{2})/);
  if (m) return { year: parseInt(m[1], 10), month: Math.max(0, Math.min(11, parseInt(m[2], 10) - 1)) };
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) return { year: d.getFullYear(), month: d.getMonth() };
  return { year: 0, month: 0 };
}
function calcAgeFromDob(dobStr, onDate) {
  if (!dobStr) return null;
  const raw = String(dobStr).trim();
  const parts = raw.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;
  const y = parts[0];
  const m = parts[1];
  const d = parts.length >= 3 && !isNaN(parts[2]) ? parts[2] : null;
  const ref = onDate ? new Date(onDate) : /* @__PURE__ */ new Date();
  if (isNaN(ref.getTime()) || !y || y < 1900) return null;
  let age = ref.getFullYear() - y;
  const rm = ref.getMonth() + 1;
  const rd = ref.getDate();
  if (d != null) {
    if (rm < m || rm === m && rd < d) age -= 1;
  } else {
    if (rm < m) age -= 1;
  }
  if (age < 0 || age > 130) return null;
  return age;
}
function getMemberAge(mem) {
  if (!mem) return null;
  const fromDob = calcAgeFromDob(mem.dob);
  if (fromDob != null) return fromDob;
  const n = parseInt(mem.age, 10);
  return !isNaN(n) && n >= 0 ? n : null;
}
function isChildcareMember(mem, allEvents) {
  if (!mem) return false;
  const age = getMemberAge(mem);
  if (age != null) return age >= 0 && age <= 19;
  if (Array.isArray(allEvents) && allEvents.some((e) => e && e.memberId === mem.id)) {
    return true;
  }
  return false;
}
const isBabyMember = isChildcareMember;
function getChildcareTodaySummary(member, allEvents, lang) {
  const today = getLocalDateString();
  const age = getMemberAge(member);
  const isOlder = age != null && age >= 4;
  const evs = (allEvents || []).filter((e) => e && e.memberId === member.id && babyEventDay(e) === today);
  if (!evs.length) {
    return { text: lang === "zh" ? "\u4ECA\u65E5\u5C1A\u7121\u7D00\u9304" : "No events today", isOlder, empty: true };
  }
  const mealOrFeed = evs.filter((e) => e.type === "feed" && e.feedKind !== "water");
  const waters = evs.filter((e) => e.type === "feed" && e.feedKind === "water");
  const nappies = evs.filter((e) => e.type === "nappy");
  const sleeps = evs.filter((e) => e.type === "sleep");
  const milkMl = mealOrFeed.reduce((s, e) => s + (Number(e.amountMl) || 0), 0);
  const waterMl = waters.reduce((s, e) => s + (Number(e.amountMl) || 0), 0);
  let sleepMin = 0;
  sleeps.forEach((e) => {
    if (e.sleepStart && e.sleepEnd) {
      const a = new Date(e.sleepStart).getTime();
      const b = new Date(e.sleepEnd).getTime();
      if (!isNaN(a) && !isNaN(b) && b > a) sleepMin += Math.round((b - a) / 6e4);
    }
  });
  const sleepLabel = sleepMin > 0 ? Math.floor(sleepMin / 60) + "h" + (sleepMin % 60 ? String(sleepMin % 60).padStart(2, "0") + "m" : "") : sleeps.length ? String(sleeps.length) : null;
  const bits = [];
  if (isOlder) {
    if (mealOrFeed.length) bits.push(lang === "zh" ? `${mealOrFeed.length} \u98F2\u98DF` : `${mealOrFeed.length} meals`);
    if (waterMl > 0 || waters.length) bits.push(lang === "zh" ? `\u6C34 ${waterMl || 0} ml` : `water ${waterMl || 0} ml`);
    if (nappies.length) bits.push(lang === "zh" ? `${nappies.length} \u6392\u6CC4` : `${nappies.length} excretion`);
    if (sleepLabel) bits.push(lang === "zh" ? `\u7761\u7720 ${sleepLabel}` : `sleep ${sleepLabel}`);
  } else {
    if (mealOrFeed.length) bits.push(lang === "zh" ? `${mealOrFeed.length} \u9935\u98DF` : `${mealOrFeed.length} feeds`);
    if (milkMl > 0) bits.push(lang === "zh" ? `\u5976 ${milkMl} ml` : `milk ${milkMl} ml`);
    if (waterMl > 0 || waters.length) bits.push(lang === "zh" ? `\u6C34 ${waterMl} ml` : `water ${waterMl} ml`);
    if (nappies.length) bits.push(lang === "zh" ? `${nappies.length} \u63DB\u7247` : `${nappies.length} nappies`);
    if (sleepLabel) bits.push(lang === "zh" ? `\u7761\u7720 ${sleepLabel}` : `sleep ${sleepLabel}`);
  }
  return { text: bits.join(" \xB7 ") || (lang === "zh" ? "\u4ECA\u65E5\u6709\u7D00\u9304" : "Logged today"), isOlder, empty: false };
}
function formatMemberAgeLabel(mem, lang) {
  const age = getMemberAge(mem);
  if (age == null) return "";
  return age + (lang === "zh" ? " \u6B72" : " yrs");
}
function babyEventDay(ev) {
  return getLocalDateString(ev && ev.at);
}
function formatBabyEventTitle(ev, lang, age) {
  if (!ev) return "";
  const isOlder = age != null && age >= 4;
  if (ev.type === "feed") {
    const kindMap = {
      breast: lang === "zh" ? "\u6BCD\u4E73" : "Breast milk",
      formula: lang === "zh" ? "\u914D\u65B9\u5976" : "Formula",
      solid: lang === "zh" ? "\u56FA\u9AD4\u98DF\u7269" : "Solid food",
      breakfast: lang === "zh" ? "\u65E9\u9910" : "Breakfast",
      lunch: lang === "zh" ? "\u5348\u9910" : "Lunch",
      dinner: lang === "zh" ? "\u665A\u9910" : "Dinner",
      snack: lang === "zh" ? "\u9EDE\u5FC3/\u5C0F\u98DF" : "Snack",
      water: lang === "zh" ? "\u98F2\u6C34/\u6C34\u5206" : "Water/Hydration",
      mixed: lang === "zh" ? "\u6DF7\u5408" : "Mixed",
      other: lang === "zh" ? "\u5176\u4ED6" : "Other"
    };
    const kind = kindMap[ev.feedKind] || kindMap.other;
    const bits = [kind];
    if (ev.calories) bits.push(ev.calories + (lang === "zh" ? " \u5361\u8DEF\u91CC" : " kcal"));
    if (ev.amountMl) bits.push(ev.amountMl + " ml");
    if (ev.durationMin) bits.push(ev.durationMin + (lang === "zh" ? " \u5206\u9418" : " min"));
    if (ev.foodNote) bits.push(ev.foodNote);
    const prefix = isOlder ? lang === "zh" ? "\u98F2\u98DF \xB7 " : "Meal \xB7 " : lang === "zh" ? "\u9935\u98DF \xB7 " : "Feed \xB7 ";
    return prefix + bits.join(" \xB7 ");
  }
  if (ev.type === "nappy") {
    const parts = [];
    if (ev.wet) parts.push(isOlder ? lang === "zh" ? "\u5C0F\u4FBF" : "Urine" : lang === "zh" ? "\u5C0F\u4FBF" : "Wet");
    if (ev.dirty) parts.push(isOlder ? lang === "zh" ? "\u5927\u4FBF" : "Stool" : lang === "zh" ? "\u5927\u4FBF" : "Dirty");
    if (!parts.length) parts.push(isOlder ? lang === "zh" ? "\u6392\u6CC4\u8A18\u9304" : "Log" : lang === "zh" ? "\u63DB\u7247" : "Change");
    const tags = (ev.statusTags || []).slice(0, 2);
    const prefix = isOlder ? lang === "zh" ? "\u6392\u6CC4 \xB7 " : "Excretion \xB7 " : lang === "zh" ? "\u5C3F\u7247 \xB7 " : "Nappy \xB7 ";
    return prefix + parts.join(" + ") + (tags.length ? " \xB7 " + tags.join(", ") : "");
  }
  if (ev.type === "sleep") {
    let dur = "";
    if (ev.sleepStart && ev.sleepEnd) {
      const a = new Date(ev.sleepStart).getTime();
      const b = new Date(ev.sleepEnd).getTime();
      if (!isNaN(a) && !isNaN(b) && b > a) {
        const mins = Math.round((b - a) / 6e4);
        dur = mins >= 60 ? Math.floor(mins / 60) + "h " + mins % 60 + "m" : mins + " min";
      }
    }
    return (lang === "zh" ? "\u7761\u7720" : "Sleep") + (dur ? " \xB7 " + dur : "");
  }
  if (ev.type === "growth") {
    const bits = [];
    if (ev.weightKg != null && ev.weightKg !== "") bits.push(ev.weightKg + " kg");
    if (ev.heightCm != null && ev.heightCm !== "") bits.push(ev.heightCm + " cm");
    if (ev.headCm != null && ev.headCm !== "") bits.push((lang === "zh" ? "\u982D\u570D " : "HC ") + ev.headCm + " cm");
    return (lang === "zh" ? "\u751F\u9577 \xB7 " : "Growth \xB7 ") + (bits.join(" \xB7 ") || "\u2014");
  }
  return lang === "zh" ? "\u5152\u7AE5\u7167\u9867" : "Childcare";
}
function toSafeEventTime(raw, defaultTime = "08:00:00") {
  if (!raw) return "";
  const s = String(raw).trim();
  if (!s) return "";
  if (s.includes("T")) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T${defaultTime}`;
  return s;
}
function toDatetimeLocalValue(ts) {
  if (!ts) {
    const n = /* @__PURE__ */ new Date();
    const off2 = n.getTimezoneOffset() * 6e4;
    return new Date(n.getTime() - off2).toISOString().slice(0, 16);
  }
  const d = new Date(ts);
  if (isNaN(d.getTime())) {
    const s = String(ts).replace(" ", "T").slice(0, 16);
    return s.length >= 16 ? s : s;
  }
  const off = d.getTimezoneOffset() * 6e4;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}
function fromDatetimeLocalValue(val) {
  if (!val) return (/* @__PURE__ */ new Date()).toISOString();
  const d = new Date(val);
  if (isNaN(d.getTime())) return (/* @__PURE__ */ new Date()).toISOString();
  return d.toISOString();
}
const IDB_NAME = "FamCareDB";
const IDB_VER = 1;
const STORE_DATA = "appData";
function openFamCareDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VER);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_DATA)) {
        db.createObjectStore(STORE_DATA, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(key) {
  try {
    const db = await openFamCareDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DATA, "readonly");
      const req = tx.objectStore(STORE_DATA).get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : void 0);
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn("idbGet", key, e);
    return void 0;
  }
}
async function idbSet(key, value) {
  try {
    const db = await openFamCareDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DATA, "readwrite");
      tx.objectStore(STORE_DATA).put({ key, value });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn("idbSet", key, e);
    return false;
  }
}
async function idbDelete(key) {
  try {
    const db = await openFamCareDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DATA, "readwrite");
      tx.objectStore(STORE_DATA).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    return false;
  }
}
async function idbClearAll() {
  try {
    const db = await openFamCareDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DATA, "readwrite");
      tx.objectStore(STORE_DATA).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    return false;
  }
}
async function migrateLocalStorageToIDB() {
  const migrated = await idbGet("_migrated_from_ls");
  if (migrated) return;
  const keys = [
    "fam_health_family",
    "fam_health_cases",
    "fam_health_logs",
    "fam_health_meds",
    "fam_health_baby_events",
    "fam_health_pin",
    "fam_health_selected_mem",
    "fam_health_temp_unit",
    "fam_health_lang",
    "fam_health_autobackup",
    "fam_health_autocheck",
    "fam_health_onboarded",
    "fam_health_last_onboard_ver",
    "fam_health_version"
  ];
  let any = false;
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw !== null) {
        let val = raw;
        try {
          val = JSON.parse(raw);
        } catch (_) {
        }
        await idbSet(k, val);
        any = true;
      }
    } catch (_) {
    }
  }
  await idbSet("_migrated_from_ls", true);
  if (any) console.log("FamCare: migrated localStorage \u2192 IndexedDB");
}
const SW_VERSION = "famcare-v4.4.3";
function registerFamCareServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js?v=4.11.0", { scope: "./" }).then((reg) => {
    console.log("FamCare SW registered", reg.scope);
    try { reg.update(); } catch (_) {}
  }).catch((err) => {
    console.warn("sw.js register failed, trying blob SW:", err.message);
    try {
      const swCode = `const CACHE='${SW_VERSION}';self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./']).catch(()=>{})).then(()=>self.skipWaiting()))});self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim())});self.addEventListener('fetch',e=>{e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request).catch(()=>c)))});`;
      const url = URL.createObjectURL(new Blob([swCode], { type: "application/javascript" }));
      navigator.serviceWorker.register(url, { scope: "./" }).catch((e2) => console.warn("Blob SW failed", e2.message));
    } catch (e) {
    }
  });
}
if (typeof window !== "undefined") {
  window.addEventListener("load", () => registerFamCareServiceWorker());

}
const OWL_LOGO_URI = "./icon-192.png";
const AppLogo = ({ className = "w-8 h-8 rounded-xl" }) => /* @__PURE__ */ React.createElement(
  "img",
  {
    src: OWL_LOGO_URI,
    alt: "FamCare",
    className: `${className} object-cover select-none`,
    draggable: false
  }
);
const Icon = ({ name, className = "w-5 h-5", onClick }) => {
  const icons = {
    HeartPulse: /* @__PURE__ */ React.createElement("path", { d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z M12 5v14 M5 12h14", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Globe: /* @__PURE__ */ React.createElement("path", { d: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 0a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10zM2 12h20", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Thermometer: /* @__PURE__ */ React.createElement("path", { d: "M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Plus: /* @__PURE__ */ React.createElement("path", { d: "M5 12h14M12 5v14", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Activity: /* @__PURE__ */ React.createElement("path", { d: "M22 12h-4l-3 9L9 3l-3 9H2", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    FileText: /* @__PURE__ */ React.createElement("path", { d: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Pill: /* @__PURE__ */ React.createElement("path", { d: "m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z M8.5 8.5l7 7", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Settings: /* @__PURE__ */ React.createElement("path", { d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    CheckCircle2: /* @__PURE__ */ React.createElement("path", { d: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M9 12l2 2 4-4", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    X: /* @__PURE__ */ React.createElement("path", { d: "M18 6 6 18 M6 6l12 12", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Eye: /* @__PURE__ */ React.createElement("path", { d: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    ImageIcon: /* @__PURE__ */ React.createElement("path", { d: "M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M21 15l-5-5L5 21", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Clock: /* @__PURE__ */ React.createElement("path", { d: "M12 6v6l4 2 M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Check: /* @__PURE__ */ React.createElement("path", { d: "M20 6 9 17l-5-5", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    AlertCircle: /* @__PURE__ */ React.createElement("path", { d: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M12 8v4 M12 16h.01", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    ChevronRight: /* @__PURE__ */ React.createElement("path", { d: "m9 18 6-6-6-6", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    ArrowLeft: /* @__PURE__ */ React.createElement("path", { d: "m12 19-7-7 7-7 M19 12H5", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Trash2: /* @__PURE__ */ React.createElement("path", { d: "M3 6h18 M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6 M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2 M10 11v6 M14 11v6", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    ShieldCheck: /* @__PURE__ */ React.createElement("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z M9 12l2 2 4-4", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    KeyRound: /* @__PURE__ */ React.createElement("path", { d: "M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4L2 18z M16.5 7.5h.01", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Download: /* @__PURE__ */ React.createElement("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Upload: /* @__PURE__ */ React.createElement("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    RefreshCw: /* @__PURE__ */ React.createElement("path", { d: "M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5 M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16 M16 16h5v5", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Bell: /* @__PURE__ */ React.createElement("path", { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Lock: /* @__PURE__ */ React.createElement("path", { d: "M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2z M7 11V7a5 5 0 0 1 10 0v4", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    ShieldAlert: /* @__PURE__ */ React.createElement("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z M12 8v4 M12 16h.01", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Info: /* @__PURE__ */ React.createElement("path", { d: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M12 16v-4 M12 8h.01", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    AlertTriangle: /* @__PURE__ */ React.createElement("path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z M12 9v4 M12 17h.01", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Copy: /* @__PURE__ */ React.createElement("path", { d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2 M15 2H9a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    User: /* @__PURE__ */ React.createElement("path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Edit3: /* @__PURE__ */ React.createElement("path", { d: "M12 20h9 M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Sparkles: /* @__PURE__ */ React.createElement("path", { d: "m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Archive: /* @__PURE__ */ React.createElement("path", { d: "M21 8v13H3V8 M1 3h22v5H1z M10 12h4", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    RotateCcw: /* @__PURE__ */ React.createElement("path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    ChevronLeft: /* @__PURE__ */ React.createElement("path", { d: "m15 18-6-6 6-6", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Droplets: /* @__PURE__ */ React.createElement("path", { d: "M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Baby: /* @__PURE__ */ React.createElement("path", { d: "M9 12h.01 M15 12h.01 M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5 M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }),
    Stethoscope: /* @__PURE__ */ React.createElement("path", { d: "M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3 M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4 M20 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" })
  };
  return /* @__PURE__ */ React.createElement(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      className,
      onClick
    },
    icons[name] || null
  );
};
const TRANSLATIONS = {
  en: {
    appTitle: "FamCare",
    appSub: "Sickness & Vitals Record PWA",
    dashboard: "Dashboard",
    cases: "Cases",
    medicines: "Medicines",
    settings: "Settings",
    tempUnit: "\xB0C / \xB0F",
    langToggle: "\u4E2D",
    addMember: "Add Member",
    editMember: "Edit",
    deleteMember: "Delete Member",
    memberProfile: "Member Health Profile",
    viewProfile: "Health Profile",
    healthyState: "No active sickness recorded. Currently healthy.",
    activeIllnessCount: "Currently monitoring {count} active sickness case(s)",
    logNewIllness: "Log New Illness",
    todaysCare: "Today's Care",
    healthStory: "Health Story",
    personStatusHealthy: "Feeling well",
    personStatusMonitoring: "Under care",
    latestTempLabel: "Latest temperature",
    noMedsToday: "No medicine scheduled for today",
    quickLogTemp: "Log Temp",
    viewTimeline: "View Timeline",
    careFor: "Care for",
    nextDue: "Next due",
    allTakenToday: "All medicines taken today",
    startCare: "Start a care record",
    warmHealthyMsg: "Everyone is healthy today. Take a moment to rest.",
    // Onboarding
    onboardWelcome: "Welcome to FamCare",
    onboardSubtitle: "A warm place to care for your family's health",
    onboardNewUser: "I'm new here",
    onboardReturning: "I have data / Returning",
    onboardTrial: "Try with sample data",
    onboardContinue: "Continue with my data",
    onboardUpdates: "What's new in this version",
    onboardLimits: "Important notes & limitations",
    onboardSetupTitle: "Quick Setup",
    onboardAddFirstMember: "Add your first family member",
    onboardPinOptional: "Set a security PIN (optional)",
    onboardSkipPin: "Skip for now",
    onboardDone: "Start using FamCare",
    onboardRecover: "Restore from backup",
    onboardForgotPin: "Forgot PIN / Reset protection",
    onboardStartFresh: "Start completely fresh",
    onboardClose: "Close & continue",
    // Childcare (matcha theme, supports ages 0 to 18)
    babyCare: "Childcare",
    babyCareSub: "Diet, excretion & growth log",
    babyCareOpen: "Open Childcare",
    babyTodaySummary: "Today",
    babyFeeds: "Diet / Feeds",
    babyNappies: "Excretion / Nappies",
    babyAddFeed: "Log meal",
    babyAddFeedBaby: "Log feed",
    babyAddNappy: "Log excretion",
    babyAddNappyBaby: "Log nappy",
    babyFeed: "Diet / Feed",
    babyNappy: "Excretion / Nappy",
    babyNoEvents: "No childcare events for this day.",
    babyPickDate: "Choose date",
    babyPrevDay: "Previous day",
    babyNextDay: "Next day",
    babyFeedKind: "Intake type",
    babyBreast: "Breast milk",
    babyFormula: "Formula",
    babySolid: "Solid food",
    babyMixed: "Mixed",
    babyOther: "Other",
    babyAmountMl: "Amount (ml)",
    babyDurationMin: "Duration (min)",
    babyFoodNote: "Food / notes",
    babySide: "Side",
    babySideL: "Left",
    babySideR: "Right",
    babySideBoth: "Both",
    babyWet: "Urine (wet)",
    babyDirty: "Stool (dirty)",
    babyStoolNote: "Excretion notes",
    babyEventTime: "Time",
    babySaveEvent: "Save",
    babyDeleteEvent: "Delete event",
    babyEditEvent: "Edit event",
    babyDetail: "Event detail",
    babyLegendFeed: "Diet / Feed",
    babyLegendWet: "Urine / Wet",
    babyLegendDirty: "Stool / Dirty",
    babyLegendBoth: "Urine + Stool",
    babyBack: "Back",
    babyPreviewLabel: "Preview",
    babyMonthView: "Month",
    babyDayView: "Day",
    babySummaryStrip: "Today at a glance",
    babyTotalMl: "Total milk / fluid",
    babyLastFeed: "Last meal / feed",
    babyWetCount: "Urine / Wet",
    babyDirtyCount: "Stool / Dirty",
    babyQuickTemplates: "Quick add",
    babyTplFormula120: "Formula 120 ml",
    babyTplFormula150: "Formula 150 ml",
    babyTplBreast15: "Breast 15 min",
    babyTplBreastBoth: "Breast both sides",
    babyTplSolid: "Regular meal",
    babyTplNappyWet: "Urine log",
    babyTplNappyDirty: "Stool log",
    babyTplNappyBoth: "Urine + stool",
    babyNappyStatus: "Excretion / stool status",
    babyNappyStatusHint: "Tap tags (multi-select). Add your own below.",
    babyCustomTag: "Custom tag",
    babyAddTag: "Add",
    babyNoTagYet: "No status tags selected",
    babyDaysWithData: "Days logged",
    babyJumpToday: "Today",
    babySleep: "Sleep",
    babyAddSleep: "Log sleep",
    babyGrowth: "Growth",
    babyAddGrowth: "Log growth",
    babySleepStart: "Fell asleep",
    babySleepEnd: "Woke up",
    babyWeightKg: "Weight (kg)",
    babyHeightCm: "Height (cm)",
    babyHeadCm: "Head (cm)",
    babyLegendSleep: "Sleep",
    babyLegendGrowth: "Growth",
    babyTplSleepNap: "Nap ~1 hr",
    babySleepDuration: "Duration",
    babyCalendarToday: "Jump to today",
    babyOpenCalendar: "Pick date",
    caloriesLabel: "Calories (kcal)",
    childcareHistory: "All History",
    childcareDayView: "Day View",
    onboardLang: "Language",
    medReminders: "Medication Reminders Due Today",
    nextMedicine: "Next Scheduled Medicine",
    noUpcomingMed: "No upcoming medicine scheduled for today.",
    take: "Take",
    took: "Took",
    activeCasesTitle: "Active Sickness Cases",
    noActiveCases: "No Active Sickness Logged",
    symptomsLogged: "Symptoms Logged",
    remarks: "Remarks",
    onset: "Onset",
    recovered: "Recovered",
    doctor: "Doctor",
    diagnosis: "Diagnosis",
    doctorComments: "Doctor Advice / Notes",
    medicalJourney: "Care journey",
    addVisit: "Add visit / advice",
    visitConsultation: "Consultation",
    visitFollowup: "Follow-up",
    visitAdvice: "Advice / outcome",
    visitOutcome: "Outcome",
    noVisitsYet: "No clinic visits recorded yet",
    editVisit: "Edit visit",
    deleteVisit: "Delete visit",
    todayMedsStrip: "Today's medicines",
    exportIcs: "Export dose times (.ics)",
    printReport: "Print",
    attachVisitPhoto: "Attach photo (optional)",
    prescribedMeds: "Prescribed Medicines",
    takeNow: "Take Now",
    timelineTitle: "Symptoms & Temperature Timeline",
    logVitals: "Log Symptoms / Temp",
    generateReport: "Report",
    pinRequiredTitle: "Security PIN Required",
    enterPinDesc: "Please enter your 6-digit security PIN to authorize this action.",
    invalidPin: "Incorrect 6-digit PIN!",
    pinSetSuccess: "Security PIN updated successfully!",
    pinClearSuccess: "Security PIN removed.",
    setPin: "Set 6-Digit PIN",
    changePin: "Change 6-Digit PIN",
    removePin: "Remove PIN",
    pinStatusProtected: "PIN Protection Active",
    pinStatusUnprotected: "No PIN Set (Unprotected)",
    backupRestore: "Backup & Restore Records",
    exportData: "Export Backup (JSON)",
    importData: "Import Backup (JSON)",
    resetDemo: "Clear All Data (Reset App)",
    setupWizard: "Setup Wizard / Onboarding",
    setupWizardDesc: "Re-open the welcome & setup guide",
    systemNotice: "System Notification",
    reminderQuestionTitle: "Are automated alarm alerts provided?",
    reminderQuestionAnswer: "Note: This offline app does not send automated background push alarm notifications. Please refer to the 'Next Scheduled Medicine' banner on the cover page and medicine tab to check intake schedules.",
    doseTimesLabel: "Scheduled Times",
    medStartDate: "Start Date",
    medDuration: "Duration (Days)",
    medDurationHint: "Leave blank if ongoing",
    lastTaken: "Last Taken",
    clinicalReport: "Doctor",
    caregiverReport: "School",
    fullReport: "Other / Full",
    copyReport: "Copy Report Text",
    reportCopied: "Report copied to clipboard!",
    close: "Close",
    cancel: "Cancel",
    confirm: "Confirm",
    save: "Save",
    back: "Back",
    editCase: "Edit",
    editLog: "Edit",
    editMed: "Edit",
    deleteLog: "Delete Log",
    deleteMed: "Delete Medicine",
    attachImages: "Attach Medical Photos / Prescriptions",
    attachedPhotos: "Attached Photos",
    selectImagePrompt: "Click or drop photos here (Rx, receipts, lab results)",
    phCaseTitle: "e.g. Seasonal Flu, High Fever, Food Poisoning",
    phDoctor: "e.g. Dr. Sarah Smith",
    phDiagnosis: "e.g. Acute Pharyngitis",
    phDoctorComments: "Advice, follow-up notes, special precautions...",
    phRemarks: "Additional case remarks...",
    phCustomSymptom: "Add custom symptom tag...",
    phLogNotes: "e.g. Took fever syrup 30m ago",
    phMedName: "e.g. Paracetamol Syrup",
    phDosage: "e.g. 5ml or 1 pill",
    phFrequency: "e.g. 3 times daily",
    phDoseTimes: "08:00, 14:00, 20:00",
    phMedNotes: "e.g. Take after meal when temp > 38\xB0C",
    phMemberName: "e.g. Lucas",
    autoDownloadBackup: "Auto-Download Backup JSON File on New Records",
    sex: "Sex",
    male: "Male",
    female: "Female",
    age: "Age",
    dateOfBirth: "Birth Year & Month",
    ageFromDob: "Approximate Age",
    ageManualHint: "Birth year and month provides privacy-safe approximate age. You can also edit age manually if needed.",
    bloodType: "Blood Type",
    allergies: "Allergies",
    medicalHistory: "Known Medical History",
    noAllergies: "No known allergies recorded.",
    noMedicalHistory: "No known medical history recorded.",
    phAllergies: "e.g. Penicillin, Peanuts, Aspirin",
    phMedicalHistory: "e.g. Asthma, G6PD Deficiency, Hypertension",
    relSon: "Son",
    relDaughter: "Daughter",
    relFather: "Father",
    relMother: "Mother",
    relSpouse: "Spouse",
    relGrandparent: "Grandparent",
    relOther: "Other",
    disclaimer: "Personal non-commercial use only. Not a medical device, not a health product, and not medical advice \u2014 only a private log for illness and care notes. No commercial use. Data stays on this device. \u00A9 2026 Mr H. Third-party open-source libraries (React, Tailwind) are MIT-licensed; see project notices on GitHub. The designer accepts no liability for decisions made using this app.",
    credits: "\xA9 2026 Mr H \u00B7 FamCare \u00B7 Personal non-commercial use \u00B7 Not a medical product",
    noMembersYet: "No Family Members Found",
    noMembersDesc: "Click 'Add Member' above to create your first family health profile.",
    versionControls: "Version & Updates",
    reportBug: "Report a bug",
    reportBugDesc: "Tell us if something is not working. A feedback form will open in your browser.",
    reportBugSoon: "Feedback form link coming soon. Please check back after the next update.",
    reportBugOpen: "Open feedback form",
    tutorialTitle: "Quick start guide",
    tutorialSkip: "Skip guide",
    tutorialNext: "Next",
    tutorialBack: "Back",
    tutorialDone: "Got it",
    tutorialProgress: "Step {n} of {total}",
    tutorialReplay: "Replay app guide",
    tutorialReplayBaby: "Replay baby care guide",
    tutorialReplayHint: "You can open these guides again any time.",
    tut1Title: "Welcome",
    tut1Body: "This short guide covers the home dashboard, members, illness cases, medicines (history and actual taken times), childcare, and Settings. Reopen from Settings \u2192 User manual.",
    tut2Title: "Family dashboard",
    tut2Body: "Home shows every family member. Cards highlight active illness, age-aware childcare summaries, and the next medicine still due. Tap a card to open care page.",
    tut3Title: "Member care page",
    tut3Body: "Member page: Today\u2019s Care (due medicines and age-based childcare summary), active cases, and Health Story timeline. Log illness or open profile here.",
    tut4Title: "Members",
    tut4Body: "Add people in Settings or from the family overview. Include date of birth so age stays accurate. Open a profile to edit details or remove a member (PIN may be required).",
    tut5Title: "Illness cases",
    tut5Body: "Cases lists illness records. Open a case for Care Journey: visits, vitals, symptoms, and dose outcomes with actual taken times.",
    tut6Title: "Add & edit records",
    tut6Body: "From a case you can add temperature or symptom logs, clinic visits, and medicines. Swipe or use edit/delete where available. Sensitive deletes may ask for your PIN.",
    tut7Title: "Medicines",
    tut7Body: "Medicines: Today for Take Now, set actual time, or Skip. History to review past doses by date and edit times. Undo if needed.",
    tut8Title: "Settings & backup",
    tut8Body: "Settings: install to home screen when available, members, text size, PIN, updates, JSON backup/restore. Data stays on device \u2014 export regularly.",
    tut9Title: "You\u2019re ready",
    tut9Body: "You are ready. Personal non-commercial record-keeping only \u2014 not a medical device. Reopen guides from Settings \u2192 User manual.",
    babyTutTitle: "Baby care guide",
    babyTut1Title: "Baby care",
    babyTut1Body: "Childcare ages about 0\u201319: modes 0\u20133 (feeds, nappies) and 4\u201319 (meals, excretion). Log water, sleep, growth offline.",
    babyTut2Title: "Pick a day",
    babyTut2Body: "Use date row or calendar. Summary adapts by age (milk vs water for 0\u20133; meals and excretion for older).",
    babyTut3Title: "Add records",
    babyTut3Body: "Use actions or quick templates for feed/meal, water, nappy/excretion, sleep, or growth. Tags and notes optional.",
    babyTut4Title: "Timeline",
    babyTut4Body: "Events on day timeline and All History. Tap to edit or delete. Growth table and weight trend when enough points exist.",
    babyTut5Title: "All set",
    babyTut5Body: "You can reopen this short guide from Settings \u2192 User manual whenever you need it.",
    installedVersion: "Installed Version",
    releaseDate: "Release Date",
    buildId: "Build ID",
    checkUpdates: "Check for Updates",
    checking: "Checking...",
    latestVersionNotice: "You are running the latest version! No update needed.",
    updateAvailableNotice: "An update is available ({ver}). Update now to get the newest fixes.",
    applyUpdate: "Refresh & Update Now",
    autoCheckLabel: "Auto-check for updates on launch"
  },
  zh: {
    appTitle: "FamCare",
    appSub: "\u75C5\u6B77\u8207\u9AD4\u6EAB\u75C7\u72C0\u8FFD\u8E64 PWA",
    dashboard: "\u4E3B\u9801\u5100\u8868\u677F",
    cases: "\u60A3\u75C5\u8A18\u9304",
    medicines: "\u7528\u85E5\u63D0\u9192",
    settings: "\u7CFB\u7D71\u8A2D\u5B9A",
    tempUnit: "\xB0C / \xB0F",
    langToggle: "EN",
    addMember: "\u65B0\u589E\u6210\u54E1",
    editMember: "\u7DE8\u8F2F",
    deleteMember: "\u522A\u9664\u6210\u54E1",
    memberProfile: "\u6210\u54E1\u5065\u5EB7\u6A94\u6848",
    viewProfile: "\u5065\u5EB7\u6A94\u6848",
    healthyState: "\u76EE\u524D\u6C92\u6709\u8A18\u9304\u4E2D\u7684\u60A3\u75C5\u60C5\u6CC1\uFF0C\u8EAB\u9AD4\u5065\u5EB7\u3002",
    activeIllnessCount: "\u6B63\u5728\u76E3\u6E2C {count} \u500B\u60A3\u75C5\u500B\u6848",
    logNewIllness: "\u7D00\u9304\u65B0\u75C5\u60C5",
    todaysCare: "\u4ECA\u65E5\u7167\u9867",
    healthStory: "\u5065\u5EB7\u6545\u4E8B",
    personStatusHealthy: "\u76EE\u524D\u5065\u5EB7",
    personStatusMonitoring: "\u7167\u9867\u4E2D",
    latestTempLabel: "\u6700\u65B0\u9AD4\u6EAB",
    noMedsToday: "\u4ECA\u65E5\u66AB\u7121\u670D\u85E5\u5B89\u6392",
    quickLogTemp: "\u8A18\u9304\u9AD4\u6EAB",
    viewTimeline: "\u67E5\u770B\u6642\u9593\u8EF8",
    careFor: "\u7167\u9867",
    nextDue: "\u4E0B\u6B21\u6642\u9593",
    allTakenToday: "\u4ECA\u65E5\u85E5\u7269\u5DF2\u5168\u90E8\u670D\u7528",
    startCare: "\u958B\u59CB\u5EFA\u7ACB\u7167\u9867\u7D00\u9304",
    warmHealthyMsg: "\u4ECA\u5929\u5927\u5BB6\u90FD\u5065\u5EB7\u3002\u597D\u597D\u4F11\u606F\u4E00\u4E0B\u3002",
    // Onboarding
    onboardWelcome: "\u6B61\u8FCE\u4F7F\u7528 FamCare",
    onboardSubtitle: "\u6EAB\u6696\u5B88\u8B77\u5BB6\u4EBA\u5065\u5EB7\u7684\u5730\u65B9",
    onboardNewUser: "\u6211\u662F\u65B0\u7528\u6236",
    onboardReturning: "\u6211\u6709\u8CC7\u6599 / \u56DE\u8A2A\u7528\u6236",
    onboardTrial: "\u4F7F\u7528\u7BC4\u4F8B\u8CC7\u6599\u8A66\u7528",
    onboardContinue: "\u7E7C\u7E8C\u4F7F\u7528\u73FE\u6709\u8CC7\u6599",
    onboardUpdates: "\u672C\u7248\u672C\u65B0\u529F\u80FD",
    onboardLimits: "\u91CD\u8981\u8AAA\u660E\u8207\u9650\u5236",
    onboardSetupTitle: "\u5FEB\u901F\u8A2D\u5B9A",
    onboardAddFirstMember: "\u65B0\u589E\u7B2C\u4E00\u4F4D\u5BB6\u5EAD\u6210\u54E1",
    onboardPinOptional: "\u8A2D\u5B9A\u5B89\u5168 PIN \u78BC\uFF08\u53EF\u9078\uFF09",
    onboardSkipPin: "\u7A0D\u5F8C\u518D\u8A2D",
    onboardDone: "\u958B\u59CB\u4F7F\u7528 FamCare",
    onboardRecover: "\u5F9E\u5099\u4EFD\u9084\u539F\u8CC7\u6599",
    onboardForgotPin: "\u5FD8\u8A18 PIN / \u89E3\u9664\u4FDD\u8B77",
    onboardStartFresh: "\u5B8C\u5168\u91CD\u65B0\u958B\u59CB",
    onboardClose: "\u95DC\u9589\u4E26\u7E7C\u7E8C",
    babyCare: "\u5152\u7AE5\u7167\u9867",
    babyCareSub: "\u98F2\u98DF\u3001\u6392\u6CC4\u8207\u6210\u9577\u7D00\u9304",
    babyCareOpen: "\u958B\u555F\u5152\u7AE5\u7167\u9867",
    babyTodaySummary: "\u4ECA\u65E5",
    babyFeeds: "\u98F2\u98DF / \u9935\u54FA",
    babyNappies: "\u6392\u6CC4 / \u63DB\u7247",
    babyAddFeed: "\u8A18\u9304\u98F2\u98DF",
    babyAddFeedBaby: "\u8A18\u9304\u9935\u54FA",
    babyAddNappy: "\u8A18\u9304\u6392\u6CC4",
    babyAddNappyBaby: "\u8A18\u9304\u63DB\u7247",
    babyFeed: "\u98F2\u98DF / \u9935\u54FA",
    babyNappy: "\u6392\u6CC4 / \u63DB\u7247",
    babyNoEvents: "\u9019\u4E00\u5929\u5C1A\u672A\u6709\u7167\u9867\u7D00\u9304\u3002",
    babyPickDate: "\u9078\u64C7\u65E5\u671F",
    babyPrevDay: "\u524D\u4E00\u5929",
    babyNextDay: "\u5F8C\u4E00\u5929",
    babyFeedKind: "\u651D\u53D6\u985E\u578B",
    babyBreast: "\u6BCD\u4E73",
    babyFormula: "\u914D\u65B9\u5976",
    babySolid: "\u56FA\u9AD4\u98DF\u7269",
    babyMixed: "\u6DF7\u5408\u9935\u54FA",
    babyOther: "\u5176\u4ED6",
    babyAmountMl: "\u5976\u91CF/\u6C34\u5206 (\u6BEB\u5347)",
    babyDurationMin: "\u6642\u9593 (\u5206\u9418)",
    babyFoodNote: "\u98DF\u7269 / \u5099\u8A3B",
    babySide: "\u908A",
    babySideL: "\u5DE6",
    babySideR: "\u53F3",
    babySideBoth: "\u96D9\u908A",
    babyWet: "\u5C0F\u4FBF",
    babyDirty: "\u5927\u4FBF",
    babyStoolNote: "\u6392\u6CC4\u60C5\u6CC1\u5099\u8A3B",
    babyEventTime: "\u6642\u9593",
    babySaveEvent: "\u5132\u5B58",
    babyDeleteEvent: "\u522A\u9664\u7D00\u9304",
    babyEditEvent: "\u7DE8\u8F2F\u7D00\u9304",
    babyDetail: "\u7D00\u9304\u8A73\u60C5",
    babyLegendFeed: "\u98F2\u98DF/\u9935\u54FA",
    babyLegendWet: "\u5C0F\u4FBF",
    babyLegendDirty: "\u5927\u4FBF",
    babyLegendBoth: "\u5927\u5C0F\u4FBF",
    babyBack: "\u8FD4\u56DE",
    babyPreviewLabel: "\u9810\u89BD",
    babyMonthView: "\u6708\u66C6",
    babyDayView: "\u65E5",
    babySummaryStrip: "\u4ECA\u65E5\u6982\u89BD",
    babyTotalMl: "\u7E3D\u5976\u91CF/\u98F2\u6C34\u91CF",
    babyLastFeed: "\u4E0A\u6B21\u7528\u9910/\u9935\u54FA",
    babyWetCount: "\u5C0F\u4FBF",
    babyDirtyCount: "\u5927\u4FBF",
    babyQuickTemplates: "\u5FEB\u901F\u65B0\u589E",
    babyTplFormula120: "\u914D\u65B9\u5976 120 ml",
    babyTplFormula150: "\u914D\u65B9\u5976 150 ml",
    babyTplBreast15: "\u6BCD\u4E73 15 \u5206\u9418",
    babyTplBreastBoth: "\u6BCD\u4E73\u96D9\u908A",
    babyTplSolid: "\u6B63\u9910",
    babyTplNappyWet: "\u5C0F\u4FBF\u7D00\u9304",
    babyTplNappyDirty: "\u5927\u4FBF\u7D00\u9304",
    babyTplNappyBoth: "\u5927\u5C0F\u4FBF\u7D00\u9304",
    babyNappyStatus: "\u6392\u6CC4 / \u6D88\u5316\u72C0\u614B",
    babyNappyStatusHint: "\u53EF\u591A\u9078\u6A19\u7C64\uFF0C\u4EA6\u53EF\u65B0\u589E\u81EA\u8A02\u3002",
    babyCustomTag: "\u81EA\u8A02\u6A19\u7C64",
    babyAddTag: "\u65B0\u589E",
    babyNoTagYet: "\u5C1A\u672A\u9078\u64C7\u60C5\u6CC1\u6A19\u7C64",
    babyDaysWithData: "\u6709\u7D00\u9304\u65E5\u6578",
    babyJumpToday: "\u4ECA\u5929",
    babySleep: "\u7761\u7720",
    babyAddSleep: "\u8A18\u9304\u7761\u7720",
    babyGrowth: "\u751F\u9577",
    babyAddGrowth: "\u8A18\u9304\u751F\u9577",
    babySleepStart: "\u5165\u7761\u6642\u9593",
    babySleepEnd: "\u9192\u4F86\u6642\u9593",
    babyWeightKg: "\u9AD4\u91CD (kg)",
    babyHeightCm: "\u8EAB\u9AD8 (cm)",
    babyHeadCm: "\u982D\u570D (cm)",
    babyLegendSleep: "\u7761\u7720",
    babyLegendGrowth: "\u751F\u9577",
    babyTplSleepNap: "\u5C0F\u7761\u7D04 1 \u5C0F\u6642",
    babySleepDuration: "\u6642\u9577",
    babyCalendarToday: "\u8DF3\u5230\u4ECA\u5929",
    babyOpenCalendar: "\u9078\u64C7\u65E5\u671F",
    caloriesLabel: "\u5361\u8DEF\u91CC (kcal)",
    childcareHistory: "\u5168\u90E8\u6B77\u7A0B",
    childcareDayView: "\u7576\u65E5\u6AA2\u8996",
    onboardLang: "\u8A9E\u8A00",
    medReminders: "\u4ECA\u65E5\u9700\u670D\u7528\u85E5\u7269\u63D0\u9192",
    nextMedicine: "\u4E0B\u4E00\u6B21\u670D\u85E5\u63D0\u9192",
    noUpcomingMed: "\u4ECA\u65E5\u66AB\u7121\u6392\u5B9A\u7684\u4E0B\u4E00\u6B21\u670D\u85E5\u6642\u9593\u3002",
    take: "\u670D\u85E5",
    took: "\u5DF2\u670D\u85E5",
    activeCasesTitle: "\u60A3\u75C5\u4E2D\u7684\u500B\u6848",
    noActiveCases: "\u76EE\u524D\u6C92\u6709\u6D3B\u8E8D\u7684\u60A3\u75C5\u8A18\u9304",
    symptomsLogged: "\u5DF2\u8A18\u9304\u75C7\u72C0",
    remarks: "\u5099\u8A3B\u8AAA\u660E",
    onset: "\u767C\u75C5\u65E5\u671F",
    recovered: "\u5EB7\u5FA9\u65E5\u671F",
    doctor: "\u4E3B\u6CBB\u91AB\u751F",
    diagnosis: "\u91AB\u751F\u8A3A\u65B7",
    doctorComments: "\u91AB\u56D1\u8207\u6CE8\u610F\u4E8B\u9805",
    medicalJourney: "\u75C5\u7A0B\u6B77\u7A0B",
    addVisit: "\u65B0\u589E\u8A3A\u75C7 / \u91AB\u56D1",
    visitConsultation: "\u8A3A\u75C7",
    visitFollowup: "\u8986\u8A3A",
    visitAdvice: "\u91AB\u56D1 / \u7D50\u679C",
    visitOutcome: "\u7D50\u679C",
    noVisitsYet: "\u5C1A\u672A\u8A18\u9304\u8A3A\u75C7",
    editVisit: "\u7DE8\u8F2F\u8A3A\u75C7",
    deleteVisit: "\u522A\u9664\u8A3A\u75C7",
    todayMedsStrip: "\u4ECA\u65E5\u85E5\u7269",
    exportIcs: "\u532F\u51FA\u670D\u85E5\u6642\u9593 (.ics)",
    printReport: "\u5217\u5370",
    attachVisitPhoto: "\u9644\u52A0\u76F8\u7247\uFF08\u53EF\u9078\uFF09",
    prescribedMeds: "\u8655\u65B9\u85E5\u7269\u6E05\u55AE",
    takeNow: "\u670D\u85E5\u6A19\u8A18",
    timelineTitle: "\u9AD4\u6EAB\u8207\u75C7\u72C0\u6642\u9593\u8EF8",
    logVitals: "\u8A18\u9304\u75C7\u72C0 / \u9AD4\u6EAB",
    generateReport: "\u5831\u544A",
    pinRequiredTitle: "\u9700\u8981\u8F38\u5165\u5B89\u5168 PIN \u78BC",
    enterPinDesc: "\u8ACB\u8F38\u5165\u60A8\u7684 6 \u4F4D\u6578 PIN \u78BC\u4EE5\u9032\u884C\u8CC7\u6599\u5C0E\u51FA/\u5C0E\u5165\u6216\u522A\u9664/\u4FEE\u6539\u64CD\u4F5C\u3002",
    invalidPin: "PIN \u78BC\u4E0D\u6B63\u78BA\uFF01",
    pinSetSuccess: "\u5B89\u5168 PIN \u78BC\u5DF2\u6210\u529F\u66F4\u65B0\uFF01",
    pinClearSuccess: "\u5DF2\u89E3\u9664 PIN \u78BC\u4FDD\u8B77\u3002",
    setPin: "\u8A2D\u5B9A 6 \u4F4D\u6578 PIN \u78BC",
    changePin: "\u4FEE\u6539 6 \u4F4D\u6578 PIN \u78BC",
    removePin: "\u6E05\u9664 PIN \u78BC",
    pinStatusProtected: "\u5DF2\u555F\u7528 PIN \u78BC\u9632\u8B77",
    pinStatusUnprotected: "\u672A\u8A2D\u5B9A PIN \u78BC (\u672A\u4FDD\u8B77)",
    backupRestore: "\u8CC7\u6599\u5099\u4EFD\u8207\u9084\u539F",
    exportData: "\u5C0E\u51FA\u5099\u4EFD (JSON)",
    importData: "\u5C0E\u5165\u5099\u4EFD (JSON)",
    resetDemo: "\u6E05\u7A7A\u6240\u6709\u8CC7\u6599 (\u91CD\u7F6E App)",
    setupWizard: "\u8A2D\u5B9A\u7CBE\u9748 / \u6B61\u8FCE\u5C0E\u89BD",
    setupWizardDesc: "\u91CD\u65B0\u958B\u555F\u6B61\u8FCE\u8207\u8A2D\u5B9A\u5C0E\u89BD",
    systemNotice: "\u7CFB\u7D71\u8A0A\u606F\u901A\u77E5",
    reminderQuestionTitle: "\u9019\u6B3E App \u662F\u5426\u63D0\u4F9B\u81EA\u52D5\u8B66\u5831\u63D0\u9192\uFF1F",
    reminderQuestionAnswer: "\u6CE8\u610F\uFF1A\u672C\u96E2\u7DDA App \u4E0D\u63D0\u4F9B\u80CC\u666F\u81EA\u52D5\u63A8\u64AD\u8B66\u5831\u63D0\u9192\u3002\u8ACB\u67E5\u95B1\u4E3B\u9801\u4E0A\u7684\u300C\u4E0B\u4E00\u6B21\u670D\u85E5\u63D0\u9192\u300D\u6A6B\u5E45\u8207\u7528\u85E5\u5206\u9801\u4EE5\u78BA\u8A8D\u670D\u85E5\u6642\u9593\u3002",
    doseTimesLabel: "\u670D\u85E5\u6642\u9593\u9EDE",
    medStartDate: "\u958B\u59CB\u65E5\u671F",
    medDuration: "\u6301\u7E8C\u5929\u6578",
    medDurationHint: "\u6301\u7E8C\u7528\u85E5\u8ACB\u7559\u7A7A",
    lastTaken: "\u4E0A\u6B21\u670D\u85E5\u6642\u9593",
    clinicalReport: "\u91AB\u751F",
    caregiverReport: "\u5B78\u6821",
    fullReport: "\u5176\u4ED6 / \u5B8C\u6574",
    copyReport: "\u8907\u88FD\u5831\u544A\u6587\u5B57",
    reportCopied: "\u5831\u544A\u6587\u5B57\u5DF2\u6210\u529F\u8907\u88FD\u5230\u526A\u8CBC\u7C3F\uFF01",
    close: "\u95DC\u9589",
    cancel: "\u53D6\u6D88",
    confirm: "\u78BA\u8A8D",
    save: "\u5132\u5B58",
    back: "\u8FD4\u56DE",
    editCase: "\u7DE8\u8F2F",
    editLog: "\u7DE8\u8F2F",
    editMed: "\u7DE8\u8F2F",
    deleteLog: "\u522A\u9664\u7D00\u9304",
    deleteMed: "\u522A\u9664\u8655\u65B9\u85E5",
    attachImages: "\u9644\u52A0\u91AB\u7642\u7167\u7247 / \u91AB\u751F\u55AE\u64DA",
    attachedPhotos: "\u5DF2\u9644\u52A0\u7167\u7247",
    selectImagePrompt: "\u9EDE\u64CA\u6216\u9078\u64C7\u4E0A\u50B3\u7167\u7247 (\u91AB\u751F\u7D19/\u85E5\u5305/\u6AA2\u67E5\u5831\u544A)",
    phCaseTitle: "\u4F8B\uFF1A\u5B63\u7BC0\u6027\u6D41\u611F\u3001\u9AD8\u71D2\u3001\u8178\u80C3\u708E",
    phDoctor: "\u4F8B\uFF1A\u9EC3\u91AB\u751F",
    phDiagnosis: "\u4F8B\uFF1A\u6025\u6027\u54BD\u5589\u708E",
    phDoctorComments: "\u91AB\u56D1\u53EE\u5680\u3001\u8907\u8A3A\u6642\u9593\u3001\u6CE8\u610F\u4E8B\u9805...",
    phRemarks: "\u5176\u4ED6\u6848\u4EF6\u5099\u8A3B\u8AAA\u660E...",
    phCustomSymptom: "\u65B0\u589E\u81EA\u8A02\u75C7\u72C0\u6A19\u7C64...",
    phLogNotes: "\u4F8B\uFF1A30\u5206\u9418\u524D\u5DF2\u670D\u9000\u71D2\u6C34",
    phMedName: "\u4F8B\uFF1A\u9000\u71D2\u6B62\u75DB\u6C34",
    phDosage: "\u4F8B\uFF1A5\u6BEB\u5347 \u6216 1\u7C92",
    phFrequency: "\u4F8B\uFF1A\u6BCF\u65E53\u6B21",
    phDoseTimes: "08:00, 14:00, 20:00",
    phMedNotes: "\u4F8B\uFF1A\u9AD4\u6EAB\u9AD8\u65BC38\xB0C\u6642\u98EF\u5F8C\u670D\u7528",
    phMemberName: "\u4F8B\uFF1A\u5C0F\u660E",
    autoDownloadBackup: "\u65B0\u589E\u7D00\u9304\u6642\u81EA\u52D5\u4E0B\u8F09 JSON \u5099\u4EFD\u6A94\u6848",
    sex: "\u6027\u5225",
    male: "\u7537",
    female: "\u5973",
    age: "\u5E74\u9F61",
    dateOfBirth: "\u51FA\u751F\u5E74\u6708",
    ageFromDob: "\u6982\u7B97\u5E74\u9F61",
    ageManualHint: "\u586B\u5BEB\u51FA\u751F\u5E74\u6708\u5373\u53EF\u4FDD\u8B77\u96B1\u79C1\u4E26\u6982\u7B97\u5E74\u9F61\uFF0C\u4EA6\u53EF\u96A8\u6642\u624B\u52D5\u6307\u5B9A\u5E74\u9F61\u3002",
    bloodType: "\u8840\u578B",
    allergies: "\u904E\u654F\u53F2",
    medicalHistory: "\u65E2\u5F80\u75C5\u53F2 / \u6162\u6027\u75C5\u7D00\u9304",
    noAllergies: "\u7121\u5DF2\u77E5\u904E\u654F\u53F2",
    noMedicalHistory: "\u7121\u5DF2\u77E5\u7279\u6B8A\u75C5\u53F2",
    phAllergies: "\u4F8B\uFF1A\u9752\u9EF4\u7D20(\u76E4\u5C3C\u897F\u6797)\u3001\u82B1\u751F\u3001\u963F\u65AF\u5339\u9748",
    phMedicalHistory: "\u4F8B\uFF1A\u54EE\u5598\u3001G6PD (\u8836\u8C46\u75C7)\u3001\u9AD8\u8840\u58D3",
    relSon: "\u5152\u5B50",
    relDaughter: "\u5973\u5152",
    relFather: "\u7236\u89AA",
    relMother: "\u6BCD\u89AA",
    relSpouse: "\u914D\u5076",
    relGrandparent: "\u7956\u7236\u6BCD",
    relOther: "\u5176\u4ED6",
    disclaimer: "\u50C5\u4F9B\u500B\u4EBA\u975E\u5546\u696D\u7528\u9014\u7684\u75C5\u60C5\uFF0F\u7167\u8B77\u7D00\u9304\u3002\u975E\u91AB\u7642\u5668\u6750\u3001\u975E\u5065\u5EB7\u7522\u54C1\u3001\u4E0D\u63D0\u4F9B\u91AB\u7642\u5EFA\u8B70\u3002\u7981\u6B62\u5546\u696D\u4F7F\u7528\u3002\u8CC7\u6599\u50C5\u5B58\u672C\u6A5F\u3002\u00A9\u0020\u0032\u0030\u0032\u0036\u0020\u004D\u0072\u0020\u0048\u3002\u7B2C\u4E09\u65B9\u958B\u6E90\u5143\u4EF6\uFF08\u0052\u0065\u0061\u0063\u0074\u3001\u0054\u0061\u0069\u006C\u0077\u0069\u006E\u0064\uFF09\u70BA\u0020\u004D\u0049\u0054\u0020\u6388\u6B0A\uFF0C\u8A73\u898B\u0020\u0047\u0069\u0074\u0048\u0075\u0062\u0020\u5C08\u6848\u8AAA\u660E\u3002\u8A2D\u8A08\u8005\u5C0D\u4F7F\u7528\u672C\u61C9\u7528\u6240\u4F5C\u6C7A\u5B9A\u4E0D\u627F\u64D4\u6CD5\u5F8B\u8CAC\u4EFB\u3002",
    credits: "\xA9 2026 Mr H \u00B7 FamCare \u00B7 \u500B\u4EBA\u975E\u5546\u696D\u7528\u9014 \u00B7 \u975E\u91AB\u7642\u7522\u54C1",
    noMembersYet: "\u5C1A\u7121\u6210\u54E1\u8CC7\u6599",
    noMembersDesc: "\u8ACB\u9EDE\u64CA\u4E0A\u65B9\u300C\u65B0\u589E\u6210\u54E1\u300D\u6309\u9215\u958B\u59CB\u5EFA\u7ACB\u5BB6\u5EAD\u6210\u54E1\u5065\u5EB7\u6A94\u6848\u3002",
    versionControls: "\u7248\u672C\u8CC7\u8A0A\u8207\u66F4\u65B0",
    reportBug: "\u56DE\u5831\u554F\u984C",
    reportBugDesc: "\u5982\u767C\u73FE\u932F\u8AA4\u6216\u7570\u5E38\uFF0C\u6B61\u8FCE\u900F\u904E\u8868\u55AE\u544A\u8A34\u6211\u5011\uFF08\u5C07\u5728\u700F\u89BD\u5668\u958B\u555F\uFF09\u3002",
    reportBugSoon: "\u610F\u898B\u56DE\u5831\u8868\u55AE\u9023\u7D50\u5373\u5C07\u63D0\u4F9B\uFF0C\u8ACB\u7559\u610F\u5F8C\u7E8C\u66F4\u65B0\u3002",
    reportBugOpen: "\u958B\u555F\u56DE\u5831\u8868\u55AE",
    tutorialTitle: "\u5FEB\u901F\u5165\u9580\u5C0E\u89BD",
    tutorialSkip: "\u7565\u904E\u5C0E\u89BD",
    tutorialNext: "\u4E0B\u4E00\u6B65",
    tutorialBack: "\u4E0A\u4E00\u6B65",
    tutorialDone: "\u5B8C\u6210",
    tutorialProgress: "\u7B2C {n} / {total} \u6B65",
    tutorialReplay: "\u91CD\u64AD\u61C9\u7528\u7A0B\u5F0F\u5C0E\u89BD",
    tutorialReplayBaby: "\u91CD\u64AD\u5B30\u5152\u7167\u9867\u5C0E\u89BD",
    tutorialReplayHint: "\u4E4B\u5F8C\u53EF\u5728\u8A2D\u5B9A \u2192 \u4F7F\u7528\u8AAA\u660E\u518D\u6B21\u958B\u555F\u3002",
    tut1Title: "\u6B61\u8FCE",
    tut1Body: "\u672C\u5C0E\u89BD\u4ECB\u7D39\u4E3B\u9801\u3001\u5BB6\u5EAD\u6210\u54E1\u3001\u75C5\u60C5\u500B\u6848\u8207\u85E5\u7269\u57FA\u672C\u64CD\u4F5C\u3002\u53EF\u7565\u904E\uFF0C\u4E4B\u5F8C\u5728\u300C\u8A2D\u5B9A \u2192 \u4F7F\u7528\u8AAA\u660E\u300D\u91CD\u65B0\u958B\u555F\u3002",
    tut2Title: "\u5BB6\u5EAD\u7E3D\u89BD",
    tut2Body: "\u4E3B\u9801\u986F\u793A\u6BCF\u4F4D\u6210\u54E1\u3002\u9EDE\u5361\u7247\u9032\u5165\u500B\u4EBA\u7167\u9867\u9801\u3002\u5361\u7247\u6703\u63D0\u793A\u6D3B\u8E8D\u75C5\u60C5\uFF0C\u4EE5\u53CA\u4ECA\u65E5\u5C1A\u672A\u670D\u7528\u7684\u4E0B\u4E00\u5291\u85E5\u7269\u3002",
    tut3Title: "\u500B\u4EBA\u7167\u9867\u9801",
    tut3Body: "\u5167\u6709\u300C\u4ECA\u65E5\u7167\u9867\u300D\uFF08\u5C1A\u9918\u85E5\u7269\uFF09\u3001\u6D3B\u8E8D\u500B\u6848\u8207\u8FD1\u671F\u52D5\u614B\u3002\u53EF\u65B0\u589E\u75C5\u60C5\u6216\u67E5\u770B\u500B\u4EBA\u6A94\u6848\u3002",
    tut4Title: "\u6210\u54E1\u7BA1\u7406",
    tut4Body: "\u5728\u8A2D\u5B9A\u6216\u5BB6\u5EAD\u7E3D\u89BD\u65B0\u589E\u6210\u54E1\u3002\u5EFA\u8B70\u586B\u5BEB\u51FA\u751F\u65E5\u671F\u4EE5\u81EA\u52D5\u8A08\u7B97\u5E74\u9F61\u3002\u53EF\u5728\u6A94\u6848\u4E2D\u7DE8\u8F2F\u6216\u522A\u9664\uFF08\u654F\u611F\u64CD\u4F5C\u53EF\u80FD\u9700 PIN\uFF09\u3002",
    tut5Title: "\u75C5\u60C5\u500B\u6848",
    tut5Body: "\u300C\u60A3\u75C5\u8A18\u9304\u300D\u5206\u9801\u5217\u51FA\u500B\u6848\uFF0C\u53EF\u4F9D\u6210\u54E1\u6216\u72C0\u614B\u7BE9\u9078\u3002\u958B\u555F\u500B\u6848\u53EF\u67E5\u770B\u8A3A\u75C7\u3001\u9AD4\u6EAB\uFF0F\u75C7\u72C0\u8207\u8655\u65B9\u85E5\u6642\u9593\u8EF8\u3002",
    tut6Title: "\u65B0\u589E\u8207\u7DE8\u8F2F\u7D00\u9304",
    tut6Body: "\u5728\u500B\u6848\u4E2D\u53EF\u52A0\u5165\u9AD4\u6EAB\u6216\u75C7\u72C0\u3001\u8A3A\u75C7\u8207\u85E5\u7269\u3002\u652F\u63F4\u7DE8\u8F2F\uFF0F\u522A\u9664\uFF1B\u522A\u9664\u7B49\u64CD\u4F5C\u53EF\u80FD\u9700\u8F38\u5165 PIN\u3002",
    tut7Title: "\u85E5\u7269",
    tut7Body: "\u300C\u7528\u85E5\u63D0\u9192\u300D\u986F\u793A\u8655\u65B9\u3002\u6BCF\u4E00\u5291\u6709\u7368\u7ACB\u6642\u9593\uFF1B\u53EF\u6A19\u8A18\u5DF2\u670D\u3001\u7565\u904E\u6216\u64A4\u92B7\u3002\u672A\u8655\u7406\u7684\u5291\u6B21\u6703\u986F\u793A\u5F85\u670D\u6216\u9072\u5230\u3002",
    tut8Title: "\u8A2D\u5B9A\u8207\u5099\u4EFD",
    tut8Body: "\u8A2D\u5B9A\u9801\u53EF\u7BA1\u7406\u6210\u54E1\u30016 \u4F4D PIN\u3001\u6AA2\u67E5\u66F4\u65B0\uFF0C\u4EE5\u53CA\u532F\u51FA\uFF0F\u532F\u5165 JSON \u5099\u4EFD\u3002\u8CC7\u6599\u53EA\u5B58\u5728\u672C\u6A5F\uFF0C\u8ACB\u5B9A\u671F\u5099\u4EFD\u3002",
    tut9Title: "\u53EF\u4EE5\u958B\u59CB\u4E86",
    tut9Body: "\u4EE5\u4E0A\u662F\u6838\u5FC3\u6D41\u7A0B\u3002\u4E4B\u5F8C\u53EF\u96A8\u6642\u5728\u300C\u8A2D\u5B9A \u2192 \u4F7F\u7528\u8AAA\u660E\u300D\u91CD\u770B\u672C\u5C0E\u89BD\u3002",
    babyTutTitle: "\u5B30\u5152\u7167\u9867\u5C0E\u89BD",
    babyTut1Title: "\u5B30\u5152\u7167\u9867",
    babyTut1Body: "\u672C\u9801\u4F9B\u7D04 6 \u6B72\u4EE5\u4E0B\u4F7F\u7528\uFF0C\u53EF\u8A18\u9304\u9935\u98DF\u3001\u63DB\u7247\u3001\u7761\u7720\u8207\u751F\u9577\u3002\u8CC7\u6599\u96E2\u7DDA\u4FDD\u5B58\u5728\u672C\u6A5F\u3002",
    babyTut2Title: "\u9078\u64C7\u65E5\u671F",
    babyTut2Body: "\u7528\u65E5\u671F\u5217\u6216\u6708\u66C6\u5207\u63DB\u65E5\u5B50\u3002\u4ECA\u65E5\u6982\u89BD\u986F\u793A\u9935\u98DF\u6B21\u6578\u3001\u7E3D\u5976\u91CF\u3001\u63DB\u7247\u8207\u4E0A\u6B21\u9935\u98DF\u6642\u9593\u3002",
    babyTut3Title: "\u65B0\u589E\u7D00\u9304",
    babyTut3Body: "\u7528\u56DB\u500B\u6309\u9215\u6216\u5FEB\u901F\u6A21\u677F\u8A18\u9304\u9935\u98DF\u3001\u63DB\u7247\u3001\u7761\u7720\u6216\u751F\u9577\u3002\u63DB\u7247\u53EF\u9078\u60C5\u6CC1\u6A19\u7C64\u8207\u5099\u8A3B\u3002",
    babyTut4Title: "\u6642\u9593\u8EF8",
    babyTut4Body: "\u7576\u65E5\u4E8B\u4EF6\u986F\u793A\u5728\u6642\u9593\u8EF8\u3002\u9EDE\u9078\u53EF\u67E5\u770B\u8A73\u60C5\u3001\u7DE8\u8F2F\u6216\u522A\u9664\u3002\u751F\u9577\u8CC7\u6599\u6703\u4EE5\u8868\u683C\u986F\u793A\uFF0C\u9AD4\u91CD\u9EDE\u8DB3\u5920\u6642\u6709\u7C21\u55AE\u8DA8\u52E2\u3002",
    babyTut5Title: "\u5B8C\u6210",
    babyTut5Body: "\u4E4B\u5F8C\u53EF\u5728\u300C\u8A2D\u5B9A \u2192 \u4F7F\u7528\u8AAA\u660E\u300D\u518D\u6B21\u958B\u555F\u6B64\u77ED\u5C0E\u89BD\u3002",
    installedVersion: "\u76EE\u524D\u5B89\u88DD\u7248\u672C",
    releaseDate: "\u767C\u4F48\u65E5\u671F",
    buildId: "\u7248\u672C\u7DE8\u865F",
    checkUpdates: "\u6AA2\u67E5\u66F4\u65B0",
    checking: "\u6AA2\u67E5\u4E2D...",
    latestVersionNotice: "\u76EE\u524D\u4F7F\u7528\u7684\u662F\u6700\u65B0\u7248\u672C\uFF01\u7121\u9700\u66F4\u65B0\u3002",
    updateAvailableNotice: "\u767C\u73FE\u65B0\u7248\u672C ({ver})\uFF01\u9EDE\u64CA\u7ACB\u5373\u66F4\u65B0\u3002",
    applyUpdate: "\u5E73\u6ED1\u91CD\u65B0\u8F09\u5165\u4E26\u66F4\u65B0",
    autoCheckLabel: "\u555F\u52D5\u6642\u81EA\u52D5\u6AA2\u67E5\u65B0\u7248\u672C"
  }
};
const PREDEFINED_SYMPTOMS_EN = ["Fever", "High Fever", "Cough", "Dry Cough", "Sore Throat", "Runny Nose", "Nasal Congestion", "Headache", "Chills", "Body Aches", "Fatigue / Lethargy", "Nausea", "Vomiting", "Diarrhea", "Stomach Pain", "Loss of Appetite", "Dizziness", "Rash"];
const PREDEFINED_SYMPTOMS_ZH = ["\u767C\u71D2", "\u9AD8\u71D2", "\u54B3\u55FD", "\u4E7E\u54B3", "\u5589\u56A8\u75DB", "\u6D41\u9F3B\u6C34", "\u9F3B\u585E", "\u982D\u75DB", "\u767C\u51B7/\u5BD2\u986B", "\u808C\u8089\u75E0\u75DB", "\u75B2\u5026/\u75B2\u4E4F", "\u5641\u5FC3", "\u5614\u5410", "\u8179\u7009/\u62C9\u809A\u5B50", "\u80C3\u75DB/\u8179\u75DB", "\u98DF\u617E\u4E0D\u632F", "\u982D\u6688", "\u76AE\u75B9/\u51FA\u75B9"];
const INITIAL_FAMILY = [
  { id: "f1", name: "Alex (Son)", relation: "Son", sex: "Male", age: 8, bloodType: "A+", allergies: "Penicillin", medicalHistory: "G6PD Deficiency", avatarBg: "bg-sakura-300", avatarEmoji: "\u{1F466}" },
  { id: "f2", name: "Emma (Daughter)", relation: "Daughter", sex: "Female", age: 5, bloodType: "O+", allergies: "Peanuts", medicalHistory: "Mild Asthma", avatarBg: "bg-pink-200", avatarEmoji: "\u{1F467}" },
  { id: "f3", name: "David (Father)", relation: "Self", sex: "Male", age: 38, bloodType: "B+", allergies: "None", medicalHistory: "Hypertension", avatarBg: "bg-emerald-400" }
];
const INITIAL_CASES = [
  {
    id: "c1",
    memberId: "f1",
    title: "Seasonal Flu & Fever",
    startDate: "2026-11-24",
    status: "Active",
    doctorName: "Dr. Sarah Smith",
    diagnosis: "Acute Upper Respiratory Infection",
    doctorComments: "Rest well, drink warm water. Return if fever > 39\xB0C persists.",
    visits: [{ id: "v1", date: "2026-11-24", type: "consultation", doctorName: "Dr Chan", diagnosis: "Upper respiratory infection", advice: "Rest well, drink warm water. Return if fever > 39\xB0C persists.", outcome: "Prescribed antipyretic" }],
    symptoms: ["Fever", "Cough", "Runny Nose"],
    remarks: "Fever started suddenly after school.",
    images: []
  }
];
const INITIAL_LOGS = [
  { id: "l1", caseId: "c1", timestamp: "2026-11-24T08:30", tempC: 38.5, symptoms: ["Fever", "Chills"], notes: "Feeling cold and lethargic" },
  { id: "l2", caseId: "c1", timestamp: "2026-11-24T14:00", tempC: 38.8, symptoms: ["High Fever", "Cough"], notes: "Gave Paracetamol" }
];
const INITIAL_MEDICINES = [
  {
    id: "m1",
    caseId: "c1",
    name: "Paracetamol Syrup",
    dosage: "5 ml",
    frequency: "Every 6 hours",
    doseTimes: ["08:00", "14:00", "20:00"],
    notes: "Take after meal when temp > 38\xB0C",
    intakes: [{ timestamp: "2026-11-24T14:15" }]
  }
];
const compressImage = (file, maxWidth = 640, maxHeight = 640, quality = 0.65) => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round(height * maxWidth / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round(width * maxHeight / height);
            height = maxHeight;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
};
const safeSetLocalStorage = (key, value) => {
  try {
    localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    return true;
  } catch (e) {
    console.warn(`LocalStorage write error on key: ${key}`, e);
    return false;
  }
};
function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dataHydrated, setDataHydrated] = useState(false);
  const [family, setFamily] = useState([]);
  const [cases, setCases] = useState([]);
  const [logs, setLogs] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [babyEvents, setBabyEvents] = useState([]);
  const [lastDataModified, setLastDataModified] = useState(null);
  const [showBabyCare, setShowBabyCare] = useState(false);
  const [babyCareMemberId, setBabyCareMemberId] = useState(null);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [dashboardFocus, setDashboardFocus] = useState(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [tempUnit, setTempUnit] = useState("C");
  const [lang, setLang] = useState("en");
  const [fontScale, setFontScale] = useState("standard");
  const [toastMessage, setToastMessage] = useState(null);
  const [deferredInstall, setDeferredInstall] = useState(null);
  const [installStatus, setInstallStatus] = useState("idle");
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  useEffect(() => {
    try {
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
      if (isStandalone) { setInstallStatus("installed"); return; }
    } catch (e) {}
    const onBip = (e) => { e.preventDefault(); setDeferredInstall(e); setInstallStatus("available"); };
    window.addEventListener("beforeinstallprompt", onBip);
    const onInstalled = () => { setDeferredInstall(null); setInstallStatus("installed"); };
    window.addEventListener("appinstalled", onInstalled);
    try {
      const ua = navigator.userAgent || "";
      if (/iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) {
        setInstallStatus((s) => s === "idle" ? "ios" : s);
      }
    } catch (e) {}
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const [previewImage, setPreviewImage] = useState(null);
  const [securityPin, setSecurityPin] = useState("");
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(false);
  const [updateStatus, setUpdateStatus] = useState("idle");
  const [availableVersion, setAvailableVersion] = useState(null);
  const [autoCheckUpdates, setAutoCheckUpdates] = useState(true);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await migrateLocalStorageToIDB();
        const [
          fam,
          cas,
          lg,
          med,
          babyEv,
          pin,
          memId,
          unit,
          language,
          autobackup,
          autocheck,
          fontScaleStored,
          ver,
          lastMod
        ] = await Promise.all([
          idbGet("fam_health_family"),
          idbGet("fam_health_cases"),
          idbGet("fam_health_logs"),
          idbGet("fam_health_meds"),
          idbGet("fam_health_baby_events"),
          idbGet("fam_health_pin"),
          idbGet("fam_health_selected_mem"),
          idbGet("fam_health_temp_unit"),
          idbGet("fam_health_lang"),
          idbGet("fam_health_autobackup"),
          idbGet("fam_health_autocheck"),
          idbGet("fam_health_font_scale"),
          idbGet("fam_health_version"),
          idbGet("fam_health_last_modified")
        ]);
        if (cancelled) return;
        if (Array.isArray(fam)) setFamily(fam);
        if (Array.isArray(cas)) setCases(cas);
        if (Array.isArray(lg)) setLogs(lg);
        if (Array.isArray(med)) setMedicines(med.map((m) => ensureMedOutcomes(m)));
        if (Array.isArray(babyEv)) setBabyEvents(babyEv);
        if (typeof lastMod === "string" && lastMod) setLastDataModified(lastMod);
        if (typeof pin === "string") setSecurityPin(pin);
        if (unit === "C" || unit === "F") setTempUnit(unit);
        if (language === "en" || language === "zh") setLang(language);
        if (fontScaleStored === "big" || fontScaleStored === "large" || fontScaleStored === "standard") {
          setFontScale(fontScaleStored);
          try {
            document.documentElement.setAttribute("data-font", fontScaleStored);
          } catch (_) {
          }
        }
        if (autobackup === true || autobackup === "true") setAutoBackupEnabled(true);
        if (autocheck === false || autocheck === "false") setAutoCheckUpdates(false);
        const list = Array.isArray(fam) ? fam : [];
        if (memId && list.some((f) => f.id === memId)) setSelectedMemberId(memId);
        else if (list.length) setSelectedMemberId(list[0].id);
        await idbSet("fam_health_version", APP_VERSION);
        await idbSet("fam_health_last_migrated", (/* @__PURE__ */ new Date()).toISOString());
      } catch (e) {
        console.warn("IDB boot error", e);
      } finally {
        if (!cancelled) {
          setDbReady(true);
          setDataHydrated(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [isAddCaseOpen, setIsAddCaseOpen] = useState(false);
  const [editingCase, setEditingCase] = useState(null);
  const [isAddLogOpen, setIsAddLogOpen] = useState(false);
  const [editingLog, setEditingLog] = useState(null);
  const [isAddMedOpen, setIsAddMedOpen] = useState(false);
  const [addMedCaseId, setAddMedCaseId] = useState(null);
  const [editingMed, setEditingMed] = useState(null);
  const didAutoCheckRef = useRef(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [viewingProfileMember, setViewingProfileMember] = useState(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isAddVisitOpen, setIsAddVisitOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [isPinSetupOpen, setIsPinSetupOpen] = useState(false);
  const [sessionUnlocked, setSessionUnlocked] = useState(false);
  const [showForgotConfirm, setShowForgotConfirm] = useState(false);
  const [pinPromptConfig, setPinPromptConfig] = useState(null);
  const [dialogConfig, setDialogConfig] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardStep, setOnboardStep] = useState("welcome");
  const [showAppTutorial, setShowAppTutorial] = useState(false);
  const [showBabyTutorial, setShowBabyTutorial] = useState(false);
  const [showDashboardTip, setShowDashboardTip] = useState(() => {
    try {
      return localStorage.getItem("famcare_dashboard_tip") !== "dismissed";
    } catch (e) {
      return true;
    }
  });
  const dismissDashboardTip = () => {
    setShowDashboardTip(false);
    try {
      localStorage.setItem("famcare_dashboard_tip", "dismissed");
    } catch (e) {
    }
  };
  const [showChildcareTip, setShowChildcareTip] = useState(() => {
    try {
      return localStorage.getItem("famcare_childcare_tip") !== "dismissed";
    } catch (e) {
      return true;
    }
  });
  const dismissChildcareTip = () => {
    setShowChildcareTip(false);
    try {
      localStorage.setItem("famcare_childcare_tip", "dismissed");
    } catch (e) {
    }
  };
  useEffect(() => {
    if (!dbReady) return;
    (async () => {
      const onboarded = await idbGet("fam_health_onboarded");
      const lastVer = await idbGet("fam_health_last_onboard_ver");
      if (!onboarded || lastVer !== APP_VERSION) {
        setShowOnboarding(true);
      }
    })();
  }, [dbReady]);
  const completeAppTutorial = async () => {
    setShowAppTutorial(false);
    try {
      await idbSet("fam_health_tutorial_done", true);
    } catch (_) {
    }
  };
  const completeBabyTutorial = async () => {
    setShowBabyTutorial(false);
    try {
      await idbSet("fam_health_baby_tutorial_done", true);
    } catch (_) {
    }
  };
  const openAppTutorial = () => setShowAppTutorial(true);
  const openBabyTutorial = () => setShowBabyTutorial(true);
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  useEffect(() => {
    if (!family || family.length === 0) {
      if (selectedMemberId !== "") setSelectedMemberId("");
    } else {
      const exists = family.some((f) => f.id === selectedMemberId);
      if (!exists) {
        setSelectedMemberId(family[0].id);
      }
    }
  }, [family, selectedMemberId]);
  useEffect(() => {
    if (!dbReady || !dataHydrated) return;
    idbSet("fam_health_family", family);
    idbSet("fam_health_cases", cases);
    idbSet("fam_health_logs", logs);
    idbSet("fam_health_meds", medicines);
    idbSet("fam_health_baby_events", babyEvents);
    idbSet("fam_health_pin", securityPin);
    idbSet("fam_health_selected_mem", selectedMemberId);
    idbSet("fam_health_temp_unit", tempUnit);
    idbSet("fam_health_lang", lang);
    idbSet("fam_health_font_scale", fontScale);
  }, [dbReady, dataHydrated, family, cases, logs, medicines, babyEvents, securityPin, selectedMemberId, tempUnit, lang, fontScale]);
  // Track last modification time of core user health data (skip the initial hydrate pass)
  const lastModSkipRef = useRef(true);
  useEffect(() => {
    if (!dbReady || !dataHydrated) return;
    if (lastModSkipRef.current) {
      lastModSkipRef.current = false;
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    setLastDataModified(nowIso);
    idbSet("fam_health_last_modified", nowIso);
  }, [dbReady, dataHydrated, family, cases, logs, medicines, babyEvents]);
  useEffect(() => {
    if (!dbReady || !dataHydrated) return;
    idbSet("fam_health_autobackup", autoBackupEnabled);
  }, [dbReady, dataHydrated, autoBackupEnabled]);
  useEffect(() => {
    if (!dbReady || !dataHydrated) return;
    idbSet("fam_health_autocheck", autoCheckUpdates);
  }, [dbReady, dataHydrated, autoCheckUpdates]);
  useEffect(() => {
    const v = fontScale === "big" || fontScale === "large" ? fontScale : "standard";
    try {
      document.documentElement.setAttribute("data-font", v);
    } catch (_) {
    }
  }, [fontScale]);
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };
  const checkForUpdates = async (isSilent = false) => {
    setUpdateStatus("checking");
    setAvailableVersion(null);
    const finishLatest = () => {
      setUpdateStatus("latest");
      if (!isSilent) {
        showToast(lang === "zh" ? "\u76EE\u524D\u5DF2\u662F\u6700\u65B0\u7248\u672C (" + APP_VERSION + ")" : "You are on the latest version (" + APP_VERSION + ")");
      }
    };
    const pokeServiceWorker = async () => {
      try {
        if (!("serviceWorker" in navigator)) return;
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
      } catch (_) {
      }
    };
    try {
      await pokeServiceWorker();
      let networkOk = false;
      try {
        const base = new URL("./app.js", window.location.href);
        base.searchParams.set("_", String(Date.now()));
        base.searchParams.set("v", APP_VERSION);
        const res = await fetch(base.toString(), {
          method: "GET",
          cache: "reload",
          headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" }
        });
        networkOk = res.ok;
        if (res.ok) {
          const text = await res.text();
          const verMatch = text.match(/const APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
          const bldMatch = text.match(/const APP_BUILD_ID\s*=\s*['"]([^'"]+)['"]/);
          const remoteVer = verMatch ? verMatch[1] : null;
          const remoteBld = bldMatch ? bldMatch[1] : null;
          if (remoteVer && remoteVer !== APP_VERSION || remoteBld && remoteBld !== APP_BUILD_ID) {
            const label = remoteVer || remoteBld || "New";
            setAvailableVersion(label);
            setUpdateStatus("available");
            if (!isSilent) {
              showToast(lang === "zh" ? "\u767C\u73FE\u65B0\u7248\u672C " + label : "Update available: " + label);
            }
            return;
          }
        }
      } catch (netErr) {
        networkOk = false;
      }
      setTimeout(finishLatest, 400);
    } catch (e) {
      console.warn("Update check error", e);
      setTimeout(finishLatest, 400);
    }
  };
  useEffect(() => {
    if (!dbReady || didAutoCheckRef.current) return;
    didAutoCheckRef.current = true;
    if (autoCheckUpdates) {
      const timer = setTimeout(() => checkForUpdates(true), 1e3);
      return () => clearTimeout(timer);
    }
  }, [dbReady, autoCheckUpdates]);
  const handleApplyUpdate = () => {
    showToast(lang === "zh" ? "正在清除快取並重新載入…" : "Clearing cache and reloading…");
    (async () => {
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            try {
              if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
              if (reg.active) reg.active.postMessage({ type: "CLEAR_ALL_CACHES" });
            } catch (_) {}
            try { await reg.unregister(); } catch (_) {}
          }
        }
      } catch (_) {}
      try {
        if ("caches" in window) {
          const names = await caches.keys();
          await Promise.all(names.map((name) => caches.delete(name)));
        }
      } catch (_) {}
      setTimeout(() => {
        try {
          const url = new URL(window.location.href);
          url.searchParams.set("_v", String(Date.now()));
          url.hash = "";
          window.location.replace(url.toString());
        } catch (e) {
          window.location.reload();
        }
      }, 400);
    })();
  };
  const triggerAutoFileBackup = (updatedCases, updatedLogs, updatedMeds) => {
    if (autoBackupEnabled) {
      try {
        const backupData = {
          app: "FamCare Tracker",
          version: APP_VERSION,
          family,
          cases: updatedCases || cases,
          logs: updatedLogs || logs,
          medicines: updatedMeds || medicines,
          babyEvents,
          exportDate: (/* @__PURE__ */ new Date()).toISOString()
        };
        const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `famcare_autobackup_${getLocalDateString()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (e) {
        console.error("Auto backup failed:", e);
      }
    }
  };
  const isMobileOrTablet = () => {
    try {
      const ua = navigator.userAgent || "";
      const touch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
      const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
      const narrow = window.matchMedia && window.matchMedia("(max-width: 1024px)").matches;
      if (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)) return true;
      if (touch && (coarse || narrow)) return true;
      return false;
    } catch (e) {
      return true;
    }
  };

  const handleInstallApp = async () => {
    if (installStatus === "installed") {
      showToast(lang === "zh" ? "已安裝在主畫面" : "Already on your home screen");
      return;
    }
    // Mobile / tablet: always show step-by-step guide
    if (isMobileOrTablet()) {
      setShowInstallGuide(true);
      return;
    }
    // Desktop: try native install prompt when available
    if (deferredInstall) {
      try {
        deferredInstall.prompt();
        const choice = await deferredInstall.userChoice;
        if (choice && choice.outcome === "accepted") {
          setInstallStatus("installed");
          showToast(lang === "zh" ? "已開始安裝" : "Install started");
        }
      } catch (e) {}
      setDeferredInstall(null);
      return;
    }
    setShowInstallGuide(true);
  };

  const handleDoseAction = (medId, doseKey, action, opts) => {
    if (!medId || !doseKey) return;
    const updatedMeds = medicines.map((m) => {
      if (m.id !== medId) return m;
      return applyDoseAction(m, doseKey, action, opts);
    });
    const msgs = {
      taken: lang === "zh" ? "\u5DF2\u8A18\u9304\u6B64\u5291\u670D\u85E5 (\u5DF2\u81EA\u52D5\u5132\u5B58)" : "Dose marked as taken (Auto-saved)",
      skipped: lang === "zh" ? "\u5DF2\u7565\u904E\u6B64\u5291 (\u5DF2\u8A18\u9304\u65BC\u6642\u9593\u8EF8)" : "Dose skipped (logged to timeline)",
      undo: lang === "zh" ? "\u5DF2\u53D6\u6D88\u6B64\u5291\u6A19\u8A18 (\u6642\u9593\u8EF8\u5DF2\u66F4\u65B0)" : "Dose mark undone (timeline updated)",
      setTime: lang === "zh" ? "\u5DF2\u66F4\u65B0\u5BE6\u969B\u670D\u7528\u6642\u9593" : "Actual taken time updated"
    };
    showToast(msgs[action] || msgs.taken);
    setMedicines(updatedMeds);
    triggerAutoFileBackup(null, null, updatedMeds);
  };
  const handleToggleIntake = (medId) => {
    const todayStr = getLocalDateString();
    const med = medicines.find((m) => m.id === medId);
    if (!med) return;
    const slots = getTodayDoseSlots(med, todayStr);
    const pending = slots.find((s) => s.status === "pending");
    if (pending) {
      handleDoseAction(medId, pending.doseKey, "taken");
      return;
    }
    const taken = [...slots].reverse().find((s) => s.status === "taken");
    if (taken) handleDoseAction(medId, taken.doseKey, "undo");
  };
  const handleSkipMed = (medId) => {
    const todayStr = getLocalDateString();
    const med = medicines.find((m) => m.id === medId);
    if (!med) return;
    const slots = getTodayDoseSlots(med, todayStr);
    const pending = slots.find((s) => s.status === "pending");
    if (pending) {
      handleDoseAction(medId, pending.doseKey, "skipped");
      return;
    }
    const skipped = [...slots].reverse().find((s) => s.status === "skipped");
    if (skipped) handleDoseAction(medId, skipped.doseKey, "undo");
  };
  const openBabyCare = (memberId) => {
    setBabyCareMemberId(memberId);
    setShowBabyCare(true);
    setSelectedCaseId(null);
  };
  const handleSaveBabyEvent = (ev) => {
    if (!ev || !ev.memberId) return;
    const withId = {
      ...ev,
      id: ev.id || "baby_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      at: ev.at || (/* @__PURE__ */ new Date()).toISOString()
    };
    setBabyEvents((prev) => {
      const exists = prev.some((x) => x.id === withId.id);
      const next = exists ? prev.map((x) => x.id === withId.id ? withId : x) : [withId, ...prev];
      return next;
    });
    showToast(lang === "zh" ? "\u5B30\u5152\u7167\u9867\u7D00\u9304\u5DF2\u5132\u5B58" : "Baby care event saved");
  };
  const handleDeleteBabyEvent = (id) => {
    setBabyEvents((prev) => prev.filter((x) => x.id !== id));
    showToast(lang === "zh" ? "\u5DF2\u522A\u9664\u7D00\u9304" : "Event deleted");
  };
  const executeWithPinProtection = (onSuccessAction) => {
    if (!securityPin) onSuccessAction();
    else setPinPromptConfig({ onSuccess: onSuccessAction });
  };
  const formatTemp = (tempC) => {
    if (!hasValidTemp(tempC)) return "--";
    const n = Number(tempC);
    if (tempUnit === "F") return `${(n * 9 / 5 + 32).toFixed(1)}\xB0F`;
    return `${n.toFixed(1)}\xB0C`;
  };
  const currentMember = useMemo(() => {
    if (!family || family.length === 0) return null;
    return family.find((f) => f.id === selectedMemberId) || family[0] || null;
  }, [family, selectedMemberId]);
  const memberCases = useMemo(() => {
    if (!currentMember) return [];
    return cases.filter((c) => c.memberId === currentMember.id);
  }, [cases, currentMember]);
  const activeCases = useMemo(() => memberCases.filter((c) => c.status === "Active"), [memberCases]);
  const currentCase = useMemo(() => cases.find((c) => c.id === selectedCaseId) || null, [cases, selectedCaseId]);
  const memberMeds = useMemo(() => {
    if (!currentMember) return [];
    const memberCaseIds = memberCases.map((c) => c.id);
    return medicines.filter((m) => memberCaseIds.includes(m.caseId));
  }, [medicines, memberCases]);
  const generateReportText = (cId, templateType = "clinical", options = { includeTemp: true, includeMeds: true, includeNotes: true }) => {
    const c = cases.find((item) => item.id === cId);
    if (!c) return "";
    const mem = family.find((f) => f.id === c.memberId);
    const cLogs = logs.filter((l) => l.caseId === cId).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const cMeds = medicines.filter((m) => m.caseId === cId);
    const isZh = lang === "zh";
    const patient = mem ? mem.name : isZh ? "\uFF08\u672A\u547D\u540D\uFF09" : "(Unknown)";
    const relation = mem ? mem.relation : "";
    const ageStr = mem && getMemberAge(mem) != null ? isZh ? `${getMemberAge(mem)}\u6B72` : `${getMemberAge(mem)} yrs` : "";
    const symptoms = c.symptoms && c.symptoms.length ? c.symptoms.join(isZh ? "\u3001" : ", ") : isZh ? "\u7121" : "None";
    const latestTempLog = [...cLogs].reverse().find((l) => hasValidTemp(l.tempC)) || null;
    const today = (/* @__PURE__ */ new Date()).toLocaleDateString();
    if (templateType === "caregiver") {
      if (isZh) {
        return `\u3010\u8ACB\u5047 / \u5065\u5EB7\u901A\u77E5 \u2014 \u81F4\u5B78\u6821\u3011
\u65E5\u671F\uFF1A${today}

\u656C\u555F\u8005\uFF1A

\u672C\u4EBA\u4E4B${relation || "\u5B50\u5973"} ${patient}${ageStr ? "\uFF08" + ageStr + "\uFF09" : ""} \u81EA ${c.startDate} \u8D77\u51FA\u73FE\u4E0D\u9069\uFF08${c.title}\uFF09\u3002
\u4E3B\u8981\u75C7\u72C0\uFF1A${symptoms}
\u76EE\u524D\u72C0\u6CC1\uFF1A${c.status === "Active" ? "\u4ECD\u5728\u4F11\u990A / \u89C0\u5BDF\u4E2D" : "\u5DF2\u9010\u6F38\u5EB7\u5FA9"}
${latestTempLog ? `\u6700\u8FD1\u9AD4\u6EAB\uFF1A${formatTemp(latestTempLog.tempC)}\uFF08${new Date(latestTempLog.timestamp).toLocaleString()}\uFF09` : ""}

\u70BA\u514D\u4EA4\u53C9\u611F\u67D3\u53CA\u8B93\u5B69\u5B50\u5145\u5206\u4F11\u606F\uFF0C\u61C7\u8ACB\u6279\u51C6\u8ACB\u5047 / \u76F8\u95DC\u5B89\u6392\u3002
\u5982\u6709\u9700\u8981\u53EF\u8207\u5BB6\u9577\u806F\u7D61\u3002

\u6B64\u81F4
\u5B78\u6821\u8001\u5E2B / \u6821\u8B77
\u5BB6\u9577\u8B39\u555F
\uFF08\u7531 FamCare \u7522\u751F\uFF0C\u50C5\u4F9B\u53C3\u8003\uFF09
`;
      }
      return `[School Health / Absence Note]
Date: ${today}

Dear Teacher / School Nurse,

My ${relation || "child"}, ${patient}${ageStr ? ` (${ageStr})` : ""}, has been unwell since ${c.startDate} (${c.title}).
Main symptoms: ${symptoms}
Current status: ${c.status === "Active" ? "Still resting / under observation" : "Recovering"}
${latestTempLog ? `Latest temperature: ${formatTemp(latestTempLog.tempC)} (${new Date(latestTempLog.timestamp).toLocaleString()})` : ""}

Please excuse absence / allow rest as needed to support recovery and reduce spread of illness.

Thank you.
Parent / Guardian
(Generated by FamCare \u2014 for personal use only)
`;
    }
    if (templateType === "clinical") {
      let t2 = isZh ? `\u3010\u81F4\u91AB\u751F \u2014 \u75C5\u6CC1\u6458\u8981\u3011
\u65E5\u671F\uFF1A${today}

\u60A3\u8005\uFF1A${patient}\uFF08${relation}${ageStr ? "\uFF0C" + ageStr : ""}\uFF09
` : `[For Doctor \u2014 Clinical Summary]
Date: ${today}

Patient: ${patient} (${relation}${ageStr ? ", " + ageStr : ""})
`;
      if (mem && mem.allergies) t2 += isZh ? `\u904E\u654F\u53F2\uFF1A${mem.allergies}
` : `Allergies: ${mem.allergies}
`;
      if (mem && mem.medicalHistory) t2 += isZh ? `\u65E2\u5F80\u75C5\u53F2\uFF1A${mem.medicalHistory}
` : `Medical history: ${mem.medicalHistory}
`;
      if (mem && mem.bloodType && mem.bloodType !== "N/A") t2 += isZh ? `\u8840\u578B\uFF1A${mem.bloodType}
` : `Blood type: ${mem.bloodType}
`;
      t2 += isZh ? `
\u4E3B\u8A34 / \u500B\u6848\uFF1A${c.title}
\u767C\u75C5\u65E5\u671F\uFF1A${c.startDate}
\u72C0\u614B\uFF1A${c.status}
\u75C7\u72C0\uFF1A${symptoms}
` : `
Chief complaint / case: ${c.title}
Onset: ${c.startDate}
Status: ${c.status}
Symptoms: ${symptoms}
`;
      if (c.diagnosis) t2 += isZh ? `\u65E2\u6709\u8A3A\u65B7\uFF1A${c.diagnosis}
` : `Existing diagnosis: ${c.diagnosis}
`;
      if (c.doctorName) t2 += isZh ? `\u66FE\u8A3A\u91AB\u751F\uFF1A${c.doctorName}
` : `Previous clinician: ${c.doctorName}
`;
      if (options.includeNotes && c.doctorComments) t2 += isZh ? `
\u91AB\u56D1 / \u5099\u8A3B\uFF1A
${c.doctorComments}
` : `
Advice / notes:
${c.doctorComments}
`;
      if (options.includeMeds) {
        t2 += isZh ? `
\u76EE\u524D\u7528\u85E5\uFF1A
` : `
Current medicines:
`;
        if (!cMeds.length) t2 += isZh ? "\uFF08\u7121\uFF09\n" : "(None)\n";
        cMeds.forEach((m) => {
          t2 += `\u2022 ${m.name} \u2014 ${m.dosage} (${m.frequency})`;
          if (m.doseTimes && m.doseTimes.length) t2 += ` @ ${m.doseTimes.join(", ")}`;
          t2 += "\n";
        });
      }
      if (options.includeTemp) {
        t2 += isZh ? `
\u9AD4\u6EAB / \u75C7\u72C0\u6642\u9593\u8EF8\uFF1A
` : `
Temperature / symptoms timeline:
`;
        if (!cLogs.length) t2 += isZh ? "\uFF08\u7121\uFF09\n" : "(None)\n";
        cLogs.forEach((l) => {
          const sy = l.symptoms && l.symptoms.length ? l.symptoms.join(isZh ? "\u3001" : ", ") : "";
          const parts = [];
          if (hasValidTemp(l.tempC)) parts.push(formatTemp(l.tempC));
          if (sy) parts.push(sy);
          if (l.notes) parts.push(l.notes);
          t2 += `\u2022 ${new Date(l.timestamp).toLocaleString()} \u2014 ${parts.length ? parts.join(" | ") : isZh ? "\u89C0\u5BDF\u7D00\u9304" : "Check-in"}
`;
        });
      }
      t2 += isZh ? `
\uFF08FamCare \u7522\u751F\uFF0C\u50C5\u4F9B\u81E8\u5E8A\u53C3\u8003\uFF0C\u975E\u6B63\u5F0F\u75C5\u6B77\uFF09
` : `
(Generated by FamCare \u2014 for clinical reference only, not an official medical record)
`;
      return t2;
    }
    let text = isZh ? `\u3010FamCare \u5B8C\u6574\u7D00\u9304\u3011
\u7522\u751F\u65E5\u671F\uFF1A${today}
\u7BC4\u672C\uFF1A\u5176\u4ED6 / \u5B8C\u6574

` : `[FamCare Full Record]
Generated: ${today}
Template: Other / Full

`;
    text += isZh ? `\u60A3\u8005\uFF1A${patient}
\u95DC\u4FC2\uFF1A${relation}
${ageStr ? "\u5E74\u9F61\uFF1A" + ageStr + "\n" : ""}` : `Patient: ${patient}
Relation: ${relation}
${ageStr ? "Age: " + ageStr + "\n" : ""}`;
    if (mem && mem.sex) text += isZh ? `\u6027\u5225\uFF1A${mem.sex === "Female" ? "\u5973" : "\u7537"}
` : `Sex: ${mem.sex}
`;
    if (mem && mem.bloodType) text += isZh ? `\u8840\u578B\uFF1A${mem.bloodType}
` : `Blood type: ${mem.bloodType}
`;
    if (mem && mem.allergies) text += isZh ? `\u904E\u654F\uFF1A${mem.allergies}
` : `Allergies: ${mem.allergies}
`;
    if (mem && mem.medicalHistory) text += isZh ? `\u75C5\u53F2\uFF1A${mem.medicalHistory}
` : `History: ${mem.medicalHistory}
`;
    text += isZh ? `
\u2014\u2014 \u500B\u6848 \u2014\u2014
\u540D\u7A31\uFF1A${c.title}
\u767C\u75C5\uFF1A${c.startDate}
\u72C0\u614B\uFF1A${c.status}
\u75C7\u72C0\uFF1A${symptoms}
` : `
\u2014\u2014 Case \u2014\u2014
Title: ${c.title}
Onset: ${c.startDate}
Status: ${c.status}
Symptoms: ${symptoms}
`;
    if (c.diagnosis) text += isZh ? `\u8A3A\u65B7\uFF1A${c.diagnosis}
` : `Diagnosis: ${c.diagnosis}
`;
    if (c.doctorName) text += isZh ? `\u91AB\u751F\uFF1A${c.doctorName}
` : `Doctor: ${c.doctorName}
`;
    if (c.remarks) text += isZh ? `\u5099\u8A3B\uFF1A${c.remarks}
` : `Remarks: ${c.remarks}
`;
    if (options.includeNotes && c.doctorComments) text += isZh ? `
\u91AB\u56D1\uFF1A
${c.doctorComments}
` : `
Doctor advice:
${c.doctorComments}
`;
    if (options.includeMeds) {
      text += isZh ? `
\u2014\u2014 \u85E5\u7269 \u2014\u2014
` : `
\u2014\u2014 Medicines \u2014\u2014
`;
      if (!cMeds.length) text += isZh ? "\uFF08\u7121\uFF09\n" : "(None)\n";
      cMeds.forEach((m) => {
        text += `\u2022 ${m.name} | ${m.dosage} | ${m.frequency}`;
        if (m.doseTimes && m.doseTimes.length) text += ` | ${m.doseTimes.join(", ")}`;
        if (m.notes) text += ` | ${m.notes}`;
        text += "\n";
      });
    }
    if (options.includeTemp) {
      text += isZh ? `
\u2014\u2014 \u9AD4\u6EAB\u6642\u9593\u8EF8 \u2014\u2014
` : `
\u2014\u2014 Vitals timeline \u2014\u2014
`;
      if (!cLogs.length) text += isZh ? "\uFF08\u7121\uFF09\n" : "(None)\n";
      cLogs.forEach((l) => {
        const sy = l.symptoms && l.symptoms.length ? l.symptoms.join(isZh ? "\u3001" : ", ") : "";
        const parts = [];
        if (hasValidTemp(l.tempC)) parts.push(formatTemp(l.tempC));
        if (sy) parts.push(sy);
        if (l.notes) parts.push(l.notes);
        text += `\u2022 ${new Date(l.timestamp).toLocaleString()} | ${parts.length ? parts.join(" | ") : isZh ? "\u89C0\u5BDF\u7D00\u9304" : "Check-in"}
`;
      });
    }
    text += isZh ? `
\uFF08FamCare \u500B\u4EBA\u7D00\u9304\uFF0C\u975E\u6B63\u5F0F\u91AB\u7642\u6587\u4EF6\uFF09
` : `
(FamCare personal record \u2014 not an official medical document)
`;
    return text;
  };
  const handleProtectedExport = () => {
    executeWithPinProtection(() => {
      const fullData = {
        app: "FamCare Tracker",
        version: APP_VERSION,
        family,
        cases,
        logs,
        medicines,
        babyEvents,
        exportDate: (/* @__PURE__ */ new Date()).toISOString()
      };
      const blob = new Blob([JSON.stringify(fullData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `famcare_backup_${getLocalDateString()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDialogConfig({
        title: lang === "zh" ? "\u5C0E\u51FA\u6210\u529F" : "Export Successful",
        message: lang === "zh" ? "\u5DF2\u6210\u529F\u4E0B\u8F09 JSON \u5099\u4EFD\u6A94\u6848\u3002" : "JSON backup file successfully generated.",
        type: "success"
      });
    });
  };
  const handleProtectedImport = (event) => {
    const inputEl = event.target;
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;
    inputEl.value = "";
    executeWithPinProtection(() => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const imported = JSON.parse(e.target.result);
          if (imported && Array.isArray(imported.family) && Array.isArray(imported.cases) && Array.isArray(imported.logs)) {
            const normFamily = imported.family.map((m) => {
              const dob = m.dob || "";
              const ageFromDob = calcAgeFromDob(dob);
              return {
                ...m,
                dob,
                age: ageFromDob != null ? ageFromDob : m.age,
                avatarEmoji: m.avatarEmoji || "\u{1F9D1}",
                avatarBg: m.avatarBg || "bg-sakura-300"
              };
            });
            const normCases = imported.cases.map((c) => ({
              ...c,
              visits: Array.isArray(c.visits) ? c.visits : [],
              symptoms: Array.isArray(c.symptoms) ? c.symptoms : []
            }));
            const normLogs = imported.logs.map((l) => ({
              ...l,
              symptoms: Array.isArray(l.symptoms) ? l.symptoms : []
            }));
            const normMeds = Array.isArray(imported.medicines) ? imported.medicines.map((m) => ({
              ...m,
              doseTimes: Array.isArray(m.doseTimes) ? m.doseTimes : m.doseTimesStr ? String(m.doseTimesStr).split(",").map((s) => s.trim()).filter(Boolean) : [],
              intakes: Array.isArray(m.intakes) ? m.intakes : [],
              skips: Array.isArray(m.skips) ? m.skips : [],
              outcomes: Array.isArray(m.outcomes) ? m.outcomes : []
            })) : [];
            const firstMemId = normFamily.length > 0 ? normFamily[0].id : "";
            setFamily(normFamily);
            setCases(normCases);
            setLogs(normLogs);
            setMedicines(normMeds.map((m) => ensureMedOutcomes(m)));
            const normBaby = Array.isArray(imported.babyEvents) ? imported.babyEvents : [];
            setBabyEvents(normBaby);
            setSelectedMemberId(firstMemId);
            setSelectedCaseId(null);
            await Promise.all([
              idbSet("fam_health_family", normFamily),
              idbSet("fam_health_cases", normCases),
              idbSet("fam_health_logs", normLogs),
              idbSet("fam_health_meds", normMeds),
              idbSet("fam_health_baby_events", normBaby),
              idbSet("fam_health_selected_mem", firstMemId)
            ]);
            setDialogConfig({
              title: lang === "zh" ? "\u8CC7\u6599\u9084\u539F\u6210\u529F" : "Restore Successful",
              message: lang === "zh" ? "\u8CC7\u6599\u5DF2\u6210\u529F\u9084\u539F\uFF01\u6309\u4E0B\u300C\u78BA\u8A8D\u300D\u5F8C\u9801\u9762\u5C07\u6703\u81EA\u52D5\u91CD\u65B0\u8F09\u5165\u4EE5\u5B8C\u6210\u66F4\u65B0\u3002" : "Data restored successfully! The page will now refresh to apply changes.",
              type: "success",
              onConfirm: () => {
                window.location.reload();
              }
            });
          } else {
            setDialogConfig({
              title: lang === "zh" ? "\u5C0E\u5165\u5931\u6557" : "Import Failed",
              message: lang === "zh" ? "\u5099\u4EFD\u6A94\u6848\u683C\u5F0F\u7121\u6548\u3002" : "Invalid backup JSON file format.",
              type: "error"
            });
          }
        } catch (e2) {
          setDialogConfig({ title: "Error", message: "Invalid JSON file.", type: "error" });
        }
      };
      reader.readAsText(file);
    });
  };
  const applyImportedBackup = async (imported, { fromOnboarding = false } = {}) => {
    if (!(imported && Array.isArray(imported.family) && Array.isArray(imported.cases) && Array.isArray(imported.logs))) {
      setDialogConfig({
        title: lang === "zh" ? "導入失敗" : "Import Failed",
        message: lang === "zh" ? "備份檔案格式無效。" : "Invalid backup JSON file format.",
        type: "error"
      });
      return false;
    }
    const normFamily = imported.family.map((m) => {
      const dob = m.dob || "";
      const ageFromDob = calcAgeFromDob(dob);
      return {
        ...m,
        dob,
        age: ageFromDob != null ? ageFromDob : m.age,
        avatarEmoji: m.avatarEmoji || "\u{1F9D1}",
        avatarBg: m.avatarBg || "bg-sakura-300"
      };
    });
    const normCases = imported.cases.map((c) => ({
      ...c,
      visits: Array.isArray(c.visits) ? c.visits : [],
      symptoms: Array.isArray(c.symptoms) ? c.symptoms : []
    }));
    const normLogs = imported.logs.map((l) => ({
      ...l,
      symptoms: Array.isArray(l.symptoms) ? l.symptoms : []
    }));
    const normMeds = Array.isArray(imported.medicines) ? imported.medicines.map((m) => ensureMedOutcomes({
      ...m,
      doseTimes: Array.isArray(m.doseTimes) ? m.doseTimes : m.doseTimesStr ? String(m.doseTimesStr).split(",").map((s) => s.trim()).filter(Boolean) : []
    })) : [];
    const normBaby = Array.isArray(imported.babyEvents) ? imported.babyEvents : [];
    const firstMemId = normFamily[0] && normFamily[0].id || "";
    setFamily(normFamily);
    setCases(normCases);
    setLogs(normLogs);
    setMedicines(normMeds);
    setBabyEvents(normBaby);
    if (firstMemId) setSelectedMemberId(firstMemId);
    setSessionUnlocked(true);
    try {
      await Promise.all([
        idbSet("fam_health_family", normFamily),
        idbSet("fam_health_cases", normCases),
        idbSet("fam_health_logs", normLogs),
        idbSet("fam_health_meds", normMeds),
        idbSet("fam_health_baby_events", normBaby),
        idbSet("fam_health_selected_mem", firstMemId),
        idbSet("fam_health_onboarded", true),
        idbSet("fam_health_last_onboard_ver", APP_VERSION)
      ]);
    } catch (_) {}
    setShowOnboarding(false);
    setDialogConfig({
      title: lang === "zh" ? "資料還原成功" : "Restore Successful",
      message: lang === "zh" ? "資料已成功還原！按下「確認」後頁面將會自動重新載入以完成更新。" : "Data restored successfully! The page will now refresh to apply changes.",
      type: "success",
      onConfirm: () => {
        window.location.reload();
      }
    });
    return true;
  };

  const handleOnboardingImport = (event) => {
    const inputEl = event && event.target;
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    if (inputEl) inputEl.value = "";
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        await applyImportedBackup(imported, { fromOnboarding: true });
      } catch (err) {
        setDialogConfig({ title: "Error", message: "Invalid JSON file.", type: "error" });
      }
    };
    reader.readAsText(file);
  };

  const openOnboardingFilePicker = () => {
    try {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.style.display = "none";
      input.onchange = (ev) => {
        handleOnboardingImport(ev);
        try { document.body.removeChild(input); } catch (_) {}
      };
      document.body.appendChild(input);
      input.click();
    } catch (err) {
      showToast(lang === "zh" ? "無法開啟檔案選擇器" : "Could not open file picker");
    }
  };

  const fullResetApp = (showMessage = true) => {
    const clearStorage = async () => {
      try {
        await idbClearAll();
      } catch (e) {
        console.warn("IDB clear error", e);
      }
      try {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith("fam_health_")) keysToRemove.push(k);
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
        [
          "fam_health_family",
          "fam_health_cases",
          "fam_health_logs",
          "fam_health_meds",
          "fam_health_baby_events",
          "fam_health_pin",
          "fam_health_autobackup",
          "fam_health_selected_mem",
          "fam_health_temp_unit",
          "fam_health_lang",
          "fam_health_version",
          "fam_health_onboarded",
          "fam_health_last_onboard_ver",
          "fam_health_autocheck",
          "fam_health_last_migrated"
        ].forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch (e) {
          }
        });
      } catch (e) {
        console.warn("localStorage clear error", e);
      }
    };
    setFamily([]);
    setCases([]);
    setLogs([]);
    setMedicines([]);
    setBabyEvents([]);
    setSecurityPin("");
    setAutoBackupEnabled(false);
    setSelectedMemberId("");
    setSelectedCaseId(null);
    const runClearAndReload = async () => {
      await clearStorage();
      window.location.reload();
    };
    if (showMessage) {
      setDialogConfig({
        title: lang === "zh" ? "\u8CC7\u6599\u5DF2\u5168\u6578\u6E05\u9664" : "All Data Erased",
        message: lang === "zh" ? "\u6240\u6709\u5BB6\u5EAD\u6210\u54E1\u3001\u75C5\u60C5\u7D00\u9304\u3001PIN \u53CA\u8A2D\u5B9A\u5DF2\u5B8C\u5168\u6E05\u9664\u3002\u9801\u9762\u5373\u5C07\u91CD\u65B0\u8F09\u5165\u3002" : "All family members, records, PIN and settings have been cleared. The app will now reload.",
        type: "info",
        onConfirm: () => {
          runClearAndReload();
        }
      });
      clearStorage();
    } else {
      runClearAndReload();
    }
  };
  const handleProtectedReset = () => {
    executeWithPinProtection(() => {
      fullResetApp(true);
    });
  };
  const dueMedCount = useMemo(() => {
    const today = getLocalDateString();
    const activeCaseIds = new Set(cases.filter((c) => c && c.status === "Active").map((c) => c.id));
    let n = 0;
    medicines.forEach((m) => {
      if (!m || m.archived) return;
      if (!activeCaseIds.has(m.caseId)) return;
      n += getTodayDoseSlots(m, today).filter((s) => s.status === "pending").length;
    });
    return n;
  }, [medicines, cases]);
  const activeCaseCount = useMemo(() => cases.filter((c) => c.status === "Active").length, [cases]);
  if (!dbReady) {
    return /* @__PURE__ */ React.createElement("div", { className: "min-h-screen bg-[#FAF6F0] flex items-center justify-center" }, /* @__PURE__ */ React.createElement("div", { className: "text-center space-y-3" }, /* @__PURE__ */ React.createElement(AppLogo, { className: "w-16 h-16 rounded-2xl shadow-md mx-auto animate-pulse" }), /* @__PURE__ */ React.createElement("p", { className: "text-sm font-semibold text-slate-600" }, "FamCare"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400" }, "Loading\u2026")));
  }
  if (securityPin && !sessionUnlocked) {
    return /* @__PURE__ */ React.createElement(
      LoginScreen,
      {
        correctPin: securityPin,
        lang,
        t,
        onSuccess: () => setSessionUnlocked(true),
        onForgot: () => setShowForgotConfirm(true),
        showForgotConfirm,
        onCancelForgot: () => setShowForgotConfirm(false),
        onConfirmReset: () => {
          setShowForgotConfirm(false);
          fullResetApp(false);
          setSessionUnlocked(true);
        }
      }
    );
  }
  const showMemberSelector = activeTab === "cases" || activeTab === "reminders" || Boolean(selectedCaseId);
  return /* @__PURE__ */ React.createElement("div", { className: "min-h-screen bg-slate-50 text-slate-800 font-sans safe-pb" }, /* @__PURE__ */ React.createElement("aside", { className: "hidden lg:flex fixed left-0 top-0 bottom-0 w-56 bg-white/95 backdrop-blur-sm border-r border-sakura-100 z-50 flex-col pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] px-3 shadow-sm" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2.5 px-2.5 mb-7" }, /* @__PURE__ */ React.createElement(AppLogo, { className: "w-10 h-10 rounded-xl shadow-md shrink-0" }), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("span", { className: "font-bold text-slate-900 text-base leading-tight block truncate" }, t.appTitle), /* @__PURE__ */ React.createElement("span", { className: "text-[10px] text-slate-400 leading-tight block truncate" }, t.appSub))), /* @__PURE__ */ React.createElement("nav", { className: "flex-1 space-y-1 overflow-y-auto no-scrollbar" }, [
    { id: "dashboard", icon: "Activity", label: t.dashboard },
    { id: "cases", icon: "FileText", label: t.cases, badge: activeCaseCount },
    { id: "reminders", icon: "Pill", label: t.medicines, badge: dueMedCount },
    { id: "config", icon: "Settings", label: t.settings }
  ].map((item) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: item.id,
      onClick: () => {
        setActiveTab(item.id);
        setSelectedCaseId(null);
        setShowBabyCare(false);
        setBabyCareMemberId(null);
        if (item.id === "dashboard") setDashboardFocus(null);
      },
      className: `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${activeTab === item.id && !selectedCaseId ? "bg-sakura-100 text-sakura-700 font-semibold" : "text-slate-600 hover:bg-sakura-50"}`
    },
    /* @__PURE__ */ React.createElement(Icon, { name: item.icon, className: "w-5 h-5 shrink-0" }),
    /* @__PURE__ */ React.createElement("span", { className: "flex-1 text-left truncate" }, item.label),
    item.badge > 0 && /* @__PURE__ */ React.createElement("span", { className: "min-w-[20px] h-5 px-1.5 rounded-full bg-sakura-400 text-white text-[10px] font-bold flex items-center justify-center" }, item.badge)
  ))), /* @__PURE__ */ React.createElement("div", { className: "mt-4 pt-3 border-t border-sakura-100 space-y-2.5 px-1" }, /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-2" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setLang(lang === "en" ? "zh" : "en"),
      className: "bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Globe", className: "w-4 h-4 text-blue-600 shrink-0" }),
    /* @__PURE__ */ React.createElement("span", null, t.langToggle)
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setTempUnit(tempUnit === "C" ? "F" : "C"),
      className: "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Thermometer", className: "w-4 h-4 text-sakura-400 shrink-0" }),
    /* @__PURE__ */ React.createElement("span", null, "\xB0", tempUnit)
  )), /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-400 px-1 font-mono" }, APP_VERSION))), /* @__PURE__ */ React.createElement("div", { className: "lg:pl-56 min-h-screen flex flex-col" }, /* @__PURE__ */ React.createElement("header", { className: `app-header border-b border-sakura-100 shadow-sm ${showMemberSelector ? "" : "lg:hidden"}` }, /* @__PURE__ */ React.createElement("div", { className: "max-w-6xl lg:max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-2 lg:hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement(AppLogo, { className: "w-10 h-10 rounded-xl shadow-md shrink-0" }), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h1", { className: "font-bold text-lg leading-tight text-slate-900" }, t.appTitle), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 truncate" }, t.appSub))), /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-2 shrink-0" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setLang(lang === "en" ? "zh" : "en"),
      className: "bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Globe", className: "w-4 h-4 text-blue-600" }),
    /* @__PURE__ */ React.createElement("span", null, t.langToggle)
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setTempUnit(tempUnit === "C" ? "F" : "C"),
      className: "bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Thermometer", className: "w-4 h-4 text-sakura-400" }),
    /* @__PURE__ */ React.createElement("span", null, "\xB0", tempUnit)
  ))), showMemberSelector && /* @__PURE__ */ React.createElement("div", { className: "bg-slate-100/95 border-t lg:border-t-0 border-sakura-100 px-4 py-2.5" }, /* @__PURE__ */ React.createElement("div", { className: "max-w-6xl lg:max-w-7xl mx-auto flex items-center justify-between" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-2 overflow-x-auto py-0.5 no-scrollbar w-full" }, family && family.map((mem) => {
    const isSelected = mem.id === selectedMemberId;
    const activeCount = cases.filter((c) => c.memberId === mem.id && c.status === "Active").length;
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: mem.id,
        onClick: () => {
          setSelectedMemberId(mem.id);
          setSelectedCaseId(null);
        },
        className: `relative flex items-center space-x-2 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap transition ${isSelected ? "bg-[#5A4A4A] text-white shadow-md ring-2 ring-sakura-300 ring-offset-1" : "bg-white text-slate-600 hover:bg-sakura-50 border border-sakura-100 shadow-sm"}`
      },
      /* @__PURE__ */ React.createElement("div", { className: `w-6 h-6 rounded-full ${mem.avatarBg || "bg-sakura-300"} flex items-center justify-center text-sm leading-none shadow-sm` }, mem.avatarEmoji || "\u{1F9D1}"),
      /* @__PURE__ */ React.createElement("span", null, mem.name || "Member"),
      activeCount > 0 && /* @__PURE__ */ React.createElement("span", { className: `min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${isSelected ? "bg-sakura-400 text-white" : "bg-sakura-500 text-white"}`, title: lang === "zh" ? `${activeCount} \u500B\u6D3B\u8E8D\u500B\u6848` : `${activeCount} active case(s)` }, activeCount)
    );
  }), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        setEditingMember(null);
        setIsAddMemberOpen(true);
      },
      className: "flex items-center space-x-1 px-3 py-1.5 rounded-full text-xs font-medium bg-white text-blue-600 border border-dashed border-blue-300 hover:bg-blue-50 whitespace-nowrap"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }),
    /* @__PURE__ */ React.createElement("span", null, t.addMember)
  ))))), showInstallGuide && /* @__PURE__ */ React.createElement("div", {
    className: "fixed inset-0 z-[9000] flex items-end sm:items-center justify-center bg-black/45 p-4",
    onClick: () => setShowInstallGuide(false)
  }, /* @__PURE__ */ React.createElement("div", {
    className: "bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-4 border border-[#F3D5C8]",
    onClick: (e) => e.stopPropagation()
  }, /* @__PURE__ */ React.createElement("div", { className: "flex items-start gap-3" }, /* @__PURE__ */ React.createElement("img", {
    src: "./icon-192.png",
    alt: "FamCare",
    className: "w-12 h-12 rounded-xl shadow-sm shrink-0 object-cover"
  }), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-slate-900" }, lang === "zh" ? "安裝 FamCare 至主畫面" : "Install FamCare on your home screen"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5 leading-snug" }, lang === "zh" ? "安裝後可像一般應用一樣離線開啟，並在書籤／主畫面顯示愛心圖示。" : "After install you can open it offline like a normal app, with the care icon on your home screen and bookmarks."))), /* @__PURE__ */ React.createElement("div", { className: "space-y-2.5 text-[12px] text-slate-700 leading-relaxed" }, /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-slate-800" }, lang === "zh" ? "iPhone / iPad（Safari）" : "iPhone / iPad (Safari)"), /* @__PURE__ */ React.createElement("ol", { className: "list-decimal pl-4 space-y-1 text-slate-600" }, /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "點底部（或頂部）的「分享」按鈕 □↑" : "Tap the Share button □↑ at the bottom (or top)"), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "向下滑動選單，選擇「加入主畫面」" : "Scroll the menu and choose Add to Home Screen"), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "確認名稱後按「加入」" : "Confirm the name, then tap Add")), /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-slate-800 pt-1" }, lang === "zh" ? "Android（Chrome 等）" : "Android (Chrome and similar)"), /* @__PURE__ */ React.createElement("ol", { className: "list-decimal pl-4 space-y-1 text-slate-600" }, /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "點瀏覽器右上角「⋮」選單" : "Tap the browser menu ⋮"), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "選擇「安裝應用程式」或「加到主畫面」" : "Choose Install app or Add to Home screen"), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "依畫面提示完成安裝" : "Follow the on-screen prompts to finish")), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 bg-[#FAF6F0] border border-[#F3D5C8] rounded-xl px-3 py-2" }, lang === "zh" ? "提示：必須以 https 或本機伺服器開啟；純 file:// 檔案模式通常無法安裝。" : "Note: Open via https (or a local server). Opening as a raw file:// page usually cannot install.")), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 pt-1" }, deferredInstall ? /* @__PURE__ */ React.createElement("button", {
    type: "button",
    className: "flex-1 min-h-[44px] rounded-xl bg-[#E8B59B] text-white text-xs font-semibold",
    onClick: async () => {
      try {
        deferredInstall.prompt();
        const choice = await deferredInstall.userChoice;
        if (choice && choice.outcome === "accepted") {
          setInstallStatus("installed");
          setShowInstallGuide(false);
          showToast(lang === "zh" ? "已開始安裝" : "Install started");
        }
      } catch (e) {}
      setDeferredInstall(null);
    }
  }, lang === "zh" ? "使用系統安裝提示" : "Use system install prompt") : null, /* @__PURE__ */ React.createElement("button", {
    type: "button",
    className: "flex-1 min-h-[44px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white",
    onClick: () => setShowInstallGuide(false)
  }, lang === "zh" ? "知道了" : "Got it")))),
toastMessage && /* @__PURE__ */ React.createElement(
    "div",
    {
      className: "fixed left-1/2 -translate-x-1/2 z-[9999] bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-medium shadow-xl flex items-center gap-2 max-w-[min(92vw,28rem)] pointer-events-none",
      style: { top: "max(0.5rem, env(safe-area-inset-top, 0px))" }
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "CheckCircle2", className: "w-4 h-4 text-emerald-400 shrink-0" }),
    /* @__PURE__ */ React.createElement("span", { className: "leading-snug" }, toastMessage)
  ), previewImage && /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-950/90 z-[70] flex items-center justify-center p-4", onClick: () => setPreviewImage(null) }, /* @__PURE__ */ React.createElement("div", { className: "relative max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl" }, /* @__PURE__ */ React.createElement("img", { src: previewImage, alt: "Enlarged medical document", className: "max-w-full max-h-[85vh] object-contain rounded-xl" }), /* @__PURE__ */ React.createElement("button", { onClick: () => setPreviewImage(null), className: "absolute top-3 right-3 bg-slate-900/80 text-white p-2 rounded-full hover:bg-slate-800" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" })))), /* @__PURE__ */ React.createElement("main", { className: "w-full max-w-6xl lg:max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-28 flex-1" }, !showBabyCare && activeTab === "dashboard" && showDashboardTip && /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl border border-sakura-200 bg-gradient-to-r from-sakura-50 via-white to-sakura-50/70 p-3.5 flex items-start gap-3 shadow-sm mb-4" }, /* @__PURE__ */ React.createElement("div", { className: "w-10 h-10 rounded-xl bg-sakura-100 text-sakura-600 flex items-center justify-center shrink-0 text-lg" }, "\u{1F4A1}"), /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-w-0" }, /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-slate-800" }, lang === "zh" ? "\u4F7F\u7528\u63D0\u793A\u8207\u5C0E\u89BD" : "User Guide & Tips"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5 leading-relaxed" }, lang === "zh" ? "\u60F3\u4E86\u89E3\u65B0\u529F\u80FD\u6216\u64CD\u4F5C\u6280\u5DE7\uFF1F\u53EF\u96A8\u6642\u524D\u5F80\u300C\u7CFB\u7D71\u8A2D\u5B9A\u300D\u4E2D\u7684\u4F7F\u7528\u8AAA\u660E\u67E5\u770B\u5B8C\u6574\u5C0E\u89BD\u6559\u5B78\u3002" : "Looking for a walkthrough of features and updates? Check out the user manual and guides in Settings."), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setSelectedCaseId(null);
        setDashboardFocus(null);
        setActiveTab("config");
      },
      className: "mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-sakura-700 hover:text-sakura-800 underline underline-offset-2"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Settings", className: "w-3.5 h-3.5" }),
    /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u524D\u5F80\u8A2D\u5B9A\u67E5\u770B\u5C0E\u89BD" : "Go to Settings for guides")
  )), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: dismissDashboardTip,
      className: "text-slate-400 hover:text-slate-600 min-h-[44px] min-w-[44px] flex items-center justify-center -mr-1 -mt-1",
      "aria-label": "Dismiss"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" })
  )), selectedCaseId && currentCase ? /* @__PURE__ */ React.createElement(
    CaseDetailView,
    {
      caseItem: currentCase,
      logs: logs.filter((l) => l.caseId === selectedCaseId),
      medicines: medicines.filter((m) => m.caseId === selectedCaseId),
      onBack: () => setSelectedCaseId(null),
      onOpenAddLog: () => {
        setEditingLog(null);
        setIsAddLogOpen(true);
      },
      onEditLog: (logObj) => {
        setEditingLog(logObj);
        setIsAddLogOpen(true);
      },
      onDeleteLog: (logId) => {
        executeWithPinProtection(() => {
          const updatedLogs = logs.filter((l) => l.id !== logId);
          setLogs(updatedLogs);
          showToast(lang === "zh" ? "\u7D00\u9304\u5DF2\u522A\u9664" : "Log entry deleted");
        });
      },
      onOpenAddMed: () => {
        setEditingMed(null);
        setIsAddMedOpen(true);
      },
      onEditMed: (medObj) => {
        setEditingMed(medObj);
        setIsAddMedOpen(true);
      },
      onDeleteMed: (medId) => {
        executeWithPinProtection(() => {
          const updatedMeds = medicines.filter((m) => m.id !== medId);
          setMedicines(updatedMeds);
          showToast(lang === "zh" ? "\u8655\u65B9\u85E5\u7269\u5DF2\u522A\u9664" : "Medicine deleted");
        });
      },
      onEditCase: (cObj) => {
        setEditingCase(cObj);
        setIsAddCaseOpen(true);
      },
      onOpenReport: () => setIsReportModalOpen(true),
      onOpenAddVisit: () => {
        setEditingVisit(null);
        setIsAddVisitOpen(true);
      },
      onEditVisit: (v) => {
        setEditingVisit(v);
        setIsAddVisitOpen(true);
      },
      onDeleteVisit: (visitId) => {
        executeWithPinProtection(() => {
          setCases((prev) => prev.map((c) => c.id !== selectedCaseId ? c : { ...c, visits: (c.visits || []).filter((v) => v.id !== visitId) }));
          showToast(lang === "zh" ? "\u8A3A\u75C7\u7D00\u9304\u5DF2\u522A\u9664" : "Visit deleted");
        });
      },
      onRecordIntake: handleToggleIntake,
      onSkipMed: handleSkipMed,
      onDoseAction: handleDoseAction,
      onPreviewImage: setPreviewImage,
      
      onTogglePinCase: (caseId) => {
        setCases((prev) => {
          const target = prev.find((c) => c.id === caseId);
          if (!target) return prev;
          if (!target.pinned && !canPinMoreCases(prev, caseId)) {
            showToast(lang === "zh" ? "最多只能釘選 3 個個案" : "You can pin up to 3 cases only");
            return prev;
          }
          return prev.map((c) => c.id === caseId ? { ...c, pinned: !c.pinned, pinnedAt: !c.pinned ? Date.now() : null } : c);
        });
      },
      onUpdateCaseStatus: (st) => {
        const targetId = selectedCaseId;
        setCases((prev) => prev.map((c) => c.id === targetId ? {
          ...c,
          status: st,
          recoveredAt: st === "Recovered" ? (/* @__PURE__ */ new Date()).toISOString() : st === "Active" ? null : c.recoveredAt || null
        } : c));
        // When recovered: archive linked medicines so they stop all reminders/due counts.
        // When reopened to Active: restore those medicines to active (un-archive).
        if (st === "Recovered") {
          setMedicines((prev) => prev.map((m) => m.caseId === targetId ? { ...m, archived: true, archivedReason: "case_recovered" } : m));
          showToast(lang === "zh" ? "已標示康復，相關藥物已封存並停止提醒" : "Marked recovered — linked medicines archived, reminders stopped");
        } else if (st === "Active") {
          setMedicines((prev) => prev.map((m) => m.caseId === targetId && m.archivedReason === "case_recovered" ? { ...m, archived: false, archivedReason: null } : m));
          showToast(lang === "zh" ? `狀態已更新為 ${st}` : `Status updated to ${st}`);
        } else {
          showToast(lang === "zh" ? `狀態已更新為 ${st}` : `Status updated to ${st}`);
        }
      },
      onDeleteCase: () => {
        executeWithPinProtection(() => {
          const targetCaseId = selectedCaseId;
          setCases((prev) => prev.filter((c) => c.id !== targetCaseId));
          setLogs((prev) => prev.filter((l) => l.caseId !== targetCaseId));
          setMedicines((prev) => prev.filter((m) => m.caseId !== targetCaseId));
          setSelectedCaseId(null);
          setDialogConfig({
            title: lang === "zh" ? "\u5DF2\u522A\u9664" : "Deleted",
            message: lang === "zh" ? "\u500B\u6848\u8A18\u9304\u5DF2\u6210\u529F\u522A\u9664\u3002" : "Case record deleted.",
            type: "info"
          });
        });
      },
      formatTemp,
      t,
      lang
    }
  ) : /* @__PURE__ */ React.createElement(React.Fragment, null, showBabyCare && babyCareMemberId && /* @__PURE__ */ React.createElement(
    BabyCareView,
    {
      member: family.find((f) => f.id === babyCareMemberId) || currentMember,
      events: babyEvents,
      family,
      showChildcareTip,
      onDismissChildcareTip: dismissChildcareTip,
      onGoToSettings: () => {
        setShowBabyCare(false);
        setBabyCareMemberId(null);
        setSelectedCaseId(null);
        setActiveTab("config");
      },
      onSelectMember: (id) => {
        setBabyCareMemberId(id);
        setSelectedMemberId(id);
        setDashboardFocus(id);
      },
      onBack: () => {
        setShowBabyCare(false);
        setBabyCareMemberId(null);
      },
      onSave: handleSaveBabyEvent,
      onDelete: handleDeleteBabyEvent,
      t,
      lang
    }
  ), !showBabyCare && activeTab === "dashboard" && !dashboardFocus && /* @__PURE__ */ React.createElement(
    FamilyOverview,
    {
      family,
      cases,
      medicines,
      logs,
      babyEvents,
      lastDataModified,
      onOpenMember: (id) => {
        setSelectedMemberId(id);
        setDashboardFocus(id);
      },
      onOpenAddMember: () => {
        setEditingMember(null);
        setIsAddMemberOpen(true);
      },
      onRecordIntake: handleToggleIntake,
      onSkipMed: handleSkipMed,
      onDoseAction: handleDoseAction,
      formatTemp,
      t,
      lang
    }
  ), !showBabyCare && activeTab === "dashboard" && dashboardFocus && /* @__PURE__ */ React.createElement(
    DashboardView,
    {
      member: family.find((f) => f.id === dashboardFocus) || currentMember,
      memberCases: cases.filter((c) => c.memberId === dashboardFocus),
      activeCases: cases.filter((c) => c.memberId === dashboardFocus && c.status === "Active"),
      memberMeds: medicines.filter((m) => { const cs = cases.filter((c) => c.memberId === dashboardFocus); const ids = cs.filter((c) => c.status === "Active").map((c) => c.id); return ids.includes(m.caseId) && !m.archived && !isMedInactive(m); }),
      cases,
      logs,
      babyEvents,
      onBackToFamily: () => setDashboardFocus(null),
      onSelectCase: setSelectedCaseId,
      onOpenCreateCase: () => {
        setSelectedMemberId(dashboardFocus);
        setEditingCase(null);
        setIsAddCaseOpen(true);
      },
      onOpenAddMember: () => {
        setEditingMember(null);
        setIsAddMemberOpen(true);
      },
      onOpenMemberProfile: (mem) => setViewingProfileMember(mem),
      onOpenBabyCare: () => openBabyCare(dashboardFocus),
      onRecordIntake: handleToggleIntake,
      onSkipMed: handleSkipMed,
      onDoseAction: handleDoseAction,
      formatTemp,
      t,
      lang
    }
  ), !showBabyCare && activeTab === "cases" && /* @__PURE__ */ React.createElement(
    CasesListView,
    {
      member: currentMember,
      cases: memberCases,
      logs,
      onSelectCase: setSelectedCaseId,
      onTogglePinCase: (caseId) => {
        setCases((prev) => {
          const target = prev.find((c) => c.id === caseId);
          if (!target) return prev;
          if (!target.pinned && !canPinMoreCases(prev, caseId)) {
            showToast(lang === "zh" ? "最多只能釘選 3 個個案" : "You can pin up to 3 cases only");
            return prev;
          }
          return prev.map((c) => c.id === caseId ? { ...c, pinned: !c.pinned, pinnedAt: !c.pinned ? Date.now() : null } : c);
        });
      },
      onOpenCreateCase: () => {
        if (!currentMember) {
          setEditingMember(null);
          setIsAddMemberOpen(true);
        } else {
          setEditingCase(null);
          setIsAddCaseOpen(true);
        }
      },
      onOpenAddMember: () => {
        setEditingMember(null);
        setIsAddMemberOpen(true);
      },
      formatTemp,
      t,
      lang
    }
  ), !showBabyCare && activeTab === "reminders" && /* @__PURE__ */ React.createElement(
    RemindersView,
    {
      member: currentMember,
      memberMeds,
      cases: memberCases,
      family,
      onRecordIntake: handleToggleIntake,
      onSkipMed: handleSkipMed,
      onDoseAction: handleDoseAction,
      onToggleArchive: (med) => {
        setMedicines((prev) => prev.map((m) => m.id === med.id ? { ...m, archived: !m.archived } : m));
        showToast(med.archived ? lang === "zh" ? "\u5DF2\u9084\u539F\u70BA\u9032\u884C\u4E2D" : "Restored to active" : lang === "zh" ? "\u5DF2\u6A19\u8A18\u70BA\u5DF2\u7D50\u675F" : "Marked as archived");
      },
      onOpenAddMed: () => {
        if (!currentMember) {
          setEditingMember(null);
          setIsAddMemberOpen(true);
          return;
        }
        if (activeCases.length === 0) {
          showToast(lang === "zh" ? "\u8ACB\u5148\u65B0\u589E\u4E00\u500B\u60A3\u75C5\u500B\u6848\uFF01" : "Please create an active sickness case first!");
          setEditingCase(null);
          setIsAddCaseOpen(true);
        } else {
          setAddMedCaseId(activeCases[0].id);
          setEditingMed(null);
          setIsAddMedOpen(true);
        }
      },
      onOpenAddMember: () => {
        setEditingMember(null);
        setIsAddMemberOpen(true);
      },
      onEditMed: (medObj) => {
        setEditingMed(medObj);
        setIsAddMedOpen(true);
      },
      onDeleteMed: (medId) => {
        executeWithPinProtection(() => {
          setMedicines(medicines.filter((m) => m.id !== medId));
          showToast(lang === "zh" ? "\u8655\u65B9\u85E5\u7269\u5DF2\u522A\u9664" : "Medicine deleted");
        });
      },
      t,
      lang
    }
  ), !showBabyCare && activeTab === "config" && /* @__PURE__ */ React.createElement(
    ConfigView,
    {
      family,
      cases,
      logs,
      medicines,
      securityPin,
      autoBackupEnabled,
      onToggleAutoBackup: (val) => {
        setAutoBackupEnabled(val);
        idbSet("fam_health_autobackup", !!val);
        showToast(
          val ? lang === "zh" ? "\u5DF2\u958B\u555F\u65B0\u589E\u7D00\u9304\u6642\u81EA\u52D5\u4E0B\u8F09\u5099\u4EFD" : "Auto-file download backup enabled!" : lang === "zh" ? "\u5DF2\u95DC\u9589\u81EA\u52D5\u4E0B\u8F09\u5099\u4EFD" : "Auto-file download backup disabled."
        );
      },
      onExport: handleProtectedExport,
      onImport: handleProtectedImport,
      onReset: handleProtectedReset,
      onOpenPinSetup: () => setIsPinSetupOpen(true),
      onOpenSetupWizard: () => {
        setOnboardStep("welcome");
        setShowOnboarding(true);
      },
      onOpenAddMember: () => {
        setEditingMember(null);
        setIsAddMemberOpen(true);
      },
      onOpenMemberProfile: (mem) => setViewingProfileMember(mem),
      onEditMember: (mem) => {
        setEditingMember(mem);
        setIsAddMemberOpen(true);
      },
      appVersion: APP_VERSION,
      releaseDate: APP_RELEASE_DATE,
      buildId: APP_BUILD_ID,
      updateStatus,
      availableVersion,
      onCheckUpdates: () => checkForUpdates(false),
      onApplyUpdate: handleApplyUpdate,
      autoCheckUpdates,
      onToggleAutoCheck: (val) => {
        setAutoCheckUpdates(val);
        idbSet("fam_health_autocheck", !!val);
      },
      onNotify: showToast,
      onOpenAppTutorial: openAppTutorial,
      onInstallApp: handleInstallApp,
      installStatus,
      canInstall: !!deferredInstall || installStatus === "ios" || installStatus === "available",
      onOpenBabyTutorial: openBabyTutorial,
      fontScale,
      onFontScaleChange: (v) => {
        const next = v === "big" || v === "large" ? v : "standard";
        setFontScale(next);
        try {
          document.documentElement.setAttribute("data-font", next);
        } catch (_) {
        }
        idbSet("fam_health_font_scale", next);
      },
      t,
      lang
    }
  )))), /* @__PURE__ */ React.createElement("nav", {
    className: "fixed z-40 lg:hidden left-1/2 -translate-x-1/2 bottom-[max(1rem,env(safe-area-inset-bottom))]",
    style: { width: "min(calc(100% - 1.5rem), 22rem)" }
  }, /* @__PURE__ */ React.createElement("div", {
    className: "flex items-center justify-between gap-1 rounded-[28px] bg-white/90 backdrop-blur-xl border border-sakura-100/90 shadow-[0_8px_30px_rgba(176,122,98,0.18)] px-1.5 py-1.5"
  }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setActiveTab("dashboard");
        setSelectedCaseId(null);
        setDashboardFocus(null);
        setShowBabyCare(false);
        setBabyCareMemberId(null);
      },
      className: `flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[52px] rounded-2xl transition ${activeTab === "dashboard" && !selectedCaseId && !showBabyCare ? "bg-sakura-100 text-sakura-700 shadow-sm" : "text-slate-500 hover:bg-sakura-50/80"}`
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Activity", className: "w-5 h-5" }),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold tracking-tight" }, t.dashboard)
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setActiveTab("cases");
        setSelectedCaseId(null);
        setShowBabyCare(false);
        setBabyCareMemberId(null);
      },
      className: `flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[52px] rounded-2xl transition relative ${activeTab === "cases" && !selectedCaseId ? "bg-sakura-100 text-sakura-700 shadow-sm" : "text-slate-500 hover:bg-sakura-50/80"}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "relative" }, /* @__PURE__ */ React.createElement(Icon, { name: "FileText", className: "w-5 h-5" }), activeCaseCount > 0 && /* @__PURE__ */ React.createElement("span", { className: "absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-sakura-400 text-white text-[9px] font-bold flex items-center justify-center" }, activeCaseCount)),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold tracking-tight" }, t.cases)
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setActiveTab("reminders");
        setSelectedCaseId(null);
        setShowBabyCare(false);
        setBabyCareMemberId(null);
      },
      className: `flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[52px] rounded-2xl transition relative ${activeTab === "reminders" && !selectedCaseId ? "bg-sakura-100 text-sakura-700 shadow-sm" : "text-slate-500 hover:bg-sakura-50/80"}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "relative" }, /* @__PURE__ */ React.createElement(Icon, { name: "Pill", className: "w-5 h-5" }), dueMedCount > 0 && /* @__PURE__ */ React.createElement("span", { className: "absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-sakura-400 text-white text-[9px] font-bold flex items-center justify-center" }, dueMedCount)),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold tracking-tight" }, t.medicines || t.medicine || "Meds")
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setActiveTab("config");
        setSelectedCaseId(null);
        setShowBabyCare(false);
        setBabyCareMemberId(null);
      },
      className: `flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[52px] rounded-2xl transition ${activeTab === "config" && !selectedCaseId ? "bg-sakura-100 text-sakura-700 shadow-sm" : "text-slate-500 hover:bg-sakura-50/80"}`
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Settings", className: "w-5 h-5" }),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold tracking-tight" }, t.settings)
  ))), (isAddCaseOpen || editingCase) && /* @__PURE__ */ React.createElement(
    AddCaseModal,
    {
      member: currentMember,
      caseToEdit: editingCase,
      onClose: () => {
        setIsAddCaseOpen(false);
        setEditingCase(null);
      },
      onSave: (savedCase) => {
        if (editingCase) {
          const updatedCases = cases.map((c) => c.id === savedCase.id ? savedCase : c);
          setCases(updatedCases);
          showToast(lang === "zh" ? "\u500B\u6848\u8CC7\u6599\u5DF2\u66F4\u65B0\uFF01" : "Case updated!");
          triggerAutoFileBackup(updatedCases, null, null);
        } else {
          const updatedCases = [savedCase, ...cases];
          setCases(updatedCases);
          setSelectedCaseId(savedCase.id);
          showToast(lang === "zh" ? "\u65B0\u75C5\u60C5\u7D00\u9304\u5DF2\u5EFA\u7ACB\uFF01" : "New case logged!");
          triggerAutoFileBackup(updatedCases, null, null);
        }
        setIsAddCaseOpen(false);
        setEditingCase(null);
      },
      t,
      lang
    }
  ), (isAddLogOpen || editingLog) && (selectedCaseId || (editingLog == null ? void 0 : editingLog.caseId)) && /* @__PURE__ */ React.createElement(
    AddLogModal,
    {
      key: editingLog ? editingLog.id : "log-new",
      caseId: editingLog ? editingLog.caseId : selectedCaseId,
      logToEdit: editingLog,
      onClose: () => {
        setIsAddLogOpen(false);
        setEditingLog(null);
      },
      onSave: (savedLog) => {
        let updatedLogs;
        if (editingLog) {
          updatedLogs = logs.map((l) => l.id === savedLog.id ? savedLog : l);
          showToast(lang === "zh" ? "\u7D00\u9304\u5DF2\u66F4\u65B0\uFF01" : "Log updated!");
        } else {
          updatedLogs = [savedLog, ...logs];
          showToast(lang === "zh" ? "\u75C7\u72C0\uFF0F\u9AD4\u6EAB\u5DF2\u8A18\u9304\uFF01" : "Entry logged!");
        }
        setLogs(updatedLogs);
        setIsAddLogOpen(false);
        setEditingLog(null);
        triggerAutoFileBackup(null, updatedLogs, null);
      },
      tempUnit,
      t,
      lang
    }
  ), (isAddMedOpen || editingMed) && ((editingMed == null ? void 0 : editingMed.caseId) || addMedCaseId || selectedCaseId) && /* @__PURE__ */ React.createElement(
    AddMultiMedModal,
    {
      key: editingMed ? editingMed.id : "med-new",
      caseId: editingMed ? editingMed.caseId : addMedCaseId || selectedCaseId,
      medToEdit: editingMed,
      onClose: () => {
        setIsAddMedOpen(false);
        setAddMedCaseId(null);
        setEditingMed(null);
      },
      onSaveBatch: (newMeds) => {
        if (editingMed) {
          const updatedMeds = medicines.map((m) => m.id === newMeds[0].id ? newMeds[0] : m);
          setMedicines(updatedMeds);
          showToast(lang === "zh" ? "\u8655\u65B9\u85E5\u7269\u5DF2\u66F4\u65B0\uFF01" : "Medicine updated!");
          triggerAutoFileBackup(null, null, updatedMeds);
        } else {
          const updatedMeds = [...newMeds, ...medicines];
          setMedicines(updatedMeds);
          showToast(lang === "zh" ? "\u8655\u65B9\u85E5\u7269\u5DF2\u65B0\u589E\uFF01" : "Medicines added!");
          triggerAutoFileBackup(null, null, updatedMeds);
        }
        setIsAddMedOpen(false);
        setAddMedCaseId(null);
        setEditingMed(null);
      },
      t,
      lang
    }
  ), (isAddMemberOpen || editingMember) && /* @__PURE__ */ React.createElement(
    AddEditMemberModal,
    {
      memberToEdit: editingMember,
      onClose: () => {
        setIsAddMemberOpen(false);
        setEditingMember(null);
      },
      onSave: (savedMem) => {
        let updatedFamily;
        if (editingMember) {
          updatedFamily = family.map((f) => f.id === savedMem.id ? savedMem : f);
          showToast(lang === "zh" ? "\u6210\u54E1\u5065\u5EB7\u6A94\u6848\u5DF2\u66F4\u65B0\uFF01" : "Member profile updated!");
        } else {
          updatedFamily = [...family, savedMem];
          setSelectedMemberId(savedMem.id);
          showToast(lang === "zh" ? `\u5DF2\u65B0\u589E\u5BB6\u5EAD\u6210\u54E1 ${savedMem.name}` : `Member ${savedMem.name} added!`);
        }
        setFamily(updatedFamily);
        setIsAddMemberOpen(false);
        setEditingMember(null);
      },
      t,
      lang
    }
  ), viewingProfileMember && /* @__PURE__ */ React.createElement(
    MemberProfileModal,
    {
      member: viewingProfileMember,
      onClose: () => setViewingProfileMember(null),
      onEditMember: (mem) => {
        executeWithPinProtection(() => {
          setViewingProfileMember(null);
          setEditingMember(mem);
          setIsAddMemberOpen(true);
        });
      },
      onDeleteMember: (memId) => {
        executeWithPinProtection(() => {
          const memberCaseIds = cases.filter((c) => c.memberId === memId).map((c) => c.id);
          const updated = family.filter((f) => f.id !== memId);
          setFamily(updated);
          setCases((prev) => prev.filter((c) => c.memberId !== memId));
          setLogs((prev) => prev.filter((l) => !memberCaseIds.includes(l.caseId)));
          setMedicines((prev) => prev.filter((m) => !memberCaseIds.includes(m.caseId)));
          if (dashboardFocus === memId) setDashboardFocus(null);
          if (selectedCaseId && memberCaseIds.includes(selectedCaseId)) setSelectedCaseId(null);
          if (updated.length > 0) setSelectedMemberId(updated[0].id);
          else setSelectedMemberId("");
          setViewingProfileMember(null);
          showToast(lang === "zh" ? "\u5DF2\u522A\u9664\u6210\u54E1\u6A94\u6848" : "Member deleted");
        });
      },
      t,
      lang
    }
  ), isReportModalOpen && selectedCaseId && /* @__PURE__ */ React.createElement(
    ReportModal,
    {
      caseId: selectedCaseId,
      generateReportText,
      onClose: () => setIsReportModalOpen(false),
      showToast,
      t,
      lang
    }
  ), isAddVisitOpen && selectedCaseId && /* @__PURE__ */ React.createElement(
    AddVisitModal,
    {
      key: editingVisit ? editingVisit.id : "visit-new",
      caseId: selectedCaseId,
      visitToEdit: editingVisit,
      onClose: () => {
        setIsAddVisitOpen(false);
        setEditingVisit(null);
      },
      onSave: (visit) => {
        const isEdit = !!(editingVisit && editingVisit.id);
        setCases((prev) => prev.map((c) => {
          if (c.id !== selectedCaseId) return c;
          let visits = [...c.visits || []];
          if (isEdit) visits = visits.map((v) => v.id === visit.id ? visit : v);
          else visits = [...visits, visit];
          return { ...c, visits, doctorComments: c.doctorComments || visit.advice };
        }));
        setIsAddVisitOpen(false);
        setEditingVisit(null);
        showToast(isEdit ? lang === "zh" ? "\u8A3A\u75C7\u5DF2\u66F4\u65B0" : "Visit updated" : lang === "zh" ? "\u8A3A\u75C7\u7D00\u9304\u5DF2\u65B0\u589E" : "Visit recorded");
        if (!isEdit) {
          setDialogConfig({
            title: lang === "zh" ? "\u66F4\u65B0\u85E5\u7269\uFF1F" : "Update medicines?",
            message: lang === "zh" ? "\u8A3A\u75C7\u5F8C\u5E38\u6703\u6539\u85E5\u6216\u52A0\u85E5\u3002\u8981\u73FE\u5728\u65B0\u589E / \u7DE8\u8F2F\u6B64\u500B\u6848\u7684\u8655\u65B9\u85E5\u7269\u55CE\uFF1F" : "After a visit you may need new or changed medicines. Add or edit prescriptions for this case now?",
            type: "confirm",
            onConfirm: () => {
              setDialogConfig(null);
              setIsAddMedOpen(true);
            }
          });
        }
      },
      t,
      lang
    }
  ), isPinSetupOpen && /* @__PURE__ */ React.createElement(
    PinSetupModal,
    {
      securityPin,
      onClose: () => setIsPinSetupOpen(false),
      onSavePin: (newPin) => {
        setSecurityPin(newPin);
        setIsPinSetupOpen(false);
        setDialogConfig({
          title: lang === "zh" ? "PIN \u78BC\u5DF2\u8A2D\u5B9A" : "PIN Saved",
          message: newPin ? t.pinSetSuccess : t.pinClearSuccess,
          type: "success"
        });
      },
      t,
      lang
    }
  ), pinPromptConfig && /* @__PURE__ */ React.createElement(
    PinVerifyModal,
    {
      correctPin: securityPin,
      onClose: () => setPinPromptConfig(null),
      onSuccess: () => {
        const action = pinPromptConfig.onSuccess;
        setPinPromptConfig(null);
        action();
      },
      t,
      lang
    }
  ), dialogConfig && /* @__PURE__ */ React.createElement(
    SystemMessageDialog,
    {
      title: dialogConfig.title,
      message: dialogConfig.message,
      type: dialogConfig.type,
      onConfirm: dialogConfig.onConfirm,
      onClose: () => setDialogConfig(null),
      t
    }
  ), showAppTutorial && !showOnboarding && /* @__PURE__ */ React.createElement(TutorialOverlay, { kind: "app", t, lang, onClose: completeAppTutorial }), showBabyTutorial && /* @__PURE__ */ React.createElement(TutorialOverlay, { kind: "baby", t, lang, onClose: completeBabyTutorial }), showOnboarding && /* @__PURE__ */ React.createElement(
    OnboardingModal,
    {
      step: onboardStep,
      setStep: setOnboardStep,
      lang,
      setLang,
      t,
      hasExistingData: family.length > 0 || cases.length > 0 || Boolean(securityPin),
      securityPin,
      onClose: () => setShowOnboarding(false),
      onStartAppTutorial: async () => {
        try {
          const done = await idbGet("fam_health_tutorial_done");
          if (done) return;
        } catch (_) {
        }
        setTimeout(() => setShowAppTutorial(true), 300);
      },
      onWipeAndStartNew: async () => {
        setFamily([]);
        setCases([]);
        setLogs([]);
        setMedicines([]);
        setBabyEvents([]);
        setSecurityPin("");
        setAutoBackupEnabled(false);
        setAutoCheckUpdates(true);
        setTempUnit("C");
        setSelectedMemberId("");
        setSelectedCaseId(null);
        setDashboardFocus(null);
        setActiveTab("dashboard");
        setSessionUnlocked(true);
        try {
          await idbClearAll();
        } catch (e) {
        }
        try {
          const toDel = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith("fam_health_") || k.startsWith("famcare_"))) toDel.push(k);
          }
          toDel.forEach((k) => localStorage.removeItem(k));
        } catch (e) {
        }
        await idbSet("fam_health_lang", lang);
        await idbSet("fam_health_version", APP_VERSION);
      },
      onSaveWizardMember: (savedMem) => {
        setFamily((prev) => {
          const exists = prev.some((f) => f.id === savedMem.id);
          return exists ? prev.map((f) => f.id === savedMem.id ? savedMem : f) : [...prev, savedMem];
        });
        setSelectedMemberId(savedMem.id);
      },
      onSaveWizardPin: (newPin) => {
        setSecurityPin(newPin || "");
        setSessionUnlocked(true);
      },
      onStartTrial: () => {
        var _a;
        setFamily(INITIAL_FAMILY.map((f) => ({ ...f, avatarEmoji: f.avatarEmoji || "\u{1F9D1}" })));
        setCases(INITIAL_CASES);
        setLogs(INITIAL_LOGS);
        setMedicines(INITIAL_MEDICINES);
        setSelectedMemberId(((_a = INITIAL_FAMILY[0]) == null ? void 0 : _a.id) || "");
        setDashboardFocus(null);
        setSelectedCaseId(null);
        setActiveTab("dashboard");
        showToast(lang === "zh" ? "\u5DF2\u8F09\u5165\u7BC4\u4F8B\u8CC7\u6599" : "Sample data loaded");
      },
      onStartFresh: () => {
        fullResetApp(false);
      },
      onOpenImport: () => {
        openOnboardingFilePicker();
      },
      onClearPin: () => {
        setShowOnboarding(false);
        setDialogConfig({
          title: lang === "zh" ? "\u91CD\u8A2D PIN \u78BC\u8207\u8CC7\u6599\uFF1F" : "Reset PIN & All Data?",
          message: lang === "zh" ? "\u5FD8\u8A18 PIN \u9700\u8981\u6E05\u9664\u6240\u6709\u7D00\u9304\u4E26\u91CD\u8A2D\u61C9\u7528\u7A0B\u5F0F\u3002\u5982\u4ECD\u8A18\u5F97\u76EE\u524D PIN\uFF0C\u8ACB\u524D\u5F80\u8A2D\u5B9A\u9801\u4FEE\u6539\u3002" : "Resetting a forgotten PIN clears all data and resets the app. If you know your current PIN, change or remove it in Settings.",
          type: "confirm",
          onConfirm: () => {
            setDialogConfig(null);
            fullResetApp(false);
          }
        });
      }
    }
  ));
}
function timelineTimeMs(value) {
  if (value == null || value === "") return 0;
  const t = new Date(value).getTime();
  return isNaN(t) ? 0 : t;
}
function sortTimelineItems(items, order = "asc") {
  const dir = order === "desc" ? -1 : 1;
  return [...items || []].sort((a, b) => {
    const ta = timelineTimeMs(a && (a.at != null ? a.at : a.time));
    const tb = timelineTimeMs(b && (b.at != null ? b.at : b.time));
    if (ta !== tb) return (ta - tb) * dir;
    const ida = String(a && a.id || "");
    const idb = String(b && b.id || "");
    return ida < idb ? -dir : ida > idb ? dir : 0;
  });
}
function TimelineList({ items, theme = "sakura", empty, className = "", order = "asc" }) {
  const rail = theme === "matcha" ? "before:bg-[#D4E0B8]" : "before:bg-sakura-100";
  const list = sortTimelineItems(Array.isArray(items) ? items : [], order);
  if (!list.length) {
    return empty || /* @__PURE__ */ React.createElement("div", { className: "text-center py-8 text-xs text-slate-400 italic" }, "\u2014");
  }
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-2.5 relative before:absolute before:left-5 before:top-3 before:bottom-3 before:w-0.5 " + rail + " " + className }, list.map((item, idx) => {
    const delayClass = idx < 8 ? "anim-fade-up anim-fade-up-delay-" + Math.min(idx + 1, 8) : "anim-fade-up";
    const nodeClass = item.nodeClass || (theme === "matcha" ? "bg-[#EBF2DD] border-[#C5D4A8]" : "bg-sakura-50 border-sakura-200");
    const cardClass = item.cardClass || (theme === "matcha" ? "bg-[#FDFEFA] border-[#E8EFD9] hover:bg-[#F3F6EB]" : "bg-sakura-50/40 border-sakura-100 hover:bg-sakura-50");
    const Wrapper = item.onClick ? "button" : "div";
    const wrapProps = item.onClick ? { type: "button", onClick: item.onClick, className: "w-full text-left border rounded-2xl p-3 transition tap-scale " + cardClass } : { className: "border rounded-2xl p-3 space-y-1 " + cardClass };
    return /* @__PURE__ */ React.createElement("div", { key: item.id || idx, className: "relative pl-12 " + delayClass }, /* @__PURE__ */ React.createElement("span", { className: "absolute left-0 top-1.5 w-10 h-10 rounded-2xl border shadow-sm flex items-center justify-center text-base " + nodeClass }, item.emoji || "\u{1F4CC}"), /* @__PURE__ */ React.createElement(Wrapper, { ...wrapProps }, /* @__PURE__ */ React.createElement("div", { className: "flex justify-between items-start gap-2" }, /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-slate-800 leading-snug break-words text-sm" }, item.title), item.subtitle ? /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-400 mt-0.5" }, item.subtitle) : null), item.actions && item.actions.length ? /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-0.5 shrink-0" }, item.actions.map((act, ai) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: ai,
        type: "button",
        onClick: (e) => {
          e.stopPropagation();
          act.onClick && act.onClick();
        },
        className: "p-1 " + (act.danger ? "text-sakura-400 hover:text-sakura-600" : "text-slate-400 hover:text-slate-700"),
        "aria-label": act.label || "action"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: act.icon || "Edit3", className: "w-3.5 h-3.5" })
    ))) : null), item.detail ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-600 leading-relaxed mt-1 break-words" }, item.detail) : null, item.tags && item.tags.length ? /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1 pt-1.5" }, item.tags.map((tg, ti) => /* @__PURE__ */ React.createElement("span", { key: ti, className: "text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200" }, tg))) : null));
  }));
}
function mapCareJourneyToTimelineItems(journeyEvents, { onEditLog, onDeleteLog, lang }) {
  return (journeyEvents || []).map((ev) => {
    const emoji = ev.kind === "onset" ? "\u{1F4CB}" : ev.kind === "visit" ? "\u{1FA7A}" : ev.kind === "log" ? "\u{1F321}\uFE0F" : ev.kind === "med" ? "\u{1F48A}" : ev.kind === "skip" ? "\u23ED\uFE0F" : ev.kind === "intake" ? "\u2705" : ev.kind === "recovered" ? "\u{1F49A}" : "\u{1F4CC}";
    const nodeClass = ev.kind === "onset" ? "bg-slate-100 border-slate-200" : ev.kind === "visit" ? "bg-sakura-50 border-sakura-200" : ev.kind === "log" ? "bg-amber-50 border-amber-200" : ev.kind === "med" ? "bg-blue-50 border-blue-200" : ev.kind === "skip" ? "bg-slate-50 border-slate-200" : ev.kind === "intake" ? "bg-emerald-50 border-emerald-200" : "bg-emerald-50 border-emerald-200";
    const cardClass = ev.kind === "visit" ? "bg-sakura-50/70 border-sakura-200" : ev.kind === "recovered" ? "bg-emerald-50 border-emerald-200" : "bg-sakura-50/40 border-sakura-100";
    const isLog = ev.kind === "log" && ev.log;
    const subtitle = ev.at && !isNaN(new Date(ev.at).getTime()) ? new Date(ev.at).toLocaleString([], { dateStyle: "short", timeStyle: ev.kind === "log" ? "short" : void 0 }) : "";
    const tags = isLog && ev.log.symptoms ? ev.log.symptoms : void 0;
    const actions = isLog ? [
      { icon: "Edit3", label: "Edit", onClick: () => onEditLog && onEditLog(ev.log) },
      { icon: "Trash2", label: "Delete", danger: true, onClick: () => onDeleteLog && onDeleteLog(ev.log.id) }
    ] : void 0;
    return {
      id: ev.id,
      at: ev.at,
      emoji,
      nodeClass,
      cardClass,
      title: ev.title,
      subtitle,
      detail: ev.detail,
      tags,
      actions
    };
  });
}
function mapHealthStoryToTimelineItems(timelineItems, { onSelectCase }) {
  return (timelineItems || []).map((item) => {
    const emoji = item.type === "case" ? "\u{1F4CB}" : item.high ? "\u{1F321}\uFE0F" : "\u{1F4DD}";
    const nodeClass = item.type === "case" ? "bg-amber-50 border-amber-200" : item.high ? "bg-sakura-50 border-sakura-200" : "bg-emerald-50 border-emerald-200";
    const subtitle = item.type === "case" ? String(item.time || "").slice(0, 10) : item.time ? new Date(item.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    const detailParts = [item.subtitle, item.caseTitle && item.type === "log" ? item.caseTitle : null].filter(Boolean);
    return {
      id: item.id,
      at: item.time,
      emoji,
      nodeClass,
      title: item.title,
      subtitle,
      detail: detailParts.join(" \xB7 ") || void 0,
      onClick: item.caseId ? () => onSelectCase && onSelectCase(item.caseId) : void 0
    };
  });
}
function mapChildcareEventsToTimelineItems(events, { lang, age, onOpen, timeMode = "time" }) {
  return (events || []).map((ev) => {
    const txn = getChildcareEventTransaction(ev, lang, age);
    const nodeClass = ev.type === "feed" ? ev.feedKind === "water" ? "bg-cyan-50 border-cyan-200" : "bg-[#EBF2DD] border-[#C5D4A8]" : ev.type === "nappy" ? "bg-sky-50 border-sky-200" : ev.type === "sleep" ? "bg-indigo-50 border-indigo-200" : ev.type === "growth" ? "bg-emerald-50 border-emerald-200" : "bg-white border-[#C5D4A8]";
    let tm = "--:--";
    try {
      const d = new Date(ev.at);
      if (!isNaN(d.getTime())) {
        if (timeMode === "datetime") {
          tm = d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
        } else {
          tm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
        }
      }
    } catch (_) {
    }
    const titleBits = [txn.category, txn.metric].filter(Boolean).join(" \xB7 ");
    const detail = [txn.desc, ev.notes].filter(Boolean).join(" \xB7 ") || void 0;
    const tags = (ev.statusTags || []).slice(0, 4);
    return {
      id: ev.id,
      at: ev.at,
      emoji: txn.iconEmoji || "\u{1F4CC}",
      nodeClass,
      title: titleBits || (lang === "zh" ? "\u7D00\u9304" : "Log"),
      subtitle: tm,
      detail,
      tags: tags.length ? tags : void 0,
      onClick: onOpen ? () => onOpen(ev) : void 0
    };
  });
}
function getChildcareEventTransaction(ev, lang, age) {
  if (!ev) return { iconEmoji: "\u{1F4DD}", badgeBg: "bg-slate-100 text-slate-700 border-slate-200", category: "", metric: "", desc: "" };
  const isOlder = age != null && age >= 4;
  const isZh = lang === "zh";
  if (ev.type === "feed") {
    if (ev.feedKind === "water") {
      return {
        iconEmoji: "\u{1F95B}",
        badgeBg: "bg-cyan-50 text-cyan-800 border-cyan-200",
        category: isZh ? "\u98F2\u6C34" : "Hydration",
        metric: ev.amountMl ? `${ev.amountMl} ml` : isZh ? "\u6C34\u5206\u651D\u53D6" : "Water",
        desc: ev.foodNote || ""
      };
    }
    if (ev.feedKind === "formula") {
      return {
        iconEmoji: "\u{1F37C}",
        badgeBg: "bg-[#EBF2DD] text-[#485B28] border-[#C5D4A8]",
        category: isZh ? "\u914D\u65B9\u5976" : "Formula",
        metric: ev.amountMl ? `${ev.amountMl} ml` : "",
        desc: ev.foodNote || ""
      };
    }
    if (ev.feedKind === "breast") {
      const sideMap = { L: isZh ? "\u5DE6\u908A" : "Left", R: isZh ? "\u53F3\u908A" : "Right", both: isZh ? "\u96D9\u908A" : "Both" };
      const sideText = sideMap[ev.side] ? ` (${sideMap[ev.side]})` : "";
      return {
        iconEmoji: "\u{1F931}",
        badgeBg: "bg-rose-50 text-rose-800 border-rose-200",
        category: isZh ? "\u6BCD\u4E73" : "Breast milk",
        metric: ev.durationMin ? `${ev.durationMin} ${isZh ? "\u5206\u9418" : "min"}${sideText}` : sideText.trim() || "",
        desc: ev.foodNote || ""
      };
    }
    if (ev.feedKind === "breakfast") {
      return {
        iconEmoji: "\u{1F373}",
        badgeBg: "bg-amber-50 text-amber-800 border-amber-200",
        category: isZh ? "\u65E9\u9910" : "Breakfast",
        metric: ev.calories ? `${ev.calories} kcal` : ev.amountMl ? `${ev.amountMl} ml` : "",
        desc: ev.foodNote || ""
      };
    }
    if (ev.feedKind === "lunch") {
      return {
        iconEmoji: "\u{1F371}",
        badgeBg: "bg-orange-50 text-orange-800 border-orange-200",
        category: isZh ? "\u5348\u9910" : "Lunch",
        metric: ev.calories ? `${ev.calories} kcal` : ev.amountMl ? `${ev.amountMl} ml` : "",
        desc: ev.foodNote || ""
      };
    }
    if (ev.feedKind === "dinner") {
      return {
        iconEmoji: "\u{1F372}",
        badgeBg: "bg-emerald-50 text-emerald-800 border-emerald-200",
        category: isZh ? "\u665A\u9910" : "Dinner",
        metric: ev.calories ? `${ev.calories} kcal` : ev.amountMl ? `${ev.amountMl} ml` : "",
        desc: ev.foodNote || ""
      };
    }
    if (ev.feedKind === "snack") {
      return {
        iconEmoji: "\u{1F34E}",
        badgeBg: "bg-purple-50 text-purple-800 border-purple-200",
        category: isZh ? "\u5C0F\u98DF" : "Snack",
        metric: ev.calories ? `${ev.calories} kcal` : ev.amountMl ? `${ev.amountMl} ml` : "",
        desc: ev.foodNote || ""
      };
    }
    return {
      iconEmoji: "\u{1F37D}\uFE0F",
      badgeBg: "bg-lime-50 text-lime-800 border-lime-200",
      category: isOlder ? isZh ? "\u6B63\u9910" : "Meal" : isZh ? "\u56FA\u9AD4\u98DF\u7269" : "Solid food",
      metric: ev.calories ? `${ev.calories} kcal` : ev.amountMl ? `${ev.amountMl} ml` : "",
      desc: ev.foodNote || ""
    };
  }
  if (ev.type === "nappy") {
    let iconEmoji = "\u{1F9F7}";
    let category = isOlder ? isZh ? "\u6392\u6CC4\u8A18\u9304" : "Excretion" : isZh ? "\u63DB\u7247" : "Nappy Change";
    let badgeBg = "bg-sky-50 text-sky-800 border-sky-200";
    let metric = "";
    if (ev.wet && ev.dirty) {
      iconEmoji = "\u{1F6BD}";
      category = isOlder ? isZh ? "\u6392\u6CC4 (\u5927\u5C0F\u4FBF)" : "Urine + Stool" : isZh ? "\u5927\u5C0F\u4FBF\u63DB\u7247" : "Wet + Dirty";
      badgeBg = "bg-violet-50 text-violet-800 border-violet-200";
      metric = isZh ? "\u5C0F\u4FBF + \u5927\u4FBF" : "Urine & Stool";
    } else if (ev.dirty) {
      iconEmoji = "\u{1F4A9}";
      category = isOlder ? isZh ? "\u6392\u4FBF (\u5927\u4FBF)" : "Bowel / Stool" : isZh ? "\u5927\u4FBF\u63DB\u7247" : "Dirty Nappy";
      badgeBg = "bg-amber-50 text-amber-900 border-amber-200";
      metric = isZh ? "\u5927\u4FBF" : "Stool";
    } else if (ev.wet) {
      iconEmoji = "\u{1F4A7}";
      category = isOlder ? isZh ? "\u6392\u5C3F (\u5C0F\u4FBF)" : "Urination" : isZh ? "\u5C0F\u4FBF\u63DB\u7247" : "Wet Nappy";
      badgeBg = "bg-sky-50 text-sky-800 border-sky-200";
      metric = isZh ? "\u5C0F\u4FBF" : "Urine";
    }
    return {
      iconEmoji,
      badgeBg,
      category,
      metric,
      desc: ev.notes || ""
    };
  }
  if (ev.type === "sleep") {
    let dur = "";
    if (ev.sleepStart && ev.sleepEnd) {
      const a = new Date(ev.sleepStart).getTime();
      const b = new Date(ev.sleepEnd).getTime();
      if (!isNaN(a) && !isNaN(b) && b > a) {
        const mins = Math.round((b - a) / 6e4);
        dur = mins >= 60 ? Math.floor(mins / 60) + "h " + mins % 60 + "m" : mins + (isZh ? "\u5206\u9418" : "m");
      }
    }
    const timeSpan = (() => {
      try {
        if (ev.sleepStart && ev.sleepEnd) {
          const s = new Date(ev.sleepStart), e = new Date(ev.sleepEnd);
          const fmt = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
          return `${fmt(s)} ~ ${fmt(e)}`;
        }
      } catch (_) {
      }
      return "";
    })();
    return {
      iconEmoji: "\u{1F319}",
      badgeBg: "bg-indigo-50 text-indigo-800 border-indigo-200",
      category: isZh ? "\u7761\u7720" : "Sleep",
      metric: dur || (isZh ? "\u7761\u7720\u6642\u6BB5" : "Sleep session"),
      desc: timeSpan || ev.notes || ""
    };
  }
  if (ev.type === "growth") {
    const bits = [];
    if (ev.weightKg != null && ev.weightKg !== "") bits.push(`${ev.weightKg} kg`);
    if (ev.heightCm != null && ev.heightCm !== "") bits.push(`${ev.heightCm} cm`);
    if (ev.headCm != null && ev.headCm !== "") bits.push(`${isZh ? "\u982D\u570D " : "HC "}${ev.headCm} cm`);
    return {
      iconEmoji: "\u{1F4C8}",
      badgeBg: "bg-emerald-50 text-emerald-800 border-emerald-200",
      category: isZh ? "\u6210\u9577\u6E2C\u91CF" : "Growth Check",
      metric: bits.join(" \xB7 ") || (isZh ? "\u9AD4\u683C\u6578\u503C" : "Measurement"),
      desc: ev.notes || ""
    };
  }
  return { iconEmoji: "\u{1F4DD}", badgeBg: "bg-slate-100 text-slate-700 border-slate-200", category: isZh ? "\u7D00\u9304" : "Log", metric: "", desc: ev.notes || "" };
}
function BabyCareView({
  member,
  events,
  family,
  showChildcareTip,
  onDismissChildcareTip,
  onGoToSettings,
  onSelectMember,
  onBack,
  onSave,
  onDelete,
  t,
  lang
}) {
  const [dayStr, setDayStr] = useState(getLocalDateString());
  const [viewMode, setViewMode] = useState("day");
  const [historyFilter, setHistoryFilter] = useState("all");
  const [historySearch, setHistorySearch] = useState("");
  const [histDate, setHistDate] = useState(""); // YYYY-MM-DD day filter for All History

  const babyMembers = useMemo(() => (family || []).filter((m) => isChildcareMember(m, events)), [family, events]);
  const [showCal, setShowCal] = useState(false);
  const [formOpen, setFormOpen] = useState(null);
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [monthCursor, setMonthCursor] = useState(() => dayStr.slice(0, 7));
  const memberAge = getMemberAge(member);
  const isOlder = memberAge != null && memberAge >= 4;
  const memberEvents = useMemo(() => (events || []).filter((e) => e.memberId === member.id), [events, member.id]);
  const dayEvents = useMemo(() => {
    const focusDay = viewMode === "day" ? getLocalDateString() : dayStr;
    return memberEvents.filter((e) => babyEventDay(e) === focusDay).sort((a, b) => new Date(b.at) - new Date(a.at));
  }, [memberEvents, dayStr, viewMode]);
  const allSortedEvents = useMemo(() => {
    return [...memberEvents].sort((a, b) => new Date(b.at) - new Date(a.at));
  }, [memberEvents]);
  const filteredHistoryEvents = useMemo(() => {
    return allSortedEvents.filter((ev) => {
      if (historyFilter !== "all" && ev.type !== historyFilter) return false;
      const day = babyEventDay(ev);
      if (histDate && day !== histDate) return false;
      if ("" && day && !String(day).startsWith("")) return false;
      if (historySearch.trim()) {
        const q = historySearch.toLowerCase();
        const title = formatBabyEventTitle(ev, lang, memberAge).toLowerCase();
        const notes = (ev.notes || "").toLowerCase();
        const tags = (ev.statusTags || []).join(" ").toLowerCase();
        if (!title.includes(q) && !notes.includes(q) && !tags.includes(q)) return false;
      }
      return true;
    });
  }, [allSortedEvents, historyFilter, historySearch, histDate, "", lang, memberAge]);

  const historyGroupedByMonth = useMemo(() => {
    const groups = {};
    filteredHistoryEvents.forEach((ev) => {
      const day = babyEventDay(ev) || "";
      const ym = day.slice(0, 7) || "unknown";
      if (!groups[ym]) groups[ym] = [];
      groups[ym].push(ev);
    });
    return Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((ym) => ({ ym, events: groups[ym] }));
  }, [filteredHistoryEvents]);
  const feedCount = dayEvents.filter((e) => e.type === "feed").length;
  const nappyCount = dayEvents.filter((e) => e.type === "nappy").length;
  const sleepCount = dayEvents.filter((e) => e.type === "sleep").length;
  const totalMilkMl = dayEvents.filter((e) => e.type === "feed" && e.feedKind !== "water" && e.amountMl).reduce((sum, e) => sum + Number(e.amountMl || 0), 0);
  const totalWaterMl = dayEvents.filter((e) => e.type === "feed" && e.feedKind === "water" && e.amountMl).reduce((sum, e) => sum + Number(e.amountMl || 0), 0);
  const totalMl = totalMilkMl + totalWaterMl;
  const wetCount = dayEvents.filter((e) => e.type === "nappy" && e.wet).length;
  const dirtyCount = dayEvents.filter((e) => e.type === "nappy" && e.dirty).length;
  const lastFeed = [...dayEvents].reverse().find((e) => e.type === "feed");
  const lastFeedLabel = lastFeed ? (() => {
    try {
      const d = new Date(lastFeed.at);
      return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    } catch (_) {
      return "\u2014";
    }
  })() : "\u2014";
  const totalSleepMinutes = useMemo(() => {
    return dayEvents.filter((e) => e.type === "sleep" && e.sleepStart && e.sleepEnd).reduce((sum, e) => {
      const a = new Date(e.sleepStart).getTime();
      const b = new Date(e.sleepEnd).getTime();
      if (!isNaN(a) && !isNaN(b) && b > a) {
        return sum + Math.round((b - a) / 6e4);
      }
      return sum;
    }, 0);
  }, [dayEvents]);
  const sleepDurationLabel = totalSleepMinutes > 0 ? Math.floor(totalSleepMinutes / 60) + "h " + totalSleepMinutes % 60 + "m" : "\u2014";
  const growthRecords = useMemo(() => {
    return memberEvents.filter((e) => e.type === "growth").sort((a, b) => new Date(a.at) - new Date(b.at));
  }, [memberEvents]);
  const growthChart = useMemo(() => {
    const withW = growthRecords.filter((g) => g.weightKg != null && !isNaN(Number(g.weightKg)));
    if (withW.length < 1) return null;
    const vals = withW.map((g) => Number(g.weightKg));
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, 0.1);
    return withW.map((g) => {
      const v = Number(g.weightKg);
      const pct = (v - minV) / span * 100;
      return { id: g.id, at: g.at, weight: v, height: g.heightCm, head: g.headCm, pct };
    });
  }, [growthRecords]);
  const shiftDay = (delta) => {
    const d = /* @__PURE__ */ new Date(dayStr + "T12:00:00");
    d.setDate(d.getDate() + delta);
    const ns = getLocalDateString(d);
    setDayStr(ns);
    setMonthCursor(ns.slice(0, 7));
  };
  const openCreate = (type) => {
    setEditing(null);
    setFormOpen(type);
  };
  const openEdit = (ev) => {
    setDetail(null);
    setEditing(ev);
    setFormOpen(ev.type);
  };
  const eventDotClass = (ev) => {
    if (ev.type === "feed") return "bg-[#8B9E6B]";
    if (ev.type === "sleep") return "bg-indigo-400";
    if (ev.type === "growth") return "bg-emerald-500";
    if (ev.wet && ev.dirty) return "bg-violet-400";
    if (ev.dirty) return "bg-amber-400";
    if (ev.wet) return "bg-sky-400";
    return "bg-slate-300";
  };
  const monthGrid = useMemo(() => {
    const [y, m] = monthCursor.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const startPad = first.getDay();
    const daysInMonth = new Date(y, m, 0).getDate();
    const byDay = {};
    memberEvents.forEach((ev) => {
      const d = babyEventDay(ev);
      if (!d || !d.startsWith(monthCursor)) return;
      if (!byDay[d]) byDay[d] = { feed: 0, nappy: 0, sleep: 0, growth: 0 };
      if (ev.type === "feed") byDay[d].feed++;
      else if (ev.type === "nappy") byDay[d].nappy++;
      else if (ev.type === "sleep") byDay[d].sleep++;
      else if (ev.type === "growth") byDay[d].growth++;
    });
    const cells = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = monthCursor + "-" + String(day).padStart(2, "0");
      cells.push({ day, ds, stats: byDay[ds] || null });
    }
    return cells;
  }, [monthCursor, memberEvents]);
  const shiftMonth = (delta) => {
    const [y, m] = monthCursor.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonthCursor(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"));
  };
  const jumpToday = () => {
    const t0 = getLocalDateString();
    setDayStr(t0);
    setMonthCursor(t0.slice(0, 7));
    setShowCal(false);
  };
  const applyTemplate = (tpl) => {
    const at = (/* @__PURE__ */ new Date()).toISOString();
    if (tpl === "f120") onSave({ memberId: member.id, type: "feed", at, feedKind: "formula", amountMl: 120 });
    else if (tpl === "f150") onSave({ memberId: member.id, type: "feed", at, feedKind: "formula", amountMl: 150 });
    else if (tpl === "b15") onSave({ memberId: member.id, type: "feed", at, feedKind: "breast", durationMin: 15 });
    else if (tpl === "bboth") onSave({ memberId: member.id, type: "feed", at, feedKind: "breast", durationMin: 20, side: "both" });
    else if (tpl === "solid") onSave({ memberId: member.id, type: "feed", at, feedKind: "solid", foodNote: lang === "zh" ? "\u6B63\u9910" : "Regular meal" });
    else if (tpl === "breakfast") onSave({ memberId: member.id, type: "feed", at, feedKind: "breakfast", calories: 400, foodNote: lang === "zh" ? "\u65E9\u9910" : "Breakfast" });
    else if (tpl === "lunch") onSave({ memberId: member.id, type: "feed", at, feedKind: "lunch", calories: 650, foodNote: lang === "zh" ? "\u5348\u9910" : "Lunch" });
    else if (tpl === "dinner") onSave({ memberId: member.id, type: "feed", at, feedKind: "dinner", calories: 700, foodNote: lang === "zh" ? "\u665A\u9910" : "Dinner" });
    else if (tpl === "snack") onSave({ memberId: member.id, type: "feed", at, feedKind: "snack", calories: 200, foodNote: lang === "zh" ? "\u9EDE\u5FC3/\u5C0F\u98DF" : "Snack" });
    else if (tpl === "water250") onSave({ memberId: member.id, type: "feed", at, feedKind: "water", amountMl: 250, foodNote: lang === "zh" ? "\u98F2\u6C34 250ml" : "Water 250ml" });
    else if (tpl === "water500") onSave({ memberId: member.id, type: "feed", at, feedKind: "water", amountMl: 500, foodNote: lang === "zh" ? "\u98F2\u6C34 500ml" : "Water 500ml" });
    else if (tpl === "wet") onSave({ memberId: member.id, type: "nappy", at, wet: true, dirty: false });
    else if (tpl === "dirty") onSave({ memberId: member.id, type: "nappy", at, wet: false, dirty: true });
    else if (tpl === "both") onSave({ memberId: member.id, type: "nappy", at, wet: true, dirty: true });
    else if (tpl === "nap") {
      const end = /* @__PURE__ */ new Date();
      const start = new Date(end.getTime() - 60 * 6e4);
      onSave({ memberId: member.id, type: "sleep", at: end.toISOString(), sleepStart: start.toISOString(), sleepEnd: end.toISOString() });
    }
    setDayStr(getLocalDateString());
  };
  const previewText = feedCount || nappyCount || sleepCount ? lang === "zh" ? `${feedCount} ${isOlder ? "\u98F2\u98DF" : "\u9935\u54FA"} \xB7 ${nappyCount} ${isOlder ? "\u6392\u6CC4" : "\u63DB\u7247"}` + (sleepCount ? ` \xB7 ${sleepCount} \u7761\u7720` : "") : `${feedCount} ${isOlder ? "meals" : "feeds"} \xB7 ${nappyCount} ${isOlder ? "excretion" : "nappies"}` + (sleepCount ? ` \xB7 ${sleepCount} sleep` : "") : lang === "zh" ? "\u4ECA\u65E5\u5C1A\u7121\u7D00\u9304" : "No events today";
  const dateLabel = (() => {
    try {
      const [y, m, d] = dayStr.split("-").map(Number);
      if (lang === "zh") return `${y}\u5E74${m}\u6708${d}\u65E5`;
      return dayStr;
    } catch (_) {
      return dayStr;
    }
  })();
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-4" }, showChildcareTip && /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl border border-[#C5D4A8] bg-gradient-to-r from-[#E8EFD9] via-white to-[#F3F6EB] p-3.5 flex items-start gap-3 shadow-sm" }, /* @__PURE__ */ React.createElement("div", { className: "w-10 h-10 rounded-xl bg-[#D4E0B8] text-[#5C6B3A] flex items-center justify-center shrink-0 text-lg" }, "\u{1F4A1}"), /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-w-0" }, /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-[#3D4828]" }, lang === "zh" ? "\u5152\u7AE5\u7167\u9867\u63D0\u793A" : "Childcare Guide & Tips"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-[#6B7D4A] mt-0.5 leading-relaxed" }, lang === "zh" ? "\u8A18\u9304\u9935\u98DF\u3001\u6392\u6CC4\u3001\u7761\u7720\u8207\u751F\u9577\u3002\u5982\u9700\u67E5\u770B\u8A73\u7D30\u64CD\u4F5C\u6307\u5F15\uFF0C\u53EF\u524D\u5F80\u300C\u8A2D\u5B9A \u2192 \u4F7F\u7528\u8AAA\u660E\u300D\u91CD\u65B0\u958B\u555F\u5C0E\u89BD\u3002" : "Track meals, excretion, sleep, and growth. You can revisit the step-by-step walkthrough in Settings anytime."), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        if (onGoToSettings) onGoToSettings();
        else onBack();
      },
      className: "mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#5C6B3A] hover:text-[#3D4828] underline underline-offset-2"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Settings", className: "w-3.5 h-3.5" }),
    /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u524D\u5F80\u8A2D\u5B9A\u67E5\u770B\u5152\u7AE5\u5C0E\u89BD" : "Go to Settings for guides")
  )), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: onDismissChildcareTip,
      className: "text-slate-400 hover:text-slate-600 min-h-[44px] min-w-[44px] flex items-center justify-center -mr-1 -mt-1",
      "aria-label": "Dismiss"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" })
  )), /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl border border-[#C5D4A8] bg-gradient-to-br from-[#E8EFD9] via-[#F3F6EB] to-white p-4 shadow-sm" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2 mb-3" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onBack, className: "text-xs font-semibold text-[#5C6B3A] bg-white border border-[#C5D4A8] px-3 py-1.5 rounded-xl flex items-center gap-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "ArrowLeft", className: "w-3.5 h-3.5" }), t.babyBack || t.back), /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5" }, /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-bold uppercase tracking-wide text-[#6B7D4A]" }, t.babyCare), /* @__PURE__ */ React.createElement("span", { className: "text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-[#D4E0B8] text-[#5C6B3A] border border-[#C5D4A8]" }, memberAge != null ? isOlder ? lang === "zh" ? "4\u201319 \u6B72\u6A21\u5F0F" : "Ages 4\u201319" : lang === "zh" ? "0\u20133 \u6B72\u6A21\u5F0F" : "Ages 0\u20133" : lang === "zh" ? "\u901A\u7528\u6A21\u5F0F" : "General"))), /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-3" }, /* @__PURE__ */ React.createElement("div", { className: `w-12 h-12 rounded-2xl flex items-center justify-center text-xl shadow-sm ${member.avatarBg || "bg-[#C5D4A8]"}` }, member.avatarEmoji || (isOlder ? "\u{1F9D1}" : "\u{1F476}")), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2 flex-wrap" }, /* @__PURE__ */ React.createElement("h2", { className: "font-bold text-slate-800 text-base truncate" }, member.name), /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#C5D4A8] text-[#5C6B3A]" }, previewText)), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-[#6B7D4A]" }, t.babyCareSub, formatMemberAgeLabel(member, lang) ? ` \xB7 ${formatMemberAgeLabel(member, lang)}` : "")))), babyMembers.length >= 2 && /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 overflow-x-auto no-scrollbar pb-0.5" }, babyMembers.map((m) => {
    const sel = m.id === member.id;
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: m.id,
        type: "button",
        onClick: () => onSelectMember && onSelectMember(m.id),
        className: `shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-full text-xs font-semibold border transition ${sel ? "bg-[#7A8F58] text-white border-[#7A8F58] shadow-sm" : "bg-white text-[#5C6B3A] border-[#C5D4A8] hover:bg-[#E8EFD9]"}`
      },
      /* @__PURE__ */ React.createElement("span", { className: `w-6 h-6 rounded-full flex items-center justify-center text-sm ${m.avatarBg || "bg-[#C5D4A8]"}` }, m.avatarEmoji || "\u{1F476}"),
      /* @__PURE__ */ React.createElement("span", { className: "max-w-[88px] truncate" }, m.name)
    );
  })), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 bg-white rounded-2xl border border-[#C5D4A8] p-1.5 shadow-sm" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setViewMode("day"),
      className: `flex-1 py-2 text-xs font-bold rounded-xl transition ${viewMode === "day" ? "bg-[#7A8F58] text-white shadow-sm" : "text-[#5C6B3A] hover:bg-[#F3F6EB]"}`
    },
    t.childcareDayView || (lang === "zh" ? "\u7576\u65E5\u6AA2\u8996" : "Day View")
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setViewMode("history"),
      className: `flex-1 py-2 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 ${viewMode === "history" ? "bg-[#7A8F58] text-white shadow-sm" : "text-[#5C6B3A] hover:bg-[#F3F6EB]"}`
    },
    /* @__PURE__ */ React.createElement("span", null, t.childcareHistory || (lang === "zh" ? "\u5168\u90E8\u6B77\u7A0B" : "All History")),
    /* @__PURE__ */ React.createElement("span", { className: `text-[10px] px-1.5 py-0.2 rounded-full ${viewMode === "history" ? "bg-white/20 text-white" : "bg-[#E8EFD9] text-[#5C6B3A]"}` }, memberEvents.length)
  )), viewMode === "day" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl border border-[#C5D4A8] px-4 py-3 shadow-sm flex items-center justify-between gap-2" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-[#6B7D4A]" }, lang === "zh" ? "日視圖" : "Day view"), /* @__PURE__ */ React.createElement("p", { className: "text-sm font-bold text-[#3D4828]" }, lang === "zh" ? "今日" : "Today", " · ", getLocalDateString())), /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-semibold text-[#5C6B3A] bg-[#F3F6EB] px-2.5 py-1 rounded-full" }, lang === "zh" ? "僅顯示今天" : "Today only")), /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl border border-[#C5D4A8] bg-white p-3 shadow-sm" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-[#6B7D4A] mb-2" }, t.babySummaryStrip), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 sm:grid-cols-4 gap-2" }, /* @__PURE__ */ React.createElement("div", { className: "rounded-xl bg-[#E8EFD9] border border-[#C5D4A8] p-2.5 text-center" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-[#6B7D4A] font-semibold" }, isOlder ? lang === "zh" ? "\u6B63\u9910/\u9EDE\u5FC3" : "Meals/Snacks" : t.babyFeeds), /* @__PURE__ */ React.createElement("p", { className: "text-lg font-bold text-[#3D4828]" }, feedCount)), /* @__PURE__ */ React.createElement("div", { className: "rounded-xl bg-[#E8EFD9] border border-[#C5D4A8] p-2.5 text-center" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-[#6B7D4A] font-semibold" }, isOlder ? lang === "zh" ? "\u98F2\u6C34\u91CF" : "Water" : lang === "zh" ? "\u5976\u91CF / \u98F2\u6C34" : "Milk / Water"), /* @__PURE__ */ React.createElement("p", { className: "text-sm font-bold text-[#3D4828] truncate" }, isOlder ? totalWaterMl ? totalWaterMl + " ml" : "\u2014" : [
    totalMilkMl ? (lang === "zh" ? "\u5976 " : "milk ") + totalMilkMl + " ml" : null,
    totalWaterMl ? (lang === "zh" ? "\u6C34 " : "H\u2082O ") + totalWaterMl + " ml" : null
  ].filter(Boolean).join(" \xB7 ") || "\u2014")), /* @__PURE__ */ React.createElement("div", { className: "rounded-xl bg-sky-50 border border-sky-100 p-2.5 text-center" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-sky-600 font-semibold" }, isOlder ? lang === "zh" ? "\u5C0F\u4FBF / \u5927\u4FBF" : "Urine / Stool" : t.babyWetCount + " / " + t.babyDirtyCount), /* @__PURE__ */ React.createElement("p", { className: "text-lg font-bold text-sky-900" }, wetCount, " / ", dirtyCount)), /* @__PURE__ */ React.createElement("div", { className: "rounded-xl bg-indigo-50 border border-indigo-100 p-2.5 text-center" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-indigo-700 font-semibold" }, lang === "zh" ? "\u4ECA\u65E5\u7761\u7720" : "Day Sleep"), /* @__PURE__ */ React.createElement("p", { className: "text-sm font-bold text-indigo-900 font-mono" }, sleepDurationLabel, !isOlder && lastFeedLabel && lastFeedLabel !== "\u2014" ? /* @__PURE__ */ React.createElement("span", { className: "block text-[10px] font-semibold text-indigo-600/80 mt-0.5" }, lang === "zh" ? "\u4E0A\u6B21\u9935\u98DF " : "Last feed ", lastFeedLabel) : null)))), /* @__PURE__ */ React.createElement("div", { className: "space-y-1.5" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-[#6B7D4A] px-0.5" }, t.babyQuickTemplates), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5" }, isOlder ? [
    ["breakfast", lang === "zh" ? "\u65E9\u9910" : "Breakfast"],
    ["lunch", lang === "zh" ? "\u5348\u9910" : "Lunch"],
    ["dinner", lang === "zh" ? "\u665A\u9910" : "Dinner"],
    ["snack", lang === "zh" ? "\u5C0F\u98DF" : "Snack"],
    ["water250", lang === "zh" ? "\u98F2\u6C34 250ml" : "Water 250ml"],
    ["water500", lang === "zh" ? "\u98F2\u6C34 500ml" : "Water 500ml"],
    ["wet", lang === "zh" ? "\u5C0F\u4FBF" : "Urine"],
    ["dirty", lang === "zh" ? "\u5927\u4FBF" : "Stool"],
    ["both", lang === "zh" ? "\u5927\u5C0F\u4FBF" : "Urine + Stool"],
    ["nap", t.babyTplSleepNap]
  ].map(([k, lab]) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: k,
      type: "button",
      onClick: () => applyTemplate(k),
      className: "text-[11px] font-semibold px-2.5 py-1.5 rounded-full bg-white border border-[#C5D4A8] text-[#4A5730] hover:bg-[#E8EFD9] transition"
    },
    lab
  )) : [
    ["f120", t.babyTplFormula120],
    ["f150", t.babyTplFormula150],
    ["b15", t.babyTplBreast15],
    ["bboth", t.babyTplBreastBoth],
    ["solid", t.babyTplSolid],
    ["wet", t.babyTplNappyWet],
    ["dirty", t.babyTplNappyDirty],
    ["both", t.babyTplNappyBoth],
    ["nap", t.babyTplSleepNap]
  ].map(([k, lab]) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: k,
      type: "button",
      onClick: () => applyTemplate(k),
      className: "text-[11px] font-semibold px-2.5 py-1.5 rounded-full bg-white border border-[#C5D4A8] text-[#4A5730] hover:bg-[#E8EFD9] transition"
    },
    lab
  )))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-2 text-[10px] font-semibold text-slate-600" }, /* @__PURE__ */ React.createElement("span", { className: "inline-flex items-center gap-1" }, /* @__PURE__ */ React.createElement("span", { className: "w-2.5 h-2.5 rounded-full bg-[#8B9E6B]" }), t.babyLegendFeed), /* @__PURE__ */ React.createElement("span", { className: "inline-flex items-center gap-1" }, /* @__PURE__ */ React.createElement("span", { className: "w-2.5 h-2.5 rounded-full bg-sky-400" }), t.babyLegendWet), /* @__PURE__ */ React.createElement("span", { className: "inline-flex items-center gap-1" }, /* @__PURE__ */ React.createElement("span", { className: "w-2.5 h-2.5 rounded-full bg-amber-400" }), t.babyLegendDirty), /* @__PURE__ */ React.createElement("span", { className: "inline-flex items-center gap-1" }, /* @__PURE__ */ React.createElement("span", { className: "w-2.5 h-2.5 rounded-full bg-violet-400" }), t.babyLegendBoth), /* @__PURE__ */ React.createElement("span", { className: "inline-flex items-center gap-1" }, /* @__PURE__ */ React.createElement("span", { className: "w-2.5 h-2.5 rounded-full bg-indigo-400" }), t.babyLegendSleep), /* @__PURE__ */ React.createElement("span", { className: "inline-flex items-center gap-1" }, /* @__PURE__ */ React.createElement("span", { className: "w-2.5 h-2.5 rounded-full bg-emerald-500" }), t.babyLegendGrowth)), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-2" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openCreate("feed"), className: "min-h-[44px] bg-[#A8C686] hover:bg-[#8B9E6B] text-[#3D4828] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm border border-[#8B9E6B]" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }), isOlder ? t.babyAddFeed : t.babyAddFeedBaby || t.babyAddFeed), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openCreate("nappy"), className: "min-h-[44px] bg-[#B8D4E8] hover:bg-[#9BBFD9] text-[#2F4A5C] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm border border-[#8FB4CC]" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }), isOlder ? t.babyAddNappy : t.babyAddNappyBaby || t.babyAddNappy), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openCreate("sleep"), className: "min-h-[44px] bg-[#C5B8E0] hover:bg-[#B0A0D4] text-[#3D3560] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm border border-[#A898C8]" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }), t.babyAddSleep), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openCreate("growth"), className: "min-h-[44px] bg-[#E8C9A0] hover:bg-[#D4B48A] text-[#5C4520] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm border border-[#C9A87A]" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }), t.babyAddGrowth)), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl border border-[#C5D4A8] p-4 shadow-sm" }, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-slate-800 mb-3 flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Activity", className: "w-4 h-4 text-[#8B9E6B]" }), lang === "zh" ? "\u7576\u65E5\u6642\u9593\u8EF8" : "Day timeline", " (", dayEvents.length, ")"), /* @__PURE__ */ React.createElement(
    TimelineList,
    {
      theme: "matcha",
      order: "asc",
      items: mapChildcareEventsToTimelineItems(dayEvents, { lang, age: memberAge, onOpen: setDetail }),
      empty: /* @__PURE__ */ React.createElement("div", { className: "text-center py-8 space-y-2 anim-fade-up" }, /* @__PURE__ */ React.createElement("div", { className: "text-3xl" }, isOlder ? "\u{1F37D}\uFE0F" : "\u{1F37C}"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 font-medium" }, t.babyNoEvents))
    }
  ))) : (
    /* All History List View with Search & Filters */
    /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl border border-[#C5D4A8] p-4 shadow-sm space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2 flex-wrap" }, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-slate-800 flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Clock", className: "w-4 h-4 text-[#8B9E6B]" }), t.childcareHistory || (lang === "zh" ? "\u5168\u90E8\u6B77\u53F2\u7D00\u9304" : "All Historical Logs")), /* @__PURE__ */ React.createElement("span", { className: "text-xs font-semibold text-[#5C6B3A]" }, filteredHistoryEvents.length, " / ", allSortedEvents.length, " ", lang === "zh" ? "\u7B46\u7D00\u9304" : "logs")), /* @__PURE__ */ React.createElement("div", { className: "relative" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: historySearch,
        onChange: (e) => setHistorySearch(e.target.value),
        placeholder: lang === "zh" ? "\u641C\u5C0B\u95DC\u9375\u5B57\u3001\u98DF\u7269\u3001\u6392\u6CC4\u75C7\u72C0\u5099\u8A3B..." : "Search logs, meals, excretion tags...",
        className: "w-full bg-[#FBFDF8] border border-[#C5D4A8] rounded-xl px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[#8B9E6B]"
      }
    ), historySearch && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setHistorySearch(""), className: "absolute right-2.5 top-2 text-slate-400" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-3.5 h-3.5" }))), /* @__PURE__ */ React.createElement("div", { className: "flex gap-1.5 overflow-x-auto no-scrollbar pb-1" }, [
      ["all", lang === "zh" ? "\u5168\u90E8" : "All"],
      ["feed", isOlder ? lang === "zh" ? "\u98F2\u98DF/\u6C34\u5206" : "Meals/Drinks" : lang === "zh" ? "\u9935\u54FA" : "Feeds"],
      ["nappy", isOlder ? lang === "zh" ? "\u6392\u6CC4" : "Excretion" : lang === "zh" ? "\u63DB\u7247" : "Nappies"],
      ["sleep", lang === "zh" ? "\u7761\u7720" : "Sleep"],
      ["growth", lang === "zh" ? "\u751F\u9577" : "Growth"]
    ].map(([fKey, fLab]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: fKey,
        type: "button",
        onClick: () => setHistoryFilter(fKey),
        className: `px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition ${historyFilter === fKey ? "bg-[#7A8F58] text-white shadow-sm" : "bg-[#F3F6EB] text-[#5C6B3A] hover:bg-[#E8EFD9]"}`
      },
      fLab
    ))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap items-end gap-2" }, /* @__PURE__ */ React.createElement("label", { className: "text-[11px] font-semibold text-slate-600 block flex-1 min-w-[10rem]" }, lang === "zh" ? "按日篩選" : "Filter by day", /* @__PURE__ */ React.createElement("input", { type: "date", value: histDate, onChange: (e) => setHistDate(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm bg-white" })), histDate && /* @__PURE__ */ React.createElement("button", { type: "button", className: "text-[11px] font-semibold text-[#5C6B3A] underline mb-2", onClick: () => setHistDate("") }, lang === "zh" ? "清除" : "Clear")), /* @__PURE__ */ React.createElement("div", { className: "max-h-[70vh] overflow-y-auto pr-1 space-y-4" }, (historyGroupedByMonth.length ? historyGroupedByMonth : [{ ym: "", events: filteredHistoryEvents }]).map((g) => /* @__PURE__ */ React.createElement("div", { key: g.ym || "all", className: "space-y-2" }, g.ym ? /* @__PURE__ */ React.createElement("p", { className: "text-[11px] font-bold uppercase tracking-wide text-slate-400 sticky top-0 bg-white/90 py-1" }, g.ym) : null, /* @__PURE__ */ React.createElement(
      TimelineList,
      {
        theme: "matcha",
        order: "desc",
        items: mapChildcareEventsToTimelineItems(g.events, { lang, age: memberAge, onOpen: setDetail, timeMode: "datetime" }),
        empty: /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic py-6 text-center" }, historySearch || historyFilter !== "all" || histDate ? lang === "zh" ? "\u6C92\u6709\u7B26\u5408\u7BE9\u9078\u689D\u4EF6\u7684\u7D00\u9304" : "No matching records found" : lang === "zh" ? "\u5C1A\u672A\u6709\u4EFB\u4F55\u7D00\u9304" : "No records yet")
      }
    )))))
  ), growthRecords.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl border border-[#C5D4A8] bg-white p-4 shadow-sm space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2" }, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-[#3D4828] flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Activity", className: "w-4 h-4 text-[#8B9E6B]" }), t.babyGrowth), /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold text-[#6B7D4A]" }, growthRecords.length, " ", lang === "zh" ? "\u7B46" : "entries")), growthChart && growthChart.length >= 2 && /* @__PURE__ */ React.createElement("div", { className: "rounded-xl bg-[#F3F6EB] border border-[#C5D4A8] p-3" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold text-[#6B7D4A] mb-2" }, lang === "zh" ? "\u9AD4\u91CD\u8DA8\u52E2 (kg)" : "Weight trend (kg)"), /* @__PURE__ */ React.createElement("div", { className: "flex items-end gap-1 h-20" }, growthChart.map((pt) => /* @__PURE__ */ React.createElement("div", { key: pt.id, className: "flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0" }, /* @__PURE__ */ React.createElement("span", { className: "text-[9px] font-mono font-bold text-[#5C6B3A] truncate w-full text-center" }, pt.weight), /* @__PURE__ */ React.createElement("div", { className: "w-full max-w-[28px] mx-auto rounded-t-md bg-[#7A8F58]", style: { height: Math.max(8, pt.pct) + "%" }, title: String(pt.weight) })))), /* @__PURE__ */ React.createElement("div", { className: "flex justify-between mt-1 text-[9px] text-slate-400 font-mono" }, /* @__PURE__ */ React.createElement("span", null, growthChart[0].at ? getLocalDateString(growthChart[0].at) : ""), /* @__PURE__ */ React.createElement("span", null, growthChart[growthChart.length - 1].at ? getLocalDateString(growthChart[growthChart.length - 1].at) : ""))), /* @__PURE__ */ React.createElement("div", { className: "overflow-x-auto" }, /* @__PURE__ */ React.createElement("table", { className: "w-full text-xs text-left" }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", { className: "text-[10px] uppercase tracking-wide text-[#6B7D4A] border-b border-[#C5D4A8]" }, /* @__PURE__ */ React.createElement("th", { className: "py-1.5 pr-2 font-bold" }, lang === "zh" ? "\u65E5\u671F" : "Date"), /* @__PURE__ */ React.createElement("th", { className: "py-1.5 pr-2 font-bold" }, t.babyWeightKg), /* @__PURE__ */ React.createElement("th", { className: "py-1.5 pr-2 font-bold" }, t.babyHeightCm), !isOlder && /* @__PURE__ */ React.createElement("th", { className: "py-1.5 font-bold" }, t.babyHeadCm))), /* @__PURE__ */ React.createElement("tbody", null, [...growthRecords].reverse().map((g) => /* @__PURE__ */ React.createElement("tr", { key: g.id, className: "border-b border-[#E8EFD9] last:border-0" }, /* @__PURE__ */ React.createElement("td", { className: "py-2 pr-2 font-mono text-slate-600 whitespace-nowrap" }, g.at ? getLocalDateString(g.at) : "\u2014"), /* @__PURE__ */ React.createElement("td", { className: "py-2 pr-2 font-semibold text-[#3D4828]" }, g.weightKg != null ? g.weightKg : "\u2014"), /* @__PURE__ */ React.createElement("td", { className: "py-2 pr-2 text-slate-700" }, g.heightCm != null ? g.heightCm : "\u2014"), !isOlder && /* @__PURE__ */ React.createElement("td", { className: "py-2 text-slate-700" }, g.headCm != null ? g.headCm : "\u2014"))))))), detail && /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/40 p-3", onClick: () => setDetail(null) }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl w-full max-w-md p-5 space-y-3 shadow-xl border border-[#C5D4A8]", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm" }, t.babyDetail), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setDetail(null), className: "p-2 text-slate-400" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" }))), /* @__PURE__ */ React.createElement("p", { className: "text-sm font-semibold text-slate-800" }, formatBabyEventTitle(detail, lang, memberAge)), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, detail.at ? new Date(detail.at).toLocaleString() : ""), (detail.statusTags || []).length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1" }, detail.statusTags.map((tg) => /* @__PURE__ */ React.createElement("span", { key: tg, className: "text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-100" }, tg))), detail.notes && /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-600 italic" }, detail.notes), (detail.images && detail.images.length ? detail.images : detail.image ? [detail.image] : []).length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-2 pt-1" }, (detail.images && detail.images.length ? detail.images : [detail.image]).filter(Boolean).map((src, i) => /* @__PURE__ */ React.createElement("img", { key: i, src, alt: "", className: "h-20 w-20 object-cover rounded-lg border border-[#C5D4A8]", onClick: () => typeof onPreviewImage === "function" && onPreviewImage(src) }))), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 pt-2" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openEdit(detail), className: "flex-1 min-h-[44px] bg-[#7A8F58] text-white text-xs font-semibold rounded-xl" }, t.babyEditEvent), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => {
    onDelete(detail.id);
    setDetail(null);
  }, className: "min-h-[44px] px-4 bg-sakura-50 text-sakura-600 border border-sakura-100 text-xs font-semibold rounded-xl" }, t.babyDeleteEvent)))), formOpen && /* @__PURE__ */ React.createElement(
    BabyEventForm,
    {
      type: formOpen,
      memberId: member.id,
      memberAge,
      initial: editing,
      onClose: () => {
        setFormOpen(null);
        setEditing(null);
      },
      onSave: (ev) => {
        onSave(ev);
        setFormOpen(null);
        setEditing(null);
      },
      t,
      lang
    }
  ));
}
function BabyEventForm({ type, memberId, memberAge, initial, onClose, onSave, t, lang }) {
  const isOlder = memberAge != null && memberAge >= 4;
  const PRESET_NAPPY_TAGS = isOlder ? lang === "zh" ? ["\u6392\u4FBF\u6B63\u5E38", "\u8179\u7009/\u6C34\u6A23", "\u4FBF\u79D8/\u4E7E\u786C", "\u6392\u5C3F\u6B63\u5E38", "\u983B\u5C3F", "\u5C3F\u8272\u504F\u6DF1", "\u8179\u8139", "\u6D88\u5316\u4E0D\u826F"] : ["Normal stool", "Diarrhea", "Constipated", "Normal urine", "Frequent urination", "Dark urine", "Bloating", "Indigestion"] : lang === "zh" ? ["\u6B63\u5E38", "\u8EDF\u4FBF", "\u786C\u4FBF", "\u6C34\u6A23", "\u9ECF\u6DB2", "\u7DA0\u8272", "\u9EC3\u8272", "\u5E36\u8840\u7D72", "\u81ED\u5473\u91CD", "\u7D05\u75B9", "\u91CF\u5C11", "\u91CF\u591A"] : ["Normal", "Soft", "Hard", "Watery", "Mucus", "Green", "Yellow", "Blood-tinged", "Strong odour", "Rash", "Small amount", "Large amount"];
  const nowLocal = toDatetimeLocalValue(initial && initial.at ? initial.at : null);
  const [atLocal, setAtLocal] = useState(nowLocal);
  const [feedKind, setFeedKind] = useState(initial && initial.feedKind || (isOlder ? "breakfast" : "formula"));
  const [calories, setCalories] = useState(initial && initial.calories != null ? String(initial.calories) : "");
  const [amountMl, setAmountMl] = useState(initial && initial.amountMl != null ? String(initial.amountMl) : "");
  const [durationMin, setDurationMin] = useState(initial && initial.durationMin != null ? String(initial.durationMin) : "");
  const [foodNote, setFoodNote] = useState(initial && initial.foodNote || "");
  const [side, setSide] = useState(initial && initial.side || "");
  const [wet, setWet] = useState(initial ? !!initial.wet : true);
  const [dirty, setDirty] = useState(initial ? !!initial.dirty : false);
  const [statusTags, setStatusTags] = useState(() => Array.isArray(initial && initial.statusTags) ? [...initial.statusTags] : []);
  const [customTag, setCustomTag] = useState("");
  const [notes, setNotes] = useState(initial && initial.notes || initial && initial.stoolNote || "");
  const [images, setImages] = useState(() => Array.isArray(initial && initial.images) ? initial.images.slice(0, 3) : initial && initial.image ? [initial.image] : []);
  const [sleepStart, setSleepStart] = useState(toDatetimeLocalValue(initial && initial.sleepStart ? initial.sleepStart : null));
  const [sleepEnd, setSleepEnd] = useState(toDatetimeLocalValue(initial && initial.sleepEnd ? initial.sleepEnd : null));
  const [weightKg, setWeightKg] = useState(initial && initial.weightKg != null ? String(initial.weightKg) : "");
  const [heightCm, setHeightCm] = useState(initial && initial.heightCm != null ? String(initial.heightCm) : "");
  const [headCm, setHeadCm] = useState(initial && initial.headCm != null ? String(initial.headCm) : "");
  const toggleTag = (tag) => {
    setStatusTags((prev) => prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]);
  };
  const addCustomTag = () => {
    const tag = customTag.trim();
    if (!tag) return;
    setStatusTags((prev) => prev.includes(tag) ? prev : [...prev, tag]);
    setCustomTag("");
  };
  const submit = (e) => {
    e.preventDefault();
    let atIso = (/* @__PURE__ */ new Date()).toISOString();
    try {
      if (atLocal) {
        const d = new Date(atLocal);
        if (!isNaN(d.getTime())) atIso = d.toISOString();
      }
    } catch (_) {
    }
    const base = {
      id: initial && initial.id,
      memberId,
      type,
      at: atIso,
      notes: notes.trim() || void 0
    };
    if (type === "feed") {
      onSave({
        ...base,
        feedKind,
        calories: calories !== "" ? Number(calories) : void 0,
        amountMl: amountMl !== "" ? Number(amountMl) : void 0,
        durationMin: durationMin !== "" ? Number(durationMin) : void 0,
        foodNote: foodNote.trim() || void 0,
        side: side || void 0
      });
    } else if (type === "nappy") {
      onSave({
        ...base,
        wet: !!wet,
        dirty: !!dirty,
        statusTags: statusTags.length ? statusTags : void 0,
        images: images && images.length ? images.slice(0, 3) : void 0,
        image: images && images[0] ? images[0] : void 0
      });
    } else if (type === "sleep") {
      let ss = atIso, se = atIso;
      try {
        if (sleepStart) {
          const d = new Date(sleepStart);
          if (!isNaN(d.getTime())) ss = d.toISOString();
        }
        if (sleepEnd) {
          const d = new Date(sleepEnd);
          if (!isNaN(d.getTime())) se = d.toISOString();
        }
      } catch (_) {
      }
      onSave({ ...base, at: se, sleepStart: ss, sleepEnd: se });
    } else if (type === "growth") {
      onSave({
        ...base,
        weightKg: weightKg !== "" ? Number(weightKg) : void 0,
        heightCm: heightCm !== "" ? Number(heightCm) : void 0,
        headCm: headCm !== "" ? Number(headCm) : void 0
      });
    }
  };
  const title = type === "feed" ? isOlder ? t.babyAddFeed : t.babyAddFeedBaby || t.babyAddFeed : type === "nappy" ? isOlder ? t.babyAddNappy : t.babyAddNappyBaby || t.babyAddNappy : type === "sleep" ? t.babyAddSleep : t.babyAddGrowth;
  const sel = "bg-[#7A8F58] text-white border-[#7A8F58]";
  const unsel = "bg-white text-slate-600 border-[#C5D4A8]";
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40 p-3", onClick: onClose }, /* @__PURE__ */ React.createElement("form", { onSubmit: submit, className: "bg-white rounded-2xl w-full max-w-md p-5 space-y-3 shadow-xl border border-[#C5D4A8] max-h-[90vh] overflow-y-auto", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm" }, title), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "p-2 text-slate-400" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" }))), type !== "sleep" && /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyEventTime, /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: atLocal, onChange: (e) => setAtLocal(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", required: true })), type === "feed" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-slate-600 mb-1.5" }, t.babyFeedKind), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5" }, isOlder ? [
    ["breakfast", lang === "zh" ? "\u65E9\u9910" : "Breakfast"],
    ["lunch", lang === "zh" ? "\u5348\u9910" : "Lunch"],
    ["dinner", lang === "zh" ? "\u665A\u9910" : "Dinner"],
    ["snack", lang === "zh" ? "\u9EDE\u5FC3/\u5C0F\u98DF" : "Snack"],
    ["water", lang === "zh" ? "\u98F2\u6C34/\u6C34\u5206" : "Water/Drink"],
    ["other", lang === "zh" ? "\u5176\u4ED6" : "Other"]
  ].map(([k, lab]) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: k,
      type: "button",
      onClick: () => setFeedKind(k),
      className: `px-2.5 py-1.5 rounded-full text-[11px] font-semibold border ${feedKind === k ? sel : unsel}`
    },
    lab
  )) : [
    ["breast", t.babyBreast],
    ["formula", t.babyFormula],
    ["solid", t.babySolid],
    ["mixed", t.babyMixed],
    ["other", t.babyOther]
  ].map(([k, lab]) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: k,
      type: "button",
      onClick: () => setFeedKind(k),
      className: `px-2.5 py-1.5 rounded-full text-[11px] font-semibold border ${feedKind === k ? sel : unsel}`
    },
    lab
  )))), isOlder && feedKind !== "water" && /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.caloriesLabel || (lang === "zh" ? "\u5361\u8DEF\u91CC (kcal)" : "Calories (kcal)"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", step: "1", value: calories, onChange: (e) => setCalories(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: "e.g. 450" })), !isOlder && (feedKind === "formula" || feedKind === "mixed" || feedKind === "other") || isOlder && (feedKind === "water" || feedKind === "other") ? /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyAmountMl || (lang === "zh" ? "\u651D\u53D6\u91CF/\u98F2\u6C34\u91CF (ml)" : "Amount (ml)"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", step: "1", value: amountMl, onChange: (e) => setAmountMl(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: "250" })) : null, !isOlder && (feedKind === "breast" || feedKind === "mixed") && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyDurationMin, /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", step: "1", value: durationMin, onChange: (e) => setDurationMin(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: "15" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-slate-600 mb-1.5" }, t.babySide), /* @__PURE__ */ React.createElement("div", { className: "flex gap-1.5" }, [["L", t.babySideL], ["R", t.babySideR], ["both", t.babySideBoth]].map(([k, lab]) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: k,
      type: "button",
      onClick: () => setSide(k),
      className: `px-3 py-1.5 rounded-full text-[11px] font-semibold border ${side === k ? sel : unsel}`
    },
    lab
  ))))), /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyFoodNote, /* @__PURE__ */ React.createElement("input", { type: "text", value: foodNote, onChange: (e) => setFoodNote(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: lang === "zh" ? "\u98DF\u7269\u5167\u5BB9\u3001\u6C34\u5206\u6216\u5099\u8A3B" : "Food details, drink type, or notes" }))), type === "nappy" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "flex gap-2" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setWet((v) => !v),
      className: `flex-1 min-h-[44px] rounded-xl text-xs font-semibold border transition ${wet ? "bg-[#B8D4E8] text-[#2F4A5C] border-[#8FB4CC] ring-2 ring-[#B8D4E8]/80" : unsel}`
    },
    isOlder ? lang === "zh" ? "\u5C0F\u4FBF (Urine)" : "Urine" : t.babyWet
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setDirty((v) => !v),
      className: `flex-1 min-h-[44px] rounded-xl text-xs font-semibold border transition ${dirty ? "bg-[#E8C9A0] text-[#5C4520] border-[#C9A87A] ring-2 ring-[#E8C9A0]/80" : unsel}`
    },
    isOlder ? lang === "zh" ? "\u5927\u4FBF (Stool)" : "Stool" : t.babyDirty
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-slate-600 mb-1" }, isOlder ? lang === "zh" ? "\u6392\u6CC4 / \u6D88\u5316\u72C0\u614B" : "Status & Symptoms" : t.babyNappyStatus), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 mb-2" }, PRESET_NAPPY_TAGS.map((tag) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: tag,
      type: "button",
      onClick: () => toggleTag(tag),
      className: `px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition ${statusTags.includes(tag) ? "bg-[#7A8F58] text-white border-[#7A8F58]" : "bg-white text-slate-600 border-[#C5D4A8] hover:bg-[#E8EFD9]"}`
    },
    tag
  )), statusTags.filter((tg) => !PRESET_NAPPY_TAGS.includes(tg)).map((tag) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: tag,
      type: "button",
      onClick: () => toggleTag(tag),
      className: "px-2.5 py-1.5 rounded-full text-[11px] font-semibold border bg-[#7A8F58] text-white border-[#7A8F58]"
    },
    tag,
    " \xD7"
  ))), /* @__PURE__ */ React.createElement("div", { className: "flex gap-1.5" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      value: customTag,
      onChange: (e) => setCustomTag(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addCustomTag();
        }
      },
      className: "flex-1 border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm",
      placeholder: t.babyCustomTag
    }
  ), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: addCustomTag, className: "min-h-[40px] px-3 rounded-xl bg-[#E8EFD9] text-[#5C6B3A] border border-[#C5D4A8] text-xs font-semibold" }, t.babyAddTag)))), type === "sleep" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babySleepStart, /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: sleepStart, onChange: (e) => setSleepStart(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", required: true })), /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babySleepEnd, /* @__PURE__ */ React.createElement("input", { type: "datetime-local", value: sleepEnd, onChange: (e) => setSleepEnd(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", required: true }))), type === "growth" && /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 gap-2" }, /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyWeightKg, /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", step: "0.01", value: weightKg, onChange: (e) => setWeightKg(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: "e.g. 24.5" })), /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyHeightCm, /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", step: "0.1", value: heightCm, onChange: (e) => setHeightCm(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: "e.g. 125" })), !isOlder && /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, t.babyHeadCm, /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", step: "0.1", value: headCm, onChange: (e) => setHeadCm(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm", placeholder: "e.g. 48" }))), /* @__PURE__ */ React.createElement("label", { className: "block text-xs font-semibold text-slate-600" }, lang === "zh" ? "\u5099\u8A3B" : "Notes", /* @__PURE__ */ React.createElement("input", { type: "text", value: notes, onChange: (e) => setNotes(e.target.value), className: "mt-1 w-full border border-[#C5D4A8] rounded-xl px-3 py-2 text-sm" })), /* @__PURE__ */ React.createElement("button", { type: "submit", className: "w-full min-h-[44px] bg-[#7A8F58] hover:bg-[#5C6B3A] text-white font-semibold text-sm rounded-xl" }, t.babySaveEvent)));
}
function FamilyOverview({ family, cases, medicines, logs, babyEvents, lastDataModified, onOpenMember, onOpenAddMember, onRecordIntake, onSkipMed, onDoseAction, formatTemp, t, lang }) {
  const todayStr = getLocalDateString();
  if (!family || family.length === 0) {
    return /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl p-10 border border-sakura-100 text-center space-y-5 shadow-sm my-6" }, /* @__PURE__ */ React.createElement("div", { className: "w-20 h-20 bg-sakura-50 text-sakura-400 rounded-full flex items-center justify-center mx-auto shadow-inner text-3xl" }, "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-lg" }, t.noMembersYet), /* @__PURE__ */ React.createElement("p", { className: "text-sm text-slate-500 max-w-sm mx-auto mt-2" }, t.noMembersDesc)), /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddMember, className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-5 py-3 rounded-2xl text-sm inline-flex items-center gap-2 shadow-sm" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }), t.addMember));
  }
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-5" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", { className: "text-lg font-bold text-slate-800" }, lang === "zh" ? "\u5BB6\u5EAD\u7E3D\u89BD" : "Family overview"), lastDataModified && /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-400 font-mono mt-0.5" }, (lang === "zh" ? "\u6700\u5F8C\u66F4\u65B0 " : "Last updated "), formatLastModified(lastDataModified)), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, lang === "zh" ? "\u9EDE\u9078\u6210\u54E1\u5361\u7247\u9032\u5165\u500B\u4EBA\u7167\u9867\u9801" : "Tap a member card to open their care page")), /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddMember, className: "bg-sakura-400 hover:bg-sakura-500 text-white text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1 shadow-sm" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }), t.addMember)), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch" }, [...family].map((mem) => {
    const mCases = cases.filter((c) => c.memberId === mem.id);
    const active = mCases.filter((c) => c.status === "Active");
    const caseIds = mCases.map((c) => c.id);
    const meds = medicines.filter((m) => caseIds.includes(m.caseId) && !m.archived && !isMedInactive(m, todayStr) && (() => { const cs = (cases || []).find((c) => c.id === m.caseId); return !cs || cs.status === "Active"; })());
    const pendingSlots = [];
    meds.forEach((m) => {
      getTodayDoseSlots(m, todayStr).filter((s) => s.status === "pending").forEach((slot) => {
        pendingSlots.push({
          med: m,
          doseKey: slot.doseKey,
          time: slot.time || "",
          isLate: !!slot.isLate,
          isPRN: !!slot.isPRN,
          name: m.name,
          dosage: m.dosage
        });
      });
    });
    const now = nowLocalMins();
    pendingSlots.sort((a, b) => {
      var _a, _b;
      const am = a.time ? (_a = parseDoseMins(a.time)) != null ? _a : 9999 : 9999;
      const bm = b.time ? (_b = parseDoseMins(b.time)) != null ? _b : 9999 : 9999;
      return am - bm;
    });
    const upcoming = pendingSlots.filter((s) => {
      if (!s.time) return true;
      const mins = parseDoseMins(s.time);
      return mins == null || mins >= now;
    });
    const nextMed = upcoming[0] || pendingSlots[0] || null;
    const nextMedTime = nextMed ? nextMed.time || null : null;
    const dueMeds = pendingSlots;
    return {
      mem,
      mCases,
      active,
      caseIds,
      meds,
      dueMeds,
      nextMed,
      nextMedTime,
      hasDueMed: pendingSlots.length > 0,
      activeCount: active.length,
      sortName: (mem.name || "").toLowerCase()
    };
  }).sort((a, b) => {
    if (a.hasDueMed !== b.hasDueMed) return a.hasDueMed ? -1 : 1;
    if (a.hasDueMed && b.hasDueMed) {
      const ta = a.nextMedTime || "99:99";
      const tb = b.nextMedTime || "99:99";
      if (ta !== tb) return ta.localeCompare(tb);
    }
    if (a.activeCount !== b.activeCount) return b.activeCount - a.activeCount;
    return a.sortName.localeCompare(b.sortName, void 0, { sensitivity: "base" });
  }).map(({ mem, active, dueMeds, nextMed }) => {
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: mem.id,
        onClick: () => onOpenMember(mem.id),
        className: `text-left rounded-3xl border p-5 transition relative overflow-hidden h-full min-h-[220px] flex flex-col gap-3 ${dueMeds.length > 0 ? "bg-gradient-to-br from-sakura-50 via-white to-sakura-50/80 border-sakura-300 shadow-md ring-2 ring-sakura-200/80 hover:ring-sakura-300" : "bg-white border-sakura-100 shadow-sm hover:border-sakura-300 hover:shadow-md"}`
      },
      dueMeds.length > 0 && /* @__PURE__ */ React.createElement("span", { className: "absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wide bg-sakura-400 text-white px-2 py-0.5 rounded-full shadow-sm" }, lang === "zh" ? "\u5F85\u670D\u85E5" : "Med due"),
      /* @__PURE__ */ React.createElement("div", { className: `flex items-start gap-3 shrink-0 ${dueMeds.length > 0 ? "pr-14" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: `w-14 h-14 rounded-2xl ${mem.avatarBg || "bg-sakura-300"} flex items-center justify-center text-3xl shadow-sm shrink-0` }, mem.avatarEmoji || "\u{1F9D1}"), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 leading-snug break-words" }, mem.name), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500" }, mem.relation, getMemberAge(mem) != null ? ` \xB7 ${getMemberAge(mem)}` : ""), /* @__PURE__ */ React.createElement("span", { className: `inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${active.length ? "bg-sakura-100 text-sakura-700" : "bg-emerald-50 text-emerald-700"}` }, active.length ? lang === "zh" ? `${active.length} \u500B\u6D3B\u8E8D\u500B\u6848` : `${active.length} active case(s)` : lang === "zh" ? "\u5065\u5EB7" : "Healthy"))),
      /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-h-[3.25rem] flex flex-col justify-start" }, isChildcareMember(mem, babyEvents) ? (() => {
        const sum = getChildcareTodaySummary(mem, babyEvents, lang);
        const lastG = (babyEvents || []).filter((e) => e.memberId === mem.id && e.type === "growth").sort((a, b) => new Date(b.at) - new Date(a.at))[0];
        return /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl p-3 border border-[#C5D4A8] bg-gradient-to-r from-[#E8EFD9] to-[#F3F6EB] space-y-1" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-[#6B7D4A] flex items-center gap-1.5" }, /* @__PURE__ */ React.createElement("span", null, sum.isOlder ? "\u{1F37D}\uFE0F" : "\u{1F37C}"), t.babyCare, /* @__PURE__ */ React.createElement("span", { className: "font-semibold normal-case tracking-normal text-[#8B9E6B]" }, sum.isOlder ? lang === "zh" ? "4\u201319 \u6B72" : "4\u201319" : lang === "zh" ? "0\u20133 \u6B72" : "0\u20133")), /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-[#3D4828]" }, sum.text), lastG && /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-[#5C6B3A]" }, lang === "zh" ? "\u6700\u8FD1\u751F\u9577" : "Latest growth", ":", " ", [lastG.weightKg != null ? lastG.weightKg + " kg" : null, lastG.heightCm != null ? lastG.heightCm + " cm" : null].filter(Boolean).join(" \xB7 ") || "\u2014"));
      })() : /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl p-3 border border-transparent min-h-[3.25rem]", "aria-hidden": true })),
      /* @__PURE__ */ React.createElement("div", { className: `mt-auto shrink-0 rounded-2xl p-3 space-y-1.5 border ${dueMeds.length ? "bg-sakura-100/80 border-sakura-300" : "bg-sakura-50/60 border-sakura-100"}` }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-sakura-600" }, lang === "zh" ? "\u4E0B\u4E00\u6B21\u670D\u85E5" : "Next medicine"), nextMed ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-700 font-medium" }, nextMed.name, nextMed.dosage ? /* @__PURE__ */ React.createElement("span", { className: "text-slate-400" }, " \xB7 ", nextMed.dosage) : null, nextMed.time ? /* @__PURE__ */ React.createElement("span", { className: "text-sakura-600 font-mono ml-1" }, nextMed.time) : null, nextMed.isLate ? /* @__PURE__ */ React.createElement("span", { className: "ml-1 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-amber-500 text-white" }, lang === "zh" ? "\u9072\u5230" : "Late") : null, dueMeds.length > 1 ? /* @__PURE__ */ React.createElement("span", { className: "block text-[10px] text-slate-400 mt-0.5" }, lang === "zh" ? `\u4ECA\u65E5\u5C1A\u9918 ${dueMeds.length} \u5291` : `${dueMeds.length} doses left today`) : null) : /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic" }, lang === "zh" ? "\u4ECA\u65E5\u7121\u9700\u670D\u85E5" : "No medicine due today")),
      active.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1" }, active.slice(0, 3).map((c) => /* @__PURE__ */ React.createElement("span", { key: c.id, className: "text-[10px] bg-amber-50 text-amber-800 border border-amber-100 px-2 py-0.5 rounded-xl break-words leading-snug max-w-full" }, c.title)))
    );
  })));
}
function DashboardView({ member, memberCases, activeCases, memberMeds, cases, logs, babyEvents, onBackToFamily, onSelectCase, onOpenCreateCase, onOpenAddMember, onOpenMemberProfile, onOpenBabyCare, onRecordIntake, onSkipMed, onDoseAction, formatTemp, t, lang }) {
  if (!member) {
    return /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl p-10 border border-sakura-100 text-center space-y-5 shadow-sm my-6" }, /* @__PURE__ */ React.createElement("div", { className: "w-20 h-20 bg-sakura-50 text-sakura-400 rounded-full flex items-center justify-center mx-auto shadow-inner" }, /* @__PURE__ */ React.createElement(Icon, { name: "User", className: "w-10 h-10" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-lg" }, t.noMembersYet), /* @__PURE__ */ React.createElement("p", { className: "text-sm text-slate-500 max-w-sm mx-auto mt-2 leading-relaxed" }, t.noMembersDesc)), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: onOpenAddMember,
        className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-5 py-3 rounded-2xl text-sm inline-flex items-center gap-2 shadow-sm transition"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }),
      /* @__PURE__ */ React.createElement("span", null, t.addMember)
    ));
  }
  const activeCaseIds = activeCases.map((c) => c.id);
  const recentLogs = logs.filter((l) => activeCaseIds.includes(l.caseId)).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const latestLog = recentLogs.find((l) => hasValidTemp(l.tempC)) || null;
  const todayStr = getLocalDateString();
  const dueMeds = [];
  memberMeds.forEach((m) => {
    const parentCase = cases.find((c) => c.id === m.caseId);
    getTodayDoseSlots(m, todayStr).filter((s) => s.status === "pending").forEach((slot) => {
      dueMeds.push({
        medId: m.id,
        name: m.name,
        dosage: m.dosage,
        caseTitle: parentCase ? parentCase.title : "",
        doseKey: slot.doseKey,
        time: slot.time,
        isLate: slot.isLate,
        isPRN: slot.isPRN
      });
    });
  });
  dueMeds.sort((a, b) => String(a.time || "99:99").localeCompare(String(b.time || "99:99")));
  const nextMedItem = dueMeds.length > 0 ? dueMeds[0] : null;
  const isHealthy = activeCases.length === 0;
  const timelineItems = [];
  recentLogs.slice(0, 6).forEach((l) => {
    const parent = cases.find((c) => c.id === l.caseId);
    const withTemp = hasValidTemp(l.tempC);
    const symText = (l.symptoms || []).slice(0, 3).join(lang === "zh" ? "\u3001" : ", ");
    timelineItems.push({
      id: l.id,
      type: "log",
      time: l.timestamp,
      title: withTemp ? formatTemp(l.tempC) : symText || (lang === "zh" ? "\u75C7\u72C0 / \u89C0\u5BDF\u7D00\u9304" : "Symptom / Note Log"),
      subtitle: withTemp ? symText || (l.notes || "") : symText ? l.notes || "" : l.notes || "",
      caseTitle: parent ? parent.title : "",
      caseId: l.caseId,
      high: withTemp && Number(l.tempC) >= 38
    });
  });
  activeCases.forEach((c) => {
    timelineItems.push({
      id: "case-" + c.id,
      type: "case",
      time: c.startDate + "T00:00",
      title: c.title,
      subtitle: t.onset + ": " + c.startDate,
      caseId: c.id,
      high: false
    });
  });
  timelineItems.sort((a, b) => new Date(b.time) - new Date(a.time));
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-5" }, onBackToFamily && /* @__PURE__ */ React.createElement("button", { onClick: onBackToFamily, className: "text-xs font-semibold text-sakura-600 hover:text-sakura-700 flex items-center gap-1 bg-sakura-50 border border-sakura-100 px-3 py-1.5 rounded-xl" }, /* @__PURE__ */ React.createElement(Icon, { name: "ArrowLeft", className: "w-3.5 h-3.5" }), lang === "zh" ? "\u8FD4\u56DE\u5BB6\u5EAD\u7E3D\u89BD" : "Back to family"), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl border border-sakura-100 shadow-sm overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "bg-gradient-to-br from-sakura-50 via-white to-washi-50 p-5 sm:p-6" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-start gap-4" }, /* @__PURE__ */ React.createElement("div", { className: `w-16 h-16 sm:w-20 sm:h-20 rounded-2xl ${member.avatarBg || "bg-sakura-300"} flex items-center justify-center shadow-md text-4xl leading-none shrink-0` }, member.avatarEmoji || "\u{1F9D1}"), /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap items-center gap-2" }, /* @__PURE__ */ React.createElement("h2", { className: "text-xl sm:text-2xl font-bold text-slate-800 leading-snug break-words" }, member.name), /* @__PURE__ */ React.createElement("span", { className: `text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${isHealthy ? "bg-emerald-100 text-emerald-700" : "bg-sakura-100 text-sakura-700"}` }, isHealthy ? t.personStatusHealthy : t.personStatusMonitoring)), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 mt-0.5" }, member.relation, formatMemberAgeLabel(member, lang) ? " \xB7 " + formatMemberAgeLabel(member, lang) : ""), /* @__PURE__ */ React.createElement("div", { className: "mt-3 flex items-center gap-3 flex-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5 bg-white/80 border border-sakura-100 rounded-xl px-3 py-1.5 shadow-sm" }, /* @__PURE__ */ React.createElement(Icon, { name: "Thermometer", className: "w-4 h-4 text-sakura-400" }), /* @__PURE__ */ React.createElement("span", { className: "text-xs text-slate-500" }, t.latestTempLabel), /* @__PURE__ */ React.createElement("span", { className: `font-bold text-sm ${latestLog && Number(latestLog.tempC) >= 38 ? "text-sakura-600" : "text-emerald-600"}` }, latestLog ? formatTemp(latestLog.tempC) : "--")), latestLog && /* @__PURE__ */ React.createElement("span", { className: "text-[11px] text-slate-400" }, new Date(latestLog.timestamp).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }))))), /* @__PURE__ */ React.createElement("p", { className: "mt-4 text-sm text-slate-600 leading-relaxed" }, isHealthy ? t.warmHealthyMsg : t.activeIllnessCount.replace("{count}", activeCases.length)), isChildcareMember(member, babyEvents) && onOpenBabyCare && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: onOpenBabyCare,
      className: "mt-4 w-full text-left rounded-2xl border border-[#C5D4A8] bg-gradient-to-r from-[#E8EFD9] via-[#F3F6EB] to-white p-4 shadow-sm hover:border-[#8B9E6B] hover:shadow-md transition"
    },
    /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-3" }, /* @__PURE__ */ React.createElement("div", { className: "w-11 h-11 rounded-2xl bg-[#D4E0B8] text-[#5C6B3A] flex items-center justify-center shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Baby", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("p", { className: "text-sm font-bold text-[#3D4828]" }, t.babyCare), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-[#6B7D4A]" }, t.babyCareSub)), /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-semibold text-[#5C6B3A] bg-white border border-[#C5D4A8] px-2.5 py-1 rounded-full shrink-0" }, t.babyCareOpen))
  ), /* @__PURE__ */ React.createElement("div", { className: "mt-4 flex flex-wrap gap-2" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: onOpenCreateCase,
      className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }),
    t.logNewIllness
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => onOpenMemberProfile(member),
      className: "bg-white hover:bg-sakura-50 text-slate-700 border border-sakura-200 font-semibold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "User", className: "w-3.5 h-3.5" }),
    t.viewProfile
  ), activeCases.length > 0 && /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => onSelectCase(activeCases[0].id),
      className: "bg-white hover:bg-sakura-50 text-slate-700 border border-sakura-200 font-semibold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Activity", className: "w-3.5 h-3.5 text-sakura-400" }),
    t.viewTimeline
  )))), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 lg:grid-cols-5 gap-5" }, /* @__PURE__ */ React.createElement("div", { className: "lg:col-span-2 space-y-5" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl border border-sakura-100 shadow-sm p-5 space-y-4" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm flex items-center gap-2" }, /* @__PURE__ */ React.createElement("div", { className: "w-7 h-7 rounded-lg bg-sakura-100 flex items-center justify-center" }, /* @__PURE__ */ React.createElement(Icon, { name: "Pill", className: "w-4 h-4 text-sakura-500" })), t.todaysCare), dueMeds.length > 0 && /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-semibold bg-sakura-100 text-sakura-700 px-2 py-0.5 rounded-full" }, dueMeds.length)), isChildcareMember(member, babyEvents) && (() => {
    const sum = getChildcareTodaySummary(member, babyEvents, lang);
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => onOpenBabyCare && onOpenBabyCare(),
        className: "w-full text-left rounded-2xl border border-[#C5D4A8] bg-gradient-to-r from-[#E8EFD9] via-[#F3F6EB] to-white p-3.5 hover:border-[#8B9E6B] hover:shadow-sm transition tap-scale"
      },
      /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2 mb-1.5" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-[#6B7D4A] flex items-center gap-1.5" }, /* @__PURE__ */ React.createElement("span", null, sum.isOlder ? "\u{1F37D}\uFE0F" : "\u{1F37C}"), t.babyCare, /* @__PURE__ */ React.createElement("span", { className: "font-semibold normal-case tracking-normal text-[#8B9E6B]" }, sum.isOlder ? lang === "zh" ? "4\u201319 \u6B72" : "4\u201319" : lang === "zh" ? "0\u20133 \u6B72" : "0\u20133")), /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold text-[#5C6B3A] bg-white border border-[#C5D4A8] px-2 py-0.5 rounded-full" }, lang === "zh" ? "\u8A73\u60C5" : "Details")),
      /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-[#3D4828]" }, sum.text),
      sum.empty && /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-[#6B7D4A] mt-0.5" }, lang === "zh" ? "\u9EDE\u64CA\u65B0\u589E\u4ECA\u65E5\u7D00\u9304" : "Tap to add today\u2019s logs")
    );
  })(), dueMeds.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "text-center py-4" }, /* @__PURE__ */ React.createElement("div", { className: "w-12 h-12 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center mx-auto mb-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "CheckCircle2", className: "w-6 h-6" })), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, t.allTakenToday), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-400 mt-1" }, t.noMedsToday)) : /* @__PURE__ */ React.createElement("div", { className: "space-y-2.5" }, dueMeds.map((slot) => /* @__PURE__ */ React.createElement("div", { key: slot.doseKey + "-" + slot.medId, className: `flex items-center justify-between gap-3 rounded-2xl p-3 border ${slot.isLate ? "bg-amber-50/80 border-amber-300 ring-1 ring-amber-200" : "bg-sakura-50/60 border-sakura-100"}` }, /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5 flex-wrap" }, /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-sm text-slate-800 leading-snug break-words" }, slot.name), slot.time && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-mono font-bold bg-white border border-sakura-200 text-sakura-700 px-1.5 py-0.5 rounded-full" }, slot.time), slot.isPRN && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-semibold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full" }, lang === "zh" ? "\u4E0D\u5B9A\u6642" : "PRN"), slot.isLate && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-amber-500 text-white shadow-sm" }, lang === "zh" ? "\u9072\u5230" : "Late")), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 break-words" }, slot.dosage), slot.caseTitle && /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-sakura-600 mt-0.5 break-words" }, slot.caseTitle)), /* @__PURE__ */ React.createElement("div", { className: "flex flex-col gap-1.5 shrink-0" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => onDoseAction ? onDoseAction(slot.medId, slot.doseKey, "taken") : onRecordIntake(slot.medId),
      className: "bg-sakura-400 hover:bg-sakura-500 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-sm transition flex items-center gap-1"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Check", className: "w-3.5 h-3.5" }),
    t.takeNow
  ), (onDoseAction || onSkipMed) && /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => onDoseAction ? onDoseAction(slot.medId, slot.doseKey, "skipped") : onSkipMed(slot.medId),
      className: "bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 text-[11px] font-semibold px-3 py-1.5 rounded-xl transition"
    },
    lang === "zh" ? "\u7565\u904E" : "Skip"
  )))))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl border border-sakura-100 shadow-sm p-5 space-y-3" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm flex items-center gap-2" }, /* @__PURE__ */ React.createElement("div", { className: "w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center" }, /* @__PURE__ */ React.createElement(Icon, { name: "Activity", className: "w-4 h-4 text-amber-600" })), t.activeCasesTitle, activeCases.length > 0 && /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-semibold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full ml-auto" }, activeCases.length)), activeCases.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "text-center py-5" }, /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, t.noActiveCases), /* @__PURE__ */ React.createElement("button", { onClick: onOpenCreateCase, className: "mt-3 text-xs font-semibold text-sakura-600 hover:text-sakura-700" }, t.startCare)) : /* @__PURE__ */ React.createElement("div", { className: "space-y-2" }, activeCases.map((c) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: c.id,
      onClick: () => onSelectCase(c.id),
      className: "w-full text-left bg-sakura-50/50 hover:bg-sakura-50 border border-sakura-100 rounded-2xl p-3.5 transition flex items-center justify-between group"
    },
    /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1 pr-2" }, /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-sm text-slate-800 leading-snug break-words" }, c.title), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5" }, t.onset, ": ", c.startDate)),
    /* @__PURE__ */ React.createElement(Icon, { name: "ChevronRight", className: "w-4 h-4 text-slate-300 group-hover:text-sakura-400 transition" })
  ))))), /* @__PURE__ */ React.createElement("div", { className: "lg:col-span-3" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl border border-sakura-100 shadow-sm p-5 h-full" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm flex items-center gap-2 mb-4" }, /* @__PURE__ */ React.createElement("div", { className: "w-7 h-7 rounded-lg bg-sky-50 flex items-center justify-center" }, /* @__PURE__ */ React.createElement(Icon, { name: "Clock", className: "w-4 h-4 text-sky-600" })), t.healthStory), /* @__PURE__ */ React.createElement(
    TimelineList,
    {
      theme: "sakura",
      order: "desc",
      items: mapHealthStoryToTimelineItems(timelineItems.slice(0, 8), { onSelectCase }),
      empty: /* @__PURE__ */ React.createElement("div", { className: "text-center py-12 anim-fade-up" }, /* @__PURE__ */ React.createElement("div", { className: "text-3xl mb-2" }, "\u{1F49A}"), /* @__PURE__ */ React.createElement("p", { className: "text-sm text-slate-500" }, t.warmHealthyMsg), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: onOpenCreateCase,
          className: "mt-4 text-xs font-semibold text-sakura-600 hover:text-sakura-700 underline underline-offset-2"
        },
        t.startCare
      ))
    }
  )))));
}
function CasesListView({ member, cases, logs, onSelectCase, onOpenCreateCase, onTogglePinCase, onOpenAddMember, formatTemp, t, lang }) {
  const [filterStatus, setFilterStatus] = useState("Active");
  if (!member) {
    return /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl p-10 border border-sakura-100 text-center space-y-5 shadow-sm my-6" }, /* @__PURE__ */ React.createElement("div", { className: "w-16 h-16 bg-sakura-50 text-sakura-400 rounded-full flex items-center justify-center mx-auto shadow-inner" }, /* @__PURE__ */ React.createElement(Icon, { name: "User", className: "w-8 h-8" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, t.noMembersYet), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 max-w-sm mx-auto mt-1" }, t.noMembersDesc)), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: onOpenAddMember,
        className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 shadow-sm transition"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }),
      /* @__PURE__ */ React.createElement("span", null, t.addMember)
    ));
  }
  const activeCases = cases.filter((c) => c.status === "Active");
  const recoveredCases = cases.filter((c) => c.status === "Recovered");
  const filteredCases = sortCasesPinnedFirst(cases.filter((c) => {
    if (filterStatus === "Active") return c.status === "Active";
    if (filterStatus === "Recovered") return c.status === "Recovered";
    return true;
  }));
  const grouped = {};
  filteredCases.forEach((c) => {
    const { year: y, month: m } = parseLocalYearMonth(c.startDate);
    if (!grouped[y]) grouped[y] = {};
    if (!grouped[y][m]) grouped[y][m] = [];
    grouped[y][m].push(c);
  });
  const years = Object.keys(grouped).map(Number).sort((a, b) => b - a);
  const monthNames = lang === "zh" ? ["1\u6708", "2\u6708", "3\u6708", "4\u6708", "5\u6708", "6\u6708", "7\u6708", "8\u6708", "9\u6708", "10\u6708", "11\u6708", "12\u6708"] : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-5" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between flex-wrap gap-2" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", { className: "text-lg font-bold text-slate-900" }, t.cases, " (", member.name, ")"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, lang === "zh" ? "\u9032\u884C\u4E2D\u8207\u5DF2\u5EB7\u5FA9\u7684\u60A3\u75C5\u6B77\u7A0B" : "Active and recovered sickness records")), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: onOpenCreateCase,
      className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-3 py-2 rounded-xl text-xs flex items-center gap-1 transition shadow-sm"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }),
    /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u7D00\u9304\u65B0\u75C5\u60C5" : "Log Case")
  )), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 flex-wrap" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFilterStatus("Active"),
      className: `px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${filterStatus === "Active" ? "bg-sakura-400 text-white border-sakura-400 shadow-sm" : "bg-white text-slate-600 border-sakura-100 hover:bg-sakura-50"}`
    },
    lang === "zh" ? "\u9032\u884C\u4E2D" : "Active",
    " (",
    activeCases.length,
    ")"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFilterStatus("Recovered"),
      className: `px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${filterStatus === "Recovered" ? "bg-slate-500 text-white border-slate-500 shadow-sm" : "bg-white text-slate-600 border-sakura-100 hover:bg-sakura-50"}`
    },
    lang === "zh" ? "\u5DF2\u5EB7\u5FA9" : "Recovered",
    " (",
    recoveredCases.length,
    ")"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFilterStatus("All"),
      className: `px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${filterStatus === "All" ? "bg-[#5A4A4A] text-white border-[#5A4A4A] shadow-sm" : "bg-white text-slate-600 border-sakura-100 hover:bg-sakura-50"}`
    },
    lang === "zh" ? "\u5168\u90E8" : "All",
    " (",
    cases.length,
    ")"
  )), filteredCases.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "bg-white border border-sakura-100 rounded-3xl p-8 text-center text-xs text-slate-500 shadow-sm" }, filterStatus === "Active" && (lang === "zh" ? "\u76EE\u524D\u6C92\u6709\u9032\u884C\u4E2D\u7684\u60A3\u75C5\u500B\u6848\u3002" : "No active sickness cases."), filterStatus === "Recovered" && (lang === "zh" ? "\u76EE\u524D\u6C92\u6709\u5DF2\u5EB7\u5FA9\u7684\u500B\u6848\u7D00\u9304\u3002" : "No recovered case records."), filterStatus === "All" && (lang === "zh" ? "\u5C1A\u7121\u4EFB\u4F55\u60A3\u75C5\u500B\u6848\u7D00\u9304\u3002" : "No case records found.")) : /* @__PURE__ */ React.createElement("div", { className: "space-y-6" }, years.map((y) => /* @__PURE__ */ React.createElement("div", { key: y, className: "space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-sakura-700" }, y), /* @__PURE__ */ React.createElement("div", { className: "h-px flex-1 bg-sakura-100" })), Object.keys(grouped[y]).map(Number).sort((a, b) => b - a).map((m) => /* @__PURE__ */ React.createElement("div", { key: m, className: "space-y-2.5" }, /* @__PURE__ */ React.createElement("p", { className: "text-[11px] font-semibold uppercase tracking-wide text-slate-400 ml-1" }, monthNames[m]), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" }, grouped[y][m].map((c) => {
    const caseLogs = logs.filter((l) => l.caseId === c.id).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const latestTempLog = caseLogs.find((l) => hasValidTemp(l.tempC)) || null;
    const latestAnyLog = caseLogs[0] || null;
    const visitCount = (c.visits || []).length;
    const isActive = c.status === "Active";
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: c.id,
        type: "button",
        onClick: () => onSelectCase(c.id),
        className: `text-left rounded-3xl border p-5 transition space-y-3 relative overflow-hidden flex flex-col justify-between ${isActive ? "bg-gradient-to-br from-sakura-50 via-white to-sakura-50/80 border-sakura-300 shadow-md ring-2 ring-sakura-200/80 hover:ring-sakura-300" : "bg-white border-sakura-100 shadow-sm hover:border-sakura-300 hover:shadow-md"}`
      },
      /* @__PURE__ */ React.createElement("span", { className: `absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shadow-sm ${isActive ? "bg-sakura-400 text-white" : "bg-emerald-500 text-white"}` }, isActive ? lang === "zh" ? "\u9032\u884C\u4E2D" : "Active" : lang === "zh" ? "\u5DF2\u5EB7\u5FA9" : "Recovered"), /* @__PURE__ */ React.createElement("button", { type: "button", title: c.pinned ? (lang === "zh" ? "取消釘選" : "Unpin") : (lang === "zh" ? "釘選" : "Pin"), onClick: (e) => { e.stopPropagation(); if (typeof onTogglePinCase === "function") onTogglePinCase(c.id); }, className: `absolute top-3 left-3 text-[11px] font-bold px-2 py-0.5 rounded-full border shadow-sm ${c.pinned ? "bg-amber-100 text-amber-800 border-amber-200" : "bg-white/90 text-slate-500 border-slate-200"}` }, c.pinned ? "📌" : "📍"),
      /* @__PURE__ */ React.createElement("div", { className: "space-y-3 w-full" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-start gap-3 pr-16" }, /* @__PURE__ */ React.createElement("div", { className: `w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm shrink-0 ${isActive ? "bg-sakura-100 text-sakura-600" : "bg-emerald-50 text-emerald-600"}` }, /* @__PURE__ */ React.createElement(Icon, { name: isActive ? "Activity" : "CheckCircle2", className: "w-6 h-6" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm leading-snug break-words" }, c.title), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5" }, t.onset, ": ", c.startDate), /* @__PURE__ */ React.createElement("span", { className: `inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${isActive ? "bg-sakura-100 text-sakura-700" : "bg-slate-100 text-slate-600"}` }, lang === "zh" ? `${caseLogs.length} \u7B46\u7D00\u9304${visitCount ? ` \xB7 ${visitCount} \u6B21\u8A3A\u75C7` : ""}` : `${caseLogs.length} log(s)${visitCount ? ` \xB7 ${visitCount} visit(s)` : ""}`))), /* @__PURE__ */ React.createElement("div", { className: `rounded-2xl p-3 space-y-1 border ${isActive ? "bg-sakura-100/70 border-sakura-200" : "bg-sakura-50/60 border-sakura-100"}` }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-sakura-600" }, latestTempLog ? t.latestTempLabel || (lang === "zh" ? "\u6700\u65B0\u9AD4\u6EAB" : "Latest temp") : latestAnyLog ? lang === "zh" ? "\u6700\u65B0\u7D00\u9304" : "Latest log" : t.diagnosis || (lang === "zh" ? "\u8A3A\u65B7" : "Diagnosis")), latestTempLog ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-700 font-medium flex items-center justify-between gap-2" }, /* @__PURE__ */ React.createElement("span", { className: `font-bold ${Number(latestTempLog.tempC) >= 38 ? "text-sakura-600" : "text-emerald-700"}` }, formatTemp(latestTempLog.tempC)), /* @__PURE__ */ React.createElement("span", { className: "text-[10px] text-slate-400 shrink-0" }, new Date(latestTempLog.timestamp).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }))) : latestAnyLog ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-700 font-medium break-words" }, [(latestAnyLog.symptoms || []).slice(0, 2).join(lang === "zh" ? "\u3001" : ", "), latestAnyLog.notes].filter(Boolean).join(" \xB7 ") || (lang === "zh" ? "\u89C0\u5BDF\u7D00\u9304" : "Symptom check-in")) : c.diagnosis ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-700 font-medium break-words" }, c.diagnosis) : /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic" }, lang === "zh" ? "\u5C1A\u672A\u6709\u75C7\u72C0\u6216\u9AD4\u6EAB\u7D00\u9304" : "No logs recorded yet"))),
      /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2 w-full pt-0.5" }, /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1 min-w-0" }, c.symptoms && c.symptoms.length > 0 ? c.symptoms.slice(0, 3).map((s, idx) => /* @__PURE__ */ React.createElement("span", { key: idx, className: "text-[10px] bg-amber-50 text-amber-800 border border-amber-100 px-2 py-0.5 rounded-full break-words" }, s)) : /* @__PURE__ */ React.createElement("span", { className: "text-[10px] text-slate-400 break-words" }, c.doctorName || (lang === "zh" ? "\u9EDE\u64CA\u67E5\u770B\u6B77\u7A0B" : "Tap to open"))), /* @__PURE__ */ React.createElement(Icon, { name: "ChevronRight", className: "w-4 h-4 text-sakura-400 shrink-0" }))
    );
  }))))))));
}
function RemindersView({ member, memberMeds, cases, family, onRecordIntake, onSkipMed, onDoseAction, onOpenAddMed, onOpenAddMember, onEditMed, onDeleteMed, onToggleArchive, t, lang }) {
  const [showSwipeTip, setShowSwipeTip] = useState(() => {
    try {
      return localStorage.getItem("famcare_swipe_tip") !== "1";
    } catch (e) {
      return true;
    }
  });
  const [medFilter, setMedFilter] = useState("active");
  const [medViewMode, setMedViewMode] = useState("today");
  const [histDate, setHistDate] = useState(() => getLocalDateString());
  const [histFilter, setHistFilter] = useState("all");
  const [timeSheet, setTimeSheet] = useState(null);
  const dismissSwipeTip = () => {
    setShowSwipeTip(false);
    try {
      localStorage.setItem("famcare_swipe_tip", "1");
    } catch (e) {
    }
  };
  const openTimeSheet = (medId, doseKey, action, currentIso, title) => {
    setTimeSheet({
      medId,
      doseKey,
      action: action || "taken",
      actedAtLocal: toDatetimeLocalValue(currentIso || null),
      title: title || ""
    });
  };
  const confirmTimeSheet = () => {
    if (!timeSheet || !onDoseAction) {
      setTimeSheet(null);
      return;
    }
    const iso = fromDatetimeLocalValue(timeSheet.actedAtLocal);
    onDoseAction(timeSheet.medId, timeSheet.doseKey, timeSheet.action, { actedAt: iso });
    setTimeSheet(null);
  };
  if (!member) {
    return /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-3xl p-10 border border-sakura-100 text-center space-y-5 shadow-sm my-6" }, /* @__PURE__ */ React.createElement("div", { className: "w-16 h-16 bg-sakura-50 text-sakura-400 rounded-full flex items-center justify-center mx-auto shadow-inner" }, /* @__PURE__ */ React.createElement(Icon, { name: "User", className: "w-8 h-8" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, t.noMembersYet), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 max-w-sm mx-auto mt-1" }, t.noMembersDesc)), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: onOpenAddMember,
        className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 shadow-sm transition"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }),
      /* @__PURE__ */ React.createElement("span", null, t.addMember)
    ));
  }
  const todayStr = getLocalDateString();
  const activeMeds = memberMeds.filter((m) => !isMedInactive(m, todayStr));
  const archivedMeds = memberMeds.filter((m) => isMedInactive(m, todayStr));
  const shown = medFilter === "active" ? activeMeds : archivedMeds;
  const allOutcomes = collectMedOutcomes(memberMeds);
  let histItems;
  if (histDate) {
    // Day view: show every scheduled dose slot for that calendar day (pending included)
    histItems = [];
    memberMeds.forEach((m) => {
      const slots = getDoseSlotsForDate(m, histDate);
      slots.forEach((slot) => {
        if (histFilter === "taken" && slot.status !== "taken") return;
        if (histFilter === "skipped" && slot.status !== "skipped") return;
        if (histFilter === "pending" && slot.status !== "pending") return;
        histItems.push({
          id: m.id + "|" + slot.doseKey,
          medId: m.id,
          medName: m.name,
          dosage: m.dosage,
          doseKey: slot.doseKey,
          date: slot.date,
          time: slot.time,
          status: slot.status,
          actedAt: slot.actedAt,
          isLate: !!slot.isLate
        });
      });
    });
    histItems.sort((a, b) => {
      const ta = parseDoseMins(a.time);
      const tb = parseDoseMins(b.time);
      if (ta != null && tb != null && ta !== tb) return ta - tb;
      if (ta != null && tb == null) return -1;
      if (ta == null && tb != null) return 1;
      return String(a.medName || "").localeCompare(String(b.medName || ""));
    });
  } else {
    histItems = allOutcomes.filter((it) => {
      if (histFilter === "taken" && it.status !== "taken") return false;
      if (histFilter === "skipped" && it.status !== "skipped") return false;
      if (histFilter === "pending") return false;
      return true;
    }).sort((a, b) => String(b.actedAt || "").localeCompare(String(a.actedAt || "")));
  }
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-5" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between flex-wrap gap-2" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", { className: "text-lg font-bold text-slate-900" }, t.medicines, " (", member.name, ")"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, lang === "zh" ? "\u9032\u884C\u4E2D\u8207\u5DF2\u7D50\u675F\u7684\u8655\u65B9" : "Active and archived prescriptions")), /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddMed, className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-3 py-2 rounded-xl text-xs flex items-center gap-1 transition shadow-sm" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }), /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u65B0\u589E\u8655\u65B9\u85E5" : "Add Medication"))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-2 items-center" }, /* @__PURE__ */ React.createElement("div", { className: "inline-flex rounded-xl border border-sakura-100 bg-white p-0.5 shadow-sm" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setMedViewMode("today"),
      className: `px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${medViewMode === "today" ? "bg-sakura-400 text-white shadow-sm" : "text-slate-600 hover:bg-sakura-50"}`
    },
    lang === "zh" ? "\u4ECA\u65E5\u5291\u91CF" : "Today"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setMedViewMode("history"),
      className: `px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${medViewMode === "history" ? "bg-sakura-400 text-white shadow-sm" : "text-slate-600 hover:bg-sakura-50"}`
    },
    lang === "zh" ? "\u670D\u85E5\u7D00\u9304" : "History"
  )), medViewMode === "today" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { onClick: () => setMedFilter("active"), className: `px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${medFilter === "active" ? "bg-sakura-400 text-white border-sakura-400 shadow-sm" : "bg-white text-slate-600 border-sakura-100 hover:bg-sakura-50"}` }, lang === "zh" ? "\u9032\u884C\u4E2D" : "Active", " (", activeMeds.length, ")"), /* @__PURE__ */ React.createElement("button", { onClick: () => setMedFilter("archived"), className: `px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${medFilter === "archived" ? "bg-slate-500 text-white border-slate-500 shadow-sm" : "bg-white text-slate-600 border-sakura-100 hover:bg-sakura-50"}` }, lang === "zh" ? "\u5DF2\u7D50\u675F" : "Archived", " (", archivedMeds.length, ")"))), medViewMode === "history" ? /* @__PURE__ */ React.createElement("div", { className: "space-y-4" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl border border-sakura-100 p-4 shadow-sm space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap items-center gap-2 justify-between" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-slate-900" }, lang === "zh" ? "\u6B77\u53F2\u670D\u85E5\u7D00\u9304" : "Medicine history"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500" }, lang === "zh" ? "\u6309\u65E5\u671F\u6AA2\u8996\u9810\u5B9A\u5291\u91CF\uFF0C\u53EF\u88DC\u8A18\u6216\u7DE8\u8F2F\u5BE6\u969B\u670D\u7528\u6642\u9593\u8207\u72C0\u614B" : "Review scheduled doses by day; add or edit taken times and status")), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: histDate,
      onChange: (e) => setHistDate(e.target.value),
      className: "text-xs border border-sakura-100 rounded-xl px-3 py-2 bg-white text-slate-700"
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5" }, [
    { k: "all", zh: "\u5168\u90E8", en: "All" },
    { k: "pending", zh: "\u5F85\u670D", en: "Pending" },
    { k: "taken", zh: "\u5DF2\u670D", en: "Taken" },
    { k: "skipped", zh: "\u7565\u904E", en: "Skipped" }
  ].map((f) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: f.k,
      type: "button",
      onClick: () => setHistFilter(f.k),
      className: `px-3 py-1 rounded-full text-[11px] font-semibold border transition ${histFilter === f.k ? "bg-sakura-400 text-white border-sakura-400" : "bg-white text-slate-600 border-sakura-100"}`
    },
    lang === "zh" ? f.zh : f.en
  )), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setHistDate(getLocalDateString()),
      className: "px-3 py-1 rounded-full text-[11px] font-semibold border border-slate-200 text-slate-600 bg-white"
    },
    lang === "zh" ? "\u4ECA\u5929" : "Today"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setHistDate("");
        setHistFilter("all");
      },
      className: "px-3 py-1 rounded-full text-[11px] font-semibold border border-slate-200 text-slate-600 bg-white"
    },
    lang === "zh" ? "\u5168\u90E8\u65E5\u671F" : "All dates"
  ))), histItems.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "bg-white border border-sakura-100 rounded-3xl p-8 text-center text-xs text-slate-500 shadow-sm" }, lang === "zh" ? "\u6B64\u689D\u4EF6\u4E0B\u6C92\u6709\u670D\u85E5\u7D00\u9304\u3002\u53EF\u6539\u65E5\u671F\u6216\u6A19\u8A18\u300C\u5168\u90E8\u65E5\u671F\u300D\u3002" : "No dose records for this filter. Try another date or \u201CAll dates\u201D.") : /* @__PURE__ */ React.createElement("div", { className: "space-y-2" }, histItems.map((it) => /* @__PURE__ */ React.createElement("div", { key: it.id, className: `rounded-2xl border p-3.5 flex items-start gap-3 shadow-sm ${it.status === "taken" ? "bg-emerald-50/80 border-emerald-200" : it.status === "skipped" ? "bg-slate-50 border-slate-200" : it.isLate ? "bg-amber-50/80 border-amber-200" : "bg-white border-sakura-100"}` }, /* @__PURE__ */ React.createElement("div", { className: `w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-lg ${it.status === "taken" ? "bg-emerald-100" : it.status === "skipped" ? "bg-slate-200" : it.isLate ? "bg-amber-100" : "bg-sakura-50"}` }, it.status === "taken" ? "✅" : it.status === "skipped" ? "⏭️" : it.isLate ? "⏰" : "⏳"), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("p", { className: "text-sm font-bold text-slate-800 break-words" }, it.medName), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5" }, it.dosage || "", it.time ? ` · ${lang === "zh" ? "預定" : "Sched."} ${it.time}` : ` · ${lang === "zh" ? "全日" : "Daily"}`, it.date ? ` · ${it.date}` : ""), it.status === "pending" ? /* @__PURE__ */ React.createElement("p", { className: "text-[11px] font-semibold text-amber-800 mt-1" }, lang === "zh" ? (it.isLate ? "已過預定時間 — 可補記" : "待服 — 可補記或標記略過") : (it.isLate ? "Past scheduled time — can backfill" : "Pending — mark taken or skipped")) : /* @__PURE__ */ React.createElement("p", { className: "text-[11px] font-semibold text-slate-700 mt-1" }, it.status === "taken" ? lang === "zh" ? "實際服用" : "Taken at" : lang === "zh" ? "略過於" : "Skipped at", " ", /* @__PURE__ */ React.createElement("span", { className: "font-mono" }, formatActedAtLabel(it.actedAt, { withDate: true }) || "—")), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 mt-2" }, it.status === "pending" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDoseAction && onDoseAction(it.medId, it.doseKey, "taken"), className: "min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sakura-400 text-white" }, lang === "zh" ? "已服" : "Took"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openTimeSheet(it.medId, it.doseKey, "taken", null, it.medName), className: "min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-sakura-200 text-sakura-700" }, lang === "zh" ? "指定時間" : "Set time"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDoseAction && onDoseAction(it.medId, it.doseKey, "skipped"), className: "min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600" }, lang === "zh" ? "略過" : "Skip")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => openTimeSheet(it.medId, it.doseKey, "setTime", it.actedAt, it.medName), className: "min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-emerald-200 text-emerald-800" }, lang === "zh" ? "改時間" : "Edit time"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDoseAction && onDoseAction(it.medId, it.doseKey, it.status === "taken" ? "skipped" : "taken"), className: "min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600" }, it.status === "taken" ? (lang === "zh" ? "改為略過" : "Mark skip") : (lang === "zh" ? "改為已服" : "Mark took")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDoseAction && onDoseAction(it.medId, it.doseKey, "undo"), className: "min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600" }, lang === "zh" ? "撤銷" : "Undo")))), /* @__PURE__ */ React.createElement("span", { className: `text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full shrink-0 ${it.status === "taken" ? "bg-emerald-500 text-white" : it.status === "skipped" ? "bg-slate-500 text-white" : it.isLate ? "bg-amber-500 text-white" : "bg-sakura-400 text-white"}` }, it.status === "taken" ? lang === "zh" ? "已服" : "Took" : it.status === "skipped" ? lang === "zh" ? "略過" : "Skip" : it.isLate ? lang === "zh" ? "遲到" : "Late" : lang === "zh" ? "待服" : "Due"))))) : /* @__PURE__ */ React.createElement(React.Fragment, null, showSwipeTip && shown.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl border border-sakura-200 bg-gradient-to-r from-sakura-50 to-white p-3.5 flex items-start gap-3 shadow-sm lg:hidden" }, /* @__PURE__ */ React.createElement("div", { className: "w-10 h-10 rounded-xl bg-sakura-100 text-sakura-600 flex items-center justify-center shrink-0 text-lg" }, "\u{1F448}"), /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-w-0" }, /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-slate-800" }, lang === "zh" ? "\u6ED1\u52D5\u63D0\u793A" : "Swipe tips"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5" }, lang === "zh" ? "\u2190 \u5411\u5DE6\u6ED1\uFF1A\u7D50\u675F\uFF0F\u6B78\u6A94\uFF08\u5DF2\u7D50\u675F\u53EF\u9084\u539F\uFF09\u3000\u2192 \u5411\u53F3\u6ED1\uFF1A\u522A\u9664\u3000\xB7 \u5E95\u90E8\u53EF\u7DE8\u8F2F\uFF0F\u670D\u85E5\uFF0F\u7565\u904E" : "\u2190 Swipe left: archive / restore\u3000\u2192 Swipe right: delete\u3000\xB7 Footer: edit / take / skip")), /* @__PURE__ */ React.createElement("button", { onClick: dismissSwipeTip, className: "text-slate-400 hover:text-slate-600 min-h-[44px] min-w-[44px] flex items-center justify-center", "aria-label": "Dismiss" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" }))), shown.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "bg-white border border-sakura-100 rounded-3xl p-8 text-center text-xs text-slate-500 shadow-sm" }, medFilter === "active" ? lang === "zh" ? "\u6C92\u6709\u9032\u884C\u4E2D\u7684\u85E5\u7269\u3002" : "No active medicines." : lang === "zh" ? "\u6C92\u6709\u5DF2\u7D50\u675F\u7684\u85E5\u7269\u3002" : "No archived medicines.") : /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" }, shown.map((m) => {
    const isTakenToday = isMedTakenToday(m, todayStr);
    const isSkippedToday = isMedSkippedToday(m, todayStr);
    const isArchived = medFilter === "archived";
    const isLate = !isArchived && isMedLateToday(m, todayStr);
    const isDue = !isArchived && isMedDueToday(m, todayStr);
    const parentCase = cases.find((c) => c.id === m.caseId);
    const statusLabel = isArchived ? lang === "zh" ? "\u5DF2\u7D50\u675F" : "Archived" : isTakenToday ? lang === "zh" ? "\u5DF2\u670D\u85E5" : "Taken" : isSkippedToday ? lang === "zh" ? "\u5DF2\u7565\u904E" : "Skipped" : isLate ? lang === "zh" ? "\u9072\u5230" : "Late" : lang === "zh" ? "\u5F85\u670D\u85E5" : "Med due";
    const statusCls = isArchived ? "bg-slate-400 text-white" : isTakenToday ? "bg-emerald-500 text-white" : isSkippedToday ? "bg-slate-500 text-white" : isLate ? "bg-amber-500 text-white" : "bg-sakura-400 text-white";
    const cardCls = isArchived ? "bg-white border-sakura-100 shadow-sm" : isDue && isLate ? "bg-gradient-to-br from-amber-50 via-white to-amber-50/70 border-amber-300 shadow-md ring-2 ring-amber-200/70" : isDue ? "bg-gradient-to-br from-sakura-50 via-white to-sakura-50/80 border-sakura-300 shadow-md ring-2 ring-sakura-200/80" : "bg-white border-sakura-100 shadow-sm hover:border-sakura-300 hover:shadow-md";
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        key: m.id,
        className: `relative overflow-hidden rounded-3xl border transition flex flex-col justify-between ${cardCls}`,
        onTouchStart: (e) => {
          e.currentTarget.dataset.sx = e.touches[0].clientX;
        },
        onTouchEnd: (e) => {
          const sx = parseFloat(e.currentTarget.dataset.sx || "0");
          const dx = e.changedTouches[0].clientX - sx;
          const arch = e.currentTarget.querySelector("[data-actions-archive]");
          const del = e.currentTarget.querySelector("[data-actions-delete]");
          arch == null ? void 0 : arch.classList.add("translate-x-full");
          del == null ? void 0 : del.classList.add("-translate-x-full");
          if (dx < -70) arch == null ? void 0 : arch.classList.remove("translate-x-full");
          if (dx > 70) del == null ? void 0 : del.classList.remove("-translate-x-full");
        }
      },
      /* @__PURE__ */ React.createElement("span", { className: `absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shadow-sm ${statusCls}` }, statusLabel),
      /* @__PURE__ */ React.createElement("div", { className: "p-5 space-y-3 flex-1 flex flex-col justify-between" }, /* @__PURE__ */ React.createElement("div", { className: "space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-start gap-3 pr-16" }, /* @__PURE__ */ React.createElement("div", { className: `w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm shrink-0 ${isArchived ? "bg-slate-100 text-slate-500" : isTakenToday ? "bg-emerald-50 text-emerald-600" : isSkippedToday ? "bg-slate-100 text-slate-500" : isLate ? "bg-amber-100 text-amber-700" : isDue ? "bg-sakura-100 text-sakura-600" : "bg-emerald-50 text-emerald-600"}` }, /* @__PURE__ */ React.createElement(Icon, { name: isArchived ? "Archive" : isTakenToday ? "CheckCircle2" : isSkippedToday ? "X" : "Pill", className: "w-6 h-6" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-800 text-sm leading-snug break-words" }, m.name), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 break-words mt-0.5" }, m.dosage, " \xB7 ", m.frequency), parentCase && /* @__PURE__ */ React.createElement("span", { className: "inline-block mt-1 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-100 px-2 py-0.5 rounded-xl break-words leading-snug max-w-full" }, parentCase.title))), /* @__PURE__ */ React.createElement("div", { className: `rounded-2xl p-3 space-y-1.5 border ${isDue ? "bg-sakura-100/70 border-sakura-200" : "bg-sakura-50/60 border-sakura-100"}` }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-sakura-600" }, t.doseTimesLabel || (lang === "zh" ? "\u670D\u85E5\u6642\u9593" : "Scheduled times")), m.doseTimes && m.doseTimes.length > 0 ? /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1" }, m.doseTimes.map((tm, ti) => /* @__PURE__ */ React.createElement("span", { key: ti, className: "text-[11px] font-mono font-semibold bg-white/90 text-sakura-700 border border-sakura-200 px-2 py-0.5 rounded-full" }, tm))) : /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic" }, lang === "zh" ? "\u672A\u6307\u5B9A\u6642\u9593\u9EDE" : "No fixed times"), (m.startDate || m.durationDays) && /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-500 pt-0.5" }, m.startDate || "", m.durationDays ? lang === "zh" ? ` \xB7 \u5171 ${m.durationDays} \u5929` : ` \xB7 ${m.durationDays} day(s)` : ""), m.notes && /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-600 italic break-words" }, m.notes))), !isArchived && /* @__PURE__ */ React.createElement("div", { className: "space-y-1.5 pt-1" }, getTodayDoseSlots(m, todayStr).map((slot) => /* @__PURE__ */ React.createElement("div", { key: slot.doseKey, className: `rounded-xl border px-2 py-1.5 ${slot.status === "taken" ? "bg-emerald-50 border-emerald-200" : slot.status === "skipped" ? "bg-slate-100 border-slate-200" : slot.isLate ? "bg-amber-50 border-amber-200" : "bg-white border-sakura-100"}` }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5" }, /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-mono font-bold text-slate-700 w-12 shrink-0" }, slot.time || (lang === "zh" ? "\u5168\u65E5" : "Day")), /* @__PURE__ */ React.createElement("span", { className: `text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full shrink-0 ${slot.status === "taken" ? "bg-emerald-500 text-white" : slot.status === "skipped" ? "bg-slate-500 text-white" : slot.isLate ? "bg-amber-500 text-white" : "bg-sakura-400 text-white"}` }, slot.status === "taken" ? lang === "zh" ? "\u5DF2\u670D" : "Took" : slot.status === "skipped" ? lang === "zh" ? "\u7565\u904E" : "Skip" : slot.isLate ? lang === "zh" ? "\u9072\u5230" : "Late" : lang === "zh" ? "\u5F85\u670D" : "Due"), slot.status === "taken" && slot.actedAt && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] text-emerald-800 font-medium truncate" }, lang === "zh" ? "\u5BE6\u969B " : "at ", formatActedAtLabel(slot.actedAt)), /* @__PURE__ */ React.createElement("div", { className: "flex-1" }), slot.status === "pending" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: () => onDoseAction ? onDoseAction(m.id, slot.doseKey, "taken") : onRecordIntake(m.id),
          className: "min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sakura-400 text-white flex items-center gap-1"
        },
        /* @__PURE__ */ React.createElement(Icon, { name: "Check", className: "w-3.5 h-3.5" }),
        t.takeNow
      ), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: () => openTimeSheet(m.id, slot.doseKey, "taken", null, m.name),
          className: "min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-sakura-200 text-sakura-700",
          title: lang === "zh" ? "\u6307\u5B9A\u5BE6\u969B\u6642\u9593" : "Set actual time"
        },
        lang === "zh" ? "\u6642\u9593" : "Time"
      ), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: () => onDoseAction ? onDoseAction(m.id, slot.doseKey, "skipped") : onSkipMed && onSkipMed(m.id),
          className: "min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600"
        },
        lang === "zh" ? "\u7565\u904E" : "Skip"
      )) : /* @__PURE__ */ React.createElement(React.Fragment, null, slot.status === "taken" && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: () => openTimeSheet(m.id, slot.doseKey, "setTime", slot.actedAt, m.name),
          className: "min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-emerald-200 text-emerald-800"
        },
        lang === "zh" ? "\u6539\u6642\u9593" : "Edit time"
      ), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: () => onDoseAction && onDoseAction(m.id, slot.doseKey, "undo"),
          className: "min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600"
        },
        lang === "zh" ? "\u64A4\u92B7" : "Undo"
      )))))), /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5 pt-1" }, /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          onClick: () => onEditMed(m),
          title: lang === "zh" ? "\u7DE8\u8F2F" : "Edit",
          className: `${isArchived ? "flex-1" : "w-10"} min-h-[40px] px-2.5 py-2 rounded-xl border border-sakura-100 text-xs font-semibold text-slate-600 hover:bg-sakura-50 bg-white flex items-center justify-center gap-1 transition`
        },
        /* @__PURE__ */ React.createElement(Icon, { name: "Edit3", className: "w-4 h-4" }),
        isArchived && /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u7DE8\u8F2F" : "Edit")
      ))),
      /* @__PURE__ */ React.createElement("div", { "data-actions-archive": true, className: `absolute inset-y-0 right-0 w-28 text-white flex flex-col items-center justify-center gap-2 translate-x-full transition-transform z-10 ${isArchived ? "bg-emerald-500" : "bg-slate-600"}` }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onToggleArchive && onToggleArchive(m), className: "flex flex-col items-center gap-1 text-xs font-semibold px-3 py-2 min-h-[44px]" }, /* @__PURE__ */ React.createElement(Icon, { name: isArchived ? "RotateCcw" : "Archive", className: "w-5 h-5" }), isArchived ? lang === "zh" ? "\u9084\u539F" : "Restore" : lang === "zh" ? "\u7D50\u675F" : "Archive"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: (e) => e.currentTarget.parentElement.classList.add("translate-x-full"), className: "text-[10px] opacity-80 underline" }, lang === "zh" ? "\u95DC\u9589" : "Close")),
      /* @__PURE__ */ React.createElement("div", { "data-actions-delete": true, className: "absolute inset-y-0 left-0 w-28 bg-sakura-500 text-white flex flex-col items-center justify-center gap-2 -translate-x-full transition-transform z-10" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDeleteMed(m.id), className: "flex flex-col items-center gap-1 text-xs font-semibold px-3 py-2 min-h-[44px]" }, /* @__PURE__ */ React.createElement(Icon, { name: "Trash2", className: "w-5 h-5" }), lang === "zh" ? "\u522A\u9664" : "Delete"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: (e) => e.currentTarget.parentElement.classList.add("-translate-x-full"), className: "text-[10px] opacity-80 underline" }, lang === "zh" ? "\u95DC\u9589" : "Close"))
    );
  }))), timeSheet && /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/40 p-4", onClick: () => setTimeSheet(null) }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl shadow-xl w-full max-w-sm p-5 space-y-4 modal-sheet", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "flex items-start justify-between gap-2" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "text-sm font-bold text-slate-900" }, timeSheet.action === "setTime" ? lang === "zh" ? "\u4FEE\u6539\u5BE6\u969B\u670D\u7528\u6642\u9593" : "Edit actual time" : lang === "zh" ? "\u8A18\u9304\u5BE6\u969B\u670D\u7528\u6642\u9593" : "Log actual taken time"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5 break-words" }, timeSheet.title)), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setTimeSheet(null), className: "text-slate-400 hover:text-slate-600 p-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" }))), /* @__PURE__ */ React.createElement("label", { className: "block space-y-1.5" }, /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-semibold text-slate-600" }, lang === "zh" ? "\u65E5\u671F\u8207\u6642\u9593" : "Date & time"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "datetime-local",
      value: timeSheet.actedAtLocal,
      onChange: (e) => setTimeSheet((s) => s ? { ...s, actedAtLocal: e.target.value } : s),
      className: "w-full text-sm border border-sakura-100 rounded-xl px-3 py-2.5 bg-white text-slate-800"
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setTimeSheet((s) => s ? { ...s, actedAtLocal: toDatetimeLocalValue(null) } : s),
      className: "flex-1 min-h-[40px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 bg-white"
    },
    lang === "zh" ? "\u8A2D\u70BA\u73FE\u5728" : "Use now"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: confirmTimeSheet,
      className: "flex-1 min-h-[40px] rounded-xl bg-sakura-400 text-white text-xs font-semibold"
    },
    lang === "zh" ? "\u78BA\u8A8D\u5132\u5B58" : "Save"
  )))));
}
function TutorialOverlay({ kind, t, lang, onClose }) {
  const appSteps = [
    { title: t.tut1Title, body: t.tut1Body, icon: "Sparkles" },
    { title: t.tut2Title, body: t.tut2Body, icon: "Activity" },
    { title: t.tut3Title, body: t.tut3Body, icon: "User" },
    { title: t.tut4Title, body: t.tut4Body, icon: "Plus" },
    { title: t.tut5Title, body: t.tut5Body, icon: "FileText" },
    { title: t.tut6Title, body: t.tut6Body, icon: "Edit3" },
    { title: t.tut7Title, body: t.tut7Body, icon: "Pill" },
    { title: t.tut8Title, body: t.tut8Body, icon: "Settings" },
    { title: t.tut9Title, body: t.tut9Body, icon: "CheckCircle2" }
  ];
  const babySteps = [
    { title: t.babyTut1Title, body: t.babyTut1Body, icon: "Baby" },
    { title: t.babyTut2Title, body: t.babyTut2Body, icon: "Clock" },
    { title: t.babyTut3Title, body: t.babyTut3Body, icon: "Plus" },
    { title: t.babyTut4Title, body: t.babyTut4Body, icon: "Activity" },
    { title: t.babyTut5Title, body: t.babyTut5Body, icon: "CheckCircle2" }
  ];
  const steps = kind === "baby" ? babySteps : appSteps;
  const [idx, setIdx] = useState(0);
  const total = steps.length;
  const step = steps[idx] || steps[0];
  const isLast = idx >= total - 1;
  const isBaby = kind === "baby";
  const accent = isBaby ? "bg-[#7A8F58] hover:bg-[#5C6B3A]" : "bg-sakura-400 hover:bg-sakura-500";
  const soft = isBaby ? "from-[#E8EFD9] via-[#F3F6EB] to-white border-[#C5D4A8]" : "from-sakura-50 via-[#FAF6F0] to-white border-sakura-100";
  const progressLabel = (t.tutorialProgress || "Step {n} of {total}").replace("{n}", String(idx + 1)).replace("{total}", String(total));
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/45 p-3 modal-backdrop", onClick: onClose }, /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full shadow-2xl border overflow-hidden ${isBaby ? "border-[#C5D4A8]" : "border-sakura-100"}`,
      onClick: (e) => e.stopPropagation()
    },
    /* @__PURE__ */ React.createElement("div", { className: `px-5 py-4 bg-gradient-to-r ${soft} border-b` }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2 mb-2" }, /* @__PURE__ */ React.createElement("p", { className: `text-[10px] font-bold uppercase tracking-wide ${isBaby ? "text-[#6B7D4A]" : "text-sakura-600"}` }, isBaby ? t.babyTutTitle : t.tutorialTitle), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-[11px] font-semibold text-slate-500 hover:text-slate-700 px-2 py-1 rounded-lg" }, t.tutorialSkip)), /* @__PURE__ */ React.createElement("div", { className: "flex gap-1 mb-3" }, steps.map((_, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: `h-1.5 flex-1 rounded-full transition ${i <= idx ? isBaby ? "bg-[#7A8F58]" : "bg-sakura-400" : "bg-slate-200"}` }))), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 font-medium" }, progressLabel)),
    /* @__PURE__ */ React.createElement("div", { className: "px-5 py-5 space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: `w-12 h-12 rounded-2xl flex items-center justify-center ${isBaby ? "bg-[#E8EFD9] text-[#5C6B3A]" : "bg-sakura-100 text-sakura-600"}` }, /* @__PURE__ */ React.createElement(Icon, { name: step.icon, className: "w-6 h-6" })), /* @__PURE__ */ React.createElement("h3", { className: "text-base font-bold text-slate-900" }, step.title), /* @__PURE__ */ React.createElement("p", { className: "text-sm text-slate-600 leading-relaxed" }, step.body)),
    /* @__PURE__ */ React.createElement("div", { className: "px-5 pb-5 flex items-center gap-2 modal-footer-safe" }, idx > 0 ? /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => setIdx((i) => Math.max(0, i - 1)),
        className: "min-h-[44px] px-4 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600 bg-white"
      },
      t.tutorialBack
    ) : /* @__PURE__ */ React.createElement("div", { className: "flex-1" }), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => {
          if (isLast) onClose();
          else setIdx((i) => i + 1);
        },
        className: `flex-1 min-h-[44px] rounded-xl text-xs font-semibold text-white ${accent}`
      },
      isLast ? t.tutorialDone : t.tutorialNext
    ))
  ));
}
function ConfigView({
  family,
  cases,
  logs,
  medicines,
  securityPin,
  autoBackupEnabled,
  onToggleAutoBackup,
  onExport,
  onImport,
  onReset,
  onOpenPinSetup,
  onOpenSetupWizard,
  onOpenAddMember,
  onOpenMemberProfile,
  onEditMember,
  appVersion,
  releaseDate,
  buildId,
  updateStatus,
  availableVersion,
  onCheckUpdates,
  onApplyUpdate,
  autoCheckUpdates,
  onToggleAutoCheck,
  onNotify,
  onOpenAppTutorial,
  onOpenBabyTutorial,
  onInstallApp,
  installStatus,
  canInstall,
  fontScale,
  onFontScaleChange,
  t,
  lang
}) {
  const installLabel = installStatus === "installed" ? (lang === "zh" ? "已安裝至主畫面" : "Installed on home screen") : (lang === "zh" ? "安裝應用至主畫面" : "Install app on home screen");
  const installHint = installStatus === "installed" ? (lang === "zh" ? "您已可從主畫面開啟 FamCare" : "You can open FamCare from your home screen") : installStatus === "ios" ? (lang === "zh" ? "iPhone：點分享 → 加至主畫面" : "iPhone: Share → Add to Home Screen") : (lang === "zh" ? "安裝後可更像原生應用一樣離線使用" : "Install for a full-screen offline experience");
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-6" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h2", { className: "text-lg font-bold text-slate-900" }, t.settings), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500" }, lang === "zh" ? "\u6210\u54E1\u3001\u5B89\u5168\u3001\u66F4\u65B0\u8207\u8CC7\u6599\u7BA1\u7406" : "Members, security, updates & data")), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-4 border border-sakura-100 shadow-sm" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: function () { if (onInstallApp) onInstallApp(); }, disabled: installStatus === "installed", className: "w-full flex items-center gap-3 rounded-2xl px-3.5 py-3.5 text-left transition border " + (installStatus === "installed" ? "bg-[#FAF6F0] border-[#F3D5C8]" : "bg-gradient-to-r from-[#F3D5C8] to-[#FAF6F0] border-[#E8B59B] shadow-sm") }, /* @__PURE__ */ React.createElement("div", { className: "w-11 h-11 rounded-xl bg-white/90 flex items-center justify-center shrink-0 text-xl shadow-sm" }, installStatus === "installed" ? "\u2705" : "📱"), /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("p", { className: "text-sm font-bold text-slate-900" }, installLabel), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-600 mt-0.5 leading-snug" }, installHint)))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-4 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-sakura-600 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "User", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-900 leading-snug break-words" }, lang === "zh" ? "\u6210\u54E1\u7BA1\u7406" : "Member Management"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, lang === "zh" ? "\u9EDE\u9078\u6A19\u7C64\u67E5\u770B\u6216\u7DE8\u8F2F\u6210\u54E1\u6A94\u6848" : "Tap a tag to view or edit profile"))), /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddMember, className: "bg-sakura-400 hover:bg-sakura-500 text-white text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1 shadow-sm transition shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }), t.addMember)), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-2" }, family && family.length > 0 ? family.map((mem) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: mem.id,
      onClick: () => onOpenMemberProfile(mem),
      className: "inline-flex items-center gap-2 bg-sakura-50 hover:bg-sakura-100 border border-sakura-200 text-slate-800 text-xs font-semibold px-3 py-2 rounded-full transition"
    },
    /* @__PURE__ */ React.createElement("span", { className: `w-7 h-7 rounded-full ${mem.avatarBg || "bg-sakura-300"} flex items-center justify-center text-sm` }, mem.avatarEmoji || "\u{1F9D1}"),
    mem.name
  )) : /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic py-1" }, t.noMembersYet))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-2 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-sky-50 via-white to-washi-50 border-b border-sky-100/80" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-sky-700 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Settings", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-900 leading-snug break-words" }, lang === "zh" ? "\u6587\u5B57\u5927\u5C0F" : "Text size"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, lang === "zh" ? "\u8ABF\u6574\u5168\u61C9\u7528\u7A0B\u5F0F\u7684\u95B1\u8B80\u5C3A\u5BF8" : "Adjust reading size across the app")))), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-3 gap-2" }, [
    { id: "standard", labelEn: "Standard", labelZh: "\u6A19\u6E96", sample: "Aa" },
    { id: "big", labelEn: "Big", labelZh: "\u8F03\u5927", sample: "Aa" },
    { id: "large", labelEn: "Large", labelZh: "\u6700\u5927", sample: "Aa" }
  ].map((opt) => {
    const active = (fontScale || "standard") === opt.id;
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: opt.id,
        type: "button",
        onClick: () => onFontScaleChange && onFontScaleChange(opt.id),
        className: `rounded-2xl border px-2 py-3 text-center transition min-h-[72px] flex flex-col items-center justify-center gap-1 ${active ? "bg-sakura-50 border-sakura-300 ring-2 ring-sakura-200 shadow-sm" : "bg-white border-sakura-100 hover:bg-sakura-50/50"}`
      },
      /* @__PURE__ */ React.createElement("span", { className: `font-bold text-slate-800 leading-none ${opt.id === "standard" ? "text-base" : opt.id === "big" ? "text-lg" : "text-xl"}` }, opt.sample),
      /* @__PURE__ */ React.createElement("span", { className: `text-xs font-semibold ${active ? "text-sakura-700" : "text-slate-600"}` }, lang === "zh" ? opt.labelZh : opt.labelEn)
    );
  })), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-relaxed" }, lang === "zh" ? "\u9810\u89BD\uFF1A\u6B64\u6BB5\u8AAA\u660E\u6703\u96A8\u9078\u9805\u8B8A\u5927\u3002\u5361\u7247\u8207\u6309\u9215\u6BD4\u4F8B\u5927\u81F4\u4FDD\u6301\u4E0D\u8B8A\u3002" : "Preview: this help text scales with your choice. Cards and buttons keep a balanced layout.")), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-4 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-[#F9ECE2] via-[#FDF7F2] to-washi-50 border-b border-washi-200" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: `p-2.5 rounded-xl shrink-0 shadow-xs ${securityPin ? "bg-emerald-100 text-emerald-700" : "bg-white/80 text-amber-700"}` }, /* @__PURE__ */ React.createElement(Icon, { name: securityPin ? "ShieldCheck" : "Lock", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-900 leading-snug break-words" }, lang === "zh" ? "6 \u4F4D\u6578\u5B89\u5168 PIN \u78BC\u9632\u8B77" : "6-Digit Security PIN"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, securityPin ? t.pinStatusProtected : t.pinStatusUnprotected))), /* @__PURE__ */ React.createElement("button", { onClick: onOpenPinSetup, className: "bg-[#5A4A4A] hover:bg-[#4A3A3A] text-white text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center gap-1 shadow-sm shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "KeyRound", className: "w-3.5 h-3.5" }), /* @__PURE__ */ React.createElement("span", null, securityPin ? t.changePin : t.setPin))), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-relaxed" }, lang === "zh" ? "\u555F\u7528\u5F8C\uFF0C\u958B\u555F\u61C9\u7528\u7A0B\u5F0F\u53CA\u57F7\u884C\u5C0E\u51FA\u5099\u4EFD\u3001\u5C0E\u5165\u9084\u539F\u3001\u522A\u9664\u6210\u54E1\u6216\u500B\u6848\u7B49\u654F\u611F\u64CD\u4F5C\u6642\u5747\u9700\u8F38\u5165 PIN \u78BC\u9A57\u8B49\u3002" : "When active, opening the app and sensitive actions (export, restore, delete) require your 6-digit PIN."), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-amber-800/90 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 leading-relaxed" }, lang === "zh" ? "\u6CE8\u610F\uFF1APIN \u50C5\u70BA\u672C\u6A5F\u64CD\u4F5C\u9632\u8B77\uFF0C\u4E0D\u662F\u52A0\u5BC6\u3002\u8ACB\u5B9A\u671F\u532F\u51FA\u5099\u4EFD\u4E26\u59A5\u5584\u4FDD\u7BA1\u3002" : "Note: The PIN is a local friction barrier only \u2014 not encryption. Export backups regularly and store them safely.")), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-4 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-[#F4ECF6] via-[#FCF8FC] to-washi-50 border-b border-purple-100/80" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-purple-700 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Sparkles", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-900 leading-snug break-words" }, t.versionControls), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, t.installedVersion, ": ", /* @__PURE__ */ React.createElement("span", { className: "font-mono font-semibold text-purple-700" }, appVersion)))), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: onCheckUpdates,
      disabled: updateStatus === "checking",
      className: "bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50 shrink-0"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "RefreshCw", className: `w-3.5 h-3.5 ${updateStatus === "checking" ? "animate-spin text-purple-600" : ""}` }),
    /* @__PURE__ */ React.createElement("span", null, updateStatus === "checking" ? t.checking : t.checkUpdates)
  )), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-xl border border-sakura-100/80" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "text-slate-400 block text-[10px] uppercase font-bold" }, t.releaseDate), /* @__PURE__ */ React.createElement("span", { className: "font-semibold text-slate-800" }, releaseDate)), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "text-slate-400 block text-[10px] uppercase font-bold" }, t.buildId), /* @__PURE__ */ React.createElement("span", { className: "font-mono font-semibold text-slate-700" }, buildId))), updateStatus === "checking" && /* @__PURE__ */ React.createElement("div", { className: "bg-slate-50 border border-slate-200 text-slate-600 px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "RefreshCw", className: "w-4 h-4 animate-spin text-slate-500 flex-shrink-0" }), /* @__PURE__ */ React.createElement("span", null, t.checking)), updateStatus === "latest" && /* @__PURE__ */ React.createElement("div", { className: "bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-3 rounded-xl text-xs space-y-2" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2 font-medium" }, /* @__PURE__ */ React.createElement(Icon, { name: "CheckCircle2", className: "w-4 h-4 text-emerald-600 flex-shrink-0" }), /* @__PURE__ */ React.createElement("span", null, t.latestVersionNotice)), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      disabled: true,
      className: "w-full bg-emerald-100/90 border border-emerald-300 text-emerald-800 font-semibold py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 cursor-default opacity-90"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Check", className: "w-3.5 h-3.5 text-emerald-700" }),
    /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u7121\u9700\u66F4\u65B0\uFF08\u5DF2\u662F\u6700\u65B0\u7248\u672C\uFF09" : "No update required (Latest version)")
  )), updateStatus === "available" && /* @__PURE__ */ React.createElement("div", { className: "bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl text-xs space-y-2" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2 font-semibold" }, /* @__PURE__ */ React.createElement(Icon, { name: "AlertTriangle", className: "w-4 h-4 text-amber-600 flex-shrink-0" }), /* @__PURE__ */ React.createElement("span", null, t.updateAvailableNotice.replace("{ver}", availableVersion || "New"))), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: onApplyUpdate,
      className: "w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold py-2 px-3 rounded-lg transition shadow-xs flex items-center justify-center gap-1.5"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "RefreshCw", className: "w-3.5 h-3.5" }),
    /* @__PURE__ */ React.createElement("span", null, t.applyUpdate)
  )), /* @__PURE__ */ React.createElement("button", {
    type: "button",
    onClick: onApplyUpdate,
    className: "w-full mt-2 min-h-[40px] rounded-xl border border-slate-200 bg-white text-[12px] font-semibold text-slate-600 hover:bg-slate-50 transition flex items-center justify-center gap-1.5"
  }, /* @__PURE__ */ React.createElement(Icon, { name: "RefreshCw", className: "w-3.5 h-3.5" }), lang === "zh" ? "強制清除快取並重新載入" : "Force clear cache & reload"), /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between pt-2 border-t border-sakura-50" }, /* @__PURE__ */ React.createElement("span", { className: "text-xs text-slate-600" }, t.autoCheckLabel), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "checkbox",
      checked: autoCheckUpdates,
      onChange: (e) => onToggleAutoCheck(e.target.checked),
      className: "w-4 h-4 accent-purple-600 rounded cursor-pointer"
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-3 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-3 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-[#FBEFEB] via-[#FFF8F6] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-sakura-600 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Download", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-900 leading-snug break-words" }, lang === "zh" ? "\u81EA\u52D5\u6A94\u6848\u4E0B\u8F09\u5099\u4EFD" : "Auto-Download Backup File"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, t.autoDownloadBackup))), /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: autoBackupEnabled, onChange: (e) => onToggleAutoBackup(e.target.checked), className: "w-5 h-5 accent-sakura-400 rounded cursor-pointer shrink-0" })), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-relaxed" }, lang === "zh" ? "\u958B\u555F\u5F8C\uFF0C\u6BCF\u7576\u65B0\u589E\u9AD4\u6EAB\u7D00\u9304\u3001\u7528\u85E5\u6216\u75C5\u60C5\u500B\u6848\u6642\uFF0C\u5C07\u81EA\u52D5\u4E0B\u8F09\u4E00\u4EFD\u6700\u65B0 JSON \u96E2\u7DDA\u5099\u4EFD\u6A94\u3002" : "When enabled, adding vitals, medicines, or cases automatically downloads a fresh JSON backup file.")), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-4 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-[#EAF3F5] via-[#F7FBFC] to-washi-50 border-b border-sky-100/80" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-sky-700 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Settings", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-900 leading-snug break-words" }, t.backupRestore), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, lang === "zh" ? "\u5C0E\u51FA\uFF0F\u9084\u539F JSON \u6A94\u6848\u8207\u8A2D\u5B9A\u7CBE\u9748" : "Export / restore JSON backups & setup wizard")))), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3" }, /* @__PURE__ */ React.createElement("button", { onClick: onExport, className: "bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 p-3.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "Download", className: "w-4 h-4" }), /* @__PURE__ */ React.createElement("span", null, t.exportData)), /* @__PURE__ */ React.createElement("label", { className: "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 p-3.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition cursor-pointer" }, /* @__PURE__ */ React.createElement(Icon, { name: "Upload", className: "w-4 h-4" }), /* @__PURE__ */ React.createElement("span", null, t.importData), /* @__PURE__ */ React.createElement("input", { type: "file", accept: ".json", onChange: onImport, className: "hidden" }))), /* @__PURE__ */ React.createElement("div", { className: "border-t border-sakura-100/80 pt-3 space-y-2" }, /* @__PURE__ */ React.createElement("button", { onClick: onOpenSetupWizard, className: "w-full bg-sakura-50 hover:bg-sakura-100 text-sakura-700 border border-sakura-200 p-2.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "Sparkles", className: "w-4 h-4" }), /* @__PURE__ */ React.createElement("span", null, t.setupWizard || (lang === "zh" ? "\u8A2D\u5B9A\u7CBE\u9748 / \u6B61\u8FCE\u5C0E\u89BD" : "Setup Wizard / Onboarding"))), /* @__PURE__ */ React.createElement("button", { onClick: onReset, className: "w-full bg-slate-100 hover:bg-sakura-50 text-slate-600 hover:text-sakura-500 border border-sakura-100 hover:border-sakura-200 p-2.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "RefreshCw", className: "w-4 h-4" }), /* @__PURE__ */ React.createElement("span", null, t.resetDemo)))), /* @__PURE__ */ React.createElement("div", { className: "bg-white border border-sakura-100 rounded-2xl p-5 shadow-sm space-y-3 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-3 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-[#FDF2F0] via-[#FFF8F6] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-sakura-600 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "AlertCircle", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h4", { className: "font-bold text-slate-900 text-sm leading-snug break-words" }, t.reportBug), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, t.reportBugDesc)))), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-600 leading-relaxed" }, t.reportBugSoon), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        if (BUG_REPORT_FORM_URL) {
          window.open(BUG_REPORT_FORM_URL, "_blank", "noopener,noreferrer");
        } else if (typeof onNotify === "function") {
          onNotify(t.reportBugSoon);
        }
      },
      className: `w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition border ${BUG_REPORT_FORM_URL ? "bg-sakura-400 hover:bg-sakura-500 text-white border-sakura-400" : "bg-slate-100 text-slate-500 border-slate-200 cursor-default"}`
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "FileText", className: "w-4 h-4" }),
    /* @__PURE__ */ React.createElement("span", null, t.reportBugOpen)
  )), /* @__PURE__ */ React.createElement("div", { className: "bg-white border border-sakura-100 rounded-2xl p-5 shadow-sm space-y-3 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-3 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-[#EEF6EE] via-[#F8FBF8] to-washi-50 border-b border-care-200/70" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-3 min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "p-2.5 rounded-xl bg-white/80 text-emerald-700 shadow-xs shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "Info", className: "w-5 h-5" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("h4", { className: "font-bold text-slate-900 text-sm leading-snug break-words" }, lang === "zh" ? "\u4F7F\u7528\u8AAA\u660E / \u7528\u6236\u624B\u518A" : "User Manual & Guide"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 leading-snug break-words" }, lang === "zh" ? "\u96E2\u7DDA\u904B\u4F5C\u3001\u75C5\u60C5\u8207\u5B30\u5152\u7167\u9867\u91CD\u9EDE" : "Offline use, illness & baby care")))), /* @__PURE__ */ React.createElement("div", { className: "space-y-2 text-xs text-slate-700 leading-relaxed" }, /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-sakura-700" }, t.reminderQuestionTitle), /* @__PURE__ */ React.createElement("p", null, t.reminderQuestionAnswer), /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-slate-800 pt-1" }, lang === "zh" ? "\u57FA\u672C\u6D41\u7A0B" : "Basics"), /* @__PURE__ */ React.createElement("ul", { className: "list-disc pl-4 space-y-1 text-[11px] text-slate-600" }, /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u5148\u65B0\u589E\u5BB6\u5EAD\u6210\u54E1\uFF08\u5EFA\u8B70\u586B\u5BEB\u51FA\u751F\u65E5\u671F\u4EE5\u81EA\u52D5\u8A08\u7B97\u5E74\u9F61\uFF09\u3002" : "Add family members first (date of birth recommended so age stays accurate)."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u75C5\u60C5\uFF1A\u70BA\u6210\u54E1\u5EFA\u7ACB\u500B\u6848 \u2192 \u8A18\u9304\u8A3A\u75C7\u3001\u9AD4\u6EAB\uFF0F\u75C7\u72C0\u3001\u8655\u65B9\u85E5\u3002" : "Illness: create a case \u2192 log visits, vitals/symptoms, prescribed medicines."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u85E5\u7269\u4EE5\u300C\u6BCF\u4E00\u5291\u300D\u8FFD\u8E64\uFF1B\u53EF\u6A19\u8A18\u5DF2\u670D\u3001\u7565\u904E\u6216\u64A4\u92B7\uFF0C\u4E26\u5BEB\u5165\u6642\u9593\u8EF8\u3002" : "Medicines are tracked per dose; mark taken, skipped, or undo \u2014 logged on the timeline."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u8CC7\u6599\u50C5\u5B58\u672C\u6A5F\uFF1B\u8ACB\u7528\u8A2D\u5B9A\u9801\u5B9A\u671F\u5C0E\u51FA JSON \u5099\u4EFD\u3002" : "Data stays on device; export JSON backups regularly from Settings."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u53EF\u8A2D\u5B9A 6 \u4F4D\u6578 PIN \u4FDD\u8B77\u958B\u555F\u61C9\u7528\u8207\u654F\u611F\u64CD\u4F5C\u3002" : "Optional 6-digit PIN protects app open and sensitive actions.")), /* @__PURE__ */ React.createElement("p", { className: "font-semibold text-[#5C6B3A] pt-1" }, lang === "zh" ? "\u5B30\u5152\u7167\u9867\uFF08\u7D04 0\u20135 \u6B72\uFF09" : "Baby care (ages about 0\u20135)"), /* @__PURE__ */ React.createElement("ul", { className: "list-disc pl-4 space-y-1 text-[11px] text-slate-600" }, /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u7B26\u5408\u5E74\u9F61\u7684\u6210\u54E1\u6703\u5728\u5BB6\u5EAD\u7E3D\u89BD\u8207\u500B\u4EBA\u300C\u4ECA\u65E5\u7167\u9867\u300D\u770B\u5230\u5B30\u5152\u7167\u9867\u5165\u53E3\u3002" : "Eligible members show a baby-care entry on family overview and Today\u2019s Care."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u53EF\u8A18\u9304\u9935\u98DF\u3001\u63DB\u7247\uFF08\u542B\u60C5\u6CC1\u6A19\u7C64\uFF09\u3001\u7761\u7720\u6642\u6BB5\u8207\u751F\u9577\u6578\u64DA\u3002" : "Log feeds, nappies (with status tags), sleep stretches, and growth measurements."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u4EE5\u65E5\u671F\u700F\u89BD\u6642\u9593\u8EF8\uFF1B\u6709\u5169\u4F4D\u4EE5\u4E0A\u5E7C\u7AE5\u6642\u53EF\u5728\u9802\u90E8\u5207\u63DB\u6210\u54E1\u3002" : "Browse by day on the timeline; switch children in the top bar when more than one is under 6."), /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "\u751F\u9577\u7D00\u9304\u6703\u986F\u793A\u8868\u683C\uFF1B\u6709\u8DB3\u5920\u9AD4\u91CD\u9EDE\u6642\u6703\u986F\u793A\u7C21\u55AE\u8DA8\u52E2\u3002" : "Growth entries appear in a table; a simple weight trend shows when enough points exist.")), /* @__PURE__ */ React.createElement("div", { className: "pt-3 space-y-2 border-t border-sakura-100" }, /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500" }, t.tutorialReplayHint), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => onOpenAppTutorial && onOpenAppTutorial(),
      className: "w-full min-h-[44px] rounded-xl text-xs font-semibold bg-sakura-50 hover:bg-sakura-100 text-sakura-700 border border-sakura-200 flex items-center justify-center gap-2"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Sparkles", className: "w-4 h-4" }),
    t.tutorialReplay
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => onOpenBabyTutorial && onOpenBabyTutorial(),
      className: "w-full min-h-[44px] rounded-xl text-xs font-semibold bg-[#E8EFD9] hover:bg-[#D4E0B8] text-[#5C6B3A] border border-[#C5D4A8] flex items-center justify-center gap-2"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Baby", className: "w-4 h-4" }),
    t.tutorialReplayBaby
  )))), /* @__PURE__ */ React.createElement("div", { className: "text-center space-y-1.5 pt-4 pb-2 border-t border-sakura-100/80" }, /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-400 italic max-w-lg mx-auto leading-normal" }, t.disclaimer), /* @__PURE__ */ React.createElement("p", { className: "text-xs font-semibold text-slate-600" }, t.credits)));
}
function CaseDetailView({ caseItem, logs, medicines, onBack, onOpenAddLog, onEditLog, onDeleteLog, onOpenAddMed, onEditMed, onDeleteMed, onEditCase, onOpenReport, onOpenAddVisit, onEditVisit, onDeleteVisit, onRecordIntake, onSkipMed, onDoseAction, onPreviewImage, onUpdateCaseStatus, onDeleteCase, formatTemp, t, lang }) {
  const sortedLogs = useMemo(() => [...logs].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)), [logs]);
  const todayStr = getLocalDateString();
  const visits = caseItem.visits || [];
  const hasConsult = visits.some((v) => v.type === "consultation" || v.type === "followup" || v.type === "advice");
  const hasFollowup = visits.some((v) => v.type === "followup");
  const hasMonitoring = sortedLogs.length > 0 || medicines.length > 0;
  const isRecovered = caseItem.status === "Recovered";
  const stages = [
    { id: "onset", label: lang === "zh" ? "\u767C\u75C5" : "Onset", done: true },
    { id: "consult", label: lang === "zh" ? "\u8A3A\u75C7" : "Consulted", done: hasConsult },
    { id: "monitor", label: lang === "zh" ? "\u89C0\u5BDF" : "Monitoring", done: hasMonitoring || hasConsult },
    { id: "followup", label: lang === "zh" ? "\u8986\u8A3A" : "Follow-up", done: hasFollowup },
    { id: "recovered", label: lang === "zh" ? "\u5EB7\u5FA9" : "Recovered", done: isRecovered }
  ];
  const currentStageIdx = isRecovered ? 4 : hasFollowup ? 3 : hasMonitoring ? 2 : hasConsult ? 1 : 0;
  const journeyEvents = useMemo(() => {
    const events = [];
    events.push({
      id: "onset",
      at: toSafeEventTime(caseItem.startDate, "00:00:00"),
      kind: "onset",
      title: lang === "zh" ? "\u75C5\u7A0B\u958B\u59CB" : "Illness onset",
      detail: caseItem.title + (caseItem.symptoms && caseItem.symptoms.length ? " \xB7 " + caseItem.symptoms.join(lang === "zh" ? "\u3001" : ", ") : "")
    });
    visits.forEach((v) => {
      events.push({
        id: v.id,
        at: toSafeEventTime(v.date || caseItem.startDate, "12:00:00"),
        kind: "visit",
        title: v.type === "followup" ? lang === "zh" ? "\u8986\u8A3A" : "Follow-up" : v.type === "advice" ? lang === "zh" ? "\u91AB\u56D1 / \u7D50\u679C" : "Advice / outcome" : lang === "zh" ? "\u8A3A\u75C7" : "Consultation",
        detail: [v.doctorName, v.diagnosis, v.advice, v.outcome].filter(Boolean).join(" \xB7 ")
      });
    });
    sortedLogs.forEach((l) => {
      const withTemp = hasValidTemp(l.tempC);
      events.push({
        id: l.id,
        at: toSafeEventTime(l.timestamp, "09:00:00"),
        kind: "log",
        title: withTemp ? formatTemp(l.tempC) : lang === "zh" ? "\u75C7\u72C0 / \u89C0\u5BDF\u7D00\u9304" : "Symptom / Note Log",
        detail: [(l.symptoms || []).join(lang === "zh" ? "\u3001" : ", "), l.notes].filter(Boolean).join(" \xB7 "),
        log: l
      });
    });
    medicines.forEach((m) => {
      const med = ensureMedOutcomes(m);
      events.push({
        id: "med-" + med.id,
        at: toSafeEventTime(med.startDate || med.createdAt || caseItem.startDate, "08:00:00"),
        kind: "med",
        title: (lang === "zh" ? "\u85E5\u7269\uFF1A" : "Med: ") + med.name,
        detail: [med.dosage, med.frequency, (med.doseTimes || []).join(", ")].filter(Boolean).join(" \xB7 ")
      });
      (med.outcomes || []).forEach((o) => {
        if (!o || !o.doseKey || !o.actedAt) return;
        const timeLabel = o.time ? o.time : lang === "zh" ? "\u5168\u65E5" : "daily";
        if (o.status === "taken") {
          const actual = formatActedAtLabel(o.actedAt);
          events.push({
            id: "dose-" + med.id + "-" + o.doseKey,
            at: toSafeEventTime(o.actedAt),
            kind: "intake",
            title: (lang === "zh" ? "\u5DF2\u670D\u85E5\uFF1A" : "Took: ") + med.name,
            detail: [med.dosage, (lang === "zh" ? "\u9810\u5B9A " : "Sched. ") + timeLabel, actual ? (lang === "zh" ? "\u5BE6\u969B " : "Actual ") + actual : ""].filter(Boolean).join(" \xB7 ")
          });
        } else if (o.status === "skipped") {
          const actual = formatActedAtLabel(o.actedAt);
          events.push({
            id: "dose-" + med.id + "-" + o.doseKey,
            at: toSafeEventTime(o.actedAt),
            kind: "skip",
            title: (lang === "zh" ? "\u5DF2\u7565\u904E\uFF1A" : "Skipped: ") + med.name,
            detail: [(lang === "zh" ? "\u9810\u5B9A " : "Sched. ") + timeLabel, actual ? (lang === "zh" ? "\u65BC " : "at ") + actual : "", lang === "zh" ? "\u7565\u904E\u6B64\u5291" : "Dose skipped"].filter(Boolean).join(" \xB7 ")
          });
        }
      });
    });
    if (isRecovered) {
      events.push({
        id: "recovered",
        at: toSafeEventTime(caseItem.recoveredAt || caseItem.updatedAt || (/* @__PURE__ */ new Date()).toISOString()),
        kind: "recovered",
        title: lang === "zh" ? "\u6A19\u793A\u70BA\u5DF2\u5EB7\u5FA9" : "Marked recovered",
        detail: ""
      });
    }
    const endOfToday = /* @__PURE__ */ new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const endMs = endOfToday.getTime();
    const occurred = events.filter((ev) => {
      if (!ev.at) return true;
      const t2 = new Date(ev.at).getTime();
      if (isNaN(t2)) return true;
      return t2 <= endMs;
    });
    return occurred.sort((a, b) => {
      const ta = a.at ? new Date(a.at).getTime() : 0;
      const tb = b.at ? new Date(b.at).getTime() : 0;
      return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
    });
  }, [caseItem, visits, sortedLogs, medicines, isRecovered, lang, formatTemp]);
  return /* @__PURE__ */ React.createElement("div", { className: "space-y-6" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl border border-sakura-100 p-4 shadow-sm" }, /* @__PURE__ */ React.createElement("p", { className: "text-[10px] font-bold uppercase tracking-wide text-sakura-600 mb-3" }, lang === "zh" ? "\u75C5\u7A0B\u968E\u6BB5" : "Care stages"), /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-1" }, stages.map((s, i) => /* @__PURE__ */ React.createElement("div", { key: s.id, className: "flex-1 flex flex-col items-center min-w-0" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center w-full" }, i > 0 && /* @__PURE__ */ React.createElement("div", { className: `h-0.5 flex-1 ${stages[i - 1].done ? "bg-sakura-300" : "bg-slate-100"}` }), /* @__PURE__ */ React.createElement("div", { className: `w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${s.done ? "bg-sakura-400 text-white" : i === currentStageIdx ? "bg-sakura-100 text-sakura-700 ring-2 ring-sakura-300" : "bg-slate-100 text-slate-400"}` }, i + 1), i < stages.length - 1 && /* @__PURE__ */ React.createElement("div", { className: `h-0.5 flex-1 ${s.done ? "bg-sakura-300" : "bg-slate-100"}` })), /* @__PURE__ */ React.createElement("span", { className: `text-[9px] mt-1.5 font-semibold text-center leading-tight ${s.done ? "text-sakura-700" : "text-slate-400"}` }, s.label))))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4 overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-3 -mx-5 -mt-5 mb-4 px-5 py-3.5 rounded-t-2xl bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("button", { onClick: onBack, className: "text-xs text-slate-600 hover:text-slate-900 font-semibold flex items-center gap-1 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "ArrowLeft", className: "w-4 h-4" }), /* @__PURE__ */ React.createElement("span", null, t.back || (lang === "zh" ? "\u8FD4\u56DE" : "Back"))), /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-2" }, /* @__PURE__ */ React.createElement("button", { onClick: () => onEditCase(caseItem), className: "bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "Edit3", className: "w-3.5 h-3.5" }), /* @__PURE__ */ React.createElement("span", null, t.editCase)), /* @__PURE__ */ React.createElement("button", { onClick: onOpenReport, className: "bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "FileText", className: "w-3.5 h-3.5" }), /* @__PURE__ */ React.createElement("span", null, t.generateReport)), /* @__PURE__ */ React.createElement("button", { onClick: onDeleteCase, className: "bg-sakura-50 hover:bg-sakura-100 text-sakura-500 p-2 rounded-xl transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "Trash2", className: "w-4 h-4" })))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-col sm:flex-row sm:items-center justify-between gap-3" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ React.createElement("h2", { className: "text-xl font-bold text-slate-900 leading-snug break-words" }, caseItem.title), /* @__PURE__ */ React.createElement("span", { className: `text-xs font-bold px-2.5 py-0.5 rounded-full ${caseItem.status === "Active" ? "bg-sakura-100 text-sakura-600" : "bg-emerald-100 text-emerald-700"}` }, caseItem.status === "Active" ? lang === "zh" ? "\u60A3\u75C5\u4E2D" : "Active" : lang === "zh" ? "\u5DF2\u5EB7\u5FA9" : "Recovered")), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 mt-1" }, t.onset, ": ", caseItem.startDate, " ", caseItem.doctorName ? `\u2022 ${t.doctor}: ${caseItem.doctorName}` : "")), /* @__PURE__ */ React.createElement("div", null, caseItem.status === "Active" ? /* @__PURE__ */ React.createElement("button", { onClick: () => onUpdateCaseStatus("Recovered"), className: "bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-xl transition shadow-xs" }, lang === "zh" ? "\u6A19\u8A18\u70BA\u5DF2\u5EB7\u5FA9" : "Mark Recovered") : /* @__PURE__ */ React.createElement("button", { onClick: () => onUpdateCaseStatus("Active"), className: "bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold px-3 py-2 rounded-xl transition" }, lang === "zh" ? "\u91CD\u65B0\u958B\u555F\u500B\u6848" : "Re-open Case"))), /* @__PURE__ */ React.createElement("div", { className: "bg-slate-50 p-4 rounded-xl border border-sakura-100/70 space-y-2 text-xs" }, caseItem.diagnosis && /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("strong", null, t.diagnosis, ":"), " ", /* @__PURE__ */ React.createElement("span", { className: "text-slate-800 font-medium" }, caseItem.diagnosis)), caseItem.doctorComments && /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("strong", null, t.doctorComments, ":"), " ", /* @__PURE__ */ React.createElement("span", { className: "text-slate-700 italic" }, caseItem.doctorComments)), caseItem.remarks && /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("strong", null, t.remarks, ":"), " ", /* @__PURE__ */ React.createElement("span", { className: "text-slate-700" }, caseItem.remarks)), caseItem.symptoms && caseItem.symptoms.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1 pt-1" }, caseItem.symptoms.map((s, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "bg-sakura-50 border border-sakura-200 text-sakura-800 text-[10px] px-2.5 py-0.5 rounded-full font-medium" }, s)))), caseItem.images && caseItem.images.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "space-y-2 pt-2 border-t" }, /* @__PURE__ */ React.createElement("h4", { className: "font-bold text-slate-800 text-xs flex items-center gap-1.5" }, /* @__PURE__ */ React.createElement(Icon, { name: "ImageIcon", className: "w-4 h-4 text-blue-600" }), /* @__PURE__ */ React.createElement("span", null, t.attachedPhotos, " (", caseItem.images.length, ")")), /* @__PURE__ */ React.createElement("div", { className: "flex items-center space-x-2 overflow-x-auto py-1" }, caseItem.images.map((imgSrc, idx) => /* @__PURE__ */ React.createElement("div", { key: idx, onClick: () => onPreviewImage(imgSrc), className: "relative group w-20 h-20 rounded-xl overflow-hidden border border-sakura-100 bg-slate-100 flex-shrink-0 cursor-pointer" }, /* @__PURE__ */ React.createElement("img", { src: imgSrc, alt: "Medical document", className: "w-full h-full object-cover" })))))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl border border-sakura-100 p-4 shadow-sm space-y-3" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-sm text-slate-800 flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Stethoscope", className: "w-4 h-4 text-sakura-500" }), t.medicalJourney || (lang === "zh" ? "\u8A3A\u75C7\u8207\u91AB\u56D1" : "Visits & advice")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onOpenAddVisit, className: "text-xs font-semibold text-sakura-600 bg-sakura-50 border border-sakura-200 px-2.5 py-1 rounded-lg flex items-center gap-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }), t.addVisit)), !(caseItem.visits && caseItem.visits.length) ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic" }, t.noVisitsYet) : /* @__PURE__ */ React.createElement("div", { className: "space-y-2" }, [...caseItem.visits].sort((a, b) => new Date(a.date) - new Date(b.date)).map((v) => /* @__PURE__ */ React.createElement("div", { key: v.id, className: "rounded-xl border border-sakura-100 bg-sakura-50/40 p-3 text-xs space-y-1" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between gap-2 flex-wrap" }, /* @__PURE__ */ React.createElement("span", { className: "font-semibold text-slate-800" }, v.date, " \xB7 ", v.type === "followup" ? t.visitFollowup || "Follow-up" : v.type === "advice" ? t.visitAdvice || "Advice" : t.visitConsultation || "Consultation"), /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1" }, v.doctorName && /* @__PURE__ */ React.createElement("span", { className: "text-slate-500 mr-1" }, v.doctorName), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onEditVisit && onEditVisit(v), className: "p-1 text-slate-400 hover:text-slate-700" }, /* @__PURE__ */ React.createElement(Icon, { name: "Edit3", className: "w-3.5 h-3.5" })), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDeleteVisit && onDeleteVisit(v.id), className: "p-1 text-sakura-400 hover:text-sakura-600" }, /* @__PURE__ */ React.createElement(Icon, { name: "Trash2", className: "w-3.5 h-3.5" })))), v.diagnosis && /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("span", { className: "text-slate-500" }, lang === "zh" ? "\u8A3A\u65B7" : "Diagnosis", ":"), " ", v.diagnosis), v.advice && /* @__PURE__ */ React.createElement("p", { className: "text-slate-700 italic" }, v.advice), v.outcome && /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("span", { className: "text-slate-500" }, t.visitOutcome, ":"), " ", v.outcome), v.image && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onPreviewImage && onPreviewImage(v.image), className: "mt-1 block" }, /* @__PURE__ */ React.createElement("img", { src: v.image, alt: "", className: "h-16 rounded-lg border border-sakura-100 object-cover" })))))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-sm flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Pill", className: "w-4 h-4 text-blue-600" }), /* @__PURE__ */ React.createElement("span", null, t.prescribedMeds, " (", medicines.length, ")")), /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddMed, className: "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 font-semibold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }), /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u65B0\u589E\u85E5\u7269" : "Add Meds"))), medicines.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-400 italic text-center py-4" }, lang === "zh" ? "\u6B64\u500B\u6848\u5C1A\u672A\u65B0\u589E\u8655\u65B9\u85E5\u7269\u3002" : "No prescribed medicines added to this case.") : /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3" }, medicines.map((m) => {
    const isTakenToday = isMedTakenToday(m, todayStr);
    const isSkippedToday = isMedSkippedToday(m, todayStr);
    const isLate = isMedLateToday(m, todayStr);
    return /* @__PURE__ */ React.createElement("div", { key: m.id, className: `border p-3.5 rounded-2xl space-y-3 flex flex-col ${isLate ? "bg-amber-50/70 border-amber-200" : "bg-slate-50 border-sakura-100"}` }, /* @__PURE__ */ React.createElement("div", { className: "flex items-start gap-2" }, /* @__PURE__ */ React.createElement("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5 flex-wrap" }, /* @__PURE__ */ React.createElement("h4", { className: "font-bold text-slate-900 text-xs leading-snug break-words" }, m.name), isLate && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-amber-500 text-white" }, lang === "zh" ? "\u9072\u5230" : "Late"), isSkippedToday && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-slate-500 text-white" }, lang === "zh" ? "\u5DF2\u7565\u904E" : "Skipped"), isTakenToday && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-emerald-500 text-white" }, lang === "zh" ? "\u5DF2\u670D\u85E5" : "Taken")), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-0.5" }, m.dosage, " \u2022 ", m.frequency), (m.startDate || m.durationDays) && /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-sakura-600 mt-0.5" }, m.startDate ? m.startDate : "", m.durationDays ? lang === "zh" ? ` \xB7 ${m.durationDays} \u5929` : ` \xB7 ${m.durationDays} days` : "")), /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1 shrink-0" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onEditMed(m), title: lang === "zh" ? "\u7DE8\u8F2F" : "Edit", className: "w-10 min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-xl border border-sakura-100 bg-white" }, /* @__PURE__ */ React.createElement(Icon, { name: "Edit3", className: "w-4 h-4" })), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDeleteMed(m.id), title: lang === "zh" ? "\u522A\u9664" : "Delete", className: "w-10 min-h-[40px] flex items-center justify-center text-sakura-500 hover:text-sakura-700 rounded-xl border border-sakura-100 bg-white" }, /* @__PURE__ */ React.createElement(Icon, { name: "Trash2", className: "w-4 h-4" })))), m.doseTimes && m.doseTimes.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1" }, m.doseTimes.map((tm, i) => /* @__PURE__ */ React.createElement("span", { key: i, className: "text-[10px] font-mono font-semibold bg-white text-sakura-700 border border-sakura-100 px-2 py-0.5 rounded-full" }, tm))), /* @__PURE__ */ React.createElement("div", { className: "space-y-1.5 pt-0.5" }, getTodayDoseSlots(m, todayStr).map((slot) => /* @__PURE__ */ React.createElement("div", { key: slot.doseKey, className: `flex items-center gap-1.5 rounded-xl border px-2 py-1.5 ${slot.status === "taken" ? "bg-emerald-50 border-emerald-200" : slot.status === "skipped" ? "bg-slate-100 border-slate-200" : slot.isLate ? "bg-amber-50 border-amber-200" : "bg-white border-sakura-100"}` }, /* @__PURE__ */ React.createElement("span", { className: "text-[11px] font-mono font-bold text-slate-700 w-12 shrink-0" }, slot.time || (lang === "zh" ? "\u5168\u65E5" : "Day")), /* @__PURE__ */ React.createElement("span", { className: `text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full ${slot.status === "taken" ? "bg-emerald-500 text-white" : slot.status === "skipped" ? "bg-slate-500 text-white" : slot.isLate ? "bg-amber-500 text-white" : "bg-sakura-400 text-white"}` }, slot.status === "taken" ? lang === "zh" ? "\u5DF2\u670D" : "Took" : slot.status === "skipped" ? lang === "zh" ? "\u7565\u904E" : "Skip" : slot.isLate ? lang === "zh" ? "\u9072\u5230" : "Late" : lang === "zh" ? "\u5F85\u670D" : "Due"), slot.status === "taken" && slot.actedAt && /* @__PURE__ */ React.createElement("span", { className: "text-[10px] text-emerald-800 font-medium truncate" }, lang === "zh" ? "\u5BE6\u969B " : "at ", formatActedAtLabel(slot.actedAt)), /* @__PURE__ */ React.createElement("div", { className: "flex-1" }), slot.status === "pending" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => onDoseAction ? onDoseAction(m.id, slot.doseKey, "taken") : onRecordIntake(m.id),
        className: "min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sakura-400 text-white flex items-center gap-1"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "Check", className: "w-3.5 h-3.5" }),
      t.takeNow
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => onDoseAction ? onDoseAction(m.id, slot.doseKey, "skipped") : onSkipMed && onSkipMed(m.id),
        className: "min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600"
      },
      lang === "zh" ? "\u7565\u904E" : "Skip"
    )) : /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => onDoseAction && onDoseAction(m.id, slot.doseKey, "undo"),
        className: "min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600"
      },
      lang === "zh" ? "\u64A4\u92B7" : "Undo"
    )))));
  }))), /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl p-5 border border-sakura-100 shadow-sm space-y-4" }, /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between flex-wrap gap-2" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-sm flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Activity", className: "w-4 h-4 text-sakura-500" }), /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u75C5\u7A0B\u6B77\u7A0B" : "Care journey", " (", journeyEvents.length, ")")), /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddVisit, className: "bg-white border border-sakura-200 text-sakura-700 font-semibold px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }), t.addVisit), /* @__PURE__ */ React.createElement("button", { onClick: onOpenAddLog, className: "bg-sakura-400 hover:bg-sakura-500 text-white font-semibold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-3.5 h-3.5" }), /* @__PURE__ */ React.createElement("span", null, t.logVitals)))), /* @__PURE__ */ React.createElement(
    TimelineList,
    {
      theme: "sakura",
      order: "asc",
      items: mapCareJourneyToTimelineItems(journeyEvents, { onEditLog, onDeleteLog, lang }),
      empty: /* @__PURE__ */ React.createElement("div", { className: "text-center py-8 space-y-2 anim-fade-up" }, /* @__PURE__ */ React.createElement("div", { className: "text-3xl" }, "\u{1FA7A}"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 font-medium" }, lang === "zh" ? "\u5C1A\u7121\u6B77\u7A0B\u7D00\u9304" : "No journey events yet"), /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-400" }, lang === "zh" ? "\u8A18\u9304\u9AD4\u6EAB\u3001\u75C7\u72C0\u6216\u8A3A\u75C7\uFF0C\u75C5\u7A0B\u6703\u986F\u793A\u5728\u9019\u88E1\u3002" : "Log vitals, symptoms, or a visit \u2014 the journey will appear here."))
    }
  )));
}
function MemberProfileModal({ member, onClose, onEditMember, onDeleteMember, t, lang }) {
  if (!member) return null;
  const age = typeof getMemberAge === "function" ? getMemberAge(member) : member.age;
  const row = (label, value) => /* @__PURE__ */ React.createElement("div", { className: "flex items-start justify-between gap-3 py-3.5 border-b border-sakura-50 last:border-0" },
    /* @__PURE__ */ React.createElement("span", { className: "text-[12px] font-semibold text-slate-400 shrink-0" }, label),
    /* @__PURE__ */ React.createElement("span", { className: "text-[14px] font-medium text-slate-800 text-right break-words" }, value || "—")
  );
  return /* @__PURE__ */ React.createElement("div", {
    className: "fixed inset-0 bg-slate-900/40 backdrop-blur-md z-[70] flex items-center justify-center p-3",
    style: { paddingTop: "max(0.75rem, env(safe-area-inset-top))", paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }
  }, /* @__PURE__ */ React.createElement("div", {
    className: "bg-[#FAF6F0] rounded-[28px] max-w-sm w-full shadow-2xl border border-sakura-100 flex flex-col overflow-hidden",
    style: { maxHeight: "min(90dvh, 90vh)" }
  },
    /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between px-4 pt-4" },
      /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "w-10 h-10 rounded-full bg-white border border-sakura-100 flex items-center justify-center text-slate-500 shadow-sm" }, /* @__PURE__ */ React.createElement(Icon, { name: "ArrowLeft", className: "w-5 h-5" })),
      /* @__PURE__ */ React.createElement("span", { className: "text-[13px] font-semibold text-slate-500" }, t.memberProfile || (lang === "zh" ? "成員資料" : "Profile")),
      /* @__PURE__ */ React.createElement("div", { className: "w-10" })
    ),
    /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-h-0 overflow-y-auto px-5 pb-5 pt-2" },
      /* Hero */
      /* @__PURE__ */ React.createElement("div", { className: "flex flex-col items-center text-center pt-2 pb-5" },
        /* @__PURE__ */ React.createElement("div", { className: `w-28 h-28 rounded-[32px] ${member.avatarBg || "bg-sakura-300"} flex items-center justify-center text-6xl shadow-lg ring-4 ring-white border border-sakura-100` }, member.avatarEmoji || "\u{1F9D1}"),
        /* @__PURE__ */ React.createElement("h3", { className: "mt-4 text-xl font-bold text-slate-900 tracking-tight" }, member.name),
        /* @__PURE__ */ React.createElement("p", { className: "mt-1 text-[13px] text-slate-500 font-medium" }, member.relation || "", age != null && age !== "" ? ` · ${age}` : "")
      ),
      /* Details card */
      /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 px-4 shadow-sm" },
        row(t.sex || (lang === "zh" ? "性別" : "Sex"), member.sex === "Female" ? (t.female || "Female") : (t.male || "Male")),
        row(t.age || (lang === "zh" ? "年齡" : "Age"), age != null && age !== "" ? String(age) : "—"),
        row(lang === "zh" ? "出生日期" : "Date of birth", member.dob || "—"),
        row(t.bloodType || (lang === "zh" ? "血型" : "Blood type"), member.bloodType || "N/A"),
        row(t.allergies || (lang === "zh" ? "過敏" : "Allergies"), member.allergies),
        row(t.medicalHistory || (lang === "zh" ? "病史" : "History"), member.medicalHistory)
      ),
      /* Actions */
      /* @__PURE__ */ React.createElement("div", { className: "mt-4 space-y-2.5" },
        /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onEditMember && onEditMember(member), className: "w-full min-h-[48px] rounded-2xl bg-sakura-400 hover:bg-sakura-500 text-white text-[14px] font-semibold shadow-sm" }, lang === "zh" ? "編輯資料" : "Edit profile"),
        onDeleteMember && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onDeleteMember(member), className: "w-full min-h-[44px] rounded-2xl bg-white border border-rose-200 text-rose-600 text-[13px] font-semibold" }, lang === "zh" ? "刪除成員" : "Delete member")
      )
    )
  ));
}


function AddEditMemberModal({ memberToEdit, onClose, onSave, t, lang }) {
  const isEdit = !!memberToEdit;
  const [name, setName] = useState(memberToEdit ? memberToEdit.name : "");
  const [relation, setRelation] = useState(memberToEdit ? memberToEdit.relation : (lang === "zh" ? "兒子" : "Son"));
  const [sex, setSex] = useState(memberToEdit ? memberToEdit.sex || "Male" : "Male");
  const [dob, setDob] = useState(memberToEdit ? memberToEdit.dob || "" : "");
  const [age, setAge] = useState(memberToEdit && memberToEdit.age != null && memberToEdit.age !== "" ? String(memberToEdit.age) : "");
  const [bloodType, setBloodType] = useState(memberToEdit ? memberToEdit.bloodType || "N/A" : "N/A");
  const [allergies, setAllergies] = useState(memberToEdit ? memberToEdit.allergies || "" : "");
  const [medicalHistory, setMedicalHistory] = useState(memberToEdit ? memberToEdit.medicalHistory || "" : "");
  const [avatarBg, setAvatarBg] = useState(memberToEdit ? memberToEdit.avatarBg || "bg-sakura-300" : "bg-sakura-300");
  const [avatarEmoji, setAvatarEmoji] = useState(memberToEdit ? memberToEdit.avatarEmoji || "\u{1F9D1}" : "\u{1F9D1}");
  const [showCustomEmoji, setShowCustomEmoji] = useState(false);
  const [customEmojiInput, setCustomEmojiInput] = useState("");

  const PREDEFINED_AVATARS = [
    { id: "a1", bg: "bg-sakura-300" }, { id: "a2", bg: "bg-sakura-400" }, { id: "a3", bg: "bg-pink-200" },
    { id: "a4", bg: "bg-amber-100" }, { id: "a5", bg: "bg-orange-100" }, { id: "a6", bg: "bg-emerald-200" },
    { id: "a7", bg: "bg-sky-200" }, { id: "a8", bg: "bg-violet-200" }, { id: "a9", bg: "bg-teal-200" },
    { id: "a10", bg: "bg-stone-300" }
  ];
  const ASIAN_FACE_EMOJIS = ["\u{1F989}", "\u{1F9D1}", "\u{1F468}", "\u{1F469}", "\u{1F466}", "\u{1F467}", "\u{1F474}", "\u{1F475}"];
  const relationOptions = lang === "zh"
    ? ["本人", "父親", "母親", "兒子", "女兒", "配偶", "祖父", "祖母", "其他"]
    : ["Self", "Father", "Mother", "Son", "Daughter", "Spouse", "Grandfather", "Grandmother", "Other"];

  const fieldCls = "mt-1.5 w-full rounded-2xl border border-sakura-200/80 bg-[#FAF6F0]/50 px-4 py-3.5 text-[15px] text-slate-800 outline-none focus:ring-2 focus:ring-sakura-300 focus:border-sakura-300 placeholder:text-slate-400";
  const labelCls = "text-[13px] font-semibold text-slate-600";

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const fromDob = calcAgeFromDob(dob);
    const ageVal = fromDob != null ? fromDob : age ? parseInt(age, 10) : "";
    onSave({
      id: memberToEdit ? memberToEdit.id : "f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      name: name.trim(),
      relation,
      sex,
      dob: dob || "",
      age: ageVal === "" || isNaN(ageVal) ? "" : ageVal,
      bloodType,
      allergies: allergies.trim(),
      medicalHistory: medicalHistory.trim(),
      avatarBg,
      avatarEmoji: avatarEmoji || "\u{1F9D1}",
      avatarImage: memberToEdit ? memberToEdit.avatarImage || null : null
    });
  };

  return /* @__PURE__ */ React.createElement("div", {
    className: "fixed inset-0 bg-slate-900/40 backdrop-blur-md z-[75] flex items-center justify-center p-3",
    style: { paddingTop: "max(0.75rem, env(safe-area-inset-top))", paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }
  }, /* @__PURE__ */ React.createElement("div", {
    className: "bg-[#FAF6F0] rounded-[28px] max-w-sm w-full shadow-2xl border border-sakura-100 flex flex-col overflow-hidden",
    style: { maxHeight: "min(92dvh, 92vh)" }
  },
    /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between px-4 pt-4" },
      /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "w-10 h-10 rounded-full bg-white border border-sakura-100 flex items-center justify-center text-slate-500 shadow-sm" }, /* @__PURE__ */ React.createElement(Icon, { name: "ArrowLeft", className: "w-5 h-5" })),
      /* @__PURE__ */ React.createElement("span", { className: "text-[13px] font-semibold text-slate-500" }, isEdit ? (lang === "zh" ? "編輯成員" : "Edit member") : (lang === "zh" ? "新增成員" : "Add member")),
      /* @__PURE__ */ React.createElement("div", { className: "w-10" })
    ),
    /* @__PURE__ */ React.createElement("form", { id: "member-form", onSubmit: handleSubmit, className: "flex-1 min-h-0 overflow-y-auto px-5 pb-5 pt-2 space-y-4" },
      /* Hero avatar */
      /* @__PURE__ */ React.createElement("div", { className: "flex flex-col items-center text-center pt-1 pb-2" },
        /* @__PURE__ */ React.createElement("div", { className: `w-28 h-28 rounded-[32px] ${avatarBg} flex items-center justify-center text-6xl shadow-lg ring-4 ring-white border border-sakura-100` }, avatarEmoji),
        /* @__PURE__ */ React.createElement("p", { className: "mt-3 text-[11px] font-bold uppercase tracking-wider text-slate-400" }, lang === "zh" ? "頭像" : "Avatar")
      ),
      /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 p-4 space-y-3 shadow-sm" },
        /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap justify-center gap-2" }, PREDEFINED_AVATARS.map((a) => /* @__PURE__ */ React.createElement("button", {
          key: a.id, type: "button", onClick: () => setAvatarBg(a.bg),
          className: `w-9 h-9 rounded-2xl ${a.bg} transition ${avatarBg === a.bg ? "ring-2 ring-offset-2 ring-sakura-400 scale-105" : "opacity-90"}`
        }))),
        /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap justify-center gap-1.5 pt-1" }, ASIAN_FACE_EMOJIS.map((em) => /* @__PURE__ */ React.createElement("button", {
          key: em, type: "button", onClick: () => { setAvatarEmoji(em); setShowCustomEmoji(false); },
          className: `w-11 h-11 rounded-2xl text-xl flex items-center justify-center border transition ${avatarEmoji === em ? "border-sakura-400 bg-sakura-50" : "border-slate-100 bg-white"}`
        }, em)), /* @__PURE__ */ React.createElement("button", {
          type: "button", onClick: () => setShowCustomEmoji(!showCustomEmoji),
          className: "w-11 h-11 rounded-2xl border border-dashed border-sakura-300 text-sakura-500 text-lg font-bold"
        }, "+")),
        showCustomEmoji && /* @__PURE__ */ React.createElement("div", { className: "flex gap-2" },
          /* @__PURE__ */ React.createElement("input", { type: "text", maxLength: 4, value: customEmojiInput, onChange: (e) => setCustomEmojiInput(e.target.value), className: fieldCls + " flex-1", placeholder: lang === "zh" ? "貼上表情" : "Paste emoji" }),
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => { if (customEmojiInput.trim()) { setAvatarEmoji(customEmojiInput.trim()); setShowCustomEmoji(false); } }, className: "px-3 rounded-2xl bg-sakura-400 text-white text-xs font-semibold" }, lang === "zh" ? "使用" : "Use")
        )
      ),
      /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 p-4 space-y-3.5 shadow-sm" },
        /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "姓名 *" : "Name *"), /* @__PURE__ */ React.createElement("input", { required: true, value: name, onChange: (e) => setName(e.target.value), className: fieldCls, placeholder: lang === "zh" ? "例如：小明" : "e.g. Alex" })),
        /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-3" },
          /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "關係" : "Relationship"), /* @__PURE__ */ React.createElement("select", { value: relation, onChange: (e) => setRelation(e.target.value), className: fieldCls }, relationOptions.map((r) => /* @__PURE__ */ React.createElement("option", { key: r, value: r }, r)))),
          /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "性別" : "Sex"), /* @__PURE__ */ React.createElement("select", { value: sex, onChange: (e) => setSex(e.target.value), className: fieldCls }, /* @__PURE__ */ React.createElement("option", { value: "Male" }, t.male || "Male"), /* @__PURE__ */ React.createElement("option", { value: "Female" }, t.female || "Female")))
        ),
        /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-3" },
          /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "出生日期" : "Date of birth"), /* @__PURE__ */ React.createElement("input", { type: "date", value: dob, onChange: (e) => setDob(e.target.value), className: fieldCls })),
          /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "或年齡" : "Or age"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", max: "120", value: age, onChange: (e) => setAge(e.target.value), className: fieldCls, placeholder: "0–120" }))
        ),
        /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "血型" : "Blood type"), /* @__PURE__ */ React.createElement("select", { value: bloodType, onChange: (e) => setBloodType(e.target.value), className: fieldCls }, ["N/A", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => /* @__PURE__ */ React.createElement("option", { key: b, value: b }, b)))),
        /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "過敏" : "Allergies"), /* @__PURE__ */ React.createElement("input", { value: allergies, onChange: (e) => setAllergies(e.target.value), className: fieldCls, placeholder: lang === "zh" ? "例如：盤尼西林" : "e.g. Penicillin" })),
        /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "已知病史" : "Medical history"), /* @__PURE__ */ React.createElement("input", { value: medicalHistory, onChange: (e) => setMedicalHistory(e.target.value), className: fieldCls, placeholder: lang === "zh" ? "例如：哮喘" : "e.g. Asthma" }))
      ),
      /* @__PURE__ */ React.createElement("button", { type: "submit", className: "w-full min-h-[52px] rounded-2xl bg-sakura-400 hover:bg-sakura-500 text-white text-[15px] font-semibold shadow-sm" }, isEdit ? (lang === "zh" ? "儲存變更" : "Save changes") : (lang === "zh" ? "新增成員" : "Add member"))
    )
  ));
}


function AddCaseModal({ member, caseToEdit, onClose, onSave, t, lang }) {
  const [title, setTitle] = useState(caseToEdit ? caseToEdit.title : "");
  const [startDate, setStartDate] = useState(caseToEdit ? caseToEdit.startDate : (() => getLocalDateString()));
  const [doctorName, setDoctorName] = useState(caseToEdit ? caseToEdit.doctorName || "" : "");
  const [diagnosis, setDiagnosis] = useState(caseToEdit ? caseToEdit.diagnosis || "" : "");
  const [doctorComments, setDoctorComments] = useState(caseToEdit ? caseToEdit.doctorComments || "" : "");
  const [remarks, setRemarks] = useState(caseToEdit ? caseToEdit.remarks || "" : "");
  const [selectedSymptoms, setSelectedSymptoms] = useState(caseToEdit ? caseToEdit.symptoms || [] : []);
  const [customSymptom, setCustomSymptom] = useState("");
  const [images, setImages] = useState(caseToEdit ? caseToEdit.images || [] : []);
  const symptomList = lang === "zh" ? PREDEFINED_SYMPTOMS_ZH : PREDEFINED_SYMPTOMS_EN;
  const toggleSymptom = (sym) => {
    if (selectedSymptoms.includes(sym)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== sym));
    } else {
      setSelectedSymptoms([...selectedSymptoms, sym]);
    }
  };
  const handleAddCustom = (e) => {
    e.preventDefault();
    if (customSymptom.trim() && !selectedSymptoms.includes(customSymptom.trim())) {
      setSelectedSymptoms([...selectedSymptoms, customSymptom.trim()]);
      setCustomSymptom("");
    }
  };
  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      const compressed = await compressImage(file);
      setImages((prev) => [...prev, compressed]);
    }
  };
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      ...caseToEdit || {},
      id: caseToEdit ? caseToEdit.id : "c_" + Date.now(),
      memberId: member ? member.id : caseToEdit ? caseToEdit.memberId : "",
      title: title.trim(),
      startDate,
      status: caseToEdit ? caseToEdit.status : "Active",
      doctorName: doctorName.trim(),
      diagnosis: diagnosis.trim(),
      doctorComments: doctorComments.trim(),
      visits: caseToEdit ? caseToEdit.visits || [] : [],
      symptoms: selectedSymptoms,
      remarks: remarks.trim(),
      images
    });
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full shadow-2xl modal-sheet flex flex-col overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base leading-snug break-words" }, caseToEdit ? t.editCase : `${t.logNewIllness} (${member ? member.name : ""})`), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-slate-400 hover:text-slate-600 p-1 shrink-0" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" }))), /* @__PURE__ */ React.createElement("form", { id: "case-form", onSubmit: handleSubmit, className: "flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-4 text-xs" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u60A3\u75C5\u540D\u7A31 *" : "Sickness Title *"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      required: true,
      placeholder: t.phCaseTitle,
      value: title,
      onChange: (e) => setTitle(e.target.value),
      className: "w-full p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3" }, /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.onset), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: startDate,
      onChange: (e) => setStartDate(e.target.value),
      className: "w-full min-w-0 p-2.5 border rounded-xl bg-white outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.doctor), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phDoctor,
      value: doctorName,
      onChange: (e) => setDoctorName(e.target.value),
      className: "w-full min-w-0 p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  ))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.diagnosis), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phDiagnosis,
      value: diagnosis,
      onChange: (e) => setDiagnosis(e.target.value),
      className: "w-full p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u9078\u64C7\u75C7\u72C0 (\u53EF\u8907\u9078)" : "Select Symptoms (Multiple)"), selectedSymptoms.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 mb-2" }, selectedSymptoms.map((sym) => /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      key: "csel-" + sym,
      onClick: () => toggleSymptom(sym),
      className: "inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-full font-semibold bg-sakura-400 text-white shadow-sm"
    },
    sym,
    /* @__PURE__ */ React.createElement("span", { className: "opacity-80" }, "\xD7")
  ))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 bg-slate-50 border border-sakura-100 rounded-xl" }, symptomList.map((sym) => {
    const active = selectedSymptoms.includes(sym);
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: sym,
        onClick: () => toggleSymptom(sym),
        className: `px-2.5 py-1 rounded-full font-medium transition ${active ? "bg-sakura-400 text-white shadow-sm" : "bg-white text-sakura-800 border border-sakura-200 hover:bg-sakura-100"}`
      },
      sym
    );
  })), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 mt-2" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phCustomSymptom,
      value: customSymptom,
      onChange: (e) => setCustomSymptom(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          handleAddCustom(e);
        }
      },
      className: "flex-1 p-2 border rounded-xl text-xs outline-none focus:ring-2 focus:ring-sakura-300"
    }
  ), /* @__PURE__ */ React.createElement("button", { onClick: handleAddCustom, type: "button", className: "px-3 py-2 bg-sakura-400 text-white font-semibold rounded-xl min-h-[44px]" }, lang === "zh" ? "\u65B0\u589E" : "Add"))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.doctorComments), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      rows: 2,
      placeholder: t.phDoctorComments,
      value: doctorComments,
      onChange: (e) => setDoctorComments(e.target.value),
      className: "w-full p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.remarks), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phRemarks,
      value: remarks,
      onChange: (e) => setRemarks(e.target.value),
      className: "w-full p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.attachImages), /* @__PURE__ */ React.createElement("label", { className: "border-2 border-dashed border-slate-300 rounded-xl p-3 flex flex-col items-center justify-center text-center cursor-pointer hover:bg-slate-50 transition" }, /* @__PURE__ */ React.createElement(Icon, { name: "ImageIcon", className: "w-5 h-5 text-slate-400 mb-1" }), /* @__PURE__ */ React.createElement("span", { className: "text-[11px] text-slate-600" }, t.selectImagePrompt), /* @__PURE__ */ React.createElement("input", { type: "file", accept: "image/*", multiple: true, onChange: handleImageUpload, className: "hidden" })), images.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 overflow-x-auto py-2" }, images.map((img, i) => /* @__PURE__ */ React.createElement("div", { key: i, className: "relative w-14 h-14 rounded-lg overflow-hidden border" }, /* @__PURE__ */ React.createElement("img", { src: img, alt: "preview", className: "w-full h-full object-cover" }), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setImages(images.filter((_, idx) => idx !== i)),
      className: "absolute top-0.5 right-0.5 bg-sakura-400 text-white p-0.5 rounded-full"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-3 h-3" })
  )))))), /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex justify-end gap-2 px-5 pt-3 border-t border-sakura-100 bg-white modal-footer-safe" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "px-4 py-2.5 border rounded-xl font-semibold text-slate-600 text-xs" }, t.cancel), /* @__PURE__ */ React.createElement("button", { type: "submit", form: "case-form", className: "px-4 py-2.5 bg-sakura-400 text-white rounded-xl font-semibold hover:bg-sakura-500 text-xs" }, t.save))));
}
function AddLogModal({ caseId, logToEdit, onClose, onSave, tempUnit, lang, t }) {
  const [tempC, setTempC] = useState(() => {
    if (logToEdit && hasValidTemp(logToEdit.tempC)) {
      const n = Number(logToEdit.tempC);
      return tempUnit === "F" ? (n * 9 / 5 + 32).toFixed(1) : n.toFixed(1);
    }
    return "";
  });
  const [timestamp, setTimestamp] = useState(() => toDatetimeLocalValue(logToEdit ? logToEdit.timestamp : null));
  const [selectedSymptoms, setSelectedSymptoms] = useState(logToEdit ? logToEdit.symptoms || [] : []);
  const [customSymptom, setCustomSymptom] = useState("");
  const [notes, setNotes] = useState(logToEdit ? logToEdit.notes || "" : "");
  const [formError, setFormError] = useState("");
  const symptomList = lang === "zh" ? PREDEFINED_SYMPTOMS_ZH : PREDEFINED_SYMPTOMS_EN;
  const toggleSymptom = (sym) => {
    setFormError("");
    if (selectedSymptoms.includes(sym)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== sym));
    } else {
      setSelectedSymptoms([...selectedSymptoms, sym]);
    }
  };
  const handleAddCustomSymptom = (e) => {
    if (e) e.preventDefault();
    const v = customSymptom.trim();
    if (!v) return;
    setFormError("");
    if (!selectedSymptoms.includes(v)) {
      setSelectedSymptoms([...selectedSymptoms, v]);
    }
    setCustomSymptom("");
  };
  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmedTemp = String(tempC != null ? tempC : "").trim();
    let finalTempC = null;
    if (trimmedTemp !== "") {
      const parsedTemp = parseFloat(trimmedTemp);
      if (!isNaN(parsedTemp)) {
        finalTempC = tempUnit === "F" ? (parsedTemp - 32) * 5 / 9 : parsedTemp;
      }
    }
    if (finalTempC === null && selectedSymptoms.length === 0 && !notes.trim()) {
      setFormError(lang === "zh" ? "\u8ACB\u81F3\u5C11\u586B\u5BEB\u9AD4\u6EAB\u3001\u9078\u64C7\u75C7\u72C0\u6216\u8F38\u5165\u5099\u8A3B\u5176\u4E2D\u4E00\u9805" : "Please enter a temperature, select a symptom, or add a note");
      return;
    }
    let saveTs = timestamp;
    if (saveTs && saveTs.length === 16) saveTs = saveTs + ":00";
    onSave({
      id: logToEdit ? logToEdit.id : "l_" + Date.now(),
      caseId,
      timestamp: saveTs,
      tempC: finalTempC,
      symptoms: selectedSymptoms,
      notes: notes.trim()
    });
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-sm w-full shadow-2xl modal-sheet flex flex-col overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base leading-snug break-words" }, logToEdit ? t.editLog : t.logVitals), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-slate-400 hover:text-slate-600 p-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" }))), /* @__PURE__ */ React.createElement("form", { id: "log-form", onSubmit: handleSubmit, className: "flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-4 text-xs" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u9AD4\u6EAB\uFF08\u9078\u586B\uFF09" : "Body Temperature (Optional)", " (\xB0", tempUnit, ")"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      step: "0.1",
      inputMode: "decimal",
      placeholder: tempUnit === "F" ? lang === "zh" ? "\u9078\u586B\uFF0C\u4F8B\uFF1A98.6" : "Optional, e.g. 98.6" : lang === "zh" ? "\u9078\u586B\uFF0C\u4F8B\uFF1A37.0" : "Optional, e.g. 37.0",
      value: tempC,
      onChange: (e) => {
        setTempC(e.target.value);
        setFormError("");
      },
      className: "w-full p-3 border rounded-xl text-lg font-bold text-center outline-none focus:ring-2 focus:ring-sakura-300"
    }
  ), /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-400 mt-1" }, lang === "zh" ? "\u5982\u672A\u91CF\u5EA6\u9AD4\u6EAB\uFF0C\u53EF\u7559\u7A7A\u4E26\u53EA\u8A18\u9304\u75C7\u72C0\u6216\u5099\u8A3B" : "Leave blank to log symptoms or notes without a temperature")), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u65E5\u671F\u8207\u6642\u9593" : "Date & Time"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "datetime-local",
      required: true,
      value: timestamp,
      onChange: (e) => setTimestamp(e.target.value),
      className: "w-full p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u7576\u524D\u75C7\u72C0" : "Current Symptoms"), selectedSymptoms.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 mb-2" }, selectedSymptoms.map((sym) => /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      key: "sel-" + sym,
      onClick: () => toggleSymptom(sym),
      className: "inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-full font-semibold bg-sakura-400 text-white shadow-sm"
    },
    sym,
    /* @__PURE__ */ React.createElement("span", { className: "opacity-80" }, "\xD7")
  ))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-slate-50 border border-sakura-100 rounded-xl" }, symptomList.map((sym) => {
    const active = selectedSymptoms.includes(sym);
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: sym,
        onClick: () => toggleSymptom(sym),
        className: `px-2.5 py-0.5 text-[11px] rounded-full font-medium transition ${active ? "bg-sakura-400 text-white shadow-sm" : "bg-white text-sakura-800 border border-sakura-200 hover:bg-sakura-50"}`
      },
      sym
    );
  })), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 mt-2" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      value: customSymptom,
      onChange: (e) => setCustomSymptom(e.target.value),
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          handleAddCustomSymptom(e);
        }
      },
      placeholder: lang === "zh" ? "\u81EA\u8A02\u75C7\u72C0\u2026" : "Custom symptom\u2026",
      className: "flex-1 p-2.5 border border-sakura-100 rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  ), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: handleAddCustomSymptom, className: "px-3 py-2 bg-sakura-400 text-white rounded-xl text-xs font-semibold min-h-[44px]" }, lang === "zh" ? "\u52A0\u5165" : "Add"))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u751F\u547D\u9AD4\u5FB5\u5099\u8A3B" : "Remarks / Vitals Note"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phLogNotes,
      value: notes,
      onChange: (e) => {
        setNotes(e.target.value);
        setFormError("");
      },
      className: "w-full p-2.5 border rounded-xl outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), formError && /* @__PURE__ */ React.createElement("p", { className: "text-sakura-600 text-[11px] font-semibold bg-sakura-50 border border-sakura-200 rounded-xl px-3 py-2" }, formError)), /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex justify-end gap-2 px-5 pt-3 border-t border-sakura-100 bg-white modal-footer-safe" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "px-4 py-2.5 border rounded-xl font-semibold text-slate-600 text-xs" }, t.cancel), /* @__PURE__ */ React.createElement("button", { type: "submit", form: "log-form", className: "px-4 py-2.5 bg-sakura-400 text-white rounded-xl font-semibold hover:bg-sakura-500 text-xs" }, t.save))));
}
function AddMultiMedModal({ caseId, medToEdit, onClose, onSaveBatch, t, lang }) {
  const [medList, setMedList] = useState(() => {
    var _a;
    const today = getLocalDateString();
    if (medToEdit) {
      return [{
        name: medToEdit.name,
        dosage: medToEdit.dosage,
        frequency: medToEdit.frequency,
        doseTimesStr: (medToEdit.doseTimes || []).join(", "),
        draftTime: "",
        startDate: medToEdit.startDate || "",
        durationDays: (_a = medToEdit.durationDays) != null ? _a : "",
        notes: medToEdit.notes || ""
      }];
    }
    return [{ name: "", dosage: "", frequency: lang === "zh" ? "\u6BCF\u65E53\u6B21" : "3 times a day", doseTimesStr: "08:00, 13:00, 19:00", draftTime: "", startDate: today, durationDays: "", notes: "" }];
  });
  const handleAddField = () => {
    setMedList([
      ...medList,
      { name: "", dosage: "", frequency: lang === "zh" ? "\u6BCF6\u5C0F\u6642\u4E00\u6B21" : "Every 6 hours", doseTimesStr: "08:00, 14:00, 20:00", draftTime: "", startDate: getLocalDateString(), durationDays: "", notes: "" }
    ]);
  };
  const handleRemoveField = (idx) => {
    setMedList(medList.filter((_, i) => i !== idx));
  };
  const handleChange = (idx, field, val) => {
    const updated = [...medList];
    updated[idx][field] = val;
    setMedList(updated);
  };
  const handleSubmit = (e) => {
    e.preventDefault();
    const validMeds = medList.filter((m) => m.name.trim() !== "").map((m) => ({
      id: medToEdit ? medToEdit.id : "m_" + Date.now() + "_" + Math.random().toString(36).substr(2, 4),
      caseId,
      name: m.name.trim(),
      dosage: m.dosage.trim() || (lang === "zh" ? "1 \u6B21" : "1 dose"),
      frequency: m.frequency.trim(),
      doseTimes: m.doseTimesStr.split(",").map((s) => s.trim()).filter(Boolean),
      startDate: m.startDate || getLocalDateString(),
      durationDays: m.durationDays !== "" && m.durationDays != null ? parseInt(m.durationDays, 10) || null : null,
      notes: m.notes.trim(),
      intakes: medToEdit ? medToEdit.intakes || [] : [],
      skips: medToEdit ? medToEdit.skips || [] : [],
      outcomes: medToEdit ? ensureMedOutcomes(medToEdit).outcomes || [] : [],
      archived: medToEdit ? !!medToEdit.archived : false
    }));
    if (validMeds.length > 0) {
      onSaveBatch(validMeds);
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl modal-sheet flex flex-col overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Pill", className: "w-5 h-5 text-blue-600" }), medToEdit ? t.editMed : t.prescribedMeds), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-slate-400 hover:text-slate-600 p-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" }))), /* @__PURE__ */ React.createElement("form", { id: "med-form", onSubmit: handleSubmit, className: "flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-4 text-xs" }, medList.map((med, idx) => /* @__PURE__ */ React.createElement("div", { key: idx, className: "bg-slate-50 border border-sakura-100 p-3.5 rounded-xl space-y-3 relative" }, medList.length > 1 && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => handleRemoveField(idx),
      className: "absolute top-2 right-2 text-sakura-400 hover:text-sakura-600"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-4 h-4" })
  ), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-2" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u85E5\u7269\u540D\u7A31 *" : "Medicine Name *"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      required: true,
      placeholder: t.phMedName,
      value: med.name,
      onChange: (e) => handleChange(idx, "name", e.target.value),
      className: "w-full p-2 border rounded-lg bg-white outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u55AE\u6B21\u5291\u91CF" : "Dosage Amount"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phDosage,
      value: med.dosage,
      onChange: (e) => handleChange(idx, "dosage", e.target.value),
      className: "w-full p-2 border rounded-lg bg-white outline-none focus:ring-2 focus:ring-sakura-300"
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-2" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u670D\u7528\u983B\u7387" : "Frequency"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phFrequency,
      value: med.frequency,
      onChange: (e) => handleChange(idx, "frequency", e.target.value),
      className: "w-full p-2 border rounded-lg bg-white outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "col-span-2" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1.5" }, t.doseTimesLabel), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-1.5 mb-2" }, (med.doseTimesStr || "").split(",").map((s) => s.trim()).filter(Boolean).map((tm, ti) => /* @__PURE__ */ React.createElement("span", { key: ti, className: "inline-flex items-center gap-1 bg-sakura-100 text-sakura-800 text-xs font-mono font-semibold px-2.5 py-1 rounded-full" }, tm, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => {
    const times = (med.doseTimesStr || "").split(",").map((s) => s.trim()).filter(Boolean);
    times.splice(ti, 1);
    handleChange(idx, "doseTimesStr", times.join(", "));
  }, className: "text-sakura-500 hover:text-sakura-700 ml-0.5" }, "\xD7")))), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 items-stretch" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "time",
      value: med.draftTime || "",
      onChange: (e) => handleChange(idx, "draftTime", e.target.value),
      className: "flex-1 p-2 border border-sakura-100 rounded-xl bg-white text-sm outline-none focus:ring-2 focus:ring-sakura-300 min-h-[44px]"
    }
  ), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      inputMode: "numeric",
      placeholder: "HH:MM",
      value: med.draftTime || "",
      onChange: (e) => {
        let v = e.target.value.replace(/[^0-9:]/g, "");
        if (v.length === 2 && !(med.draftTime || "").includes(":")) v = v + ":";
        if (v.length > 5) v = v.slice(0, 5);
        handleChange(idx, "draftTime", v);
      },
      className: "w-24 p-2 border border-sakura-100 rounded-xl bg-white text-sm font-mono outline-none focus:ring-2 focus:ring-sakura-300 min-h-[44px] sm:hidden",
      "aria-label": "Time HH:MM"
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        let v = (med.draftTime || "").trim();
        if (/^\d{1,2}$/.test(v)) v = v.padStart(2, "0") + ":00";
        if (/^\d{1,2}:\d{1,2}$/.test(v)) {
          const [h, m] = v.split(":");
          v = String(Math.min(23, parseInt(h, 10) || 0)).padStart(2, "0") + ":" + String(Math.min(59, parseInt(m, 10) || 0)).padStart(2, "0");
        }
        if (!/^\d{2}:\d{2}$/.test(v)) return;
        const times = (med.doseTimesStr || "").split(",").map((s) => s.trim()).filter(Boolean);
        if (!times.includes(v)) {
          times.push(v);
          times.sort();
          const updated = [...medList];
          updated[idx] = { ...updated[idx], doseTimesStr: times.join(", "), draftTime: "" };
          setMedList(updated);
        } else {
          handleChange(idx, "draftTime", "");
        }
      },
      className: "px-4 py-2 bg-sakura-400 text-white rounded-xl text-sm font-semibold min-h-[44px] min-w-[44px]"
    },
    "+"
  )), /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-400 mt-1" }, lang === "zh" ? "\u9078\u64C7\u6642\u9593\u5F8C\u6309 + \u52A0\u5165\u6A19\u7C64" : "Pick a time, then tap + to add"))), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-2" }, /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.medStartDate || (lang === "zh" ? "\u958B\u59CB\u65E5\u671F" : "Start date")), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: med.startDate || "",
      onChange: (e) => handleChange(idx, "startDate", e.target.value),
      className: "w-full min-w-0 p-2 border border-sakura-100 rounded-xl bg-white outline-none focus:ring-2 focus:ring-sakura-300 min-h-[44px]"
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.medDuration || (lang === "zh" ? "\u6301\u7E8C\u5929\u6578" : "Duration (days)")), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      min: "1",
      inputMode: "numeric",
      placeholder: lang === "zh" ? "\u4F8B\u5982 5" : "e.g. 5",
      value: med.durationDays || "",
      onChange: (e) => handleChange(idx, "durationDays", e.target.value),
      className: "w-full min-w-0 p-2 border border-sakura-100 rounded-xl bg-white outline-none focus:ring-2 focus:ring-sakura-300 min-h-[44px]"
    }
  ))), /* @__PURE__ */ React.createElement("p", { className: "text-[10px] text-slate-400 -mt-1" }, t.medDurationHint || ""), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u7279\u5225\u53EE\u5680 / \u5099\u8A3B" : "Special Precautions / Notes"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: t.phMedNotes,
      value: med.notes,
      onChange: (e) => handleChange(idx, "notes", e.target.value),
      className: "w-full p-2 border rounded-lg bg-white outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )))), !medToEdit && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: handleAddField,
      className: "w-full py-2 bg-blue-50 text-blue-700 border border-blue-200 font-semibold rounded-xl flex items-center justify-center gap-1 hover:bg-blue-100 transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Plus", className: "w-4 h-4" }),
    /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u518D\u65B0\u589E\u4E00\u7A2E\u85E5\u7269" : "Add Another Medicine")
  )), /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex justify-end gap-2 px-5 pt-3 border-t border-sakura-100 bg-white modal-footer-safe" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "px-4 py-2.5 border rounded-xl font-semibold text-slate-600 text-xs" }, t.cancel), /* @__PURE__ */ React.createElement("button", { type: "submit", form: "med-form", className: "px-4 py-2.5 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 text-xs" }, t.save))));
}
function AddVisitModal({ caseId, visitToEdit, onClose, onSave, t, lang }) {
  const [date, setDate] = useState(visitToEdit ? visitToEdit.date || "" : getLocalDateString());
  const [type, setType] = useState(visitToEdit ? visitToEdit.type || "consultation" : "consultation");
  const [doctorName, setDoctorName] = useState(visitToEdit ? visitToEdit.doctorName || "" : "");
  const [diagnosis, setDiagnosis] = useState(visitToEdit ? visitToEdit.diagnosis || "" : "");
  const [advice, setAdvice] = useState(visitToEdit ? visitToEdit.advice || "" : "");
  const [outcome, setOutcome] = useState(visitToEdit ? visitToEdit.outcome || "" : "");
  const [image, setImage] = useState(visitToEdit ? visitToEdit.image || null : null);
  const handleImage = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setImage(compressed);
    } catch (err) {
      console.warn(err);
    }
  };
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!date) return;
    onSave({
      id: visitToEdit ? visitToEdit.id : "v" + Date.now(),
      caseId,
      date,
      type,
      doctorName: doctorName.trim(),
      diagnosis: diagnosis.trim(),
      advice: advice.trim(),
      outcome: outcome.trim(),
      image: image || null
    });
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full shadow-2xl modal-sheet flex flex-col overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, visitToEdit ? t.editVisit || "Edit visit" : t.addVisit), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-slate-400 hover:text-slate-600 p-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" }))), /* @__PURE__ */ React.createElement("form", { id: "visit-form", onSubmit: handleSubmit, className: "flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-3 text-xs" }, /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3" }, /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u65E5\u671F" : "Date"), /* @__PURE__ */ React.createElement("input", { type: "date", required: true, value: date, onChange: (e) => setDate(e.target.value), className: "w-full min-w-0 p-2.5 border border-sakura-100 rounded-xl bg-white" })), /* @__PURE__ */ React.createElement("div", { className: "min-w-0" }, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u985E\u578B" : "Type"), /* @__PURE__ */ React.createElement("select", { value: type, onChange: (e) => setType(e.target.value), className: "w-full min-w-0 p-2.5 border border-sakura-100 rounded-xl bg-white min-h-[44px]" }, /* @__PURE__ */ React.createElement("option", { value: "consultation" }, t.visitConsultation), /* @__PURE__ */ React.createElement("option", { value: "followup" }, t.visitFollowup), /* @__PURE__ */ React.createElement("option", { value: "advice" }, t.visitAdvice)))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u91AB\u751F" : "Doctor"), /* @__PURE__ */ React.createElement("input", { value: doctorName, onChange: (e) => setDoctorName(e.target.value), className: "w-full p-2.5 border border-sakura-100 rounded-xl", placeholder: "Dr. \u2026" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u8A3A\u65B7" : "Diagnosis"), /* @__PURE__ */ React.createElement("input", { value: diagnosis, onChange: (e) => setDiagnosis(e.target.value), className: "w-full p-2.5 border border-sakura-100 rounded-xl" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.doctorComments), /* @__PURE__ */ React.createElement("textarea", { rows: 3, value: advice, onChange: (e) => setAdvice(e.target.value), className: "w-full p-2.5 border border-sakura-100 rounded-xl" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.visitOutcome), /* @__PURE__ */ React.createElement("input", { value: outcome, onChange: (e) => setOutcome(e.target.value), className: "w-full p-2.5 border border-sakura-100 rounded-xl", placeholder: lang === "zh" ? "\u4F8B\u5982\uFF1A\u958B\u85E5\u3001\u8F49\u4ECB\u3001\u9700\u8986\u8A3A" : "e.g. meds prescribed, follow-up needed" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, t.attachVisitPhoto || (lang === "zh" ? "\u9644\u52A0\u76F8\u7247" : "Photo")), /* @__PURE__ */ React.createElement("input", { type: "file", accept: "image/*", onChange: handleImage, className: "w-full text-xs" }), image && /* @__PURE__ */ React.createElement("img", { src: image, alt: "", className: "mt-2 h-20 rounded-lg object-cover border border-sakura-100" }))), /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex justify-end gap-2 px-5 pt-3 border-t border-sakura-100 bg-white modal-footer-safe" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "px-4 py-2.5 border rounded-xl font-semibold text-slate-600 text-xs" }, t.cancel), /* @__PURE__ */ React.createElement("button", { type: "submit", form: "visit-form", className: "px-4 py-2.5 bg-sakura-400 text-white rounded-xl font-semibold text-xs" }, t.save))));
}
function ReportModal({ caseId, generateReportText, onClose, showToast, t, lang }) {
  const [templateType, setTemplateType] = useState("clinical");
  const [includeTemp, setIncludeTemp] = useState(true);
  const [includeMeds, setIncludeMeds] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);
  const reportText = useMemo(() => {
    return generateReportText(caseId, templateType, { includeTemp, includeMeds, includeNotes });
  }, [caseId, templateType, includeTemp, includeMeds, includeNotes, generateReportText]);
  const handleCopy = () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(reportText).then(() => {
          showToast(t.reportCopied);
        }).catch(() => {
          fallbackCopyText(reportText);
        });
      } else {
        fallbackCopyText(reportText);
      }
    } catch (err) {
      fallbackCopyText(reportText);
    }
  };
  const fallbackCopyText = (text) => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-9999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand("copy");
      showToast(t.reportCopied);
    } catch (err) {
      console.error("Copy failed", err);
    }
    document.body.removeChild(textArea);
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl modal-sheet flex flex-col overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "FileText", className: "w-5 h-5 text-blue-600" }), t.generateReport), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-slate-400 hover:text-slate-600 p-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" }))), /* @__PURE__ */ React.createElement("div", { className: "flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-3 text-xs" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1.5" }, lang === "zh" ? "\u9078\u64C7\u5831\u544A\u7BC4\u672C" : "Select Template Standard"), /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-3 gap-2" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setTemplateType("clinical"),
      className: `p-3 rounded-2xl border text-left transition ${templateType === "clinical" ? "bg-sakura-50 border-sakura-400 text-sakura-800" : "bg-white text-slate-600 border-sakura-100"}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "font-bold text-xs block" }, t.clinicalReport),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] opacity-70" }, lang === "zh" ? "\u7D66\u91AB\u751F\u7684\u81E8\u5E8A\u6458\u8981" : "Clinical summary for doctor")
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setTemplateType("caregiver"),
      className: `p-3 rounded-2xl border text-left transition ${templateType === "caregiver" ? "bg-sakura-50 border-sakura-400 text-sakura-800" : "bg-white text-slate-600 border-sakura-100"}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "font-bold text-xs block" }, t.caregiverReport),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] opacity-70" }, lang === "zh" ? "\u8ACB\u5047 / \u81F4\u5B78\u6821\u901A\u77E5" : "Absence note for school")
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setTemplateType("full"),
      className: `p-3 rounded-2xl border text-left transition ${templateType === "full" ? "bg-sakura-50 border-sakura-400 text-sakura-800" : "bg-white text-slate-600 border-sakura-100"}`
    },
    /* @__PURE__ */ React.createElement("span", { className: "font-bold text-xs block" }, t.fullReport),
    /* @__PURE__ */ React.createElement("span", { className: "text-[10px] opacity-70" }, lang === "zh" ? "\u5B8C\u6574\u500B\u4EBA\u7D00\u9304" : "Complete personal record")
  ))), /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-4 pt-1" }, /* @__PURE__ */ React.createElement("label", { className: "flex items-center gap-1.5 cursor-pointer font-medium text-slate-700" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: includeTemp, onChange: (e) => setIncludeTemp(e.target.checked), className: "rounded text-blue-600" }), /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u5305\u542B\u9AD4\u6EAB\u75C7\u72C0\u6642\u9593\u8EF8" : "Include Temp Timeline")), /* @__PURE__ */ React.createElement("label", { className: "flex items-center gap-1.5 cursor-pointer font-medium text-slate-700" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: includeMeds, onChange: (e) => setIncludeMeds(e.target.checked), className: "rounded text-blue-600" }), /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u5305\u542B\u8655\u65B9\u7528\u85E5" : "Include Meds")), /* @__PURE__ */ React.createElement("label", { className: "flex items-center gap-1.5 cursor-pointer font-medium text-slate-700" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: includeNotes, onChange: (e) => setIncludeNotes(e.target.checked), className: "rounded text-blue-600" }), /* @__PURE__ */ React.createElement("span", null, lang === "zh" ? "\u5305\u542B\u91AB\u56D1\u53EE\u5680" : "Include Doctor Advice"))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u5831\u544A\u9810\u89BD\uFF08\u683C\u5F0F\u5316\u6587\u5B57\uFF09" : "Report Preview (Formatted Text)"), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      readOnly: true,
      rows: 10,
      value: reportText,
      className: "w-full p-3 font-mono text-[11px] bg-slate-900 text-slate-100 rounded-xl leading-relaxed border border-slate-700"
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex justify-end gap-2 px-5 pt-3 border-t border-sakura-100 bg-white flex-wrap text-xs modal-footer-safe" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "px-4 py-2.5 border rounded-xl font-semibold text-slate-600" }, t.close), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        const w = window.open("", "_blank");
        if (!w) return;
        w.document.write("<html><head><title>FamCare Report</title><style>body{font-family:system-ui,sans-serif;padding:24px;white-space:pre-wrap;line-height:1.5;color:#333} @media print{body{padding:0}}</style></head><body>");
        w.document.write('<pre style="font-family:inherit;white-space:pre-wrap">' + reportText.replace(/</g, "&lt;") + "</pre>");
        w.document.write("</body></html>");
        w.document.close();
        setTimeout(() => {
          try {
            w.print();
          } catch (e) {
          }
        }, 300);
      },
      className: "px-4 py-2.5 border border-sakura-200 text-sakura-700 rounded-xl font-semibold flex items-center gap-1"
    },
    t.printReport || (lang === "zh" ? "\u5217\u5370" : "Print")
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: handleCopy,
      className: "px-4 py-2.5 bg-sakura-400 hover:bg-sakura-500 text-white rounded-xl font-semibold flex items-center gap-1 shadow-xs transition"
    },
    /* @__PURE__ */ React.createElement(Icon, { name: "Copy", className: "w-4 h-4" }),
    /* @__PURE__ */ React.createElement("span", null, t.copyReport)
  ))));
}
function PinSetupModal({ securityPin, onClose, onSavePin, t, lang }) {
  const [currentPin, setCurrentPin] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (securityPin) {
      if (currentPin !== securityPin) {
        setError(lang === "zh" ? "\u76EE\u524D PIN \u78BC\u4E0D\u6B63\u78BA" : "Current PIN is incorrect");
        return;
      }
    }
    if (!pin || pin.length !== 6) {
      setError(lang === "zh" ? "\u65B0 PIN \u78BC\u5FC5\u9808\u6B63\u597D\u70BA 6 \u4F4D\u6578\u5B57" : "New PIN must be exactly 6 digits");
      return;
    }
    if (pin !== confirmPin) {
      setError(lang === "zh" ? "\u5169\u6B21\u8F38\u5165\u7684\u65B0 PIN \u4E0D\u4E00\u81F4" : "New PIN entries do not match");
      return;
    }
    onSavePin(pin);
  };
  const handleRemovePin = () => {
    if (!securityPin) {
      onSavePin("");
      return;
    }
    if (currentPin !== securityPin) {
      setError(lang === "zh" ? "\u8ACB\u8F38\u5165\u6B63\u78BA\u7684\u76EE\u524D PIN \u78BC\u4EE5\u89E3\u9664\u9632\u8B77" : "Enter your current PIN to remove protection");
      return;
    }
    onSavePin("");
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-xs w-full shadow-2xl modal-sheet flex flex-col overflow-hidden" }, /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sakura-100 via-[#FAF6F0] to-washi-50 border-b border-sakura-100/80" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "Lock", className: "w-5 h-5 text-sakura-500" }), /* @__PURE__ */ React.createElement("span", null, securityPin ? t.changePin : t.setPin)), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "text-slate-400 hover:text-slate-600 p-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "X", className: "w-5 h-5" }))), /* @__PURE__ */ React.createElement("form", { id: "pin-setup-form", onSubmit: handleSubmit, className: "flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-3 text-xs" }, securityPin ? /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u76EE\u524D PIN \u78BC *" : "Current PIN *"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      inputMode: "numeric",
      maxLength: 6,
      placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022",
      value: currentPin,
      onChange: (e) => {
        setCurrentPin(e.target.value.replace(/\D/g, ""));
        setError("");
      },
      className: "w-full p-3 border border-sakura-100 rounded-xl text-center font-mono text-lg font-bold tracking-widest outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )) : null, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u65B0 6 \u4F4D PIN \u78BC *" : "New 6-digit PIN *"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      inputMode: "numeric",
      maxLength: 6,
      placeholder: "123456",
      value: pin,
      onChange: (e) => {
        setPin(e.target.value.replace(/\D/g, ""));
        setError("");
      },
      className: "w-full p-3 border border-sakura-100 rounded-xl text-center font-mono text-lg font-bold tracking-widest outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "font-semibold text-slate-700 block mb-1" }, lang === "zh" ? "\u78BA\u8A8D\u65B0 PIN \u78BC *" : "Confirm new PIN *"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      inputMode: "numeric",
      maxLength: 6,
      placeholder: "123456",
      value: confirmPin,
      onChange: (e) => {
        setConfirmPin(e.target.value.replace(/\D/g, ""));
        setError("");
      },
      className: "w-full p-3 border border-sakura-100 rounded-xl text-center font-mono text-lg font-bold tracking-widest outline-none focus:ring-2 focus:ring-sakura-300"
    }
  )), error && /* @__PURE__ */ React.createElement("p", { className: "text-sakura-600 text-[11px] text-center font-medium" }, error)), /* @__PURE__ */ React.createElement("div", { className: "shrink-0 flex flex-col gap-2 px-5 pt-3 border-t border-sakura-100 bg-white text-xs modal-footer-safe" }, /* @__PURE__ */ React.createElement("button", { type: "submit", form: "pin-setup-form", className: "w-full py-2.5 bg-sakura-400 hover:bg-sakura-500 text-white rounded-xl font-semibold" }, t.save), securityPin && /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: handleRemovePin,
      className: "w-full py-2 bg-sakura-50 text-sakura-700 border border-sakura-200 rounded-xl font-semibold hover:bg-sakura-100"
    },
    t.removePin
  ))));
}
function LoginScreen({ correctPin, lang, t, onSuccess, onForgot, showForgotConfirm, onCancelForgot, onConfirmReset }) {
  const [enteredPin, setEnteredPin] = useState("");
  const [error, setError] = useState(false);
  const handleSubmit = (e) => {
    e.preventDefault();
    if (enteredPin === correctPin) onSuccess();
    else {
      setError(true);
      setEnteredPin("");
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "min-h-screen bg-[#FAF6F0] flex flex-col items-center justify-center p-6 safe-pb" }, /* @__PURE__ */ React.createElement("div", { className: "w-full max-w-sm bg-white rounded-3xl shadow-xl border border-sakura-100 p-8 space-y-6 text-center" }, /* @__PURE__ */ React.createElement(AppLogo, { className: "w-20 h-20 rounded-3xl shadow-md mx-auto" }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h1", { className: "text-xl font-bold text-slate-900" }, "FamCare"), /* @__PURE__ */ React.createElement("p", { className: "text-sm text-slate-500 mt-1" }, lang === "zh" ? "\u8ACB\u8F38\u5165 PIN \u78BC\u4EE5\u7E7C\u7E8C" : "Enter PIN to continue")), /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit, className: "space-y-4" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      inputMode: "numeric",
      autoFocus: true,
      maxLength: 6,
      placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022",
      value: enteredPin,
      onChange: (e) => {
        setEnteredPin(e.target.value.replace(/\D/g, ""));
        setError(false);
      },
      className: `w-full p-4 border rounded-2xl text-center font-mono text-2xl font-bold tracking-[0.4em] outline-none focus:ring-2 min-h-[56px] ${error ? "border-sakura-400 bg-sakura-50" : "border-sakura-100 focus:ring-sakura-300"}`
    }
  ), error && /* @__PURE__ */ React.createElement("p", { className: "text-sakura-500 text-sm font-semibold" }, t.invalidPin || (lang === "zh" ? "PIN \u78BC\u932F\u8AA4" : "Incorrect PIN")), /* @__PURE__ */ React.createElement("button", { type: "submit", className: "w-full py-3.5 bg-sakura-400 hover:bg-sakura-500 text-white rounded-2xl font-semibold text-sm min-h-[48px]" }, lang === "zh" ? "\u89E3\u9396" : "Unlock")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onForgot, className: "text-xs text-slate-500 underline underline-offset-2 hover:text-sakura-600" }, lang === "zh" ? "\u5FD8\u8A18 PIN \u78BC\uFF1F" : "Forgot PIN?")), showForgotConfirm && /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 z-[70] flex items-center justify-center p-4" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl" }, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, lang === "zh" ? "\u91CD\u8A2D\u61C9\u7528\u7A0B\u5F0F\uFF1F" : "Reset the app?"), /* @__PURE__ */ React.createElement("p", { className: "text-sm text-slate-600" }, lang === "zh" ? "\u5FD8\u8A18 PIN \u6703\u6E05\u9664\u6240\u6709\u5BB6\u5EAD\u6210\u54E1\u3001\u500B\u6848\u3001\u85E5\u7269\u8207\u8A2D\u5B9A\uFF0C\u7136\u5F8C\u91CD\u65B0\u958B\u59CB\u3002\u6B64\u64CD\u4F5C\u7121\u6CD5\u5FA9\u539F\u3002" : "Forgot PIN will clear all family members, cases, medicines and settings, then start fresh. This cannot be undone."), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 pt-2" }, /* @__PURE__ */ React.createElement("button", { onClick: onCancelForgot, className: "flex-1 py-3 border border-sakura-100 rounded-xl font-semibold text-slate-600 min-h-[44px]" }, lang === "zh" ? "\u53D6\u6D88" : "Cancel"), /* @__PURE__ */ React.createElement("button", { onClick: onConfirmReset, className: "flex-1 py-3 bg-sakura-400 text-white rounded-xl font-semibold min-h-[44px]" }, lang === "zh" ? "\u6E05\u9664\u4E26\u91CD\u8A2D" : "Clear & reset")))));
}
function PinVerifyModal({ correctPin, onClose, onSuccess, t, lang }) {
  const [enteredPin, setEnteredPin] = useState("");
  const [error, setError] = useState(false);
  const handleSubmit = (e) => {
    e.preventDefault();
    if (enteredPin === correctPin) {
      onSuccess();
    } else {
      setError(true);
      setEnteredPin("");
    }
  };
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-2xl max-w-xs w-full p-6 shadow-2xl space-y-4 text-center modal-sheet overflow-y-auto" }, /* @__PURE__ */ React.createElement("div", { className: "w-12 h-12 rounded-full bg-sakura-100 text-sakura-500 flex items-center justify-center mx-auto" }, /* @__PURE__ */ React.createElement(Icon, { name: "ShieldAlert", className: "w-6 h-6" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, t.pinRequiredTitle), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 mt-1" }, t.enterPinDesc)), /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit, className: "space-y-3" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      inputMode: "numeric",
      autoFocus: true,
      maxLength: 6,
      placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022",
      value: enteredPin,
      onChange: (e) => {
        setEnteredPin(e.target.value.replace(/\D/g, ""));
        setError(false);
      },
      className: `w-full p-3 border rounded-xl text-center font-mono text-xl font-bold tracking-widest outline-none focus:ring-2 ${error ? "border-sakura-400 ring-sakura-300 bg-sakura-50" : "focus:ring-sakura-300"}`
    }
  ), error && /* @__PURE__ */ React.createElement("p", { className: "text-sakura-500 text-xs font-semibold" }, t.invalidPin), /* @__PURE__ */ React.createElement("div", { className: "flex gap-2 pt-2" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: onClose, className: "flex-1 py-2 border rounded-xl font-semibold text-slate-600 text-xs" }, t.cancel), /* @__PURE__ */ React.createElement("button", { type: "submit", className: "flex-1 py-2 bg-slate-900 text-white rounded-xl font-semibold text-xs hover:bg-slate-800" }, t.confirm)))));
}
function SystemMessageDialog({ title, message, type, onClose, onConfirm, t }) {
  const iconMap = {
    success: /* @__PURE__ */ React.createElement(Icon, { name: "CheckCircle2", className: "w-10 h-10 text-emerald-500 mx-auto" }),
    error: /* @__PURE__ */ React.createElement(Icon, { name: "AlertCircle", className: "w-10 h-10 text-sakura-400 mx-auto" }),
    info: /* @__PURE__ */ React.createElement(Icon, { name: "Info", className: "w-10 h-10 text-blue-500 mx-auto" }),
    confirm: /* @__PURE__ */ React.createElement(Icon, { name: "Pill", className: "w-10 h-10 text-sakura-500 mx-auto" })
  };
  const isConfirm = type === "confirm";
  return /* @__PURE__ */ React.createElement("div", { className: "fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop" }, /* @__PURE__ */ React.createElement("div", { className: "bg-white rounded-t-3xl sm:rounded-2xl max-w-xs w-full p-6 shadow-2xl text-center space-y-4 modal-footer-safe" }, iconMap[type] || iconMap.info, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, title), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-600 mt-1 leading-relaxed" }, message)), isConfirm ? /* @__PURE__ */ React.createElement("div", { className: "flex gap-2" }, /* @__PURE__ */ React.createElement("button", { onClick: onClose, className: "flex-1 py-2.5 border border-sakura-100 text-slate-600 rounded-xl font-semibold text-xs" }, t.cancel), /* @__PURE__ */ React.createElement("button", { onClick: () => {
    if (onConfirm) onConfirm();
  }, className: "flex-1 py-2.5 bg-sakura-400 hover:bg-sakura-500 text-white rounded-xl font-semibold text-xs" }, t.confirm)) : /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        if (onConfirm) onConfirm();
        onClose();
      },
      className: "w-full py-2.5 bg-[#5A4A4A] hover:bg-[#4A3A3A] text-white rounded-xl font-semibold text-xs transition"
    },
    t.confirm
  )));
}
function OnboardingModal({
  step,
  setStep,
  lang,
  setLang,
  t,
  onClose,
  onStartTrial,
  onStartFresh,
  onOpenImport,
  onClearPin,
  onWipeAndStartNew,
  onSaveWizardMember,
  onSaveWizardPin,
  hasExistingData,
  securityPin,
  onStartAppTutorial
}) {
  const [showUpdates, setShowUpdates] = useState(true);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wizName, setWizName] = useState("");
  const [wizRelation, setWizRelation] = useState(lang === "zh" ? "本人" : "Self");
  const [wizSex, setWizSex] = useState("Male");
  const [wizDob, setWizDob] = useState("");
  const [wizAge, setWizAge] = useState("");
  const [wizBlood, setWizBlood] = useState("N/A");
  const [wizAllergies, setWizAllergies] = useState("");
  const [wizHistory, setWizHistory] = useState("");
  const [wizBg, setWizBg] = useState("bg-sakura-300");
  const [wizEmoji, setWizEmoji] = useState("\u{1F989}");
  const [createdMembers, setCreatedMembers] = useState([]);
  const [wizPin, setWizPin] = useState("");
  const [wizConfirmPin, setWizConfirmPin] = useState("");
  const [wizPinError, setWizPinError] = useState("");
  const [wizPinSaved, setWizPinSaved] = useState(false);
  const [accountSaved, setAccountSaved] = useState(false);

  useEffect(() => {
    if (step === "wizard_account" && !accountSaved) {
      setWizRelation(lang === "zh" ? "本人" : "Self");
    }
  }, [lang, step, accountSaved]);

  const PREDEFINED_AVATARS = [
    { id: "a1", bg: "bg-sakura-300" },
    { id: "a2", bg: "bg-sakura-400" },
    { id: "a3", bg: "bg-pink-200" },
    { id: "a4", bg: "bg-amber-100" },
    { id: "a5", bg: "bg-orange-100" },
    { id: "a6", bg: "bg-emerald-200" },
    { id: "a7", bg: "bg-sky-200" },
    { id: "a8", bg: "bg-violet-200" },
    { id: "a9", bg: "bg-teal-200" },
    { id: "a10", bg: "bg-stone-300" }
  ];
  const WIZARD_EMOJIS = ["\u{1F989}", "\u{1F9D1}", "\u{1F468}", "\u{1F469}", "\u{1F466}", "\u{1F467}"];
  const FLOW_STEPS = ["wizard_account", "wizard_pin", "wizard_member", "wizard_complete"];
  const flowIndex = FLOW_STEPS.indexOf(step);
  const showFlowProgress = flowIndex >= 0;
  const flowLabels = lang === "zh" ? ["注意事項", "帳戶設定", "家庭成員", "完成"] : ["Notes", "Account", "Family", "Done"];

  const finishOnboard = (launchTutorial = false) => {
    idbSet("fam_health_onboarded", true);
    idbSet("fam_health_last_onboard_ver", APP_VERSION);
    onClose();
    if (launchTutorial && typeof onStartAppTutorial === "function") onStartAppTutorial();
  };

  const resetWizardFields = (forMember = false) => {
    setWizName("");
    setWizAge("");
    setWizDob("");
    setWizAllergies("");
    setWizHistory("");
    setWizBlood("N/A");
    setWizSex("Male");
    setWizBg("bg-sakura-300");
    setWizEmoji("\u{1F989}");
    setWizRelation(forMember ? (t.relSon || (lang === "zh" ? "兒子" : "Son")) : (lang === "zh" ? "本人" : "Self"));
  };

  const startNewSetupFlow = async () => {
    if (onWipeAndStartNew) await onWipeAndStartNew();
    setCreatedMembers([]);
    setAccountSaved(false);
    setWizPin("");
    setWizConfirmPin("");
    setWizPinError("");
    setWizPinSaved(false);
    setConfirmWipe(false);
    resetWizardFields(false);
    setStep("limits");
  };

  const handleClickNewUser = () => {
    if (hasExistingData) setConfirmWipe(true);
    else startNewSetupFlow();
  };

  const buildCurrentMember = () => {
    const fromDob = calcAgeFromDob(wizDob);
    const ageVal = fromDob != null ? fromDob : wizAge ? parseInt(wizAge, 10) : "";
    return {
      id: "f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      name: wizName.trim(),
      relation: wizRelation,
      sex: wizSex,
      dob: wizDob || "",
      age: ageVal === "" || isNaN(ageVal) ? "" : ageVal,
      bloodType: wizBlood,
      allergies: wizAllergies.trim(),
      medicalHistory: wizHistory.trim(),
      avatarBg: wizBg,
      avatarEmoji: wizEmoji || "\u{1F989}",
      avatarImage: null
    };
  };

  const handleAccountSubmit = (e) => {
    e.preventDefault();
    if (!wizName.trim()) return;
    const mem = buildCurrentMember();
    if (onSaveWizardMember) onSaveWizardMember(mem);
    setCreatedMembers([mem]);
    setAccountSaved(true);
    setWizPin("");
    setWizConfirmPin("");
    setWizPinError("");
    setStep("wizard_pin");
  };

  const handlePinSubmit = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setWizPinError("");
    if (wizPin) {
      if (wizPin.length !== 6) {
        setWizPinError(lang === "zh" ? "PIN 碼必須剛好為 6 位數字" : "PIN must be exactly 6 digits");
        return;
      }
      if (wizPin !== wizConfirmPin) {
        setWizPinError(lang === "zh" ? "兩次輸入的 PIN 碼不一致" : "PIN entries do not match");
        return;
      }
      if (onSaveWizardPin) onSaveWizardPin(wizPin);
      setWizPinSaved(true);
    } else {
      if (onSaveWizardPin) onSaveWizardPin("");
      setWizPinSaved(false);
    }
    resetWizardFields(true);
    setStep("wizard_member");
  };

  const skipPin = () => {
    if (onSaveWizardPin) onSaveWizardPin("");
    setWizPinSaved(false);
    resetWizardFields(true);
    setStep("wizard_member");
  };

  const handleAddAnotherMember = () => {
    if (!wizName.trim()) return;
    const mem = buildCurrentMember();
    if (onSaveWizardMember) onSaveWizardMember(mem);
    setCreatedMembers((prev) => [...prev, mem]);
    resetWizardFields(true);
  };

  const handleMemberContinue = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (wizName.trim()) {
      const mem = buildCurrentMember();
      if (onSaveWizardMember) onSaveWizardMember(mem);
      setCreatedMembers((prev) => [...prev, mem]);
      resetWizardFields(true);
    }
    setStep("wizard_complete");
  };

  const relationOptions = lang === "zh"
    ? ["本人", "父親", "母親", "兒子", "女兒", "配偶", "祖父", "祖母", "其他"]
    : ["Self", "Father", "Mother", "Son", "Daughter", "Spouse", "Grandfather", "Grandmother", "Other"];

  const fieldCls = "mt-1.5 w-full rounded-2xl border border-sakura-200/80 bg-[#FAF6F0]/40 px-4 py-3.5 text-[15px] text-slate-800 outline-none focus:ring-2 focus:ring-sakura-300 focus:border-sakura-300 placeholder:text-slate-400 transition";
  const labelCls = "text-[13px] font-semibold text-slate-600 tracking-tight";
  const sectionTitle = "text-[11px] font-bold uppercase tracking-wider text-slate-400";

  const avatarPicker = /* @__PURE__ */ React.createElement("div", { className: "space-y-4" },
    /* @__PURE__ */ React.createElement("div", { className: "flex justify-center" },
      /* @__PURE__ */ React.createElement("div", { className: `w-24 h-24 rounded-[28px] ${wizBg} flex items-center justify-center text-5xl shadow-md border border-white ring-4 ring-sakura-100` }, wizEmoji)
    ),
    /* @__PURE__ */ React.createElement("div", null,
      /* @__PURE__ */ React.createElement("p", { className: sectionTitle + " mb-2 text-center" }, lang === "zh" ? "顏色" : "Colour"),
      /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap justify-center gap-2.5" }, PREDEFINED_AVATARS.map((a) => /* @__PURE__ */ React.createElement("button", {
        key: a.id, type: "button", onClick: () => setWizBg(a.bg),
        className: `w-9 h-9 rounded-2xl ${a.bg} transition shadow-sm ${wizBg === a.bg ? "ring-2 ring-offset-2 ring-sakura-400 scale-105" : "opacity-90 hover:opacity-100"}`
      })))
    ),
    /* @__PURE__ */ React.createElement("div", null,
      /* @__PURE__ */ React.createElement("p", { className: sectionTitle + " mb-2 text-center" }, lang === "zh" ? "表情" : "Emoji"),
      /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap justify-center gap-2" }, WIZARD_EMOJIS.map((em) => /* @__PURE__ */ React.createElement("button", {
        key: em, type: "button", onClick: () => setWizEmoji(em),
        className: `w-12 h-12 rounded-2xl text-2xl flex items-center justify-center border transition ${wizEmoji === em ? "border-sakura-400 bg-sakura-50 shadow-sm scale-105" : "border-slate-100 bg-white hover:bg-sakura-50"}`
      }, em)))
    )
  );

  const memberFields = () => /* @__PURE__ */ React.createElement(React.Fragment, null,
    avatarPicker,
    /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "姓名 *" : "Name *"), /* @__PURE__ */ React.createElement("input", { required: true, value: wizName, onChange: (e) => setWizName(e.target.value), className: fieldCls, placeholder: lang === "zh" ? "例如：小明" : "e.g. Alex" })),
    /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-3" },
      /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "關係" : "Relationship"), /* @__PURE__ */ React.createElement("select", { value: wizRelation, onChange: (e) => setWizRelation(e.target.value), className: fieldCls }, relationOptions.map((r) => /* @__PURE__ */ React.createElement("option", { key: r, value: r }, r)))),
      /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "性別" : "Sex"), /* @__PURE__ */ React.createElement("select", { value: wizSex, onChange: (e) => setWizSex(e.target.value), className: fieldCls }, /* @__PURE__ */ React.createElement("option", { value: "Male" }, t.male || "Male"), /* @__PURE__ */ React.createElement("option", { value: "Female" }, t.female || "Female")))
    ),
    /* @__PURE__ */ React.createElement("div", { className: "grid grid-cols-2 gap-3" },
      /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "出生日期" : "Date of birth"), /* @__PURE__ */ React.createElement("input", { type: "date", value: wizDob, onChange: (e) => setWizDob(e.target.value), className: fieldCls })),
      /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "或年齡" : "Or age"), /* @__PURE__ */ React.createElement("input", { type: "number", min: "0", max: "120", value: wizAge, onChange: (e) => setWizAge(e.target.value), className: fieldCls, placeholder: "0–120" }))
    ),
    /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "血型" : "Blood type"), /* @__PURE__ */ React.createElement("select", { value: wizBlood, onChange: (e) => setWizBlood(e.target.value), className: fieldCls }, ["N/A", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b) => /* @__PURE__ */ React.createElement("option", { key: b, value: b }, b)))),
    /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "過敏" : "Allergies"), /* @__PURE__ */ React.createElement("input", { value: wizAllergies, onChange: (e) => setWizAllergies(e.target.value), className: fieldCls, placeholder: lang === "zh" ? "例如：盤尼西林" : "e.g. Penicillin" })),
    /* @__PURE__ */ React.createElement("label", { className: "block" }, /* @__PURE__ */ React.createElement("span", { className: labelCls }, lang === "zh" ? "已知病史" : "Medical history"), /* @__PURE__ */ React.createElement("input", { value: wizHistory, onChange: (e) => setWizHistory(e.target.value), className: fieldCls, placeholder: lang === "zh" ? "例如：哮喘" : "e.g. Asthma" }))
  );

  const backBtn = (to) => /* @__PURE__ */ React.createElement("button", {
    type: "button", onClick: () => setStep(to),
    className: "inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-500 hover:text-sakura-600 transition"
  }, /* @__PURE__ */ React.createElement(Icon, { name: "ArrowLeft", className: "w-4 h-4" }), lang === "zh" ? "返回" : "Back");

  const primaryBtn = (label, opts = {}) => /* @__PURE__ */ React.createElement("button", {
    type: opts.type || "button", onClick: opts.onClick, disabled: opts.disabled,
    className: "w-full min-h-[52px] rounded-2xl bg-sakura-400 hover:bg-sakura-500 active:bg-sakura-600 text-white text-[15px] font-semibold shadow-sm transition disabled:opacity-50"
  }, label);

  return /* @__PURE__ */ React.createElement("div", {
    className: "fixed inset-0 bg-slate-900/40 backdrop-blur-md z-[80] flex items-center justify-center p-3",
    style: { paddingTop: "max(0.75rem, env(safe-area-inset-top))", paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }
  }, /* @__PURE__ */ React.createElement("div", {
    className: "bg-[#FAF6F0] rounded-[28px] max-w-md w-full shadow-2xl border border-sakura-100/80 flex flex-col overflow-hidden",
    style: { maxHeight: "min(92dvh, 92vh)" }
  },
    /* Header card */
    /* @__PURE__ */ React.createElement("div", { className: "shrink-0 px-5 pt-5 pb-2" },
      /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 px-4 py-3.5 flex items-center gap-3 shadow-sm" },
        /* @__PURE__ */ React.createElement(AppLogo, { className: "w-12 h-12 rounded-2xl shadow-sm shrink-0" }),
        /* @__PURE__ */ React.createElement("div", { className: "min-w-0" },
          /* @__PURE__ */ React.createElement("h2", { className: "font-bold text-slate-800 text-[15px] tracking-tight" }, t.onboardWelcome),
          /* @__PURE__ */ React.createElement("p", { className: "text-[12px] text-slate-500 mt-0.5" }, t.onboardSubtitle)
        )
      )
    ),

    showFlowProgress && /* @__PURE__ */ React.createElement("div", { className: "shrink-0 px-6 pt-3 pb-1" },
      /* @__PURE__ */ React.createElement("div", { className: "flex items-center gap-1.5" }, FLOW_STEPS.map((s, idx) => /* @__PURE__ */ React.createElement("div", {
        key: s, className: `h-1 flex-1 rounded-full transition-all duration-300 ${idx <= flowIndex ? "bg-sakura-400" : "bg-sakura-100"}`
      }))),
      /* @__PURE__ */ React.createElement("div", { className: "flex justify-between mt-1.5 px-0.5" }, flowLabels.map((lab, idx) => /* @__PURE__ */ React.createElement("span", {
        key: lab, className: `text-[9px] font-bold tracking-wide ${idx === flowIndex ? "text-sakura-600" : idx < flowIndex ? "text-sakura-400" : "text-slate-300"}`
      }, lab))),
      /* @__PURE__ */ React.createElement("p", { className: "text-[13px] font-semibold text-slate-700 mt-2.5" },
        lang === "zh" ? `步驟 ${flowIndex + 1} / ${FLOW_STEPS.length}` : `Step ${flowIndex + 1} of ${FLOW_STEPS.length}`,
        " · ", flowLabels[flowIndex]
      )
    ),

    /* @__PURE__ */ React.createElement("div", {
      className: "flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-2 pb-6 space-y-4",
      style: { WebkitOverflowScrolling: "touch" }
    },

      step === "welcome" && !confirmWipe && /* @__PURE__ */ React.createElement(React.Fragment, null,
        /* @__PURE__ */ React.createElement("div", { className: "flex items-center justify-between bg-white rounded-2xl px-4 py-3 border border-sakura-100 shadow-sm" },
          /* @__PURE__ */ React.createElement("span", { className: "text-[13px] font-semibold text-slate-600" }, t.onboardLang),
          /* @__PURE__ */ React.createElement("div", { className: "flex gap-1 bg-[#FAF6F0] rounded-xl p-1 border border-sakura-100" },
            /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setLang("en"), className: `px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${lang === "en" ? "bg-sakura-400 text-white shadow-sm" : "text-slate-500"}` }, "EN"),
            /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setLang("zh"), className: `px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${lang === "zh" ? "bg-sakura-400 text-white shadow-sm" : "text-slate-500"}` }, "中")
          )
        ),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] border border-sakura-100 overflow-hidden bg-white shadow-sm" },
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setShowUpdates(!showUpdates), className: "w-full flex items-center justify-between px-4 py-3.5 text-left" },
            /* @__PURE__ */ React.createElement("span", { className: "text-[13px] font-semibold text-slate-700" }, t.onboardUpdates),
            /* @__PURE__ */ React.createElement(Icon, { name: "ChevronRight", className: `w-4 h-4 text-slate-400 transition ${showUpdates ? "rotate-90" : ""}` })
          ),
          showUpdates && /* @__PURE__ */ React.createElement("div", { className: "px-4 pb-4 text-[12px] text-slate-600 space-y-1.5 border-t border-sakura-50" },
            lang === "zh"
              ? /* @__PURE__ */ React.createElement(React.Fragment, null,
                  /* @__PURE__ */ React.createElement("p", null, "• 嬰幼兒照顧、藥物按劑追蹤"),
                  /* @__PURE__ */ React.createElement("p", null, "• 離線 PWA、JSON 備份、6 位 PIN"),
                  /* @__PURE__ */ React.createElement("p", null, "• 桃粉 × 檜木溫暖色調")
                )
              : /* @__PURE__ */ React.createElement(React.Fragment, null,
                  /* @__PURE__ */ React.createElement("p", null, "• Childcare & dose-level medicines"),
                  /* @__PURE__ */ React.createElement("p", null, "• Offline PWA, JSON backup, 6-digit PIN"),
                  /* @__PURE__ */ React.createElement("p", null, "• Peach & hinoki warm palette")
                )
          )
        ),
        /* @__PURE__ */ React.createElement("div", { className: "space-y-2.5 pt-1" },
          primaryBtn(t.onboardNewUser, { onClick: handleClickNewUser }),
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setStep("returning"), className: "w-full min-h-[48px] rounded-2xl bg-white border border-sakura-200 text-slate-700 text-[14px] font-semibold shadow-sm" }, t.onboardReturning),
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => { onStartTrial(); finishOnboard(true); }, className: "w-full min-h-[48px] rounded-2xl bg-white border border-emerald-200 text-emerald-700 text-[14px] font-semibold" }, t.onboardTrial)
        ),
        hasExistingData && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => finishOnboard(false), className: "w-full text-[12px] text-slate-500 py-2 underline" }, t.onboardContinue)
      ),

      step === "welcome" && confirmWipe && /* @__PURE__ */ React.createElement("div", { className: "space-y-4 text-center py-4" },
        /* @__PURE__ */ React.createElement("div", { className: "w-16 h-16 rounded-3xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto" }, /* @__PURE__ */ React.createElement(Icon, { name: "AlertTriangle", className: "w-8 h-8" })),
        /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-lg" }, lang === "zh" ? "清除現有資料？" : "Wipe existing data?"),
        /* @__PURE__ */ React.createElement("p", { className: "text-[13px] text-slate-600 leading-relaxed px-2" }, lang === "zh" ? "將清除所有成員、個案、用藥與 PIN，並重新開始設定。" : "This erases all members, cases, medicines, and PIN, then restarts setup."),
        /* @__PURE__ */ React.createElement("div", { className: "flex gap-2.5" },
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setConfirmWipe(false), className: "flex-1 min-h-[48px] rounded-2xl border border-slate-200 text-[13px] font-semibold text-slate-600 bg-white" }, lang === "zh" ? "取消" : "Cancel"),
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: startNewSetupFlow, className: "flex-1 min-h-[48px] rounded-2xl bg-sakura-400 text-white text-[13px] font-semibold" }, lang === "zh" ? "確認清除" : "Wipe & continue")
        )
      ),

      step === "limits" && /* @__PURE__ */ React.createElement("div", { className: "space-y-4" },
        backBtn("welcome"),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] border border-amber-200/80 bg-amber-50/70 p-4 space-y-2.5" },
          /* @__PURE__ */ React.createElement("h3", { className: "text-[15px] font-bold text-amber-950 flex items-center gap-2" }, /* @__PURE__ */ React.createElement(Icon, { name: "AlertCircle", className: "w-5 h-5" }), t.onboardLimits),
          /* @__PURE__ */ React.createElement("ul", { className: "text-[12px] text-amber-950/80 space-y-2 list-disc pl-4 leading-relaxed" },
            /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "僅供個人／家庭非商業紀錄，並非醫療器材或健康產品。" : "Personal / family non-commercial logging only. Not a medical device."),
            /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "不可用於診斷或臨床決策；有需要請尋求專業意見。" : "Not for diagnosis or clinical decisions. Seek professional care when needed."),
            /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "資料主要存於本機；請定期匯出 JSON 備份。" : "Data stays on device; export JSON backups regularly."),
            /* @__PURE__ */ React.createElement("li", null, lang === "zh" ? "設計者（Mr H）不對使用後果承擔責任。" : "Designer (Mr H) is not liable for outcomes from use.")
          )
        ),
        /* @__PURE__ */ React.createElement("div", { className: "flex gap-2.5 pt-1" },
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setStep("welcome"), className: "flex-1 min-h-[52px] rounded-2xl border border-slate-200 bg-white text-slate-600 text-[13px] font-semibold" }, lang === "zh" ? "不同意" : "Disagree"),
          primaryBtn(lang === "zh" ? "我了解，繼續" : "I understand", { onClick: () => setStep("wizard_account") })
        )
      ),

      step === "wizard_account" && /* @__PURE__ */ React.createElement("form", { onSubmit: handleAccountSubmit, className: "space-y-4" },
        backBtn("limits"),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl bg-white border border-sakura-100 px-4 py-3 shadow-sm" },
          /* @__PURE__ */ React.createElement("p", { className: "text-[13px] font-semibold text-sakura-800" }, lang === "zh" ? "必填：建立您的帳戶（第一位成員）" : "Required: create your account (first member)"),
          /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-1" }, lang === "zh" ? "建議以「本人」作為主要使用者。" : "Use “Self” as the primary user.")
        ),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 p-4 space-y-4 shadow-sm" }, memberFields()),
        primaryBtn(lang === "zh" ? "儲存並繼續" : "Save & continue", { type: "submit" })
      ),

      
      step === "wizard_pin" && /* @__PURE__ */ React.createElement("form", { onSubmit: handlePinSubmit, className: "space-y-4" },
        backBtn("wizard_account"),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl bg-white border border-sakura-100 px-4 py-3 shadow-sm" },
          /* @__PURE__ */ React.createElement("p", { className: "text-[13px] font-semibold text-slate-800" }, lang === "zh" ? "安全 PIN（可選）" : "Security PIN (optional)"),
          /* @__PURE__ */ React.createElement("p", { className: "text-[12px] text-slate-500 mt-1 leading-relaxed" }, lang === "zh" ? "設定 6 位數字 PIN 以保護開啟應用與敏感操作。可略過，稍後在設定啟用。" : "Set a 6-digit PIN to protect app open and sensitive actions. Skip and enable later in Settings.")
        ),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 p-5 space-y-3 shadow-sm" },
          /* @__PURE__ */ React.createElement("div", { className: "w-16 h-16 rounded-3xl bg-sakura-100 text-sakura-600 flex items-center justify-center mx-auto mb-1" }, /* @__PURE__ */ React.createElement(Icon, { name: "Lock", className: "w-7 h-7" })),
          /* @__PURE__ */ React.createElement("input", { type: "password", inputMode: "numeric", maxLength: 6, placeholder: "••••••", value: wizPin, onChange: (e) => setWizPin(e.target.value.replace(/\D/g, "").slice(0, 6)), className: fieldCls + " text-center text-lg tracking-[0.4em]" }),
          wizPin ? /* @__PURE__ */ React.createElement("input", { type: "password", inputMode: "numeric", maxLength: 6, placeholder: lang === "zh" ? "再次確認 PIN" : "Confirm PIN", value: wizConfirmPin, onChange: (e) => setWizConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6)), className: fieldCls + " text-center text-lg tracking-[0.4em]" }) : null,
          wizPinError && /* @__PURE__ */ React.createElement("p", { className: "text-[12px] text-rose-600 font-semibold text-center" }, wizPinError)
        ),
        primaryBtn(lang === "zh" ? (wizPin ? "儲存 PIN 並繼續" : "繼續") : (wizPin ? "Save PIN & continue" : "Continue"), { type: "submit" }),
        /* @__PURE__ */ React.createElement("button", { type: "button", onClick: skipPin, className: "w-full text-[12px] text-slate-500 py-2 underline" }, lang === "zh" ? "略過 PIN 設定" : "Skip PIN setup")
      ),

step === "wizard_member" && /* @__PURE__ */ React.createElement("form", { onSubmit: handleMemberContinue, className: "space-y-4" },
        backBtn("wizard_pin"),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-2xl bg-emerald-50 border border-emerald-100 px-4 py-3" },
          /* @__PURE__ */ React.createElement("p", { className: "text-[13px] font-semibold text-emerald-800" }, lang === "zh" ? "可選：新增其他家庭成員" : "Optional: add other family members"),
          /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 mt-1" }, lang === "zh" ? "可略過，稍後在設定新增。可連續新增多位。" : "Skip anytime. You can add multiple members here.")
        ),
        createdMembers.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-2" }, createdMembers.map((m) => /* @__PURE__ */ React.createElement("span", { key: m.id, className: "inline-flex items-center gap-2 bg-white border border-sakura-200 pl-1.5 pr-3 py-1.5 rounded-full text-[12px] font-semibold shadow-sm" }, /* @__PURE__ */ React.createElement("span", { className: `w-8 h-8 rounded-xl ${m.avatarBg} flex items-center justify-center text-base` }, m.avatarEmoji), m.name))),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 p-4 space-y-4 shadow-sm" }, memberFields()),
        /* @__PURE__ */ React.createElement("div", { className: "space-y-2.5" },
          wizName.trim() && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: handleAddAnotherMember, className: "w-full min-h-[48px] rounded-2xl border border-sakura-200 bg-white text-sakura-700 text-[13px] font-semibold" }, lang === "zh" ? "＋ 儲存並再新增一位" : "+ Save & add another"),
          primaryBtn(lang === "zh" ? (wizName.trim() ? "儲存並完成" : "完成設定") : (wizName.trim() ? "Save & finish" : "Finish setup"), { type: "submit" }),
          /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setStep("wizard_complete"), className: "w-full text-[12px] text-slate-500 py-2 underline" }, lang === "zh" ? "略過，稍後再新增" : "Skip — add later")
        )
      ),

      step === "wizard_complete" && /* @__PURE__ */ React.createElement("div", { className: "space-y-5 text-center py-4" },
        /* @__PURE__ */ React.createElement("div", { className: "w-20 h-20 rounded-[28px] bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto text-4xl shadow-sm" }, "✓"),
        /* @__PURE__ */ React.createElement("div", null,
          /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-xl tracking-tight" }, lang === "zh" ? "設定完成" : "You're all set"),
          /* @__PURE__ */ React.createElement("p", { className: "text-[13px] text-slate-600 mt-2 leading-relaxed px-2" }, lang === "zh" ? "家庭健康檔案已準備好。可以開始記錄體溫、症狀與用藥。" : "Your family profiles are ready. Start logging vitals, symptoms, and medicines.")
        ),
        /* @__PURE__ */ React.createElement("div", { className: "rounded-[22px] bg-white border border-sakura-100 p-4 text-left space-y-3 shadow-sm" },
          /* @__PURE__ */ React.createElement("p", { className: "text-[12px] font-bold text-sakura-700" }, lang === "zh" ? `已建立 ${createdMembers.length} 位成員` : `${createdMembers.length} member(s) created`),
          /* @__PURE__ */ React.createElement("div", { className: "flex flex-wrap gap-2" }, createdMembers.map((m) => /* @__PURE__ */ React.createElement("span", { key: m.id, className: "inline-flex items-center gap-2 bg-[#FAF6F0] border border-sakura-100 pl-1.5 pr-3 py-1.5 rounded-full text-[12px] font-semibold" }, /* @__PURE__ */ React.createElement("span", { className: `w-8 h-8 rounded-xl ${m.avatarBg} flex items-center justify-center text-base` }, m.avatarEmoji), m.name))),
          /* @__PURE__ */ React.createElement("p", { className: "text-[11px] text-slate-500 pt-1 border-t border-sakura-50" }, wizPinSaved ? (lang === "zh" ? "🔒 已啟用 6 位 PIN" : "🔒 6-digit PIN enabled") : (lang === "zh" ? "🔓 未設定 PIN" : "🔓 No PIN set"))
        ),
        primaryBtn(lang === "zh" ? "開始使用並觀看導覽" : "Start with tutorial", { onClick: () => finishOnboard(true) }),
        /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => finishOnboard(false), className: "w-full text-[12px] text-slate-500 py-2 underline" }, lang === "zh" ? "略過導覽，進入主頁" : "Skip tutorial — go to dashboard")
      ),

      step === "returning" && /* @__PURE__ */ React.createElement("div", { className: "space-y-3" },
        backBtn("welcome"),
        /* @__PURE__ */ React.createElement("p", { className: "text-[13px] text-slate-600 leading-relaxed" }, lang === "zh" ? "從 JSON 備份還原，或重設應用。" : "Restore from a JSON backup, or reset the app."),
        primaryBtn(t.onboardRecover, { onClick: () => onOpenImport && onOpenImport() }),
        securityPin && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => onClearPin && onClearPin(), className: "w-full min-h-[48px] rounded-2xl bg-white border border-sakura-200 text-slate-700 text-[14px] font-semibold" }, t.onboardForgotPin),
        /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => { onStartFresh && onStartFresh(); finishOnboard(false); }, className: "w-full min-h-[48px] rounded-2xl bg-white border border-rose-200 text-rose-600 text-[14px] font-semibold" }, t.onboardStartFresh)
      )
    )
  ));
}


class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true };
  }
  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return /* @__PURE__ */ React.createElement("div", { className: "p-8 max-w-sm mx-auto my-12 bg-white border border-sakura-200 rounded-2xl text-center space-y-4 shadow-sm" }, /* @__PURE__ */ React.createElement("div", { className: "w-12 h-12 bg-sakura-100 text-sakura-500 rounded-full flex items-center justify-center mx-auto" }, /* @__PURE__ */ React.createElement(Icon, { name: "AlertTriangle", className: "w-6 h-6" })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", { className: "font-bold text-slate-900 text-base" }, "Application Notice"), /* @__PURE__ */ React.createElement("p", { className: "text-xs text-slate-500 mt-1" }, "An unexpected error occurred. Click reload to refresh smoothly.")), /* @__PURE__ */ React.createElement(
        "button",
        {
          onClick: () => window.location.reload(),
          className: "bg-slate-900 text-white font-semibold text-xs px-4 py-2 rounded-xl"
        },
        "Reload App"
      ));
    }
    return this.props.children;
  }
}
const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  /* @__PURE__ */ React.createElement(ErrorBoundary, null, /* @__PURE__ */ React.createElement(App, null))
);
