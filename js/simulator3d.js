/**
 * 3D 即時摺紙模擬器模組 (Three.js Origami Simulator)
 * 支援雙面獨立材質與花紋貼圖、即時摺疊變形、實體／逆光透視／線框模式與軌道相機控制
 */
(function (global) {
  'use strict';

  /**
   * 動態產生背面花紋的離屏 CanvasTexture
   */
  function createBackPatternTexture(patternFill, backColor, customImg) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (patternFill === 'custom' && customImg) {
      const iw = customImg.naturalWidth || customImg.width || size;
      const ih = customImg.naturalHeight || customImg.height || size;
      const scale = Math.max(size / iw, size / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(customImg, (size - dw) / 2, (size - dh) / 2, dw, dh);
    } else if (patternFill === 'seigaiha') {
      ctx.fillStyle = backColor;
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 2.2;
      const stepX = 64;
      const stepY = 32;
      for (let row = -1; row <= size / stepY + 1; row++) {
        for (let col = -1; col <= size / stepX + 1; col++) {
          const cx = col * stepX + (row % 2 === 0 ? 0 : stepX / 2);
          const cy = row * stepY;
          [26, 18, 10].forEach((r) => {
            ctx.beginPath();
            ctx.arc(cx, cy, r, Math.PI, 0, false);
            ctx.stroke();
          });
        }
      }
    } else if (patternFill === 'geometric') {
      ctx.fillStyle = backColor;
      ctx.fillRect(0, 0, size, size);
      const cell = 64;
      for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + cell / 2, y + 4);
          ctx.lineTo(x + cell - 4, y + cell / 2);
          ctx.lineTo(x + cell / 2, y + cell - 4);
          ctx.lineTo(x + 4, y + cell / 2);
          ctx.closePath();
          ctx.stroke();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.beginPath();
          ctx.moveTo(x + cell / 2, y + 14);
          ctx.lineTo(x + cell - 14, y + cell / 2);
          ctx.lineTo(x + cell / 2, y + cell - 14);
          ctx.lineTo(x + 14, y + cell / 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (patternFill === 'gradient') {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, backColor);
      grad.addColorStop(0.5, '#06b6d4');
      grad.addColorStop(1, '#ec4899');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    } else {
      ctx.fillStyle = backColor;
      ctx.fillRect(0, 0, size, size);
      // 細緻和紙纖維噪點
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      for (let i = 0; i < 600; i++) {
        ctx.fillRect(Math.random() * size, Math.random() * size, 3, 1);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }

  /**
   * 建立 3D 模擬器實例
   */
  function createSimulator3D(canvasEl, containerEl) {
    const THREE = global.THREE;
    if (!THREE) {
      return {
        setModel() {},
        updateFold() {},
        updateAppearance() {},
        setRenderMode() {},
        setCameraPreset() {},
        resize() {}
      };
    }

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(1.85, -2.05, 2.35);
    camera.up.set(0, 0, 1);

    const controls = new THREE.OrbitControls(camera, canvasEl);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.1;
    controls.maxDistance = 9.0;

    // 柔和三點燈光設計 + 逆光背燈
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.58);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(3.2, -2.5, 4.5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.42);
    fillLight.position.set(-3.5, 2.8, 2.2);
    scene.add(fillLight);

    const backLight = new THREE.PointLight(0xfbbf24, 0.35, 12);
    backLight.position.set(0, 0, -2.2);
    scene.add(backLight);

    // 摺紙群組容器
    const origamiGroup = new THREE.Group();
    scene.add(origamiGroup);

    // 參考網格底盤（淡淡工藝座標格）
    const gridHelper = new THREE.GridHelper(3.4, 14, 0x38bdf8, 0x334155);
    gridHelper.rotation.x = Math.PI / 2;
    gridHelper.position.z = -0.65;
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = 0.18;
    scene.add(gridHelper);

    let currentModel = null;
    let currentProgress = 0.55;
    let renderMode = 'solid'; // solid | backlit | wireframe

    let frontMesh = null;
    let backMesh = null;
    let creaseLines = null;
    let backTexture = null;

    // 記錄面片三角化對應表，方便摺疊動畫只更新 position buffer（超高效能 60fps！）
    let triVertIndices = [];
    let edgeVertPairs = [];

    let appearance = {
      frontColor: '#f8fafc',
      backColor: '#7c3aed',
      patternFill: 'seigaiha',
      customImg: null
    };

    function disposeMeshGroup() {
      while (origamiGroup.children.length > 0) {
        const obj = origamiGroup.children[0];
        origamiGroup.remove(obj);
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      }
      frontMesh = null;
      backMesh = null;
      creaseLines = null;
    }

    function buildGeometryForModel(model) {
      disposeMeshGroup();
      currentModel = model;
      triVertIndices = [];
      edgeVertPairs = [];

      // 將所有多邊形面扇形三角化（Convex Fan Triangulation）
      for (const face of model.faces) {
        for (let i = 1; i < face.length - 1; i++) {
          triVertIndices.push(face[0], face[i], face[i + 1]);
        }
      }

      const triCount = triVertIndices.length;
      const positions = new Float32Array(triCount * 3);
      const uvs = new Float32Array(triCount * 2);

      for (let i = 0; i < triCount; i++) {
        const v = model.vertices[triVertIndices[i]];
        positions[i * 3] = v.x;
        positions[i * 3 + 1] = v.y;
        positions[i * 3 + 2] = 0;
        uvs[i * 2] = v.u;
        uvs[i * 2 + 1] = v.v;
      }

      const frontGeo = new THREE.BufferGeometry();
      frontGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      frontGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      frontGeo.computeVertexNormals();

      const backGeo = frontGeo.clone();

      if (backTexture) backTexture.dispose();
      backTexture = createBackPatternTexture(
        appearance.patternFill,
        appearance.backColor,
        appearance.customImg
      );

      const frontMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(appearance.frontColor),
        roughness: 0.72,
        metalness: 0.04,
        side: THREE.FrontSide,
        flatShading: true
      });

      const backMat = new THREE.MeshStandardMaterial({
        map: backTexture,
        roughness: 0.65,
        metalness: 0.05,
        side: THREE.BackSide,
        flatShading: true
      });

      frontMesh = new THREE.Mesh(frontGeo, frontMat);
      backMesh = new THREE.Mesh(backGeo, backMat);
      origamiGroup.add(frontMesh);
      origamiGroup.add(backMesh);

      // 建立 3D 摺線覆蓋層（清楚呈現山線與谷線）
      const linePositions = new Float32Array(model.edges.length * 2 * 3);
      const lineColors = new Float32Array(model.edges.length * 2 * 3);

      const colM = new THREE.Color(0x3b82f6);
      const colV = new THREE.Color(0xf43f5e);
      const colB = new THREE.Color(0x0f172a);

      for (let i = 0; i < model.edges.length; i++) {
        const e = model.edges[i];
        edgeVertPairs.push(e.v1, e.v2);
        const c = e.type === 'M' ? colM : e.type === 'V' ? colV : colB;
        lineColors[i * 6 + 0] = c.r;
        lineColors[i * 6 + 1] = c.g;
        lineColors[i * 6 + 2] = c.b;
        lineColors[i * 6 + 3] = c.r;
        lineColors[i * 6 + 4] = c.g;
        lineColors[i * 6 + 5] = c.b;
      }

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
      lineGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));

      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72
      });

      creaseLines = new THREE.LineSegments(lineGeo, lineMat);
      origamiGroup.add(creaseLines);

      applyRenderMode();
      updateFold(currentProgress);
    }

    function applyRenderMode() {
      if (!frontMesh || !backMesh || !creaseLines) return;

      if (renderMode === 'backlit') {
        // 逆光透視模式：暖光半透明紙張層疊感
        frontMesh.material.wireframe = false;
        backMesh.material.wireframe = false;
        frontMesh.material.transparent = true;
        backMesh.material.transparent = true;
        frontMesh.material.opacity = 0.56;
        backMesh.material.opacity = 0.56;
        frontMesh.material.emissive = new THREE.Color(0xf59e0b);
        frontMesh.material.emissiveIntensity = 0.28;
        backMesh.material.emissive = new THREE.Color(0xfde68a);
        backMesh.material.emissiveIntensity = 0.2;
        frontMesh.material.depthWrite = false;
        backMesh.material.depthWrite = false;
        backLight.intensity = 1.85;
        creaseLines.material.opacity = 0.4;
      } else if (renderMode === 'wireframe') {
        frontMesh.material.wireframe = true;
        backMesh.material.wireframe = true;
        frontMesh.material.transparent = true;
        backMesh.material.transparent = true;
        frontMesh.material.opacity = 0.85;
        backMesh.material.opacity = 0.3;
        frontMesh.material.emissive = new THREE.Color(0x000000);
        frontMesh.material.emissiveIntensity = 0;
        backMesh.material.emissive = new THREE.Color(0x000000);
        backMesh.material.emissiveIntensity = 0;
        frontMesh.material.depthWrite = true;
        backMesh.material.depthWrite = true;
        backLight.intensity = 0.3;
        creaseLines.material.opacity = 0.95;
      } else {
        // 實體和紙模式
        frontMesh.material.wireframe = false;
        backMesh.material.wireframe = false;
        frontMesh.material.transparent = false;
        backMesh.material.transparent = false;
        frontMesh.material.opacity = 1;
        backMesh.material.opacity = 1;
        frontMesh.material.emissive = new THREE.Color(0x000000);
        frontMesh.material.emissiveIntensity = 0;
        backMesh.material.emissive = new THREE.Color(0x000000);
        backMesh.material.emissiveIntensity = 0;
        frontMesh.material.depthWrite = true;
        backMesh.material.depthWrite = true;
        backLight.intensity = 0.35;
        creaseLines.material.opacity = 0.65;
      }

      frontMesh.material.needsUpdate = true;
      backMesh.material.needsUpdate = true;
    }

    function updateFold(progress) {
      currentProgress = Math.max(0, Math.min(1, progress));
      if (!currentModel || !frontMesh || !backMesh || !creaseLines) return;

      const pts = global.OrigamiEngine.computeFoldedPositions(currentModel, currentProgress);
      const fPos = frontMesh.geometry.attributes.position.array;
      const bPos = backMesh.geometry.attributes.position.array;

      for (let i = 0; i < triVertIndices.length; i++) {
        const p = pts[triVertIndices[i]];
        const idx = i * 3;
        fPos[idx] = p.x;
        fPos[idx + 1] = p.y;
        fPos[idx + 2] = p.z;

        bPos[idx] = p.x;
        bPos[idx + 1] = p.y;
        bPos[idx + 2] = p.z;
      }

      frontMesh.geometry.attributes.position.needsUpdate = true;
      backMesh.geometry.attributes.position.needsUpdate = true;
      frontMesh.geometry.computeVertexNormals();
      backMesh.geometry.computeVertexNormals();

      const lPos = creaseLines.geometry.attributes.position.array;
      for (let i = 0; i < edgeVertPairs.length; i++) {
        const p = pts[edgeVertPairs[i]];
        const idx = i * 3;
        lPos[idx] = p.x;
        lPos[idx + 1] = p.y;
        lPos[idx + 2] = p.z + 0.0025; // 微量偏移避免 Z-fighting
      }
      creaseLines.geometry.attributes.position.needsUpdate = true;
    }

    function updateAppearance(newAppearance) {
      appearance = Object.assign({}, appearance, newAppearance);
      if (!frontMesh || !backMesh) return;

      frontMesh.material.color.set(appearance.frontColor);

      if (backTexture) backTexture.dispose();
      backTexture = createBackPatternTexture(
        appearance.patternFill,
        appearance.backColor,
        appearance.customImg
      );
      backMesh.material.map = backTexture;
      backMesh.material.needsUpdate = true;
    }

    function setRenderMode(mode) {
      renderMode = mode;
      applyRenderMode();
    }

    function setCameraPreset(preset) {
      controls.target.set(0, 0, 0);
      if (preset === 'top') {
        camera.position.set(0, -0.01, 3.1);
      } else if (preset === 'side') {
        camera.position.set(0, -3.2, 0.55);
      } else if (preset === 'back') {
        camera.position.set(-1.6, 1.8, -2.5);
      } else {
        // iso 立體等角
        camera.position.set(1.85, -2.05, 2.35);
      }
      controls.update();
    }

    function resize() {
      const w = containerEl.clientWidth || 1;
      const h = containerEl.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    // 監聽容器大小變化（響應式與分割切換自動適應）
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => resize());
      ro.observe(containerEl);
    }
    window.addEventListener('resize', resize);
    resize();

    // 啟動持續渲染迴圈
    function animate() {
      requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    }
    animate();

    return {
      setModel: buildGeometryForModel,
      updateFold,
      updateAppearance,
      setRenderMode,
      setCameraPreset,
      resize
    };
  }

  global.OrigamiSimulator3D = {
    createSimulator3D
  };
})(window);
