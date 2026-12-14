"use client";

import { useEffect, useRef } from "react";

/**
 * The collapse curve — the benchmark thesis in one diagram. Accuracy as context
 * grows: full-context rides high then falls off a cliff at its window; thin
 * RAG decays steadily; MemMesh declines gently and stays highest at scale.
 *
 * Conceptual/illustrative (brand discipline: no fabricated benchmark numbers) —
 * it's a positioning diagram, labelled as such by the caller. Self-contained
 * canvas, no chart library. Redraws on resize; honors prefers-reduced-motion
 * (renders the final frame at once) and only animates once scrolled into view.
 */
export function CollapseCurve() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const INK = "#0B0A12";
    const BRAND = "#3E75BA";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Points: [logX 0..1 across 10K→10M, accuracy 0..100]
    const MESH: [number, number][] = [
      [0, 86],
      [0.33, 82],
      [0.66, 75],
      [1, 69],
    ];
    const FULL: [number, number][] = [
      [0, 88],
      [0.33, 85],
      [0.55, 80],
      [0.72, 57],
      [1, 21],
    ];
    const RAG: [number, number][] = [
      [0, 84],
      [0.33, 70],
      [0.66, 55],
      [1, 40],
    ];

    let raf = 0;
    let start: number | null = null;

    function draw(prog: number) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = wrap!.clientWidth;
      const cssH = Math.max(300, Math.min(440, cssW * 0.42));
      canvas!.width = cssW * dpr;
      canvas!.height = cssH * dpr;
      canvas!.style.width = cssW + "px";
      canvas!.style.height = cssH + "px";
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, cssW, cssH);

      const padL = 46;
      const padR = 16;
      const padT = 22;
      const padB = 40;
      const x0 = padL;
      const x1 = cssW - padR;
      const y0 = padT;
      const y1 = cssH - padB;

      ctx!.font =
        "11px ui-monospace, 'JetBrains Mono', SFMono-Regular, Menlo, monospace";

      // y gridlines + labels
      ctx!.textAlign = "right";
      ctx!.textBaseline = "middle";
      for (let a = 0; a <= 100; a += 25) {
        const y = y1 - (y1 - y0) * (a / 100);
        ctx!.strokeStyle = "rgba(11,10,18,0.08)";
        ctx!.lineWidth = 1;
        ctx!.beginPath();
        ctx!.moveTo(x0, y);
        ctx!.lineTo(x1, y);
        ctx!.stroke();
        ctx!.fillStyle = "rgba(11,10,18,0.4)";
        ctx!.fillText(a + "%", x0 - 8, y);
      }

      // x ticks (log scale)
      const ticks = ["10K", "100K", "1M", "10M"];
      ctx!.textAlign = "center";
      ctx!.textBaseline = "top";
      for (let i = 0; i < ticks.length; i++) {
        const x = x0 + ((x1 - x0) * i) / (ticks.length - 1);
        ctx!.fillStyle = "rgba(11,10,18,0.4)";
        ctx!.fillText(ticks[i], x, y1 + 12);
      }
      ctx!.textAlign = "left";
      ctx!.fillStyle = "rgba(11,10,18,0.4)";
      ctx!.fillText("ACCURACY", x0, y0 - 15);

      // "can't fit" shaded region (past ~1M for full-context)
      const fitX = x0 + ((x1 - x0) * 2.15) / 3;
      ctx!.fillStyle = "rgba(11,10,18,0.035)";
      ctx!.fillRect(fitX, y0, x1 - fitX, y1 - y0);
      ctx!.save();
      ctx!.setLineDash([3, 4]);
      ctx!.strokeStyle = "rgba(11,10,18,0.2)";
      ctx!.beginPath();
      ctx!.moveTo(fitX, y0);
      ctx!.lineTo(fitX, y1);
      ctx!.stroke();
      ctx!.restore();
      ctx!.fillStyle = "rgba(11,10,18,0.38)";
      ctx!.textAlign = "center";
      ctx!.fillText("full-context can’t fit →", fitX + (x1 - fitX) / 2, y0 - 2);

      const project = (p: [number, number]): [number, number] => [
        x0 + (x1 - x0) * p[0],
        y1 - (y1 - y0) * (p[1] / 100),
      ];

      function line(
        pts: [number, number][],
        color: string,
        width: number,
        dash: number[],
      ) {
        ctx!.save();
        ctx!.strokeStyle = color;
        ctx!.lineWidth = width;
        ctx!.lineJoin = "round";
        ctx!.lineCap = "round";
        ctx!.setLineDash(dash);
        ctx!.beginPath();
        const n = Math.max(2, Math.ceil(pts.length * prog));
        for (let i = 0; i < n; i++) {
          const [px, py] = project(pts[i]);
          if (i === 0) ctx!.moveTo(px, py);
          else ctx!.lineTo(px, py);
        }
        ctx!.stroke();
        ctx!.restore();
        if (prog >= 1) {
          const [ex, ey] = project(pts[pts.length - 1]);
          ctx!.fillStyle = color;
          ctx!.beginPath();
          ctx!.arc(ex, ey, width + 1.5, 0, Math.PI * 2);
          ctx!.fill();
        }
      }

      // competitors first (muted ink), MemMesh on top (brand)
      line(FULL, "rgba(11,10,18,0.6)", 2, []);
      line(RAG, "rgba(11,10,18,0.3)", 2, [6, 5]);
      line(MESH, BRAND, 3, []);
    }

    function animate(ts: number) {
      if (start === null) start = ts;
      const p = Math.min(1, (ts - start) / 1100);
      draw(p);
      if (p < 1) raf = requestAnimationFrame(animate);
    }

    let played = reduce;
    if (reduce) {
      draw(1);
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting && !played) {
            played = true;
            raf = requestAnimationFrame(animate);
            io.disconnect();
          }
        },
        { threshold: 0.35 },
      );
      io.observe(wrap);
      draw(0);
    }

    const onResize = () => draw(1);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <div ref={wrapRef} className="w-full">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Line chart: accuracy versus context size on a log scale from 10K to 10M tokens. Full-context stays high then falls sharply once the conversation exceeds its context window. Thin RAG declines steadily. MemMesh declines gently and stays highest at large context sizes."
      />
    </div>
  );
}
