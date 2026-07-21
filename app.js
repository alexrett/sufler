(function () {
  "use strict";

  const elements = {
    fileInput: document.querySelector("#file-input"),
    fileName: document.querySelector("#file-name"),
    example: document.querySelector("#example"),
    fontSize: document.querySelector("#font-size"),
    fontSizeValue: document.querySelector("#font-size-value"),
    speed: document.querySelector("#speed"),
    speedValue: document.querySelector("#speed-value"),
    delay: document.querySelector("#delay"),
    start: document.querySelector("#start"),
    pause: document.querySelector("#pause"),
    reset: document.querySelector("#reset"),
    invert: document.querySelector("#invert"),
    mirror: document.querySelector("#mirror"),
    fullscreen: document.querySelector("#fullscreen"),
    viewer: document.querySelector("#viewer"),
    emptyState: document.querySelector("#empty-state"),
    content: document.querySelector("#content"),
    countdown: document.querySelector("#countdown"),
    status: document.querySelector("#status"),
  };

  const defaults = {
    fontSize: 64,
    speed: 36,
    delay: 5,
    inverted: false,
    mirrored: false,
  };

  const exampleMarkdown = `# Проверка суфлёра

Это тестовый текст, чтобы сразу проверить размер шрифта и скорость прокрутки.

Говорите спокойно и смотрите примерно в сторону камеры.

**Пробел** ставит прокрутку на паузу и продолжает её.

- Стрелка вверх ускоряет текст.
- Стрелка вниз замедляет текст.
- Клавиша I меняет светлую тему на тёмную.
- Клавиша M включает режим зеркала.

Если темп неудобный, остановитесь, настройте скорость и снова нажмите «Старт».

Готово.`;

  const state = {
    hasDocument: false,
    running: false,
    paused: false,
    countingDown: false,
    animationFrame: null,
    countdownEndsAt: 0,
    lastFrameAt: 0,
    controlsTimer: null,
    dragDepth: 0,
  };

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function readNumber(element, fallback) {
    const value = Number(element.value);
    return Number.isFinite(value) ? value : fallback;
  }

  function escapeHtml(value) {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function renderInlineMarkdown(source) {
    const withoutImages = source.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
    const withoutLinks = withoutImages.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    return escapeHtml(withoutLinks)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
      .replace(/(^|[^_])_([^_]+)_/g, "$1<em>$2</em>");
  }

  function renderMarkdown(markdown) {
    const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
    const rendered = [];
    let codeLines = [];
    let inCodeBlock = false;

    for (const line of lines) {
      if (/^\s*```/.test(line)) {
        if (inCodeBlock) {
          rendered.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
          codeLines = [];
          inCodeBlock = false;
        } else {
          inCodeBlock = true;
        }
        continue;
      }

      if (inCodeBlock) {
        codeLines.push(line);
        continue;
      }

      if (/^\s*$/.test(line)) {
        rendered.push('<div class="spacer" aria-hidden="true"></div>');
        continue;
      }

      const heading = line.match(/^\s*(#{1,6})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length;
        rendered.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
        continue;
      }

      if (/^\s*((-{3,})|(\*{3,})|(_{3,}))\s*$/.test(line)) {
        rendered.push("<hr>");
        continue;
      }

      const unordered = line.match(/^\s*[-+*]\s+(.+)$/);
      if (unordered) {
        rendered.push(
          `<div class="list-item"><span class="list-marker">•</span><span>${renderInlineMarkdown(unordered[1])}</span></div>`,
        );
        continue;
      }

      const ordered = line.match(/^\s*(\d+[.)])\s+(.+)$/);
      if (ordered) {
        rendered.push(
          `<div class="list-item"><span class="list-marker">${escapeHtml(ordered[1])}</span><span>${renderInlineMarkdown(ordered[2])}</span></div>`,
        );
        continue;
      }

      const quote = line.match(/^\s*>\s?(.*)$/);
      if (quote) {
        rendered.push(`<blockquote>${renderInlineMarkdown(quote[1])}</blockquote>`);
        continue;
      }

      rendered.push(`<p>${renderInlineMarkdown(line)}</p>`);
    }

    if (inCodeBlock && codeLines.length > 0) {
      rendered.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
    }

    return rendered.join("");
  }

  function persistSettings() {
    try {
      localStorage.setItem(
        "teleprompter-settings",
        JSON.stringify({
          fontSize: readNumber(elements.fontSize, defaults.fontSize),
          speed: readNumber(elements.speed, defaults.speed),
          delay: readNumber(elements.delay, defaults.delay),
          inverted: document.body.classList.contains("inverted"),
          mirrored: document.body.classList.contains("mirrored"),
        }),
      );
    } catch (_error) {
      // The app remains fully usable when localStorage is unavailable.
    }
  }

  function restoreSettings() {
    let settings = defaults;
    try {
      settings = { ...defaults, ...JSON.parse(localStorage.getItem("teleprompter-settings") || "{}") };
    } catch (_error) {
      settings = defaults;
    }

    elements.fontSize.value = clamp(Number(settings.fontSize), 32, 120);
    elements.speed.value = clamp(Number(settings.speed), 5, 160);
    elements.delay.value = clamp(Number(settings.delay), 0, 60);
    document.body.classList.toggle("inverted", Boolean(settings.inverted));
    elements.invert.setAttribute("aria-pressed", String(Boolean(settings.inverted)));
    document.body.classList.toggle("mirrored", Boolean(settings.mirrored));
    elements.mirror.setAttribute("aria-pressed", String(Boolean(settings.mirrored)));
    updateSettingsDisplay();
  }

  function updateSettingsDisplay() {
    const fontSize = readNumber(elements.fontSize, defaults.fontSize);
    const speed = readNumber(elements.speed, defaults.speed);
    document.documentElement.style.setProperty("--teleprompter-font-size", `${fontSize}px`);
    elements.fontSizeValue.value = `${fontSize} px`;
    elements.fontSizeValue.textContent = `${fontSize} px`;
    elements.speedValue.value = `${speed} px/с`;
    elements.speedValue.textContent = `${speed} px/с`;
    persistSettings();
  }

  function setStatus(message) {
    elements.status.textContent = message;
  }

  function updateButtons() {
    elements.start.disabled = !state.hasDocument;
    elements.pause.disabled = !state.running;
    elements.reset.disabled = !state.hasDocument;
    elements.pause.textContent = state.paused ? "Продолжить" : "Пауза";
  }

  function cancelAnimation() {
    if (state.animationFrame !== null) {
      cancelAnimationFrame(state.animationFrame);
      state.animationFrame = null;
    }
  }

  function showControlsTemporarily() {
    document.body.classList.remove("controls-hidden");
    window.clearTimeout(state.controlsTimer);

    if (state.running && !state.paused && !state.countingDown) {
      state.controlsTimer = window.setTimeout(() => {
        if (!document.querySelector(".controls:focus-within")) {
          document.body.classList.add("controls-hidden");
        }
      }, 2200);
    }
  }

  function finishPlayback() {
    cancelAnimation();
    state.running = false;
    state.paused = false;
    state.countingDown = false;
    elements.countdown.hidden = true;
    setStatus("Текст закончился");
    updateButtons();
    showControlsTemporarily();
  }

  function scrollFrame(now) {
    if (!state.running || state.paused || state.countingDown) {
      return;
    }

    const elapsed = Math.min(now - state.lastFrameAt, 100);
    state.lastFrameAt = now;
    const speed = readNumber(elements.speed, defaults.speed);
    elements.viewer.scrollTop += (speed * elapsed) / 1000;

    const maxScrollTop = elements.viewer.scrollHeight - elements.viewer.clientHeight;
    if (elements.viewer.scrollTop >= maxScrollTop - 1) {
      finishPlayback();
      return;
    }

    state.animationFrame = requestAnimationFrame(scrollFrame);
  }

  function beginScrolling() {
    state.countingDown = false;
    state.running = true;
    state.paused = false;
    elements.countdown.hidden = true;
    state.lastFrameAt = performance.now();
    setStatus(`Прокрутка: ${readNumber(elements.speed, defaults.speed)} px/с`);
    updateButtons();
    showControlsTemporarily();
    state.animationFrame = requestAnimationFrame(scrollFrame);
  }

  function countdownFrame(now) {
    if (!state.countingDown) {
      return;
    }

    const remaining = state.countdownEndsAt - now;
    if (remaining <= 0) {
      beginScrolling();
      return;
    }

    const seconds = Math.ceil(remaining / 1000);
    elements.countdown.textContent = String(seconds);
    setStatus(`Старт через ${seconds}`);
    state.animationFrame = requestAnimationFrame(countdownFrame);
  }

  function startPlayback() {
    if (!state.hasDocument) {
      elements.fileInput.click();
      return;
    }

    cancelAnimation();
    state.running = true;
    state.paused = false;
    state.countingDown = false;
    elements.viewer.scrollTop = 0;
    elements.viewer.focus({ preventScroll: true });
    document.body.classList.remove("controls-hidden");

    const delay = clamp(readNumber(elements.delay, defaults.delay), 0, 60);
    elements.delay.value = delay;
    persistSettings();

    if (delay === 0) {
      beginScrolling();
      return;
    }

    state.countingDown = true;
    state.countdownEndsAt = performance.now() + delay * 1000;
    elements.countdown.textContent = String(delay);
    elements.countdown.hidden = false;
    setStatus(`Старт через ${delay}`);
    updateButtons();
    state.animationFrame = requestAnimationFrame(countdownFrame);
  }

  function togglePause() {
    if (!state.running || state.countingDown) {
      return;
    }

    if (state.paused) {
      state.paused = false;
      state.lastFrameAt = performance.now();
      setStatus(`Прокрутка: ${readNumber(elements.speed, defaults.speed)} px/с`);
      state.animationFrame = requestAnimationFrame(scrollFrame);
    } else {
      state.paused = true;
      cancelAnimation();
      setStatus("Пауза");
    }

    updateButtons();
    showControlsTemporarily();
  }

  function resetPlayback() {
    cancelAnimation();
    state.running = false;
    state.paused = false;
    state.countingDown = false;
    elements.countdown.hidden = true;
    elements.viewer.scrollTop = 0;
    setStatus(state.hasDocument ? "Готов к запуску" : "Ожидание файла");
    updateButtons();
    showControlsTemporarily();
  }

  function loadMarkdown(markdown, fileName) {
    resetPlayback();
    elements.content.innerHTML = renderMarkdown(markdown);
    elements.content.hidden = false;
    elements.emptyState.hidden = true;
    elements.fileName.textContent = fileName;
    elements.fileName.title = fileName;
    state.hasDocument = true;
    elements.viewer.scrollTop = 0;
    setStatus("Готов к запуску");
    updateButtons();
  }

  async function loadFile(file) {
    if (!file) {
      return;
    }

    const isMarkdown = /\.(md|markdown)$/i.test(file.name) || file.type === "text/markdown" || file.type === "text/plain";
    if (!isMarkdown) {
      setStatus("Нужен файл .md или .markdown");
      return;
    }

    try {
      const text = await file.text();
      loadMarkdown(text, file.name);
    } catch (_error) {
      setStatus("Не удалось прочитать файл");
    } finally {
      elements.fileInput.value = "";
    }
  }

  function loadExample() {
    loadMarkdown(exampleMarkdown, "example.md");
  }

  function toggleInversion() {
    const inverted = document.body.classList.toggle("inverted");
    elements.invert.setAttribute("aria-pressed", String(inverted));
    persistSettings();
  }

  function toggleMirror() {
    const mirrored = document.body.classList.toggle("mirrored");
    elements.mirror.setAttribute("aria-pressed", String(mirrored));
    persistSettings();
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch (_error) {
      setStatus("Fullscreen заблокирован. Нажмите Control + Command + F");
    }
  }

  function updateFullscreenButton() {
    elements.fullscreen.textContent = document.fullscreenElement ? "Выйти из fullscreen" : "На весь экран";
    showControlsTemporarily();
  }

  function isFormControl(element) {
    return element instanceof HTMLInputElement || element instanceof HTMLButtonElement || element instanceof HTMLTextAreaElement;
  }

  function handleKeydown(event) {
    if (event.code === "Space" && state.running) {
      event.preventDefault();
      togglePause();
      return;
    }

    if (isFormControl(event.target)) {
      return;
    }

    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const direction = event.key === "ArrowUp" ? 1 : -1;
      elements.speed.value = clamp(readNumber(elements.speed, defaults.speed) + direction * 5, 5, 160);
      updateSettingsDisplay();
      if (state.running && !state.paused) {
        setStatus(`Прокрутка: ${elements.speed.value} px/с`);
      }
      return;
    }

    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      const direction = event.key === "PageUp" ? -1 : 1;
      elements.viewer.scrollTop += direction * elements.viewer.clientHeight * 0.65;
      return;
    }

    if (event.key.toLowerCase() === "f") {
      event.preventDefault();
      void toggleFullscreen();
      return;
    }

    if (event.key.toLowerCase() === "i") {
      event.preventDefault();
      toggleInversion();
      return;
    }

    if (event.key.toLowerCase() === "m") {
      event.preventDefault();
      toggleMirror();
      return;
    }

    if (event.key.toLowerCase() === "r" || event.key === "Home") {
      event.preventDefault();
      resetPlayback();
    }
  }

  elements.fileInput.addEventListener("change", () => {
    void loadFile(elements.fileInput.files?.[0]);
  });
  elements.example.addEventListener("click", loadExample);
  elements.fontSize.addEventListener("input", updateSettingsDisplay);
  elements.speed.addEventListener("input", updateSettingsDisplay);
  elements.delay.addEventListener("change", () => {
    elements.delay.value = clamp(readNumber(elements.delay, defaults.delay), 0, 60);
    persistSettings();
  });
  elements.start.addEventListener("click", startPlayback);
  elements.pause.addEventListener("click", togglePause);
  elements.reset.addEventListener("click", resetPlayback);
  elements.invert.addEventListener("click", toggleInversion);
  elements.mirror.addEventListener("click", toggleMirror);
  elements.fullscreen.addEventListener("click", () => void toggleFullscreen());
  document.addEventListener("fullscreenchange", updateFullscreenButton);
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("mousemove", showControlsTemporarily, { passive: true });
  document.addEventListener("touchstart", showControlsTemporarily, { passive: true });
  document.addEventListener("focusin", showControlsTemporarily);

  document.addEventListener("dragenter", (event) => {
    event.preventDefault();
    state.dragDepth += 1;
    document.body.classList.add("is-dragging");
  });
  document.addEventListener("dragover", (event) => event.preventDefault());
  document.addEventListener("dragleave", (event) => {
    event.preventDefault();
    state.dragDepth = Math.max(0, state.dragDepth - 1);
    if (state.dragDepth === 0) {
      document.body.classList.remove("is-dragging");
    }
  });
  document.addEventListener("drop", (event) => {
    event.preventDefault();
    state.dragDepth = 0;
    document.body.classList.remove("is-dragging");
    void loadFile(event.dataTransfer?.files?.[0]);
  });

  restoreSettings();
  updateButtons();

  window.teleprompter = Object.freeze({
    loadMarkdown,
    renderMarkdown,
    reset: resetPlayback,
  });
})();
