(() => {
  "use strict";
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const S = { user: null, groups: [], group: null, tab: "login", revealed: false, hidePairs: false, admin: null };

  async function api(path, method = "GET", body) {
    const res = await fetch("/api" + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }

  let toastTimer;
  function toast(msg, isError = false) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast" + (isError ? " error" : "");
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 3200);
  }

  const initials = (name) => esc((name || "?").trim().charAt(0).toUpperCase());
  const icon = {
    gift: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>',
  };

  /* ------------------------------------------------------------ loading */
  async function load() {
    try {
      const d = await api("/me");
      S.user = d.user;
      S.groups = d.groups || [];
    } catch (e) {
      S.user = null;
    }
    const m = location.hash.match(/^#\/g\/(\d+)/);
    S.group = null;
    S.admin = null;
    if (S.user && S.user.is_admin && location.hash === "#/admin") {
      try {
        S.admin = await api("/admin/overview");
      } catch (e) {
        toast(e.message, true);
      }
    }
    if (S.user && m) {
      try {
        S.group = await api("/groups/" + m[1]);
      } catch (e) {
        toast(e.message, true);
        history.replaceState(null, "", "#/");
      }
    }
    render();
  }
  window.addEventListener("hashchange", () => {
    S.revealed = false;
    load();
  });

  /* ------------------------------------------------------------- views */
  function renderNav() {
    $("#nav").innerHTML = `
      <div class="nav-inner">
        <a class="brand" href="#/"><span class="logo" aria-hidden="true">🎅</span><span>Secret Santa</span></a>
        ${S.user ? `<div class="nav-right">
            ${S.user.is_admin ? `<a class="nav-link" href="#/">My groups</a><a class="nav-link" href="#/admin">Admin panel</a>` : ""}
            <span class="nav-user">${esc(S.user.name)}</span>
            <button class="btn btn-ghost btn-sm" data-act="logout">Log out</button>
          </div>` : ""}
      </div>`;
  }

  function authView() {
    const login = S.tab === "login";
    return `
    <section class="auth">
      <div class="intro">
        <svg class="mascot" viewBox="0 0 330 200" role="img" aria-label="Santa with a tree and a gift">
          <ellipse cx="165" cy="188" rx="140" ry="13" fill="#fff3e0" opacity=".92"/>
          <rect x="72" y="166" width="12" height="20" fill="#9a5b2e" stroke="#3b0f18" stroke-width="4"/>
          <polygon points="40,172 78,72 116,172" fill="#1f9d6b" stroke="#3b0f18" stroke-width="4" stroke-linejoin="round"/>
          <polygon points="78,50 83,63 97,63 86,71 90,84 78,76 66,84 70,71 59,63 73,63" fill="#fbbf24" stroke="#3b0f18" stroke-width="3" stroke-linejoin="round"/>
          <circle cx="170" cy="142" r="44" fill="#e8384f" stroke="#3b0f18" stroke-width="4"/>
          <rect x="128" y="136" width="84" height="14" fill="#3b0f18"/>
          <rect x="160" y="133" width="20" height="20" rx="3" fill="#fbbf24" stroke="#3b0f18" stroke-width="3"/>
          <circle cx="170" cy="90" r="38" fill="#fff" stroke="#3b0f18" stroke-width="4"/>
          <path d="M134 84 Q170 14 206 84 Z" fill="#e8384f" stroke="#3b0f18" stroke-width="4" stroke-linejoin="round"/>
          <rect x="130" y="76" width="80" height="16" rx="8" fill="#fff" stroke="#3b0f18" stroke-width="4"/>
          <circle cx="206" cy="42" r="9" fill="#fff" stroke="#3b0f18" stroke-width="3"/>
          <circle cx="156" cy="102" r="3.5" fill="#3b0f18"/><circle cx="184" cy="102" r="3.5" fill="#3b0f18"/>
          <circle cx="148" cy="112" r="5" fill="#ffb3c1"/><circle cx="192" cy="112" r="5" fill="#ffb3c1"/>
          <circle cx="170" cy="108" r="4" fill="#ffb3c1"/>
          <path d="M162 118 Q170 124 178 118" fill="none" stroke="#3b0f18" stroke-width="3" stroke-linecap="round"/>
          <rect x="236" y="120" width="62" height="58" rx="6" fill="#fbbf24" stroke="#3b0f18" stroke-width="4"/>
          <rect x="230" y="106" width="74" height="18" rx="5" fill="#fbbf24" stroke="#3b0f18" stroke-width="4"/>
          <rect x="260" y="106" width="14" height="72" fill="#e8384f" stroke="#3b0f18" stroke-width="3"/>
          <ellipse cx="255" cy="98" rx="11" ry="8" fill="#e8384f" stroke="#3b0f18" stroke-width="3"/>
          <ellipse cx="279" cy="98" rx="11" ry="8" fill="#e8384f" stroke="#3b0f18" stroke-width="3"/>
          <circle cx="248" cy="148" r="3.5" fill="#3b0f18"/><circle cx="286" cy="148" r="3.5" fill="#3b0f18"/>
        </svg>
        <span class="tag">✨ North Pole Express · Group Edition</span>
        <h1>Cozy gifts, big surprises &amp; festive cheer!</h1>
        <p class="lead">Create a group, share the invite code, and unwrap who you’re gifting once the draw is done. Perfect for friends, classes and teams.</p>
        <div class="chips"><span>🎁 Unwrap your match</span><span>📝 Cozy gift hints</span><span>👥 Create or join groups</span><span>🎲 Instant draw</span></div>
      </div>
      <div class="panel auth-panel">
        <div class="tabs" role="tablist">
          <button role="tab" class="tab ${login ? "on" : ""}" data-act="tab" data-tab="login" aria-selected="${login}">Log in</button>
          <button role="tab" class="tab ${login ? "" : "on"}" data-act="tab" data-tab="register" aria-selected="${!login}">Create account</button>
        </div>
        ${login ? `
        <form data-form="login" class="form">
          <label>Username or phone number<input name="username" autocomplete="username" required></label>
          <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
          <button class="btn btn-primary btn-block" type="submit">Log in</button>
        </form>` : `
        <form data-form="register" class="form">
          <label>Your name<input name="display_name" autocomplete="name" maxlength="40" required></label>
          <label>Username<input name="username" autocomplete="username" minlength="3" maxlength="20" required>
            <span class="help">Letters, numbers and underscores</span></label>
          <label><span>Phone number <span class="opt">(optional)</span></span><input name="phone" type="tel" autocomplete="tel" maxlength="20" placeholder="e.g. 98765 43210">
            <span class="help">Lets you log in with your number. Only you and the admin can see it.</span></label>
          <label>Password<input name="password" type="password" autocomplete="new-password" minlength="6" required>
            <span class="help">At least 6 characters</span></label>
          <button class="btn btn-primary btn-block" type="submit">Create account</button>
        </form>`}
      </div>
    </section>`;
  }

  function groupsView() {
    const cards = S.groups.map((g) => `
      <a class="gcard" href="#/g/${g.id}">
        <div class="gcard-top"><h3>${esc(g.name)}</h3>
          <span class="badge ${g.is_drawn ? "ok" : ""}">${g.is_drawn ? "Names drawn" : "Open"}</span></div>
        <p class="muted">${g.members} member${g.members === 1 ? "" : "s"}${g.is_owner ? " · You’re the organizer" : ""}</p>
      </a>`).join("");
    return `
    <div class="page-head"><div><h1>Your groups</h1>
      <p class="muted">Hi ${esc(S.user.name)}, create a group or join one with an invite code.</p></div></div>
    <div class="two">
      <section class="panel"><h2>Create a group</h2>
        <form data-form="create" class="form">
          <label>Group name<input name="name" maxlength="50" placeholder="e.g. Class of 2027" required></label>
          <label><span>Gift budget <span class="opt">(optional)</span></span><input name="budget" maxlength="40" placeholder="e.g. ₹300 – ₹500"></label>
          <button class="btn btn-primary" type="submit">Create group</button>
        </form></section>
      <section class="panel"><h2>Join with a code</h2>
        <form data-form="join" class="form">
          <label>Invite code<input name="code" class="code-input" maxlength="8" placeholder="ABC123" autocomplete="off" required></label>
          <button class="btn btn-secondary" type="submit">Join group</button>
        </form></section>
    </div>
    <h2 class="section-title">My groups</h2>
    ${cards ? `<div class="gcards">${cards}</div>` : `<div class="empty">You’re not in any groups yet. Create one above or join with a code.</div>`}
    <h2 class="section-title">My account</h2>
    <section class="panel"><form data-form="account" class="form">
      <label><span>Phone number <span class="opt">(optional)</span></span><input name="phone" type="tel" autocomplete="tel" maxlength="20" value="${esc(S.user.phone)}" placeholder="e.g. 98765 43210">
        <span class="help">You can log in with this number. Only you and the admin can see it. Leave it empty to remove it.</span></label>
      <button class="btn btn-secondary" type="submit">Save phone number</button></form></section>`;
  }

  function matchPanel(g) {
    let inner;
    if (!g.is_drawn) {
      inner = `<p class="state-title">The draw hasn’t happened yet</p>
        <p class="muted">${g.members.length} member${g.members.length === 1 ? "" : "s"} so far.
        ${g.is_owner ? `Start the draw when everyone has joined (minimum ${g.min_members}).` : "The organizer will start the draw once everyone has joined."}</p>`;
    } else if (!g.match) {
      inner = g.is_owner && !g.include_owner
        ? `<p class="state-title">You’re moderating</p><p class="muted">You’re not part of this draw, so you don’t have a match.</p>`
        : `<p class="state-title">No match for you</p><p class="muted">You joined after the draw. Ask the organizer to redraw.</p>`;
    } else if (!S.revealed) {
      inner = `<p class="state-title">Your match is ready</p>
        <p class="muted">Make sure nobody is looking over your shoulder.</p>
        <button class="btn btn-primary" data-act="reveal">Reveal my match</button>`;
    } else {
      inner = `<p class="eyebrow">You’re Secret Santa for</p>
        <p class="match-name">${esc(g.match.name)}</p>
        <p class="muted">@${esc(g.match.username)}</p>
        <div class="hint-box"><strong>Gift hint</strong><br>${g.match.wishlist ? esc(g.match.wishlist) : "No hint yet. Surprise them!"}</div>
        <button class="btn btn-ghost btn-sm" data-act="hide">Hide</button>`;
    }
    return `<section class="panel match"><h2>Your match</h2>${inner}</section>`;
  }

  function ownerTools(g) {
    return `
    <section class="panel"><div class="page-head tight"><div><span class="badge ok">Organizer</span><h2>Manage your group</h2>
        <p class="muted small">You can see who has joined and run the draw. Matches stay secret.</p></div></div>
      <div class="two inner">
        <div class="sub"><h3>Draw controls</h3>
          <div class="tools"><button class="btn btn-primary" data-act="draw">${g.is_drawn ? "Redraw names" : "Draw names"}</button>
            ${g.is_drawn ? `<button class="btn btn-secondary" data-act="reset">Reset draw</button>` : ""}</div>
          <label class="check"><input type="checkbox" data-act="include" ${g.include_owner ? "checked" : ""}> Include me (the organizer) in the draw</label>
          <p class="help">${g.drawn_at ? `Last drawn on ${esc(g.drawn_at)}. ` : ""}Minimum ${g.min_members} people taking part.</p></div>
        <div class="sub"><h3>Group details &amp; budget</h3>
          <form data-form="settings" class="form">
            <label>Group name<input name="name" maxlength="50" value="${esc(g.name)}" required></label>
            <label>Gift budget<input name="budget" maxlength="40" value="${esc(g.budget)}" placeholder="e.g. ₹300 – ₹500"></label>
            <label>Event note<textarea name="note" rows="2" maxlength="200" placeholder="e.g. Exchange on 24 Dec, 4 PM in the cafeteria">${esc(g.note)}</textarea></label>
            <button class="btn btn-secondary" type="submit">Update details</button></form></div>
      </div>
      <hr><button class="btn btn-danger btn-sm" data-act="delete">Delete group</button>
    </section>`;
  }

  function adminView() {
    const A = S.admin;
    if (!A) return `<div class="empty">Couldn’t load the admin panel.</div>`;
    const st = A.stats, blur = S.hidePairs ? "blur" : "";
    const stat = (n, l) => `<div class="stat"><strong>${esc(n)}</strong><span>${l}</span></div>`;
    const groups = A.groups.map((gr) => {
      const rows = gr.pairings.map((p) => `
        <tr><td><strong>${esc(p.giver.name)}</strong><div class="muted small">@${esc(p.giver.username)}</div></td><td class="arrow">→</td>
          <td class="${blur}"><strong>${esc(p.receiver.name)}</strong><div class="muted small">@${esc(p.receiver.username)}</div></td>
          <td class="${blur}">${p.receiver.wishlist ? esc(p.receiver.wishlist) : '<span class="muted">No hint yet</span>'}</td></tr>`).join("");
      return `<section class="panel">
        <div class="page-head tight"><div><h2>${esc(gr.name)}</h2>
          <p class="muted small">Code ${esc(gr.code)} · Organizer ${esc(gr.owner)} · ${gr.members} member${gr.members === 1 ? "" : "s"}${gr.budget ? ` · ${esc(gr.budget)}` : ""}${gr.drawn_at ? ` · Drawn ${esc(gr.drawn_at)}` : ""}</p></div>
          <div class="tools"><span class="badge ${gr.is_drawn ? "ok" : ""}">${gr.is_drawn ? "Names drawn" : "Not drawn"}</span>
            <button class="btn btn-primary btn-sm" data-act="aDraw" data-gid="${gr.id}">${gr.is_drawn ? "Redraw" : "Draw"}</button>
            ${gr.is_drawn ? `<button class="btn btn-secondary btn-sm" data-act="aReset" data-gid="${gr.id}">Reset</button>` : ""}
            <button class="btn btn-danger btn-sm" data-act="aDelGroup" data-gid="${gr.id}" data-name="${esc(gr.name)}">Delete</button></div></div>
        ${rows ? `<div class="table-wrap"><table><thead><tr><th>Secret Santa (giver)</th><th></th><th>Gifts to (receiver)</th><th>Receiver’s gift hint</th></tr></thead><tbody>${rows}</tbody></table></div>`
               : `<div class="empty">No draw yet for this group.</div>`}</section>`;
    }).join("");
    const users = A.users.map((u) => `
      <tr><td><strong>${esc(u.name)}</strong>${u.is_admin ? ' <span class="badge ok">Admin</span>' : ""}<div class="muted small">@${esc(u.username)}</div></td>
        <td class="nowrap">${u.phone ? esc(u.phone) : '<span class="muted">—</span>'}</td>
        <td><span class="badge ${u.logged_in ? "ok" : ""}">${u.logged_in ? "Logged in" : "Not yet"}</span></td>
        <td>${u.logins}</td><td class="nowrap">${esc(u.last_login || "—")}</td><td class="nowrap">${esc(u.joined)}</td><td>${u.groups}</td>
        <td class="right">${u.is_admin ? '<span class="muted small">Admin</span>' : `<button class="btn btn-ghost btn-sm" data-act="aRemove" data-uid="${u.id}" data-name="${esc(u.name)}">Remove</button>`}</td></tr>`).join("");
    return `
    <div class="page-head"><div><h1>Admin control center</h1><p class="muted">Everything across all groups: pairings, members and login activity.</p>
      <p><a class="btn btn-secondary btn-sm" href="#/">Create or join a group</a></p></div>
      <div class="stats">${stat(st.users, "Total joined")}${stat(st.logged_in, "Logged in")}${stat(st.groups, "Groups")}${stat(st.drawn, "Groups drawn")}</div></div>
    <div class="page-head tight"><h2 class="section-title">Who got whose name</h2>
      <button class="btn btn-secondary btn-sm" data-act="togglePairs">${S.hidePairs ? "Show names" : "Hide names"}</button></div>
    ${groups || `<div class="empty">No groups yet.</div>`}
    <h2 class="section-title">Who all logged in &amp; registered</h2>
    <section class="panel"><div class="table-wrap"><table><thead><tr><th>User</th><th>Phone</th><th>Status</th><th>Logins</th><th>Last login</th><th>Joined</th><th>Groups</th><th></th></tr></thead><tbody>${users}</tbody></table></div></section>`;
  }

  /* ----------------------------------------------------- gift shopping links */
  const q = (t) => encodeURIComponent(t);
  const SHOPS = [
    { group: "quick", name: "Blinkit", sub: "Delivery in minutes", bg: "#f8cb46", fg: "#3b0f18", url: (t) => `https://blinkit.com/s/?q=${q(t)}` },
    { group: "quick", name: "Zepto", sub: "Delivery in minutes", bg: "#5b2d90", fg: "#fff", url: (t) => `https://www.zepto.com/search?query=${q(t)}` },
    { group: "quick", name: "Swiggy Instamart", sub: "Delivery in minutes", bg: "#fc8019", fg: "#fff", url: (t) => `https://www.swiggy.com/instamart/search?custom_back=true&query=${q(t)}` },
    { group: "gift", name: "Amazon", sub: "Gifts of every kind", bg: "#ff9900", fg: "#3b0f18", url: (t) => `https://www.amazon.in/s?k=${q(t)}` },
    { group: "gift", name: "Flipkart", sub: "Gadgets, books & more", bg: "#2874f0", fg: "#fff", url: (t) => `https://www.flipkart.com/search?q=${q(t)}` },
    { group: "gift", name: "Myntra", sub: "Fashion & accessories", bg: "#ff3f6c", fg: "#fff", url: (t) => `https://www.myntra.com/${t.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}` },
    { group: "gift", name: "IGP", sub: "Gifts & hampers", bg: "#e4002b", fg: "#fff", url: (t) => `https://www.igp.com/search?q=${q(t)}` },
    { group: "gift", name: "FNP", sub: "Flowers, cakes & gifts", bg: "#6f2da8", fg: "#fff", url: (t) => `https://www.fnp.com/search?q=${q(t)}` },
  ];
  const shopQuery = (g) => ((S.revealed && g.match && g.match.wishlist ? g.match.wishlist : "") || "gift").slice(0, 60);
  const shopTile = (sh, i, term) => `
    <a class="shop" data-shop="${i}" href="${esc(sh.url(term))}" target="_blank" rel="noopener noreferrer">
      <span class="shop-dot" style="background:${sh.bg};color:${sh.fg}">${esc(sh.name.charAt(0))}</span>
      <span><strong>${esc(sh.name)}</strong><small>${esc(sh.sub)}</small></span></a>`;
  function shopPanel(g) {
    const term = shopQuery(g);
    const tiles = (grp) => SHOPS.map((sh, i) => (sh.group === grp ? shopTile(sh, i, term) : "")).join("");
    const prefilled = S.revealed && g.match && g.match.wishlist;
    return `
    <section class="panel"><h2>Shop for the gift 🛍️</h2>
      <p class="muted small">${prefilled ? "Pre-filled with your match’s gift hint. Change it to search for something else." : "Search any store for gift ideas. Reveal your match to pre-fill their gift hint."}</p>
      <label class="shop-search"><span class="sr">What are you looking for?</span><input id="shopq" value="${esc(prefilled ? term : "")}" placeholder="e.g. dark chocolate, notebook, candle" maxlength="60" autocomplete="off"></label>
      <h3 class="shop-title">⚡ Quick delivery</h3><div class="shops">${tiles("quick")}</div>
      <h3 class="shop-title">🎁 Shopping &amp; gifting</h3><div class="shops">${tiles("gift")}</div>
      <p class="help">Links open each store’s website, or its app if you have it installed on your phone. Availability depends on your location.</p>
    </section>`;
  }

  function groupView(g) {
    const rows = g.members.map((m) => `
      <tr><td><span class="avatar">${initials(m.name)}</span> <strong>${esc(m.name)}</strong>${m.is_me ? ' <span class="badge">You</span>' : ""}${m.is_owner ? ' <span class="badge ok">Organizer</span>' : ""}
          <div class="muted small">@${esc(m.username)}</div></td>
        <td>${m.wishlist ? esc(m.wishlist) : '<span class="muted">No hint yet</span>'}</td>
${g.is_owner ? `<td class="right">${m.is_owner ? "" : `<button class="btn btn-ghost btn-sm" data-act="remove" data-uid="${m.id}" data-name="${esc(m.name)}">Remove</button>`}</td>` : ""}</tr>`).join("");
    return `
    <a class="back" href="#/">← All groups</a>
    <div class="page-head">
      <div><h1>${esc(g.name)}</h1>
        <p class="muted">${g.budget ? `Budget ${esc(g.budget)} · ` : ""}${g.is_drawn ? `Names drawn ${esc(g.drawn_at)}` : "Waiting for the draw"}</p>
        ${g.note ? `<p class="note">${esc(g.note)}</p>` : ""}</div>
      <div class="invite"><span class="muted small">Invite code</span>
        <div class="invite-row"><code>${esc(g.code)}</code><button class="btn btn-secondary btn-sm" data-act="copy" data-code="${esc(g.code)}">Copy</button></div></div>
    </div>
    <div class="two">
      ${matchPanel(g)}
      <section class="panel"><h2>My gift hint</h2>
        <form data-form="wishlist" class="form">
          <label>What would you like to receive?<textarea name="wishlist" rows="4" maxlength="300" placeholder="e.g. Dark chocolate, notebooks, board games">${esc(g.my_wishlist)}</textarea></label>
          <button class="btn btn-secondary" type="submit">Save hint</button>
        </form></section>
    </div>
    ${shopPanel(g)}
    <section class="panel"><h2>Members (${g.members.length})</h2>
      <div class="table-wrap"><table><thead><tr><th>Member</th><th>Gift hint</th>${g.is_owner ? "<th></th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>
      ${g.is_owner ? "" : `<hr><button class="btn btn-ghost btn-sm" data-act="leave">Leave group</button>`}
    </section>
    ${g.is_owner ? ownerTools(g) : ""}`;
  }

  function render() {
    renderNav();
    $("#app").innerHTML = !S.user ? authView() : location.hash === "#/admin" && S.user.is_admin ? adminView() : S.group ? groupView(S.group) : groupsView();
    document.title = location.hash === "#/admin" ? "Admin · Secret Santa" : S.group ? `${S.group.name} · Secret Santa` : "Secret Santa";
  }

  /* ------------------------------------------------------------ events */
  const gid = () => S.group.id;
  const refresh = async () => {
    await load();
  };

  const forms = {
    async login(v) { await api("/login", "POST", v); await refresh(); if (S.user && S.user.is_admin) location.hash = "#/admin"; },
    async register(v) { await api("/register", "POST", v); await refresh(); },
    async create(v) { const r = await api("/groups", "POST", v); location.hash = "#/g/" + r.id; },
    async join(v) { const r = await api("/groups/join", "POST", v); location.hash = "#/g/" + r.id; },
    async wishlist(v) { await api(`/groups/${gid()}/wishlist`, "POST", v); toast("Hint saved."); await refresh(); },
    async account(v) { await api("/account", "POST", v); toast(v.phone ? "Phone number saved." : "Phone number removed."); await refresh(); },
    async settings(v) { await api(`/groups/${gid()}/settings`, "POST", v); toast("Settings saved."); await refresh(); },
  };

  const acts = {
    tab(b) { S.tab = b.dataset.tab; render(); },
    async logout() { await api("/logout", "POST"); S.user = null; location.hash = "#/"; await refresh(); },
    async aDraw(b) { await api(`/admin/groups/${b.dataset.gid}/draw`, "POST"); toast("Names drawn."); await refresh(); },
    async aReset(b) {
      if (!confirm("Reset this group’s draw?")) return;
      await api(`/admin/groups/${b.dataset.gid}/reset`, "POST"); await refresh();
    },
    async aDelGroup(b) {
      if (!confirm(`Delete “${b.dataset.name}” for everyone? This can't be undone.`)) return;
      await api(`/admin/groups/${b.dataset.gid}`, "DELETE"); await refresh();
    },
    async aRemove(b) {
      if (!confirm(`Remove ${b.dataset.name}? Their groups are deleted and other draws reset.`)) return;
      await api(`/admin/users/${b.dataset.uid}`, "DELETE"); toast("User removed."); await refresh();
    },
    togglePairs() { S.hidePairs = !S.hidePairs; render(); },
    async include(b) {
      await api(`/groups/${gid()}/include-owner`, "POST", { include: b.checked });
      toast(b.checked ? "You’ll be included in the next draw." : "You’ll be left out of the next draw."); await refresh();
    },
    reveal() { S.revealed = true; render(); },
    hide() { S.revealed = false; render(); },
    async copy(b) {
      try { await navigator.clipboard.writeText(b.dataset.code); toast("Invite code copied."); }
      catch (e) { toast("Code: " + b.dataset.code); }
    },
    async draw() {
      if (S.group.is_drawn && !confirm("Redraw names? Everyone will get a new match.")) return;
      await api(`/groups/${gid()}/draw`, "POST"); S.revealed = false; toast("Names drawn."); await refresh();
    },
    async reset() {
      if (!confirm("Reset the draw? Existing matches will be cleared.")) return;
      await api(`/groups/${gid()}/reset`, "POST"); S.revealed = false; await refresh();
    },
    async remove(b) {
      if (!confirm(`Remove ${b.dataset.name} from the group? This resets the draw.`)) return;
      await api(`/groups/${gid()}/members/${b.dataset.uid}`, "DELETE"); await refresh();
    },
    async leave() {
      if (!confirm("Leave this group?")) return;
      await api(`/groups/${gid()}/leave`, "POST"); location.hash = "#/";
    },
    async delete() {
      if (!confirm("Delete this group for everyone? This can't be undone.")) return;
      await api(`/groups/${gid()}`, "DELETE"); location.hash = "#/"; await refresh();
    },
  };

  document.addEventListener("input", (e) => {
    if (e.target.id !== "shopq") return;
    const term = e.target.value.trim() || "gift";
    document.querySelectorAll("[data-shop]").forEach((a) => { a.href = SHOPS[a.dataset.shop].url(term); });
  });

  document.addEventListener("submit", async (e) => {
    const f = e.target.closest("form[data-form]");
    if (!f) return;
    e.preventDefault();
    try { await forms[f.dataset.form](Object.fromEntries(new FormData(f))); }
    catch (err) { toast(err.message, true); }
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    try { await acts[b.dataset.act](b); } catch (err) { toast(err.message, true); }
  });

  // festive decoration: string lights and gentle snow
  (function decorate() {
    const lights = document.createElement("div");
    lights.className = "lights";
    lights.setAttribute("aria-hidden", "true");
    const colors = ["#ff4d6d", "#fbbf24", "#2ec4a0", "#ffd7a8"];
    const n = Math.ceil(Math.max(window.innerWidth, 1400) / 100) + 1;
    for (let i = 0; i < n; i += 1) {
      const b = document.createElement("i");
      b.style.cssText = `left:${50 + i * 100}px;top:${i % 2 ? 4 : 29}px;background:${colors[i % 4]};color:${colors[i % 4]};animation-delay:${-i * 0.43}s`;
      lights.appendChild(b);
    }
    document.body.prepend(lights);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 18; i += 1) {
      const f = document.createElement("span");
      f.className = "snow";
      f.textContent = "❄";
      f.style.cssText = `left:${Math.random() * 100}%;font-size:${10 + Math.random() * 14}px;animation-duration:${10 + Math.random() * 12}s;animation-delay:${-Math.random() * 20}s`;
      document.body.appendChild(f);
    }
  })();

  load();
})();
