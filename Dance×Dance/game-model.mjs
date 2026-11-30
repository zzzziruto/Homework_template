import { restore } from './training/model.mjs';

function loadLibrary() {
  if (window.ml5) return Promise.resolve();
  return new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/ml5@1.3.1/dist/ml5.min.js';
    script.integrity = 'sha384-NgzCgVhddHQwesiM5Dq8em6DAvdTY+QeVyoFKp5puZW69cfMYRBCep1t37Ibt8S0';
    script.crossOrigin = 'anonymous';
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error('동작 인식 라이브러리를 불러오지 못했어요.')); };
    document.head.append(script);
  });
}

export async function loadGameModel() {
  const [file] = await Promise.all([
    fetch(new URL('./DanceDance-motion-model.json?v=0e387a16', import.meta.url)).then(response => {
      if (!response.ok) throw new Error('동작 모델을 불러오지 못했어요.');
      return response.json();
    }),
    loadLibrary()
  ]);
  return restore(file);
}
