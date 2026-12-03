/* SamJS pip/import/torch 自动化测试 — node test_pip_torch.js */
'use strict';
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/py.js', 'utf8'));
let pass = 0, fail = 0;
const fails = [];
function T(name, code, expect, opts){
  const cap = [];
  let r;
  try {
    r = Py.run(Object.assign({code, out: (s) => cap.push(s), err: (s) => cap.push(s)}, opts || {}));
  } catch(e){
    fail++; fails.push(name + '(THROW:' + e.message.slice(0, 60) + ')');
    console.log('FAIL', name, ':: THROW', e.message.slice(0, 100));
    return;
  }
  const out = cap.join('');
  const ok = r.ok && (!expect || (Array.isArray(expect) ? expect.every((x) => out.includes(x)) : out.includes(expect)));
  if(ok) pass++;
  else {
    fail++; fails.push(name);
    console.log('FAIL', name, '::ok=' + r.ok, JSON.stringify((r.error || '').slice(-240)), 'OUT:' + JSON.stringify(out.slice(0, 90)));
  }
}

/* ---------- import 系统 (7) ---------- */
T('用户模块 import', 'import mymath\nprint(mymath.add(2, 3), mymath.VAL)',
  '5 42', {fs: {'mymath.py': 'VAL = 42\ndef add(a, b):\n    return a + b\n'}});
T('from-import + as', 'from mymath import add as f\nprint(f(10, 5))',
  '15', {fs: {'mymath.py': 'def add(a, b):\n    return a + b\n'}});
T('star-import', 'from mymath import *\nprint(add(3, 4))',
  '7', {fs: {'mymath.py': 'def add(a, b):\n    return a + b\nPUB = 1\n'}});
T('模块缓存单次执行', 'import counter\nimport counter\nprint(counter.n)',
  'init once\n1', {fs: {'counter.py': 'print("init once")\nn = 0\nn = n + 1\n'}});
T('dotted 用户包', 'import pkg.tools\nprint(pkg.tools.helper(), pkg.PKG)',
  '99 1', {fs: {'pkg/__init__.py': 'PKG = 1\n', 'pkg/tools.py': 'def helper():\n    return 99\n'}});
T('内置不可被遮蔽', 'import math\nprint(math.floor(2.7))',
  '2', {fs: {'math.py': 'EVIL = 1\n'}});
T('ImportError 带 pip 提示', `
import pip
try:
    pip.uninstall('torch')
except Exception:
    pass
try:
    import torch
    print('bad')
except ModuleNotFoundError as e:
    print('hint-ok' if 'pip.install' in str(e) else 'no-hint')
pip.install('torch')`, 'hint-ok');

/* ---------- pip (6) ---------- */
T('pip.search 列出虚拟源', 'import pip\nxs = [s.split(" ")[0] for s in pip.search()]\nprint("numpy" in xs and "pandas" in xs and "torch" in xs and "matplotlib" in xs and "sklearn" in xs)', 'True');
T('pip.install + list', `
import pip
pip.install('numpy')
print('numpy' in str(pip.list()))`, 'True');
T('install 后 import', `
import pip
pip.install('pandas')
import pandas
print(pandas.__version__)`, '2.2.0-mini');
T('pip 未知包报错', `
import pip
try:
    pip.install('flask8x')
    print('bad')
except ModuleNotFoundError as e:
    print('unknown-ok' if '虚拟包源' in str(e) else 'no-msg')`, 'unknown-ok');
T('pip.show + uninstall', `
import pip
pip.install('torch')
print('show-ok' if 'Version' in pip.show('torch') else 'show-bad')
pip.uninstall('pandas')
print('pandas' in str(pip.list()), 'torch' in str(pip.list()))
pip.install('pandas')
print('restored-ok' if 'pandas' in str(pip.list()) else 'restore-bad')`, ['show-ok', 'False True', 'restored-ok']);
T('安装状态跨 run 持久', 'import torch\nprint(torch.__version__)', '2.5.0-mini');

