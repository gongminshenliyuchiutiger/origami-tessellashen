/**
 * 紙本實體列印與 SVG / PNG 檔案匯出模組
 */
(function (global) {
  'use strict';

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /**
   * 匯出向量 SVG 檔案（適合雷射切割、刻字機或向量軟體編輯）
   */
  function exportSVG(model, state) {
    const svgStr = global.CreaseRenderer.buildStandaloneSVG(model, {
      widthPx: 1400,
      heightPx: 1400,
      frontColor: state.frontColor,
      lineStyle: state.lineStyle,
      lineOpacity: 1,
      includeCropMarks: true
    });
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const filename = `origami-${state.patternId}-${state.cols}x${state.rows}.svg`;
    triggerDownload(blob, filename);
  }

  /**
   * 匯出高解析度 2400×2400 PNG（適合直接列印或分享）
   */
  function exportPNG(model, state, onDone) {
    const size = 2400;
    const svgStr = global.CreaseRenderer.buildStandaloneSVG(model, {
      widthPx: size,
      heightPx: size,
      frontColor: state.frontColor,
      lineStyle: state.lineStyle,
      lineOpacity: 1,
      includeCropMarks: true
    });

    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      URL.revokeObjectURL(url);

      canvas.toBlob((pngBlob) => {
        if (pngBlob) {
          const filename = `origami-${state.patternId}-${state.cols}x${state.rows}.png`;
          triggerDownload(pngBlob, filename);
        }
        if (typeof onDone === 'function') onDone();
      }, 'image/png');
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (typeof onDone === 'function') onDone();
    };

    img.src = url;
  }

  /**
   * 組裝實體紙本列印頁並啟動瀏覽器列印對話框
   */
  function prepareAndPrint(model, state, analysis, printOpts) {
    const container = document.getElementById('print-sheet-container');
    if (!container) return;

    const meta = global.OrigamiEngine.PATTERN_META[state.patternId] || {
      name: '鑲嵌摺紙',
      enName: 'Origami Tessellation'
    };

    // 依使用者選擇的紙張規格決定實際印刷寬度 (mm)
    const sizeMap = {
      a4: { label: 'A4 (210 × 297 mm)', svgMm: 176 },
      square15: { label: '正方形色紙 (150 × 150 mm)', svgMm: 150 },
      square20: { label: '大正方形紙 (200 × 200 mm)', svgMm: 186 },
      letter: { label: 'Letter (216 × 279 mm)', svgMm: 180 }
    };
    const spec = sizeMap[printOpts.paperSize] || sizeMap.a4;

    const frontSvg = global.CreaseRenderer.buildStandaloneSVG(model, {
      widthPx: 1000,
      heightPx: 1000,
      frontColor: '#ffffff',
      lineStyle: state.lineStyle,
      lineOpacity: parseFloat(printOpts.lineOpacity) || 0.65,
      includeCropMarks: printOpts.includeCropMarks
    });

    const headerHtml = printOpts.includeLegend
      ? `<div class="print-header-info">
          <div>
            <h2>${meta.name}（${meta.enName}）</h2>
            <p>陣列規模：${state.cols} × ${state.rows} ｜ 規格：${spec.label} ｜ 山線 ${analysis.mountainCount} 條・谷線 ${analysis.valleyCount} 條</p>
          </div>
          <div style="text-align:right;font-size:8.5pt;color:#475569;">
            <div>前川定理：${analysis.maekawaOk ? '符合 (|M-V|=2)' : `通過 ${analysis.maekawaPassed}/${analysis.interiorVertices} 頂點`}</div>
            <div>鑲嵌摺紙生成與模擬系統</div>
          </div>
        </div>`
      : '';

    const footerHtml = printOpts.includeLegend
      ? `<div class="print-legend-footer">
          <div>
            <strong>山線 (Mountain)</strong>：藍色實線／一點鏈線（往外凸折）　｜　
            <strong>谷線 (Valley)</strong>：紅色虛線（往內凹折）　｜　
            <strong>實黑外框</strong>：裁切邊界
          </div>
          <div>Copyright &copy; Liyuchiutiger Gongminshen</div>
        </div>`
      : '';

    let pagesHtml = `
      <div class="print-page">
        ${headerHtml}
        <div class="print-svg-frame" style="width:${spec.svgMm}mm;height:${spec.svgMm}mm;">
          ${frontSvg.replace('<svg ', `<svg style="width:100%;height:100%;display:block;" `)}
        </div>
        ${footerHtml}
      </div>
    `;

    // 若啟用雙面列印背面花紋，附印第 2 頁（已自動水平鏡像對齊）
    if (printOpts.includeBackPage) {
      const backSvg = global.CreaseRenderer.buildStandaloneSVG(model, {
        widthPx: 1000,
        heightPx: 1000,
        frontColor: '#ffffff',
        lineStyle: state.lineStyle,
        includeCropMarks: printOpts.includeCropMarks,
        isBackPattern: true,
        backColor: state.backColor,
        patternFill: state.patternFill,
        customImageDataUrl: state.customImageDataUrl
      });

      pagesHtml += `
        <div class="print-page">
          ${printOpts.includeLegend ? `<div class="print-header-info"><div><h2>${meta.name} — 背面花紋圖案（雙面列印頁）</h2><p>已自動水平鏡像，請採雙面列印長邊翻轉對齊裁切角標</p></div></div>` : ''}
          <div class="print-svg-frame" style="width:${spec.svgMm}mm;height:${spec.svgMm}mm;">
            ${backSvg.replace('<svg ', `<svg style="width:100%;height:100%;display:block;" `)}
          </div>
          ${footerHtml}
        </div>
      `;
    }

    container.innerHTML = pagesHtml;

    // 稍待 DOM 繪製完成再開啟系統列印視窗
    setTimeout(() => {
      window.print();
    }, 120);
  }

  global.OrigamiExporter = {
    exportSVG,
    exportPNG,
    prepareAndPrint
  };
})(window);
