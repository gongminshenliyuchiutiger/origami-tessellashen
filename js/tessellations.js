/**
 * 鑲嵌摺紙幾何與數學定理引擎 (Origami Tessellation Engine)
 * 負責產生 2D 摺痕展開圖拓樸 (vertices, edges, faces)、
 * 計算即時 3D 摺疊座標，以及驗證前川定理與川崎定理。
 */
(function (global) {
  'use strict';

  const PATTERN_META = {
    'square-twist': {
      name: '正方形扭轉',
      enName: 'Square Twist Tessellation',
      showAngle: false,
      showRatio: true,
      defaultCols: 3,
      defaultRows: 3,
      defaultAngle: 60,
      defaultRatio: 0.34,
      description: '最經典的鑲嵌摺紙基礎單元，透過四條風車狀褶條讓中心正方形旋轉 90° 並平摺。'
    },
    'miura-ori': {
      name: '三浦摺疊',
      enName: 'Miura-ori Rigid Origami',
      showAngle: true,
      showRatio: false,
      defaultCols: 4,
      defaultRows: 4,
      defaultAngle: 62,
      defaultRatio: 0.34,
      description: '日本天文物理學家三浦公亮發明的剛性摺紙，只需拉動兩角即可瞬間展開與收合。'
    },
    'waterbomb': {
      name: '水彈鑲嵌',
      enName: 'Waterbomb Tessellation',
      showAngle: true,
      showRatio: false,
      defaultCols: 4,
      defaultRows: 4,
      defaultAngle: 55,
      defaultRatio: 0.34,
      description: '由六條交會摺痕構成的高彈性立體結構，能產生優美的雙曲馬鞍與圓筒彎折。'
    },
    'yoshimura': {
      name: '吉村摺疊',
      enName: 'Yoshimura Diamond Pattern',
      showAngle: true,
      showRatio: false,
      defaultCols: 4,
      defaultRows: 4,
      defaultAngle: 58,
      defaultRatio: 0.34,
      description: '源自圓柱殼屈曲現象的經典菱形三角網格，摺疊後會自然形成堅固的拱形圓筒。'
    },
    'hex-twist': {
      name: '六角風車',
      enName: 'Hexagon Twist Tessellation',
      showAngle: false,
      showRatio: true,
      defaultCols: 2,
      defaultRows: 2,
      defaultAngle: 60,
      defaultRatio: 0.34,
      description: '六重對稱的蜂巢旋扭結構，六條放射褶條帶動中心六邊形旋轉，逆光下如萬花筒般迷人。'
    },
    'pleat-grid': {
      name: '波浪百褶',
      enName: 'Orthogonal Pleat Grid',
      showAngle: false,
      showRatio: false,
      defaultCols: 5,
      defaultRows: 4,
      defaultAngle: 60,
      defaultRatio: 0.34,
      description: '以交替山線與谷線組成的基礎百褶結構，適合初學者練習均勻壓痕與立體起皺。'
    }
  };

  /**
   * 建構具自動頂點去重與邊線去重能力的摺痕圖建構器
   */
  function createGraphBuilder(tol = 1e-4) {
    const vertices = [];
    const edges = [];
    const edgeMap = new Map();
    const faces = [];

    function addVertex(x, y, meta = {}) {
      for (let i = 0; i < vertices.length; i++) {
        const v = vertices[i];
        if (Math.abs(v.x - x) < tol && Math.abs(v.y - y) < tol) {
          v.meta = Object.assign(v.meta || {}, meta);
          return i;
        }
      }
      const idx = vertices.length;
      vertices.push({ id: idx, x, y, u: 0.5, v: 0.5, isBoundary: false, meta: { ...meta } });
      return idx;
    }

    function addEdge(v1, v2, type = 'M') {
      if (v1 === v2) return -1;
      const a = Math.min(v1, v2);
      const b = Math.max(v1, v2);
      const key = `${a}_${b}`;
      if (edgeMap.has(key)) {
        const existingIdx = edgeMap.get(key);
        // 邊界線優先權高於內部折線，或以顯式指定覆寫
        if (type === 'B') edges[existingIdx].type = 'B';
        return existingIdx;
      }
      const id = edges.length;
      edges.push({ id, v1: a, v2: b, type });
      edgeMap.set(key, id);
      return id;
    }

    function addFace(vIndices) {
      if (vIndices.length >= 3) {
        faces.push(vIndices.slice());
      }
    }

    function finalize(invertMV) {
      if (vertices.length === 0) {
        return { vertices, edges, faces, bounds: { minX: -1, maxX: 1, minY: -1, maxY: 1, width: 2, height: 2 } };
      }

      // 計算原始包圍盒並正規化至中心 (0, 0)，最大邊長為 2
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const v of vertices) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
      }
      const rawW = maxX - minX || 1;
      const rawH = maxY - minY || 1;
      const scale = 2.0 / Math.max(rawW, rawH);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;

      for (const v of vertices) {
        v.x = (v.x - cx) * scale;
        v.y = (v.y - cy) * scale;
        v.u = (v.x - (minX - cx) * scale) / (rawW * scale);
        v.v = 1 - (v.y - (minY - cy) * scale) / (rawH * scale);
      }

      const normMinX = (minX - cx) * scale;
      const normMaxX = (maxX - cx) * scale;
      const normMinY = (minY - cy) * scale;
      const normMaxY = (maxY - cy) * scale;

      // 標記邊界頂點
      const bTol = 1e-3;
      for (const v of vertices) {
        if (
          Math.abs(v.x - normMinX) < bTol ||
          Math.abs(v.x - normMaxX) < bTol ||
          Math.abs(v.y - normMinY) < bTol ||
          Math.abs(v.y - normMaxY) < bTol
        ) {
          v.isBoundary = true;
        }
      }

      // 依每個面統計邊被共享的次數，僅被 1 個面使用的邊自動標記為邊界線 B
      const faceEdgeCount = new Map();
      for (const f of faces) {
        for (let i = 0; i < f.length; i++) {
          const a = Math.min(f[i], f[(i + 1) % f.length]);
          const b = Math.max(f[i], f[(i + 1) % f.length]);
          const k = `${a}_${b}`;
          faceEdgeCount.set(k, (faceEdgeCount.get(k) || 0) + 1);
        }
      }
      for (const e of edges) {
        const k = `${e.v1}_${e.v2}`;
        if (faceEdgeCount.get(k) === 1) {
          e.type = 'B';
          vertices[e.v1].isBoundary = true;
          vertices[e.v2].isBoundary = true;
        }
      }

      // 若使用者選擇反轉山谷線
      if (invertMV) {
        for (const e of edges) {
          if (e.type === 'M') e.type = 'V';
          else if (e.type === 'V') e.type = 'M';
        }
      }

      return {
        vertices,
        edges,
        faces,
        bounds: {
          minX: normMinX,
          maxX: normMaxX,
          minY: normMinY,
          maxY: normMaxY,
          width: normMaxX - normMinX,
          height: normMaxY - normMinY
        }
      };
    }

    return { addVertex, addEdge, addFace, finalize };
  }

  /* ==========================================================================
     1. 正方形扭轉 (Square Twist Tessellation)
     ========================================================================== */
  function buildSquareTwist(params) {
    const { cols, rows, ratio, invertMV } = params;
    const g = createGraphBuilder(1e-4);
    const cellSize = 1.0;
    const r = Math.max(0.16, Math.min(0.46, ratio || 0.34));
    const h = r * 0.5; // 中心小正方形半邊長

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x0 = col * cellSize;
        const y0 = row * cellSize;
        const cx = x0 + 0.5;
        const cy = y0 + 0.5;
        const parity = (row + col) % 2 === 0 ? 1 : -1;

        // 單元 4 個角點
        const cBL = g.addVertex(x0, y0, { cellCol: col, cellRow: row, role: 'corner', parity });
        const cBR = g.addVertex(x0 + 1, y0, { cellCol: col, cellRow: row, role: 'corner', parity });
        const cTR = g.addVertex(x0 + 1, y0 + 1, { cellCol: col, cellRow: row, role: 'corner', parity });
        const cTL = g.addVertex(x0, y0 + 1, { cellCol: col, cellRow: row, role: 'corner', parity });

        // 中心扭轉正方形的 4 個頂點
        const iBL = g.addVertex(cx - h, cy - h, { cellCol: col, cellRow: row, role: 'inner', innerIdx: 0, parity });
        const iBR = g.addVertex(cx + h, cy - h, { cellCol: col, cellRow: row, role: 'inner', innerIdx: 1, parity });
        const iTR = g.addVertex(cx + h, cy + h, { cellCol: col, cellRow: row, role: 'inner', innerIdx: 2, parity });
        const iTL = g.addVertex(cx - h, cy + h, { cellCol: col, cellRow: row, role: 'inner', innerIdx: 3, parity });

        // 邊界上的 8 個褶條端點（每條邊 2 個點）
        const bL = g.addVertex(cx - h, y0, { cellCol: col, cellRow: row, role: 'edge', side: 'B', parity });
        const bR = g.addVertex(cx + h, y0, { cellCol: col, cellRow: row, role: 'edge', side: 'B', parity });
        const rB = g.addVertex(x0 + 1, cy - h, { cellCol: col, cellRow: row, role: 'edge', side: 'R', parity });
        const rT = g.addVertex(x0 + 1, cy + h, { cellCol: col, cellRow: row, role: 'edge', side: 'R', parity });
        const tR = g.addVertex(cx + h, y0 + 1, { cellCol: col, cellRow: row, role: 'edge', side: 'T', parity });
        const tL = g.addVertex(cx - h, y0 + 1, { cellCol: col, cellRow: row, role: 'edge', side: 'T', parity });
        const lT = g.addVertex(x0, cy + h, { cellCol: col, cellRow: row, role: 'edge', side: 'L', parity });
        const lB = g.addVertex(x0, cy - h, { cellCol: col, cellRow: row, role: 'edge', side: 'L', parity });

        const mainM = parity === 1 ? 'M' : 'V';
        const mainV = parity === 1 ? 'V' : 'M';

        // 中心正方形（4 條山線或谷線）
        g.addEdge(iBL, iBR, mainM);
        g.addEdge(iBR, iTR, mainM);
        g.addEdge(iTR, iTL, mainM);
        g.addEdge(iTL, iBL, mainM);

        // 8 條由中心正方形往四邊延伸的放射褶條（滿足每個內部頂點 |M-V| = 2：3 山 1 谷或 3 谷 1 山）
        if (parity === 1) {
          g.addEdge(iBL, bL, mainM);
          g.addEdge(iBL, lB, mainV);

          g.addEdge(iBR, rB, mainM);
          g.addEdge(iBR, bR, mainV);

          g.addEdge(iTR, tR, mainM);
          g.addEdge(iTR, rT, mainV);

          g.addEdge(iTL, lT, mainM);
          g.addEdge(iTL, tL, mainV);
        } else {
          g.addEdge(iBL, lB, mainM);
          g.addEdge(iBL, bL, mainV);

          g.addEdge(iBR, bR, mainM);
          g.addEdge(iBR, rB, mainV);

          g.addEdge(iTR, rT, mainM);
          g.addEdge(iTR, tR, mainV);

          g.addEdge(iTL, tL, mainM);
          g.addEdge(iTL, lT, mainV);
        }

        // 單元外框邊（相鄰單元共享處自動成為內部線，最外圍會於 finalize 轉為 B）
        const cellBorderType = mainV;
        g.addEdge(cBL, bL, cellBorderType);
        g.addEdge(bL, bR, cellBorderType);
        g.addEdge(bR, cBR, cellBorderType);

        g.addEdge(cBR, rB, cellBorderType);
        g.addEdge(rB, rT, cellBorderType);
        g.addEdge(rT, cTR, cellBorderType);

        g.addEdge(cTR, tR, cellBorderType);
        g.addEdge(tR, tL, cellBorderType);
        g.addEdge(tL, cTL, cellBorderType);

        g.addEdge(cTL, lT, cellBorderType);
        g.addEdge(lT, lB, cellBorderType);
        g.addEdge(lB, cBL, cellBorderType);

        // 9 個子面片（1 中心正方形 + 4 褶條矩形 + 4 角落矩形）
        g.addFace([iBL, iBR, iTR, iTL]);
        g.addFace([bL, bR, iBR, iBL]);
        g.addFace([iBR, rB, rT, iTR]);
        g.addFace([iTL, iTR, tR, tL]);
        g.addFace([lB, iBL, iTL, lT]);

        g.addFace([cBL, bL, iBL, lB]);
        g.addFace([bR, cBR, rB, iBR]);
        g.addFace([iTR, rT, cTR, tR]);
        g.addFace([lT, iTL, tL, cTL]);
      }
    }

    const model = g.finalize(invertMV);
    model.patternId = 'square-twist';
    model.params = { ...params };
    return model;
  }

  /* ==========================================================================
     2. 三浦摺疊 (Miura-ori Rigid Origami)
     ========================================================================== */
  function buildMiuraOri(params) {
    const { cols, rows, angle, invertMV } = params;
    const g = createGraphBuilder(1e-4);
    const rad = ((angle || 62) * Math.PI) / 180;
    const a = 1.0;
    const b = 1.0;
    const dx = a * Math.sin(rad);
    const dy = a * Math.cos(rad);

    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const rowArr = [];
      for (let c = 0; c <= cols; c++) {
        const x = c * dx;
        const y = r * b + (c % 2 === 1 ? dy : 0);
        const idx = g.addVertex(x, y, { r, c });
        rowArr.push(idx);
      }
      grid.push(rowArr);
    }

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isBorder = r === 0 || r === rows;
        const type = isBorder ? 'B' : (r % 2 === 0 ? 'M' : 'V');
        g.addEdge(grid[r][c], grid[r][c + 1], type);
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const isBorder = c === 0 || c === cols;
        // 滿足三浦摺疊前川定理：直向摺痕在奇偶列交錯，且與橫向鋸齒協調
        const type = isBorder ? 'B' : ((r + c) % 2 === 0 ? 'V' : 'M');
        g.addEdge(grid[r][c], grid[r + 1][c], type);
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.addFace([grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]]);
      }
    }

    const model = g.finalize(invertMV);
    model.patternId = 'miura-ori';
    model.params = { ...params };
    model.grid = grid;
    return model;
  }

  /* ==========================================================================
     3. 水彈鑲嵌 (Waterbomb Tessellation)
     ========================================================================== */
  function buildWaterbomb(params) {
    const { cols, rows, angle, invertMV } = params;
    const g = createGraphBuilder(1e-4);
    const aspect = Math.tan(((angle || 55) * Math.PI) / 180) * 0.65;
    const cw = 1.0;
    const ch = Math.max(0.55, Math.min(1.4, aspect));

    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const rowArr = [];
      for (let c = 0; c <= cols; c++) {
        rowArr.push(g.addVertex(c * cw, r * ch, { r, c, isCenter: false }));
      }
      grid.push(rowArr);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bl = grid[r][c];
        const br = grid[r][c + 1];
        const tr = grid[r + 1][c + 1];
        const tl = grid[r + 1][c];

        const cx = (c + 0.5) * cw;
        const cy = (r + 0.5) * ch;
        const midL = g.addVertex(c * cw, cy, { r: r + 0.5, c, isMid: true });
        const midR = g.addVertex((c + 1) * cw, cy, { r: r + 0.5, c: c + 1, isMid: true });
        const center = g.addVertex(cx, cy, { r: r + 0.5, c: c + 0.5, isCenter: true, parity: (r + c) % 2 });

        const diagType = (r + c) % 2 === 0 ? 'V' : 'M';
        const horizType = (r + c) % 2 === 0 ? 'M' : 'V';

        // 水彈單元的 6 條中心輻射摺線（4 對角 + 2 水平）
        g.addEdge(center, bl, diagType);
        g.addEdge(center, br, diagType);
        g.addEdge(center, tr, diagType);
        g.addEdge(center, tl, diagType);
        g.addEdge(center, midL, horizType);
        g.addEdge(center, midR, horizType);

        // 單元邊界摺痕
        g.addEdge(bl, br, horizType);
        g.addEdge(tl, tr, horizType);
        g.addEdge(bl, midL, diagType);
        g.addEdge(midL, tl, diagType);
        g.addEdge(br, midR, diagType);
        g.addEdge(midR, tr, diagType);

        // 6 個三角形面片
        g.addFace([bl, br, center]);
        g.addFace([br, midR, center]);
        g.addFace([midR, tr, center]);
        g.addFace([tr, tl, center]);
        g.addFace([tl, midL, center]);
        g.addFace([midL, bl, center]);
      }
    }

    const model = g.finalize(invertMV);
    model.patternId = 'waterbomb';
    model.params = { ...params };
    return model;
  }

  /* ==========================================================================
     4. 吉村摺疊 (Yoshimura Pattern)
     ========================================================================== */
  function buildYoshimura(params) {
    const { cols, rows, angle, invertMV } = params;
    const g = createGraphBuilder(1e-4);
    const cw = 1.0;
    const ch = Math.max(0.45, Math.min(1.2, Math.tan(((90 - (angle || 58)) * Math.PI) / 180)));

    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const rowArr = [];
      for (let c = 0; c <= cols; c++) {
        rowArr.push(g.addVertex(c * cw, r * ch, { r, c }));
      }
      grid.push(rowArr);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bl = grid[r][c];
        const br = grid[r][c + 1];
        const tr = grid[r + 1][c + 1];
        const tl = grid[r + 1][c];

        // 水平線為谷線，斜對角交替形成菱形山線
        g.addEdge(bl, br, 'V');
        g.addEdge(tl, tr, 'V');
        g.addEdge(bl, tl, 'V');
        g.addEdge(br, tr, 'V');

        if ((r + c) % 2 === 0) {
          g.addEdge(bl, tr, 'M');
          g.addFace([bl, br, tr]);
          g.addFace([bl, tr, tl]);
        } else {
          g.addEdge(br, tl, 'M');
          g.addFace([bl, br, tl]);
          g.addFace([br, tr, tl]);
        }
      }
    }

    const model = g.finalize(invertMV);
    model.patternId = 'yoshimura';
    model.params = { ...params };
    return model;
  }

  /* ==========================================================================
     5. 六角風車扭轉 (Hexagon Twist Tessellation)
     ========================================================================== */
  function buildHexTwist(params) {
    const { cols, rows, ratio, invertMV } = params;
    const g = createGraphBuilder(1e-4);
    const R = 1.0; // 外六邊形半徑
    const innerR = R * Math.max(0.2, Math.min(0.45, ratio || 0.34));
    const dx = R * 1.5;
    const dy = R * Math.sqrt(3);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 1 ? dy * 0.5 : 0);
        const outer = [];
        const inner = [];

        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const ox = cx + R * Math.cos(ang);
          const oy = cy + R * Math.sin(ang);
          outer.push(g.addVertex(ox, oy, { role: 'outer', cx, cy, k, col, row }));

          // 內六邊形微微旋轉 15 度形成風車旋扭感
          const iAng = ang + Math.PI / 12;
          const ix = cx + innerR * Math.cos(iAng);
          const iy = cy + innerR * Math.sin(iAng);
          inner.push(g.addVertex(ix, iy, { role: 'inner', cx, cy, k, col, row }));
        }

        // 中心六邊形（全山線）
        for (let k = 0; k < 6; k++) {
          g.addEdge(inner[k], inner[(k + 1) % 6], 'M');
          g.addEdge(outer[k], outer[(k + 1) % 6], 'V');

          // 風車放射褶條：每個內頂點連向兩條相鄰外頂點（一山一谷）
          g.addEdge(inner[k], outer[k], 'M');
          g.addEdge(inner[k], outer[(k + 1) % 6], 'V');

          // 兩個三角形組成一個梯形褶區
          g.addFace([inner[k], outer[k], outer[(k + 1) % 6]]);
          g.addFace([inner[k], outer[(k + 1) % 6], inner[(k + 1) % 6]]);
        }
        g.addFace(inner);
      }
    }

    const model = g.finalize(invertMV);
    model.patternId = 'hex-twist';
    model.params = { ...params };
    return model;
  }

  /* ==========================================================================
     6. 波浪百褶 (Pleat Grid)
     ========================================================================== */
  function buildPleatGrid(params) {
    const { cols, rows, invertMV } = params;
    const g = createGraphBuilder(1e-4);
    const grid = [];

    for (let r = 0; r <= rows; r++) {
      const rowArr = [];
      for (let c = 0; c <= cols; c++) {
        rowArr.push(g.addVertex(c, r, { r, c }));
      }
      grid.push(rowArr);
    }

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c < cols; c++) {
        const type = r === 0 || r === rows ? 'B' : (r % 2 === 1 ? 'M' : 'V');
        g.addEdge(grid[r][c], grid[r][c + 1], type);
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const type = c === 0 || c === cols ? 'B' : (c % 2 === 1 ? 'M' : 'V');
        g.addEdge(grid[r][c], grid[r + 1][c], type);
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.addFace([grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]]);
      }
    }

    const model = g.finalize(invertMV);
    model.patternId = 'pleat-grid';
    model.params = { ...params };
    return model;
  }

  /**
   * 統一建立入口
   */
  function generateTessellation(patternId, params) {
    switch (patternId) {
      case 'square-twist':
        return buildSquareTwist(params);
      case 'miura-ori':
        return buildMiuraOri(params);
      case 'waterbomb':
        return buildWaterbomb(params);
      case 'yoshimura':
        return buildYoshimura(params);
      case 'hex-twist':
        return buildHexTwist(params);
      case 'pleat-grid':
        return buildPleatGrid(params);
      default:
        return buildSquareTwist(params);
    }
  }

  /**
   * 根據摺疊進度 t ∈ [0, 1] 計算所有頂點的 3D 空間座標
   */
  function computeFoldedPositions(model, progress) {
    const t = Math.max(0, Math.min(1, progress));
    const verts = model.vertices;
    const out = new Array(verts.length);
    const invertSign = model.params && model.params.invertMV ? -1 : 1;

    if (t <= 1e-4) {
      for (let i = 0; i < verts.length; i++) {
        out[i] = { x: verts[i].x, y: verts[i].y, z: 0 };
      }
      return out;
    }

    const pid = model.patternId;

    if (pid === 'miura-ori') {
      // 三浦摺疊剛性運動學解析解
      const theta = t * (Math.PI * 0.44); // 摺疊二面角參數
      const alpha = ((model.params.angle || 62) * Math.PI) / 180;
      const cols = model.params.cols || 4;
      const rows = model.params.rows || 4;

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const H = Math.sin(alpha) * sinT;
      const S = Math.cos(alpha) / Math.sqrt(1 - H * H);
      const L = Math.sin(alpha) * cosT;
      const V = Math.tan(alpha) * Math.cos(theta);

      const scale = 2.0 / Math.max(cols * Math.sin(alpha), rows);
      const rawPos = [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

      for (let i = 0; i < verts.length; i++) {
        const { r, c } = verts[i].meta;
        const x = c * L * scale;
        const y = (r * Math.sqrt(Math.max(0.05, 1 - H * H)) + (c % 2 === 1 ? S : 0)) * scale;
        const z = (c % 2 === 1 ? H : 0) * scale * 0.9 * invertSign * (r % 2 === 0 ? 1 : 0.72);
        // 交替列山谷起伏
        const zRidge = ((r % 2 === 0 ? 1 : -1) * 0.28 * sinT * scale + (c % 2 === 1 ? 0.55 : -0.55) * H * scale) * invertSign;
        const px = x;
        const py = y + (c % 2 === 1 ? 0.1 * V * scale : 0);
        rawPos.push({ x: px, y: py, z: zRidge });
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      for (let i = 0; i < verts.length; i++) {
        out[i] = { x: rawPos[i].x - cx, y: rawPos[i].y - cy, z: rawPos[i].z };
      }
      return out;
    }

    if (pid === 'square-twist') {
      // 正方形扭轉：中心小正方形旋轉 0° → 90° 並立體抬升，周邊褶條同步收縮
      const cols = model.params.cols || 3;
      const rows = model.params.rows || 3;
      const r = model.params.ratio || 0.34;
      const shrink = 1 - t * r * 0.92;
      const rotAngle = t * (Math.PI * 0.48); // 最大近 90 度
      const zLift = Math.sin(t * Math.PI * 0.85) * (0.28 / Math.max(cols, rows)) * invertSign;
      const cellW = model.bounds.width / cols;
      const cellH = model.bounds.height / rows;

      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        const m = v.meta || {};
        if (m.role === 'inner') {
          const cellCx = model.bounds.minX + (m.cellCol + 0.5) * cellW;
          const cellCy = model.bounds.minY + (m.cellRow + 0.5) * cellH;
          const dir = (m.parity || 1) * invertSign;
          const ang = rotAngle * dir;
          const lx = v.x - cellCx;
          const ly = v.y - cellCy;
          const rx = lx * Math.cos(ang) - ly * Math.sin(ang);
          const ry = lx * Math.sin(ang) + ly * Math.cos(ang);
          out[i] = {
            x: cellCx * shrink + rx,
            y: cellCy * shrink + ry,
            z: zLift * 1.4 * dir
          };
        } else if (m.role === 'edge') {
          const dir = (m.parity || 1) * invertSign;
          out[i] = {
            x: v.x * shrink,
            y: v.y * shrink,
            z: zLift * 0.45 * dir
          };
        } else {
          out[i] = {
            x: v.x * shrink,
            y: v.y * shrink,
            z: -zLift * 0.35
          };
        }
      }
      return out;
    }

    if (pid === 'waterbomb') {
      // 水彈鑲嵌：展現雙向收縮 + 圓筒曲面彎折 + 星形凹凸
      const cols = model.params.cols || 4;
      const rows = model.params.rows || 4;
      const scale = 2.0 / Math.max(cols, rows);
      const bendRadius = 1.65 / (t * 0.85 + 0.001);

      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        const m = v.meta || {};
        const sx = v.x * (1 - 0.36 * t);
        const sy = v.y * (1 - 0.22 * t);

        let localZ = 0;
        if (m.isCenter) {
          localZ = (m.parity === 0 ? 1 : -1) * 0.32 * scale * Math.sin(t * Math.PI * 0.72) * invertSign;
        } else if (m.isMid) {
          localZ = -0.14 * scale * Math.sin(t * Math.PI * 0.72) * invertSign;
        } else {
          localZ = 0.08 * scale * Math.sin(t * Math.PI * 0.72) * invertSign;
        }

        // 沿 X 軸自然捲曲成優雅弧面
        const theta = sx / bendRadius;
        const bx = bendRadius * Math.sin(theta);
        const bz = bendRadius * (1 - Math.cos(theta)) * 0.65 * invertSign;

        out[i] = {
          x: bx,
          y: sy,
          z: localZ + bz - 0.15 * t * invertSign
        };
      }
      return out;
    }

    if (pid === 'yoshimura') {
      // 吉村摺疊：壓縮高度並捲曲為拱形圓筒
      const cols = model.params.cols || 4;
      const rows = model.params.rows || 4;
      const scale = 2.0 / Math.max(cols, rows);
      const archAngle = t * Math.PI * 0.68;

      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        const m = v.meta || {};
        const normX = v.x / (model.bounds.width * 0.5 || 1); // -1..1
        const theta = normX * archAngle;
        const radius = (model.bounds.width * 0.5) / (archAngle || 1);
        const zigZ = ((m.r + m.c) % 2 === 0 ? 1 : -1) * 0.22 * scale * Math.sin(t * Math.PI * 0.65) * invertSign;

        const rLocal = radius + zigZ;
        const x = rLocal * Math.sin(theta);
        const y = v.y * (1 - 0.35 * t);
        const z = (rLocal * Math.cos(theta) - radius) * invertSign;

        out[i] = { x, y, z };
      }
      return out;
    }

    if (pid === 'hex-twist') {
      // 六角風車：中心六邊形旋轉 0° → 60° 並立體浮起
      const cols = model.params.cols || 2;
      const rows = model.params.rows || 2;
      const shrink = 1 - 0.26 * t;
      const rot = t * (Math.PI / 3) * invertSign;
      const lift = Math.sin(t * Math.PI * 0.8) * (0.28 / Math.max(cols, rows)) * invertSign;

      // 預計算每個 (col, row) 單元的中心點（正規化後）
      const centers = new Map();
      for (const v of verts) {
        if (v.meta && v.meta.role === 'inner') {
          const key = `${v.meta.col}_${v.meta.row}`;
          if (!centers.has(key)) centers.set(key, { x: 0, y: 0, count: 0 });
          const c = centers.get(key);
          c.x += v.x;
          c.y += v.y;
          c.count += 1;
        }
      }
      for (const c of centers.values()) {
        c.x /= c.count;
        c.y /= c.count;
      }

      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        const m = v.meta || {};
        if (m.role === 'inner') {
          const key = `${m.col}_${m.row}`;
          const c = centers.get(key) || { x: 0, y: 0 };
          const lx = v.x - c.x;
          const ly = v.y - c.y;
          const rx = lx * Math.cos(rot) - ly * Math.sin(rot);
          const ry = lx * Math.sin(rot) + ly * Math.cos(rot);
          out[i] = {
            x: c.x * shrink + rx,
            y: c.y * shrink + ry,
            z: lift * 1.45
          };
        } else {
          out[i] = {
            x: v.x * shrink,
            y: v.y * shrink,
            z: -lift * 0.45
          };
        }
      }
      return out;
    }

    // 預設：波浪百褶 (pleat-grid)
    const cols = model.params.cols || 5;
    const rows = model.params.rows || 4;
    const scale = 2.0 / Math.max(cols, rows);
    const foldAng = t * (Math.PI * 0.42);
    const cosF = Math.cos(foldAng);
    const sinF = Math.sin(foldAng);

    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const m = v.meta || {};
      const x = v.x * cosF;
      const y = v.y * (1 - 0.18 * t);
      const z = ((m.c % 2 === 1 ? 0.45 : -0.45) + (m.r % 2 === 1 ? 0.22 : -0.22)) * scale * sinF * invertSign;
      out[i] = { x, y, z };
    }
    return out;
  }

  /**
   * 摺紙數學定理分析（山谷線統計、前川定理、川崎定理）
   */
  function analyzeCreasePattern(model) {
    let mountainCount = 0;
    let valleyCount = 0;
    let borderCount = 0;

    const adj = Array.from({ length: model.vertices.length }, () => []);

    for (const e of model.edges) {
      if (e.type === 'M') mountainCount++;
      else if (e.type === 'V') valleyCount++;
      else borderCount++;

      adj[e.v1].push({ to: e.v2, type: e.type });
      adj[e.v2].push({ to: e.v1, type: e.type });
    }

    let interiorVertices = 0;
    let maekawaPassed = 0;
    let kawasakiPassed = 0;

    for (let i = 0; i < model.vertices.length; i++) {
      const v = model.vertices[i];
      if (v.isBoundary) continue;

      const neighbors = adj[i].filter((n) => n.type === 'M' || n.type === 'V');
      if (neighbors.length < 2) continue;

      interiorVertices++;

      // 前川定理：|M - V| = 2
      let m = 0, val = 0;
      for (const n of neighbors) {
        if (n.type === 'M') m++;
        else if (n.type === 'V') val++;
      }
      if (Math.abs(m - val) === 2) {
        maekawaPassed++;
      }

      // 川崎定理：依角度排序相鄰邊，奇數號夾角總和 ≈ 180° (π)
      if (neighbors.length % 2 === 0) {
        const angles = neighbors
          .map((n) => {
            const target = model.vertices[n.to];
            return Math.atan2(target.y - v.y, target.x - v.x);
          })
          .sort((a, b) => a - b);

        let altSum = 0;
        for (let k = 0; k < angles.length; k += 2) {
          const next = k + 1 < angles.length ? angles[k + 1] : angles[0] + Math.PI * 2;
          altSum += next - angles[k];
        }
        if (Math.abs(altSum - Math.PI) < 0.08) {
          kawasakiPassed++;
        }
      }
    }

    return {
      mountainCount,
      valleyCount,
      borderCount,
      vertexCount: model.vertices.length,
      faceCount: model.faces.length,
      interiorVertices,
      maekawaPassed,
      kawasakiPassed,
      maekawaOk: interiorVertices > 0 && maekawaPassed === interiorVertices,
      kawasakiOk: interiorVertices > 0 && kawasakiPassed === interiorVertices
    };
  }

  global.OrigamiEngine = {
    PATTERN_META,
    generateTessellation,
    computeFoldedPositions,
    analyzeCreasePattern
  };
})(window);
