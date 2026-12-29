// 正解したときの演出。赤ペンの丸・花丸と効果音。

const MUTE_KEY = "englishtest.muted";
let audio = null;

export const isMuted = () => localStorage.getItem(MUTE_KEY) === "1";
export const setMuted = (muted) => localStorage.setItem(MUTE_KEY, muted ? "1" : "0");

function play(notes) {
  if (isMuted()) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume();
    for (const [semitone, delay, length] of notes) {
      const start = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = "triangle";
      osc.frequency.value = 523.25 * 2 ** (semitone / 12); // ドを基準にした半音の数
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + length);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + length);
    }
  } catch (e) {
    console.warn(e); // 音が出せなくてもテストは続ける
  }
}

// 連続で正解するほど音が上がっていく
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
export function correctSound(streak) {
  const base = SCALE[Math.min(streak, SCALE.length) - 1];
  const notes = [[base, 0, 0.18], [base + 7, 0.08, 0.35]];
  if (isMilestone(streak)) notes.push([base + 12, 0.17, 0.5]);
  play(notes);
  navigator.vibrate?.(isMilestone(streak) ? [20, 40, 30] : 20);
}

export function finishSound() {
  play([[0, 0, 0.2], [4, 0.11, 0.2], [7, 0.22, 0.2], [12, 0.33, 0.9], [16, 0.33, 0.9], [19, 0.33, 0.9]]);
  navigator.vibrate?.([20, 50, 20, 50, 60]);
}

export const isMilestone = (streak) => streak > 0 && streak % 5 === 0;

// 手書きらしく、始点と終点が少しずれた丸
const CIRCLE = "M54 11C28 7 9 27 11 52C13 77 34 91 56 88C80 85 93 65 88 43C84 23 66 10 44 13";

function flowerPath() {
  const at = (r, a) => `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`;
  let d = `M${at(2, 0)}`;
  for (let i = 1; i <= 60; i++) d += `L${at(2 + i * 0.4, (i / 60) * Math.PI * 5)}`;
  const petals = 8;
  const start = Math.PI;
  d += `L${at(33, start)}`;
  for (let i = 1; i <= petals; i++) d += `A13.5 13.5 0 0 1 ${at(33, start + (i / petals) * Math.PI * 2)}`;
  return d;
}

export function mark(flower) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", flower ? "mark flower" : "mark");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", flower ? flowerPath() : CIRCLE);
  path.setAttribute("pathLength", "1");
  svg.append(path);
  return svg;
}
