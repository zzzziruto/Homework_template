// The network owns the pad and play intent. Only this DJ can unlock its speakers.
export class OpeningDeck {
  constructor({mixer, storage, playButton, wheel, onError}) {
    Object.assign(this, {mixer, storage, playButton, wheel, onError});
    this.attempt = null;
    this.round = '';
    this.lastSave = 0;
    try { this.saved = JSON.parse(storage.getItem('dance-left-deck')); } catch {}
  }

  save() {
    const audio = this.mixer.elements[0];
    if (!this.round || !this.mixer.deckReady(0) || !this.attempt?.started) return;
    this.saved = {round:this.round, track:this.mixer.settings[0].track.id, position:audio.currentTime, guided:this.guided};
    try { this.storage.setItem('dance-left-deck', JSON.stringify(this.saved)); } catch {}
    this.lastSave = performance.now();
  }

  sync(state, controls) {
    const round = state.epoch + ':' + state.round;
    if (this.round !== round) {
      this.cancel();
      this.round = round;
      this.guided = this.saved?.round === round && this.saved.guided;
      this.mixer.cue(0);
      this.mixer.cue(1);
    }
    this.hasMove = !!state.dancerMove;
    if (this.hasMove) this.wheel.classList.remove('guide-wheel');
    const track = this.mixer.settings[0].track;
    if (!this.mixer.active() || !controls.playingL || !track) { this.cancel(); return; }
    if (this.attempt?.generation === this.mixer.generation && this.attempt.track === track.id) return;
    this.start(track, state.openingTrack);
  }

  endGuide() {
    this.guided = true;
    this.wheel.classList.remove('guide-wheel');
  }

  rewind() {
    this.saved = null;
    try { this.storage.removeItem('dance-left-deck'); } catch {}
  }

  cancel() {
    this.attempt = null;
    this.playButton.classList.remove('guide-play');
    this.wheel.classList.remove('guide-wheel');
  }

  start(track, openingTrack) {
    const attempt = {track:track.id, generation:this.mixer.generation, started:false};
    this.attempt = attempt;
    const engine = this.mixer.engine;
    const restore = this.saved?.round === this.round && this.saved.track === track.id && !this.mixer.deckReady(0)
      ? this.saved.position : undefined;
    // Download and decode even if Safari is still waiting for its first tap.
    engine.bufferFor(track).catch(()=>{});
    const playing = this.mixer.play(0, restore);
    const prompt = () => {
      if (this.attempt === attempt && engine.context?.state !== 'running') this.playButton.classList.add('guide-play');
    };
    const promptTimer = setTimeout(prompt, 150);
    playing.then(() => {
      if (this.attempt !== attempt || this.mixer.elements[0].paused) return;
      attempt.started = true;
      this.playButton.classList.remove('guide-play');
      if (!this.guided && !this.hasMove && track.id === openingTrack) {
        this.guided = true;
        this.wheel.classList.add('guide-wheel');
      }
      this.save();
    }).catch(error => {
      if (this.attempt !== attempt) return;
      this.playButton.classList.add('guide-play');
      if (engine.context?.state === 'running') this.onError(error);
    }).finally(() => clearTimeout(promptTimer));
  }

  retry(state) {
    const waitingForTap = this.attempt && !this.attempt.started && this.mixer.engine.context?.state === 'suspended';
    if (!waitingForTap && !this.playButton.classList.contains('guide-play')) return false;
    this.start(this.mixer.settings[0].track, state.openingTrack);
    return true;
  }
}
