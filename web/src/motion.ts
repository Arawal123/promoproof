import { useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import type { Observation } from "./search";

type Placement = { left: number; width: number; qty: number };
// Geometry is presentation-only. The event stream owns every price and quantity.
export function useInspectionMotion(
  stage: RefObject<HTMLDivElement | null>,
  frame: number,
  event: Observation | undefined,
  playing: boolean,
  ready: boolean,
  done: boolean,
  repaired: boolean,
  advance: () => void,
) {
  const prior = useRef(new Map<string, Placement>());
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const next = useRef(advance);
  next.current = advance;
  useLayoutEffect(() => {
    const root = stage.current;
    if (!root) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const previous = prior.current;
    const positions = new Map<string, Placement>();
    const cards = Array.from(root.querySelectorAll<HTMLElement>("[data-sku]"));
    for (const card of cards) {
      const box = card.getBoundingClientRect();
      positions.set(card.dataset.sku!, {
        left: box.left,
        width: box.width,
        qty: Number(card.dataset.qty),
      });
    }
    prior.current = positions;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        defaults: { duration: 0.36, ease: "power3.out" },
      });
      timeline.current = tl;
      if (!reduced) {
        const select = gsap.utils.selector(root);
        const start = ready && !done && frame < 0;
        const scan = event?.kind === "candidate" && !done;
        if (!ready && cards.length)
          tl.from(
            cards,
            { y: 12, opacity: 0, stagger: 0.065, duration: 0.46 },
            0,
          );
        if (ready && cards.length) {
          for (const el of cards) {
            const key = el.dataset.sku!,
              current = positions.get(key)!,
              old = previous.get(key);
            const image = el.querySelector(".objects")!;
            const illustrated = image.querySelectorAll("svg");
            const dx = old
              ? old.left + old.width / 2 - current.left - current.width / 2
              : 0;
            if (!old && current.qty)
              tl.from(
                el,
                { opacity: 0, x: 27, scale: 0.88, duration: 0.32 },
                0,
              );
            if (old && Math.abs(dx) > 2)
              tl.from(
                el,
                { x: dx, duration: done ? 0.72 : 0.43, ease: "power3.inOut" },
                0,
              );
            if (old?.qty && !current.qty) {
              tl.from(
                image,
                {
                  opacity: 1,
                  scale: 1.17,
                  duration: 0.53,
                  ease: "power2.inOut",
                },
                0.03,
              ).from(
                el.querySelector(".product-label")!,
                { y: -10, opacity: 0 },
                0.2,
              );
            }
            if (current.qty === 2 && old?.qty === 1 && illustrated.length > 1)
              tl.from(
                illustrated[1],
                {
                  xPercent: 50,
                  rotation: 38,
                  scale: 0.45,
                  opacity: 0,
                  duration: 0.45,
                  ease: "back.out(1.5)",
                },
                0,
              );
            if (done && current.qty && !repaired)
              tl.from(
                image,
                { scale: 0.83, y: 8, duration: 0.54, ease: "back.out(1.7)" },
                0.32,
              );
          }
        }
        if (start)
          tl.from(
            select(".phase span"),
            { opacity: 0, x: -10, stagger: 0.09 },
            0,
          );
        if (scan && select(".beam").length) {
          tl.fromTo(
            select(".beam"),
            { left: "5%", opacity: 0 },
            { left: "95%", opacity: 1, duration: 0.5, ease: "power1.inOut" },
            0.04,
          ).to(select(".beam"), { opacity: 0, duration: 0.11 }, 0.49);
        }
        if (ready) {
          tl.from(
            select(".readout"),
            { opacity: 0, y: 6, duration: 0.23 },
            scan ? 0.16 : 0,
          );
          if (scan || event?.kind === "reproduce" || repaired) {
            tl.from(
              select(".amounts strong"),
              { y: 5, opacity: 0.35, stagger: 0.045, duration: 0.24 },
              scan ? 0.09 : 0,
            );
          }
          if ((!!event?.issue && scan) || done) {
            tl.from(
              select(".brackets"),
              {
                scaleX: 1.14,
                scaleY: 1.18,
                opacity: 0.2,
                duration: 0.51,
                ease: "power3.out",
              },
              done ? 0.26 : 0.2,
            );
          }
          if (repaired)
            tl.from(
              select(".match"),
              { backgroundColor: "#c4e4ba", duration: 1.1 },
              0,
            );
        }
      }
      if (ready && !done) {
        const hold =
          frame === -1
            ? 1.8
            : event?.kind === "reduce"
              ? 1.22
              : event?.issue
                ? 1.35
                : 0.75;
        tl.call(() => next.current(), [], hold);
        // A manual step lands on the fully exposed observation.
        if (!playing) tl.pause(hold - 0.025, true);
      }
    }, root);
    return () => {
      ctx.revert();
      timeline.current = null;
    };
  }, [stage, frame, event, ready, done, repaired]);
  useLayoutEffect(() => {
    if (!ready || done) return;
    const tl = timeline.current;
    if (playing) tl?.play();
    else tl?.pause();
  }, [playing, frame, ready, done]);
}
