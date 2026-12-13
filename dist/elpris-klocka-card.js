/*
 * Elprisklocka - 24-timmarsklocka med elpriset som en ljusring.
 * Inspirerad av EcoWatch Julia.
 *
 * Konfiguration (alla valfria):
 *   type: custom:elpris-klocka-card
 *   area: SE3            # SE1-SE4
 *   moms: false          # true = visa spotpris inkl. 25 % moms
 *   titel: Elpriset
 *   stor: false          # true = stor klocka för en egen helsida (panelvy)
 *
 * Data: https://www.elprisetjustnu.se (spotpris, 15-minutersintervall)
 */

const EK_VERSION = "1.5.0";

// Utseende "Glaspärlor": smaragd, saffran och korall (ljus ton + mörk ton för pärlornas djup)
const EK_FARG = {
  billig: "#2fd38a",
  mellan: "#ffc23d",
  dyr: "#ff5a5f",
  saknas: "#8d96a8",
};
const EK_MORK = { billig: "#0b7a4b", mellan: "#b37a00", dyr: "#a3161c", saknas: "#2a303c" };
const EK_TEXT = "#f4f6fa", EK_TEXT2 = "#8d96a8";

// Typsnittet Sora (OFL) ligger i mappen fonts/ bredvid denna fil. @font-face måste ligga i dokumentet, inte i shadow DOM.
(function laddaTypsnitt() {
  if (document.getElementById("ek-sora")) return;
  const bas = new URL("./fonts/", import.meta.url).href;
  const st = document.createElement("style");
  st.id = "ek-sora";
  st.textContent = [300, 400, 600].map((w) =>
    `@font-face{font-family:"EK Sora";font-weight:${w};font-display:swap;src:url(${bas}sora-${w}.woff2) format("woff2")}`).join("");
  document.head.appendChild(st);
})();

class ElprisKlockaCard extends HTMLElement {
  setConfig(config) {
    this._config = {
      area: "SE3",
      moms: false,
      titel: "Elpriset",
      ...config,
    };
    this._data = {};          // "YYYY-MM-DD" -> [{start: Date, end: Date, pris: Number (SEK/kWh)}]
    this._visaImorgon = false;
    this._senastHamtat = 0;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.toggleAttribute("stor", !!this._config.stor);
    this._ritaSkal();
    if (this.isConnected) this._hamta();
  }

  set hass(hass) {
    this._hass = hass;
  }

  getCardSize() {
    return 8;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  connectedCallback() {
    if (this._config) this._hamta();
    clearInterval(this._timer);
    this._timer = setInterval(() => this._config && this._tick(), 5000);
    clearInterval(this._sekTimer);
    this._sekTimer = setInterval(() => this._uppdateraKlocka(), 1000);
  }

  // Byter bara digitalklockans text och färg (varje sekund), resten ritas om i _tick
  _klockFarg(nu) {
    const idagRader = (this._data || {})[this._datumNyckel(nu)] || [];
    const nuRad = idagRader.find((r) => nu >= r.start && nu < r.end);
    const g = this._gNu || this._grader(idagRader.map((r) => r.pris));
    return nuRad ? this._farg(nuRad.pris, g) : EK_TEXT;
  }

  _uppdateraKlocka() {
    const hm = this.shadowRoot && this.shadowRoot.querySelector("#ek-hm");
    const ss = this.shadowRoot && this.shadowRoot.querySelector("#ek-ss");
    if (!hm || !ss) return;
    const nu = new Date();
    hm.textContent = nu.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
    ss.textContent = ":" + String(nu.getSeconds()).padStart(2, "0");
    ss.setAttribute("fill", this._klockFarg(nu));
    const sek = this.shadowRoot.querySelector("#ek-sek");
    if (sek) sek.setAttribute("transform", `rotate(${nu.getSeconds() * 6} 200 200)`);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearInterval(this._sekTimer);
  }

  /* ---------- Data ---------- */

  _datumNyckel(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dag = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dag}`;
  }

  async _hamtaDag(datum) {
    const nyckel = this._datumNyckel(datum);
    const [y, m, d] = nyckel.split("-");
    const url = `https://www.elprisetjustnu.se/api/v1/prices/${y}/${m}-${d}_${this._config.area}.json`;
    try {
      const svar = await fetch(url, { cache: "no-cache" });
      if (!svar.ok) return null;          // 404 = morgondagens priser är inte klara än
      const rader = await svar.json();
      const faktor = this._config.moms ? 1.25 : 1;
      return rader.map((r) => ({
        start: new Date(r.time_start),
        end: new Date(r.time_end),
        pris: r.SEK_per_kWh * faktor,
      }));
    } catch (e) {
      return null;
    }
  }

