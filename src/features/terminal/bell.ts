/** A short, quiet tone for `bell = "sound"`. No audio file to bundle. */
const BELL_HZ = 880;
const BELL_SECONDS = 0.12;
const BELL_VOLUME = 0.08;

let audio: AudioContext | null = null;

export function ringBell() {
    audio ??= new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = BELL_HZ;
    volume.gain.value = BELL_VOLUME;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + BELL_SECONDS);
}
