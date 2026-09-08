import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CHAT_IMAGE_MAX_ZOOM,
  CHAT_IMAGE_MIN_ZOOM,
  CHAT_IMAGE_ZOOM_STEP,
  chatImageOriginTransform,
  clampChatImageZoom,
  downloadChatImage,
  findChatImageIndex,
} from "../utils/chatImages";

const HISTORY_STATE = { kipujuChatImage: true };
const MOTION_MS = 180;

export default function ChatImageViewer({
  images,
  activeId,
  originRect = null,
  onClose,
  onSelect,
  t,
}) {
  const index = findChatImageIndex(images, activeId);
  const current = index >= 0 ? images[index] : null;
  const [zoom, setZoom] = useState(CHAT_IMAGE_MIN_ZOOM);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [expanded, setExpanded] = useState(!originRect);
  const [motion, setMotion] = useState(Boolean(originRect));
  const [panning, setPanning] = useState(false);
  const overlayRef = useRef(null);
  const pointers = useRef(new Map());
  const pinchStart = useRef(null);
  const dragStart = useRef(null);
  const lastTap = useRef(0);
  const pushedHistory = useRef(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < images.length - 1;

  const resetView = useCallback(() => {
    setZoom(CHAT_IMAGE_MIN_ZOOM);
    setPan({ x: 0, y: 0 });
  }, []);

  const finishClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  const beginClose = useCallback((fromHistory = false) => {
    if (closingRef.current) {
      return;
    }
    closingRef.current = true;
    setMotion(true);
    setExpanded(false);
      window.setTimeout(() => {
        if (!fromHistory && pushedHistory.current && window.history.state?.kipujuChatImage) {
          pushedHistory.current = false;
          window.history.back();
        }
        finishClose();
      }, MOTION_MS);
  }, [finishClose]);

  const beginCloseRef = useRef(beginClose);
  beginCloseRef.current = beginClose;

  const goTo = useCallback(
    (nextIndex) => {
      const next = images[nextIndex];
      if (!next || closingRef.current) {
        return;
      }
      resetView();
      onSelect(next.id);
    },
    [images, onSelect, resetView]
  );

  const zoomBy = useCallback((delta) => {
    setZoom((currentZoom) => {
      const next = clampChatImageZoom(currentZoom + delta);
      if (next <= CHAT_IMAGE_MIN_ZOOM) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  useEffect(() => {
    resetView();
    setMotion(Boolean(originRect));
    setExpanded(!originRect);
    const frame = requestAnimationFrame(() => setExpanded(true));
    const settle = window.setTimeout(() => setMotion(false), MOTION_MS + 40);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
    };
  }, [activeId, originRect, resetView]);

  useEffect(() => {
    if (!current) {
      onCloseRef.current();
    }
  }, [current]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (!window.history.state?.kipujuChatImage) {
      window.history.pushState(HISTORY_STATE, "");
      pushedHistory.current = true;
    }

    const onPopState = () => {
      pushedHistory.current = false;
      if (closingRef.current) {
        finishClose();
        return;
      }
      beginCloseRef.current(true);
    };

    window.addEventListener("popstate", onPopState);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("popstate", onPopState);
      if (pushedHistory.current && window.history.state?.kipujuChatImage) {
        pushedHistory.current = false;
        window.history.back();
      }
    };
  }, [finishClose]);

  useEffect(() => {
    const node = overlayRef.current;
    if (!node) {
      return undefined;
    }
    node.focus();
    const preventScroll = (event) => event.preventDefault();
    node.addEventListener("touchmove", preventScroll, { passive: false });
    node.addEventListener("wheel", preventScroll, { passive: false });
    return () => {
      node.removeEventListener("touchmove", preventScroll);
      node.removeEventListener("wheel", preventScroll);
    };
  }, [current]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        beginClose();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (hasPrev) {
          goTo(index - 1);
        }
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        if (hasNext) {
          goTo(index + 1);
        }
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(CHAT_IMAGE_ZOOM_STEP);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomBy(-CHAT_IMAGE_ZOOM_STEP);
      } else if (event.key === "0") {
        event.preventDefault();
        resetView();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [beginClose, goTo, hasNext, hasPrev, index, resetView, zoomBy]);

  const originStyle = useMemo(
    () =>
      chatImageOriginTransform(originRect, {
        width: typeof window === "undefined" ? 0 : window.innerWidth,
        height: typeof window === "undefined" ? 0 : window.innerHeight,
      }),
    [originRect]
  );

  if (!current) {
    return null;
  }

  const applyPinch = () => {
    if (pointers.current.size !== 2 || !pinchStart.current) {
      return;
    }
    const [first, second] = [...pointers.current.values()];
    const distance = Math.hypot(first.x - second.x, first.y - second.y);
    const next = clampChatImageZoom(
      pinchStart.current.zoom * (distance / pinchStart.current.distance)
    );
    setZoom(next);
    if (next <= CHAT_IMAGE_MIN_ZOOM) {
      setPan({ x: 0, y: 0 });
    }
  };

  const onPointerDown = (event) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()];
      pinchStart.current = {
        zoom,
        distance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
      };
      dragStart.current = null;
      setPanning(false);
      return;
    }

    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      if (zoom > CHAT_IMAGE_MIN_ZOOM) {
        resetView();
      } else {
        setZoom(2.4);
      }
      return;
    }
    lastTap.current = now;

    dragStart.current = {
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
      zoom,
    };
  };

  const onPointerMove = (event) => {
    if (!pointers.current.has(event.pointerId)) {
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size === 2) {
      event.preventDefault();
      applyPinch();
      return;
    }

    if (!dragStart.current) {
      return;
    }

    const dx = event.clientX - dragStart.current.x;
    const dy = event.clientY - dragStart.current.y;

    if (dragStart.current.zoom > CHAT_IMAGE_MIN_ZOOM) {
      event.preventDefault();
      setPanning(true);
      setPan({
        x: dragStart.current.panX + dx,
        y: dragStart.current.panY + dy,
      });
      return;
    }

    dragStart.current.swipeX = dx;
  };

  const onPointerUp = (event) => {
    const start = dragStart.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) {
      pinchStart.current = null;
    }
    setPanning(false);

    if (start && start.zoom <= CHAT_IMAGE_MIN_ZOOM && Math.abs(start.swipeX || 0) > 56) {
      if (start.swipeX < 0 && hasNext) {
        goTo(index + 1);
      } else if (start.swipeX > 0 && hasPrev) {
        goTo(index - 1);
      }
    }
    dragStart.current = null;
  };

  const onWheel = (event) => {
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? CHAT_IMAGE_ZOOM_STEP : -CHAT_IMAGE_ZOOM_STEP);
  };

  const imageTransform = expanded
    ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
    : originStyle;

  return createPortal(
    <div
      ref={overlayRef}
      className={`puju-chat-image-viewer${expanded ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={t("chat.imageViewer")}
      tabIndex={-1}
      onWheel={onWheel}
    >
      <div
        className={`puju-chat-image-viewer-stage${panning ? " is-panning" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img
          src={current.imageUrl}
          alt={t("chat.imageAlt")}
          className={`puju-chat-image-viewer-photo${motion ? " is-motion" : ""}`}
          draggable={false}
          style={{ transform: imageTransform }}
        />
      </div>

      <div className="puju-chat-image-viewer-toolbar">
        <button type="button" className="puju-chat-image-viewer-btn" onClick={() => beginClose()} aria-label={t("chat.imageClose")}>
          ✕
        </button>
        <button
          type="button"
          className="puju-chat-image-viewer-btn"
          onClick={() => downloadChatImage(current.imageUrl)}
          aria-label={t("chat.imageDownload")}
        >
          ⇩
        </button>
        <button
          type="button"
          className="puju-chat-image-viewer-btn"
          onClick={() => zoomBy(-CHAT_IMAGE_ZOOM_STEP)}
          aria-label={t("chat.imageZoomOut")}
          disabled={zoom <= CHAT_IMAGE_MIN_ZOOM}
        >
          −
        </button>
        <button
          type="button"
          className="puju-chat-image-viewer-btn"
          onClick={() => zoomBy(CHAT_IMAGE_ZOOM_STEP)}
          aria-label={t("chat.imageZoomIn")}
          disabled={zoom >= CHAT_IMAGE_MAX_ZOOM}
        >
          +
        </button>
        <button
          type="button"
          className="puju-chat-image-viewer-btn"
          onClick={resetView}
          aria-label={t("chat.imageZoomReset")}
        >
          1:1
        </button>
      </div>

      {hasPrev && (
        <button
          type="button"
          className="puju-chat-image-viewer-nav puju-chat-image-viewer-nav--prev"
          onClick={() => goTo(index - 1)}
          aria-label={t("chat.imagePrev")}
        >
          ‹
        </button>
      )}
      {hasNext && (
        <button
          type="button"
          className="puju-chat-image-viewer-nav puju-chat-image-viewer-nav--next"
          onClick={() => goTo(index + 1)}
          aria-label={t("chat.imageNext")}
        >
          ›
        </button>
      )}
    </div>,
    document.body
  );
}
