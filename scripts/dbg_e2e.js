/* dbg_e2e.js — 三包冒烟: sklearn 数值 / matplotlib SVG / requests 真网 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/py.js', 'utf8'));
function run(label, code, expect){
  const cap = [];
  let r;
  try { r = Py.run({code, out: (s) => cap.push(s)}); }
  catch(e){ console.log(label, 'THROW', String(e).slice(0, 120)); return false; }
  const out = cap.join('');
  const ok = r.ok && (expect === undefined || out.includes(expect));
  console.log(ok ? 'ok  ' : 'FAIL', label, ok ? '' : ('ok:' + r.ok + ' OUT:' + JSON.stringify(out.slice(0, 150)) + ' ERR:' + JSON.stringify(String(r.error || '').slice(0, 150))));
  return ok;
}
let np = 0, tot = 0;
function T(label, code, expect){ tot++; if(run(label, code, expect)) np++; }

T('sklearn 线性回归', [
  'import pip',
  'pip.install("sklearn")',
  'from sklearn.linear_model import LinearRegression',
  'from sklearn.metrics import r2_score, mean_squared_error',
  'X = [[1], [2], [3], [4], [5]]',
  'y = [2.1, 4.0, 6.2, 7.9, 10.1]',
  'm = LinearRegression()',
  'm.fit(X, y)',
  'pred = m.predict([[6], [7]])',
  'print("coef:", [round(c, 3) for c in m.coef_], "icpt:", round(m.intercept_, 3))',
  'print("pred:", [round(p, 2) for p in pred])',
  'print("r2:", round(r2_score(y, m.predict(X)), 4), "mse:", round(mean_squared_error(y, m.predict(X)), 4))',
].join('\n'), 'r2:');

T('sklearn 逻辑回归', [
  'from sklearn.linear_model import LogisticRegression',
  'from sklearn.preprocessing import StandardScaler',
  'Xs = StandardScaler().fit_transform([[1],[2],[3],[4],[5],[6]])',
  'Xr = [[v[0]] for v in Xs]',
  'yy = [0, 0, 0, 1, 1, 1]',
  'clf = LogisticRegression(lr=0.5, max_iter=500)',
  'clf.fit(Xr, yy)',
  'print("acc:", clf.score(Xr, yy), "classes:", clf.classes_)',
].join('\n'), 'acc: 1');

T('sklearn KMeans', [
  'from sklearn.cluster import KMeans',
  'pts = [[0, 0], [0, 1], [1, 0], [10, 10], [10, 11], [11, 10]]',
  'km = KMeans(n_clusters=2, random_state=1)',
  'lab = km.fit_predict(pts)',
  'print("labels:", lab, "inertia>0:", km.inertia_ > 0)',
].join('\n'), 'labels: [0, 0, 0, 1, 1, 1]');

T('sklearn KNN+树+切分', [
  'from sklearn.neighbors import KNeighborsClassifier',
  'from sklearn.tree import DecisionTreeClassifier',
  'from sklearn.model_selection import train_test_split',
  'from sklearn.metrics import accuracy_score, confusion_matrix',
  'X = [[i] for i in range(20)]',
  'y = [0 if i < 10 else 1 for i in range(20)]',
  'Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.25, random_state=7)',
  'knn = KNeighborsClassifier(n_neighbors=3).fit(Xtr, ytr)',
  'dt = DecisionTreeClassifier(max_depth=2).fit(Xtr, ytr)',
  'print("knn:", round(knn.score(Xte, yte), 2), "dt:", round(dt.score(Xte, yte), 2))',
  'print("cm:", confusion_matrix([0,1,1,0], [0,1,0,0]))',
].join('\n'), 'cm: [[2, 0], [1, 1]]');

T('matplotlib SVG', [
  'import pip',
  'pip.install("matplotlib")',
  'import matplotlib.pyplot as plt',
  'x = [1, 2, 3, 4]',
  'y = [2, 4, 3, 5]',
  'plt.plot(x, y, "ro-", label="series A")',
  'plt.title("demo")',
  'plt.xlabel("x"); plt.ylabel("y")',
  'plt.legend(); plt.grid(True)',
  'svg = plt.savefig("out.svg")',
  'print("svg-ok:", "<svg" in svg and "<polyline" in svg and "demo" in svg)',
  'import matplotlib as _mpl',
  'print("saved:", isinstance(_mpl.get_saved("out.svg"), str) and len(_mpl.get_saved("out.svg")) > 200)',
].join('\n'), 'svg-ok: True');

T('matplotlib bar/hist/ascii', [
  'import matplotlib.pyplot as plt',
  'plt.bar([1, 2, 3], [5, 3, 8], label="bar")',
  'plt.hist([1.1, 1.4, 2.2, 2.8, 3.3], bins=3)',
  'svg = plt.savefig("bar.svg")',
  'print("bar-ok:", "<rect" in svg)',
].join('\n'), 'bar-ok: True');

T('requests 真网 example.com', [
  'import pip',
  'pip.install("requests")',
  'import requests',
  'r = requests.get("https://example.com", timeout=15)',
  'print("status:", r.status_code, "ok:", r.ok)',
  'print("domain:", "Example Domain" in r.text)',
  'print("ctype:", r.headers.get("content-type", "").startswith("text/html"))',
].join('\n'), 'domain: True');

T('requests 异常层级+Session', [
  'import requests',
  's = requests.Session()',
  'try:',
  '    r = s.get("https://api.github.com/nonexistent-endpoint-xyz-9x", timeout=20)',
  '    r.raise_for_status()',
  '    print("no-raise")',
  'except requests.HTTPError as e:',
  '    print("caught-404", str(e)[:8])',
  'except requests.RequestException:',
  '    print("caught-base")',
].join('\n'), 'caught-404');

console.log('==== 三包冒烟: ' + np + '/' + tot + ' ====');
process.exit(np === tot ? 0 : 1);
