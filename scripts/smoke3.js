/* smoke3: backward 分步复现 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
const cap = [];
const r = Py.run({
  code: `
import pip
pip.install('torch')
import torch

lin = torch.nn.Linear(2, 3)
X = torch.tensor([[0.0, 0.0], [0.0, 1.0]])
out = torch.matmul(X, torch.transpose(lin.weight)) + lin.bias
print('A fwd', out.shape)
d = out - torch.zeros(2, 1)
d2 = d * d
l1 = torch.mean(d2)
print('B loss', ('%.3f' % l1.item()))
g = torch.Tensor([1.0], [])
print('C g-ok')
topo = []
visited = {}
def build(x):
    if visited.get(x):
        return
    visited[x] = True
    for c in x.children:
        build(c)
    topo.append(x)
build(l1)
print('D build-ok', len(topo))
l1.grad = torch.Tensor([1.0 for _ in l1.data], [])
i = len(topo) - 1
n = 0
while i >= 0:
    node = topo[i]
    print('E node', n, 'rg', node.requires_grad, 'bwd', node.bwd is not None)
    if node.bwd is not None and node.requires_grad:
        node.bwd()
    i -= 1
    n += 1
print('F bwd-all-ok', lin.weight.grad.data[0:2])
`,
  out: (s) => cap.push(s),
  err: (s) => cap.push('[ERR]' + s),
});
console.log(cap.join(''));
console.log('ok:', r.ok, r.ok ? '' : '\nFULL ERR:\n' + (r.error || ''));
