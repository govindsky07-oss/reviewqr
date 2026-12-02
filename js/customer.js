(function () {
  const C = window.CONFIG;
  const sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  const app = document.getElementById("app");
  const slug = new URLSearchParams(location.search).get("id");
  const BAD = ["Food quality", "Slow service", "Cleanliness", "Rude staff", "Too costly", "Wrong order", "Ambience"];
  let R = null, stars = 0, tags = [], saved = false;
  const cache = {};

  function el(t, c, x) {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (x !== undefined) e.textContent = x;
    return e;
  }
  function device() {
    let d = localStorage.getItem("rq_dev");
    if (!d) { d = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("rq_dev", d); }
    return d;
  }
  function msg(t) {
    app.innerHTML = "";
    const c = el("div", "card center");
    c.appendChild(el("p", "", t));
    app.appendChild(c);
  }
  function copy(t) {
    try {
      const p = navigator.clipboard.writeText(t);
      if (p && p.catch) p.catch(() => fallbackCopy(t));
    } catch (e) { fallbackCopy(t); }
  }
  function fallbackCopy(t) {
    const a = document.createElement("textarea");
    a.value = t; document.body.appendChild(a); a.select();
    document.execCommand("copy"); a.remove();
  }
  function hasGoogle() { return /^https?:\/\//.test(R.google_link); }

  // ek button: review copy + Google khul jaye
  function postBtn(getText, label) {
    let b;
    if (hasGoogle()) {
      b = el("a", "btn green", label);
      b.href = R.google_link; b.target = "_blank"; b.rel = "noopener";
    } else {
      b = el("button", "btn green", label);
      b.type = "button";
    }
    b.addEventListener("click", () => {
      const t = getText();
      if (!t) return;
      copy(t);
      if (!hasGoogle()) {
        const o = label; b.textContent = "Copied ✓";
        setTimeout(() => (b.textContent = o), 1500);
      }
    });
    return b;
  }

  async function init() {
    if (!slug) return msg("Link galat hai.");
    const { data, error } = await sb.rpc("get_public_restaurant", { p_slug: slug });
    if (error || !data) return msg("Restaurant nahi mila.");
    R = data;
    if (!R.available) return msg("Yeh page abhi temporarily unavailable hai. Thodi der baad try karein.");
    const k = "rq_scan_" + slug;
    if (!sessionStorage.getItem(k)) {
      const { data: ok } = await sb.rpc("record_scan", { p_slug: slug });
      if (ok === false) return msg("Yeh page abhi temporarily unavailable hai. Thodi der baad try karein.");
      sessionStorage.setItem(k, "1");
    }
    render();
  }

  function render() {
    app.innerHTML = "";
    const head = el("div", "card center");
    if (R.logo_url) { const i = el("img", "logo"); i.src = R.logo_url; i.alt = ""; head.appendChild(i); }
    head.appendChild(el("h1", "", R.name));
    head.appendChild(el("p", "muted", "Apna experience rate karein"));
    const st = el("div", "stars");
    const box = el("div");
    for (let n = 1; n <= 5; n++) {
      const b = el("button", "", "★");
      b.type = "button";
      b.onclick = () => {
        stars = n; tags = []; saved = false;
        [...st.children].forEach((x, i) => x.classList.toggle("on", i < n));
        if (n >= 4) autoGenerate(box); else showLow(box);
      };
      st.appendChild(b);
    }
    head.appendChild(st);
    app.appendChild(head);
    app.appendChild(box);
  }

  // 1-3 star: private feedback
  function showLow(box) {
    box.innerHTML = "";
    const card = el("div", "card");
    card.appendChild(el("h2", "", "Kya problem hui?"));
    const chips = el("div", "chips");
    BAD.forEach((t) => {
      const c = el("button", "chip", t);
      c.type = "button";
      c.onclick = () => {
        const i = tags.indexOf(t);
        if (i >= 0) tags.splice(i, 1); else tags.push(t);
        c.classList.toggle("on");
      };
      chips.appendChild(c);
    });
    card.appendChild(chips);
    card.appendChild(el("label", "", "Apna feedback (sirf owner ko dikhega)"));
    const m = el("textarea"); m.placeholder = "Kya problem hui, batayein...";
    card.appendChild(m);
    card.appendChild(el("label", "", "Phone number (optional)"));
    const p = el("input"); p.type = "tel"; p.placeholder = "Phone (optional)";
    card.appendChild(p);
    const b = el("button", "btn", "Feedback bhejein");
    b.onclick = async () => {
      if (!m.value.trim()) return alert("Kripya feedback likhein.");
      b.disabled = true;
      const { data } = await sb.rpc("submit_rating", {
        p_slug: slug, p_stars: stars, p_tags: tags, p_feedback: m.value.trim(), p_phone: p.value.trim() || null
      });
      if (data === false) { b.disabled = false; return alert("Kuch gadbad hui, dobara try karein."); }
      box.innerHTML = "";
      const t = el("div", "card center");
      t.appendChild(el("h2", "", "Dhanyavaad! 🙏"));
      t.appendChild(el("p", "muted", "Aapka feedback owner tak pahunch gaya hai. Hum sudhaar karenge."));
      box.appendChild(t);
    };
    card.appendChild(b);
    box.appendChild(card);
  }

  // 4-5 star: reviews turant ban jayein
  async function autoGenerate(box) {
    const myStars = stars;
    if (cache[myStars]) return showReviews(box, cache[myStars]);

    box.innerHTML = "";
    const loading = el("div", "card center");
    loading.appendChild(el("p", "muted", "Reviews ban rahe hain..."));
    box.appendChild(loading);

    if (!saved) {
      saved = true;
      sb.rpc("submit_rating", { p_slug: slug, p_stars: stars, p_tags: [], p_feedback: null, p_phone: null });
    }
    try {
      const r = await fetch(C.WORKER_URL.replace(/\/$/, "") + "/generate-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stars: myStars, tags: [], slug, device: device() })
      });
      if (r.status === 429) throw new Error("Bahut baar try kiya, thodi der baad dobara karein.");
      if (!r.ok) throw new Error("Reviews nahi ban paye, dobara try karein.");
      const d = await r.json();
      const list = (d.reviews || []).slice(0, 5);
      if (!list.length) throw new Error("Reviews nahi ban paye, dobara try karein.");
      cache[myStars] = list;
      if (stars === myStars) showReviews(box, list);
    } catch (e) {
      if (stars !== myStars) return;
      box.innerHTML = "";
      const c = el("div", "card center");
      c.appendChild(el("p", "", e.message || "Error"));
      const b = el("button", "btn", "Dobara try karein");
      b.onclick = () => autoGenerate(box);
      c.appendChild(b);
      box.appendChild(c);
    }
  }

  function showReviews(box, list) {
    box.innerHTML = "";
    const card = el("div", "card");
    card.appendChild(el("h2", "", "Ek review chunein"));
    card.appendChild(el("p", "muted", "Button dabate hi review copy hoga aur Google khulega. Wahan paste karke post karein."));
    list.forEach((t) => {
      const w = el("div", "review");
      w.appendChild(el("div", "", t));
      w.appendChild(postBtn(() => t, "Copy & Google par post karein"));
      card.appendChild(w);
    });
    box.appendChild(card);

    const own = el("div", "card");
    own.appendChild(el("label", "", "Ya apna khud ka review likhein"));
    const ta = el("textarea"); ta.placeholder = "Apna review yahan likhein...";
    own.appendChild(ta);
    own.appendChild(postBtn(() => ta.value.trim(), "Copy & Google par post karein"));
    box.appendChild(own);
  }

  init();
})();
