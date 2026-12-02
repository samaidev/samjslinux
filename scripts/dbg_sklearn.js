/* dbg_sklearn.js */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
const code = [
  'from sklearn.linear_model import LinearRegression',
  'X = [[1], [2], [3]]',
  'y = [2.1, 4.0, 6.2]',
  'm = LinearRegression()',
  'm.fit(X, y)',
  'print(m.coef_, m.intercept_)',
].join('\n');
const r = Py.run({code, out: (s) => process.stdout.write(s)});
console.log('\nok:' + r.ok, 'err:' + JSON.stringify(String(r.error || '').slice(0, 400)), 'exc:' + JSON.stringify(String(r.exception || '').slice(0, 300)));
process.exit(0);