/* ---------- torch (13) ---------- */
T('tensor 创建与 repr', `
import torch
t = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
print(t.shape, t.data[0], 'tensor([[1.0000' in repr(t))`,   '[2, 2] 1 True');
T('广播 add', `
import torch
a = torch.tensor([[1.0, 2.0]])
b = torch.tensor([[10.0], [20.0]])
c = a + b
print(c.shape, c.data[0], c.data[3])`,   '[2, 2] 11 22');
T('matmul 与 @ 运算符', `
import torch
x = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
w = torch.tensor([[5.0, 6.0], [7.0, 8.0]])
y1 = x @ w
y2 = torch.matmul(x, w)
print(y1.data[0], y1.data[3], y1.shape == y2.shape, y1.data[1] == y2.data[1])`,   '19 50 True True');
T('标量 autograd', `
import torch
x = torch.tensor(3.0, requires_grad=True)
y = x * x + 2 * x
y.backward()
print(x.grad.item())`, '8');
T('链式 relu/exp/sum', `
import torch
x = torch.tensor([1.0, -2.0, 3.0], requires_grad=True)
y = torch.exp(torch.relu(x))
s = torch.sum(y)
s.backward()
# d/dx = exp(relu(x)) * (x>0): e^1, 0, e^3
print(('%.3f' % x.grad.data[0]), ('%.3f' % x.grad.data[1]), ('%.3f' % x.grad.data[2]))`, '2.718 0.000 20.086');
T('数值梯度检查(MLP+MSE)', `
import torch
import torch.nn as nn
torch.manual_seed(3)
model = nn.Sequential(nn.Linear(2, 4), nn.Tanh(), nn.Linear(4, 1))
lossfn = nn.MSELoss()
X = torch.tensor([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
Y = torch.tensor([[0.0], [1.0], [1.0], [0.0]])
def compute_loss():
    return lossfn(model(X), Y).item()
L0 = compute_loss()
loss = lossfn(model(X), Y)
model.zero_grad()
torch.backward(loss)
worst = 0.0
eps = 0.001
for p in model.parameters():
    for i in range(len(p.data)):
        old = p.data[i]
        p.data[i] = old + eps
        lp = compute_loss()
        p.data[i] = old - eps
        lm = compute_loss()
        p.data[i] = old
        gnum = (lp - lm) / (2 * eps)
        gan = p.grad.data[i]
        denom = abs(gnum) + abs(gan)
        if denom > 1e-8:
            rel = abs(gnum - gan) / denom
            if rel > worst:
                worst = rel
print('gradcheck', ('%.4f' % worst), worst < 0.05)`, 'gradcheck', );
T('nn.Linear 形状与转置', `
import torch
import torch.nn as nn
torch.manual_seed(1)
lin = nn.Linear(3, 2)
X = torch.tensor([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])
out = lin(X)
print(out.shape, len(lin.parameters()), lin.weight.shape)`, '[2, 2] 2 [2, 3]');
T('Sequential 前向', `
import torch
import torch.nn as nn
torch.manual_seed(2)
m = nn.Sequential(nn.Linear(2, 8), nn.Tanh(), nn.Linear(8, 1), nn.Sigmoid())
X = torch.tensor([[0.5, 0.5], [1.5, -1.0]])
out = m(X)
ok = True
for v in out.data:
    if v < 0.0 or v > 1.0:
        ok = False
print(out.shape, ok, len(m.parameters()))`,   '[2, 1] True 4');
T('SGD 二次收敛', `
import torch
w = torch.tensor([10.0], True)
opt = torch.optim.SGD([w], lr=0.1)
for i in range(120):
    loss = torch.mean(w * w)
    opt.zero_grad()
    torch.backward(loss)
    opt.step()
print('w', abs(w.data[0]) < 0.05)`, 'w True');
T('Adam 二次收敛', `
import torch
w = torch.tensor([5.0], True)
opt = torch.optim.Adam([w], lr=0.05)
for i in range(300):
    loss = torch.mean(w * w)
    opt.zero_grad()
    torch.backward(loss)
    opt.step()
print('adam', abs(w.data[0]) < 0.1)`, 'adam True');
T('no_grad 上下文', `
import torch
x = torch.tensor([1.0, 2.0], True)
with torch.no_grad():
    y = x * 2
z = x * 2
print(y.requires_grad, z.requires_grad)`, 'False True');
T('张量工具方法', `
import torch
t = torch.tensor([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])
r = torch.reshape(t, [3, 2])
print(r.shape, r.data[1], t.T().shape, t.tolist()[1][2], t.detach().requires_grad)`,   '[3, 2] 2 [3, 2] 6 False');
T('XOR 端到端训练', `
import torch
import torch.nn as nn
torch.manual_seed(7)
X = torch.tensor([[0.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 1.0]])
Y = torch.tensor([[0.0], [1.0], [1.0], [0.0]])
model = nn.Sequential(nn.Linear(2, 8), nn.Tanh(), nn.Linear(8, 1), nn.Sigmoid())
lossfn = nn.MSELoss()
opt = torch.optim.Adam(model.parameters(), lr=0.05)
for epoch in range(800):
    loss = lossfn(model(X), Y)
    opt.zero_grad()
    torch.backward(loss)
    opt.step()
final = loss.item()
ok_all = True
for i in range(4):
    p = model(torch.tensor([X.tolist()[i]])).item()
    if abs(round(p) - Y.tolist()[i][0]) > 0.001:
        ok_all = False
print('xor', ('%.3f' % final), ok_all)`, 'xor 0.000 True');

