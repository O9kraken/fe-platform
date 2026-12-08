function readerSettings() {
  return Store.get("lesson-reader");
}

function syncReaderMode() {
  const control = $("#lessonFocus");
  if (!control) return;
  const onLesson = view === "route" && Boolean(S);
  const enabled = onLesson && readerSettings().focus === true;
  document.body.classList.toggle("lesson-focused", enabled);
  control.hidden = !onLesson;
  control.setAttribute("aria-pressed", String(enabled));
  control.textContent = enabled ? "Выйти из фокуса" : "Фокус";
  if (onLesson) refreshReadingBookmark(studySelection().w.id);
}

function toggleReaderMode() {
  const settings = readerSettings();
  settings.focus = settings.focus !== true;
  Store.save("lesson-reader");
  syncReaderMode();
}

function readingBookmark(lesson) {
  const place = readerSettings().places?.[lesson];
  if (!place || !/^(?:sec-[a-z]+|topic-\d+)$/.test(place.anchor)) return null;
  return place;
}

function refreshReadingBookmark(lesson) {
  const button = $("#readerResume");
  if (!button) return;
  const place = readingBookmark(lesson);
  const target = place && document.getElementById(place.anchor);
  button.hidden = !target?.getClientRects().length;
}

function readingBoundary() {
  return Math.max(0, $("#weekbar").getBoundingClientRect().bottom) + 10;
}

let readingTimer;
function rememberReadingPosition() {
  if (view !== "route" || !S || !$("#lab").hidden || window.scrollY < 120) return;
  const lesson = studySelection().w.id;
  clearTimeout(readingTimer);
  readingTimer = setTimeout(() => {
    if (view !== "route" || studySelection().w.id !== lesson || window.scrollY < 120) return;
    const boundary = readingBoundary();
    let active;
    for (const element of $$("#week .sec[id], #week .topic[id]")) {
      if (!element.getClientRects().length) continue;
      if (element.getBoundingClientRect().top <= boundary) active = element;
      else break;
    }
    if (!active) return;
    const offset = Math.max(0, Math.round(boundary - active.getBoundingClientRect().top));
    const topic = active.id.startsWith("topic-") ? active.id.slice(6) : null;
    const expanded = topic !== null && $("#deep-" + topic)?.hidden === false;
    const previous = readingBookmark(lesson);
    if (previous?.anchor === active.id && previous.expanded === expanded && Math.abs(previous.offset - offset) < 12) return;
    const settings = readerSettings();
    if (!settings.places || typeof settings.places !== "object" || Array.isArray(settings.places)) settings.places = {};
    settings.places[lesson] = { anchor: active.id, offset, expanded };
    Store.save("lesson-reader");
    refreshReadingBookmark(lesson);
  }, 250);
}

async function resumeReading() {
  const lesson = studySelection().w.id;
  const place = readingBookmark(lesson);
  const target = place && document.getElementById(place.anchor);
  if (!target || !target.getClientRects().length) return;
  if (place.expanded && place.anchor.startsWith("topic-")) {
    const index = Number(place.anchor.slice(6));
    if ($("#deep-" + index)?.hidden) await toggleDeep(index);
  }
  if (view !== "route" || studySelection().w.id !== lesson || !target.isConnected) return;
  const rect = target.getBoundingClientRect();
  const offset = Number.isFinite(place.offset) ? Math.min(Math.max(0, place.offset), Math.max(0, rect.height - 1)) : 0;
  target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  window.scrollTo({ top: window.scrollY + rect.top + offset - readingBoundary() });
}
