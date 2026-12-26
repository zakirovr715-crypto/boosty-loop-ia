(() => {
  "use strict";

  // Boosty Loop — menu discovery and video repeat logic.
  const STORAGE_KEY = "boostyLoopEnabled";
  const ROOT_ATTR = "data-boosty-loop-ui";
  const LABEL = "Повтор воспроизведения";
  let enabled = false;
  let activeVideo = null;
  let lastPlayerRoot = null;
  let scanQueued = false;

  try { enabled = localStorage.getItem(STORAGE_KEY) === "1"; } catch (_) {}

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== "none" &&
      s.visibility !== "hidden" && Number(s.opacity) !== 0;
  };

  function allVideos() {
    const found = new Set(document.querySelectorAll("video"));
    const visit = (root) => {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll("*").forEach(el => {
        if (el.shadowRoot) {
          el.shadowRoot.querySelectorAll("video").forEach(v => found.add(v));
          visit(el.shadowRoot);
        }
      });
    };
    visit(document);
    return [...found].filter(v => v.isConnected);
  }

  function playerRootFor(video) {
    let node = video;
    for (let i = 0; i < 7 && node && node.parentElement; i++) {
      node = node.parentElement;
      const rect = node.getBoundingClientRect();
      if (rect.width > 250 && rect.height > 120) {
        const text = (node.innerText || "").toLowerCase();
        if (node.querySelector("video") && (
          node.querySelector("button,[role=button]") ||
          /настрой|качество|скорость|volume|fullscreen|громк/.test(text)
        )) return node;
      }
    }
    return video.parentElement || video;
  }

  function saveEnabled() {
    try { localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0"); } catch (_) {}
  }

  function applyLoop(video) {
    if (!video) return;
    try { video.loop = enabled; } catch (_) {}
    video.setAttribute("data-boosty-loop-managed", "1");
    if (!video.__boostyLoopHandler) {
      const handler = () => {
        if (!enabled || !video.isConnected) return;
        try {
          video.currentTime = 0;
          const playPromise = video.play();
          if (playPromise && typeof playPromise.catch === "function") playPromise.catch(() => {});
        } catch (_) {}
      };
      video.__boostyLoopHandler = handler;
      video.addEventListener("ended", handler);
    }
  }

  function setEnabled(value) {
    enabled = !!value;
    saveEnabled();
    allVideos().forEach(applyLoop);
    updateAllControls();
  }

  function setImportantStyles(el, styles) {
    for (const [property, value] of Object.entries(styles)) {
      el.style.setProperty(property, value, "important");
    }
  }

  function paintControl(control) {
    if (!control) return;
    const on = enabled;
    control.setAttribute("aria-pressed", on ? "true" : "false");
    control.setAttribute("aria-checked", on ? "true" : "false");
    control.classList.toggle("is-enabled", on);
    const track = control.querySelector(".boosty-loop-switch");
    const knob = control.querySelector(".boosty-loop-switch i");
    if (track) setImportantStyles(track, {
      display: "inline-flex", "align-items": "center",
      "justify-content": on ? "flex-end" : "flex-start",
      width: "40px", height: "24px", "box-sizing": "border-box",
      padding: "3px", "border-radius": "20px",
      background: on ? "#f26732" : "#666666",
      "flex": "0 0 40px", "margin-left": "auto",
      "pointer-events": "none", transition: "background .16s ease"
    });
    if (knob) setImportantStyles(knob, {
      display: "block", width: "18px", height: "18px",
      "flex": "0 0 18px", "border-radius": "50%",
      background: "#ffffff", transform: "none",
      "pointer-events": "none"
    });
  }

  function makeControl(className = "boosty-loop-setting") {
    const row = document.createElement("button");
    row.type = "button";
    row.className = className;
    row.setAttribute("data-boosty-loop-ui", "1");
    row.setAttribute("role", "switch");
    row.setAttribute("aria-label", LABEL);
    row.innerHTML = `
      <span class="boosty-loop-icon" aria-hidden="true">↻</span>
      <span class="boosty-loop-label">${LABEL}</span>
      <span class="boosty-loop-switch" aria-hidden="true"><i></i></span>
    `;
    setImportantStyles(row, {
      "-webkit-appearance": "none", appearance: "none",
      "box-sizing": "border-box", display: "flex",
      "align-items": "center", gap: "9px", width: "100%",
      "min-width": "0", "min-height": "58px", margin: "0",
      padding: "10px 16px", border: "0", "border-radius": "0",
      background: "transparent", color: "#f2f2f2",
      "font-family": "inherit", "font-size": "15px",
      "font-weight": "400", "line-height": "1.25",
      "text-align": "left", "white-space": "nowrap",
      cursor: "pointer", position: "relative", "z-index": "20",
      "pointer-events": "auto", "touch-action": "manipulation"
    });
    setImportantStyles(row.querySelector(".boosty-loop-icon"), {
      display: "inline-flex", "align-items": "center",
      "justify-content": "center", width: "28px", height: "28px",
      "flex": "0 0 28px", "font-size": "27px",
      "line-height": "1", color: "#c8c8c8"
    });
    setImportantStyles(row.querySelector(".boosty-loop-label"), {
      display: "block", "flex": "1 1 auto", "min-width": "0",
      color: "#f2f2f2", "font-size": "15px",
      "font-weight": "400", "line-height": "1.25"
    });
    paintControl(row);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        setEnabled(!enabled);
      }
    }, true);
    return row;
  }

  let lastGlobalPointerToggle = 0;
  document.addEventListener("pointerup", (event) => {
    const row = (event.composedPath && event.composedPath().find(node =>
      node && node.nodeType === 1 && node.hasAttribute && node.hasAttribute(ROOT_ATTR)
    )) || (event.target && event.target.closest
      ? event.target.closest(`[${ROOT_ATTR}]`) : null);
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
    lastGlobalPointerToggle = Date.now();
    setEnabled(!enabled);
  }, true);

  document.addEventListener("click", (event) => {
    const row = event.target && event.target.closest ? event.target.closest(`[${ROOT_ATTR}]`) : null;
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
    if (Date.now() - lastGlobalPointerToggle < 700) return;
    setEnabled(!enabled);
  }, true);

  function updateAllControls() {
    document.querySelectorAll(`[${ROOT_ATTR}]`).forEach(paintControl);
    allVideos().forEach(video => { try { video.loop = enabled; } catch (_) {} });
  }

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function findSettingsPanel() {
    const candidates = [...document.querySelectorAll("div,section,ul,[role='dialog'],[role='menu']")]
      .filter(el => {
        if (!isVisible(el)) return false;
        const text = normalizeText(el.innerText);
        if (!text.includes("настройки") || !text.includes("качество") ||
            !text.includes("скорость")) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 250 && r.height >= 140 && text.length <= 900;
      });
    candidates.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (ra.width * ra.height) - (rb.width * rb.height);
    });
    return candidates[0] || null;
  }

  function findSpeedRow(panel) {
    const nodes = [...panel.querySelectorAll("*")].filter(el => {
      if (!isVisible(el) || el.hasAttribute(ROOT_ATTR)) return false;
      const text = normalizeText(el.innerText);
      return text.includes("скорость") && text.length <= 100;
    });
    nodes.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (ra.width * ra.height) - (rb.width * rb.height);
    });
    for (const node of nodes) {
      let row = node;
      for (let depth = 0; depth < 8 && row && row !== panel; depth++) {
        const parent = row.parentElement;
        if (!parent) break;
        const hasQualitySibling = [...parent.children].some(sibling =>
          sibling !== row && normalizeText(sibling.innerText).includes("качество")
        );
        if (hasQualitySibling) return row;
        row = parent;
      }
    }
    return nodes.map(node => {
      let row = node;
      for (let depth = 0; depth < 6 && row.parentElement && row.parentElement !== panel; depth++) {
        const r = row.getBoundingClientRect();
        if (r.width > 180 && r.height >= 32 && r.height <= 120) break;
        row = row.parentElement;
      }
      return row;
    }).find(row => row && row !== panel) || null;
  }

  function injectSettingsRow(panel) {
    if (!panel || !panel.isConnected) return;
    const anchor = findSpeedRow(panel);
    if (!anchor || !anchor.parentElement) return;
    let control = panel.querySelector(`[${ROOT_ATTR}]`);
    if (!control) control = makeControl();
    if (anchor.nextElementSibling !== control) anchor.insertAdjacentElement("afterend", control);
    paintControl(control);
  }

  function scan() {
    scanQueued = false;
    const videos = allVideos();
    videos.forEach(applyLoop);
    const visible = videos.filter(isVisible).sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (rb.width * rb.height) - (ra.width * ra.height);
    });
    activeVideo = visible[0] || videos[0] || null;
    if (!activeVideo) return;
    lastPlayerRoot = playerRootFor(activeVideo);
    const possibleMenus = [...document.querySelectorAll(
      '[role="menu"],[role="dialog"],[class*="setting" i],[class*="menu" i],[class*="popover" i]'
    )].filter(isVisible);
    possibleMenus.forEach(menu => {
      const r = menu.getBoundingClientRect(), v = activeVideo.getBoundingClientRect();
      const near = !(r.right < v.left - 100 || r.left > v.right + 100 ||
                     r.bottom < v.top - 150 || r.top > v.bottom + 150);
      if (near) injectSettingsRow(menu);
    });
    if (lastPlayerRoot) {
      const menus = [...lastPlayerRoot.querySelectorAll(
        '[role="menu"],[role="dialog"],[class*="setting" i],[class*="menu" i],[class*="popover" i]'
      )].filter(isVisible);
      menus.forEach(injectSettingsRow);
    }
  }

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(scan);
  }
  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["class", "style", "aria-expanded", "aria-hidden"] });
  document.addEventListener("click", () => setTimeout(scheduleScan, 80), true);
  window.addEventListener("resize", scheduleScan);
  document.addEventListener("visibilitychange", scheduleScan);
  setInterval(scheduleScan, 1800);
  scheduleScan();
})();
