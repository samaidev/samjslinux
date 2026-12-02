/* 诊断: numpy 导入完整性 / no_grad with / repr / pip.show / dotted 绑定 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
const cap = [];
const r = Py.run({
  code: `
import pip
pip.install('numpy')
pip.install('torch')
try:
    import numpy
    print('N1 import-ok')
except Exception as e:
    print('N1 IMPORT-FAIL', e)
import numpy as np
print('N2 array', hasattr(np, 'array'), 'zeros', hasattr(np, 'zeros'), 'arange', hasattr(np, 'arange'), 'sum', hasattr(np, 'sum'), 'sqrt', hasattr(np, 'sqrt'), 'exp', hasattr(np, 'exp'), 'ndarray', hasattr(np, 'ndarray'))
import torch
x = torch.tensor([1.0, 2.0], True)
with torch.no_grad():
    y = x * 2
print('G1 no_grad', y.requires_grad)
t = torch.tensor([[1.0, 2.0], [3.0, 4.0]])
print('R1 repr', repr(t))
print('R2 float-print', 19.0, t.data[0])
try:
    print('S1 show', 'Version' in pip.show('torch'))
except Exception as e:
    print('S1 SHOW-FAIL', e)
`,
  out: (s) => cap.push(s),
  err: (s) => cap.push(s),
  fs: {'pkg/__init__.py': 'PKG = 1\n', 'pkg/tools.py': 'def helper():\n    return 99\n'},
});
console.log(cap.join(''));
console.log('ok:', r.ok, r.ok ? '' : '\nERR:\n' + (r.error || ''));

const cap2 = [];
const r2 = Py.run({
  code: 'import pkg.tools\nprint(pkg.PKG, pkg.tools.helper())\n',
  out: (s) => cap2.push(s),
  err: (s) => cap2.push(s),
  fs: {'pkg/__init__.py': 'PKG = 1\n', 'pkg/tools.py': 'def helper():\n    return 99\n'},
});
console.log('DOTTED:', cap2.join(''), 'ok:', r2.ok, r2.ok ? '' : (r2.error || ''));
