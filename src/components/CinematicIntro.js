"use client";

import { useEffect, useRef, useState } from "react";

const SESSION_KEY = "galaxy-cafe-intro-seen";
const INTRO_DURATION = 3000;
const SKIP_DURATION = 420;

export default function CinematicIntro() {
  const [visible, setVisible] = useState(true);
  const skipIntro = useRef(() => {});

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || window.sessionStorage.getItem(SESSION_KEY)) {
      setVisible(false);
      return;
    }

    document.documentElement.classList.add("intro-playing");
    let closeTimer;
    let skipTimer;
    const finish = () => {
      window.sessionStorage.setItem(SESSION_KEY, "1");
      document.documentElement.classList.remove("intro-playing", "intro-skipping");
      setVisible(false);
      window.dispatchEvent(new Event("galaxy-cafe:intro-finished"));
    };
    const skip = () => {
      if (skipTimer) return;
      window.clearTimeout(closeTimer);
      document.documentElement.classList.remove("intro-playing");
      document.documentElement.classList.add("intro-skipping");
      window.sessionStorage.setItem(SESSION_KEY, "1");
      skipTimer = window.setTimeout(finish, SKIP_DURATION);
    };
    skipIntro.current = skip;
    const onKeyDown = (event) => {
      if (event.key === "Escape") skip();
    };

    closeTimer = window.setTimeout(finish, INTRO_DURATION);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(closeTimer);
      window.clearTimeout(skipTimer);
      window.removeEventListener("keydown", onKeyDown);
      skipIntro.current = () => {};
      document.documentElement.classList.remove("intro-playing", "intro-skipping");
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="cinematic-intro" role="dialog" aria-label="Galaxy Cafe welcome" aria-modal="true">
      <div className="intro-nebula" aria-hidden="true" />
      <div className="intro-stars intro-stars-back" aria-hidden="true" />
      <div className="intro-stars intro-stars-front" aria-hidden="true" />
      <div className="intro-content">
        <div className="intro-emblem" aria-hidden="true">
          <span className="intro-orbit intro-orbit-one" />
          <span className="intro-orbit intro-orbit-two" />
          <span className="intro-spark">&#10022;</span>
          <span className="intro-mark">&#10022;</span>
        </div>
        <div className="intro-wordmark">
          <span className="intro-kicker">A moment beyond the ordinary</span>
          <span className="intro-name">GALAXY <i>CAFE</i></span>
          <span className="intro-rule" />
          <span className="intro-tagline">FRESH FROM OUR KITCHEN</span>
        </div>
      </div>
      <button className="intro-skip" type="button" onClick={() => skipIntro.current()}>SKIP INTRO <span aria-hidden="true">&#8594;</span></button>
      <span className="intro-progress" aria-hidden="true" />
    </div>
  );
}
