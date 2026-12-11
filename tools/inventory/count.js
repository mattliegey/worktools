/*
 * Inventory Count.
 *
 * Several named counts, each a list of numbers that sum to a running total.
 * Everything lives in this browser's localStorage: no sign-in, no network, so
 * it works in a warehouse with no signal. That also means counts stay on this
 * one device — they are not shared between phones.
 */
(function () {
  "use strict";

  var LS_KEY = "worktools.inventory.v1";

  var state = { counts: [], activeId: null };

  // ---- Storage -------------------------------------------------------------

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_KEY));
      if (raw && Array.isArray(raw.counts)) {
        // Drop anything malformed rather than letting one bad record break the page.
        state.counts = raw.counts.filter(function (c) {
          return c && typeof c.id === "string" && Array.isArray(c.entries);
        }).map(function (c) {
          return {
            id: c.id,
            title: typeof c.title === "string" ? c.title : "",
            entries: c.entries.map(function (e) { return typeof e === "string" ? e : String(e == null ? "" : e); }),
            createdAt: c.createdAt || Date.now()
          };
        });
        state.activeId = typeof raw.activeId === "string" ? raw.activeId : null;
      }
    } catch (e) {
      // Private mode, disabled storage, or corrupt data: start fresh rather than fail.
      state.counts = [];
      state.activeId = null;
    }
    if (!state.counts.length) state.counts.push(newCount());
    if (!byId(state.activeId)) state.activeId = state.counts[0].id;
  }

  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) {
      // Out of quota or storage blocked — keep working in memory for this session.
    }
  }

  function newCount() {
    return {
      id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      title: "",
      entries: [""],
      createdAt: Date.now()
    };
  }

  function byId(id) {
    for (var i = 0; i < state.counts.length; i++) {
      if (state.counts[i].id === id) return state.counts[i];
    }
    return null;
  }

  function active() { return byId(state.activeId) || state.counts[0]; }

  // ---- Maths ---------------------------------------------------------------

  function toNum(s) {
    var v = parseFloat(s);
    return Number.isFinite(v) ? v : 0;
  }

  function totalOf(count) {
    var t = 0;
    count.entries.forEach(function (e) { t += toNum(e); });
    // Kill float drift so 0.1 + 0.2 reads 0.3, not 0.30000000000000004.
    return Math.round(t * 1e6) / 1e6;
  }

  function filledCount(count) {
    return count.entries.filter(function (e) { return String(e).trim() !== ""; }).length;
  }

  function fmt(n) {
    return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  // ---- Elements ------------------------------------------------------------

  var cardsEl = document.getElementById("countCards");
  var headingEl = document.getElementById("countsHeading");
  var totalEl = document.getElementById("totalValue");
  var entryCountEl = document.getElementById("entryCount");
  var titleEl = document.getElementById("countTitle");
  var listEl = document.getElementById("tallyList");

  // ---- Render --------------------------------------------------------------

  function displayName(count, index) {
    return count.title.trim() || "Count " + (index + 1);
  }

  function renderCards() {
    cardsEl.innerHTML = "";
    state.counts.forEach(function (c, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "count-card";
      btn.setAttribute("aria-current", String(c.id === state.activeId));
      btn.dataset.id = c.id;

      var name = document.createElement("span");
      name.className = "cc-name";
      name.textContent = displayName(c, i);          // user text -> textContent

      var meta = document.createElement("span");
      meta.className = "cc-meta";
      var n = filledCount(c);
      meta.textContent = fmt(totalOf(c)) + " · " + n + (n === 1 ? " entry" : " entries");

      btn.appendChild(name);
      btn.appendChild(meta);
      cardsEl.appendChild(btn);
    });
    headingEl.textContent = state.counts.length === 1
      ? "1 count" : state.counts.length + " counts";
  }

  function updateTotals() {
    var c = active();
    totalEl.textContent = fmt(totalOf(c));
    var n = filledCount(c);
    entryCountEl.textContent = n + (n === 1 ? " entry" : " entries");

    // Refresh just this count's card, so the strip stays correct without a
    // full re-render stealing focus from the input being typed into.
    var card = cardsEl.querySelector('.count-card[data-id="' + c.id + '"]');
    if (card) {
      var i = state.counts.indexOf(c);
      card.querySelector(".cc-name").textContent = displayName(c, i);
      card.querySelector(".cc-meta").textContent =
        fmt(totalOf(c)) + " · " + n + (n === 1 ? " entry" : " entries");
    }
  }

  function makeRow(value, index) {
    var row = document.createElement("div");
    row.className = "tally-row";

    var num = document.createElement("span");
    num.className = "tally-num";
    num.textContent = String(index + 1);

    var input = document.createElement("input");
    input.type = "number";
    input.className = "tally-input";
    input.inputMode = "decimal";
    input.step = "any";
    input.placeholder = "0";
    input.value = value;
    input.setAttribute("aria-label", "Tally " + (index + 1));

    var del = document.createElement("button");
    del.type = "button";
    del.className = "tally-del";
    del.textContent = "×";
    del.setAttribute("aria-label", "Remove tally " + (index + 1));

    row.appendChild(num);
    row.appendChild(input);
    row.appendChild(del);
    return row;
  }

  function renderRows() {
    var c = active();
    listEl.innerHTML = "";
    c.entries.forEach(function (v, i) { listEl.appendChild(makeRow(v, i)); });
  }

  function renumber() {
    Array.prototype.forEach.call(listEl.children, function (row, i) {
      row.querySelector(".tally-num").textContent = String(i + 1);
      row.querySelector(".tally-input").setAttribute("aria-label", "Tally " + (i + 1));
      row.querySelector(".tally-del").setAttribute("aria-label", "Remove tally " + (i + 1));
    });
  }

  function renderAll() {
    var c = active();
    titleEl.value = c.title;
    renderCards();
    renderRows();
    updateTotals();
  }

  // Keep exactly one trailing blank row, so there is always somewhere to type
  // without hunting for a button.
  function ensureTrailingBlank() {
    var c = active();
    var last = c.entries[c.entries.length - 1];
    if (c.entries.length === 0 || String(last).trim() !== "") {
      c.entries.push("");
      listEl.appendChild(makeRow("", c.entries.length - 1));
    }
  }

  function indexOfRow(row) {
    return Array.prototype.indexOf.call(listEl.children, row);
  }

  // ---- Events --------------------------------------------------------------

  // Bind only if the element is actually in the page. Browsers cache the HTML
  // and the JS separately, so for a few minutes after a deploy a visitor can
  // hold a new page with an old script (or the reverse). Without this guard a
  // single reference to a removed element throws and kills the whole script —
  // which blanks the cards and the tally rows, not just the missing button.
  function on(el, evt, fn) {
    if (el && el.addEventListener) el.addEventListener(evt, fn);
  }


  on(titleEl, "input", function () {
    active().title = titleEl.value;
    updateTotals();
    save();
  });

  on(listEl, "input", function (e) {
    var input = e.target.closest(".tally-input");
    if (!input) return;
    var i = indexOfRow(input.closest(".tally-row"));
    if (i < 0) return;
    active().entries[i] = input.value;
    ensureTrailingBlank();
    updateTotals();
    save();
  });

  on(listEl, "keydown", function (e) {
    if (e.key !== "Enter") return;
    var input = e.target.closest(".tally-input");
    if (!input) return;
    e.preventDefault();
    var i = indexOfRow(input.closest(".tally-row"));
    ensureTrailingBlank();
    var next = listEl.children[i + 1];
    if (next) next.querySelector(".tally-input").focus();
  });

  on(listEl, "click", function (e) {
    var del = e.target.closest(".tally-del");
    if (!del) return;
    var row = del.closest(".tally-row");
    var i = indexOfRow(row);
    if (i < 0) return;
    var c = active();
    c.entries.splice(i, 1);
    row.remove();
    if (!c.entries.length) {
      c.entries.push("");
      listEl.appendChild(makeRow("", 0));
    }
    renumber();
    ensureTrailingBlank();
    updateTotals();
    save();
  });

  on(document.getElementById("newCountBtn"), "click", function () {
    var c = newCount();
    state.counts.push(c);
    state.activeId = c.id;
    save();
    renderAll();
    titleEl.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  on(cardsEl, "click", function (e) {
    var card = e.target.closest(".count-card");
    if (!card || card.dataset.id === state.activeId) return;
    state.activeId = card.dataset.id;
    save();
    renderAll();
  });

  on(document.getElementById("deleteCountBtn"), "click", function () {
    var c = active();
    var i = state.counts.indexOf(c);
    var label = displayName(c, i);
    if (!window.confirm('Delete "' + label + '"? This cannot be undone.')) return;
    state.counts.splice(i, 1);
    if (!state.counts.length) state.counts.push(newCount());
    state.activeId = state.counts[Math.min(i, state.counts.length - 1)].id;
    save();
    renderAll();
  });

  // ---- Layout --------------------------------------------------------------

  // feedback.js appends its button to <body>. With the body now a fixed-height
  // column, a stray child would become a row of its own and sit below the
  // scroll area permanently. Move it inside the scroller so it stays at the
  // end of the page content, where it belongs.
  // Size the shell to what the user can actually see. With the keyboard up the
  // visual viewport is far shorter than the layout viewport; matching it keeps
  // the whole tool — the total bar included — inside the visible strip, and
  // leaves nothing for the browser to scroll out from under us.
  function fitShell() {
    var vv = window.visualViewport;
    if (!vv) return;                      // no API: the CSS height stands
    document.body.style.height = vv.height + "px";
    // Belt and braces: if the visible area has still been pushed down, follow it.
    var y = Math.max(0, vv.offsetTop || 0);
    document.body.style.transform = y ? "translateY(" + y + "px)" : "";
    keepFocusVisible();
  }

  // After the shell shrinks, the box being typed into can fall below the fold
  // of the (now shorter) list.
  function keepFocusVisible() {
    var el = document.activeElement;
    if (el && el.classList && el.classList.contains("tally-input") && el.scrollIntoView) {
      el.scrollIntoView({ block: "nearest" });
    }
  }

  function adoptFeedbackButton() {
    var scroller = document.getElementById("appScroll");
    var fb = document.querySelector(".wt-fb-wrap");
    if (scroller && fb && fb.parentNode !== scroller) scroller.appendChild(fb);
  }

  // ---- Init ----------------------------------------------------------------

  load();
  ensureTrailingBlankOnLoad();
  renderAll();
  fitShell();
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fitShell);
    window.visualViewport.addEventListener("scroll", fitShell);
  }
  window.addEventListener("orientationchange", fitShell);
  // The keyboard opens on focus, which is when the viewport changes.
  document.addEventListener("focusin", fitShell);
  document.addEventListener("focusout", fitShell);

  adoptFeedbackButton();
  // feedback.js is deferred, so its button arrives after this script runs.
  if (window.MutationObserver) {
    new MutationObserver(adoptFeedbackButton)
      .observe(document.body, { childList: true });
  }

  function ensureTrailingBlankOnLoad() {
    state.counts.forEach(function (c) {
      var last = c.entries[c.entries.length - 1];
      if (!c.entries.length || String(last).trim() !== "") c.entries.push("");
    });
  }
})();
