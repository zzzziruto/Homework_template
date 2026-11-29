import {BUILTIN_TRACKS} from '../tracks.mjs?v=20261129-transfer1';
export const TEST_TRACK=BUILTIN_TRACKS.find(t=>t.id==='bad-romance');
export class DeckSettings {
 constructor(track=TEST_TRACK){this.selectTrack(track);}
 selectTrack(track){if(!track||!Number.isFinite(track.bpm)||track.bpm<=0)throw new Error('곡의 원래 BPM을 확인해주세요.');this.track=track;this.tempo=1;}
 clearTrack(){this.track=null;this.tempo=1;}
 setTempo(rate){if(!Number.isFinite(rate))throw new Error('템포 값이 올바르지 않아요.');this.tempo=Math.max(.75,Math.min(1.25,rate));return this.tempo;}
 get bpm(){return (this.track?.bpm||0)*this.tempo;}
 get formattedBpm(){return this.track?this.bpm.toFixed(2):'—';}
}