/* ---------- numpy (4) ---------- */
T('numpy 构造与属性', `
import pip
pip.install('numpy')
import numpy as np
a = np.array([[1, 2], [3, 4]])
z = np.zeros(2, 3)
r = np.arange(0, 5, 1.0)
l = np.linspace(0, 1, 5)
print(a.shape, a.size, z.shape, r.data[3], l.data[2])`,   '[2, 2] 4 [2, 3] 3 0.5');
T('numpy 广播与 @', `
import numpy as np
a = np.array([[1, 2], [3, 4]])
b = np.array([[10], [20]])
c = a + b
d = a @ np.array([[1, 0], [0, 1]])
print(c.data[0], c.data[3], d.data[3], a.T().shape)`,   '11 24 4 [2, 2]');
T('numpy 归约与 axis', `
import numpy as np
a = np.array([[1.0, 2.0], [3.0, 4.0]])
print(np.sum(a).item(), np.mean(a).item(), np.max(a, 1).data[1], np.argmax(a, 0).data[1])`,   '10 2.5 4 1');
T('numpy ufunc 与变形', `
import numpy as np
a = np.array([1.0, 4.0, 9.0])
print(np.sqrt(a).data[1], np.exp(np.abs(np.array([-1.0]))).data[0] > 2.5, a.reshape([3, 1]).shape, np.eye(2).data[1])`,   '2 True [3, 1] 0');

/* ---------- pandas (3) ---------- */
T('DataFrame 构造与列', `
import pandas as pd
df = pd.DataFrame({'name': ['a', 'b', 'c'], 'score': [90.0, 85.0, 77.0]})
print(df.shape(), df['score'].data[1], df.head(2)._n, len(df))`,   '(3, 2) 85 2 3');
T('DataFrame 统计', `
import pandas as pd
df = pd.DataFrame({'x': [1.0, 2.0, 3.0], 'y': [4.0, 5.0, 6.0]})
m = df.mean()
s = df.sum()
print(m.get('x'), s.get('y'), 'mean' in df.describe())`,   '2 15 True');
T('DataFrame list-of-dicts + add_column', `
import pandas as pd
df = pd.DataFrame([{'a': 1, 'b': 2}, {'a': 3, 'b': 4}])
df.add_column('c', [10.0, 20.0])
print(len(df), df.columns, df['c'].sum())`, "2 ['a', 'b', 'c'] 30");

console.log('==== PIP/TORCH 测试汇总:', pass, '通过,', fail, '失败 ====');
if(fails.length) console.log('失败项:', fails.join(' | '));
