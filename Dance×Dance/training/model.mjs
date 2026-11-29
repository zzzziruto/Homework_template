import {labels, moving} from './windows.mjs';

const FORMAT = 'dance-motion-1200ms-features-v1';
const FEATURE_COUNT = 24;
export const EPOCHS = 65;

export async function network() {
  if (!window.ml5) throw Error('ml5.js를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해주세요.');
  // These small dense networks run without WebGL, including on iOS.
  await ml5.setBackend('cpu');
  const net = ml5.neuralNetwork({task:'classification', hiddenUnits:32, learningRate:0.055, debug:false});
  await net.ready;
  return net;
}

export async function fit(net, records, progress) {
  for (const record of records) {
    const windows = record.windows.filter(moving);
    // Keep short takes and sample across the entire length of long takes.
    const count = Math.min(32, windows.length);
    for (let i = 0; i < count; i++) {
      const index = Math.round(i * (windows.length - 1) / Math.max(1, count - 1));
      net.addData(windows[index].features, [record.label]);
    }
  }
  await net.train({epochs:EPOCHS, batchSize:24, shuffle:true, validationSplit:0}, progress, () => {});
}

// Put ml5's topology, metadata and weights in one transferable file.
export async function bundle(net) {
  let file;
  await net.neuralNetwork.model.save({async save(data) {
    const bytes = new Uint8Array(data.weightData);
    file = {
      format:FORMAT, metadata:net.neuralNetworkData.meta, modelTopology:data.modelTopology,
      weightSpecs:data.weightSpecs, weights:btoa(Array.from(bytes, n => String.fromCharCode(n)).join(''))
    };
    return {modelArtifactsInfo:{dateSaved:new Date(), modelTopologyType:'JSON'}};
  }});
  return file;
}

export async function restore(file) {
  const meta = file.metadata;
  const legend = Object.values(meta?.outputs || {})[0]?.legend || {};
  if (file.format !== FORMAT || Object.keys(meta?.inputs || {}).length !== FEATURE_COUNT ||
      Object.keys(legend).length !== labels.length || !labels.every(k => k in legend)) {
    throw Error('이 학습 페이지에서 저장한 모델 JSON을 선택해주세요.');
  }
  const manifest = {modelTopology:file.modelTopology, weightsManifest:[{paths:['weights.bin'], weights:file.weightSpecs}]};
  const weights = Uint8Array.from(atob(file.weights), c => c.charCodeAt(0));
  const url = (bytes, type) => URL.createObjectURL(new Blob([bytes], {type}));
  const resources = {
    model:url(JSON.stringify(manifest),'application/json'),
    metadata:url(JSON.stringify(meta),'application/json'),
    weights:url(weights,'application/octet-stream')
  };
  let net;
  try {
    net = await network();
    await net.load(resources);
    return net;
  } catch (error) {
    net?.dispose();
    throw error;
  } finally {
    Object.values(resources).forEach(value => URL.revokeObjectURL(value));
  }
}
