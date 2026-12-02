/* 逐步探针: 定位 nn/optim 失败语句 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
const cap = [];
const r = Py.run({
  code: `
import pip
pip.install('torch')
import torch
import torch.nn as nn
torch.manual_seed(7)
lin = nn.Linear(2, 3)
print('A lin-params', len(lin.parameters()))
X = torch.tensor([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
out = lin(X)
print('B fwd-shape', out.shape)
sg = torch.optim.SGD(lin.parameters(), lr=0.1)
print('C sgd-ok')
lossfn = nn.MSELoss()
l1 = lossfn(out, torch.zeros(4, 1))
print('D loss', ('%.3f' % l1.item()))
sg.zero_grad()
print('E zg-ok')
l1.backward()
print('F bwd-ok')
sg.step()
print('G step-ok')
model = nn.Sequential(nn.Linear(2, 8), nn.Tanh(), nn.Linear(8, 1), nn.Sigmoid())
print('H seq-params', len(model.parameters()))
p2 = model(X)
print('I seq-fwd', p2.shape)
ad = torch.optim.Adam(model.parameters(), lr=0.05)
print('J adam-ok')
`,
  out: (s) => cap.push(s),
  err: (s) => cap.push('[ERR]' + s),
});
console.log(cap.join(''));
console.log('ok:', r.ok, r.ok ? '' : '\nFULL ERR:\n' + (r.error || ''));
