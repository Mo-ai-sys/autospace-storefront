/* AutoSpace storefront additions for the Zid Growth theme.
 * Loaded by a one-line loader in Zid's custom JS editor; served from jsDelivr.
 *   1. Car picker under the homepage hero (#as-car): make, model, year, and a VIN reader (off: VIN_READER).
 *   2. Car chip in the header: the saved car, one tap back to its parts.
 *   3. Product pages: "fits your car" check against the fitment table in the description,
 *      and a WhatsApp link that carries the part number and the car.
 *   4. Product cards: "fits your car" badge for the saved car, and the part number.
 *   5. Search: "part + car" goes to the car's page filtered by the part.
 * Brand rules: orange = action; sea green = brand accent (owner, 2026-11-08), and a solid green pill with a
 * check mark = verified fit; no emoji, no long dashes.
 */
(function () {
  "use strict";
  if (window.__autospace) return;
  window.__autospace = true;

  var script = document.currentScript;
  var SRC = script && script.src ? script.src : "https://cdn.jsdelivr.net/gh/Mo-ai-sys/autospace-storefront@main/autospace.js";
  var VERSION = (SRC.split("?")[1] || "");            // the loader adds ?v=<date> so browsers refetch daily
  var BASE = SRC.split("?")[0].replace(/[^/]+$/, "");
  function asset(path) { return BASE + path + (VERSION ? "?" + VERSION : ""); }
  var WHATSAPP = "966598929096";
  var VIN_READER = false;          // owner, 2026-10-08: hide the VIN lookup for now; true brings it back

  // ---------- language ----------
  // Zid serves English under /en with the same theme. PATH is the path without that prefix, so page
  // checks work in both languages; PRE goes in front of every link we build.
  // Zid also uses locale prefixes (/ar-sa, /en-sa) once a visitor has switched language.
  var LOCALE = /^\/(ar|en)(-[a-z]{2})?(?=\/|$)/;
  var EN = /^\/en(-[a-z]{2})?(\/|$)/.test(location.pathname) || (document.documentElement.lang || "").indexOf("en") === 0;
  var PRE = EN ? "/en" : "";
  var PATH = location.pathname.replace(LOCALE, "") || "/";
  function T(ar, en) { return EN ? en : ar; }
  function nm(o) { return EN ? (o.en || o.ar) : o.ar; }          // make or model name in the page language

  // ---------- small helpers ----------
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("as." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("as." + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
  };
  function norm(s) {
    return String(s || "").replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
      .replace(/ة/g, "ه").replace(/\s+/g, "").toLowerCase();
  }
  function simple(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function wa(text) { return "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(text); }

  // Resolves once autospace.css applies (or after 3 s). Parts added before that render unstyled and
  // then snap into shape, which moved the whole homepage twice (CLS 0.73, 2026-10-29).
  var cssReady;
  function loadCss() {
    if (cssReady) return cssReady;
    cssReady = new Promise(function (done) {
      var l = document.querySelector("link[data-autospace]");
      if (!l) {
        l = el("link", { rel: "stylesheet", href: asset("autospace.css"), "data-autospace": "1" });
        l.onload = l.onerror = function () { done(); };
        document.head.appendChild(l);
      } else {
        done();
      }
      setTimeout(done, 3000);
    });
    return cssReady;
  }

  var vehiclesPromise;
  function vehicles() {
    if (!vehiclesPromise) {
      vehiclesPromise = fetch(asset("data/vehicles.json")).then(function (r) { return r.json(); })
        .then(function (d) {
          d.makeById = {}; d.modelById = {};
          d.makes.forEach(function (mk) {
            d.makeById[mk.id] = mk;
            mk.models.forEach(function (md) { md.make = mk; d.modelById[md.id] = md; });
          });
          return d;
        });
    }
    return vehiclesPromise;
  }

  var vinPromise;
  function vinDecoder() {
    if (!vinPromise) {
      vinPromise = new Promise(function (resolve) {
        var s = el("script", { src: asset("vin.js") });
        s.onload = function () {
          window.MoVIN.loadShared(asset("data/vin_learned.json")).then(function () { resolve(window.MoVIN); });
        };
        s.onerror = function () { resolve(null); };
        document.head.appendChild(s);
      });
    }
    return vinPromise;
  }

  // ---------- saved car ----------
  function getCar() { return store.get("car", null); }
  function setCar(car) {
    store.set("car", car);
    renderChip();
    if (car) track("select_car", { model_id: car.md, year: car.yr || "" });
  }
  function clearCar() {
    store.set("car", null);
    renderChip();
    if (document.querySelector(".as-fit, .as-card-fit")) location.reload();   // fit badges go back to neutral
  }
  function carLabel(car, V) {
    var md = car && V.modelById[car.md];
    if (!md) return "";
    return nm(md) + (car.yr ? " " + car.yr : "");
  }
  function modelShort(md) {                                      // "Toyota Camry" -> "Camry"
    var full = nm(md), mk = nm(md.make);
    return full.indexOf(mk + " ") === 0 ? full.slice(mk.length + 1) : full;
  }

  // per-model fitment index (mo-auto/tools/build_fit_index.py): product id[:12] -> [[from, to], ...]
  var fitCache = {};
  function fitIndex(mdId) {
    if (!fitCache[mdId]) {
      fitCache[mdId] = fetch(asset("data/fit/" + mdId + ".json"))
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    }
    return fitCache[mdId];
  }
  // true/false for a product and the saved car; null when there's no index to answer from
  function fitsCar(fit, productId, car) {
    if (!fit || !productId) return null;
    var spans = fit[productId.slice(0, 12)] || [];               // not in the index = not listed for this model
    var known = spans.filter(function (s) { return s[0]; });     // [0, 0] = years unknown
    return spans.length > 0 && (!car.yr || !known.length ||
      known.some(function (s) { return car.yr >= s[0] && car.yr <= s[1]; }));
  }

  // ---------- 1. car picker ----------
  function yearsFor(md) {
    if (!md || !md.y) return [];
    var out = [], top = Math.min(md.y[1], new Date().getFullYear() + 1);
    for (var y = top; y >= md.y[0]; y--) out.push(y);
    return out;
  }

  function buildPicker(V) {
    var hero = document.querySelector(".section-hero");
    if (!hero || document.getElementById("as-car")) return;
    var sec = el("section", { id: "as-car", class: "as-picker", "aria-labelledby": "as-car-title" },
      '<div class="as-wrap">' +
        '<div class="as-head"><h2 id="as-car-title">' + T("اختر سيارتك", "Choose your car") + "</h2>" +
        "<p>" + T("نعرض لك القطع التي تناسبها.", "We show you the parts that fit it.") + "</p>" +
        '<button type="button" class="as-clear" data-clear hidden>' + T("إزالة السيارة", "Remove car") + "</button></div>" +
        '<div class="as-fields">' +
          '<label class="as-field"><span>' + T("الشركة", "Make") + '</span><select data-f="mk"></select></label>' +
          '<label class="as-field"><span>' + T("الموديل", "Model") + '</span><select data-f="md" disabled></select></label>' +
          '<label class="as-field"><span>' + T("السنة", "Year") + '</span><select data-f="yr" disabled></select></label>' +
          '<button type="button" class="as-btn" data-go>' + T("اعرض القطع", "Show parts") + "</button>" +
        "</div>" +
        '<p class="as-hint" role="status" aria-live="polite"></p>' +
        (!VIN_READER ? "" :
        '<form class="as-vin" novalidate>' +
          '<label for="as-vin-input">' + T("عندك رقم الهيكل (VIN)؟", "Have your VIN?") + "</label>" +
          '<div class="as-vin-row"><div class="as-plate"><input id="as-vin-input" maxlength="17" dir="ltr" autocomplete="off" ' +
            'spellcheck="false" placeholder="JTDBR32E720000000" inputmode="latin" aria-describedby="as-vin-count">' +
            '<span class="as-vin-count" id="as-vin-count" dir="ltr">0/17</span></div>' +
          '<button type="submit" class="as-btn-ghost">' + T("اقرأ الرقم", "Read VIN") + "</button></div>" +
          '<p class="as-vin-out" role="status" aria-live="polite"></p>' +
        "</form>") +
      "</div>");
    // the picker is the hero's job: it sits inside the hero instead of a scroll-to button below it
    var heroBox = hero.querySelector(".theme-container") || hero;
    heroBox.appendChild(sec);
    document.documentElement.classList.add("as-has-picker");

    var sMk = sec.querySelector('[data-f="mk"]'), sMd = sec.querySelector('[data-f="md"]'),
      sYr = sec.querySelector('[data-f="yr"]'), go = sec.querySelector("[data-go]"),
      hint = sec.querySelector(".as-hint");

    // taps on a greyed field or on the button too early used to do nothing (Clarity dead clicks):
    // say which field comes first and point at it
    function need(sel, msg) {
      hint.textContent = msg;
      var f = sel.closest(".as-field");
      f.classList.remove("as-need"); void f.offsetWidth; f.classList.add("as-need");
      sel.focus();
    }
    function needFirst() {
      if (!sMk.value) need(sMk, T("اختر الشركة أولاً.", "Choose the make first."));
      else if (!sMd.value) need(sMd, T("اختر الموديل أولاً.", "Choose the model first."));
    }
    sec.querySelector(".as-fields").addEventListener("click", function (e) {
      var f = e.target.closest(".as-field"), s = f && f.querySelector("select");
      if (s && s.disabled) needFirst();
    });

    function fillMakes(sel) {
      sMk.innerHTML = '<option value="">' + T("اختر الشركة", "Choose make") + "</option>" + V.makes.map(function (mk) {
        return '<option value="' + mk.id + '"' + (mk.id === sel ? " selected" : "") + ">" + esc(nm(mk)) + "</option>";
      }).join("");
    }
    function fillModels(mkId, sel) {
      var mk = V.makeById[mkId];
      sMd.disabled = !mk;
      sMd.innerHTML = '<option value="">' + T("اختر الموديل", "Choose model") + "</option>" + (mk ? mk.models.map(function (md) {
        return '<option value="' + md.id + '"' + (md.id === sel ? " selected" : "") + ">" + esc(modelShort(md)) + "</option>";
      }).join("") : "");
    }
    function fillYears(mdId, sel) {
      var ys = yearsFor(V.modelById[mdId]);
      sYr.disabled = !ys.length;
      sYr.innerHTML = '<option value="">' + T("كل السنوات", "All years") + "</option>" + ys.map(function (y) {
        return '<option value="' + y + '"' + (y === sel ? " selected" : "") + ">" + y + "</option>";
      }).join("");
    }
    function sync(car) {
      fillMakes(car && car.mk); fillModels(car && car.mk, car && car.md); fillYears(car && car.md, car && car.yr);
      hint.textContent = "";
      clear.hidden = !(getCar());
    }
    var clear = sec.querySelector("[data-clear]");
    clear.addEventListener("click", function () { clearCar(); sync(null); sMk.focus(); });
    sync(getCar());

    sMk.addEventListener("change", function () {
      var mk = Number(sMk.value) || null;
      fillModels(mk, null); fillYears(null, null); hint.textContent = "";
    });
    sMd.addEventListener("change", function () {
      var md = Number(sMd.value) || null;
      fillYears(md, null); hint.textContent = "";
    });
    go.addEventListener("click", function () {
      var car = { mk: Number(sMk.value), md: Number(sMd.value), yr: Number(sYr.value) || null };
      if (!car.md) { needFirst(); return; }
      setCar(car);
      location.href = PRE + "/categories/" + car.md;
    });

    // VIN reader
    if (!VIN_READER) return;
    var form = sec.querySelector(".as-vin"), input = sec.querySelector("#as-vin-input"),
      out = sec.querySelector(".as-vin-out"), count = sec.querySelector(".as-vin-count");
    input.addEventListener("input", function () {
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      count.textContent = input.value.length + "/17";
      count.classList.toggle("is-full", input.value.length === 17);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      out.className = "as-vin-out"; out.textContent = T("نقرأ رقم الهيكل...", "Reading your VIN...");
      vinDecoder().then(function (MoVIN) {
        if (!MoVIN) {
          out.textContent = T("تعذر قراءة الرقم الآن. اختر سيارتك من القوائم.", "We can't read the VIN right now. Choose your car from the lists.");
          return;
        }
        return MoVIN.decode(input.value).then(function (d) { showVin(d); });
      });
    });

    function matchMake(name) {
      var key = simple(name), alias = { mercedesbenz: "mercedes", chevy: "chevrolet" };
      key = alias[key] || key;
      for (var i = 0; i < V.makes.length; i++) if (simple(V.makes[i].en) === key) return V.makes[i];
      return null;
    }
    function matchModel(mk, name) {
      var key = simple(name);
      if (!key) return null;
      var best = null;
      mk.models.forEach(function (md) {
        var m = simple(md.en.replace(mk.en, ""));
        if (!m) return;
        if (m === key) best = md;
        else if (!best && m.length >= 3 && (key.indexOf(m) >= 0 || m.indexOf(key) >= 0)) best = md;
      });
      return best;
    }
    function showVin(d) {
      if (!d.valid) {
        out.className = "as-vin-out is-bad";
        out.textContent = T("رقم الهيكل 17 خانة، ولا يحتوي على الحروف I و O و Q.",
          "A VIN has 17 characters and never contains the letters I, O or Q.");
        return;
      }
      store.set("vin", d.vin);
      var mk = d.make && matchMake(d.make);
      if (!mk) {
        out.innerHTML = (d.make
            ? T("سيارتك " + esc(d.make) + "، وهذه الشركة غير موجودة في المتجر حالياً. ",
                "Your car is a " + esc(d.make) + ", a make we don't stock yet. ")
            : T("ما قدرنا نحدد الشركة من هذا الرقم. ", "We couldn't tell the make from this VIN. ")) +
          '<a href="' + wa(T("السلام عليكم، أبحث عن قطعة لسيارتي. رقم الهيكل: ", "Hello, I'm looking for a part for my car. VIN: ") + d.vin) +
          '" target="_blank" rel="noopener">' + T("اطلب عبر واتساب", "Order on WhatsApp") + "</a>";
        return;
      }
      var md = d.model ? matchModel(mk, d.model) : null;
      var ys = md ? yearsFor(md) : [];
      var yr = d.year && d.yearSure && ys.indexOf(d.year) >= 0 ? d.year : null;
      sync({ mk: mk.id, md: md ? md.id : null, yr: yr });
      if (md) setCar({ mk: mk.id, md: md.id, yr: yr });
      var parts = [nm(mk), md ? modelShort(md) : null, yr].filter(Boolean).join(T("، ", ", "));
      out.innerHTML = T("قرأنا من رقم الهيكل: ", "From your VIN: ") + "<b>" + esc(parts) + "</b>. " +
        (!md ? T("اختر الموديل من القائمة.", "Choose the model from the list.")
          : !yr ? T("اختر السنة، أو اعرض القطع لكل السنوات.", "Choose the year, or show parts for all years.")
          : T("سيارتك جاهزة.", "Your car is set."));
      (md ? go : sMd).focus();
    }
  }

  // ---------- 2. header chip ----------
  var chipV = null;
  function renderChip() {
    if (!chipV) return;
    var header = document.querySelector("header");
    if (!header) return;
    var chip = document.querySelector(".as-chip");
    if (!chip) {
      var wrap = el("span", { class: "as-chip-wrap" });
      chip = el("a", { class: "as-chip" });
      var x = el("button", { type: "button", class: "as-chip-x", "aria-label": T("إزالة السيارة", "Remove car") }, "&times;");
      x.addEventListener("click", function (e) { e.preventDefault(); clearCar(); });
      wrap.appendChild(chip); wrap.appendChild(x);
      if (window.matchMedia("(max-width: 767px)").matches) {
        // phones: the header has no room, so the chip sits in a slim bar under it
        var bar = el("div", { class: "as-chip-bar" });
        bar.appendChild(wrap);
        header.parentNode.insertBefore(bar, header.nextSibling);
      } else {
        var nav = header.querySelector("nav") || header;
        nav.insertBefore(wrap, nav.firstChild);
      }
    }
    var car = getCar(), label = car && carLabel(car, chipV);
    chip.href = label ? PRE + "/categories/" + car.md : PRE + "/#as-car";
    chip.innerHTML = label ? '<span class="as-chip-k">' + T("سيارتي", "My car") + "</span> <b>" + esc(label) + "</b>"
      : T("اختر سيارتك", "Choose your car");
    chip.parentNode.classList.toggle("is-set", !!label);
    chip.setAttribute("aria-label", label ? T("سيارتك: ", "Your car: ") + label : T("اختر سيارتك", "Choose your car"));
  }

  // ---------- 3. product page ----------
  function fitmentTable() {
    var tables = document.querySelectorAll("table");
    for (var i = 0; i < tables.length; i++) {
      var th = tables[i].querySelector("th:last-child");
      if (th && /سنوات الصنع|Years/.test(th.textContent)) return tables[i];
    }
    return null;
  }

  function productCheck(V) {
    var table = fitmentTable();
    if (!table) return;
    table.classList.add("as-fit-table");
    if (document.querySelector(".as-fit")) return;

    var rows = [].map.call(table.querySelectorAll("tbody tr"), function (tr) {
      var td = tr.querySelectorAll("td");
      var yrs = (td[2] && td[2].textContent.match(/\d{4}/g)) || [];
      return { make: td[0] && td[0].textContent.trim(), model: td[1] && td[1].textContent.trim(),
        from: yrs[0] ? +yrs[0] : null, to: yrs[1] ? +yrs[1] : yrs[0] ? +yrs[0] : null, tr: tr };
    });
    var skuMatch = (table.parentNode.textContent.match(/(?:رقم القطعة|Part number):\s*([A-Za-z0-9.\- ]+)/) || [])[1];
    var sku = skuMatch ? skuMatch.trim() : "";
    var title = (document.querySelector("h1") || {}).textContent || "";
    var car = getCar(), md = car && V.modelById[car.md], label = car ? carLabel(car, V) : "";

    // highlight the table rows for the saved car. Arabic rows match the model's short names; English
    // rows use catalogue spellings ("Camry", "ES350"), so they match loosely on make + model.
    var rowMatch = false;
    if (md) {
      var shorts = md.short.map(norm), mkAr = norm(md.make.ar), mkEn = simple(md.make.en);
      var mdEn = simple(md.en.replace(md.make.en, ""));
      rows.forEach(function (r) {
        var en = simple(r.model);
        var same = norm(r.make) === mkAr ? shorts.indexOf(norm(r.model)) >= 0
          : simple(r.make) === mkEn && !!en && !!mdEn && (en === mdEn || en.indexOf(mdEn) === 0 || mdEn.indexOf(en) === 0);
        if (!same || (car.yr && r.from && (car.yr < r.from || car.yr > r.to))) return;
        rowMatch = true; r.tr.classList.add("is-match");
      });
    }

    var meta = document.querySelector('meta[property="product:retailer_item_id"]');
    var productId = meta && meta.getAttribute("content");
    (md ? fitIndex(car.md) : Promise.resolve(null)).then(function (fit) {
      // the fitment index decides when it can (same answer as the product cards); otherwise the table rows
      var fits = md ? fitsCar(fit, productId, car) : null;
      var verdict = !md ? "none" : (fits === null ? rowMatch : fits) ? "yes" : "no";
      if (document.querySelector(".as-fit")) return;

      var ask = wa(T("السلام عليكم، أبي أتأكد من القطعة: ", "Hello, I'd like to confirm this part: ") + title.trim() +
        (sku ? T(" رقم ", ", part number ") + sku : "") + (label ? T(" لسيارتي ", " for my car ") + label : "") +
        T(". رقم الهيكل: ", ". VIN: ") + (store.get("vin", "") || ""));
      var order = '<a href="' + ask + '" target="_blank" rel="noopener">' + T("اطلب عبر واتساب", "Order on WhatsApp") + "</a>";
      var box = el("div", { class: "as-fit as-fit--" + verdict, role: "status" });
      if (verdict === "yes") {
        box.innerHTML = '<b class="as-fit-yes">' + ICON.check + T("تناسب سيارتك", "Fits your car") + "</b> " + esc(label) + '<span class="as-fit-note">' +
          T("نتحقق من القطعة برقم الهيكل (VIN) مع طلبك.", "We check the part against your VIN with your order.") + "</span>";
      } else if (verdict === "no") {
        box.innerHTML = T("سيارتك " + esc(label) + " غير موجودة في جدول التوافق لهذه القطعة. ",
          "Your " + esc(label) + " isn't in this part's fitment table. ") +
          order + T(" ونتأكد لك برقم الهيكل.", " and we'll check it by VIN.");
      } else {
        box.innerHTML = '<a href="' + PRE + '/#as-car">' + T("اختر سيارتك", "Choose your car") + "</a>" +
          T(" ونبين لك إذا القطعة تناسبها، أو ", " to see if this part fits it, or ") + order +
          T(" مع رقم الهيكل.", " with your VIN.");
      }
      var h1 = document.querySelector("h1");
      var anchor = h1 && h1.offsetParent !== null ? h1 : table;
      anchor.parentNode.insertBefore(box, anchor.nextSibling);
    });
  }

  // ---------- 4. product cards: does this part fit the saved car? ----------
  // A model category lists the model's parts for every year, so a 2016 RAV4 also sees 2006 parts.
  // data/fit/<model id>.json (mo-auto/tools/build_fit_index.py) maps product id -> year spans for
  // that model; each card says "fits your car" (green) or "does not fit your car" (neutral).
  var CARD = "[data-wishlist-btn][data-product-id]";
  // The theme renders product cards after load, and again on paging. Call fn(id, card, title) once
  // per card as cards appear; `key` marks the cards fn has already seen.
  function watchCards(key, fn) {
    var queued = false;
    function onChange() {
      if (queued || !document.querySelector(CARD)) return;
      queued = true;
      setTimeout(function () {                                   // batches bursts; still runs in background tabs
        queued = false;
        [].forEach.call(document.querySelectorAll(CARD), function (btn) {
          if (btn.hasAttribute(key)) return;
          var card = btn;
          while (card.parentElement && !card.querySelector("h3, h2")) card = card.parentElement;
          var title = card && card.querySelector("h3, h2");
          if (!title) return;
          btn.setAttribute(key, "");
          fn(btn.getAttribute("data-product-id"), card, title);
        });
      }, 50);
    }
    new MutationObserver(onChange).observe(document.body, { childList: true, subtree: true });
    onChange();
  }

  function cardBadges() {
    var car = getCar();
    if (!car || !car.md) return;
    watchCards("data-as-fit", function (id, card, title) {
      fitIndex(car.md).then(function (fit) {
        if (!fit) return;
        var fits = fitsCar(fit, id, car);
        var tag = el("span", { class: "as-card-fit" + (fits ? " is-yes" : "") },
          fits ? ICON.check + T("يناسب سيارتك", "Fits your car") : T("لا يناسب سيارتك", "Doesn't fit your car"));
        title.parentNode.insertBefore(tag, title);
      });
    });
  }

  // ---------- 5. product cards: part number ----------
  // data/sku/<first 2 chars of id>.json (mo-auto/tools/build_sku_index.py): id[:12] -> part number
  var skuCache = {};
  function skuShard(id) {
    var p = id.slice(0, 2);
    if (!skuCache[p]) {
      skuCache[p] = fetch(asset("data/sku/" + p + ".json"))
        .then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    }
    return skuCache[p];
  }
  function cardSkus() {
    watchCards("data-as-sku", function (id, card, title) {
      if (!id) return;
      skuShard(id).then(function (map) {
        var sku = map[id.slice(0, 12)];
        if (!sku || card.querySelector(".as-card-sku")) return;
        var line = el("p", { class: "as-card-sku" }, T("رقم القطعة ", "Part no. "));
        line.appendChild(el("bdi", { dir: "ltr" }, esc(sku)));
        title.parentNode.insertBefore(line, title.nextSibling);
      });
    });
  }

  // ---------- wording: the two types are just "أصلي" and "بديل" (owner, 2026-10-10 / 10-11) ----------
  // Zid keeps each variant's old option label ("بديل (تجاري)", "أصلي (وكالة)") and theme texts until they
  // are edited; show the new wording on every page meanwhile. "السجل التجاري" (commercial registration) is untouched.
  var WORDING = [[/بديل\s*\(تجاري\)/g, "بديل"], [/أصلي\s*\(وكالة\)/g, "أصلي"], [/أصلي وتجاري/g, "أصلي وبديل"],
    [/أصلي أو تجاري/g, "أصلي أو بديل"]];
  var OLD_WORDS = /تجاري|وكالة/;
  function fixWording(root) {
    var walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT), t;
    while ((t = walker.nextNode())) {
      if (!OLD_WORDS.test(t.nodeValue)) continue;
      var v = t.nodeValue;
      WORDING.forEach(function (w) { v = v.replace(w[0], w[1]); });
      if (v !== t.nodeValue) t.nodeValue = v;
    }
  }
  function wording() {
    if (EN) return;
    fixWording(document.body);
    if (OLD_WORDS.test(document.title)) WORDING.forEach(function (w) { document.title = document.title.replace(w[0], w[1]); });
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; fixWording(document.body); }, 60);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // ---------- product description ----------
  // Every imported description ends with a WhatsApp VIN request; the owner wants it gone (2026-11-28).
  var VIN_ASK = /\s*(أرسل رقم الهيكل \(VIN\) عبر واتساب ونؤكد لك القطعة قبل الشحن\.|Send your VIN on WhatsApp and we'll confirm the part before shipping\.)/g;
  function stripVinAsk() {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), t;
    while ((t = walker.nextNode())) {
      if (t.nodeValue.indexOf("VIN") < 0) continue;
      var v = t.nodeValue.replace(VIN_ASK, "");
      if (v !== t.nodeValue) t.nodeValue = v;
    }
  }
  function dropVinAsk() {
    if (PATH.indexOf("/products/") !== 0) return;
    stripVinAsk();
    // the theme renders the description again after load: repeat on changes
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; stripVinAsk(); }, 60);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // ---------- VAT ----------
  // Prices include 15% VAT (registered 2026-10-01, 315057459900003). The theme shows neither the
  // "includes VAT" note on product pages nor the VAT amount in the cart, so add both.
  var VAT_RATE = 0.15;
  function money(n) { return n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function vatNotes() {
    var price = document.querySelector("main [data-product-price]");
    if (price && !document.querySelector(".as-vat-note")) {
      var box = price.parentElement.parentElement;
      box.parentNode.insertBefore(el("p", { class: "as-vat-note" },
        T("السعر شامل ضريبة القيمة المضافة", "Price includes VAT")), box.nextSibling);
    }
    if (!/^\/cart/.test(PATH)) return;
    // cart: under "Total", the VAT included in it; the theme re-renders the summary on quantity changes
    function update() {
      var label = [].filter.call(document.querySelectorAll("main span"), function (s) {
        return s.children.length === 0 && /^(المجموع|Total)$/.test(s.textContent.trim());
      })[0];
      if (!label) return;
      var row = label.parentElement;
      var total = parseFloat((row.lastElementChild.textContent.match(/[\d,]+(\.\d+)?/) || ["0"])[0].replace(/,/g, ""));
      var vat = total - total / (1 + VAT_RATE);
      var line = row.parentElement.querySelector(".as-vat-row");
      if (!line) {
        line = el("div", { class: "as-vat-row flex items-center justify-between gap-2" });
        line.appendChild(el("span", { class: "text-foreground text-sm" }, T("شامل ضريبة القيمة المضافة (15%)", "Includes VAT (15%)")));
        line.appendChild(el("span"));
      }
      if (row.nextSibling !== line) row.parentNode.insertBefore(line, row.nextSibling);
      // copy the total's own markup (riyal symbol, alignment) with the VAT figure in place of the total
      var amount = row.lastElementChild.cloneNode(true);
      amount.classList.remove("font-semibold");
      var walker = document.createTreeWalker(amount, NodeFilter.SHOW_TEXT), t;
      while ((t = walker.nextNode())) t.nodeValue = t.nodeValue.replace(/[\d,]+(\.\d+)?/, money(vat));
      if (line.lastChild.outerHTML !== amount.outerHTML) line.replaceChild(amount, line.lastChild);
    }
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; update(); }, 50);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    update();
  }

  // ---------- Saudi Business Center seal ----------
  // "Verified store" badge with a QR to the e-commerce authentication certificate (no. 0000332269).
  // The SBC asks for this snippet in <body>; Zid Growth has no body editor, so add it here.
  function sbcSeal() {
    if (document.querySelector(".sbc-verify-seal")) return;
    document.body.appendChild(el("div", { class: "sbc-verify-seal", "data-token": "am5FalBuMVF6dmNodEpxdFNURUU2QT09",
      "data-position": "bottom-left" }));
    var s = el("script", { src: "https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/seal.js" });
    s.async = true;
    document.body.appendChild(s);
    // seal.js resizes its frame between the small pill and the open verification card; trim the pill's
    // white corners and shadow only while it is the pill (class is-pill), never the open card
    var tries = 0;
    (function watch() {
      var f = document.querySelector("iframe.sbc-seal-frame");
      if (!f) { if (++tries < 40) setTimeout(watch, 250); return; }
      function mark() { f.classList.toggle("is-pill", parseInt(f.style.height, 10) <= 60); }
      new MutationObserver(mark).observe(f, { attributes: true, attributeFilter: ["style"] });
      mark();
    })();
  }

  // ---------- logo ----------
  // Zid serves the uploaded logo as a 200px PNG, soft on high-density screens. Swap in the vector lockup
  // wherever that same image appears (header, menu drawer, footer).
  function sharpLogo() {
    var icon = el("link", { rel: "icon", type: "image/svg+xml", href: asset("logo/autospace-symbol.svg") });
    document.head.appendChild(icon);
    var head = [].filter.call(document.querySelectorAll("header a[href] img"), function (img) {
      var a = img.closest("a");                                  // the home link, in any language
      return a.host === location.host && (a.pathname.replace(LOCALE, "") || "/") === "/";
    })[0];
    if (!head) return;
    var png = head.getAttribute("src");
    [].forEach.call(document.querySelectorAll("img"), function (img) {
      if (img.getAttribute("src") !== png) return;
      img.src = asset(img.closest("footer") ? "logo/autospace-lockup-reversed.svg" : "logo/autospace-lockup.svg");
      img.removeAttribute("srcset");
    });
  }

  // ---------- category pages ----------
  // Parent categories (a make, a part group) hold their products in the subcategories, so the theme
  // shows "no products" under the subcategory tiles. Hide that box when tiles are there to pick from.
  function tidyCategoryPage() {
    if (!/^\/categories\//.test(PATH)) return;
    var box = document.querySelector("#products-content > .bg-secondary");
    var here = PATH.split("/")[2];
    var tiles = [].filter.call(document.querySelectorAll('a[href*="/categories/"]'), function (a) {
      return a.querySelector("h4") && a.getAttribute("href").indexOf("/categories/" + here) === -1;
    });
    if (box && tiles.length && !document.querySelector("#products-content [data-grid-root] > *")) box.hidden = true;
  }

  // A make or model page's heading is the car's name; Clarity showed shoppers tapping it to change car
  // (2026-11-05), so it opens the car picker.
  function carHeading(V) {
    var id = PATH.split("/")[2];
    if (!/^\/categories\//.test(PATH) || !(V.modelById[id] || V.makeById[id])) return;
    var h1 = document.querySelector("h1");
    if (!h1 || h1.querySelector(".as-h1-car")) return;
    var a = el("a", { class: "as-h1-car", href: PRE + "/#as-car", "aria-label": T("تغيير السيارة: ", "Change car: ") + h1.textContent.trim() },
      esc(h1.textContent.trim()) + ICON.chevron);
    h1.textContent = "";
    h1.appendChild(a);
  }

  // Page numbers read "1 2 3 ... 51"; the "..." was the most tapped dead spot on category pages
  // (31% of dead taps, 2026-11-05). Tapping it opens a "go to page" field.
  function pageJump() {
    function lastPage() {
      var max = 0, link = null;
      [].forEach.call(document.querySelectorAll('a[data-slot="pagination-link"][href]'), function (a) {
        var n = +((a.getAttribute("href").match(/[?&]page=(\d+)/) || [])[1] || 0);
        if (n > max) { max = n; link = a; }
      });
      return { max: max, link: link };
    }
    function decorate() {
      [].forEach.call(document.querySelectorAll('[data-slot="pagination-ellipsis"]:not([data-as-jump])'), function (s) {
        s.setAttribute("data-as-jump", "");
        s.removeAttribute("aria-hidden");
        s.setAttribute("role", "button");
        s.setAttribute("tabindex", "0");
        s.setAttribute("aria-label", T("اذهب إلى صفحة", "Go to page"));
      });
    }
    function open(dots) {
      var nav = dots.closest("nav") || dots.parentNode;
      var old = document.querySelector(".as-jump");
      if (old) { old.remove(); return; }
      var lp = lastPage();
      if (!lp.link) return;
      var form = el("form", { class: "as-jump" });
      form.innerHTML = '<label for="as-jump-n">' + T("اذهب إلى الصفحة", "Go to page") + "</label>" +
        '<input id="as-jump-n" type="number" inputmode="numeric" min="1" max="' + lp.max + '" required>' +
        "<span>" + T("من ", "of ") + lp.max + "</span>" +
        '<button type="submit" class="as-btn">' + T("اذهب", "Go") + "</button>";
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var n = Math.min(lp.max, Math.max(1, Math.round(+form.querySelector("input").value || 1)));
        var grid = document.getElementById("products-content");
        if (grid) grid.classList.add("as-loading");
        location.href = lp.link.getAttribute("href").replace(/([?&]page=)\d+/, "$1" + n);
      });
      nav.parentNode.insertBefore(form, nav.nextSibling);
      form.querySelector("input").focus();
    }
    document.addEventListener("click", function (e) {
      var dots = e.target.closest && e.target.closest('[data-slot="pagination-ellipsis"]');
      if (dots) open(dots);
    });
    document.addEventListener("keydown", function (e) {
      var dots = e.target.closest && e.target.closest('[data-slot="pagination-ellipsis"]');
      if (dots && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(dots); }
      if (e.key === "Escape" && document.querySelector(".as-jump")) document.querySelector(".as-jump").remove();
    });
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; decorate(); }, 100);
    }).observe(document.body, { childList: true, subtree: true });
    decorate();
  }

  // ---------- product page: delivery and shipping next to "add to cart" (owner, 2026-11-08) ----------
  // Zid shows the shipping cost only after the phone-code login, so state it before the shopper commits.
  // data/noship.json: id[:12] of the products the free-shipping offer excludes (bumpers, fenders, front
  // panels, trunk lids, rims and everything over 15 kg; built from free_shipping_excluded_ids.json).
  var ICON = {
    truck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
    box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 10h.01M12 10h.01M15 10h.01"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    chevron: '<svg class="as-h1-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'
  };
  function buyInfo() {
    var meta = document.querySelector('meta[property="product:retailer_item_id"]');
    var form = document.querySelector(".product-details-column form");
    if (!meta || !form || document.querySelector(".as-buyinfo")) return;
    var id = (meta.getAttribute("content") || "").slice(0, 12);
    var title = ((document.querySelector("h1") || {}).textContent || "").trim();
    fetch(asset("data/noship.json")).then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; }).then(function (bulkyIds) {
        if (document.querySelector(".as-buyinfo")) return;
        var bulky = bulkyIds.indexOf(id) >= 0;
        var ask = wa(T("السلام عليكم، عندي سؤال عن القطعة: ", "Hello, I have a question about this part: ") + title +
          T(". رقم الهيكل: ", ". VIN: ") + (store.get("vin", "") || ""));
        // owner, 2026-11-08: only the free-shipping promise, no fee; parts it does not cover show no shipping line
        var ship = bulky ? "" : T("شحن مجاني للطلبات فوق 500 ر.س", "Free shipping on orders over 500 SAR");
        var box = el("ul", { class: "as-buyinfo" });
        box.innerHTML =
          "<li>" + ICON.truck + "<span>" + T("يصل خلال 1 إلى 5 أيام عمل", "Arrives in 1 to 5 business days") + "</span></li>" +
          (ship ? "<li>" + ICON.box + "<span>" + ship + "</span></li>" : "") +
          "<li>" + ICON.chat + "<span>" + T("عندك سؤال عن القطعة؟ ", "A question about this part? ") +
          '<a href="' + ask + '" target="_blank" rel="noopener">' + T("اطلب عبر واتساب", "Order on WhatsApp") + "</a></span></li>";
        // directly under the add-to-cart row, above the share links
        var cta = form.querySelector("button.btn-filled");
        var row = cta && cta.parentElement && cta.parentElement.parentElement;
        if (row && form.contains(row)) row.appendChild(box);
        else form.parentNode.insertBefore(box, form.nextSibling);
      });
  }

  // ---------- speed: card images ----------
  // Cards are about 200 px wide but the theme asks for 600 px images; 400 px is 42% lighter and still
  // sharp at 2x. Only images not yet requested are changed, so nothing downloads twice.
  function lighterCardImages() {
    function shrink(img) {
      if (img.complete && img.naturalWidth) return;
      var s = img.getAttribute("src") || "";
      if (s.indexOf("/cdn-cgi/image/w=600,") > -1) img.setAttribute("src", s.replace("/cdn-cgi/image/w=600,", "/cdn-cgi/image/w=400,"));
    }
    [].forEach.call(document.querySelectorAll("#products-content img, [data-grid-root] img"), shrink);
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        [].forEach.call(m.addedNodes, function (n) {
          if (n.nodeType !== 1) return;
          if (n.tagName === "IMG") shrink(n);
          else [].forEach.call(n.querySelectorAll("img"), shrink);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  // ---------- footer ----------
  // The theme prints an empty store description and a "follow us" heading with no accounts under it.
  function tidyFooter() {
    var f = document.querySelector("footer");
    if (!f) return;
    [].forEach.call(f.querySelectorAll("p"), function (p) {
      if (!p.textContent.trim() && p.previousElementSibling && p.previousElementSibling.tagName === "IMG")
        p.textContent = T("قطع غيار لـ 30 شركة سيارات، أصلي أو بديل. نتحقق من القطعة برقم الهيكل (VIN).",
          "Parts for 30 car makes, genuine or aftermarket. We check every part against your VIN.");
    });
    [].forEach.call(f.querySelectorAll("h3"), function (h) {
      var next = h.nextElementSibling;
      if (/^(تابعنا|Follow us)$/.test(h.textContent.trim()) && !(next && next.querySelector("a"))) {
        h.hidden = true;
        if (next) next.hidden = true;
      }
    });
    var tel = f.querySelector('a[href^="tel:"]');
    // contact lines read as plain text: no phone or envelope icons
    [].forEach.call(f.querySelectorAll('a[href^="tel:"], a[href^="mailto:"], a[href*="email-protection"]'), function (a) {
      [].forEach.call(a.parentElement.querySelectorAll("svg"), function (svg) { svg.remove(); });
    });
    if (tel) {
      tel.textContent = "+966 59 892 9096";
      tel.setAttribute("dir", "ltr");
    }
    if (tel && !f.querySelector(".as-foot-wa")) {
      var wa = el("a", { href: "https://wa.me/" + WHATSAPP, class: "as-foot-wa", target: "_blank", rel: "noopener" },
        T("اطلب عبر واتساب", "Order on WhatsApp"));
      tel.parentElement.parentElement.appendChild(wa);
    }
    // bottom row: the VAT certificate and Saudi Business Center badges share a group with the VAT and CR
    // numbers; give them their own group in the middle (copyright | badges | numbers)
    var badges = [].filter.call(f.querySelectorAll('a'), function (a) {
      var img = a.querySelector("img");
      return img && /ضريبة القيمة المضافة|VAT|مركز الأعمال|Business Center/i.test(img.alt || "");
    });
    if (badges.length && !f.querySelector(".as-foot-badges")) {
      var row = badges[0].parentElement, bar = row.parentElement;
      var mid = el("div", { class: "as-foot-badges" });
      badges.forEach(function (a) { mid.appendChild(a); });
      bar.insertBefore(mid, row);
      bar.classList.add("as-foot-bar");
    }
    // the theme doesn't list custom pages, so the store policies get their own column
    var grid = f.querySelector(".theme-container > .grid");
    if (grid && !f.querySelector(".as-foot-pages")) {
      var ul = el("ul", { class: "mt-4 space-y-2" });
      // the Ministry of Commerce rates stores on these: returns, shipping, complaints, privacy, contact
      [[T("سياسة الاستبدال والإرجاع", "Returns and exchanges"), 122800], [T("سياسة الشحن والتوصيل", "Shipping and delivery"), "shipping-policy"],
        [T("الشروط والأحكام", "Terms and conditions"), 122801], [T("سياسة الخصوصية", "Privacy policy"), 122802],
        [T("الشكاوى والمقترحات", "Complaints and suggestions"), "complaints-policy"], [T("تواصل معنا", "Contact us"), "contact-us"]].forEach(function (p) {
        var li = el("li", {});
        li.appendChild(el("a", { href: PRE + "/pages/" + p[1] }, p[0]));
        ul.appendChild(li);
      });
      var col = el("div", { class: "as-foot-pages" });
      col.appendChild(el("h3", {}, T("سياسات المتجر", "Store policies")));
      col.appendChild(ul);
      grid.appendChild(col);
    }
  }

  // ---------- policy pages ----------
  // The page editor saves plain lines; a short line with no bullet and no full stop is a section heading.
  function tidyPolicyPage() {
    if (PATH.indexOf("/pages/") !== 0) return;
    // pasted text is saved as one paragraph with line breaks: one paragraph per line
    [].forEach.call(document.querySelectorAll(".prose > p"), function (p) {
      if (!p.querySelector("br")) return;
      p.innerHTML.split(/<br\s*\/?>/i).forEach(function (part) {
        if (!part.replace(/&nbsp;/g, "").trim()) return;
        var q = el("p", {}, part.trim());
        if (p.getAttribute("style")) q.setAttribute("style", p.getAttribute("style"));
        p.parentNode.insertBefore(q, p);
      });
      p.remove();
    });
    [].forEach.call(document.querySelectorAll(".prose > p"), function (p) {
      var t = p.textContent.trim();
      if (t && t.length < 45 && t.charAt(0) !== "•" && !/[.:،]$/.test(t) && !/^(آخر تحديث|Last updated)/.test(t))
        p.classList.add("as-policy-h");
    });
  }

  // ---------- WhatsApp links ----------
  // Theme links (menu, homepage block) open an empty chat; start it with the request and the saved car.
  function prefillWhatsApp(V) {
    var car = getCar();
    var label = car ? carLabel(car, V) : "";
    var text = T("السلام عليكم، أبحث عن قطعة" + (label ? " لسيارتي " + label : " لسيارتي") + ". رقم الهيكل (VIN): ",
      "Hello, I'm looking for a part for my car" + (label ? " " + label : "") + ". VIN: ");
    // Homepage call-to-action section saves its WhatsApp button with an empty link (reloads the page).
    [].forEach.call(document.querySelectorAll(".section-call-to-action a"), function (a) {
      var h = a.getAttribute("href");
      if ((!h || h === "#") && /واتساب|whatsapp/i.test(a.textContent)) {
        a.href = "https://wa.me/" + WHATSAPP;
        a.target = "_blank";
        a.rel = "noopener";
      }
    });
    [].forEach.call(document.querySelectorAll('a[href*="wa.me/"]'), function (a) {
      if (a.href.indexOf("text=") === -1) a.href = wa(text);
    });
  }

  // ---------- English links ----------
  // Menu items saved as full addresses (https://autospace.sa/categories/...) drop the /en prefix,
  // so an English visitor lands on the Arabic page. Keep them in English.
  function localizeLinks() {
    if (!EN) return;
    [].forEach.call(document.querySelectorAll('a[href^="https://autospace.sa/"], a[href^="http://autospace.sa/"]'), function (a) {
      var u = new URL(a.href);
      if (/^\/en(\/|$)/.test(u.pathname)) return;
      u.pathname = "/en" + u.pathname;
      a.href = u.toString();
    });
  }

  // ---------- search results ----------
  // The theme's live search prints "From 96.00" in English on the Arabic store.
  function arabicSearchPrices() {
    var box = document.getElementById("search-dialog");
    if (!box || document.documentElement.lang.indexOf("ar") !== 0) return;
    new MutationObserver(function () {
      [].forEach.call(box.querySelectorAll("p"), function (p) {
        var t = p.firstChild;
        if (t && t.nodeType === 3 && /^\s*From\s/.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/From\s/, "من ");
      });
    }).observe(box, { childList: true, subtree: true });
  }

  // Zid's search matches the whole phrase, so "فحمات كامري" (part + car) finds nothing. When the query
  // names a model, search for the rest inside that model's category: /categories/<model>?q=<part>.
  function spaced(s) {                                           // norm() that keeps word breaks
    return " " + String(s || "").replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
      .replace(/ة/g, "ه").toLowerCase().replace(/[^؀-ۿa-z0-9]+/g, " ").trim() + " ";
  }
  function carInQuery(q, V) {
    var text = spaced(q), best = null;
    V.makes.forEach(function (mk) {
      mk.models.forEach(function (md) {
        var en = md.en.indexOf(mk.en + " ") === 0 ? md.en.slice(mk.en.length + 1) : md.en;
        (md.short || []).concat([md.ar, md.en, en]).forEach(function (alias) {
          var a = spaced(alias);
          if (a.length < 5 || text.indexOf(a) === -1) return;    // 3+ letters, whole words only
          // longest alias wins; on a tie prefer the model whose make is also named
          var score = a.length * 10 + (text.indexOf(spaced(mk.ar)) > -1 || text.indexOf(spaced(mk.en)) > -1 ? 1 : 0);
          if (!best || score > best.score) best = { md: md, alias: a, score: score };
        });
      });
    });
    if (!best) return null;
    // drop the model, make and year words from the customer's own words (not the normalised copy,
    // which Zid's search may not match: "شمعه" vs "شمعة")
    var words = String(q).trim().split(/\s+/), keys = words.map(function (w) { return spaced(w).trim(); });
    [best.alias, spaced(best.md.make.ar), spaced(best.md.make.en)].forEach(function (a) {
      var t = a.trim().split(" ");
      for (var i = 0; i + t.length <= keys.length; i++) {
        if (t.every(function (x, j) { return keys[i + j] === x; })) { keys.splice(i, t.length); words.splice(i, t.length); return; }
      }
    });
    var part = words.filter(function (w, i) { return keys[i] && !/^(19|20)\d\d$/.test(keys[i]); }).join(" ");
    return { md: best.md, part: part };
  }
  function carSearchUrl(q, V) {
    var hit = q && carInQuery(q, V);
    if (!hit) return null;
    // page_size=100: every match on one page, so sortSearchCards() can put the closest matches first
    return PRE + "/categories/" + hit.md.id + (hit.part ? "?q=" + encodeURIComponent(hit.part) + "&page_size=100" : "");
  }
  // Zid lists search matches in catalogue order ("كلبسات فحمات" before "طقم فحمات فرامل"). Put names that
  // hold every searched word first, then the parts with the most listings (the common part, not an
  // accessory of it), keeping Zid's order otherwise.
  function sortSearchCards(q) {
    var want = spaced(q).trim().split(" ");
    var grid = document.querySelector("#products-content [data-grid-root]");
    if (!grid || grid.hasAttribute("data-as-sorted")) return;
    var items = [].slice.call(grid.children).map(function (item, i) {
      var h = item.querySelector("h3, h2");
      var name = h ? spaced(h.textContent) : "";
      return { item: item, i: i, name: name, all: want.every(function (w) { return name.indexOf(" " + w + " ") > -1; }) };
    });
    var count = {};
    items.forEach(function (x) { count[x.name] = (count[x.name] || 0) + 1; });
    items.sort(function (a, b) {
      return (b.all - a.all) || (count[b.name] - count[a.name]) || (a.i - b.i);
    });
    grid.setAttribute("data-as-sorted", "");
    items.forEach(function (x) { grid.appendChild(x.item); });
  }
  function carSearch(V) {
    // results page reached some other way (live search Enter, shared link): redirect once loaded
    var q = new URLSearchParams(location.search).get("q");
    if (PATH === "/products" && q) {
      var url = carSearchUrl(q, V);
      if (url) { location.replace(url); return true; }
    }
    // search box submit: go straight to the model page
    document.addEventListener("submit", function (e) {
      var input = e.target && e.target.querySelector && e.target.querySelector('input[name="q"]');
      var url = input && carSearchUrl(input.value, V);
      if (!url) return;
      e.preventDefault();
      location.href = url;
    }, true);
    // on the model page, say what the list is filtered by
    var m = PATH.match(/^\/categories\/(\d+)/), md = m && V.modelById[m[1]];
    if (md && q && !document.querySelector(".as-searchbar")) {
      var bar = el("div", { class: "as-searchbar" },
        "<p>" + T("نتائج «" + esc(q) + "» لسيارة " + esc(nm(md)), "Results for “" + esc(q) + "” on the " + esc(nm(md))) + "</p>");
      bar.appendChild(el("a", { href: PRE + "/categories/" + md.id }, T("كل قطع ", "All parts for ") + esc(modelShort(md))));
      var head = document.querySelector("main h1");
      if (head) head.parentNode.insertBefore(bar, head.nextSibling);
      sortSearchCards(q);
    }
    return false;
  }

  // Zid's search matches names only, not part numbers. When a search finds nothing,
  // offer to look the part up on WhatsApp with the query and the saved car already written.
  function emptySearch(V) {
    var q = new URLSearchParams(location.search).get("q");
    if (!q || PATH !== "/products") return;
    var h = [].filter.call(document.querySelectorAll("h3"), function (x) {
      return /^(لم يتم العثور على نتائج|No results found)$/.test(x.textContent.trim());
    })[0];
    if (!h || document.querySelector(".as-nofind")) return;
    var car = getCar();
    var label = car && V ? carLabel(car, V) : "";
    var isNumber = /\d{3}/.test(q) && /^[A-Za-z0-9\- ]+$/.test(q);
    var text = T("السلام عليكم، أبحث عن " + (isNumber ? "القطعة رقم " : "") + q.trim() +
        (label ? " لسيارتي " + label : "") + ". رقم الهيكل (VIN): ",
      "Hello, I'm looking for " + (isNumber ? "part number " : "") + q.trim() +
        (label ? " for my car " + label : "") + ". VIN: ");
    var box = el("div", { class: "as-nofind" },
      "<p>" + (isNumber ? T("ما ظهر رقم القطعة في البحث؟", "Part number not showing up?") : T("ما لقيت القطعة؟", "Can't find the part?")) +
      T(" أرسل طلبك عبر واتساب مع رقم الهيكل (VIN)، ونتحقق منها ونوفرها لك.",
        " Send your request on WhatsApp with your VIN, and we'll check the part and get it for you.") + "</p>");
    box.appendChild(el("a", { href: wa(text), class: "as-btn", target: "_blank", rel: "noopener" }, T("اطلب عبر واتساب", "Order on WhatsApp")));
    h.parentElement.appendChild(box);
  }

  // ---------- analytics ----------
  // Microsoft Clarity (session recordings and heatmaps, project "AutoSpace", 2026-10-21). GA4 itself is
  // loaded by Zid's Google Analytics app (G-K5XC068604), which sends the store's shopping events.
  var CLARITY_ID = "z1ce81x9aq";
  function loadClarity() {
    if (window.clarity) return;
    window.clarity = function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    var s = el("script", { async: "", src: "https://www.clarity.ms/tag/" + CLARITY_ID });
    document.head.appendChild(s);
  }
  // Events Zid doesn't send: most orders start on WhatsApp, and the car picker is the store's main path.
  // Meta pixel 1129471099525009 is loaded by Zid's Meta pixel app; a WhatsApp click is Meta's "Lead".
  var META_EVENTS = { generate_lead: ["track", "Lead"], select_car: ["trackCustom", "SelectCar"] };
  function track(name, params) {
    try {
      if (window.gtag) window.gtag("event", name, params || {});
      if (window.clarity) window.clarity("event", name);
      if (window.fbq && META_EVENTS[name]) window.fbq(META_EVENTS[name][0], META_EVENTS[name][1], params || {});
    } catch (e) { /* analytics must never break the page */ }
  }
  function trackWhatsApp() {
    document.addEventListener("click", function (e) {
      // only the store's own number: Zid's "share on WhatsApp" button (api.whatsapp.com) isn't a lead
      var a = e.target.closest && e.target.closest('a[href*="wa.me/' + WHATSAPP + '"]');
      if (!a) return;
      track("generate_lead", { method: "whatsapp", page_path: PATH });
    }, true);
  }

  // ---------- tap feedback ----------
  // The quick view ("اختر الخيارات") and the next product page take 1-3 s on phones with no sign anything
  // happened, so visitors tapped again (Clarity: 40% of visits had dead taps, 2026-10-22).
  function busy(node, done) {
    node.classList.add("as-busy");
    var start = Date.now();
    var timer = setInterval(function () {
      if ((done && done()) || Date.now() - start > 8000) {
        clearInterval(timer);
        node.classList.remove("as-busy");
      }
    }, 150);
  }
  function tapFeedback() {
    document.addEventListener("click", function (e) {
      if (!e.target.closest) return;
      var quick = e.target.closest("[data-open-quick-view]");
      if (quick) {
        // a tap while any quick view is loading or open makes the theme call showModal() on the open
        // dialog (Clarity error, still seen after the same-button guard)
        var open = document.getElementById("product-quick-view-modal");
        if (document.querySelector("[data-open-quick-view].as-busy") || (open && open.open)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        // Zid keeps the quick-view dialog in the page; it is ready once it holds this product
        var id = quick.getAttribute("data-product-id");
        busy(quick, function () {
          var modal = document.getElementById("product-quick-view-modal");
          return !modal || !id || modal.querySelector('[data-product-id="' + id + '"]');
        });
        return;
      }
      var page = e.target.closest('a[data-slot^="pagination"][href]');
      if (page && page.getAttribute("href")) {
        busy(page);
        var grid = document.getElementById("products-content");
        if (grid) grid.classList.add("as-loading");
      }
    }, true);
    // coming back with the browser's back button can restore the dimmed page from cache
    window.addEventListener("pageshow", function () {
      var grid = document.getElementById("products-content");
      if (grid) grid.classList.remove("as-loading");
      document.querySelectorAll(".as-busy").forEach(function (n) { n.classList.remove("as-busy"); });
    });
  }

  // ---------- first images ----------
  // The theme lazy-loads every card image, so the ones in the first screen wait for layout before
  // they are even requested; that is the slow "largest paint" Clarity reports on category pages.
  function eagerFirstImages() {
    lighterCardImages();
    [].slice.call(document.querySelectorAll("#products-content img[loading=lazy]"), 0, 4).forEach(function (img) {
      img.loading = "eager";
      img.setAttribute("fetchpriority", "high");
    });
  }

  // ---------- search data ----------
  // The theme prints a hidden site-name h1 above the hero's h1, so the homepage has two (SEO audit,
  // 2026-10-27). Keep the visible one.
  function singleH1() {
    var all = document.querySelectorAll("h1");
    if (all.length < 2) return;
    [].forEach.call(all, function (h) {
      if (!h.classList.contains("hidden")) return;
      var p = el("p", { class: h.className }, esc(h.textContent));
      h.parentNode.replaceChild(p, h);
    });
  }

  // Google wants the return policy in the product data (Merchant listings warning). Same terms as
  // the store's policy page: 7 days if not fitted, customer pays return shipping.
  var RETURN_POLICY = {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "SA",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 7,
    returnMethod: "https://schema.org/ReturnByMail",
    returnFees: "https://schema.org/ReturnShippingFees"
  };
  function returnPolicySchema() {
    [].forEach.call(document.querySelectorAll('script[type="application/ld+json"]'), function (s) {
      var data;
      try { data = JSON.parse(s.textContent); } catch (e) { return; }
      var touched = false;
      [].concat(data["@graph"] || data).forEach(function (item) {
        var type = item["@type"];
        if (type === "Product") {
          [].concat(item.offers || []).forEach(function (o) { o.hasMerchantReturnPolicy = RETURN_POLICY; });
          touched = true;
        } else if (type === "Organization" || type === "OnlineStore") {
          item.hasMerchantReturnPolicy = RETURN_POLICY;
          touched = true;
        }
      });
      if (touched) s.textContent = JSON.stringify(data);
    });
  }

  // ---------- boot ----------
  function boot() {
    eagerFirstImages();
    singleH1();
    returnPolicySchema();
    loadClarity();
    trackWhatsApp();
    tapFeedback();
    arabicSearchPrices();
    localizeLinks();
    var styled = loadCss();
    sharpLogo();
    wording();
    dropVinAsk();
    // everything below adds visible parts: wait for their styles so nothing renders bare and then jumps
    styled.then(function () {
      tidyCategoryPage();
      pageJump();
      buyInfo();
      tidyFooter();
      tidyPolicyPage();
      cardSkus();
      vatNotes();
      sbcSeal();
    });
    Promise.all([vehicles(), styled]).then(function (r) {
      var V = r[0];
      if (carSearch(V)) return;                                  // leaving for the model page
      chipV = V;
      renderChip();
      buildPicker(V);
      productCheck(V);
      carHeading(V);
      cardBadges();
      prefillWhatsApp(V);
      emptySearch(V);
    }).catch(function (e) {
      // data unavailable or a theme change broke a step: the store works without the extras
      if (window.console) console.warn("autospace:", e);
      emptySearch(null);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
