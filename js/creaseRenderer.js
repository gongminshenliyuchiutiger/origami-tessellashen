/**
 * 2D 摺痕展開圖 (Crease Pattern) 向量 SVG 渲染與互動模組
 */
(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  /**
   * 依據線條樣式標準回傳山線、谷線與邊界線的繪製屬性
   */
  function getLineStyles(styleMode, opacity = 1) {
    if (styleMode === 'classic') {
      return {
        M: { stroke: '#1d4ed8', dash: '10,4,2,4', width: 2.0, opacity },
        V: { stroke: '#dc2626', dash: '6,5', width: 1.9, opacity },
        B: { stroke: '#0f172a', dash: 'none', width: 2.6, opacity: 1 }
      };
    }
    if (styleMode === 'mono') {
      return {
        M: { stroke: '#111827', dash: 'none', width: 1.8, opacity },
        V: { stroke: '#475569', dash: '6,5', width: 1.6, opacity },
        B: { stroke: '#000000', dash: 'none', width: 2.6, opacity: 1 }
      };
    }
    // standard：國際色彩標準（藍實線山／紅虛線谷）
    return {
      M: { stroke: '#2563eb', dash: 'none', width: 2.0, opacity },
      V: { stroke: '#e11d48', dash: '7,5', width: 2.0, opacity },
      B: { stroke: '#0f172a', dash: 'none', width: 2.6, opacity: 1 }
    };
  }

  /**
   * 建立 2D 互動渲染器實例
   */
  function createCreaseRenderer(svgEl, viewportEl, onEdgeToggle) {
    let currentModel = null;
    let currentOptions = {
      frontColor: '#f8fafc',
      lineStyle: 'standard',
      editMode: false
    };

    // 檢視轉換狀態（縮放與平移）
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let isPanning = false;
    let panStartX = 0;
    let panStartY = 0;

    function updateTransform() {
      const g = svgEl.querySelector('#cp-root-group');
      if (g) {
        g.setAttribute('transform', `translate(${300 + panX}, ${300 + panY}) scale(${zoom})`);
      }
    }

    function resetView() {
      zoom = 1;
      panX = 0;
      panY = 0;
      updateTransform();
    }

    function zoomBy(factor) {
      zoom = Math.max(0.45, Math.min(4.5, zoom * factor));
      updateTransform();
    }

    // 綁定滑鼠滾輪縮放與拖曳平移
    viewportEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        zoomBy(factor);
      },
      { passive: false }
    );

    viewportEl.addEventListener('pointerdown', (e) => {
      if (e.target.classList && e.target.classList.contains('editable') && currentOptions.editMode) {
        return;
      }
      isPanning = true;
      panStartX = e.clientX - panX;
      panStartY = e.clientY - panY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!isPanning) return;
      panX = e.clientX - panStartX;
      panY = e.clientY - panStartY;
      updateTransform();
    });

    window.addEventListener('pointerup', () => {
      isPanning = false;
    });

    function render(model, options = {}) {
      currentModel = model;
      currentOptions = Object.assign({}, currentOptions, options);

      const styles = getLineStyles(currentOptions.lineStyle, 1);
      const scale = 230; // 將 [-1, 1] 對應至 460×460 畫布區

      while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);

      const rootG = document.createElementNS(SVG_NS, 'g');
      rootG.setAttribute('id', 'cp-root-group');
      rootG.setAttribute('transform', `translate(${300 + panX}, ${300 + panY}) scale(${zoom})`);

      // 繪製紙張多邊形面底色
      const facesG = document.createElementNS(SVG_NS, 'g');
      facesG.setAttribute('id', 'cp-faces');
      for (const face of model.faces) {
        const poly = document.createElementNS(SVG_NS, 'polygon');
        const pts = face
          .map((vi) => {
            const v = model.vertices[vi];
            return `${(v.x * scale).toFixed(2)},${(-v.y * scale).toFixed(2)}`;
          })
          .join(' ');
        poly.setAttribute('points', pts);
        poly.setAttribute('fill', currentOptions.frontColor || '#f8fafc');
        poly.setAttribute('stroke', 'none');
        facesG.appendChild(poly);
      }
      rootG.appendChild(facesG);

      // 繪製摺痕線段（先畫內部 M/V，最後畫外框 B）
      const edgesG = document.createElementNS(SVG_NS, 'g');
      edgesG.setAttribute('id', 'cp-edges');
      const sortedEdges = model.edges.slice().sort((a, b) => (a.type === 'B' ? 1 : -1) - (b.type === 'B' ? 1 : -1));

      for (const edge of sortedEdges) {
        const v1 = model.vertices[edge.v1];
        const v2 = model.vertices[edge.v2];
        const st = styles[edge.type] || styles.M;

        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', (v1.x * scale).toFixed(2));
        line.setAttribute('y1', (-v1.y * scale).toFixed(2));
        line.setAttribute('x2', (v2.x * scale).toFixed(2));
        line.setAttribute('y2', (-v2.y * scale).toFixed(2));
        line.setAttribute('stroke', st.stroke);
        line.setAttribute('stroke-width', st.width);
        line.setAttribute('stroke-linecap', 'round');
        if (st.dash && st.dash !== 'none') {
          line.setAttribute('stroke-dasharray', st.dash);
        }
        line.classList.add('crease-line');
        if (edge.type !== 'B') {
          line.classList.add('editable');
          line.dataset.edgeId = String(edge.id);
          line.addEventListener('click', (ev) => {
            if (!currentOptions.editMode) return;
            ev.stopPropagation();
            if (typeof onEdgeToggle === 'function') {
              onEdgeToggle(edge.id);
            }
          });
        }
        edgesG.appendChild(line);
      }
      rootG.appendChild(edgesG);

      // 繪製內部頂點小圓點（編輯模式下方便辨識交會點）
      if (currentOptions.editMode) {
        const dotsG = document.createElementNS(SVG_NS, 'g');
        for (const v of model.vertices) {
          if (v.isBoundary) continue;
          const dot = document.createElementNS(SVG_NS, 'circle');
          dot.setAttribute('cx', (v.x * scale).toFixed(2));
          dot.setAttribute('cy', (-v.y * scale).toFixed(2));
          dot.setAttribute('r', '2.8');
          dot.setAttribute('fill', '#f59e0b');
          dot.setAttribute('pointer-events', 'none');
          dotsG.appendChild(dot);
        }
        rootG.appendChild(dotsG);
      }

      svgEl.appendChild(rootG);
      viewportEl.classList.toggle('edit-mode-active', !!currentOptions.editMode);
    }

    return {
      render,
      resetView,
      zoomBy,
      setEditMode(flag) {
        currentOptions.editMode = !!flag;
        if (currentModel) render(currentModel, currentOptions);
      }
    };
  }

  /**
   * 產生獨立可匯出／可列印的高精度向量 SVG 字串
   */
  function buildStandaloneSVG(model, options = {}) {
    const {
      widthPx = 1200,
      heightPx = 1200,
      frontColor = '#ffffff',
      lineStyle = 'standard',
      lineOpacity = 1,
      includeCropMarks = false,
      isBackPattern = false,
      backColor = '#7c3aed',
      patternFill = 'solid',
      customImageDataUrl = null
    } = options;

    const styles = getLineStyles(lineStyle, lineOpacity);
    const pad = Math.round(Math.min(widthPx, heightPx) * 0.08);
    const drawW = widthPx - pad * 2;
    const drawH = heightPx - pad * 2;
    const scale = Math.min(drawW / (model.bounds.width || 2), drawH / (model.bounds.height || 2));
    const cx = widthPx / 2;
    const cy = heightPx / 2;

    const mapX = (x) => (cx + x * scale).toFixed(2);
    const mapY = (y) => (cy - y * scale).toFixed(2);

    const minX = parseFloat(mapX(model.bounds.minX));
    const maxX = parseFloat(mapX(model.bounds.maxX));
    const minY = parseFloat(mapY(model.bounds.maxY));
    const maxY = parseFloat(mapY(model.bounds.minY));

    let defs = '';
    let faceFill = frontColor;

    if (isBackPattern) {
      if (patternFill === 'custom' && customImageDataUrl) {
        defs = `<defs>
          <pattern id="back-custom-img" patternUnits="userSpaceOnUse" x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}">
            <image href="${customImageDataUrl}" x="0" y="0" width="${maxX - minX}" height="${maxY - minY}" preserveAspectRatio="xMidYMid slice" />
          </pattern>
        </defs>`;
        faceFill = 'url(#back-custom-img)';
      } else if (patternFill === 'seigaiha') {
        defs = `<defs>
          <pattern id="back-seigaiha" width="60" height="30" patternUnits="userSpaceOnUse">
            <rect width="60" height="30" fill="${backColor}" />
            <circle cx="30" cy="30" r="24" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
            <circle cx="30" cy="30" r="16" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="2"/>
            <circle cx="30" cy="30" r="8" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>
            <circle cx="0" cy="15" r="24" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
            <circle cx="60" cy="15" r="24" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
          </pattern>
        </defs>`;
        faceFill = 'url(#back-seigaiha)';
      } else if (patternFill === 'geometric') {
        defs = `<defs>
          <pattern id="back-geo" width="48" height="48" patternUnits="userSpaceOnUse">
            <rect width="48" height="48" fill="${backColor}" />
            <polygon points="24,2 46,24 24,46 2,24" fill="none" stroke="rgba(255,255,255,0.32)" stroke-width="2"/>
            <polygon points="24,11 37,24 24,37 11,24" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.25)" stroke-width="1.5"/>
          </pattern>
        </defs>`;
        faceFill = 'url(#back-geo)';
      } else if (patternFill === 'gradient') {
        defs = `<defs>
          <linearGradient id="back-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${backColor}" />
            <stop offset="50%" stop-color="#06b6d4" />
            <stop offset="100%" stop-color="#ec4899" />
          </linearGradient>
        </defs>`;
        faceFill = 'url(#back-grad)';
      } else {
        faceFill = backColor;
      }
    }

    const facePolys = model.faces
      .map((f) => {
        const pts = f
          .map((vi) => {
            const v = model.vertices[vi];
            // 背面列印時水平鏡像以利雙面列印精準對齊
            const vx = isBackPattern ? -v.x : v.x;
            return `${mapX(vx)},${mapY(v.y)}`;
          })
          .join(' ');
        return `<polygon points="${pts}" fill="${faceFill}" stroke="none" />`;
      })
      .join('\n');

    let edgeLines = '';
    if (!isBackPattern) {
      const strokeScale = widthPx / 600;
      const sortedEdges = model.edges.slice().sort((a, b) => (a.type === 'B' ? 1 : -1) - (b.type === 'B' ? 1 : -1));
      edgeLines = sortedEdges
        .map((e) => {
          const v1 = model.vertices[e.v1];
          const v2 = model.vertices[e.v2];
          const st = styles[e.type] || styles.M;
          const dashAttr = st.dash && st.dash !== 'none' ? ` stroke-dasharray="${st.dash}"` : '';
          return `<line x1="${mapX(v1.x)}" y1="${mapY(v1.y)}" x2="${mapX(v2.x)}" y2="${mapY(v2.y)}" stroke="${st.stroke}" stroke-width="${(st.width * strokeScale * 0.72).toFixed(2)}" stroke-opacity="${st.opacity}" stroke-linecap="round"${dashAttr} />`;
        })
        .join('\n');
    } else {
      // 背面僅印外框淡色裁切參考線
      edgeLines = model.edges
        .filter((e) => e.type === 'B')
        .map((e) => {
          const v1 = model.vertices[e.v1];
          const v2 = model.vertices[e.v2];
          return `<line x1="${mapX(-v1.x)}" y1="${mapY(v1.y)}" x2="${mapX(-v2.x)}" y2="${mapY(v2.y)}" stroke="rgba(15,23,42,0.55)" stroke-width="1.5" stroke-dasharray="4,4" />`;
        })
        .join('\n');
    }

    let cropMarks = '';
    if (includeCropMarks) {
      const len = Math.max(14, Math.round(pad * 0.42));
      const gap = 8;
      cropMarks = `
        <g stroke="#0f172a" stroke-width="1.5" opacity="0.85">
          <line x1="${minX - gap - len}" y1="${minY}" x2="${minX - gap}" y2="${minY}" />
          <line x1="${minX}" y1="${minY - gap - len}" x2="${minX}" y2="${minY - gap}" />

          <line x1="${maxX + gap}" y1="${minY}" x2="${maxX + gap + len}" y2="${minY}" />
          <line x1="${maxX}" y1="${minY - gap - len}" x2="${maxX}" y2="${minY - gap}" />

          <line x1="${minX - gap - len}" y1="${maxY}" x2="${minX - gap}" y2="${maxY}" />
          <line x1="${minX}" y1="${maxY + gap}" x2="${minX}" y2="${maxY + gap + len}" />

          <line x1="${maxX + gap}" y1="${maxY}" x2="${maxX + gap + len}" y2="${maxY}" />
          <line x1="${maxX}" y1="${maxY + gap}" x2="${maxX}" y2="${maxY + gap + len}" />
        </g>`;
    }

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widthPx} ${heightPx}" width="${widthPx}" height="${heightPx}">
  ${defs}
  <rect width="100%" height="100%" fill="#ffffff" />
  <g>${facePolys}</g>
  <g>${edgeLines}</g>
  ${cropMarks}
</svg>`;
  }

  global.CreaseRenderer = {
    createCreaseRenderer,
    buildStandaloneSVG,
    getLineStyles
  };
})(window);
