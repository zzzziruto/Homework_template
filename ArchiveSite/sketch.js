"use strict";

// Native controls remain usable when JavaScript is unavailable.
const video = document.querySelector("#project-video");
const playButton = document.querySelector(".video-play");
const videoError = document.querySelector("#video-error");
if (video && playButton) {
  video.controls = false;
  playButton.hidden = false;
  playButton.addEventListener("click", async () => {
    playButton.hidden = true;
    video.controls = true;
    videoError.hidden = true;
    try {
      await video.play();
      video.focus({ preventScroll: true });
    } catch {
      playButton.hidden = false;
      videoError.hidden = false;
    }
  });
  // After first play, native controls handle pause, seek, sound and fullscreen.
  video.addEventListener("play", () => { playButton.hidden = true; });
  video.addEventListener("ended", () => {
    video.controls = false;
    playButton.hidden = false;
  });
  video.addEventListener("error", () => {
    video.controls = true;
    playButton.hidden = true;
    videoError.hidden = false;
  });
}

const track = document.querySelector("#gallery-track");
const previous = document.querySelector(".gallery-button--previous");
const next = document.querySelector(".gallery-button--next");
const status = document.querySelector("#gallery-status");
if (track && previous && next) {
  const slides = [...track.querySelectorAll(".gallery-slide")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  previous.hidden = false;
  next.hidden = false;
  // Each slide has its own width; landscape images retain their original ratio.
  const targetFor = (slide) => slide.offsetLeft - parseFloat(getComputedStyle(track).paddingLeft);
  const nearestIndex = () => slides.reduce((closest, slide, index) =>
    Math.abs(targetFor(slide) - track.scrollLeft) < Math.abs(targetFor(slides[closest]) - track.scrollLeft) ? index : closest, 0);
  const goTo = (index, behavior = reducedMotion.matches ? "auto" : "smooth") => {
    const bounded = Math.max(0, Math.min(slides.length - 1, index));
    track.scrollTo({ left: targetFor(slides[bounded]), behavior });
  };
  const updateControls = () => {
    previous.disabled = track.scrollLeft <= 2;
    next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
  };
  previous.addEventListener("click", () => goTo(nearestIndex() - 1));
  next.addEventListener("click", () => goTo(nearestIndex() + 1));
  track.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = event.key === "Home" ? 0 : event.key === "End" ? slides.length - 1 : nearestIndex() + (event.key === "ArrowRight" ? 1 : -1);
    goTo(index);
  });
  let scrollTimer;
  track.addEventListener("scroll", () => {
    updateControls();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      status.textContent = `스크린샷 ${nearestIndex() + 1} / ${slides.length}`;
    }, 180);
  }, { passive: true });
  new ResizeObserver(updateControls).observe(track);
  // Show a sliver of the preceding frame at both desktop and mobile widths.
  requestAnimationFrame(() => {
    goTo(1, "instant");
    updateControls();
  });
}
