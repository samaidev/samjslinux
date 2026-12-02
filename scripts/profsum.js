/* profsum.js — 汇总 .cpuprofile: 按函数聚合自耗时(top N) */
'use strict';
const fs = require('fs');
const dir = process.argv[2] || '/tmp/prof';
const topN = parseInt(process.argv[3] || '18', 10);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.cpuprofile'));
for(const f of files){
  const p = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8'));
  const byId = new Map();
  for(const n of p.nodes) byId.set(n.id, n);
  // self time
  const self = new Map(); // nodeId → µs
  for(const [id, dts] of Object.entries(p.timeDeltas)){
    // timeDeltas[i] 对应 samples[i] 的节点
  }
  // samples[i] 是节点 id, timeDeltas[i] 是该 sample 持续
  for(let i = 0; i < p.samples.length; i++){
    const id = p.samples[i];
    const dt = p.timeDeltas[i] || 0;
    self.set(id, (self.get(id) || 0) + dt);
  }
  const agg = new Map(); // fnKey → µs
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  for(const [id, t] of self.entries()){
    const n = byId.get(id);
    if(!n) continue;
    const cf = n.callFrame;
    const key = (cf.functionName || '(anon)') + ' @' + (cf.url || '').replace(/^.*(py|go|cpp|rust)(\d*)(\.js)?$/, '$1$2') + ':' + (cf.lineNumber + 1);
    agg.set(key, (agg.get(key) || 0) + t);
  }
  const list = [...agg.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN);
  console.log('==== ' + f + ' total ' + (total / 1000).toFixed(0) + 'ms ====');
  for(const [k, t] of list) console.log(((t / 1000).toFixed(1) + 'ms').padStart(9), ((t / total * 100).toFixed(1) + '%').padStart(6), k);
  console.log('');
}
