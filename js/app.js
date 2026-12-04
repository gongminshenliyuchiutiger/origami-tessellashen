/**
 * 鑲嵌摺紙生成與模擬系統 - 主應用程式控制器
 */
(function () {
  'use strict';

  const state = {
    patternId: 'square-twist',
    cols: 3,
    rows: 3,
    angle: 60,
    ratio: 0.34,
    invertMV: false,
    frontColor: '#f8fafc',
    backColor: '#7c3aed',
    patternFill: 'seigaiha',
    customImageDataUrl: null,
    customImgObj: null,
    lineStyle: 'standard',
    editMode: false,
    foldProgress: 0.55,
    isPlaying: false,
    playDir: 1,
    viewMode: 'split',
    theme: 'dark'
  };

  let currentModel = null;
  let currentAnalysis = null;
  let renderer2D = null;
  let sim3D = null;
  let playRafId = null;

  /* ==========================================================================
     工具函式：Toast 通知（全面使用 Font Awesome）
     ========================================================================== */
  function showToast(message, iconClass = 'fa-solid fa-circle-info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.innerHTML = `<i class="${iconClass}"></i><span>${message}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2400);
  }

  /* ==========================================================================
     核心更新：重新生成拓樸、更新 2D、3D 與數學定理分析
     ========================================================================== */
  function rebuildAll() {
    currentModel = window.OrigamiEngine.generateTessellation(state.patternId, {
      cols: state.cols,
      rows: state.rows,
      angle: state.angle,
      ratio: state.ratio,
      invertMV: state.invertMV
    });

    refreshViewsAndMath(true);
  }

  function refreshViewsAndMath(resetGeometry3D = false) {
    if (!currentModel) return;

    // 1. 更新 2D 展開圖
    renderer2D.render(currentModel, {
      frontColor: state.frontColor,
      lineStyle: state.lineStyle,
      editMode: state.editMode
    });

    // 2. 更新 3D 模擬器
    if (resetGeometry3D) {
      sim3D.setModel(currentModel);
    }
    sim3D.updateFold(state.foldProgress);

    // 3. 更新數學定理即時分析面板
    currentAnalysis = window.OrigamiEngine.analyzeCreasePattern(currentModel);
    updateMathPanel(currentAnalysis);
  }

  function updateMathPanel(a) {
    document.getElementById('stat-mountain').textContent = a.mountainCount;
    document.getElementById('stat-valley').textContent = a.valleyCount;
    document.getElementById('stat-vertices').textContent = a.vertexCount;
    document.getElementById('stat-faces').textContent = a.faceCount;

    const maekawaEl = document.getElementById('theorem-maekawa');
    const maekawaDesc = document.getElementById('maekawa-desc');
    const maekawaIcon = maekawaEl.querySelector('i');

    if (a.interiorVertices === 0) {
      maekawaEl.classList.remove('warning');
      maekawaIcon.className = 'fa-solid fa-circle-info';
      maekawaDesc.textContent = '目前無內部頂點（請增加重複數）';
    } else if (a.maekawaOk) {
      maekawaEl.classList.remove('warning');
      maekawaIcon.className = 'fa-solid fa-circle-check';
      maekawaDesc.textContent = `全部 ${a.interiorVertices} 個內部頂點皆滿足 |M - V| = 2`;
    } else {
      maekawaEl.classList.add('warning');
      maekawaIcon.className = 'fa-solid fa-triangle-exclamation';
      maekawaDesc.textContent = `${a.maekawaPassed} / ${a.interiorVertices} 個頂點符合 |M - V| = 2`;
    }

    const kawasakiEl = document.getElementById('theorem-kawasaki');
    const kawasakiDesc = document.getElementById('kawasaki-desc');
    const kawasakiIcon = kawasakiEl.querySelector('i');

    if (a.interiorVertices === 0) {
      kawasakiEl.classList.remove('warning');
      kawasakiIcon.className = 'fa-solid fa-circle-info';
      kawasakiDesc.textContent = '目前無內部頂點';
    } else if (a.kawasakiOk) {
      kawasakiEl.classList.remove('warning');
      kawasakiIcon.className = 'fa-solid fa-circle-check';
      kawasakiDesc.textContent = `全部 ${a.interiorVertices} 個內部頂點交替角和為 180°`;
    } else {
      kawasakiEl.classList.add('warning');
      kawasakiIcon.className = 'fa-solid fa-triangle-exclamation';
      kawasakiDesc.textContent = `${a.kawasakiPassed} / ${a.interiorVertices} 個頂點滿足可平摺條件`;
    }
  }

  function syncPatternUIControls() {
    const meta = window.OrigamiEngine.PATTERN_META[state.patternId];
    if (!meta) return;

    document.getElementById('group-angle').classList.toggle('hidden', !meta.showAngle);
    document.getElementById('group-ratio').classList.toggle('hidden', !meta.showRatio);

    document.getElementById('input-cols').value = state.cols;
    document.getElementById('val-cols').textContent = state.cols;
    document.getElementById('input-rows').value = state.rows;
    document.getElementById('val-rows').textContent = state.rows;
    document.getElementById('input-angle').value = state.angle;
    document.getElementById('val-angle').textContent = `${state.angle}°`;
    document.getElementById('input-ratio').value = state.ratio;
    document.getElementById('val-ratio').textContent = Number(state.ratio).toFixed(2);
  }

  /* ==========================================================================
     3D 自動摺疊播放動畫
     ========================================================================== */
  function setPlayState(playing) {
    state.isPlaying = playing;
    const btn = document.getElementById('btn-play-fold');
    const icon = btn.querySelector('i');
    icon.className = playing ? 'fa-solid fa-pause' : 'fa-solid fa-play';

    if (playing) {
      let lastTs = performance.now();
      const step = (ts) => {
        if (!state.isPlaying) return;
        const dt = Math.min(0.05, (ts - lastTs) / 1000);
        lastTs = ts;

        state.foldProgress += dt * 0.34 * state.playDir;
        if (state.foldProgress >= 1) {
          state.foldProgress = 1;
          state.playDir = -1;
        } else if (state.foldProgress <= 0) {
          state.foldProgress = 0;
          state.playDir = 1;
        }

        const pct = Math.round(state.foldProgress * 100);
        document.getElementById('input-fold-progress').value = (state.foldProgress * 100).toFixed(1);
        document.getElementById('val-fold-percent').textContent = `${pct}%`;
        sim3D.updateFold(state.foldProgress);

        playRafId = requestAnimationFrame(step);
      };
      playRafId = requestAnimationFrame(step);
    } else if (playRafId) {
      cancelAnimationFrame(playRafId);
      playRafId = null;
    }
  }

  /* ==========================================================================
     事件綁定與初始化
     ========================================================================== */
  function bindEvents() {
    // 1. 鑲嵌圖樣選擇
    document.querySelectorAll('#pattern-selector .pattern-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pattern;
        if (!pid || pid === state.patternId) return;

        document.querySelectorAll('#pattern-selector .pattern-card').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        const meta = window.OrigamiEngine.PATTERN_META[pid];
        state.patternId = pid;
        state.cols = meta.defaultCols;
        state.rows = meta.defaultRows;
        state.angle = meta.defaultAngle;
        state.ratio = meta.defaultRatio;
        state.invertMV = false;

        syncPatternUIControls();
        rebuildAll();
        showToast(`已切換至「${meta.name}」`, 'fa-solid fa-shapes');
      });
    });

    // 2. 幾何參數滑桿
    document.getElementById('input-cols').addEventListener('input', (e) => {
      state.cols = parseInt(e.target.value, 10);
      document.getElementById('val-cols').textContent = state.cols;
      rebuildAll();
    });

    document.getElementById('input-rows').addEventListener('input', (e) => {
      state.rows = parseInt(e.target.value, 10);
      document.getElementById('val-rows').textContent = state.rows;
      rebuildAll();
    });

    document.getElementById('input-angle').addEventListener('input', (e) => {
      state.angle = parseInt(e.target.value, 10);
      document.getElementById('val-angle').textContent = `${state.angle}°`;
      rebuildAll();
    });

    document.getElementById('input-ratio').addEventListener('input', (e) => {
      state.ratio = parseFloat(e.target.value);
      document.getElementById('val-ratio').textContent = state.ratio.toFixed(2);
      rebuildAll();
    });

    document.getElementById('btn-invert-mv').addEventListener('click', () => {
      state.invertMV = !state.invertMV;
      rebuildAll();
      showToast('已反轉所有山線與谷線', 'fa-solid fa-repeat');
    });

    document.getElementById('btn-reset-params').addEventListener('click', () => {
      const meta = window.OrigamiEngine.PATTERN_META[state.patternId];
      state.cols = meta.defaultCols;
      state.rows = meta.defaultRows;
      state.angle = meta.defaultAngle;
      state.ratio = meta.defaultRatio;
      state.invertMV = false;
      syncPatternUIControls();
      rebuildAll();
      showToast('已重置幾何參數', 'fa-solid fa-rotate-left');
    });

    // 3. 紙張材質與顏色
    document.getElementById('input-front-color').addEventListener('input', (e) => {
      state.frontColor = e.target.value;
      renderer2D.render(currentModel, {
        frontColor: state.frontColor,
        lineStyle: state.lineStyle,
        editMode: state.editMode
      });
      sim3D.updateAppearance({ frontColor: state.frontColor });
    });

    document.getElementById('input-back-color').addEventListener('input', (e) => {
      state.backColor = e.target.value;
      sim3D.updateAppearance({ backColor: state.backColor });
    });

    document.getElementById('select-pattern-fill').addEventListener('change', (e) => {
      state.patternFill = e.target.value;
      const customGrp = document.getElementById('custom-texture-group');
      customGrp.classList.toggle('hidden', state.patternFill !== 'custom');
      sim3D.updateAppearance({
        patternFill: state.patternFill,
        customImg: state.customImgObj
      });
    });

    document.getElementById('input-custom-image').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        state.customImageDataUrl = ev.target.result;
        const img = new Image();
        img.onload = () => {
          state.customImgObj = img;
          sim3D.updateAppearance({
            patternFill: 'custom',
            customImg: img
          });
          showToast('已套用自訂背面圖案！', 'fa-solid fa-image');
        };
        img.src = state.customImageDataUrl;
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('select-line-style').addEventListener('change', (e) => {
      state.lineStyle = e.target.value;
      renderer2D.render(currentModel, {
        frontColor: state.frontColor,
        lineStyle: state.lineStyle,
        editMode: state.editMode
      });
    });

    // 4. 2D 畫布工具列
    document.getElementById('btn-edit-cp-mode').addEventListener('click', (e) => {
      state.editMode = !state.editMode;
      e.currentTarget.classList.toggle('active', state.editMode);
      document.getElementById('cp-edit-banner').classList.toggle('hidden', !state.editMode);
      renderer2D.setEditMode(state.editMode);
    });

    document.getElementById('btn-toggle-labels').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('active');
      document.getElementById('cp-legend').classList.toggle('hidden', !e.currentTarget.classList.contains('active'));
    });

    document.getElementById('btn-2d-zoom-in').addEventListener('click', () => renderer2D.zoomBy(1.2));
    document.getElementById('btn-2d-zoom-out').addEventListener('click', () => renderer2D.zoomBy(0.83));
    document.getElementById('btn-2d-reset').addEventListener('click', () => renderer2D.resetView());

    // 5. 3D 模擬工具列與摺疊控制
    const modeBtns = {
      solid: document.getElementById('btn-3d-solid'),
      backlit: document.getElementById('btn-3d-backlit'),
      wireframe: document.getElementById('btn-3d-wireframe')
    };

    Object.entries(modeBtns).forEach(([mode, btn]) => {
      btn.addEventListener('click', () => {
        Object.values(modeBtns).forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        sim3D.setRenderMode(mode);
      });
    });

    document.getElementById('btn-3d-reset-cam').addEventListener('click', () => sim3D.setCameraPreset('iso'));

    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => sim3D.setCameraPreset(btn.dataset.cam));
    });

    const foldSlider = document.getElementById('input-fold-progress');
    foldSlider.addEventListener('input', (e) => {
      if (state.isPlaying) setPlayState(false);
      const val = parseFloat(e.target.value);
      state.foldProgress = val / 100;
      document.getElementById('val-fold-percent').textContent = `${Math.round(val)}%`;
      sim3D.updateFold(state.foldProgress);
    });

    document.getElementById('btn-play-fold').addEventListener('click', () => {
      setPlayState(!state.isPlaying);
    });

    document.getElementById('btn-fold-flat').addEventListener('click', () => {
      setPlayState(false);
      state.foldProgress = 0;
      foldSlider.value = 0;
      document.getElementById('val-fold-percent').textContent = '0%';
      sim3D.updateFold(0);
    });

    document.getElementById('btn-fold-full').addEventListener('click', () => {
      setPlayState(false);
      state.foldProgress = 1;
      foldSlider.value = 100;
      document.getElementById('val-fold-percent').textContent = '100%';
      sim3D.updateFold(1);
    });

    // 6. 視圖模式切換（分割 / 2D / 3D）
    const stage = document.getElementById('canvas-stage');
    document.querySelectorAll('.view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        state.viewMode = view;
        document.querySelectorAll('.view-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        stage.classList.remove('view-split', 'view-2d', 'view-3d');
        stage.classList.add(`view-${view}`);
        setTimeout(() => sim3D.resize(), 40);
      });
    });

    // 7. 行動版側邊抽屜控制
    const sidebar = document.getElementById('control-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const openSidebar = () => {
      sidebar.classList.add('open');
      backdrop.classList.add('active');
    };
    const closeSidebar = () => {
      sidebar.classList.remove('open');
      backdrop.classList.remove('active');
    };

    document.getElementById('btn-toggle-sidebar').addEventListener('click', openSidebar);
    document.getElementById('btn-close-sidebar').addEventListener('click', closeSidebar);
    backdrop.addEventListener('click', closeSidebar);

    // 8. 主題切換（深色／淺色）
    document.getElementById('btn-theme-toggle').addEventListener('click', (e) => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', state.theme);
      const icon = e.currentTarget.querySelector('i');
      icon.className = state.theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    });

    // 9. 檔案匯出與實體列印彈窗
    document.getElementById('btn-export-svg').addEventListener('click', () => {
      window.OrigamiExporter.exportSVG(currentModel, state);
      showToast('已匯出向量 SVG 摺痕圖！', 'fa-solid fa-file-code');
    });

    document.getElementById('btn-export-png').addEventListener('click', () => {
      showToast('正在產生 300 DPI 高解析度 PNG…', 'fa-solid fa-spinner fa-spin');
      window.OrigamiExporter.exportPNG(currentModel, state, () => {
        showToast('PNG 圖檔下載完成！', 'fa-solid fa-file-image');
      });
    });

    const printModal = document.getElementById('print-modal');
    const helpModal = document.getElementById('help-modal');

    document.getElementById('btn-open-print-modal').addEventListener('click', () => {
      printModal.classList.remove('hidden');
    });

    document.getElementById('btn-help-modal').addEventListener('click', () => {
      helpModal.classList.remove('hidden');
    });

    document.querySelectorAll('.modal-close').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.close;
        if (targetId) document.getElementById(targetId).classList.add('hidden');
      });
    });

    [printModal, helpModal].forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.add('hidden');
      });
    });

    document.getElementById('btn-confirm-print').addEventListener('click', () => {
      const printOpts = {
        paperSize: document.getElementById('print-paper-size').value,
        lineOpacity: document.getElementById('print-line-opacity').value,
        includeLegend: document.getElementById('print-include-legend').checked,
        includeCropMarks: document.getElementById('print-include-crop').checked,
        includeBackPage: document.getElementById('print-include-back').checked
      };
      printModal.classList.add('hidden');
      window.OrigamiExporter.prepareAndPrint(currentModel, state, currentAnalysis, printOpts);
    });
  }

  /* ==========================================================================
     啟動入口
     ========================================================================== */
  function init() {
    const svgEl = document.getElementById('cp-svg');
    const svgViewport = document.getElementById('svg-viewport');
    const threeCanvas = document.getElementById('three-canvas');
    const threeViewport = document.getElementById('three-viewport');

    renderer2D = window.CreaseRenderer.createCreaseRenderer(svgEl, svgViewport, (edgeId) => {
      if (!currentModel) return;
      const edge = currentModel.edges.find((e) => e.id === edgeId);
      if (!edge || edge.type === 'B') return;
      edge.type = edge.type === 'M' ? 'V' : 'M';
      refreshViewsAndMath(true);
    });

    sim3D = window.OrigamiSimulator3D.createSimulator3D(threeCanvas, threeViewport);

    bindEvents();
    syncPatternUIControls();
    rebuildAll();

    // 初始化左下角可拖曳霓虹吉祥物
    window.MascotController.initMascot(showToast);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
