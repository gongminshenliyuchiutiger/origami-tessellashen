/**
 * 左下角可自由拖曳霓虹吉祥物互動模組
 * 支援滑鼠與觸控拖曳至網頁任意位置、視窗邊界防呆與雙擊歸位
 */
(function (global) {
  'use strict';

  function initMascot(onNotify) {
    const widget = document.getElementById('mascot-widget');
    if (!widget) return;

    let isDragging = false;
    let pointerId = null;
    let offsetX = 0;
    let offsetY = 0;
    let hasMoved = false;

    function clampPosition(left, top) {
      const rect = widget.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      return {
        x: Math.min(Math.max(8, left), maxX),
        y: Math.min(Math.max(8, top), maxY)
      };
    }

    function resetToBottomLeft() {
      widget.style.left = '';
      widget.style.top = '';
      widget.style.bottom = '';
      widget.style.right = '';
      if (typeof onNotify === 'function') {
        onNotify('吉祥物已回到左下角！', 'fa-solid fa-house');
      }
    }

    widget.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const rect = widget.getBoundingClientRect();
      isDragging = true;
      hasMoved = false;
      pointerId = e.pointerId;
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;

      // 切換為 left / top 精準定位，解除 bottom 限制
      widget.style.left = `${rect.left}px`;
      widget.style.top = `${rect.top}px`;
      widget.style.bottom = 'auto';
      widget.style.right = 'auto';
      widget.classList.add('dragging');

      try {
        widget.setPointerCapture(pointerId);
      } catch (_) {
        // 忽略不支援 capture 的瀏覽器
      }
    });

    widget.addEventListener('pointermove', (e) => {
      if (!isDragging || e.pointerId !== pointerId) return;
      hasMoved = true;
      const pos = clampPosition(e.clientX - offsetX, e.clientY - offsetY);
      widget.style.left = `${pos.x}px`;
      widget.style.top = `${pos.y}px`;
    });

    function endDrag(e) {
      if (!isDragging || (pointerId !== null && e.pointerId !== pointerId)) return;
      isDragging = false;
      widget.classList.remove('dragging');
      try {
        widget.releasePointerCapture(pointerId);
      } catch (_) {
        // 忽略
      }
      pointerId = null;
    }

    widget.addEventListener('pointerup', endDrag);
    widget.addEventListener('pointercancel', endDrag);

    // 雙擊回到左下角
    widget.addEventListener('dblclick', () => {
      resetToBottomLeft();
    });

    // 視窗縮放時確保已拖曳的吉祥物維持在可見範圍內
    window.addEventListener('resize', () => {
      if (widget.style.left && widget.style.top) {
        const currentLeft = parseFloat(widget.style.left);
        const currentTop = parseFloat(widget.style.top);
        const pos = clampPosition(currentLeft, currentTop);
        widget.style.left = `${pos.x}px`;
        widget.style.top = `${pos.y}px`;
      }
    });
  }

  global.MascotController = {
    initMascot
  };
})(window);
