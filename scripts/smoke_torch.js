/* 冒烟: pip install → import torch → XOR 训练 + 梯度检查 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));

const run = (code, stdin) => {
  const cap = [];
  const r = Py.run({code, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: stdin || ''});
  return {r, out: cap.join('')};
};

const t0 = Date.now();
let a = run("import pip\npip.install('torch')\nprint(pip.list())");
console.log('--- pip install:', a.r.ok ? 'ok' : 'FAIL', (Date.now() - t0) + 'ms');
console.log(a.out);

const t1 = Date.now();
a = run(`
import torch
print(torch.__version__)
x = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
w = torch.tensor([[5.0, 6.0], [7.0, 8.0]])
y = x @ w
print(y.shape, y.data[0], y.data[3])
xg = torch.tensor(3.0, requires_grad=True)
yy = xg * xg + 2 * xg
yy.backward()
print('grad', xg.grad.item())
`);
console.log('--- torch 基础:', a.r.ok ? 'ok' : 'FAIL ' + (a.r.error || '').slice(0, 160), (Date.now() - t1) + 'ms');
console.log(a.out);

const t2 = Date.now();
a = run(`
import torch
import torch.nn as nn
torch.manual_seed(7)
X = torch.tensor([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
Y = torch.tensor([[0.0], [1.0], [1.0], [0.0]])
model = nn.Sequential(nn.Linear(2, 8), nn.Tanh(), nn.Linear(8, 1), nn.Sigmoid())
lossfn = nn.MSELoss()
opt = torch.optim.Adam(model.parameters(), lr=0.05)
final = 0.0
for epoch in range(800):
    pred = model(X)
    loss = lossfn(pred, Y)
    opt.zero_grad()
    torch.backward(loss)
    opt.step()
    final = loss.item()
ok_all = True
for i in range(4):
    p = model(torch.tensor([X.tolist()[i]])).item()
    if abs(round(p) - Y.tolist()[i][0]) > 0.001:
        ok_all = False
print('final-loss', ('%.4f' % final), 'xor-ok', ok_all)
`);
console.log('--- XOR 训练:', a.r.ok ? 'ok' : 'FAIL ' + (a.r.error || '').slice(0, 200), (Date.now() - t2) + 'ms');
console.log(a.out);
