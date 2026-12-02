(function () {
  const C = window.CONFIG;
  const sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  const app = document.getElementById("app");
  const slug = new URLSearchParams(location.search).get("id");
  const GOOD = ["Food", "Service", "Cleanliness", "Ambience", "Value for money", "Staff behaviour", "Speed"];
  const BAD = ["Food quality", "Slow service", "Cleanliness", "Rude staff", "Too costly", "Wrong order", "Ambience"];
  let R = null, stars = 0, tags = [], saved = false;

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
  async function copy(t, btn) {
    try { await navigator.clipboard.writeText(t); }
    catch (e) {
      const a = document.createElement("textarea");
      a.value = t; document.body.appendChild(a); a.select();
      document.execCommand("copy"); a.remove();
    }
    const o = btn.textContent;
    btn.textContent = "Copied ✓";
    setTimeout(() => (btn.textContent = o), 1500);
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
        showTags(box);
      };
      st.appendChild(b);
    }
    head.appendChild(st);
    app.appendChild(head);
    app.appendChild(box);
  }

  function showTags(box) {
    box.innerHTML = "";
    const good = stars >= 4;
    const card = el("div", "card");
    card.appendChild(el("h2", "", good ? "Aapko kya pasand aaya?" : "Kya problem hui?"));
    const chips = el("div", "chips");
    (good ? GOOD : BAD).forEach((t) => {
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
    box.appendChild(card);

    if (good) {
      const b = el("button", "btn", "Review options banao");
      b.onclick = () => generate(box, b);
      card.appendChild(b);
    } else {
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
    }
  }

  async function generate(box, btn) {
    btn.disabled = true;
    btn.textContent = "Reviews ban rahe hain...";
    if (!saved) {
      saved = true;
      sb.rpc("submit_rating", { p_slug: slug, p_stars: stars, p_tags: tags, p_feedback: null, p_phone: null });
    }
    try {
      const r = await fetch(C.WORKER_URL.replace(/\/$/, "") + "/generate-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stars, tags, slug, device: device() })
      });
      if (r.status === 429) throw new Error("Bahut baar try kiya, thodi der baad dobara karein.");
      if (!r.ok) throw new Error("Reviews nahi ban paye: " + (await r.text()).slice(0, 250));
      const d = await r.json();
      showReviews(box, d.reviews || []);
    } catch (e) {
      btn.disabled = false;
      btn.textContent = "Review options banao";
      alert(e.message || "Error");
    }
  }

  function showReviews(box, list) {
    box.innerHTML = "";
    const card = el("div", "card");
    card.appendChild(el("h2", "", "Koi ek review chunein"));
    card.appendChild(el("p", "muted", "Review copy karein, phir Google par paste karke post karein."));
    list.forEach((t) => {
      const w = el("div", "review");
      w.appendChild(el("div", "", t));
      const b = el("button", "", "Copy");
      b.onclick = () => copy(t, b);
      w.appendChild(b);
      card.appendChild(w);
    });
    box.appendChild(card);

    const own = el("div", "card");
    own.appendChild(el("label", "", "Ya apna khud ka review likhein"));
    const ta = el("textarea"); ta.placeholder = "Apna review yahan likhein...";
    own.appendChild(ta);
    const cb = el("button", "btn alt", "Copy");
    cb.onclick = () => ta.value.trim() && copy(ta.value.trim(), cb);
    own.appendChild(cb);
    box.appendChild(own);

    const g = el("div", "card center");
    if (/^https?:\/\//.test(R.google_link)) {
      const a = el("a", "btn green", "Open Google to post review");
      a.href = R.google_link; a.target = "_blank"; a.rel = "noopener";
      g.appendChild(a);
    }
    g.appendChild(el("p", "muted", "Pehle review copy karein, Google khulne par paste karke post karein."));
    box.appendChild(g);
  }

  init();
})();