  async _hamta() {
    const idag = new Date();
    const imorgon = new Date(idag.getFullYear(), idag.getMonth(), idag.getDate() + 1);
    const [a, b] = await Promise.all([this._hamtaDag(idag), this._hamtaDag(imorgon)]);
    this._data = {};
    if (a) this._data[this._datumNyckel(idag)] = a;
    if (b) this._data[this._datumNyckel(imorgon)] = b;
    this._senastHamtat = Date.now();
    this._hamtadDag = this._datumNyckel(idag);
    this._rita();
  }

  _tick() {
    const nu = new Date();
    const nyDag = this._datumNyckel(nu) !== this._hamtadDag;
    const imorgonSaknas = !this._data[this._datumNyckel(new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + 1))];
    const gammal = Date.now() - this._senastHamtat > 15 * 60 * 1000;
    // Nytt dygn, eller morgondagen saknas efter 13:00, eller allmänt var 15:e minut
    if (nyDag || gammal || (imorgonSaknas && nu.getHours() >= 13 && Date.now() - this._senastHamtat > 5 * 60 * 1000)) {
      if (nyDag) this._visaImorgon = false;
      this._hamta();
    } else {
      this._rita();
    }
  }

  /* ---------- Färger ---------- */

  _grader(priser) {
    const s = [...priser].sort((x, y) => x - y);
    const kvantil = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
    return { t1: kvantil(1 / 3), t2: kvantil(2 / 3), min: s[0], max: s[s.length - 1] };
  }

  _klass(pris, g) {
    if (pris == null) return "saknas";
    if (g.max - g.min < 0.05) return "billig";            // nästan samma pris hela dygnet
    if (pris <= g.t1) return "billig";
    if (pris <= g.t2) return "mellan";
    return "dyr";
  }

  _farg(pris, g) {
    return EK_FARG[this._klass(pris, g)];
  }

  /* ---------- Ritning ---------- */

  _ritaSkal() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card { display: block; padding: 16px 16px 12px; overflow: hidden; color: ${EK_TEXT};
          background: radial-gradient(circle at 50% 30%, #2b3140, #141820 70%); border: none;
          font-family: "EK Sora", system-ui, -apple-system, sans-serif; }
        .huvud { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
        .titel { font-size: 1.1rem; font-weight: 600; color: ${EK_TEXT}; letter-spacing: .01em; }
        .flik { display: inline-flex; gap: 3px; padding: 3px; border-radius: 999px; background: #1b1f29;
          border: 1px solid rgba(255,255,255,.12); box-shadow: inset 0 2px 6px rgba(0,0,0,.55); }
        .flik button { all: unset; cursor: pointer; font-size: .8rem; padding: 4px 12px; border-radius: 999px; color: ${EK_TEXT2}; }
        .flik button.aktiv { color: ${EK_TEXT};
          background: linear-gradient(180deg, rgba(255,255,255,.18), rgba(255,255,255,.05) 55%, rgba(0,0,0,.12)), #2a303c;
          box-shadow: 0 3px 8px rgba(0,0,0,.45), inset 0 0 0 1px rgba(255,255,255,.16); }
        .flik button:focus-visible { outline: 2px solid ${EK_FARG.mellan}; outline-offset: 1px; }
        .flik button[disabled] { opacity: .4; cursor: default; }
        svg { width: 100%; max-width: 420px; display: block; margin: 0 auto; overflow: visible; }
        .fot { font-size: .82rem; color: ${EK_TEXT2}; margin-top: 10px; }
        .fot b { color: ${EK_TEXT}; font-weight: 600; }
        .nyckel { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px 14px; margin-bottom: 10px; }
        .lrad { display: grid; grid-template-columns: auto auto 1fr; grid-template-rows: auto auto; column-gap: 7px; align-items: center; }
        .lrad .prick { grid-row: 1 / span 2; width: 13px; height: 13px; margin: 0; }
        .lrad .spann { color: ${EK_TEXT}; font-variant-numeric: tabular-nums; }
        .lrad .forkl { grid-column: 2 / span 2; font-size: .75rem; }
        .extremer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px;
          border-top: 1px solid rgba(255,255,255,.1); padding-top: 8px; }
        .prick { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; vertical-align: middle;
          box-shadow: 0 2px 3px rgba(0,0,0,.6); }
        :host([stor]) ha-card { padding: 20px 24px 16px; }
        :host([stor]) svg { max-width: min(100%, 74vh); }
        :host([stor]) .titel { font-size: 1.4rem; }
        :host([stor]) .fot { font-size: 1rem; max-width: 900px; margin: 14px auto 0; }
        :host([stor]) .lrad .forkl { font-size: .85rem; }
        :host([stor]) .nyckel { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
        .fel { text-align: center; color: ${EK_TEXT2}; padding: 40px 0; }
        .omfang { font-size: .75rem; color: ${EK_TEXT2}; margin-bottom: 6px; }
      </style>
      <ha-card>
        <div class="huvud">
          <span class="titel"></span>
          <span class="flik">
            <button data-dag="idag">Idag</button>
            <button data-dag="imorgon">Imorgon</button>
          </span>
        </div>
        <div class="kropp"></div>
        <div class="fot"></div>
      </ha-card>`;
    this.shadowRoot.querySelectorAll(".flik button").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.hasAttribute("disabled")) return;
        this._visaImorgon = b.dataset.dag === "imorgon";
        this._rita();
      })
    );
  }

  _rita() {
    if (!this.shadowRoot || !this._config) return;
    const root = this.shadowRoot;
    root.querySelector(".titel").textContent = this._config.titel;

    const nu = new Date();
    const idagNyckel = this._datumNyckel(nu);
    const imorgonNyckel = this._datumNyckel(new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + 1));
    const harImorgon = !!this._data[imorgonNyckel];
    if (!harImorgon) this._visaImorgon = false;

    const [knappIdag, knappImorgon] = root.querySelectorAll(".flik button");
    knappIdag.classList.toggle("aktiv", !this._visaImorgon);
    knappImorgon.classList.toggle("aktiv", this._visaImorgon);
    knappImorgon.toggleAttribute("disabled", !harImorgon);
    knappImorgon.title = harImorgon ? "" : "Morgondagens priser kommer runt kl 13";

    const nyckel = this._visaImorgon ? imorgonNyckel : idagNyckel;
    const rader = this._data[nyckel];
    const kropp = root.querySelector(".kropp");
    const fot = root.querySelector(".fot");

    if (!rader || !rader.length) {
      kropp.innerHTML = `<div class="fel">Hämtar elpriser…</div>`;
      fot.innerHTML = "";
      if (this._senastHamtat && !rader) kropp.innerHTML = `<div class="fel">Kunde inte hämta elpriset just nu.</div>`;
      return;
    }

    const tod = (d) => d.getHours() * 60 + d.getMinutes();          // minuter sedan midnatt (lokal tid)
    const aktuellRad = !this._visaImorgon ? rader.find((r) => nu >= r.start && nu < r.end) : null;
    const imorgonRader = this._data[imorgonNyckel];
    // Rullande läge: på Idag-fliken när morgondagens priser finns. Då fylls de passerade kvartarna
    // med morgondagens priser på en egen inre bana, och färger/legend gäller de kommande 24 timmarna.
    const rullande = !this._visaImorgon && !!imorgonRader && !!aktuellRad;
    const morgonDel = rullande ? imorgonRader.filter((r) => tod(r.start) < tod(aktuellRad.start)) : [];
    const urval = rullande ? rader.filter((r) => r.end > nu).concat(morgonDel) : rader;
    const g = this._grader(urval.map((r) => r.pris));
    if (!this._visaImorgon) this._gNu = g;
    const C = 200;                 // mittpunkt
    const R_RING = 170;            // pärlringens radie (idag)
    const R_MORGON = 154;          // inre bana (imorgon)
    const R_SIFFRA = rullande ? 126 : 136;   // timsiffrornas radie
    const midnatt = new Date(rader[0].start.getFullYear(), rader[0].start.getMonth(), rader[0].start.getDate());
    const vinkel = (d) => ((d - midnatt) / 60000 / 1440) * 360;   // 0° = kl 24/00, medurs
    const pol = (r, v) => {
      const rad = ((v - 90) * Math.PI) / 180;
      return [C + r * Math.cos(rad), C + r * Math.sin(rad)];
    };

    const aktuell = aktuellRad;
    const ar = (vk, r) => {                        // båge medurs från vinkel vk[0] till vk[1]
      const [x1, y1] = pol(r, vk[0]), [x2, y2] = pol(r, vk[1]);
      return `M${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${(vk[1] - vk[0]) % 360 > 180 ? 1 : 0} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`;
    };

    // Ljusringen: en lysdiod per intervall (15 min), placerad mitt i intervallet
    let ring = "";
    for (const r of rader) {
      const v = (vinkel(r.start) + vinkel(r.end)) / 2;
      const [x, y] = pol(R_RING, v);
      const passerad = !this._visaImorgon && r.end <= nu;
      if (passerad && rullande) continue;          // platsen visar morgondagen på inre banan i stället
      const arNu = r === aktuell;
      const klass = this._klass(r.pris, g);
      if (arNu) ring += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="11" fill="${EK_FARG[klass]}" opacity=".7" filter="url(#ek-glo)"/>`;
      ring += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${arNu ? 8 : 4.8}"
        fill="url(#ek-p-${passerad || klass === "saknas" ? "gra" : klass})" filter="url(#ek-sk)">
        <title>${this._tid(r.start)}–${this._tid(r.end)}: ${this._ore(r.pris)} öre/kWh</title></circle>`;
    }

    // Morgondagens kvartar: mindre pärlor på en egen inre bana, plus text längs kanten
    let morgon = "", etiketter = "";
    if (rullande && morgonDel.length) {
      const vNu = (tod(aktuellRad.start) / 1440) * 360;
      morgon += `<path d="${ar([1.5, vNu - 1.5], R_MORGON)}" stroke="rgba(255,255,255,.07)" stroke-width="13" fill="none" stroke-linecap="round"/>`;
      for (const r of morgonDel) {
        const v = ((tod(r.start) + 7.5) / 1440) * 360;
        const [x, y] = pol(R_MORGON, v);
        const klass = this._klass(r.pris, g);
        morgon += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.6" fill="url(#ek-p-${klass === "saknas" ? "gra" : klass})" filter="url(#ek-sk)">
          <title>Imorgon ${this._tid(r.start)}–${this._tid(r.end)}: ${this._ore(r.pris)} öre/kWh</title></circle>`;
      }
      // "imorgon →" i den tomma delen av yttre banan strax efter midnatt (alltid uppe till höger, läsbart)
      if (vNu > 70) {
        etiketter += `<path id="ek-bag-imorgon" d="${ar([14, 70], R_RING + 1)}" fill="none"/>
          <text font-size="10" font-weight="600" letter-spacing="1.5" fill="#c9d0dc"><textPath href="#ek-bag-imorgon" startOffset="50%" text-anchor="middle">imorgon →</textPath></text>`;
      }
      // "idag" längs kanten där dagens pärlor slutar (uppe till vänster) om det finns plats
      const idagFran = Math.max(vNu + 6, 300);
      if (352 - idagFran >= 22) {
        etiketter += `<path id="ek-bag-idag" d="${ar([idagFran, 352], 190)}" fill="none"/>
          <text font-size="10" font-weight="600" letter-spacing="1.5" fill="${EK_TEXT}"><textPath href="#ek-bag-idag" startOffset="50%" text-anchor="middle">idag</textPath></text>`;
      }
    }

    // Timsiffror 1-24 och streck
    let siffror = "";
    for (let h = 1; h <= 24; h++) {
      const v = (h / 24) * 360;
      const [x, y] = pol(R_SIFFRA, v);
      const stor = h % 6 === 0;
      siffror += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central"
        font-size="${stor ? 19 : 14}" font-weight="${stor ? 600 : 300}" fill="${stor ? EK_TEXT : "#aeb6c6"}" filter="url(#ek-sk)">${h}</text>`;
    }

    // Visare (bara för idag)
    let visare = "";
    if (!this._visaImorgon) {
      const minSedanMidnatt = nu.getHours() * 60 + nu.getMinutes() + nu.getSeconds() / 60;
      const vTim = (minSedanMidnatt / 1440) * 360;
      const [tx, ty] = pol(rullande ? 110 : 122, vTim);
      visare = `<g filter="url(#ek-sk)">
        <line id="ek-sek" x1="${C}" y1="${C + 16}" x2="${C}" y2="${C - (rullande ? 116 : 128)}" transform="rotate(${nu.getSeconds() * 6} ${C} ${C})"
          stroke="#d6dbe5" stroke-width="2" stroke-linecap="round"/>
        <line x1="${C}" y1="${C}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="url(#ek-vis)" stroke-width="6" stroke-linecap="round"/>
        <circle cx="${C}" cy="${C}" r="5.4" fill="url(#ek-vis)"/></g>`;
    }

    // Mitten: aktuellt pris (idag) eller dygnets snitt (imorgon)
    const snitt = urval.reduce((s, r) => s + r.pris, 0) / urval.length;
    const stortVarde = aktuell ? aktuell.pris : snitt;
    const stortFarg = aktuell ? this._farg(aktuell.pris, g) : EK_TEXT;
    const etikett = aktuell ? "öre/kWh just nu" : this._visaImorgon ? "öre/kWh snitt imorgon" : "öre/kWh snitt";
    // Glaspiller som ligger ovanpå visarna (mörkt glas med blank reflex och skugga)
    const klockFarg = this._klockFarg(nu);
    const hm = nu.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
    const sek = ":" + String(nu.getSeconds()).padStart(2, "0");
    const datum = nu.toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" });
    const piller = (x, y, w, h) => `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#1b1f29" filter="url(#ek-pill)"/>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="url(#ek-sheen)" stroke="rgba(255,255,255,.18)"/>
      <rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="${(h - 4) / 2}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="2"/>`;
    const mitt = `
      ${piller(C - 100, C - 62, 200, 70)}
      <text x="${C}" y="${C - 15}" text-anchor="middle" font-size="36" font-weight="300" fill="${EK_TEXT}"
        style="font-variant-numeric: tabular-nums"><tspan id="ek-hm">${hm}</tspan><tspan id="ek-ss" fill="${klockFarg}">${sek}</tspan></text>
      <text x="${C}" y="${C + 1}" text-anchor="middle" font-size="10" font-weight="300" fill="${EK_TEXT2}">${datum}</text>
      ${piller(C - 62, C + 34, 124, 58)}
      <text x="${C}" y="${C + 70}" text-anchor="middle" font-size="30" font-weight="600" fill="${stortFarg}" filter="url(#ek-sk)">${this._ore(stortVarde)}</text>
      <text x="${C}" y="${C + 85}" text-anchor="middle" font-size="10" font-weight="300" fill="${EK_TEXT2}">${etikett}</text>`;

    const parla = (id, ljus, mork) => `<radialGradient id="${id}" cx="35%" cy="30%" r="75%">
        <stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".18" stop-color="${ljus}"/><stop offset="1" stop-color="${mork}"/></radialGradient>`;

    kropp.innerHTML = `
      <svg viewBox="0 0 400 400" role="img" aria-label="Elprisklocka" font-family="EK Sora, system-ui, sans-serif">
        <defs>
          ${parla("ek-p-billig", EK_FARG.billig, EK_MORK.billig)}
          ${parla("ek-p-mellan", EK_FARG.mellan, EK_MORK.mellan)}
          ${parla("ek-p-dyr", EK_FARG.dyr, EK_MORK.dyr)}
          <radialGradient id="ek-p-gra" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#9aa3b5"/><stop offset="1" stop-color="#2a303c"/></radialGradient>
          <radialGradient id="ek-tavla" cx="50%" cy="35%" r="65%"><stop offset="0" stop-color="#252b38"/><stop offset="1" stop-color="#151920"/></radialGradient>
          <radialGradient id="ek-inner" cx="50%" cy="50%" r="50%"><stop offset=".86" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
          <linearGradient id="ek-kant" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a6274"/><stop offset=".5" stop-color="#2c323f"/><stop offset="1" stop-color="#3d4453"/></linearGradient>
          <linearGradient id="ek-vis" x1="0" x2="1"><stop offset="0" stop-color="#f4f6fa"/><stop offset="1" stop-color="#aab2c2"/></linearGradient>
          <linearGradient id="ek-sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/>
            <stop offset=".55" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#000" stop-opacity=".15"/></linearGradient>
          <filter id="ek-sk" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-opacity=".7"/></filter>
          <filter id="ek-pill" x="-20%" y="-30%" width="140%" height="190%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-opacity=".45"/></filter>
          <filter id="ek-tavla-sk" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-opacity=".65"/></filter>
          <filter id="ek-glo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4"/></filter>
        </defs>
        <circle cx="${C}" cy="${C}" r="193" fill="url(#ek-kant)" filter="url(#ek-tavla-sk)"/>
        <circle cx="${C}" cy="${C}" r="196" fill="none" stroke="#4a5263" stroke-width="1"/>
        <circle cx="${C}" cy="${C}" r="189" fill="url(#ek-tavla)"/>
        <circle cx="${C}" cy="${C}" r="189" fill="url(#ek-inner)"/>
        <circle cx="${C}" cy="${C}" r="188.5" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="1"/>
        ${morgon}
        ${ring}
        ${etiketter}
        ${siffror}
        ${visare}
        ${mitt}
      </svg>`;

    // Fot: billigast / dyrast + teckenförklaring med prisintervall för dygnet
    const billigast = urval.reduce((a, b) => (b.pris < a.pris ? b : a));
    const dyrast = urval.reduce((a, b) => (b.pris > a.pris ? b : a));
    const dagOrd = (r) => (rullande && morgonDel.includes(r) ? "imorgon " : "");
    const momsText = this._config.moms ? "inkl. moms" : "spotpris exkl. moms";
    const o = (v) => this._ore(v);
    // Intervallen följer exakt samma gränser som färgerna i ringen
    const priserSorterade = urval.map((r) => r.pris).sort((a, b) => a - b);
    const over = (grans) => priserSorterade.find((p) => p > grans);
    let legendRader;
    if (g.max - g.min < 0.05) {
      legendRader = [["billig", "Grönt", `${o(g.min)}–${o(g.max)} öre`, "hela dygnet"]];
    } else {
      // Heltal i öre utan överlapp: nästa färg börjar minst ett öre över föregående
      const r = (v) => Math.round(v * 100);
      const gronTill = r(g.t1), gulTill = Math.max(r(g.t2), gronTill + 1);
      const gulMin = over(g.t1), rodMin = over(g.t2);
      const gulFran = gulMin != null ? Math.max(r(gulMin), gronTill + 1) : null;
      const rodFran = rodMin != null ? Math.max(r(rodMin), gulTill + 1) : null;
      legendRader = [
        ["billig", "Grönt", `${r(g.min)}–${gronTill} öre`, "billigaste tredjedelen"],
        ["mellan", "Gult", gulFran != null ? `${gulFran}–${gulTill} öre` : "–", "mellannivå"],
        ["dyr", "Rött", rodFran != null ? `${rodFran}–${Math.max(r(g.max), rodFran)} öre` : "–", "dyraste tredjedelen"],
      ];
    }
    const parlCss = (k) => `radial-gradient(circle at 35% 30%, #fff 0, ${EK_FARG[k]} 24%, ${EK_MORK[k]} 100%)`;
    const legendHtml = legendRader.map(([k, namn, spann, forkl]) => `
        <div class="lrad"><span class="prick" style="background:${parlCss(k)}"></span>
          <b>${namn}</b><span class="spann">${spann}</span><span class="forkl">${forkl}</span></div>`).join("");
    fot.innerHTML = `
      <div class="omfang">${rullande ? "Kommande 24 timmar (idag ute, imorgon på inre banan)" : this._visaImorgon ? "Imorgon" : "Idag"}</div>
      <div class="nyckel">${legendHtml}</div>
      <div class="extremer">
        <span>Billigast <b>${dagOrd(billigast)}${this._tid(billigast.start)}</b> · ${o(billigast.pris)} öre</span>
        <span>Dyrast <b>${dagOrd(dyrast)}${this._tid(dyrast.start)}</b> · ${o(dyrast.pris)} öre</span>
        <span>Snitt ${o(snitt)} öre</span>
        <span>${this._config.area} · ${momsText}</span>
      </div>`;
  }

  _tid(d) {
    return d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
  }

  _ore(sek) {
    return Math.round(sek * 100).toString();
  }

  static getStubConfig() {
    return { area: "SE3", moms: false, titel: "Elpriset" };
  }
}

customElements.define("elpris-klocka-card", ElprisKlockaCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "elpris-klocka-card",
  name: "Elprisklocka",
  description: "24-timmarsklocka med elpriset som färgad ljusring (elprisetjustnu.se)",
});
console.info(`%c ELPRIS-KLOCKA %c ${EK_VERSION} `, "background:#2fd38a;color:#000", "");
